// anticheat/movement_state.js - the per-player records behind the movement checks (movement.js), and
// what every check shares: rebasing, the setback and the deferred flag queue.
//
// A record holds where the player was last tick, their last ground height and takeoff spot, how long
// they have been in the air (moved ticks only), a 1 s height history, a 1 s window of horizontal
// distance (speed), the last safe ground spot (the setback target) and the grace windows that switch
// checks off.
//
// Flags are DEFERRED one tick (hit() queues, flushQueue() decides): Bedrock dispatches after-events
// late in the tick, so the ender pearl / chorus fruit / knockback event that explains a move can reach
// movement.js after this tick's pass already saw the move. A queued flag whose player became exempt
// (or started gliding, riding, swimming) by the next tick is dropped.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { flag } from "./core.js";
import { cellAt, entityUnder, envAround, hasAny, isSolidCell, VERTICAL_REASONS } from "./movement_env.js";

export const IDS = {
    fly: "movement.fly",
    speed: "movement.speed",
    highjump: "movement.highjump",
    step: "movement.step",
    phase: "movement.phase",
    jesus: "movement.jesus",
    nofall: "movement.nofall",
};

export const TELEPORT = 8; // blocks in one tick (contract): a teleport, never judged as a move
export const VANILLA_JUMP = 1.252; // blocks: the height of a plain jump
export const COOLDOWN = 20; // ticks before the same check may flag the same player again
const SETBACK_MAX = 48; // a safe spot farther than this is stale: try the takeoff spot, else alert only
const TAKEOFF_MAX = 400; // the takeoff of the current air phase is fresh by definition (a fast flier)

const states = new Map(); // player.id -> record

export function newState(loc, dimId) {
    const st = { cool: {}, graceAll: 0, graceV: 0, fastUntil: 0, skipUntil: 0, setbackAt: -1000, hurtTick: -1000, fallHurtTick: -1000, jumps: [], queue: [] };
    rebase(st, loc, dimId);
    return st;
}

export function getState(id) {
    return states.get(id);
}

export function putState(id, st) {
    states.set(id, st);
}

// Start over from `loc`: after a teleport, a dimension change, a setback or a grace window.
export function rebase(st, loc, dimId) {
    const far = st.dimId !== dimId || (st.last && dist(st.last, loc) > TELEPORT);
    if (far) st.safe = undefined; // a stale target
    st.last = { x: loc.x, y: loc.y, z: loc.z };
    st.dimId = dimId;
    st.idle = 0;
    st.burst = undefined;
    st.ground = true;
    st.takeoff = undefined;
    resetAir(st, loc.y);
    resetSpeed(st);
    st.bodyCell = undefined;
    st.phaseIn = undefined;
    st.waterTicks = 0;
    st.fakeGround = 0;
    st.flying = 0;
    st.frozen = 0;
    st.pending = undefined;
    st.queue = [];
}

export function resetAir(st, y) {
    st.groundY = y;
    st.peakY = y;
    st.air = 0;
    st.hist = [];
    st.hjDone = false;
    st.prevDy = 0;
    st.jumpAmp = -1;
}

export function resetSpeed(st) {
    st.win = [];
    st.winH = 0;
    st.winW = 0;
    st.over = 0;
}

export function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function stateOf(player) {
    return states.get(player?.id);
}

export function forgetMovement(id) {
    if (id === undefined) states.clear();
    else states.delete(id);
}

/** Drop the records of players who are no longer online (called every few seconds). */
export function pruneMovement() {
    if (!states.size) return;
    const online = new Set(world.getAllPlayers().map((p) => p.id));
    for (const id of states.keys()) if (!online.has(id)) states.delete(id);
}

export function noteHurt(playerId, fall) {
    const st = states.get(playerId);
    if (!st) return;
    const now = system.currentTick;
    st.hurtTick = now;
    if (fall) st.fallHurtTick = now;
}

/** How far the player has come down from the top of their current air phase (0 on the ground). */
export function fallenSoFar(player) {
    const st = states.get(player?.id);
    if (!st || st.ground) return 0;
    try {
        return Math.max(0, st.peakY - player.location.y);
    } catch {
        return 0;
    }
}

// --- setback and flagging -----------------------------------------------------------------------

// A setback target must have room for the body: a gen that regrew, a mine refill or a WorldEdit fill
// since it was recorded would put the player inside a block.
function roomAt(dim, to) {
    return !isSolidCell(cellAt(dim, to.x, to.y + 0.1, to.z)) && !isSolidCell(cellAt(dim, to.x, to.y + 1.5, to.z));
}

/** Put the player back on their last safe ground spot (deferred: never inside an event). */
function setback(player, st, now, fallback) {
    if (now - st.setbackAt < 5) return false;
    const here = player.location;
    const dim = player.dimension;
    const usable = (to, max) => to && (to.dimId === undefined || to.dimId === st.dimId) && dist(to, here) <= max && roomAt(dim, to);
    let to;
    if (usable(st.safe, SETBACK_MAX)) to = st.safe;
    else if (usable(st.takeoff, TAKEOFF_MAX)) to = st.takeoff;
    else if (usable(fallback, SETBACK_MAX)) to = fallback;
    if (!to) return false; // nowhere safe to put them: the flag stands, alert only
    st.setbackAt = now;
    st.skipUntil = now + 4; // the teleport lands next tick: no movement is judged until then
    const target = { x: to.x, y: to.y, z: to.z };
    system.run(() => {
        try {
            if (player.isValid) player.teleport(target, { dimension: player.dimension, keepVelocity: false });
        } catch (e) {
            warnThrottled("ac.movement.setback", e);
        }
    });
    return true;
}

/**
 * Queue a flag (decided next tick by flushQueue). opts: fallback (setback target when no safe spot is
 * fresh), noSetback (alert-style evidence: never moves the player), then (run when the check's action
 * is "block").
 */
export function hit(st, now, id, detail, opts = {}) {
    st.cool[id] = now + COOLDOWN;
    st.queue.push({ id, detail, ...opts });
}

/**
 * Decide last tick's queued flags: dropped when the player became exempt (`excused`) since. -> true
 * when a setback was sent (the caller judges nothing more until it lands).
 */
export function flushQueue(player, st, now, excused) {
    if (!st.queue.length) return false;
    const queue = st.queue;
    st.queue = [];
    if (excused) return false;
    let moved = false;
    for (const q of queue) {
        const block = flag(player, q.id, q.detail);
        if (!block) continue;
        if (q.then) q.then();
        else if (!q.noSetback && setback(player, st, now, q.fallback)) moved = true;
    }
    return moved;
}

export function cooled(st, id, now) {
    return now >= (st.cool[id] ?? 0);
}

// Something around the body (water, cobweb, slime, ladder, a boat or gate under the feet ...) explains
// odd vertical movement: give the vertical checks a second off and start the air counters over.
export function explainedVertical(player, st, loc, now) {
    const tags = envAround(player.dimension, loc);
    if (hasAny(tags, VERTICAL_REASONS) || entityUnder(player, loc)) {
        st.graceV = Math.max(st.graceV, now + 20);
        resetAir(st, loc.y);
        return true;
    }
    return false;
}

// anticheat/blocks.js - the BLOCKS checks (ANTICHEAT_CONTRACT.md):
//   blocks.nuker       Nuker        many blocks broken at once (a burst no tool can make)       block
//   blocks.fastbreak   Fast Break   more than one block per tick, kept up for seconds           block
//   blocks.reach       Block Reach  breaking / placing / using a block too far from the eyes    block
//   blocks.fastplace   Fast Place   placing faster than one block per tick (rate + burst)       block
//   blocks.scaffold    Scaffold     placing on a hidden face, on air, or behind the view        alert
//   blocks.breakangle  Break Angle  breaking blocks behind the player (an aimless nuker)        alert
//   blocks.ores        Ore Alerts   lots of diamond / debris / emerald fast (blocks_ores.js)   alert, never blocks
// A false positive here is a block that does not break or place - the player clicks again - so the
// rate and reach checks default to "block". The aim checks (scaffold, break angle) read the view
// direction, which a touch player in third person may not aim with: they default to "alert" and
// need several hits within 3 s before they flag.
//
// WHERE THEY SIT. Breaks go through the core/events.js chain at GENS - 5 (25): the WorldEdit, plot,
// zone, fog-dome and cinema wands (WAND 10) and the tool handlers (TOOLS 20: kit boxes, crates, the
// sell wand, shrines, menu items) claim their clicks first, so those are never counted. Gens (30) and
// protection (60) come after, so a gen being mined IS counted - a nuker on a gen farm is the cheat
// that matters most on this server. Block use (interact) is checked for reach at the same priority,
// which also covers gen eggs. Placing uses world.beforeEvents.playerPlaceBlock. WorldEdit, auto
// miners, plot restores and every other script-made block change fire no player events at all.
//
// CALIBRATION (gens). A gen regrows ONE tick after it is mined (gens/levels.js RESPAWN_TICKS), 51 gen
// blocks break instantly (seconds_to_destroy 0) and Efficiency V + Haste III (shop + perk shop) make
// most of the rest instant too. The game still breaks at most one block per client tick, however
// fast the tool: an honest player sweeping a wall of gens tops out at 20 blocks a second and 1-2 per
// tick. Fast Break allows 22 a second averaged over 3 s, Nuker 8 within 0.1 s (two ticks) - a real
// nuker clears a whole radius (dozens) at once. Placing is the same: one per client tick at most.
// Lag - the server's or the player's own connection - bunches honest clicks without adding any;
// blocks_rate.js gives every limit the room that takes (server lag, idle credit, clock steps).
//
// TELEPORTS AND LAUNCHES. blocks_track.js samples every checked player's eyes each tick and notices
// sudden steps itself (most pack teleports never call exempt()): Block Reach measures from the
// nearest of the current eye and the eye from before a step in the last second, and the aim checks
// skip that second. A player under a "move" exemption (knockback, a wind charge, a pearl, a class
// launch) is still reach-checked, with LAUNCH_SLACK more room; only the aim checks pause for them.
import { system, world } from "@minecraft/server";
import { every, onBreakBefore, onInteractBefore, PRIORITY, safe } from "../core/events.js";
import { angleToBlock, clickAngle, distToBlock, distToCentre, FACE, faceHidden, sub } from "./blocks_geo.js";
import "./blocks_ores.js";
import { clockTick, measure, newCounter, record } from "./blocks_rate.js";
import { clickOrigins, forgetEyes, sampleEyes } from "./blocks_track.js";
import { checkCfg, flag, isChecked, isExempt, registerCheck } from "./core.js";

export { lagAllowance } from "./blocks_rate.js";

export const NUKER = "blocks.nuker";
export const FAST_BREAK = "blocks.fastbreak";
export const REACH = "blocks.reach";
export const FAST_PLACE = "blocks.fastplace";
export const SCAFFOLD = "blocks.scaffold";
export const BREAK_ANGLE = "blocks.breakangle";

// After the wands and tools (they claim their own clicks), before gens and protection (see top).
export const AC_PRIORITY = PRIORITY.GENS - 5;
const AIM_MS = 3000; // the aim checks count their hits over this long
const AIM_MIN_DIST = 2; // a block this close to the eyes (centre) can sit at any angle on screen
const FACE_TOL = 0.3; // the eyes may be this far behind a clicked face's plane (position rounding)
const MAX_SPEED_SLACK = 3; // reach / face slack for a moving player is capped here
// A boat on blue ice does 3.6 blocks a tick and a passenger's own velocity reads about zero: on a
// mount the slack follows the mount's speed, capped higher (plus a block for the seat).
const MAX_RIDE_SLACK = 6;
const LAUNCH_SLACK = 3; // more reach for a player the pack or vanilla just launched (exempt "move")
// Bedrock places a block against the SIDE of the block the player stands on when they look out over
// an edge with no face under the crosshair (forward bridging). Such a click is never judged on a
// hidden face, and only flags when it is more than this far off the view (looking up at the sky).
const FORWARD_ANGLE = 150;
const GHOST_MS = 1500; // a refused placement can still stand on the client this long
// Placed at the top of its column, not next to the clicked face: its position says nothing about
// what was clicked.
const ODD_PLACE = new Set(["minecraft:scaffolding"]);

// --- the checks ---------------------------------------------------------------------------------

registerCheck({
    id: NUKER,
    name: "Nuker",
    group: "blocks",
    about: "Many blocks broken at once - more than any tool can break in two ticks.",
    defaults: { action: "block", burst: 8 },
    settings: [{ key: "burst", label: "Max blocks in 0.1 s (2 ticks)", type: "slider", min: 3, max: 40, step: 1 }],
    init: start,
});

registerCheck({
    id: FAST_BREAK,
    name: "Fast Break",
    group: "blocks",
    about: "Breaking more blocks a second than the game allows, kept up for seconds.",
    defaults: { action: "block", bps: 22, seconds: 3 },
    settings: [
        { key: "bps", label: "Max blocks per second (honest max 20)", type: "slider", min: 10, max: 60, step: 1 },
        { key: "seconds", label: "Averaged over (seconds)", type: "slider", min: 1, max: 10, step: 1 },
    ],
    init: start,
});

registerCheck({
    id: REACH,
    name: "Block Reach",
    group: "blocks",
    about: "Breaking, placing or using a block too far from the player's eyes.",
    defaults: { action: "block", reach: 7.5, interact: true },
    settings: [
        { key: "reach", label: "Max reach (blocks, eyes to nearest edge)", type: "slider", min: 5, max: 15, step: 0.5 },
        { key: "interact", label: "Also check using blocks (chests, doors, eggs)", type: "toggle" },
    ],
    init: start,
});

registerCheck({
    id: FAST_PLACE,
    name: "Fast Place",
    group: "blocks",
    about: "Placing more blocks a second than the game allows, or many at once.",
    defaults: { action: "block", pps: 22, seconds: 2, burst: 6 },
    settings: [
        { key: "pps", label: "Max blocks per second (honest max 20)", type: "slider", min: 8, max: 60, step: 1 },
        { key: "seconds", label: "Averaged over (seconds)", type: "slider", min: 1, max: 10, step: 1 },
        { key: "burst", label: "Max blocks in 0.1 s (2 ticks)", type: "slider", min: 3, max: 30, step: 1 },
    ],
    init: start,
});

registerCheck({
    id: SCAFFOLD,
    name: "Scaffold",
    group: "blocks",
    about: "Placing on a face the player cannot see, on air, or far off where they look.",
    defaults: { action: "alert", face: true, air: true, look: true, angle: 90, buffer: 3 },
    settings: [
        { key: "face", label: "Flag a hidden face", type: "toggle" },
        { key: "air", label: "Flag placing against air", type: "toggle" },
        { key: "look", label: "Flag placing away from the view", type: "toggle" },
        { key: "angle", label: "Max degrees off the view", type: "slider", min: 60, max: 180, step: 5 },
        { key: "buffer", label: "Hits within 3 s before a flag", type: "slider", min: 1, max: 10, step: 1 },
    ],
    init: start,
});

registerCheck({
    id: BREAK_ANGLE,
    name: "Break Angle",
    group: "blocks",
    about: "Breaking blocks far off where the player looks (behind them).",
    defaults: { action: "alert", angle: 100, buffer: 3 },
    settings: [
        { key: "angle", label: "Max degrees off the view", type: "slider", min: 60, max: 180, step: 5 },
        { key: "buffer", label: "Hits within 3 s before a flag", type: "slider", min: 1, max: 10, step: 1 },
    ],
    init: start,
});

// --- per-player state ---------------------------------------------------------------------------

// player id -> { brk, plc: counters (blocks_rate.js), scaf, ang: [ms...], ghost: Map<cell, ms>,
// v: Map<checkId, { tick, block }> }
const state = new Map();

function stateOf(player) {
    let s = state.get(player.id);
    if (!s) {
        s = { brk: newCounter(), plc: newCounter(), scaf: [], ang: [], ghost: new Map(), v: new Map() };
        state.set(player.id, s);
    }
    return s;
}

/** Forget every player's counters and eye samples (tests). */
export function resetBlocksState() {
    state.clear();
    forgetEyes();
}

// Drop the times older than `ms` (or from after a backward clock step) from the front of a
// time-ordered list; how many are left.
function prune(list, now, ms) {
    if (list.length && list[list.length - 1] > now) list.length = 0;
    let i = 0;
    while (i < list.length && now - list[i] >= ms) i++;
    if (i) list.splice(0, i);
    return list.length;
}

// One flag per player and check per tick: a nuker's forty extra blocks in one tick are one offence,
// not forty. Every one of them still gets the same answer (cancelled when the action is block).
function verdict(s, player, id, detail) {
    const tick = system.currentTick;
    const last = s.v.get(id);
    if (last && last.tick === tick) return last.block;
    const block = flag(player, id, detail);
    s.v.set(id, { tick, block });
    return block;
}

// --- shared reads -------------------------------------------------------------------------------

// Checked at all (global on, not creative / tagged / exempt admin) and not exempt from blocks.
function active(player) {
    return !!player && isChecked(player) && !isExempt(player, "blocks");
}

// A player the pack or vanilla just launched (exempt "move", see the contract).
function launched(player) {
    return isExempt(player, "move");
}

function speedOf(entity) {
    try {
        const v = entity.getVelocity();
        return Math.hypot(v.x, v.y, v.z) || 0;
    } catch {
        return 0;
    }
}

// What the player rides (true when riding something unreadable), else undefined.
function mountOf(player) {
    try {
        const riding = player.getComponent("minecraft:riding");
        return riding ? (riding.entityRidingOn ?? true) : undefined;
    } catch {
        return undefined;
    }
}

// The server sees a moving player up to a couple of ticks late: two ticks of their speed (capped)
// on top of the limit; on a mount, two ticks of the mount's speed and a block more.
function moveSlack(player) {
    const mount = mountOf(player);
    if (!mount) return Math.min(MAX_SPEED_SLACK, speedOf(player) * 2);
    const speed = Math.max(speedOf(player), mount === true ? 0 : speedOf(mount));
    return Math.min(MAX_RIDE_SLACK, speed * 2) + 1;
}

/** "8.1 > 7.5" when the nearest of `cells` is out of reach from every eye in `eyes`, else "". */
function reachOver(player, eyes, ...cells) {
    let d = Infinity;
    for (const eye of eyes) for (const c of cells) d = Math.min(d, distToBlock(eye, c));
    const max = checkCfg(REACH).reach + moveSlack(player) + (launched(player) ? LAUNCH_SLACK : 0);
    return d > max ? `${d.toFixed(1)} > ${max.toFixed(1)}` : "";
}

// An aim hit: count it and say whether the buffer is full (the check then flags).
function aimHit(list, now, buffer) {
    list.push(now);
    return prune(list, now, AIM_MS) >= buffer;
}

function blockAt(dimension, loc) {
    try {
        return dimension.getBlock(loc);
    } catch {
        return undefined; // outside the world's height
    }
}

// --- breaking -----------------------------------------------------------------------------------

function onBreak(ev) {
    const player = ev.player;
    if (!active(player)) return false;
    const s = stateOf(player);
    const now = Date.now();
    const tick = system.currentTick;
    const pos = ev.block.location;
    const cancel = () => {
        ev.cancel = true;
        return true; // claimed: gens / protection never act on a break that is not happening
    };

    const from = clickOrigins(player, tick);
    if (isChecked(player, REACH)) {
        const over = reachOver(player, from.eyes, pos);
        if (over && verdict(s, player, REACH, `break ${over} blocks`)) return cancel();
    }
    if (!from.jumped && !launched(player) && isChecked(player, BREAK_ANGLE)) {
        const cfg = checkCfg(BREAK_ANGLE);
        const eye = from.eyes[0];
        const angle = angleToBlock(eye, player.getViewDirection(), pos);
        if (distToCentre(eye, pos) >= AIM_MIN_DIST && angle > cfg.angle && aimHit(s.ang, now, cfg.buffer)) {
            if (verdict(s, player, BREAK_ANGLE, `${Math.round(angle)} deg off the view`)) return cancel();
        }
    }

    const fb = checkCfg(FAST_BREAK);
    const m = measure(s.brk, now, fb.seconds * 1000, tick);
    if (isChecked(player, NUKER) && m.burst > checkCfg(NUKER).burst + m.burstExtra) {
        if (verdict(s, player, NUKER, `${m.burst} blocks in 0.1 s`)) return cancel();
    }
    if (isChecked(player, FAST_BREAK) && m.rate > fb.bps * fb.seconds + m.rateExtra) {
        if (verdict(s, player, FAST_BREAK, `${(m.rate / fb.seconds).toFixed(1)}/s over ${fb.seconds} s`)) return cancel();
    }
    record(s.brk, now, tick);
    return false;
}

// --- using a block (chests, doors, buttons, gen eggs) ---------------------------------------------

function onUse(ev) {
    const player = ev.player;
    if (!active(player) || !isChecked(player, REACH)) return false;
    const cfg = checkCfg(REACH);
    if (!cfg.interact) return false;
    const over = reachOver(player, clickOrigins(player, system.currentTick).eyes, ev.block.location);
    if (!over) return false;
    // A held button repeats the use every tick: the same answer, without new VL.
    const block = ev.isFirstEvent === false ? cfg.action === "block" : verdict(stateOf(player), player, REACH, `use ${over} blocks`);
    if (!block) return false;
    ev.cancel = true;
    return true;
}

// --- placing ------------------------------------------------------------------------------------

const cellKey = (p) => `${p.x},${p.y},${p.z}`;

// A placement that did not happen (cancelled here or by another handler) may still stand on the
// client until the correction arrives - the next block placed against it is not "against air".
function noteGhost(s, loc, now) {
    s.ghost.set(cellKey(loc), now);
    if (s.ghost.size > 32) s.ghost.delete(s.ghost.keys().next().value);
}

function isGhost(s, loc, now) {
    const t = s.ghost.get(cellKey(loc));
    return t !== undefined && t <= now && now - t < GHOST_MS;
}

// The block that was clicked: normally the neighbour behind the clicked face. When the new block
// replaces what stands in the target cell (grass, a snow layer, a slab becoming a double slab) the
// clicked block is that cell itself - or, for fire and anything else without an outline, still the
// neighbour. Both candidates are kept and a placement is only suspicious if it is for both.
function supportsOf(target, face) {
    const n = FACE[face];
    if (!n) return [];
    const behind = sub(target.location, n);
    return !target.isAir && !target.isLiquid ? [target.location, behind] : [behind];
}

// A side face of a block right under the player's body (forward bridging, see FORWARD_ANGLE): the
// feet stand on its top (a slab's half block lower, or up to a jump above it) and the 0.6-wide body
// overlaps or touches its column, give or take how far the server may trail a moving player.
function underFeet(player, support, face, slack) {
    if (face === "Up" || face === "Down" || !FACE[face]) return false;
    const f = player.location;
    const top = support.y + 1;
    if (f.y < top - 0.5 || f.y > top + 1.3) return false;
    const r = 0.8 + slack;
    return Math.abs(f.x - (support.x + 0.5)) <= r && Math.abs(f.z - (support.z + 0.5)) <= r;
}

// Why this placement looks like a scaffold ("" = it does not). `aim`: the face and view signals apply
// (not within a second of a teleport, not while launched); placing against air needs neither.
function scaffoldWhy(player, ev, supports, cfg, s, now, aim) {
    if (cfg.air && supports.length === 1 && !isGhost(s, supports[0], now) && blockAt(ev.dimension ?? ev.block.dimension, supports[0])?.isAir) {
        return "placed against air";
    }
    if (!aim) return "";
    const eye = player.getHeadLocation();
    const slack = moveSlack(player);
    const forward = supports.map((c) => underFeet(player, c, ev.face, slack));
    const why = [];
    if (cfg.face && supports.every((c, i) => !forward[i] && faceHidden(eye, c, ev.face, ev.faceLocation, FACE_TOL + slack))) why.push(`hidden ${ev.face} face`);
    if (cfg.look && supports.every((c) => distToCentre(eye, c) >= AIM_MIN_DIST)) {
        const view = player.getViewDirection();
        let over = Infinity;
        let shown = 0;
        supports.forEach((c, i) => {
            const angle = clickAngle(eye, view, c, ev.faceLocation);
            const excess = angle - (forward[i] ? Math.max(cfg.angle, FORWARD_ANGLE) : cfg.angle);
            if (excess < over) [over, shown] = [excess, angle];
        });
        if (over > 0) why.push(`${Math.round(shown)} deg off the view`);
    }
    return why.join(", ");
}

function onPlace(ev) {
    const player = ev.player;
    if (!active(player)) return;
    const s = stateOf(player);
    const now = Date.now();
    const tick = system.currentTick;
    const target = ev.block;
    if (ev.cancel) return noteGhost(s, target.location, now); // refused before us (gens eggs ...)
    const odd = ODD_PLACE.has(ev.permutationToPlace?.type?.id);
    const supports = odd ? [] : supportsOf(target, ev.face);
    const cancel = () => {
        ev.cancel = true;
        noteGhost(s, target.location, now);
    };

    const from = supports.length ? clickOrigins(player, tick) : undefined;
    if (from && isChecked(player, REACH)) {
        const over = reachOver(player, from.eyes, ...supports, target.location);
        if (over && verdict(s, player, REACH, `place ${over} blocks`)) return cancel();
    }

    const fp = checkCfg(FAST_PLACE);
    const m = measure(s.plc, now, fp.seconds * 1000, tick);
    if (isChecked(player, FAST_PLACE)) {
        if (m.burst > fp.burst + m.burstExtra && verdict(s, player, FAST_PLACE, `${m.burst} blocks in 0.1 s`)) return cancel();
        if (m.rate > fp.pps * fp.seconds + m.rateExtra && verdict(s, player, FAST_PLACE, `${(m.rate / fp.seconds).toFixed(1)}/s over ${fp.seconds} s`)) {
            return cancel();
        }
    }

    if (from && isChecked(player, SCAFFOLD)) {
        const cfg = checkCfg(SCAFFOLD);
        const why = scaffoldWhy(player, ev, supports, cfg, s, now, !from.jumped && !launched(player));
        if (why && aimHit(s.scaf, now, cfg.buffer) && verdict(s, player, SCAFFOLD, why)) return cancel();
    }
    record(s.plc, now, tick);
}

// --- start-up -----------------------------------------------------------------------------------

// Once a tick: the server's clock, and the eyes of checked players while a check reads them.
function tick() {
    clockTick();
    if (checkCfg(REACH).on || checkCfg(SCAFFOLD).on || checkCfg(BREAK_ANGLE).on) sampleEyes(world.getAllPlayers(), system.currentTick);
    else forgetEyes();
}

let started = false;

// Every check's init() calls this; the first one subscribes everything.
function start() {
    if (started) return;
    started = true;
    every(1, "ac.blocks.tick", tick);
    onBreakBefore(AC_PRIORITY, onBreak, "ac.blocks.break");
    onInteractBefore(AC_PRIORITY, onUse, "ac.blocks.use");
    world.beforeEvents.playerPlaceBlock.subscribe(safe("ac.blocks.place", onPlace));
    world.afterEvents.playerLeave.subscribe((ev) => {
        state.delete(ev.playerId);
        forgetEyes(ev.playerId);
    });
}

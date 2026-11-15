// anticheat/movement_checks.js - the judgements behind the movement checks (movement.js); the per-tick
// pass that calls them is movement_track.js, the shared record / setback / flag queue movement_state.js.
// Every threshold is justified where it is used; "span" is how many ticks of client movement a
// server tick's move may stand for (a lag burst after standing still, or a slow server).
import { EntityDamageCause, system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { checkCfg } from "./core.js";
import { cellAt, entityUnder, envAround, FAST_GROUND, hasAny, inLava, isSolidCell, onLiquidSurface, shortId, SOFT_LANDING, supported, underFeetTags } from "./movement_env.js";
import { cooled, explainedVertical, hit, IDS, resetSpeed, TELEPORT } from "./movement_state.js";

export const HIST = 21; // 1 s of heights (now and 20 moved ticks back) for the hover check
const SHORT_TP = 2.5; // blocks per tick no running reaches: a short teleport (counted)
const SHORT_TP_WINDOW = 40;
const SHORT_TP_LIMIT = 3;
const SPEED_WINDOW = 20; // ticks of real time the speed average covers (1 s)
const SPEED_MIN_DATA = 10; // ticks of data before the average is judged
const STEP_SIDEWAYS = 0.7; // blocks per tick: a step-up moves the feet at walking pace, not a teleport
const PHASE_LINE_MIN = 0.6; // a one-tick move this long is traced along its whole line
const PHASE_SAMPLE = 0.2; // blocks between two points of that line
const PHASE_MIN_IN = 0.4; // blocks of the line inside solid blocks that count (3 points in a row)
const PHASE_VMAX = 0.65; // blocks per client tick an honest player moves at most (sprint-jumping)
const FROZEN_TICKS = 100; // 5 s frozen in the air with nothing under: alert only (a lag stall is shorter)

// --- jump physics (vanilla: launch 0.42 + 0.1 per Jump Boost level, gravity 0.08, drag 0.98) ---------

const peaks = new Map();
function simulateJump(amp) {
    let vy = 0.42 + 0.1 * (amp + 1);
    let y = 0;
    let top = 0;
    // returns from inside the loop: a "break" version minified into an empty for-body (EmptyStatement),
    // which tools/verify_dist.mjs refuses because the game's QuickJS was never proven on it
    for (let t = 0; t < 4000; t++) {
        y += vy;
        vy = (vy - 0.08) * 0.98;
        if (y > top) top = y;
        if (y <= 0 && t > 0) return { top, air: t + 1 };
    }
    return { top, air: 4001 };
}

/** The height and air time of a jump with Jump Boost amplifier `amp` (-1 = none): 1.252 / 1.836 / 2.517 / 3.291 ... */
export function jumpOf(amp) {
    const k = Math.max(-1, Math.min(255, Math.floor(Number(amp) || 0)));
    let j = peaks.get(k);
    if (!j) peaks.set(k, (j = simulateJump(k)));
    return j;
}

// --- fly / hover ---------------------------------------------------------------------------------

// In the air for a long time without falling. A vanilla fall drops 20+ blocks between air ticks 10 and
// 30 (gravity 0.08 blocks/tick^2); a plain jump lasts 12 ticks, a Jump Boost one longer (added on top).
// Only ticks the player MOVED count (movement_track.js): a client whose packets stall is held still
// in the air by the server, and that is lag, not a hover.
export function checkHover(player, st, loc, on, now) {
    const cfg = checkCfg(IDS.fly);
    const extra = Math.max(0, jumpOf(st.jumpAmp).air - jumpOf(-1).air);
    if (st.air < cfg.airTicks + extra || st.hist.length < HIST || !cooled(st, IDS.fly, now)) return;
    const drop = st.hist[0] - loc.y;
    if (drop >= cfg.minDrop) return;
    if (supported(player.dimension, loc) || (on.jesus && onLiquidSurface(player.dimension, loc))) return; // water walking is Jesus's
    if (explainedVertical(player, st, loc, now)) return;
    hit(st, now, IDS.fly, `${(st.air / 20).toFixed(1)}s in the air, fell ${Math.max(0, drop).toFixed(1)}`, { fallback: st.takeoff });
}

// Frozen in mid-air for 5 s with nothing under the feet: a hover that sends no movement at all. Lag
// does this too (shorter), so it only ever alerts - never a setback.
export function checkFrozen(player, st, loc, now) {
    if (++st.frozen < FROZEN_TICKS || !cooled(st, IDS.fly, now)) return;
    st.frozen = 0;
    const dim = player.dimension;
    if (supported(dim, loc) || onLiquidSurface(dim, loc) || explainedVertical(player, st, loc, now)) return;
    hit(st, now, IDS.fly, `frozen ${(FROZEN_TICKS / 20).toFixed(0)}s in the air`, { noSetback: true });
}

// --- high jump -------------------------------------------------------------------------------------

// Risen more above the last ground than a jump can take you (Jump Boost raises the line to its peak).
export function checkHighJump(player, st, loc, now) {
    if (st.hjDone || !cooled(st, IDS.highjump, now)) return;
    const max = (jumpOf(st.jumpAmp).top * checkCfg(IDS.highjump).maxJumpPct) / 100;
    const rise = loc.y - st.groundY;
    if (rise <= max) return;
    if (explainedVertical(player, st, loc, now)) return;
    st.hjDone = true;
    hit(st, now, IDS.highjump, `rose ${rise.toFixed(2)} (max ${max.toFixed(2)})`, { fallback: st.takeoff });
}

// --- step --------------------------------------------------------------------------------------------

// On the ground, then on the ground a full block higher in one tick. Vanilla steps up 0.5625 at most (a
// slab or a stair) and needs a jump for anything taller. Only a step-like move counts: the feet move
// sideways at walking pace (a short teleport or a lag burst onto a ledge covers far more ground).
export function checkStep(player, st, loc, dy, h, span, prev, now) {
    const limit = checkCfg(IDS.step).stepTenths / 10;
    if (dy / span < limit || h / span > STEP_SIDEWAYS || !cooled(st, IDS.step, now)) return;
    // A block that appeared where the feet were (a gen regrowing, a piston) lifts the player: not a step.
    const old = cellAt(player.dimension, prev.x, prev.y + 0.05, prev.z);
    if (old === undefined || (!old.isAir && !old.isLiquid)) return;
    if (explainedVertical(player, st, loc, now)) return;
    hit(st, now, IDS.step, `stepped up ${dy.toFixed(2)}`, { fallback: prev });
}

// --- speed -------------------------------------------------------------------------------------------

/**
 * A move of more than TELEPORT blocks in one tick with no exemption: never judged as a move (the
 * tracker starts over there), but counted with the short teleports below - three in two seconds is a
 * blink hack, not a warp. Alert only (no setback).
 */
export function noteTeleport(st, now) {
    countShortTp(st, now, true);
}

function countShortTp(st, now, far) {
    st.jumps.push({ t: now, far });
    while (st.jumps.length && st.jumps[0].t < now - SHORT_TP_WINDOW) st.jumps.shift();
    if (st.jumps.length < SHORT_TP_LIMIT || !cooled(st, IDS.speed, now)) return;
    const anyFar = st.jumps.some((j) => j.far);
    st.jumps = [];
    hit(st, now, IDS.speed, `${SHORT_TP_LIMIT} short teleports in 2s`, { noSetback: anyFar });
}

/**
 * Speed: the average horizontal speed over the last second of REAL time (each tick weighs `lag`, the
 * 50 ms ticks it stood for) above the limit for `sustain` ticks in a row. Honest sprint-jumping
 * averages ~7 b/s and peaks 9.7, ceiling sprint-jumps ~12.6; a lag burst after standing still is
 * averaged with the still ticks before it; bursts of fast and slow ticks add up. The limit grows with
 * the Speed effect (+20% a level). `burstSpan`: the span a single-tick distance is divided by.
 */
export function checkSpeed(player, st, loc, h, burstSpan, lag, ground, fx, now) {
    const cfg = checkCfg(IDS.speed);
    // Ice and soul sand (Soul Speed) make honest players fast: probe the ground every few ticks while
    // they run, and leave them alone for 2 s after.
    if (ground && h / burstSpan > 0.2 && now >= (st.groundProbeAt ?? 0)) {
        st.groundProbeAt = now + 4;
        if (hasAny(underFeetTags(player.dimension, loc), FAST_GROUND)) st.fastUntil = now + 40;
    }
    if (now < st.fastUntil) {
        resetSpeed(st);
        return;
    }
    if (h / burstSpan > SHORT_TP) countShortTp(st, now, false);
    st.win.push({ h, w: lag });
    st.winH += h;
    st.winW += lag;
    while (st.win.length > 1 && st.winW - st.win[0].w >= SPEED_WINDOW) {
        const old = st.win.shift();
        st.winH -= old.h;
        st.winW -= old.w;
    }
    const limit = (cfg.maxBps / 20) * (1 + 0.2 * (fx.speed + 1));
    const avg = st.winW > 0 ? st.winH / st.winW : 0;
    st.over = st.winW >= SPEED_MIN_DATA && avg > limit ? st.over + 1 : 0;
    if (st.over < cfg.sustain || !cooled(st, IDS.speed, now)) return;
    st.over = 0;
    hit(st, now, IDS.speed, `${(avg * 20).toFixed(1)} b/s (max ${(limit * 20).toFixed(1)})`);
}

/** Is the average over the last second fast enough that the safe spot must not move forward? */
export function runningFast(st) {
    if (st.winW < 1) return false;
    return (st.winH / st.winW) * 20 > checkCfg(IDS.speed).maxBps / 2;
}

// --- phase -------------------------------------------------------------------------------------------

// Trace a one-tick move at body height (feet + 0.5): `need` points in a row inside solid full cubes is
// a pass through a wall, floor or ceiling. The straight line between two server samples can cut the
// corner of the path the player really took around a block: with legs a and b (a = b), the line runs
// 0.71 * (a + b) - 0.85 blocks deep inside (the hitbox keeps the middle 0.3 off every face). One
// client tick (legs <= 0.46) never cuts in; a lag burst of n ticks may, so it needs more.
function lineThroughSolid(dim, from, to, need) {
    const n = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / PHASE_SAMPLE);
    if (need > n - 1) return undefined;
    let run = 0;
    let key;
    let solid = false;
    let block;
    for (let i = 1; i < n; i++) {
        const t = i / n;
        const x = from.x + (to.x - from.x) * t;
        const y = from.y + 0.5 + (to.y - from.y) * t;
        const z = from.z + (to.z - from.z) * t;
        const k = `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
        if (k !== key) {
            key = k;
            const b = cellAt(dim, x, y, z);
            solid = isSolidCell(b);
            if (solid) block = b;
        }
        run = solid ? run + 1 : 0;
        if (run >= need) return block;
    }
    return undefined;
}

/** Points in a row the line test needs for a move that may stand for `span` client ticks. */
function phaseNeed(span, speedAmp) {
    const pathMax = span * PHASE_VMAX * (1 + 0.2 * (speedAmp + 1)); // the longest honest path it covers
    const deep = Math.max(PHASE_MIN_IN, 0.71 * pathMax - 0.85);
    return Math.floor(deep / PHASE_SAMPLE + 1e-9) + 1;
}

/**
 * Phase: (1) a one-tick move of 0.6 - 8 blocks whose line passes through solid blocks (deeper the more
 * client ticks it may stand for: `span`); (2) the middle of the body moved into a new block cell that
 * is solid AND is still in a solid cell on the next moved tick (a lagging client that walked into a
 * block that just regrew is pushed straight out). A block that appears around a player (a gen
 * regrowing, falling sand) never counts.
 */
export function checkPhase(player, st, loc, d3, prev, span, speedAmp, now) {
    const dim = player.dimension;
    const bx = Math.floor(loc.x);
    const by = Math.floor(loc.y + 0.5);
    const bz = Math.floor(loc.z);
    const key = `${bx},${by},${bz}`;
    const pendingIn = st.phaseIn;
    st.phaseIn = undefined;
    if (pendingIn && cooled(st, IDS.phase, now)) {
        const b = cellAt(dim, bx, by, bz);
        if (isSolidCell(b)) {
            st.bodyCell = key;
            return hit(st, now, IDS.phase, `inside ${shortId(b.typeId)}`, { fallback: pendingIn.from });
        }
    }
    if (d3 >= PHASE_LINE_MIN && d3 <= TELEPORT && cooled(st, IDS.phase, now)) {
        const wall = lineThroughSolid(dim, prev, loc, phaseNeed(span, speedAmp));
        if (wall) {
            st.bodyCell = key;
            return hit(st, now, IDS.phase, `moved through ${shortId(wall.typeId)}`, { fallback: prev });
        }
    }
    if (key === st.bodyCell) return;
    const had = st.bodyCell;
    st.bodyCell = key;
    if (had === undefined || !cooled(st, IDS.phase, now)) return;
    if (isSolidCell(cellAt(dim, bx, by, bz))) st.phaseIn = { from: { ...prev } };
}

// --- water walking -----------------------------------------------------------------------------------

// Feet on the surface of water or lava (not in it) for `ticks` ticks, nothing under them but the
// liquid - no lily pad, block edge, boat or happy ghast.
export function checkJesus(player, st, loc, dy, now) {
    const dim = player.dimension;
    if (Math.abs(dy) >= 0.35 || !onLiquidSurface(dim, loc) || inLava(dim, loc)) {
        st.waterTicks = 0;
        return;
    }
    st.waterTicks += 2;
    const cfg = checkCfg(IDS.jesus);
    if (st.waterTicks < cfg.ticks || !cooled(st, IDS.jesus, now)) return;
    st.waterTicks = 0;
    if (supported(dim, loc) || entityUnder(player, loc)) return;
    const liquid = /lava/.test(cellAt(dim, loc.x, loc.y - 0.1, loc.z)?.typeId ?? "") ? "lava" : "water";
    hit(st, now, IDS.jesus, `walking on ${liquid}`);
}

// --- NoFall ------------------------------------------------------------------------------------------

function fallDamageOn() {
    try {
        return world.gameRules?.fallDamage !== false;
    } catch {
        return false; // cannot read it: never flag a fall on a guess
    }
}

function applyFallDamage(player, amount) {
    system.run(() => {
        try {
            if (player.isValid) player.applyDamage(amount, { cause: EntityDamageCause.fall });
        } catch (e) {
            warnThrottled("ac.movement.nofall", e);
        }
    });
}

// A long fall onto a hard block must hurt. Remember it; the damage event (before or after, even one a
// pack feature cancels) must come within a few ticks. Each Jump Boost level takes 1 off fall damage.
export function landed(player, st, loc, fall, fx, now) {
    const boost = Math.max(st.jumpAmp, fx.jump) + 1;
    if (fall < checkCfg(IDS.nofall).minFall + boost || fx.resistance >= 3) return;
    if (hasAny(envAround(player.dimension, loc), SOFT_LANDING)) return;
    if (st.fallHurtTick >= now - 3) return; // already hurt by it
    st.pending = { tick: now, due: now + 4, fall, boost };
}

export function checkPendingFall(player, st, on, now) {
    const p = st.pending;
    if (!p || now < p.due) return;
    st.pending = undefined;
    if (!on.nofall || st.fallHurtTick >= p.tick - 3) return;
    if (st.hurtTick >= p.tick - 20 || !fallDamageOn()) return; // hurt just before: no fresh damage is due
    const amount = Math.max(1, Math.floor(p.fall - 3 - p.boost));
    hit(st, now, IDS.nofall, `fell ${p.fall.toFixed(1)} blocks, no damage`, { then: () => applyFallDamage(player, amount) });
}

// A slime block or bed just under a player whose fall turned into a rise: a bounce.
export function bouncedOff(dim, loc) {
    for (const dy of [0.2, 0.8, 1.6]) {
        const id = cellAt(dim, loc.x, loc.y - dy, loc.z)?.typeId ?? "";
        if (/slime|bed$/.test(id)) return true;
    }
    return false;
}

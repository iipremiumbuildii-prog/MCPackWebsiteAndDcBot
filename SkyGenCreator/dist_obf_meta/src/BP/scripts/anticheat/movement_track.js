// anticheat/movement_track.js - the per-tick movement pass behind anticheat/movement.js: one call per
// online, checked player. The record and what the checks share live in movement_state.js, the
// judgements in movement_checks.js, the block / entity lookups in movement_env.js.
//
// Server ticks and client ticks do not line up: a lagging client's moves arrive in a burst after a
// few ticks of standing still, sometimes split over two or three server ticks. A single-tick distance
// is therefore divided by the ticks the burst may stand for (capped at MAX_IDLE + 1), the speed check
// averages over a second of real time, and a tick the player did not move at all is never counted as
// air time (the server holds a stalled client still, mid-jump too). Anything over TELEPORT blocks in
// one tick is a teleport (warps, /spawn, tpa ...): the tracker starts over there (contract).
import { checkCfg, isExempt } from "./core.js";
import { bouncedOff, checkFrozen, checkHighJump, checkHover, checkJesus, checkPendingFall, checkPhase, checkSpeed, checkStep, HIST, landed, noteTeleport, runningFast } from "./movement_checks.js";
import { cellAt, entityUnder, groundTags, isRiding, isSolidCell, moveEffects, onLiquidSurface, supported } from "./movement_env.js";
import { cooled, explainedVertical, flushQueue, getState, hit, IDS, newState, putState, rebase, resetAir, resetSpeed, TELEPORT } from "./movement_state.js";

export { fallenSoFar, forgetMovement, IDS, noteHurt, pruneMovement, stateOf, TELEPORT, VANILLA_JUMP } from "./movement_state.js";

const MAX_IDLE = 10; // a burst after standing still is spread over at most this many ticks + 1
const BURST_TICKS = 3; // the rest of a burst may arrive this many server ticks after its first part
const PROBE_EVERY = 5; // ticks between two "is there ground under the feet" probes
const LANDING_PROBE_AIR = 10; // a landing after this many air ticks must have something under it

/**
 * One tick for one player. `on`: which movement checks apply to them ({ fly: true, ... }); `lag`: how
 * many 50 ms ticks this server tick stood for (movement.js lagScale).
 */
export function trackPlayer(player, on, now, lag = 1) {
    const loc = player.location;
    const dim = player.dimension;
    const st = getState(player.id);
    if (!st) return putState(player.id, newState(loc, dim.id));
    if (st.dimId !== dim.id || now < st.skipUntil) return rebase(st, loc, dim.id);

    const ground = player.isOnGround === true;
    const climbing = player.isClimbing === true;
    const fx = moveEffects(player);
    const flying = player.isFlying === true;

    // Grace windows: states in which movement follows other rules (or a pack feature moved them).
    // Worked out first, so last tick's queued flags are dropped when an exemption arrived since.
    const allReason = player.isGliding ? 40 : isRiding(player) || player.isSleeping ? 20 : player.isInWater || player.isSwimming ? 20 : 0;
    if (allReason) st.graceAll = Math.max(st.graceAll, now + allReason);
    if (isExempt(player, "move")) st.graceAll = Math.max(st.graceAll, now + 1);
    if (fx.levitation >= 0 || fx.slowFalling >= 0) st.graceV = Math.max(st.graceV, now + 40);
    if (climbing) st.graceV = Math.max(st.graceV, now + 10);
    // Jump Boost is NOT a grace window: it raises the high-jump line, the hover air time and the NoFall
    // height instead. Remembered for a second, so an effect running out mid-jump still counts.
    if (fx.jump >= 0) {
        st.jumpSeenAmp = fx.jump;
        st.jumpSeenUntil = now + 20;
    }
    const jumpNow = fx.jump >= 0 ? fx.jump : now < (st.jumpSeenUntil ?? 0) ? st.jumpSeenAmp : -1;
    if (flushQueue(player, st, now, now < st.graceAll)) return rebase(st, loc, dim.id); // set back: wait for it

    const prev = st.last;
    const dx = loc.x - prev.x;
    const dy = loc.y - prev.y;
    const dz = loc.z - prev.z;
    const h = Math.hypot(dx, dz);
    const d3 = Math.hypot(h, dy);
    if (d3 > TELEPORT) {
        rebase(st, loc, dim.id);
        if (on.speed && now >= st.graceAll && !flying) noteTeleport(st, now); // counted, never judged as a move
        return;
    }
    const moved = d3 > 1e-4;
    const idleBefore = Math.min(st.idle, MAX_IDLE);
    const span = (moved ? idleBefore + 1 : 1) * lag;
    if (moved && idleBefore > 0) st.burst = { at: now, span: idleBefore + 1 };
    const inBurst = !!st.burst && now - st.burst.at <= BURST_TICKS;
    const burstSpan = inBurst ? Math.max(span, st.burst.span * lag) : span;
    st.idle = moved ? 0 : Math.min(st.idle + 1, 1000);
    st.last = { x: loc.x, y: loc.y, z: loc.z };

    if (flying) {
        // Survival flight (only /ability mayfly allows it): one flag per second while it lasts.
        st.flying++;
        if (on.fly && checkCfg(IDS.fly).survivalFlight && st.flying >= 10 && cooled(st, IDS.fly, now) && now >= st.graceAll) {
            hit(st, now, IDS.fly, "flying in survival");
            st.flying = 0;
        }
        st.flyGrace = now + 20; // the other checks wait until a second after the flight
    } else st.flying = 0;
    const all = now < st.graceAll || now < (st.flyGrace ?? 0);
    const vert = all || now < st.graceV;

    if (all) {
        resetAir(st, loc.y);
        resetSpeed(st);
        st.jumps = [];
        st.bodyCell = undefined;
        st.phaseIn = undefined;
        st.waterTicks = 0;
        st.fakeGround = 0;
        st.frozen = 0;
        st.pending = undefined;
        st.takeoff = ground ? { x: loc.x, y: loc.y, z: loc.z, dimId: dim.id } : undefined;
        st.ground = ground;
        return;
    }

    // A "landing" after a long air phase with nothing under the feet (no block, gate, ghast or boat)
    // is a ground claim over thin air - a fly hack tapping the ground: one more air tick.
    let onGround = ground;
    if (ground && !st.ground && !vert && !climbing && st.air >= LANDING_PROBE_AIR && !supported(dim, loc) && !(on.jesus && onLiquidSurface(dim, loc)) && !entityUnder(player, loc)) onGround = false;

    // A landing: a bounce block under the feet gives the vertical checks time; a long fall is
    // remembered for NoFall (the damage event must follow within a few ticks).
    if (onGround && !st.ground) {
        const g = groundTags(player, loc);
        if (g.has("slime") || g.has("bed")) st.graceV = Math.max(st.graceV, now + 60);
        else if (on.nofall && !vert) landed(player, st, loc, st.peakY - loc.y, fx, now);
    }
    checkPendingFall(player, st, on, now);

    // Speed (horizontal, every tick: standing still is part of the average), then phase.
    if (on.speed) checkSpeed(player, st, loc, h, burstSpan, lag, ground, fx, now);
    if (on.phase && moved) checkPhase(player, st, loc, d3, prev, burstSpan, fx.speed, now);

    if (vert || onGround || climbing) {
        if (onGround && on.step && !vert && st.ground && dy > 0 && dy <= 3) checkStep(player, st, loc, dy, h, burstSpan, prev, now);
        resetAir(st, loc.y);
        st.frozen = 0;
        if (onGround) st.takeoff = { x: loc.x, y: loc.y, z: loc.z, dimId: dim.id };
    } else if (!moved) {
        if (on.fly) checkFrozen(player, st, loc, now); // held still in the air: lag, unless it lasts
    } else {
        st.frozen = 0;
        st.air++;
        st.jumpAmp = Math.max(st.jumpAmp, jumpNow);
        if (st.prevDy < -0.3 && dy > 0.05 && bouncedOff(dim, loc)) {
            st.graceV = Math.max(st.graceV, now + 60);
            resetAir(st, loc.y);
        } else {
            st.peakY = Math.max(st.peakY, loc.y);
            st.hist.push(loc.y);
            if (st.hist.length > HIST) st.hist.shift();
            st.prevDy = dy / span;
            if (on.fly) checkHover(player, st, loc, on, now);
            if (on.highjump) checkHighJump(player, st, loc, now);
        }
    }
    if (on.jesus && (now & 1) === 0) checkJesus(player, st, loc, dy, now);

    // Every few ticks on the ground: is there really something under the feet? Keeps the safe spot
    // (setback target) fresh and catches a client that claims ground over thin air. The count only
    // starts over when a probe finds support (an air tick in between does not wipe it).
    if (ground && now >= (st.probeAt ?? 0)) {
        st.probeAt = now + PROBE_EVERY;
        if (supported(dim, loc)) {
            st.fakeGround = 0;
            // Not while running fast: a speed hacker is set back to where the run began.
            if (!runningFast(st) && !isSolidCell(cellAt(dim, loc.x, loc.y + 0.5, loc.z))) st.safe = { x: loc.x, y: loc.y, z: loc.z, dimId: dim.id };
        } else if (on.fly && checkCfg(IDS.fly).fakeGround && !vert && !(on.jesus && onLiquidSurface(dim, loc))) {
            st.fakeGround++;
            if (st.fakeGround >= 10 && cooled(st, IDS.fly, now)) {
                st.fakeGround = 0;
                if (!explainedVertical(player, st, loc, now)) hit(st, now, IDS.fly, "standing on air");
            }
        }
    }
    st.ground = onGround;
}

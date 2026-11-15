// anticheat/blocks_track.js - where a block click may have been made from (anticheat/blocks.js).
//
// A click the client sent just before the server moved the player - a warp, /spawn, tpa, a duel or
// arena, a plot turn-away, the cinema camera, a class blink, the anti-cheat's own movement setback -
// arrives after the move and would be measured from the new spot. Most of those teleports never call
// exempt(), so the block checks find them themselves: every tick each checked player's eye position
// is sampled, and a sudden step (a "jump": more than JUMP blocks in one tick AND more than twice the
// tick before's step + 1, so steady elytra flight, falling or an ice boat never count) is remembered
// for JUMP_TICKS together with the eye position from before it. Block Reach then measures from the
// nearest of the current eye and those earlier eyes; the aim checks (they need the view the click
// was made with, and a teleport may turn the player) skip that second.
//
// Cost: one getHeadLocation() per checked player per tick, nothing when the checks that read it
// (Block Reach, Scaffold, Break Angle) are all off.
import { isChecked } from "./core.js";

export const JUMP = 2; // blocks in one tick: more than walking, sprinting, jumping or a short fall
const SPIKE = 1; // ... and more than twice the step the tick before plus this
export const JUMP_TICKS = 20; // clicks sent before a jump arrive within 1 s of it (slow connections)
const JUMPS_KEPT = 4;

// player id -> { eye, dim, step, jumps: [{ tick, eye }] }
const tracks = new Map();

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const copy = (v) => ({ x: v.x, y: v.y, z: v.z });

function isJump(step, before) {
    return step > JUMP && step > before * 2 + SPIKE; // a dimension change is an infinite step
}

/** One tick (blocks.js): sample the eyes of every checked player in `players`. */
export function sampleEyes(players, tick) {
    for (const p of players) {
        if (!isChecked(p)) {
            tracks.delete(p.id);
            continue;
        }
        const eye = p.getHeadLocation();
        const dim = p.dimension.id;
        const t = tracks.get(p.id);
        if (!t) {
            tracks.set(p.id, { eye: copy(eye), dim, step: 0, jumps: [] });
            continue;
        }
        const step = t.dim === dim ? dist(eye, t.eye) : Infinity;
        if (isJump(step, t.step)) t.jumps.push({ tick, eye: t.eye });
        while (t.jumps.length && (t.jumps.length > JUMPS_KEPT || tick - t.jumps[0].tick > JUMP_TICKS)) t.jumps.shift();
        t.eye = copy(eye);
        t.dim = dim;
        t.step = Number.isFinite(step) ? step : 0;
    }
}

/**
 * Where a click arriving now may have been made from: { eyes: [the current eye, then any eye from
 * before a jump in the last JUMP_TICKS], jumped }. A jump this tick that the sampler has not seen
 * yet (the teleport ran earlier in this tick) counts too.
 */
export function clickOrigins(player, tick) {
    const eye = player.getHeadLocation();
    const eyes = [eye];
    const t = tracks.get(player.id);
    if (!t) return { eyes, jumped: false };
    let jumped = false;
    const step = t.dim === player.dimension.id ? dist(eye, t.eye) : Infinity;
    if (isJump(step, t.step)) {
        eyes.push(t.eye);
        jumped = true;
    }
    for (const j of t.jumps) {
        if (tick - j.tick > JUMP_TICKS) continue;
        eyes.push(j.eye);
        jumped = true;
    }
    return { eyes, jumped };
}

/** Forget one player's samples (they left), or everyone's. */
export function forgetEyes(id) {
    if (id === undefined) tracks.clear();
    else tracks.delete(id);
}

// anticheat/combat_track.js - what the combat checks (anticheat/combat.js) need to know about time and
// motion, sampled once a tick:
//   * the wall clock of the last ticks: a lag spike (a WorldEdit paste, a mine reset, a slow tick) makes
//     the game hand over a backlog of clicks in one tick - counted per real second, not per 20 ticks,
//     they are what they were;
//   * where every online player stood in the last few ticks: the attacker saw the target where it was
//     a few ticks ago (ping + the game's smoothing of other players), and a knocked-back, launched or
//     pushed player has really moved since - reach / aim / walls judge every recent position;
//   * teleports: a jump in one tick that no running, launch or knockback explains (a warp, /spawn, tpa,
//     a class blink, a pearl, respawn, a dimension change). For a moment after one the two clients are
//     out of step, so reach / aim / walls are not judged at all.
// Cost: two property reads per online player per tick, only while a geometry check is on.
import { world } from "@minecraft/server";

const RING = 64; // ticks of wall clock kept
const HISTORY = 6; // positions kept per player (the last 6 ticks)
export const TP_STEP = 2.5; // blocks in one tick beyond twice the last step: a teleport
export const TP_GRACE = 20; // ticks after a teleport in which reach / aim / walls are not judged
const FORGET_TICKS = 100; // a player not sampled for 5 s is forgotten

const clock = new Array(RING); // tick % RING -> { t: tick, ms: Date.now() }
const tracks = new Map(); // player id -> { dim, hist: [{ x, y, z, t }] oldest first, step, h, v, tpAt, seen }

const mod = (n) => ((n % RING) + RING) % RING;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Note the wall clock of this tick (call once a tick). */
export function noteClock(now) {
    clock[mod(now)] = { t: now, ms: Date.now() };
}

/** Real milliseconds the last `ticks` ticks took (ticks * 50 when the clock was not running then). */
export function realMs(now, ticks) {
    const e = clock[mod(now - ticks)];
    if (!e || e.t !== now - ticks) return ticks * 50;
    return Math.max(0, Date.now() - e.ms);
}

function readPos(player) {
    try {
        const l = player.location;
        const dim = player.dimension?.id;
        if (!l || ![l.x, l.y, l.z].every(Number.isFinite)) return undefined;
        return { x: l.x, y: l.y, z: l.z, dim };
    } catch {
        return undefined;
    }
}

// Did the player jump from `last` to `pos` in a way no movement explains?
function jumped(tr, last, pos, now) {
    const dt = Math.max(1, now - last.t);
    return dist(last, pos) > (TP_STEP + 2 * tr.step) * dt;
}

/** Record where this player is now (once a tick per online player). */
export function samplePlayer(player, now) {
    const pos = readPos(player);
    if (!pos) return;
    let tr = tracks.get(player.id);
    if (!tr) {
        tr = { dim: pos.dim, hist: [], step: 0, h: 0, v: 0, tpAt: undefined, seen: now };
        tracks.set(player.id, tr);
    }
    tr.seen = now;
    if (tr.dim !== pos.dim) {
        tr.dim = pos.dim;
        tr.hist = [];
        tr.step = tr.h = tr.v = 0;
        tr.tpAt = now;
    }
    const last = tr.hist[tr.hist.length - 1];
    if (last && last.t === now) tr.hist.pop();
    else if (last) {
        const dt = Math.max(1, now - last.t);
        if (jumped(tr, last, pos, now)) {
            tr.tpAt = now;
            tr.step = tr.h = tr.v = 0; // the jump itself is no speed: the next real step is judged on its own
        } else {
            tr.step = dist(last, pos) / dt;
            tr.h = Math.hypot(pos.x - last.x, pos.z - last.z) / dt;
            tr.v = (pos.y - last.y) / dt;
        }
    }
    tr.hist.push({ x: pos.x, y: pos.y, z: pos.z, t: now });
    if (tr.hist.length > HISTORY) tr.hist.shift();
}

/** Sample every online player (the per-tick job). */
export function sampleAll(now) {
    for (const p of world.getAllPlayers()) samplePlayer(p, now);
    if (now % 200 === 0) for (const [id, tr] of tracks) if (now - tr.seen > FORGET_TICKS) tracks.delete(id);
}

/**
 * Was this player teleported in the last TP_GRACE ticks? Also compares where they are right now with
 * the last sample, so a teleport earlier in this very tick (even after this tick's sample) counts too.
 * Mobs are never tracked (false).
 */
export function teleportedRecently(player, now) {
    const tr = tracks.get(player?.id);
    if (!tr) return false;
    const last = tr.hist[tr.hist.length - 1];
    const pos = last && readPos(player);
    if (pos && (pos.dim !== tr.dim || jumped(tr, last, pos, now))) tr.tpAt = now;
    return tr.tpAt !== undefined && now - tr.tpAt < TP_GRACE;
}

/**
 * Where this player was in the last `ticks` ticks, as offsets from where they are now ({x,y,z} to add
 * to a point of theirs). Empty when nothing is known. `covered` is true when the samples reach back the
 * whole window (the player was online and sampled all along).
 */
export function pastOffsets(player, now, ticks) {
    const tr = tracks.get(player?.id);
    const pos = tr && readPos(player);
    if (!pos || pos.dim !== tr.dim) return { offsets: [], covered: false };
    const offsets = [];
    for (const h of tr.hist) {
        if (h.t < now - ticks) continue;
        const o = { x: h.x - pos.x, y: h.y - pos.y, z: h.z - pos.z };
        if (Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z) > 0.01) offsets.push(o);
    }
    const first = tr.hist[0];
    return { offsets, covered: !!first && first.t <= now - ticks + 1 };
}

/** How far this player really moved last tick: { h: horizontal, v: vertical (signed) } blocks per tick. */
export function stepOf(player) {
    const tr = tracks.get(player?.id);
    return { h: tr?.h ?? 0, v: tr?.v ?? 0 };
}

export function forgetTrack(id) {
    tracks.delete(id);
}

/** Forget every player's track (tests). */
export function resetTracks() {
    tracks.clear();
}

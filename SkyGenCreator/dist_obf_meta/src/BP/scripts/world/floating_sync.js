// world/floating_sync.js — one sg:hologram entity per floating display, and its name tag.
//
// Entities are found by a per-display tag (sgholo:<id>), not by a remembered reference alone, so a
// chunk unload, a /kill, a script reload or a world restart all end the same way: the next look at
// the display finds its entity again, or spawns exactly one.
//
// OWNERSHIP: other modules spawn sg:hologram labels of their own (crates "sgcrate:<id>", mines
// "sgmine:<id>", graves "sggrave:<id>" ...). This file only ever touches an entity that carries the
// "sgholo" tag family; one without it is somebody else's and is never removed, moved or renamed.
//
// The work is spread out on purpose:
//   - a display is rebuilt only when it is due (its own refresh interval), at most PER_TICK of them
//     in any one tick, the longest-waiting first; a display seen for the first time starts at a
//     staggered point of its interval, so a restart does not make every board due at once;
//   - a display whose chunk is not loaded costs one getBlock() and is looked at again later;
//   - a name tag is written only when its text actually changed;
//   - a title animation re-composes the cached pieces (no re-sort) at most once per ANIM_TICKS,
//     each display on its own phase, and only while its chunk is loaded;
//   - the orphan / duplicate / killed-entity audit runs one dimension at a time.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { clamp, DIM_IDS } from "../core/util.js";
import { ANIM_TICKS, composeTag, floatingContext, isAnimated, isDynamic, renderPieces } from "./floating_render.js";

export const ENTITY_ID = "sg:hologram";
export const TAG_FAMILY = "sgholo";
export const TAG_PREFIX = "sgholo:";

export const PER_TICK = 2; // displays rebuilt per tick, at most
const MAX_VISITS = 8; // displays looked at per tick, at most (unloaded ones cost a getBlock only)
const AUDIT_EVERY = 200; // each dimension is audited every 10 s, the three of them staggered
const UNLOADED_RETRY = 40; // an unloaded display is looked at again after 2 s
// A missing entity must still be missing this long (with its chunk loaded) before one is spawned:
// right after a chunk loads, its entities can arrive a moment after its blocks, and spawning in that
// window would leave two. (A duplicate that slips through anyway is removed by the audit.)
const RESPAWN_GRACE = 40;
const STATIC_EVERY = 30; // seconds between checks of a display whose text never changes by itself
const TEXT_EVERY = 5; // seconds, text with placeholders
const FALLBACK_CHARS = 256;

let listDefs = () => [];
const states = new Map(); // display id -> { due, phase, ent, missingSince, text, pieces }
const nextAudit = [0, 0, 0];
let profiler; // an optional clock the harness sets to measure the per-tick cost; never set in game

export const syncStats = {
    ticks: 0,
    rebuilt: 0,
    writes: 0,
    animWrites: 0,
    spawns: 0,
    removed: 0,
    unloadedSkips: 0,
    maxRebuiltInTick: 0,
    totalMs: 0,
    maxMs: 0,
};

export function setProfiler(clock) {
    profiler = clock;
}

// ------------------------------------------------------------------------------------ helpers

export function intervalTicks(def) {
    if (def.kind === "board") return clamp(Math.round(def.board?.every ?? 10), 5, 120) * 20;
    return (isDynamic(def) ? clamp(Math.round(def.every ?? TEXT_EVERY), 1, 120) : STATIC_EVERY) * 20;
}

function hash(text) {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    return Math.abs(h);
}

function stateOf(def, now) {
    let st = states.get(def.id);
    if (!st) {
        const phase = hash(def.id);
        st = { due: now + 1 + (phase % intervalTicks(def)), phase, ent: undefined, missingSince: undefined, text: undefined, pieces: undefined };
        states.set(def.id, st);
    }
    return st;
}

// The animation frame a display is on: each display steps on its own phase, so animated displays
// do not all rewrite their tags in the same tick.
function frameOf(def, st, now) {
    return isAnimated(def) ? Math.floor((now + st.phase) / ANIM_TICKS) : undefined;
}

function dimensionOf(def) {
    try {
        return world.getDimension(def.dim);
    } catch (e) {
        warnThrottled(`floating.dimension.${def.dim}`, e);
        return undefined;
    }
}

// getBlock() is undefined in an unloaded chunk (and throws outside the height range, hence the clamp).
export function isLoaded(dim, pos) {
    const range = dim.heightRange;
    const y = clamp(Math.floor(pos.y), range.min, range.max);
    return dim.getBlock({ x: Math.floor(pos.x), y, z: Math.floor(pos.z) }) !== undefined;
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function removeEntity(ent) {
    try {
        ent.remove();
        syncStats.removed++;
    } catch (e) {
        warnThrottled("floating.remove", e);
    }
}

function findEntities(dim, id) {
    return dim.getEntities({ type: ENTITY_ID, tags: [TAG_PREFIX + id] });
}

// Several entities for one display: keep the one nearest its position, remove the rest.
function keepOne(ents, pos) {
    if (ents.length === 1) return ents[0];
    const sorted = [...ents].sort((a, b) => distance(a.location, pos) - distance(b.location, pos));
    for (const extra of sorted.slice(1)) removeEntity(extra);
    return sorted[0];
}

function liveEntity(def, dim, st) {
    if (st.ent) {
        if (st.ent.isValid) return st.ent;
        st.ent = undefined;
    }
    const ents = findEntities(dim, def.id);
    if (ents.length) st.ent = keepOne(ents, def.pos);
    return st.ent;
}

function writeTag(ent, text) {
    try {
        ent.nameTag = text;
        syncStats.writes++;
    } catch (e) {
        // The engine refused the text (a length limit the typings do not document?): show the start
        // of it rather than leave the old text standing.
        warnThrottled("floating.nametag", e);
        try {
            ent.nameTag = text.slice(0, FALLBACK_CHARS);
            syncStats.writes++;
        } catch (e2) {
            warnThrottled("floating.nametag.short", e2);
        }
    }
}

function spawnFor(def, dim, text) {
    try {
        const ent = dim.spawnEntity(ENTITY_ID, def.pos);
        ent.addTag(TAG_FAMILY);
        ent.addTag(TAG_PREFIX + def.id);
        writeTag(ent, text);
        syncStats.spawns++;
        return ent;
    } catch (e) {
        warnThrottled("floating.spawn", e);
        return undefined;
    }
}

// ------------------------------------------------------------------------------------ refresh

// Statuses: "hidden" | "unloaded" | "missing" (waiting out the grace) | "failed" | "same" | "written" | "spawned".
const REBUILT = new Set(["same", "written", "spawned"]);

function refresh(def, now, ctxOf, { spawnNow = false, fresh = false } = {}) {
    if (def.hidden) return "hidden";
    const st = stateOf(def, now);
    const dim = dimensionOf(def);
    if (!dim) {
        st.due = now + AUDIT_EVERY;
        return "failed";
    }
    if (!isLoaded(dim, def.pos)) {
        st.ent = undefined;
        st.missingSince = undefined;
        st.due = now + UNLOADED_RETRY;
        syncStats.unloadedSkips++;
        return "unloaded";
    }
    let ent = liveEntity(def, dim, st);
    if (!ent && !spawnNow) {
        st.missingSince ??= now;
        if (now - st.missingSince < RESPAWN_GRACE) {
            st.due = st.missingSince + RESPAWN_GRACE;
            return "missing";
        }
    }
    st.pieces = renderPieces(def, ctxOf(), fresh);
    const text = composeTag(def, st.pieces, frameOf(def, st, now));
    syncStats.rebuilt++;
    st.missingSince = undefined;
    st.due = now + intervalTicks(def);
    st.text = text;
    if (!ent) {
        ent = spawnFor(def, dim, text);
        if (!ent) {
            st.due = now + UNLOADED_RETRY;
            return "failed";
        }
        st.ent = ent;
        return "spawned";
    }
    if (ent.nameTag === text) return "same";
    writeTag(ent, text);
    return "written";
}

// One animation frame for every animated display whose turn it is (each on its own phase): the
// cached pieces are re-composed - no placeholder or leaderboard work - and the tag is written only
// if this frame differs from the last one and the display's chunk is loaded.
function animateStep(now, list) {
    for (const def of list) {
        if (def.hidden || !isAnimated(def)) continue;
        const st = states.get(def.id);
        if (!st?.pieces || !st.ent || (now + st.phase) % ANIM_TICKS !== 0) continue;
        if (!st.ent.isValid) {
            st.ent = undefined;
            continue;
        }
        const dim = dimensionOf(def);
        if (!dim || !isLoaded(dim, def.pos)) continue;
        const text = composeTag(def, st.pieces, frameOf(def, st, now));
        if (text === st.text) continue;
        writeTag(st.ent, text);
        syncStats.animWrites++;
        st.text = text;
    }
}

// ---------------------------------------------------------------------------------------- audit

// undefined = not ours (no sgholo tag at all); null = ours but no usable id; else the display id.
function ownedId(ent) {
    let ours = false;
    for (const tag of ent.getTags()) {
        if (tag.startsWith(TAG_PREFIX)) return tag.slice(TAG_PREFIX.length) || null;
        if (tag === TAG_FAMILY) ours = true;
    }
    return ours ? null : undefined;
}

// Every sg:hologram entity of OURS loaded in one dimension: remove orphans (no display, a hidden
// one, or one that lives in another dimension now), keep one per display, put strays back in
// place, and start the respawn clock for displays whose entity is gone (killed, or never spawned).
// Entities without the sgholo tag family belong to other modules and are skipped entirely.
function auditDimension(dimId, now, list) {
    let dim;
    try {
        dim = world.getDimension(dimId);
    } catch (e) {
        warnThrottled(`floating.audit.${dimId}`, e);
        return;
    }
    const byId = new Map(list.map((d) => [d.id, d]));
    const found = new Map(); // display id -> entities
    for (const ent of dim.getEntities({ type: ENTITY_ID })) {
        const id = ownedId(ent);
        if (id === undefined) continue; // a crate / mine / grave label, not a floating display
        const def = id === null ? undefined : byId.get(id);
        if (!def || def.hidden || def.dim !== dimId) {
            removeEntity(ent);
            continue;
        }
        const bucket = found.get(id);
        if (bucket) bucket.push(ent);
        else found.set(id, [ent]);
    }
    for (const def of list) {
        if (def.hidden || def.dim !== dimId) continue;
        const st = stateOf(def, now);
        const ents = found.get(def.id);
        if (ents) {
            const keep = keepOne(ents, def.pos);
            st.ent = keep;
            st.missingSince = undefined;
            if (distance(keep.location, def.pos) > 0.01) {
                try {
                    keep.teleport(def.pos);
                } catch (e) {
                    warnThrottled("floating.teleport", e);
                }
            }
            // Someone else changed the text: put it right on the next tick instead of next interval.
            if (st.text !== undefined && keep.nameTag !== st.text) st.due = Math.min(st.due, now);
            continue;
        }
        st.ent = undefined;
        if (!isLoaded(dim, def.pos)) continue;
        st.missingSince ??= now;
        st.due = Math.min(st.due, st.missingSince + RESPAWN_GRACE);
    }
}

function auditStep(now, list) {
    for (let i = 0; i < DIM_IDS.length; i++) {
        if (now < nextAudit[i]) continue;
        nextAudit[i] = now + AUDIT_EVERY;
        auditDimension(DIM_IDS[i], now, list);
        return; // one dimension per tick
    }
}

// ----------------------------------------------------------------------------------- scheduler

export function tickSync() {
    const t0 = profiler ? profiler() : 0;
    const now = system.currentTick;
    const list = listDefs();
    auditStep(now, list);
    let due;
    for (const def of list) {
        if (def.hidden) continue;
        if (stateOf(def, now).due <= now) (due ??= []).push(def);
    }
    let rebuilt = 0;
    if (due) {
        due.sort((a, b) => states.get(a.id).due - states.get(b.id).due);
        let ctx;
        const ctxOf = () => (ctx ??= floatingContext(world.getAllPlayers()));
        let visits = 0;
        for (const def of due) {
            if (rebuilt >= PER_TICK || visits >= MAX_VISITS) break;
            visits++;
            if (REBUILT.has(refresh(def, now, ctxOf))) rebuilt++;
        }
    }
    animateStep(now, list);
    syncStats.ticks++;
    syncStats.maxRebuiltInTick = Math.max(syncStats.maxRebuiltInTick, rebuilt);
    if (profiler) {
        const ms = profiler() - t0;
        syncStats.totalMs += ms;
        syncStats.maxMs = Math.max(syncStats.maxMs, ms);
    }
}

// Called once from init(), after worldLoad: adopt whatever entities already exist (a reload or a
// restart leaves them in the world), then keep everything in step every tick.
export function startSync(defsFn) {
    listDefs = defsFn;
    const now = system.currentTick;
    const list = listDefs();
    for (let i = 0; i < DIM_IDS.length; i++) {
        auditDimension(DIM_IDS[i], now, list);
        nextAudit[i] = now + Math.round(((i + 1) * AUDIT_EVERY) / DIM_IDS.length);
    }
    every(1, "floating.tick", tickSync);
}

// ------------------------------------------------------------------------ explicit operations

function nowCtx() {
    let ctx;
    return () => (ctx ??= floatingContext(world.getAllPlayers()));
}

// Create / show / edit / "Refresh now": spawn at once if there is no entity (the admin is right
// there, nothing can be about to load) and re-read every leaderboard row. Returns the status.
export function refreshNow(def) {
    return refresh(def, system.currentTick, nowCtx(), { spawnNow: true, fresh: true });
}

// Remove this display's entities that are loaded; any in an unloaded chunk are removed by the audit
// once their chunk loads (as orphans, or as the far duplicate after a move).
export function despawn(def) {
    states.delete(def.id);
    const dim = dimensionOf(def);
    if (!dim) return;
    for (const ent of findEntities(dim, def.id)) removeEntity(ent);
}

// After a same-dimension move or a nudge: teleport the entity (no flicker), or spawn one.
export function placeEntity(def) {
    if (def.hidden) return "hidden";
    const st = stateOf(def, system.currentTick);
    const dim = dimensionOf(def);
    if (!dim || !isLoaded(dim, def.pos)) return refreshNow(def);
    const ent = liveEntity(def, dim, st);
    if (!ent) return refreshNow(def);
    try {
        ent.teleport(def.pos);
    } catch (e) {
        warnThrottled("floating.teleport", e);
    }
    return "moved";
}

// For the admin screens: "shown" | "hidden" | "unloaded" | "missing".
export function displayStatus(def) {
    if (def.hidden) return "hidden";
    const dim = dimensionOf(def);
    if (!dim || !isLoaded(dim, def.pos)) return "unloaded";
    return liveEntity(def, dim, stateOf(def, system.currentTick)) ? "shown" : "missing";
}

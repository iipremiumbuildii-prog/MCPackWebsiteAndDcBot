// fogdome/store.js - the fog domes of this world and the one sg:fog_dome entity that shows each.
//
// The Store "fogdomes" is the truth: { next, list: [{ id, dim, x, y, z, r, c }] } (r = radius in
// blocks, c = palette colour key). Each dome's entity carries the dome id in the dynamic property
// ID_PROP, and its look in the client-synced entity properties sg:radius and sg:r/g/b (the model is
// scaled and tinted from those - see tools/fog_dome/make.mjs).
//
// A sync pass every SYNC_TICKS looks at every sg:fog_dome entity in the three dimensions and makes
// the world match the Store: one entity per dome, at its centre, with its look; a dome whose entity
// is missing (a /kill, a lost chunk) gets a new one once its chunk has been loaded for RESPAWN_GRACE
// (entities can arrive a moment after the blocks of a chunk that just loaded); an entity of a removed
// dome is removed; one with no id at all (someone ran /summon sg:fog_dome) becomes a new dome.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { clamp, DIM_IDS } from "../core/util.js";
import { DEFAULT_COLOR, DEFAULT_RADIUS, MAX_DOMES, clampRadius, colorByRgb, colorOf } from "./palette.js";

export const DOME_TYPE = "sg:fog_dome";
export const ID_PROP = "sg:fog_dome_id";
export const DOME_TAG = "sg_fog_dome";
export const SYNC_TICKS = 40;
export const RESPAWN_GRACE = 40;
const VIEW_REACH = 320; // blocks: the view ray finds a dome's shell this far away

const store = new Store("fogdomes", () => ({ next: 1, list: [] }));
const missingSince = new Map(); // dome id -> tick its chunk was first seen loaded without its entity

const round2 = (n) => Math.round(n * 100) / 100;
const copy = (d) => ({ ...d });
const centreOf = (d) => ({ x: d.x, y: d.y, z: d.z });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function listDomes() {
    return store.data.list.map(copy);
}

export function getDome(id) {
    const d = store.data.list.find((x) => x.id === id);
    return d ? copy(d) : undefined;
}

function dimension(id) {
    try {
        return world.getDimension(id);
    } catch (e) {
        warnThrottled(`fogdome.dimension.${id}`, e);
        return undefined;
    }
}

// A centre inside the dimension's height range (getBlock throws outside it; max is exclusive).
function fitHeight(dim, loc) {
    const r = dim.heightRange;
    return { x: round2(loc.x), y: round2(clamp(loc.y, r.min, r.max - 1)), z: round2(loc.z) };
}

// getBlock() is undefined in a chunk that is not loaded.
function loaded(dim, loc) {
    try {
        const r = dim.heightRange;
        const y = clamp(Math.floor(loc.y), r.min, r.max - 1);
        return dim.getBlock({ x: Math.floor(loc.x), y, z: Math.floor(loc.z) }) !== undefined;
    } catch {
        return false;
    }
}

// --- the entity -----------------------------------------------------------------------------------

function idOf(ent) {
    try {
        const v = ent.getDynamicProperty(ID_PROP);
        return typeof v === "number" ? v : undefined;
    } catch {
        return undefined;
    }
}

function setProp(ent, name, value) {
    try {
        if (ent.getProperty(name) !== value) ent.setProperty(name, value);
    } catch (e) {
        warnThrottled("fogdome.property", e);
    }
}

function applyLook(ent, d) {
    const [r, g, b] = colorOf(d.c).rgb;
    setProp(ent, "sg:radius", d.r);
    setProp(ent, "sg:r", r);
    setProp(ent, "sg:g", g);
    setProp(ent, "sg:b", b);
}

function removeEntity(ent) {
    try {
        ent.remove();
    } catch (e) {
        warnThrottled("fogdome.remove", e);
    }
}

function spawnFor(d, dim) {
    try {
        const ent = dim.spawnEntity(DOME_TYPE, centreOf(d), { initialPersistence: true });
        ent.setDynamicProperty(ID_PROP, d.id);
        ent.addTag(DOME_TAG);
        applyLook(ent, d);
        missingSince.delete(d.id);
        return ent;
    } catch (e) {
        warnThrottled("fogdome.spawn", e);
        return undefined;
    }
}

// One dome against the entities found for it in its dimension (nearest first is kept).
function settle(d, dim, mine, now, force) {
    const c = centreOf(d);
    mine.sort((a, b) => dist(a.location, c) - dist(b.location, c));
    const [keep, ...extra] = mine;
    for (const e of extra) removeEntity(e);
    if (keep) {
        missingSince.delete(d.id);
        if (dist(keep.location, c) > 0.05) {
            if (!loaded(dim, c)) return removeEntity(keep); // its new place spawns one when it loads
            try {
                keep.teleport(c);
            } catch (e) {
                warnThrottled("fogdome.teleport", e);
            }
        }
        return applyLook(keep, d);
    }
    if (!loaded(dim, c)) return missingSince.delete(d.id);
    const since = missingSince.get(d.id);
    if (!force && since === undefined) return missingSince.set(d.id, now);
    if (!force && now - since < RESPAWN_GRACE) return undefined;
    return spawnFor(d, dim);
}

// Someone summoned a dome by hand: it becomes a dome of the list, looking as it does.
function adopt(ent, dimId) {
    const data = store.data;
    if (data.list.length >= MAX_DOMES) return removeEntity(ent);
    let radius = DEFAULT_RADIUS;
    let color = DEFAULT_COLOR;
    try {
        radius = clampRadius(ent.getProperty("sg:radius") ?? DEFAULT_RADIUS);
        const rgb = ["sg:r", "sg:g", "sg:b"].map((p) => ent.getProperty(p));
        color = colorByRgb(rgb)?.key ?? DEFAULT_COLOR;
    } catch {
        // no properties to read: the defaults
    }
    const loc = ent.location;
    const d = { id: data.next++, dim: dimId, x: round2(loc.x), y: round2(loc.y), z: round2(loc.z), r: radius, c: color };
    data.list.push(d);
    store.save();
    try {
        ent.setDynamicProperty(ID_PROP, d.id);
        ent.addTag(DOME_TAG);
    } catch (e) {
        warnThrottled("fogdome.adopt", e);
    }
    applyLook(ent, d);
}

// Make every loaded dimension match the list. `only` limits the pass to one dome (its dimension is
// still swept for strays); `force` spawns a missing entity at once, without the grace.
/** @param {{ only?: number, force?: boolean }} [options] */
export function syncDomes({ only = undefined, force = false } = {}) {
    const now = system.currentTick;
    const list = store.data.list;
    for (const dimId of DIM_IDS) {
        const dim = dimension(dimId);
        if (!dim) continue;
        let ents;
        try {
            ents = dim.getEntities({ type: DOME_TYPE });
        } catch (e) {
            warnThrottled("fogdome.entities", e);
            continue;
        }
        const groups = new Map();
        const loose = [];
        for (const e of ents) {
            const id = idOf(e);
            if (id === undefined) loose.push(e);
            else if (groups.has(id)) groups.get(id).push(e);
            else groups.set(id, [e]);
        }
        for (const d of list) {
            if (d.dim !== dimId) continue;
            const mine = groups.get(d.id) ?? [];
            groups.delete(d.id);
            if (only === undefined || only === d.id) settle(d, dim, mine, now, force && only === d.id);
        }
        for (const strays of groups.values()) for (const e of strays) removeEntity(e); // removed, or moved away
        for (const e of loose) adopt(e, dimId);
    }
}

// --- changes (every one saves and shows at once) ---------------------------------------------------

export function createDome({ dimId, location, radius, color }) {
    const data = store.data;
    if (data.list.length >= MAX_DOMES) return { ok: false, error: `There are already ${MAX_DOMES} fog domes - remove one first.` };
    const dim = dimension(dimId);
    if (!dim) return { ok: false, error: "That dimension is not available." };
    const at = fitHeight(dim, location);
    const d = { id: data.next++, dim: dimId, ...at, r: clampRadius(radius), c: colorOf(color).key };
    data.list.push(d);
    store.save();
    syncDomes({ only: d.id, force: true });
    return { ok: true, dome: copy(d) };
}

// patch: { radius?, color?, dimId? + location? }
export function updateDome(id, patch) {
    const d = store.data.list.find((x) => x.id === id);
    if (!d) return { ok: false, error: "That fog dome is gone." };
    if (patch.radius !== undefined) d.r = clampRadius(patch.radius);
    if (patch.color !== undefined) d.c = colorOf(patch.color).key;
    if (patch.location) {
        const dim = dimension(patch.dimId ?? d.dim);
        if (!dim) return { ok: false, error: "That dimension is not available." };
        Object.assign(d, { dim: dim.id }, fitHeight(dim, patch.location));
    }
    store.save();
    syncDomes({ only: d.id, force: true });
    return { ok: true, dome: copy(d) };
}

export function removeDome(id) {
    const data = store.data;
    const i = data.list.findIndex((x) => x.id === id);
    if (i < 0) return { ok: false, error: "That fog dome is gone." };
    const [d] = data.list.splice(i, 1);
    store.save();
    missingSince.delete(id);
    syncDomes({ only: -1 }); // its entity, wherever loaded, is now a stray
    return { ok: true, dome: copy(d) };
}

// --- which dome the player means -----------------------------------------------------------------

// The first dome shell the player's view ray crosses: the one they look at from outside, or the one
// they stand in (its far wall) - a smaller dome in front of that far wall wins.
export function domeInView(player) {
    let eye;
    let dir;
    try {
        eye = player.getHeadLocation();
        dir = player.getViewDirection();
    } catch {
        return undefined;
    }
    let best;
    let bestT = Infinity;
    for (const d of store.data.list) {
        if (d.dim !== player.dimension.id) continue;
        const oc = { x: eye.x - d.x, y: eye.y - d.y, z: eye.z - d.z };
        const b = oc.x * dir.x + oc.y * dir.y + oc.z * dir.z;
        const disc = b * b - (oc.x * oc.x + oc.y * oc.y + oc.z * oc.z - d.r * d.r);
        if (disc < 0) continue;
        const s = Math.sqrt(disc);
        const t = -b - s >= 0 ? -b - s : -b + s; // entry from outside, else the exit from inside
        if (t < 0 || t > VIEW_REACH || t >= bestT) continue;
        best = d;
        bestT = t;
    }
    return best ? copy(best) : undefined;
}

export function colourName(d) {
    return colorOf(d.c).name;
}

export function initDomes() {
    every(SYNC_TICKS, "fogdome.sync", () => syncDomes());
}


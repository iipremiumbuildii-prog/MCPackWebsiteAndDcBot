// bosses/gates_store.js - the BOSS GATE registry: which gates an admin placed where, and the gate entities
// behind them. One world Store ("boss_gates"):
//   { v: 1, next, allowMore, gates: [{ id, boss, dim, x, y, z, rot, mode, money, cooldown }], gone: [...] }
//   id        "g<n>", never reused; the gate entity carries it in its dynamic property GATE_PROP
//   boss      bosses/data.js id; x/y/z the entity origin (block centre, the admin's level); rot its yaw
//   mode      the challenge cost: "item" (one of the boss's summon items, the default) or "money"
//   money     the money cost in "money" mode; cooldown: seconds between two challenges of this gate
//   gone      gates removed while their spot was unloaded: their entity is removed once it loads
// One gate per boss unless the admin turns on allowMore. A gate whose entity went missing (a /kill that
// got through, a world edit, a plot put away over it) is spawned again when a player is near and its
// spot is loaded (bosses/gates.js runs ensureGate); a duplicate on the spot (a structure copy, the old
// entity loading late) is removed.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { isBossGate } from "./gate_ids.js";
import { bossSpot, COOLDOWN_DEFAULT, COOLDOWN_MAX, COST_MAX, gateOfBoss, gateOfType, placementFor, snapYaw } from "./gates_data.js";
import { blockAt, HOVER_GROUND, isGround } from "./spot.js";
import { plotAt } from "../plots/plots.js";

const store = new Store("boss_gates", () => ({ v: 1, next: 1, allowMore: false, gates: [], gone: [] }));

/** The dynamic property on a gate entity that names its registry id. */
export const GATE_PROP = "sg:gate";
/** A gate entity counts as "on the spot" of its record within this many blocks. */
export const MATCH_RADIUS = 2;
/** Checks in a row a gate must be missing (spot loaded, a player near) before it is spawned again. */
export const MISSING_CHECKS = 2;
/** Admins remove the nearest gate within this many blocks. */
export const REMOVE_RADIUS = 8;

const cache = new Map(); // gate id -> its entity
const missing = new Map(); // gate id -> checks in a row it was not found

function data() {
    const d = store.data;
    d.gates = Array.isArray(d.gates) ? d.gates : [];
    d.gone = Array.isArray(d.gone) ? d.gone : [];
    d.next = Number.isFinite(d.next) ? d.next : 1;
    return d;
}

function clampInt(v, lo, hi, fallback) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

export function allGates() {
    return data().gates;
}

export function gateById(id) {
    return data().gates.find((g) => g.id === id);
}

export function gatesOfBoss(bossId) {
    return data().gates.filter((g) => g.boss === bossId);
}

export function allowMore() {
    return data().allowMore === true;
}

export function setAllowMore(on) {
    data().allowMore = !!on;
    store.save();
    return allowMore();
}

/** { mode, money, cooldown } of a gate (clamped; an untracked gate has the defaults). */
export function costOf(gate) {
    return {
        mode: gate?.mode === "money" ? "money" : "item",
        money: clampInt(gate?.money, 0, COST_MAX, 0),
        cooldown: clampInt(gate?.cooldown, 0, COOLDOWN_MAX, COOLDOWN_DEFAULT),
    };
}

/** Change a gate's cost / cooldown (clamped). Returns the new costOf, or undefined for an unknown gate. */
export function setGateCost(id, patch) {
    const g = gateById(id);
    if (!g) return undefined;
    const now = costOf(g);
    g.mode = patch.mode === "money" || patch.mode === "item" ? patch.mode : now.mode;
    g.money = patch.money === undefined ? now.money : clampInt(patch.money, 0, COST_MAX, now.money);
    g.cooldown = patch.cooldown === undefined ? now.cooldown : clampInt(patch.cooldown, 0, COOLDOWN_MAX, now.cooldown);
    store.save();
    return costOf(g);
}

/** Every gate back out of the registry (tests; a world reset). Entities stay. */
export function clearGates() {
    const d = data();
    d.gates = [];
    d.gone = [];
    d.allowMore = false;
    store.save();
    cache.clear();
    missing.clear();
}

export const posOf = (g) => ({ x: g.x, y: g.y, z: g.z });

function propOf(entity) {
    try {
        const v = entity.getDynamicProperty(GATE_PROP);
        return typeof v === "string" ? v : undefined;
    } catch {
        return undefined;
    }
}

function valid(entity) {
    try {
        return !!entity?.isValid;
    } catch {
        return false;
    }
}

function dimOf(g) {
    try {
        return world.getDimension(g.dim);
    } catch {
        return undefined;
    }
}

/** Is the gate's own block loaded? (An unloaded chunk answers getBlock with undefined.) */
export function spotLoaded(g) {
    const dim = dimOf(g);
    return !!dim && !!blockAt(dim, { x: Math.floor(g.x), y: Math.floor(g.y), z: Math.floor(g.z) });
}

/** Gate entities of `g`'s type on its spot: ours (its id) or unclaimed ones (no id). */
function onSpot(g) {
    const spec = gateOfBoss(g.boss);
    const dim = dimOf(g);
    if (!spec || !dim) return [];
    try {
        return dim
            .getEntities({ type: spec.type, location: posOf(g), maxDistance: MATCH_RADIUS })
            .filter((e) => {
                const p = propOf(e);
                return p === g.id || p === undefined;
            });
    } catch {
        return [];
    }
}

/** The gate's entity, when it is there and loaded; claims an unclaimed one on its spot. */
export function gateEntity(g) {
    const c = cache.get(g.id);
    if (valid(c)) return c;
    cache.delete(g.id);
    const list = onSpot(g);
    const own = list.find((e) => propOf(e) === g.id) ?? list[0];
    if (!own) return undefined;
    if (propOf(own) !== g.id) own.setDynamicProperty(GATE_PROP, g.id);
    cache.set(g.id, own);
    return own;
}

function spawnGateEntity(g) {
    const spec = gateOfBoss(g.boss);
    const dim = dimOf(g);
    if (!spec || !dim) throw new Error(`no gate type or dimension for ${g.boss} in ${g.dim}`);
    const e = dim.spawnEntity(/** @type {any} */ (spec.type), posOf(g), { initialRotation: g.rot });
    try {
        e.setRotation({ x: 0, y: g.rot });
    } catch {
        // initialRotation already turned it
    }
    e.setDynamicProperty(GATE_PROP, g.id);
    cache.set(g.id, e);
    missing.delete(g.id);
    return e;
}

/**
 * Keep a gate standing (bosses/gates.js calls this while a player is near and its spot is loaded). Returns
 * "ok" | "waiting" (missing, not for MISSING_CHECKS checks yet) | "respawned" | "failed". Duplicates on
 * the spot are removed.
 */
export function ensureGate(g) {
    const list = onSpot(g);
    const cached = cache.get(g.id);
    const keep = (valid(cached) ? list.find((e) => e.id === cached.id) : undefined) ?? list.find((e) => propOf(e) === g.id) ?? list[0];
    for (const e of list) {
        if (e === keep) continue;
        try {
            e.remove(); // a second gate on one spot: a structure copy, or the old entity loading after a re-spawn
        } catch {
            // already gone
        }
    }
    if (keep) {
        if (propOf(keep) !== g.id) keep.setDynamicProperty(GATE_PROP, g.id);
        cache.set(g.id, keep);
        missing.delete(g.id);
        return "ok";
    }
    const n = (missing.get(g.id) ?? 0) + 1;
    missing.set(g.id, n);
    if (n < MISSING_CHECKS) return "waiting";
    try {
        spawnGateEntity(g);
        console.warn(`[SkyGen] boss gate ${g.id} (${g.boss}) was missing at ${g.x}, ${g.y}, ${g.z} - spawned it again.`);
        return "respawned";
    } catch (e) {
        warnThrottled("bosses.gates.respawn", e);
        return "failed";
    }
}

/** A player is no longer near a gate: its missing count starts over next time. */
export function forgetMissing(id) {
    missing.delete(id);
}

/** Removed gates whose entity was unloaded then: [{ id, boss, dim, x, y, z }]. */
export function goneGates() {
    return data().gone;
}

/** Remove the entities of a gone gate once its spot is loaded; true when done (drop it from the list). */
export function sweepGone(g) {
    const spec = gateOfBoss(g.boss);
    const dim = dimOf(g);
    if (!spec || !dim || !spotLoaded(g)) return false;
    try {
        for (const e of dim.getEntities({ type: spec.type, location: posOf(g), maxDistance: MATCH_RADIUS })) {
            if (propOf(e) === g.id) e.remove();
        }
    } catch (e) {
        warnThrottled("bosses.gates.gone", e);
        return false;
    }
    const d = data();
    d.gone = d.gone.filter((x) => x.id !== g.id);
    store.save();
    return true;
}

/**
 * True when this entity is a gate the admin removed: its id is on the gone list, or it is an id this
 * registry handed out (below `next`, never reused) that is no longer registered.
 */
export function isGoneGate(entity) {
    const p = propOf(entity);
    if (!p) return false;
    const d = data();
    if (d.gone.some((g) => g.id === p)) return true;
    const n = /^g(\d+)$/.exec(p);
    return !!n && Number(n[1]) < d.next && !gateById(p);
}

/**
 * The registry record of a gate entity: its own (by GATE_PROP, or a registered gate of its type on its
 * spot), else an UNTRACKED stand-in (a gate made with /summon: default cost, not re-created).
 */
export function gateRecordOf(entity) {
    const spec = gateOfType(entity?.typeId);
    if (!spec) return undefined;
    const p = propOf(entity);
    const own = p ? gateById(p) : undefined;
    if (own && own.boss === spec.boss) return own;
    let loc;
    try {
        loc = entity.location;
    } catch {
        return undefined;
    }
    const dimId = entity.dimension?.id;
    const near = data().gates.find(
        (g) => g.boss === spec.boss && g.dim === dimId && Math.hypot(g.x - loc.x, g.y - loc.y, g.z - loc.z) <= MATCH_RADIUS,
    );
    if (near) return near;
    let rot = 0;
    try {
        rot = entity.getRotation().y;
    } catch {
        rot = 0;
    }
    return { id: `e:${entity.id}`, boss: spec.boss, dim: dimId, x: loc.x, y: loc.y, z: loc.z, rot, untracked: true };
}

function hdist(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Ground (anything solid) under the boss's spot within `depth` blocks? A hovering boss: anything but air. */
export function groundUnder(dim, spot, hover) {
    const x = Math.floor(spot.x);
    const z = Math.floor(spot.z);
    const y = Math.floor(spot.y);
    const depth = hover ? HOVER_GROUND : 3;
    for (let k = 1; k <= depth; k++) {
        const b = blockAt(dim, { x, y: y - k, z });
        if (hover ? b && !b.isAir : isGround(b)) return true;
    }
    return false;
}

/** Does the gate's footprint (its box's corners, its centre) or the boss's spot fall in a plot space? */
function inPlotSpace(dim, spec, pos, rot) {
    const h = spec.half;
    const points = [pos, bossSpot(spec, pos, rot)];
    for (const dx of [-h, h]) for (const dz of [-h, h]) points.push({ x: pos.x + dx, y: pos.y, z: pos.z + dz });
    try {
        return points.some((p) => !!plotAt(dim, p));
    } catch {
        return false; // no plots module state: nothing to clash with
    }
}

/**
 * Place the gate of `bossId` in front of the admin, facing them (bosses/gates_data.js placementFor).
 * Returns { ok: true, gate, entity, note? } or { ok: false, msg }. The caller checks the admin rights.
 */
export function placeGate(player, bossId) {
    const spec = gateOfBoss(bossId);
    if (!spec) return { ok: false, msg: "There is no gate for that boss." };
    const d = data();
    const already = gatesOfBoss(bossId);
    if (already.length && !allowMore()) {
        const g = already[0];
        return {
            ok: false,
            msg: `The ${spec.name} already stands at ${Math.floor(g.x)}, ${g.y}, ${Math.floor(g.z)}. Remove it first, or turn on "More Gates" to place another.`,
        };
    }
    const { pos, rot } = placementFor(spec, player.location, player.getViewDirection());
    const dim = player.dimension;
    if (!blockAt(dim, { x: Math.floor(pos.x), y: pos.y, z: Math.floor(pos.z) })) {
        return { ok: false, msg: "The gate's spot is outside the world or not loaded. Stand somewhere else and try again." };
    }
    if (inPlotSpace(dim, spec, pos, rot)) {
        return {
            ok: false,
            msg: "That spot is (partly) inside a plot space - plots are saved and cleared with everything in them. Place the gate outside the plot spaces.",
        };
    }
    for (const g of d.gates) {
        const other = gateOfBoss(g.boss);
        if (g.dim !== dim.id || !other || Math.abs(g.y - pos.y) > 8) continue;
        if (hdist(g, pos) < spec.half + other.half + 1) {
            return { ok: false, msg: `Too close to the ${other.name} at ${Math.floor(g.x)}, ${g.y}, ${Math.floor(g.z)}: gates need room around them.` };
        }
    }
    const gate = { id: `g${d.next}`, boss: bossId, dim: dim.id, x: pos.x, y: pos.y, z: pos.z, rot: snapYaw(rot), mode: "item", money: 0, cooldown: COOLDOWN_DEFAULT };
    let entity;
    try {
        entity = spawnGateEntity(gate);
    } catch (e) {
        const why = String(e?.message ?? e).split("\n")[0].slice(0, 120);
        return { ok: false, msg: `The game refused to place the gate here (${why}).` };
    }
    d.next++;
    d.gates.push(gate);
    store.save();
    const note = groundUnder(dim, bossSpot(spec, pos, gate.rot), !!spec.hover)
        ? undefined
        : "There is no ground where the boss comes out (in front of the gate): build a floor there or it falls.";
    return { ok: true, gate, entity, note };
}

/** Remove a registered gate and its entity. False for an unknown id. */
export function removeGate(id) {
    const d = data();
    const g = gateById(id);
    if (!g) return false;
    let removed = false;
    for (const e of [cache.get(id), ...onSpot(g)]) {
        if (!valid(e)) continue;
        try {
            e.remove();
            removed = true;
        } catch {
            // already gone
        }
    }
    d.gates = d.gates.filter((x) => x.id !== id);
    if (!removed && !spotLoaded(g)) d.gone.push({ id: g.id, boss: g.boss, dim: g.dim, x: g.x, y: g.y, z: g.z });
    store.save();
    cache.delete(id);
    missing.delete(id);
    return true;
}

/**
 * Remove the nearest gate within REMOVE_RADIUS of the player: a registered one first, else a stray gate
 * entity (/summon). Returns { ok: true, name } or { ok: false, msg }.
 */
export function removeNearest(player) {
    const here = player.location;
    const dimId = player.dimension.id;
    const reg = data()
        .gates.filter((g) => g.dim === dimId)
        .map((g) => ({ g, d: Math.hypot(g.x - here.x, g.y - here.y, g.z - here.z) }))
        .filter((x) => x.d <= REMOVE_RADIUS)
        .sort((a, b) => a.d - b.d)[0];
    if (reg) {
        removeGate(reg.g.id);
        return { ok: true, name: gateOfBoss(reg.g.boss)?.name ?? "gate" };
    }
    let stray;
    try {
        stray = player.dimension.getEntities({ location: here, maxDistance: REMOVE_RADIUS }).filter(isBossGate)[0];
    } catch {
        stray = undefined;
    }
    if (!stray) return { ok: false, msg: `No boss gate within ${REMOVE_RADIUS} blocks of you.` };
    const name = gateOfType(stray.typeId)?.name ?? "gate";
    stray.remove();
    return { ok: true, name };
}

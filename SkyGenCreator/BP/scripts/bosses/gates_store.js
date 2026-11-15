// bosses/gates_store.js - the BOSS GATE registry: which gates stand where, and the gate entities behind
// them. One world Store ("boss_gates"):
//   { v: 2, next, allowMore, gates: [{ id, boss, dim, x, y, z, rot, price, cooldown, bring }], gone: [...] }
//   id        "g<n>", never reused; the gate entity carries it in its dynamic property GATE_PROP
//   boss      bosses/data.js id; x/y/z the entity origin; rot its yaw
//   price     the MONEY a challenge costs (unset: the boss's default, gates_data.js `price`; 0 = free).
//             Records from before money-only gates kept `mode`/`money`: a "money" one keeps its amount,
//             an "item" one gets the default price (the summon item is no longer a gate cost).
//   cooldown  seconds between two challenges of this gate; bring: nearby players may Join Fight
//   gone      removed gates whose entity was not seen go: removed when their spot loads (gates_remove.js)
// One gate per boss unless the admin turns on allowMore (Place Here). A gate made with /summon is ADOPTED
// the first time the pack sees it (adoptGate): it gets a record and an id, so its menu, price and Remove
// work like any placed gate. A gate whose entity went missing (a world edit, a plot put away over it) is
// spawned again when a player is near and its spot is loaded (bosses/gates.js runs ensureGate); a
// duplicate on the spot is removed. Removing is gates_remove.js.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { bossSpot, COOLDOWN_DEFAULT, COOLDOWN_MAX, COST_MAX, gateOfBoss, gateOfType, placementFor, snapYaw } from "./gates_data.js";
import { blockAt } from "./spot.js";
import { plotAt } from "../plots/plots.js";

const store = new Store("boss_gates", () => ({ v: 2, next: 1, allowMore: false, gates: [], gone: [] }));

/** The dynamic property on a gate entity that names its registry id. */
export const GATE_PROP = "sg:gate";
/** A gate entity counts as "on the spot" of its record within this many blocks. */
export const MATCH_RADIUS = 2;
/** Checks in a row a gate must be missing (spot loaded, a player near) before it is spawned again. */
export const MISSING_CHECKS = 2;

const cache = new Map(); // gate id -> its entity
const missing = new Map(); // gate id -> checks in a row it was not found

export function data() {
    const d = store.data;
    d.gates = Array.isArray(d.gates) ? d.gates : [];
    d.gone = Array.isArray(d.gone) ? d.gone : [];
    d.next = Number.isFinite(d.next) ? d.next : 1;
    return d;
}

function clampInt(v, lo, hi, fallback) {
    if (v === null || v === "" || v === undefined) return fallback;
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

/** The default price of a boss's gate (gates_data.js). */
export function defaultPrice(bossId) {
    return gateOfBoss(bossId)?.price ?? 0;
}

/** { price, cooldown, bring } of a gate (clamped; see the file comment for older records). */
export function costOf(gate) {
    const fallback = defaultPrice(gate?.boss);
    let price = fallback;
    if (gate?.price !== undefined) price = clampInt(gate.price, 0, COST_MAX, fallback);
    else if (gate?.mode === "money") price = clampInt(gate.money, 0, COST_MAX, fallback);
    return {
        price,
        cooldown: clampInt(gate?.cooldown, 0, COOLDOWN_MAX, COOLDOWN_DEFAULT),
        bring: gate?.bring === true,
    };
}

/** Change a gate's price / cooldown / bring (clamped). Returns the new costOf, or undefined for an unknown gate. */
export function setGateCost(id, patch) {
    const g = gateById(id);
    if (!g) return undefined;
    const now = costOf(g);
    g.price = clampInt(patch.price, 0, COST_MAX, now.price);
    g.cooldown = clampInt(patch.cooldown, 0, COOLDOWN_MAX, now.cooldown);
    g.bring = patch.bring === undefined ? now.bring : !!patch.bring;
    delete g.mode;
    delete g.money;
    store.save();
    return costOf(g);
}

/** Every gate back out of the registry (tests; a world reset). Entities stay (an id they carry reads as removed). */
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

export function propOf(entity) {
    try {
        const v = entity.getDynamicProperty(GATE_PROP);
        return typeof v === "string" ? v : undefined;
    } catch {
        return undefined;
    }
}

export function valid(entity) {
    try {
        return !!entity?.isValid;
    } catch {
        return false;
    }
}

export function dimOf(g) {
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

/** Gate entities of `g`'s type on its spot: ours (its id) or unclaimed ones (no id, or one nobody knows). */
export function onSpot(g) {
    const spec = gateOfBoss(g.boss);
    const dim = dimOf(g);
    if (!spec || !dim) return [];
    try {
        return dim
            .getEntities({ type: spec.type, location: posOf(g), maxDistance: MATCH_RADIUS })
            .filter((e) => {
                const p = propOf(e);
                return p === g.id || p === undefined || (!gateById(p) && !isGoneId(p));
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

/** The cached entity of a gate id (gates_remove.js), valid or not. */
export function cachedEntity(id) {
    return cache.get(id);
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

/** Drop a record from the registry (gates_remove.js removes its entity). `seenGone`: its entity was removed. */
export function dropRecord(id, seenGone) {
    const d = data();
    const g = gateById(id);
    if (!g) return undefined;
    d.gates = d.gates.filter((x) => x.id !== id);
    if (!seenGone && !d.gone.some((x) => x.id === id)) d.gone.push({ id: g.id, boss: g.boss, dim: g.dim, x: g.x, y: g.y, z: g.z });
    store.save();
    cache.delete(id);
    missing.delete(id);
    return g;
}

/** Removed gates whose entity was not seen go: [{ id, boss, dim, x, y, z }]. */
export function goneGates() {
    return data().gone;
}

/** Take a gone entry off the list (its spot was swept). */
export function dropGone(id) {
    const d = data();
    d.gone = d.gone.filter((x) => x.id !== id);
    store.save();
}

/** True for an id this registry handed out that is no longer registered (or is on the gone list). */
export function isGoneId(p) {
    if (!p) return false;
    const d = data();
    if (d.gone.some((g) => g.id === p)) return true;
    const n = /^g(\d+)$/.exec(p);
    return !!n && Number(n[1]) < d.next && !gateById(p);
}

/** True when this entity is a gate an admin removed (its id is no longer registered). */
export function isGoneGate(entity) {
    return isGoneId(propOf(entity));
}

/** The registered gate of `typeId` whose spot is within MATCH_RADIUS of `loc` in `dimId`, if any. */
export function recordNear(typeId, dimId, loc) {
    const spec = gateOfType(typeId);
    if (!spec || !loc) return undefined;
    return data().gates.find((g) => g.boss === spec.boss && g.dim === dimId && Math.hypot(g.x - loc.x, g.y - loc.y, g.z - loc.z) <= MATCH_RADIUS);
}

/** The record a gate entity belongs to (its id, or a registered gate of its type on its spot), without adopting. */
export function recordOfEntity(entity) {
    const spec = gateOfType(entity?.typeId);
    if (!spec) return undefined;
    const p = propOf(entity);
    const own = p ? gateById(p) : undefined;
    if (own && own.boss === spec.boss) return own;
    if (p && isGoneId(p)) return undefined;
    try {
        return recordNear(entity.typeId, entity.dimension?.id, entity.location);
    } catch {
        return undefined;
    }
}

/**
 * Register a gate entity nobody placed with Place Here (a /summon, a structure copy, a record lost to a
 * reset): a new record where it stands, its yaw snapped to 90 degrees. Ignores the one-per-boss limit (an
 * admin put it there). Returns the record, or undefined (not a gate, removed, or already registered).
 */
export function adoptGate(entity) {
    const spec = gateOfType(entity?.typeId);
    if (!spec || !valid(entity) || isGoneGate(entity) || recordOfEntity(entity)) return undefined;
    let loc;
    let rot = 0;
    try {
        loc = { ...entity.location };
        rot = entity.getRotation().y;
    } catch {
        if (!loc) return undefined;
    }
    const d = data();
    const gate = { id: `g${d.next}`, boss: spec.boss, dim: entity.dimension.id, x: loc.x, y: loc.y, z: loc.z, rot: snapYaw(rot), cooldown: COOLDOWN_DEFAULT };
    d.next++;
    d.gates.push(gate);
    store.save();
    entity.setDynamicProperty(GATE_PROP, gate.id);
    cache.set(gate.id, entity);
    console.warn(`[SkyGen] boss gate ${gate.id}: registered a ${spec.type} that was not placed with Place Here, at ${Math.floor(loc.x)}, ${Math.floor(loc.y)}, ${Math.floor(loc.z)}.`);
    return gate;
}

/** The registry record of a gate entity: its own, else it is adopted now. Undefined for a removed gate. */
export function gateRecordOf(entity) {
    return recordOfEntity(entity) ?? adoptGate(entity);
}

function hdist(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Does the gate's footprint (its box's corners, its centre, the space in front) fall in a plot space? */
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
 * Returns { ok: true, gate, entity } or { ok: false, msg }. The caller checks the admin rights.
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
            msg: `The ${spec.name} already stands at ${Math.floor(g.x)}, ${Math.floor(g.y)}, ${Math.floor(g.z)}. Remove it first, or turn on "More Gates" to place another.`,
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
            return { ok: false, msg: `Too close to the ${other.name} at ${Math.floor(g.x)}, ${Math.floor(g.y)}, ${Math.floor(g.z)}: gates need room around them.` };
        }
    }
    const gate = { id: `g${d.next}`, boss: bossId, dim: dim.id, x: pos.x, y: pos.y, z: pos.z, rot: snapYaw(rot), cooldown: COOLDOWN_DEFAULT };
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
    return { ok: true, gate, entity };
}

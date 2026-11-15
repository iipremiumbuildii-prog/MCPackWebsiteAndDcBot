// bosses/gates_remove.js - REMOVING boss gates for good (the owner: "I still cant delete the minecraft
// shrines"). A gate is gone when its record is out of the registry (gates_store.js) AND its entity is
// removed; an entity that could not be reached then (its chunk unloaded, or loaded before its entities)
// is removed the moment the pack next sees it:
//   - the record goes on the gone list and its spot is swept when it loads (sweepGone);
//   - every watch pass (bosses/gates.js) looks at the gate entities near each player (scanGates): one that
//     carries an id this registry handed out but no longer lists is removed wherever it stands, and one
//     with no id (a /summon, a structure copy) is adopted so it can be managed like any gate;
//   - a tap on a removed gate's leftover entity removes it (bosses/gates.js onGateTapped).
// Ways an admin removes one: Remove Gate on the gate's own menu or on its admin screen, Remove Nearest
// (Admin > Classes & PvP > Bosses > Boss Gates; the nearest gate whose EDGE is within REMOVE_RADIUS), and
// Remove All Gates (every record, and every gate entity loaded in any dimension). /kill can't touch a gate
// (its damage_sensor, the hurt cancel and the heal make it unkillable on purpose).
import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { GATE_FAMILY, isBossGate } from "./gate_ids.js";
import { gateOfBoss, gateOfType } from "./gates_data.js";
import {
    adoptGate,
    allGates,
    cachedEntity,
    dimOf,
    dropGone,
    dropRecord,
    gateById,
    goneGates,
    isGoneGate,
    MATCH_RADIUS,
    onSpot,
    posOf,
    propOf,
    recordOfEntity,
    spotLoaded,
    valid,
} from "./gates_store.js";

/** Admins remove the nearest gate whose edge is within this many blocks. */
export const REMOVE_RADIUS = 8;
const DIMS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

const listeners = [];
/** fn(gateId) runs after a gate's record is removed (gates_challenge.js forgets its cooldown). */
export function onGateRemoved(fn) {
    listeners.push(fn);
}

function tellRemoved(id) {
    for (const fn of listeners) {
        try {
            fn(id);
        } catch (e) {
            warnThrottled("bosses.gates.removed", e);
        }
    }
}

function removeEntity(e) {
    if (!valid(e)) return false;
    try {
        e.remove();
        return true;
    } catch (err) {
        warnThrottled("bosses.gates.remove", err);
        return false;
    }
}

/** Remove a registered gate: its entity (and anything unclaimed on its spot) and its record. False for an unknown id. */
export function removeGate(id) {
    const g = gateById(id);
    if (!g) return false;
    let removed = false;
    for (const e of [cachedEntity(id), ...onSpot(g)]) if (removeEntity(e)) removed = true;
    dropRecord(id, removed && spotLoaded(g));
    tellRemoved(id);
    return true;
}

/** Remove one gate entity for good: its record too when it has one (by id or by spot). */
export function removeGateEntity(entity) {
    const rec = recordOfEntity(entity);
    if (rec) {
        removeGate(rec.id);
        removeEntity(entity); // an entity standing a little off its record's spot
        return true;
    }
    return removeEntity(entity);
}

/** Distance from `here` to a gate's box edge (0 inside it), or Infinity in another height band. */
function edgeDistance(spec, pos, here) {
    if (Math.abs(pos.y - here.y) > 8) return Infinity;
    return Math.max(0, Math.hypot(pos.x - here.x, pos.z - here.z) - (spec?.half ?? 0));
}

/**
 * Remove the gate nearest to the player whose edge is within REMOVE_RADIUS: a gate entity standing there
 * (registered or not), else a registered gate whose entity is not loaded. Returns { ok: true, name } or
 * { ok: false, msg }.
 */
export function removeNearest(player) {
    const here = player.location;
    const dimId = player.dimension.id;
    const cands = [];
    try {
        for (const e of player.dimension.getEntities({ location: here, maxDistance: REMOVE_RADIUS + 8 })) {
            if (!isBossGate(e)) continue;
            const spec = gateOfType(e.typeId);
            cands.push({ d: edgeDistance(spec, e.location, here), name: spec?.name, run: () => removeGateEntity(e) });
        }
    } catch (e) {
        warnThrottled("bosses.gates.nearest", e);
    }
    for (const g of allGates()) {
        if (g.dim !== dimId) continue;
        const spec = gateOfBoss(g.boss);
        cands.push({ d: edgeDistance(spec, g, here) + 0.01, name: spec?.name, run: () => removeGate(g.id) });
    }
    const best = cands.filter((c) => c.d <= REMOVE_RADIUS).sort((a, b) => a.d - b.d)[0];
    if (!best) return { ok: false, msg: `No boss gate within ${REMOVE_RADIUS} blocks of you. Stand next to it, or tap it and pick Remove Gate.` };
    best.run();
    return { ok: true, name: best.name ?? "gate" };
}

/**
 * Remove EVERY gate: each record (an unloaded one is removed when its spot loads) and every gate entity
 * loaded in any dimension. Returns { records, entities }.
 */
export function removeAllGates() {
    const ids = allGates().map((g) => g.id);
    for (const id of ids) removeGate(id);
    let entities = 0;
    for (const id of DIMS) {
        let list = [];
        try {
            list = world.getDimension(id).getEntities({ families: [GATE_FAMILY] }).filter(isBossGate);
        } catch {
            list = [];
        }
        for (const e of list) if (removeEntity(e)) entities++;
    }
    return { records: ids.length, entities };
}

/** Remove the entities of a gone gate once its spot is loaded; true when done (dropped from the list). */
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
    dropGone(g.id);
    return true;
}

/** The gone list's entries near any of `players` are swept (bosses/gates.js). */
export function sweepGoneNear(isNear) {
    for (const g of [...goneGates()]) if (isNear(g)) sweepGone(g);
}

/**
 * Every gate entity within `radius` of a player: a removed gate's leftover is removed, an unregistered one
 * (a /summon) is adopted. Returns { removed, adopted }.
 */
export function scanGates(players, radius) {
    const seen = new Set();
    const out = { removed: 0, adopted: 0 };
    for (const p of players) {
        let list = [];
        try {
            list = p.dimension.getEntities({ families: [GATE_FAMILY], location: p.location, maxDistance: radius });
        } catch {
            list = [];
        }
        for (const e of list) {
            if (!isBossGate(e) || seen.has(e.id)) continue;
            seen.add(e.id);
            if (isGoneGate(e)) {
                if (removeEntity(e)) out.removed++;
            } else if (!recordOfEntity(e) && adoptGate(e)) out.adopted++;
        }
    }
    return out;
}

// plots/labels.js — the floating two-line name in front of every plot space:
//     §6§lPlots 1 #2          (the space)
//     §fTeam: §a<team>        a team plot    |  §f<player>  a solo plot  |  §7Free
//
// Each label is this module's own sg:hologram entity, found again by its tags rather than by a
// remembered reference (the crates/labels.js pattern), so a /kill, a chunk unload, a script reload
// or a restart all end the same way: the next sweep finds it, or spawns exactly one.
//   "sgplotlbl"            every plot label (what the sweep queries)
//   "sgplotlbl:<space id>" which space it belongs to
// world/floating_sync.js only touches "sgholo" entities, so it leaves these alone.
//
// A label must stand OUTSIDE every space: plot saves include entities, so one standing inside a
// space would be saved into that plot and come back as a copy wherever the plot is loaded next.
// It floats over the road in front of the space's north (min z) edge; when that spot is inside
// another space (a field laid out with no road), it floats above the space instead. Any label
// that is not where its space wants it - such a copy included - is removed, and the right one
// spawned.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { clamp, DIM_IDS } from "../core/util.js";
import { isCellSlot } from "./cells.js";
import { displayName, isTeamKey } from "./keys.js";
import { cfg, listPlots, nextPlotId, plotAt, plotName } from "./plots.js";

export const LABEL_ENTITY = "sg:hologram";
export const LABEL_TAG = "sgplotlbl";
const SLOT_TAG = "sgplotlbl:";
const SWEEP_EVERY = 20;
// A chunk's entities can arrive a moment after its blocks: a label must still be missing this
// long (chunk loaded) before one is spawned, or a freshly loaded chunk would get a second one.
const RESPAWN_GRACE = 40;
const NEAR = 96; // only spaces this close to a player are looked at for spawning

const missingSince = new Map(); // space id -> tick its label was first seen missing
let posCache = new Map();
let posStamp = "";

export function labelText(slot) {
    const head = `§6§l${plotName(slot)}§r`;
    if (!slot.ownerId) return `${head}\n§7Free`;
    const name = displayName(slot.ownerId, slot.ownerName);
    return isTeamKey(slot.ownerId) ? `${head}\n§fTeam: §a${name}` : `${head}\n§f${name}`;
}

function inAnySpace(dimId, pos) {
    return !!plotAt(dimId, pos);
}

function computePos(slot) {
    const below = Math.max(0, Math.floor(cfg().layersBelowClick ?? 0));
    const ground = isCellSlot(slot) ? slot.groundY : Math.min(slot.min.y + below, slot.max.y);
    const x = (slot.min.x + slot.max.x + 1) / 2;
    const front = { x, y: ground + 3, z: slot.min.z - 0.5 };
    if (!inAnySpace(slot.dim, front)) return front;
    const above = { x, y: Math.min(slot.max.y + 2, ground + 40), z: (slot.min.z + slot.max.z + 1) / 2 };
    return inAnySpace(slot.dim, above) ? undefined : above;
}

/** Where this space's label floats, or undefined when there is nowhere safe. Cached. */
export function labelPos(slot) {
    // Spaces never move; the cache only has to notice spaces being added or removed.
    const stamp = `${listPlots().length}:${nextPlotId()}:${cfg().layersBelowClick}`;
    if (stamp !== posStamp) {
        posStamp = stamp;
        posCache = new Map();
    }
    // A cell space's build area grows with upgrades, so its corner is part of the key.
    const key = `${slot.id}:${slot.min.x}:${slot.min.z}`;
    if (!posCache.has(key)) posCache.set(key, computePos(slot));
    return posCache.get(key);
}

function isLoaded(dim, pos) {
    const r = dim.heightRange;
    try {
        return dim.getBlock({ x: Math.floor(pos.x), y: clamp(Math.floor(pos.y), r.min, r.max - 1), z: Math.floor(pos.z) }) !== undefined;
    } catch {
        return false;
    }
}

function slotIdOf(ent) {
    for (const tag of ent.getTags()) {
        if (tag.startsWith(SLOT_TAG)) {
            const n = Number(tag.slice(SLOT_TAG.length));
            return Number.isFinite(n) ? n : undefined;
        }
    }
    return undefined;
}

function removeEntity(ent) {
    try {
        ent.remove();
    } catch (e) {
        warnThrottled("plots.label.remove", e);
    }
}

function dist2(a, b) {
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

function spawnLabel(dim, slot, pos) {
    try {
        const ent = dim.spawnEntity(LABEL_ENTITY, pos);
        ent.addTag(LABEL_TAG);
        ent.addTag(SLOT_TAG + slot.id);
        ent.nameTag = labelText(slot);
        return ent;
    } catch (e) {
        warnThrottled("plots.label.spawn", e);
        return undefined;
    }
}

function nearAPlayer(slot, players) {
    return players.some(
        (p) =>
            p.dimension.id === slot.dim &&
            p.location.x > slot.min.x - NEAR && p.location.x < slot.max.x + NEAR &&
            p.location.z > slot.min.z - NEAR && p.location.z < slot.max.z + NEAR,
    );
}

function sweepDimension(dimId, now, spawnNowId) {
    const dim = world.getDimension(dimId);
    const slots = listPlots().filter((s) => s.dim === dimId);
    const byId = new Map(slots.map((s) => [s.id, s]));
    const found = new Map(); // space id -> [entity]
    for (const ent of dim.getEntities({ type: LABEL_ENTITY, tags: [LABEL_TAG] })) {
        const id = slotIdOf(ent);
        const slot = id === undefined ? undefined : byId.get(id);
        const want = slot && labelPos(slot);
        // No space any more, nowhere safe for it, or a copy that ended up somewhere else: gone.
        if (!want || dist2(ent.location, want) > 1) {
            removeEntity(ent);
            continue;
        }
        const list = found.get(id);
        if (list) list.push(ent);
        else found.set(id, [ent]);
    }
    const players = world.getAllPlayers();
    for (const slot of slots) {
        const ents = found.get(slot.id);
        if (ents) {
            for (const extra of ents.slice(1)) removeEntity(extra); // never two
            const text = labelText(slot);
            if (ents[0].nameTag !== text) ents[0].nameTag = text;
            missingSince.delete(slot.id);
            continue;
        }
        const want = labelPos(slot);
        if (!want || (slot.id !== spawnNowId && !nearAPlayer(slot, players))) continue;
        if (!isLoaded(dim, want)) {
            missingSince.delete(slot.id);
            continue;
        }
        const since = missingSince.get(slot.id) ?? now;
        missingSince.set(slot.id, since);
        if (slot.id === spawnNowId || now - since >= RESPAWN_GRACE) {
            if (spawnLabel(dim, slot, want)) missingSince.delete(slot.id);
        }
    }
}

export function syncLabels(spawnNowId) {
    const now = system.currentTick;
    for (const dimId of DIM_IDS) {
        try {
            sweepDimension(dimId, now, spawnNowId);
        } catch (e) {
            warnThrottled(`plots.labels.${dimId}`, e);
        }
    }
}

/**
 * Bring one space's label up to date now (after a load, unload, reset, delete or team change).
 * The space was just worked on, so its chunk is known to be loaded: no grace before spawning.
 */
export function refreshLabel(slot) {
    if (!slot) return;
    try {
        sweepDimension(slot.dim, system.currentTick, slot.id);
    } catch (e) {
        warnThrottled("plots.labels.refresh", e);
    }
}

export function startLabels() {
    syncLabels();
    every(SWEEP_EVERY, "plots.labels", () => syncLabels());
}

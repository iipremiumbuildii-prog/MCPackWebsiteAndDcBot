// koth/labels.js - one floating label over every hill: its name, the holder (or "Uncaptured") and
// the time to the next payout.
//
// Each label is this module's OWN sg:hologram entity, found again by its tags, never by a remembered
// reference - so a /kill, a chunk unload, a script reload or a restart all end the same way: the next
// sweep finds it, or spawns exactly one.
//   "sgkoth"        every KOTH label (the only tag the sweep queries, so other modules' crate / mine /
//                   floating-text entities are never even looked at)
//   "sgkoth:<id>"   which hill it belongs to
// world/floating_sync.js only touches entities tagged "sgholo", crates "sgcrate", mines "sgmine:".
import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { clamp, DIM_IDS } from "../core/util.js";
import { labelText } from "./hills.js";
import { listHills } from "./store.js";

export const LABEL_ENTITY = "sg:hologram";
export const LABEL_FAMILY = "sgkoth";
export const LABEL_PREFIX = "sgkoth:";
// A chunk's entities can arrive a moment after its blocks: a label must be missing this long (with
// its chunk loaded) before a new one is spawned, or every chunk load would add a second one.
const RESPAWN_GRACE = 40;

const missingSince = new Map(); // hill id -> tick its label was first seen missing

export function labelPos(hill) {
    return { x: (hill.min.x + hill.max.x + 1) / 2, y: hill.max.y + 1.5, z: (hill.min.z + hill.max.z + 1) / 2 };
}

// getBlock() is undefined in an unloaded chunk and throws outside the height range, hence the clamp.
function isLoaded(dim, pos) {
    const r = dim.heightRange;
    try {
        return dim.getBlock({ x: Math.floor(pos.x), y: clamp(Math.floor(pos.y), r.min, r.max - 1), z: Math.floor(pos.z) }) !== undefined;
    } catch {
        return false;
    }
}

// undefined = carries our family tag but no hill id (broken - removed like an orphan)
function hillIdOf(ent) {
    for (const tag of ent.getTags()) if (tag.startsWith(LABEL_PREFIX)) return tag.slice(LABEL_PREFIX.length);
    return undefined;
}

function removeEntity(ent) {
    try {
        ent.remove();
    } catch (e) {
        warnThrottled("koth.label.remove", e);
    }
}

function spawnLabel(dim, hill) {
    try {
        const ent = dim.spawnEntity(LABEL_ENTITY, labelPos(hill));
        ent.addTag(LABEL_FAMILY);
        ent.addTag(LABEL_PREFIX + hill.id);
        ent.nameTag = labelText(hill);
        return ent;
    } catch (e) {
        warnThrottled("koth.label.spawn", e);
        return undefined;
    }
}

function dist2(a, b) {
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

// Keep the label nearest its spot, remove the rest, and put its text and place right.
function tidy(ents, hill) {
    const want = labelPos(hill);
    const sorted = [...ents].sort((a, b) => dist2(a.location, want) - dist2(b.location, want));
    for (const extra of sorted.slice(1)) removeEntity(extra);
    const keep = sorted[0];
    const text = labelText(hill);
    if (keep.nameTag !== text) keep.nameTag = text;
    if (dist2(keep.location, want) > 0.04) keep.teleport(want);
    return keep;
}

function sweepDimension(dimId, hills, tick, spawnNow) {
    const dim = world.getDimension(dimId);
    const mine = hills.filter((h) => h.dim === dimId);
    const byId = new Map(mine.map((h) => [h.id, h]));
    const found = new Map(); // hill id -> entities
    for (const ent of dim.getEntities({ type: LABEL_ENTITY, tags: [LABEL_FAMILY] })) {
        const id = hillIdOf(ent);
        if (id === undefined || !byId.has(id)) {
            removeEntity(ent); // a deleted hill's label, or one moved to another dimension
            continue;
        }
        const list = found.get(id);
        if (list) list.push(ent);
        else found.set(id, [ent]);
    }
    for (const hill of mine) {
        const ents = found.get(hill.id);
        if (ents) {
            tidy(ents, hill);
            missingSince.delete(hill.id);
            continue;
        }
        if (!isLoaded(dim, labelPos(hill))) {
            missingSince.delete(hill.id);
            continue;
        }
        const since = missingSince.get(hill.id) ?? tick;
        missingSince.set(hill.id, since);
        if ((spawnNow || tick - since >= RESPAWN_GRACE) && spawnLabel(dim, hill)) missingSince.delete(hill.id);
    }
}

/** Look at every KOTH label now. `spawnNow` skips the grace (an admin just made the hill). */
export function syncLabels(tick, spawnNow = false) {
    const hills = listHills();
    for (const dimId of DIM_IDS) {
        try {
            sweepDimension(dimId, hills, tick, spawnNow);
        } catch (e) {
            warnThrottled(`koth.labels.${dimId}`, e);
        }
    }
}

/** Take down every loaded label of one hill (it was deleted); unloaded ones go when their chunk loads. */
export function removeHillLabels(hill) {
    missingSince.delete(hill.id);
    try {
        for (const ent of world.getDimension(hill.dim).getEntities({ type: LABEL_ENTITY, tags: [LABEL_PREFIX + hill.id] })) removeEntity(ent);
    } catch (e) {
        warnThrottled("koth.labels.remove", e);
    }
}

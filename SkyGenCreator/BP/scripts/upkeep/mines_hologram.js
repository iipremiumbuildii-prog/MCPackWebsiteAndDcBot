// upkeep/mines_hologram.js — one sg:hologram entity per mine, tagged "sgmine:<name>", showing its
// countdown. world/floating_sync.js owns every sg:hologram entity tagged "sgholo" - this file only
// ever touches the ones it tagged itself, and floating_sync.js is left alone: mines manage their
// own entities, per the brief.
import { warnThrottled } from "../core/events.js";

export const HOLOGRAM_ID = "sg:hologram";
export const TAG_PREFIX = "sgmine:";

function isLoaded(dimension, pos) {
    const range = dimension.heightRange;
    const y = Math.max(range.min, Math.min(range.max, Math.floor(pos.y)));
    try {
        return dimension.getBlock({ x: Math.floor(pos.x), y, z: Math.floor(pos.z) }) !== undefined;
    } catch {
        return false;
    }
}

function holoPos(mine) {
    return {
        x: (mine.min.x + mine.max.x) / 2 + 0.5,
        y: mine.max.y + 2,
        z: (mine.min.z + mine.max.z) / 2 + 0.5,
    };
}

function findEntities(dimension, name) {
    try {
        return dimension.getEntities({ type: HOLOGRAM_ID, tags: [TAG_PREFIX + name] });
    } catch (e) {
        warnThrottled("upkeep.mines.holo.find", e);
        return [];
    }
}

// Several entities for one mine (a duplicate from a crash, or two dimensions' chunks racing on
// load): keep the first, remove the rest. Chunk unload/reload/script-reload/world-restart are all
// the same case as "no entity yet" here - the tag is what makes it findable again either way.
function keepOne(entities) {
    if (entities.length <= 1) return entities[0];
    for (const extra of entities.slice(1)) {
        try {
            extra.remove();
        } catch (e) {
            warnThrottled("upkeep.mines.holo.dedupe", e);
        }
    }
    return entities[0];
}

/** Spawn the label if it is missing (and the chunk is loaded), and keep its text current. */
export function ensureHologram(mine, dimension, text) {
    const pos = holoPos(mine);
    let ent = keepOne(findEntities(dimension, mine.name));
    if (!ent || !ent.isValid) {
        if (!isLoaded(dimension, pos)) return;
        try {
            ent = dimension.spawnEntity(HOLOGRAM_ID, pos);
            ent.addTag(TAG_PREFIX + mine.name);
        } catch (e) {
            warnThrottled("upkeep.mines.holo.spawn", e);
            return;
        }
    }
    if (ent.nameTag !== text) {
        try {
            ent.nameTag = text;
        } catch (e) {
            warnThrottled("upkeep.mines.holo.nametag", e);
        }
    }
}

export function removeHologram(mine, dimension) {
    for (const ent of findEntities(dimension, mine.name)) {
        try {
            ent.remove();
        } catch (e) {
            warnThrottled("upkeep.mines.holo.remove", e);
        }
    }
}

// upkeep/mines_store.js — the mine record list (persistence + small pure helpers). A mine is
// identified by its name, the same way world/regions.js identifies a region: names are unique,
// case-insensitively, and never contain whitespace.
//
// Pattern storage: we/pattern.js's parsePattern() needs a `player` for its "hand"/"hotbar"
// keywords, which only exist at creation time. So a mine never stores pattern TEXT to re-parse
// later - it stores the already-resolved block list (id + states + weight per entry), which is
// exactly what "from my hand" / "from my hotbar" bake down to anyway. toStoredPattern/fromStored
// convert between that and we/pattern.js's own {entries, total, single, pick()} shape so
// mines_reset.js can use a parsed pattern exactly like WorldEdit does.
import { BlockPermutation } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { clamp, minVec, maxVec } from "../core/util.js";

const store = new Store("upkeep_mines", () => []);

export function listMines() {
    return store.data;
}

export function getMine(name) {
    const key = String(name ?? "").trim().toLowerCase();
    return store.data.find((m) => m.name.toLowerCase() === key);
}

export function nameTaken(name) {
    return !!getMine(name);
}

export function addMine(mine) {
    store.data.push(mine);
    store.save();
    return mine;
}

export function deleteMine(name) {
    const key = String(name ?? "").trim().toLowerCase();
    const i = store.data.findIndex((m) => m.name.toLowerCase() === key);
    if (i < 0) return false;
    store.data.splice(i, 1);
    store.save();
    return true;
}

// Call after mutating a record returned by getMine()/listMines() in place.
export function saveMines() {
    store.save();
}

export function cleanMineName(text) {
    return String(text ?? "").trim().replace(/\s+/g, "_").slice(0, 32);
}

// ---------------------------------------------------------------------------------------------
// Pattern (de)serialisation
// ---------------------------------------------------------------------------------------------

/** @param {{ entries: { perm: any, weight: number }[] }} parsed a we/pattern.js parsePattern() result */
export function toStoredPattern(parsed) {
    return parsed.entries.map((e) => ({
        id: e.perm.type.id,
        states: e.perm.getAllStates(),
        weight: e.weight,
    }));
}

/** @returns {{ entries: any[], total: number, single: any, pick: () => any }} */
export function fromStoredPattern(stored) {
    const entries = (Array.isArray(stored) ? stored : [])
        .map((e) => {
            try {
                const states = e.states && Object.keys(e.states).length ? e.states : undefined;
                return { perm: BlockPermutation.resolve(e.id, states), weight: Math.max(0, Number(e.weight) || 0) };
            } catch (err) {
                warnThrottled(`upkeep.mines.pattern(${e?.id})`, err);
                return undefined;
            }
        })
        .filter(Boolean);
    if (!entries.length) entries.push({ perm: BlockPermutation.resolve("minecraft:stone"), weight: 1 });
    const total = entries.reduce((a, e) => a + e.weight, 0) || 1;
    return {
        entries,
        total,
        single: entries.length === 1 ? entries[0].perm : undefined,
        pick() {
            if (entries.length === 1) return entries[0].perm;
            let r = Math.random() * total;
            for (const e of entries) {
                r -= e.weight;
                if (r <= 0) return e.perm;
            }
            return entries[entries.length - 1].perm;
        },
    };
}

// "70%stone, 30%coal_ore" for a list/edit screen, from the STORED form (not live BlockPermutations).
export function describeStoredPattern(stored) {
    const list = Array.isArray(stored) ? stored : [];
    const total = list.reduce((a, e) => a + (Number(e.weight) || 0), 0) || 1;
    return list
        .map((e) => `${Math.round(((Number(e.weight) || 0) / total) * 100)}%${e.id.replace("minecraft:", "")}`)
        .join(", ");
}

// ---------------------------------------------------------------------------------------------
// Box helpers
// ---------------------------------------------------------------------------------------------

// A cube of side 2r+1 centred on `location`, clamped to the dimension's height range - the "around
// me" box source. Kept local rather than imported from world/zones.js's boxAround() so mines never
// depends on another feature's file changing shape underneath it.
export function boxAroundPoint(dimension, location, radius) {
    const r = Math.max(1, Math.trunc(radius) || 1);
    const range = dimension.heightRange;
    const cx = Math.floor(location.x);
    const cy = Math.floor(location.y);
    const cz = Math.floor(location.z);
    const min = { x: cx - r, y: clamp(cy - r, range.min, range.max - 1), z: cz - r };
    const max = { x: cx + r, y: clamp(cy + r, range.min, range.max - 1), z: cz + r };
    return { min: minVec(min, max), max: maxVec(min, max) };
}

// Cheap "how much of this box is air" estimate: a fixed number of random points rather than
// walking every block. Points that land in an unloaded chunk are skipped from both the numerator
// and the denominator so an unloaded mine never reports a false 0% or 100%.
export function sampleMinedPercent(dimension, min, max, sampleSize = 150) {
    let air = 0;
    let considered = 0;
    for (let i = 0; i < sampleSize; i++) {
        const x = Math.floor(min.x + Math.random() * (max.x - min.x + 1));
        const y = Math.floor(min.y + Math.random() * (max.y - min.y + 1));
        const z = Math.floor(min.z + Math.random() * (max.z - min.z + 1));
        let block;
        try {
            block = dimension.getBlock({ x, y, z });
        } catch {
            block = undefined;
        }
        if (!block) continue;
        considered++;
        if (block.isAir) air++;
    }
    if (!considered) return undefined;
    return (air / considered) * 100;
}

import { BlockPermutation, ItemStack, system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { tagGenItem } from "../core/genitem.js";
import { parsePosKey } from "../core/util.js";
import { levelOf, machineTicks, tierOf } from "./levels.js";
import { getGenType, tagDrops } from "./registry.js";
import { genKeys, genVersion, getGenByKey, markDirty } from "./storage.js";

// Machine gens ("drop" mode) sit there and spit items out on a timer. They get their own walk
// instead of riding the regrowth sweep, because a world with thousands of ore gens would push
// the interval of the handful of droppers far past what the admin configured.
const TICKS = 20;
const SLICE = 120;
const STALE = 20 * 600; // a stored tick from before a restart; see mine.js
const PILE_LIMIT = 64; // stop feeding a pile nobody is collecting
// Finding the machines means looking at every gen in the world (8 ms at 20,000 gens), so the list
// is rebuilt at most this often even while gens are being placed, and at least this rarely so an
// admin type change - which mutates a record in place - is still picked up.
const REBUILD_MIN = 100;
const REBUILD_MAX = 600;

let keys = [];
let cursor = 0;
let rebuiltAt = -1000;
let rebuiltVersion = -1;

// Items already lying on the machine, counted by stack size rather than entity count so a stack
// of 64 that merged into one entity still stops the machine.
function pileSize(dimension, location, itemId) {
    let total = 0;
    for (const entity of dimension.getEntities({ type: "minecraft:item", location, maxDistance: 1.5 })) {
        const stack = entity.getComponent("minecraft:item")?.itemStack;
        if (stack?.typeId === itemId) total += stack.amount;
        if (total >= PILE_LIMIT) return total;
    }
    return total;
}

function tickDropper(key, rec, type, now) {
    // A machine's level (and tier) shortens its interval, like a block gen's speed up its Auto Miner.
    const interval = machineTicks(type, levelOf(rec), tierOf(rec));
    if (rec.d == null || rec.d - now > STALE) {
        rec.d = now + interval;
        markDirty(key);
        return;
    }
    if (now < rec.d) return;

    const { dimId, pos } = parsePosKey(key);
    const dimension = world.getDimension(dimId);
    const range = dimension.heightRange;
    if (pos.y < range.min || pos.y > range.max) return;
    const block = dimension.getBlock(pos);
    if (!block) return; // chunk unloaded: machines only run where someone can see them

    // A machine destroyed by an explosion or pushed away is rebuilt here - the record is the
    // authority on what stands at this position.
    if (block.isAir) {
        try {
            block.setPermutation(BlockPermutation.resolve(type.block));
        } catch (e) {
            warnThrottled("gens.dropper.rebuild", e);
        }
        rec.d = now + interval;
        markDirty(key);
        return;
    }

    // Only reschedule once the drop has actually been attempted, and always from `now`, so a
    // machine that spent an hour in an unloaded chunk does not dump an hour of items at once.
    rec.d = now + interval;
    markDirty(key);
    if (block.typeId !== type.block) return; // someone replaced it; leave their block alone

    const itemId = type.item;
    if (!itemId) return;
    const location = { x: pos.x + 0.5, y: pos.y + 1.2, z: pos.z + 0.5 };
    try {
        if (pileSize(dimension, location, itemId) >= PILE_LIMIT) return;
        const stack = new ItemStack(itemId, type.amount);
        // What a machine drops came out of a generator too, so it carries the same lore line.
        if (tagDrops()) tagGenItem(stack, type.name, tierOf(rec));
        dimension.spawnItem(stack, location);
    } catch (e) {
        warnThrottled("gens.dropper.spawn", e);
    }
}

function walk() {
    const now = system.currentTick;
    if (cursor >= keys.length) {
        // One full pass done. Rebuilding the list walks every gen in the world, so it only happens
        // when gens were actually added or removed (and never more than once every REBUILD_MIN
        // ticks), with a slow forced rebuild for type changes that mutate a record in place.
        const age = now - rebuiltAt;
        if (age >= REBUILD_MIN && (genVersion() !== rebuiltVersion || age >= REBUILD_MAX)) {
            rebuiltAt = now;
            rebuiltVersion = genVersion();
            keys = genKeys().filter((k) => getGenType(getGenByKey(k)?.t)?.mode === "drop");
        }
        // The machines already on the list keep running between rebuilds.
        cursor = 0;
        if (!keys.length) return;
    }
    const end = Math.min(keys.length, cursor + SLICE);
    for (let i = cursor; i < end; i++) {
        const rec = getGenByKey(keys[i]);
        if (!rec) continue;
        const type = getGenType(rec.t);
        if (type?.mode !== "drop") continue;
        try {
            tickDropper(keys[i], rec, type, now);
        } catch (e) {
            warnThrottled("gens.dropper", e);
        }
    }
    cursor = end;
}

export function initDroppers() {
    every(TICKS, "gens.droppers", walk);
}

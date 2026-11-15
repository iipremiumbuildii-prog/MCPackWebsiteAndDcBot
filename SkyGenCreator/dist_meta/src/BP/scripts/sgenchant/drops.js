// sgenchant/drops.js - SG enchants that change what lands on the ground (zones.js tells which items
// an event dropped, and keeps thrown items out of it):
//   fortune          a block a player breaks drops x min(level + 1, 64); gens through their own drop
//                    hook (gens/drops_give.js addGenDropHandler), so the copies keep the gen lore and go
//                    through Auto-Sell like any gen drop
//   silk_touch       the block drops itself instead (also a block that normally drops nothing)
//   looting          a mob a player kills drops x min(level + 1, 64) - its ordinary drops only
//   luck_of_the_sea  a fishing catch x min(level + 1, 64) (what appears where the hook was)
//   vanishing        items with it disappear when their owner dies (kept with keepInventory, as vanilla)
//
// Dupe guards (a duplicated item is worse than a missing bonus): only plain stackable items are ever
// copied (no name, no lore: never a tool, a gen item or a boss drop); never the contents of a
// container block (chests, shelves, frames, pots, campfires...); looting copies only the ordinary mob
// drops in MOB_LOOT and never anything from a mob that carries items (allays, foxes, villagers,
// donkeys...); a thrown item is never a candidate (zones.js). Creative breaks drop nothing.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { posKey } from "../core/util.js";
import { addGenDropHandler } from "../gens/mine.js";
import { getGenByKey } from "../gens/storage.js";
import { DROP_ITEMS_CAP, F } from "./data.js";
import { levelOf } from "./active.js";
import { sgLevels } from "./item.js";
import { DEFER, dimensionOf, onInventoryChange, onItemSpawn, openZone, spawnOurs } from "./zones.js";

const RECENT_TICKS = 3;
const CONTAINER =
    /chest|barrel|shulker_box|hopper|furnace|smoker|dispenser|dropper|brewing_stand|crafter|lectern|jukebox|campfire|bookshelf|decorated_pot|vault|frame|shelf|flower_pot|beehive|bee_nest|cauldron|composter/;

// The ordinary drops of mobs (what a kill normally gives), and per-mob extras.
const MOB_LOOT = new Set(
    (
        "rotten_flesh bone arrow gunpowder string spider_eye ender_pearl blaze_rod ghast_tear slime_ball magma_cream leather " +
        "beef porkchop chicken mutton rabbit cooked_beef cooked_porkchop cooked_chicken cooked_mutton cooked_rabbit rabbit_hide " +
        "rabbit_foot feather cod salmon cooked_cod cooked_salmon tropical_fish pufferfish ink_sac glow_ink_sac prismarine_shard " +
        "prismarine_crystals phantom_membrane shulker_shell carrot potato baked_potato coal glowstone_dust redstone sugar stick " +
        "glass_bottle breeze_rod wind_charge armadillo_scute seagrass red_mushroom brown_mushroom snowball"
    )
        .split(" ")
        .map((s) => `minecraft:${s}`),
);
const MOB_EXTRA = { "minecraft:iron_golem": new Set(["minecraft:iron_ingot", "minecraft:poppy"]) };
// Mobs that hold or carry items a player can give them: their drops are never copied.
const CARRIERS = new Set(
    (
        "allay fox panda dolphin piglin piglin_brute villager villager_v2 wandering_trader donkey mule llama trader_llama horse " +
        "camel zombie_horse skeleton_horse chest_minecart hopper_minecart chest_boat armor_stand copper_golem"
    )
        .split(" ")
        .map((s) => `minecraft:${s}`),
);

/** A stack that may be copied: stackable, no name, no lore. */
export function plainStack(stack) {
    try {
        return stack.maxAmount > 1 && !stack.nameTag && stack.getLore().length === 0;
    } catch {
        return false;
    }
}

function spawnExtra(c, extra) {
    const dimension = dimensionOf(c);
    const max = Math.max(1, c.stack.maxAmount);
    let left = Math.min(DROP_ITEMS_CAP, extra);
    while (left > 0) {
        const piece = c.stack.clone();
        piece.amount = Math.min(max, left);
        left -= piece.amount;
        spawnOurs(dimension, piece, c.loc);
    }
}

/** A zone handler that adds (mult - 1) copies of every accepted candidate. */
function multiplier(mult, accept) {
    return (c) => {
        if (mult > 1 && accept(c.stack)) spawnExtra(c, c.stack.amount * (mult - 1));
    };
}

function silkHandler(c) {
    const z = c.zone;
    if (!plainStack(c.stack)) return;
    // Already picked up: the player has the normal drop, so no silk-touched block on top of it.
    if (!c.entity.isValid) {
        z.given = true;
        return;
    }
    c.entity.remove();
    if (z.given) return;
    z.given = true;
    spawnOurs(dimensionOf(c), z.silk.clone(), c.loc);
}

const centre = (b) => ({ x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 });

function isCreative(player) {
    try {
        return String(player.getGameMode()).toLowerCase() === "creative";
    } catch {
        return false;
    }
}

/** playerBreakBlock after-event (exported for tests). */
export function onBreakAfter(ev) {
    const player = ev.player;
    if (!player?.isValid || isCreative(player)) return;
    const fortune = levelOf(player, "fortune");
    const silk = levelOf(player, "silk_touch");
    if (!fortune && !silk) return;
    const block = ev.block;
    const dimension = block.dimension;
    const pos = { x: block.x, y: block.y, z: block.z };
    if (getGenByKey(posKey(dimension, pos))) return; // gens: their drop hook below
    const perm = ev.brokenBlockPermutation;
    if (CONTAINER.test(String(perm?.type?.id ?? ""))) return;
    const base = { dimId: dimension.id, loc: centre(pos), r: 1.5, ticks: RECENT_TICKS };
    if (silk) {
        let item;
        try {
            item = perm.getItemStack(1);
        } catch {
            item = undefined;
        }
        if (!item) return; // no item form (fire, water...): the normal drop stays
        const z = openZone({ ...base, silk: item, given: false, handle: silkHandler });
        // A block that drops nothing (glass, ice) still drops itself with silk touch.
        system.runTimeout(() => {
            if (z.given) return;
            z.given = true;
            try {
                spawnOurs(dimension, item.clone(), base.loc);
            } catch (e) {
                warnThrottled("sgenchant.silk", e);
            }
        }, RECENT_TICKS + DEFER + 2);
        return;
    }
    openZone({ ...base, handle: multiplier(F.dropMult(fortune), plainStack) });
}

function carries(entity) {
    if (CARRIERS.has(entity.typeId)) return true;
    try {
        return (entity.getComponent("minecraft:inventory")?.container?.size ?? 0) > 0;
    } catch {
        return false;
    }
}

/** entityDie after-event: looting kills, and vanishing on a player's death (exported for tests). */
export function onDie(ev) {
    const dead = ev.deadEntity;
    let loc;
    let dimId;
    try {
        loc = { ...dead.location };
        dimId = dead.dimension.id;
    } catch {
        return;
    }
    if (dead.typeId === "minecraft:player") {
        // The death empties the inventory, which looks like throwing everything: not a reason here.
        openZone({ dimId, loc, r: 4, ticks: 10, ignoreThrown: true, handle: vanishHandler });
        return;
    }
    const killer = ev.damageSource?.damagingEntity;
    if (killer?.typeId !== "minecraft:player" || carries(dead)) return;
    const looting = levelOf(killer, "looting");
    if (!looting) return;
    const extra = MOB_EXTRA[dead.typeId];
    const accept = (s) => plainStack(s) && (MOB_LOOT.has(s.typeId) || !!extra?.has(s.typeId));
    openZone({ dimId, loc, r: 2.5, ticks: RECENT_TICKS + 2, handle: multiplier(F.dropMult(looting), accept) });
}

function vanishHandler(c) {
    if (sgLevels(c.stack).vanishing && c.entity.isValid) c.entity.remove();
}

/** entityRemove before-event (read-only): a fishing hook going away is where a catch appears. */
export function onRemoveBefore(ev) {
    const hook = ev.removedEntity;
    if (hook?.typeId !== "minecraft:fishing_hook") return;
    let loc;
    let dimension;
    try {
        loc = { ...hook.location };
        dimension = hook.dimension;
    } catch {
        return;
    }
    let best = 0;
    let bestD = Infinity;
    for (const p of world.getPlayers({ location: loc, maxDistance: 48 })) {
        if (p.dimension.id !== dimension.id) continue;
        const d = (p.location.x - loc.x) ** 2 + (p.location.y - loc.y) ** 2 + (p.location.z - loc.z) ** 2;
        if (d >= bestD) continue;
        bestD = d;
        best = levelOf(p, "luck_of_the_sea"); // the nearest player is the one fishing
    }
    if (!best) return;
    openZone({ dimId: dimension.id, loc, r: 3, ticks: RECENT_TICKS + 3, handle: multiplier(F.dropMult(best), plainStack) });
}

// --- gens --------------------------------------------------------------------------------------------------

/** The gens drop hook: every stack x the fortune multiplier, in normal stacks (lore kept). */
export function multiplyGenDrops(player, stacks) {
    const mult = F.dropMult(levelOf(player, "fortune"));
    if (mult <= 1) return stacks;
    const out = [];
    for (const s of stacks) {
        let left = Math.min(DROP_ITEMS_CAP, s.amount * mult);
        const max = Math.max(1, s.maxAmount);
        while (left > 0) {
            const piece = s.clone();
            piece.amount = Math.min(max, left);
            left -= piece.amount;
            out.push(piece);
        }
    }
    return out;
}

// At import: gens hands drops to its handlers in the order they were added, and main.js imports this
// module before perkshop, so the copies are made before Auto-Sell sells them.
addGenDropHandler(multiplyGenDrops, (player) => levelOf(player, "fortune") > 0);

let wired = false;

export function wireDrops() {
    if (wired) return;
    wired = true;
    const guard = (label, fn) => (ev) => {
        try {
            fn(ev);
        } catch (e) {
            warnThrottled(label, e);
        }
    };
    world.afterEvents.entitySpawn.subscribe(guard("sgenchant.drops", (ev) => onItemSpawn(ev.entity)));
    world.afterEvents.playerInventoryItemChange.subscribe(guard("sgenchant.thrown", onInventoryChange));
    world.afterEvents.playerBreakBlock.subscribe(guard("sgenchant.fortune", onBreakAfter));
    world.afterEvents.entityDie.subscribe(guard("sgenchant.looting", onDie));
    world.beforeEvents.entityRemove.subscribe(guard("sgenchant.luck", onRemoveBefore));
}

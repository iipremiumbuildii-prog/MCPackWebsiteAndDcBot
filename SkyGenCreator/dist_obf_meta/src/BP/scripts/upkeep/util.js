// upkeep/util.js — tiny helpers shared by the four Upkeep features (Clear Lag, Item Stacker, Mob
// Stacker, resetting Mines). Nothing here is a cross-module contract; it just avoids repeating the
// same few lines in every feature file.
import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { PREFIX } from "../core/ui.js";

// One replaceable wall clock for the countdown-based parts of Upkeep (Clear Lag's schedule, a
// mine's "every N minutes"): both need to survive a server restart, which system.currentTick does
// not, so they read real time instead. Tests inject a fake one with setClock() rather than trying
// to mock the global Date - see quests/clock.js for the same pattern used elsewhere in this pack.
let clockSource = () => Date.now();

export function now() {
    return clockSource();
}

export function setClock(fn) {
    clockSource = typeof fn === "function" ? fn : () => Date.now();
}

// A world-wide chat line, prefixed like every other SkyGen message. Used for things every online
// player should see (a Clear Lag countdown, a mine reset warning) - not the same as ui.js's
// ok/info/err, which only ever address one player.
export function broadcast(text) {
    try {
        world.sendMessage(`${PREFIX}${text}`);
    } catch (e) {
        warnThrottled("upkeep.broadcast", e);
    }
}

// Vanilla hostile mobs, by id. Clear Lag's "hostile mobs with no name tag" toggle and nothing else
// reads this - it exists instead of the `minecraft:type_family` component because that component is
// not modelled for generic (non-player) entities in the test harness, and a plain id list behaves
// identically in the mock and the real game, which a component lookup that only "sometimes" works
// would not.
export const HOSTILE_MOB_TYPES = [
    "minecraft:zombie", "minecraft:zombie_villager", "minecraft:husk", "minecraft:drowned",
    "minecraft:skeleton", "minecraft:stray", "minecraft:wither_skeleton", "minecraft:bogged",
    "minecraft:creeper", "minecraft:spider", "minecraft:cave_spider", "minecraft:enderman",
    "minecraft:endermite", "minecraft:witch", "minecraft:slime", "minecraft:magma_cube",
    "minecraft:silverfish", "minecraft:blaze", "minecraft:ghast", "minecraft:guardian",
    "minecraft:elder_guardian", "minecraft:shulker", "minecraft:vex", "minecraft:vindicator",
    "minecraft:evocation_illager", "minecraft:pillager", "minecraft:ravager", "minecraft:phantom",
    "minecraft:hoglin", "minecraft:zoglin", "minecraft:piglin", "minecraft:piglin_brute",
    "minecraft:breeze",
];

export function isHostileMobType(typeId) {
    return HOSTILE_MOB_TYPES.includes(typeId);
}

// Mob Stacker never touches these, whatever the admin's allow/deny list says: a stacked player
// makes no sense, a stacked boss would be a disaster, and villagers/traders carry their own trade
// state per-entity. Kept separate from the allow/deny list (below the exclusion list is deliberate
// policy, not a setting).
export const NEVER_STACK_TYPES = [
    "minecraft:player",
    "minecraft:villager", "minecraft:villager_v2", "minecraft:wandering_trader",
    "minecraft:ender_dragon", "minecraft:wither", "minecraft:elder_guardian", "minecraft:warden",
];

export function isNeverStackType(typeId) {
    return NEVER_STACK_TYPES.includes(typeId);
}

// Everything that is not a living mob but would otherwise turn up in a plain, unfiltered
// dimension.getEntities() sweep: dropped items, projectiles, minecarts/boats, decorations, and any
// of SkyGen's own marker entities ("sg:*", e.g. sg:hologram). Mob Stacker's sweep excludes all of
// these before it ever reaches the allow/deny list - the real `minecraft:type_family` component
// would be the principled way to ask "is this a mob", but it is not modelled for generic entities
// in the test harness, so this behaves identically there and in the real game.
export const NON_MOB_TYPES = [
    "minecraft:item", "minecraft:xp_orb", "minecraft:arrow", "minecraft:trident",
    "minecraft:snowball", "minecraft:egg", "minecraft:ender_pearl", "minecraft:experience_bottle",
    "minecraft:fireball", "minecraft:small_fireball", "minecraft:dragon_fireball",
    "minecraft:wither_skull", "minecraft:wither_skull_dangerous", "minecraft:shulker_bullet",
    "minecraft:llama_spit", "minecraft:tnt", "minecraft:falling_block", "minecraft:fishing_hook",
    "minecraft:lightning_bolt", "minecraft:area_effect_cloud", "minecraft:eye_of_ender_signal",
    "minecraft:xp_bottle", "minecraft:leash_knot", "minecraft:armor_stand", "minecraft:painting",
    "minecraft:item_frame", "minecraft:glow_item_frame", "minecraft:boat", "minecraft:chest_boat",
    "minecraft:minecart", "minecraft:chest_minecart", "minecraft:hopper_minecart",
    "minecraft:tnt_minecart", "minecraft:command_block_minecart",
];

export function isNonMobType(typeId) {
    return typeId.startsWith("sg:") || NON_MOB_TYPES.includes(typeId);
}

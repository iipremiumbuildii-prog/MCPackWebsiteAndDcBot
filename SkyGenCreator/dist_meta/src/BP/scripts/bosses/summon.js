// bosses/summon.js - the boss SUMMON ITEMS (BOSSES_CONTRACT.md, agent DROPS).
//
// The ported "all bosses" add-on summoned its bosses from item JSON (format 1.16.100 Holiday-Creator
// `minecraft:on_use` -> event -> run_command "summon ..." + "clear @s <item> 0 1"), which no longer
// runs. It is re-done here: using a summon item (world.afterEvents.itemUse, plus a click on a block
// via playerInteractWithBlock, deduplicated) spawns that item's SEALED boss a few blocks in front of
// the player and consumes the item. A sealed boss takes no damage and never moves; it wakes when a
// player uses its wake item on it (entity JSON minecraft:interact -> transformation), and the chat
// line says which item that is. SkyGen's own bosses (sg:summon_wraith, sg:summon_colossus: `direct`)
// have no seal: their item spawns the FIGHT form itself, and it fights at once.
// Where it appears (bosses/spot.js): the Colossus walks, so it needs solid ground under its whole 2x2
// footprint; the Wraith hovers, so a clear 2x2x3 space with ground (or water) a few blocks under it is
// enough. Both look 1-3 blocks in front first, then right, left and behind; nothing fitting is refused
// with what to do - never spawned at the player's feet, stuck in a slot or over the open void.
// No summon at all on Peaceful (the game removes the monster-family fight forms; admins too), and a boss
// the world removes the moment it appears gives the item back (watchVanish).
// Boss spawn eggs are off (is_spawnable false on every boss form and prop): a summon item is the only way
// to get a boss, so these rules and the payout protections always apply. Admins can still /summon.
// Every refusal says why and how to fix it. Rules (admins, core/perm.js isAdmin, skip all of them but the
// cooldown):
//   - only where the player may BUILD (world/regions.js canBuild, at their feet AND at the spawn
//     spot): never in a protected zone (build off) nor in somebody else's plot (plot regions are
//     build off with the plot's people as owners);
//   - never in (or touching) a class zone the player may not enter (classes/zones.js - class zones
//     are their own boxes, not regions, so canBuild does not see them; the keep-out only moves players);
//   - one summoned boss per player at a time: a new summon waits until the last one is woken or gone
//     (sealed), or dead or gone (direct - it is alive from the start);
//   - no summon within SEALED_NEAR blocks of any sealed boss (no walls of invulnerable statues), and
//     no DIRECT summon within LIVE_NEAR blocks of any boss that is fighting (no stacked bosses);
//   - one summon per player every 30 s (admins too), refused uses cost nothing;
//   - the item is only taken once the boss has actually spawned.
// The original commands, from scratchpad/bosses/be/all bosses BE/items:
//   tnt:invocar_boss               -> summon tnt:lord_demon_selado   (woken with tnt:olho_boss -> tnt:lord_demon)
//   tnt:invocar_boss_golem_shadow  -> summon tnt:golem_shadow_selado (woken with tnt:cristal_renacimento -> tnt:golem_shadow)
//   tnt:portal                     -> summon tnt:pedra (an Eye of Ender each: pedra_1..6, then tnt:boss_enderman)
// Every other tnt: item's on_use event ran an empty command list, so nothing else needs a script.
// bosses/index.js (DROPS-CORE) calls initBossSummons() from its init.
import { Difficulty, ItemStack, system, world } from "@minecraft/server";
import { safe } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { canBuild } from "../world/regions.js";
import { classById } from "../classes/data.js";
import { mayEnter, zoneBoxes } from "../classes/zones.js";
import { formOf } from "./data.js";
import { lastGateTap } from "./gate_ids.js";
import { HOVER_GROUND, spawnSpot } from "./spot.js";

export { HOVER_GROUND, spawnSpot };

// Names as the players see them (entity lang + the agreed Demon King / Shadow Golem / Ender Warlord).
// A `direct` summon spawns the fight form: `hint` is its line's second sentence (a sealed one's is
// `wake`), `size` x `size` the columns it takes and `height` the free blocks over them (its collision
// box: Wraith 1.2 x 2.8, Colossus 1.8 x 3.4), `hover` a flyer (no ground under every column: spot.js),
// `sound` what plays when it appears.
export const SUMMONS = {
    "sg:summon_wraith": {
        entity: "sg:boss_wraith",
        direct: true,
        hover: true,
        size: 2,
        height: 3,
        name: "the Hollow Wraith",
        appears: "The Hollow Wraith tears free of the Hollow!",
        hint: "Everyone who damages her gets drops for their own class.",
        sound: "mob.evocation_illager.prepare_summon",
    },
    "sg:summon_colossus": {
        entity: "sg:boss_colossus",
        direct: true,
        size: 2,
        height: 4,
        name: "the Seedstone Colossus",
        appears: "The Seedstone Colossus climbs out of the ground!",
        hint: "Everyone who damages it gets drops for their own class.",
        sound: "mob.ravager.roar",
    },
    "tnt:invocar_boss": {
        entity: "tnt:lord_demon_selado",
        name: "the Demon King",
        appears: "The sealed Demon King appears.",
        wake: "Use a Demon King's Eye on it to wake it.",
    },
    "tnt:invocar_boss_golem_shadow": {
        entity: "tnt:golem_shadow_selado",
        name: "the Shadow Golem",
        appears: "The sealed Shadow Golem appears.",
        wake: "Use a Rebirth Crystal on it to wake it.",
    },
    "tnt:portal": {
        entity: "tnt:pedra",
        name: "the Ender Warlord",
        appears: "A Portal Stone appears.",
        wake: "Use 7 Eyes of Ender on it, one at a time, to wake the Ender Warlord.",
    },
};

// Every not-yet-woken form. The Portal Stone becomes a new entity with each eye (pedra -> pedra_1 ... 6).
export const SEALED_TYPES = new Set([
    "tnt:lord_demon_selado",
    "tnt:golem_shadow_selado",
    "tnt:pedra",
    "tnt:pedra_1",
    "tnt:pedra_2",
    "tnt:pedra_3",
    "tnt:pedra_4",
    "tnt:pedra_5",
    "tnt:pedra_6",
]);

export const SUMMON_COOLDOWN_TICKS = 30 * 20;
export const SEALED_NEAR = 16; // no new summon this close to any sealed boss
export const LIVE_NEAR = 32; // no new direct summon this close to any boss that is fighting
export const ZONE_MARGIN = 1; // blocks around the spawn spot that must stay clear of a closed class zone
const TRACK_NEAR = 4; // a Portal Stone that took an eye is a new entity on (about) the same spot
const DEDUPE_TICKS = 10; // itemUse and playerInteractWithBlock can both fire for one click
export const VANISH_CHECK_TICKS = 2; // a boss gone this soon after it appeared was removed by the world

const lastSummon = new Map(); // player id -> tick of their last successful summon
const lastAttempt = new Map(); // player id -> tick of their last attempt (dedupe)
const lastBoss = new Map(); // player id -> { entity, dim, pos, direct }: their last summon, until it wakes (dies) or goes

// What each summon's spot needs (spot.js): a flyer hovers, a walker stands, a sealed statue anywhere.
function spotMode(def) {
    return def.hover ? "hover" : def.direct ? "ground" : "sealed";
}

/** The chat line for "nothing fits": what the boss needs, and what to do about it. */
export function roomMessage(def) {
    const size = def.size ?? 1;
    const height = def.height ?? 2;
    if (def.hover) {
        return (
            `§cNo room for ${def.name}: it needs a clear space ${size} blocks wide and ${height} high, 1-3 blocks from you, ` +
            `over ground or water (at most ${HOVER_GROUND} blocks down) - never over the open void. ` +
            "Stand on your island or plot, away from walls and trees, and use the item again."
        );
    }
    return (
        `§cNo room for ${def.name}: it needs ${size}x${size} blocks of solid ground with ${height} free blocks above, 1-3 blocks from you. ` +
        `Stand on open, flat ground (at least ${size + 2}x${size + 2}, not a ledge, a one-wide path or the void's edge) and use the item again.`
    );
}

// Peaceful removes monster-family mobs, and every boss fight form is one (class abilities need it).
function isPeaceful() {
    try {
        return world.getDifficulty() === Difficulty.Peaceful;
    } catch {
        return false;
    }
}

function floorPos(v) {
    return { x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) };
}

function inBox(box, p) {
    return p.x >= box.min.x && p.x <= box.max.x && p.y >= box.min.y && p.y <= box.max.y && p.z >= box.min.z && p.z <= box.max.z;
}

/**
 * The name of a class zone this player may not enter that holds their feet, or overlaps the spawn
 * spot (ZONE_MARGIN around it, and the two blocks above it: the boss is big). Undefined when clear.
 */
export function closedZoneAt(player, spot) {
    let boxes;
    try {
        const dimId = player.dimension.id;
        boxes = zoneBoxes().filter((b) => b.dim === dimId && !mayEnter(player, b.id));
    } catch (e) {
        console.warn(`[SkyGen] bosses.summon: class zones unreadable: ${e}`);
        return undefined;
    }
    if (!boxes.length) return undefined;
    const feet = floorPos(player.location);
    const s = floorPos(spot);
    const lo = { x: s.x - ZONE_MARGIN, y: s.y, z: s.z - ZONE_MARGIN };
    const hi = { x: s.x + ZONE_MARGIN, y: s.y + 2, z: s.z + ZONE_MARGIN };
    const hit = boxes.find(
        (b) =>
            inBox(b, feet) ||
            (lo.x <= b.max.x && hi.x >= b.min.x && lo.y <= b.max.y && hi.y >= b.min.y && lo.z <= b.max.z && hi.z >= b.min.z),
    );
    return hit ? (classById(hit.id)?.name ?? hit.id) : undefined;
}

function sealedNear(dimension, pos, radius) {
    try {
        return dimension.getEntities({ location: pos, maxDistance: radius }).find((e) => SEALED_TYPES.has(e.typeId));
    } catch {
        return undefined;
    }
}

// A boss FIGHT form (any boss in data.js) within `radius` of `pos`, else undefined.
function fightingNear(dimension, pos, radius) {
    try {
        return dimension.getEntities({ location: pos, maxDistance: radius }).find((e) => formOf(e.typeId)?.kind === "fight");
    } catch {
        return undefined;
    }
}

/**
 * The player's last summoned boss while it is still sealed (followed through the Portal Stone's
 * stages) or, for a direct summon, still alive; else undefined. A boss whose chunk is unloaded
 * counts as gone.
 */
export function waitingSummon(player) {
    const rec = lastBoss.get(player.id);
    if (!rec) return undefined;
    if (rec.direct) {
        try {
            if (rec.entity?.isValid) {
                rec.pos = { ...rec.entity.location };
                return rec.entity;
            }
        } catch {
            // gone mid-read
        }
        lastBoss.delete(player.id);
        return undefined;
    }
    try {
        if (rec.entity?.isValid && SEALED_TYPES.has(rec.entity.typeId)) {
            rec.pos = { ...rec.entity.location };
            return rec.entity;
        }
    } catch {
        // gone mid-read: look around its last spot below
    }
    let dimension;
    try {
        dimension = world.getDimension(rec.dim);
    } catch {
        dimension = undefined;
    }
    const next = dimension && sealedNear(dimension, rec.pos, TRACK_NEAR);
    if (next) {
        rec.entity = next;
        rec.pos = { ...next.location };
        return next;
    }
    lastBoss.delete(player.id);
    return undefined;
}

/**
 * Why `player` may not summon a boss at `spot`: { code, msg } with code "protected" | "zone" |
 * "waiting" | "crowded", or undefined when they may. `def`: the SUMMONS entry (a direct one also
 * keeps LIVE_NEAR from every fighting boss). Admins may anywhere.
 */
export function summonRefusal(player, spot, def) {
    if (isAdmin(player)) return undefined;
    const dim = player.dimension;
    if (!canBuild(player, dim, floorPos(player.location)) || !canBuild(player, dim, floorPos(spot))) {
        return {
            code: "protected",
            msg: "§cYou can only summon a boss where you may build - not in a protected zone or someone else's plot. Go to your own plot (or ground you may build on) and use the item again.",
        };
    }
    const zone = closedZoneAt(player, spot);
    if (zone) {
        return { code: "zone", msg: `§cYou cannot summon a boss inside (or at the edge of) the ${zone} zone. Step out of it, face away from it and use the item again.` };
    }
    const last = waitingSummon(player);
    if (last) {
        let where = "";
        try {
            const p = floorPos(last.location);
            where = ` It is at ${p.x}, ${p.y}, ${p.z}.`;
        } catch {
            // no position to show
        }
        return lastBoss.get(player.id)?.direct
            ? { code: "waiting", msg: `§cYour last boss is still alive.${where} Defeat it (or have an admin remove it) before you summon another.` }
            : { code: "waiting", msg: `§cYour last boss is still sealed.${where} Wake it (or have an admin remove it) before you summon another.` };
    }
    if (sealedNear(dim, spot, SEALED_NEAR)) {
        return { code: "crowded", msg: `§cA sealed boss already waits within ${SEALED_NEAR} blocks. Move at least ${SEALED_NEAR} blocks away from it and use the item again.` };
    }
    if (def?.direct && fightingNear(dim, spot, LIVE_NEAR)) {
        return {
            code: "crowded",
            msg: `§cA boss is already fighting within ${LIVE_NEAR} blocks. Finish that fight, or move at least ${LIVE_NEAR} blocks away, and use the item again.`,
        };
    }
    return undefined;
}

// May `player` summon a boss at `spot`? (summonRefusal without the reason.)
export function maySummonAt(player, spot, def) {
    return !summonRefusal(player, spot, def);
}

// Take one of `typeId` from the player's hand (selected hotbar slot). False when it is not there.
function consumeOne(player, typeId) {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return false;
    const slot = player.selectedSlotIndex;
    const item = container.getItem(slot);
    if (!item || item.typeId !== typeId) return false;
    if (item.amount > 1) {
        item.amount -= 1;
        container.setItem(slot, item);
    } else {
        container.setItem(slot, undefined);
    }
    return true;
}

function holding(player, typeId) {
    const item = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
    return item?.typeId === typeId;
}

// One `typeId` back into the player's inventory, or at their feet when it is full.
function giveBack(player, typeId) {
    const left = player.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(typeId, 1));
    if (left) player.dimension.spawnItem(left, player.location);
}

const PEACEFUL_MSG =
    "§cBosses can't be summoned on Peaceful - the game removes hostile mobs there. Switch the world to Easy or harder " +
    "(Settings > Game > Difficulty) and use the item again.";

/**
 * A boss that is gone VANISH_CHECK_TICKS after it appeared, while its spot is still loaded and no boss form
 * stands there (a transformation leaves its next form on the spot), was removed by the world (Peaceful, a
 * mob-clearing add-on) - no fight happened: the item comes back, the cooldown and the "last boss" record
 * are cleared, and the player is told why.
 */
function watchVanish(player, typeId, def, boss, dimId, spot) {
    system.runTimeout(
        safe("bosses.summon.vanish", () => {
            if (boss.isValid) return;
            const dim = world.getDimension(dimId);
            let loaded = false;
            try {
                loaded = !!dim.getBlock(floorPos(spot));
            } catch {
                loaded = false; // unloaded: the boss is still there, only out of reach
            }
            if (!loaded) return;
            const next = dim.getEntities({ location: spot, maxDistance: TRACK_NEAR }).some((e) => formOf(e.typeId) || SEALED_TYPES.has(e.typeId));
            if (next) return;
            if (lastBoss.get(player.id)?.entity === boss) lastBoss.delete(player.id);
            if (!player.isValid) return;
            lastSummon.delete(player.id);
            giveBack(player, typeId);
            const why = isPeaceful() ? "The world is on Peaceful: switch it to Easy or harder." : "Something in this world clears hostile mobs (another add-on or a command).";
            player.sendMessage(`§c${def.name[0].toUpperCase()}${def.name.slice(1)} vanished the moment it appeared. ${why} Your item was given back.`);
        }),
        VANISH_CHECK_TICKS,
    );
}

/**
 * One use of a summon item. Returns "ok" | "cooldown" | "peaceful" | "room" | "protected" | "zone" |
 * "waiting" | "crowded" | "missing" | "failed" | "dupe" | "gate" (the click tapped a boss gate) | "none"
 * (not a summon item). Exported for tests and for other modules.
 */
export function trySummon(player, typeId) {
    const def = SUMMONS[typeId];
    if (!def || !player?.isValid) return "none";
    const now = system.currentTick;
    if (now - (lastGateTap(player.id) ?? -1e9) < DEDUPE_TICKS) return "gate"; // that click opened a boss gate (gates.js)
    if (now - (lastAttempt.get(player.id) ?? -1e9) < DEDUPE_TICKS) return "dupe";
    lastAttempt.set(player.id, now);
    const since = now - (lastSummon.get(player.id) ?? -1e9);
    if (since < SUMMON_COOLDOWN_TICKS) {
        player.sendMessage(`§cYou can summon another boss in ${Math.ceil((SUMMON_COOLDOWN_TICKS - since) / 20)}s.`);
        return "cooldown";
    }
    if (!holding(player, typeId)) return "missing";
    if (isPeaceful()) {
        player.sendMessage(PEACEFUL_MSG);
        return "peaceful";
    }
    const spot = spawnSpot(player, def.height ?? 2, def.size ?? 1, spotMode(def));
    if (!spot) {
        player.sendMessage(roomMessage(def));
        return "room";
    }
    const refused = summonRefusal(player, spot, def);
    if (refused) {
        player.sendMessage(refused.msg);
        return refused.code;
    }
    let boss;
    try {
        boss = player.dimension.spawnEntity(def.entity, spot);
    } catch (e) {
        const why = String(e?.message ?? e).split("\n")[0].slice(0, 120);
        player.sendMessage(`§cThe game refused to spawn ${def.name} here (${why}). Try a more open spot; if it keeps failing, tell an admin. Your item was kept.`);
        console.warn(`[SkyGen] bosses.summon: ${def.entity}: ${e}`);
        return "failed";
    }
    consumeOne(player, typeId);
    lastSummon.set(player.id, now);
    lastBoss.set(player.id, { entity: boss, dim: player.dimension.id, pos: { ...spot }, direct: !!def.direct });
    watchVanish(player, typeId, def, boss, player.dimension.id, spot);
    player.sendMessage(`§d${def.appears} §f${def.wake ?? def.hint}`);
    try {
        player.dimension.playSound(def.sound ?? "mob.wither.spawn", spot, { volume: def.direct ? 1 : 0.6 });
    } catch {
        // cosmetic only
    }
    return "ok";
}

let started = false;

export function initBossSummons() {
    if (started) return;
    started = true;
    world.afterEvents.itemUse.subscribe(safe("bosses.summon.use", (ev) => trySummon(ev.source, ev.itemStack?.typeId)));
    world.afterEvents.playerInteractWithBlock.subscribe(
        safe("bosses.summon.useOn", (ev) => {
            if (!ev.isFirstEvent) return; // repeats while the button is held
            const typeId = (ev.beforeItemStack ?? ev.itemStack)?.typeId;
            if (SUMMONS[typeId]) trySummon(ev.player, typeId);
        }),
    );
    world.afterEvents.playerLeave.subscribe(
        safe("bosses.summon.leave", (ev) => {
            lastAttempt.delete(ev.playerId);
            const t = lastSummon.get(ev.playerId); // a running cooldown survives a relog
            if (t !== undefined && system.currentTick - t >= SUMMON_COOLDOWN_TICKS) lastSummon.delete(ev.playerId);
            // lastBoss is kept: a relog must not free a new summon while the old boss still waits
        }),
    );
}

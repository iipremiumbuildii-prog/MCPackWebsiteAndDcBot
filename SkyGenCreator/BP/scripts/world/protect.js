// world/protect.js — enforces region flags against the shared before-event chain, plus the
// after-event / periodic safety nets the stable API needs (no before-place, no cancellable hurt).
// Gen blocks are claimed earlier in the chain (PRIORITY.GENS) by the gens module; this file never
// special-cases them.
import { GameMode, system, world } from "@minecraft/server";
import { every, onBreakBefore, onInteractBefore, PRIORITY, safe } from "../core/events.js";
import { err } from "../core/ui.js";
import { addVec, faceOffset } from "../core/util.js";
import { canBuild, canInteract, getRegion, regionAt, regionFlag } from "./regions.js";
// Runtime-only reads into gens/ so the "Players can place gens here" rule is not a dead toggle.
// Not a cycle: gens/place.js imports world/regions.js, which imports nothing back.
import { eggPlacement } from "../gens/place.js";
import { isBossGateType } from "../bosses/gate_ids.js";
import { VIEW_TYPE as INVSEE_VIEW } from "../staff/invsee_ids.js";

const WARN_TICKS = 40; // 2 seconds between "can't build here" messages, per player
const lastWarn = new Map();

function warnBlocked(player, text = "You cannot build here.") {
    const now = system.currentTick;
    if (now - (lastWarn.get(player.id) ?? -1000) < WARN_TICKS) return;
    lastWarn.set(player.id, now);
    err(player, text);
}

// A block that holds items, which the narrower `containers` zone rule covers on its own.
// Block.getComponent is readable inside a before event (no /*NO-READONLY*/ in the typings).
function isContainer(block) {
    try {
        return !!block.getComponent("minecraft:inventory");
    } catch {
        return false; // an unloaded or replaced block is not something to protect
    }
}

onBreakBefore(
    PRIORITY.PROTECT,
    (ev) => {
        if (canBuild(ev.player, ev.dimension, ev.block.location)) return false;
        ev.cancel = true;
        system.run(() => warnBlocked(ev.player));
        return true;
    },
    "protect.break",
);

// Two separate rules on one event.
//
// 1. USING the clicked block (door, button, lever, chest). This is checked whether or not the
//    player is holding something: the old order only looked at the interact rule with an EMPTY
//    hand, so holding a stick was all it took to open every chest in a zone that allows building
//    but not interaction.
// 2. PLACING against it. There is no before-place event in the stable API, so holding any item is
//    treated as a possible placement against the clicked face and blocked when the neighbour cell
//    is not buildable. That is what stops buckets, flint and steel, bone meal, hoes/shovels/axes,
//    spawn eggs, armour stands, boats and end crystals — every one of them is an item used against
//    a block face, and none of them fires a place event we could cancel later.
// Both rules run on EVERY event, including the repeats that fire each tick while the use button is
// held (isFirstEvent false): a repeat does the same vanilla action, so letting it through would
// pour the lava or light the fire the first press was refused. Only the message waits for a press.
onInteractBefore(
    PRIORITY.PROTECT,
    (ev) => {
        const dimension = ev.block.dimension;
        const here = ev.block.location;
        const refuse = (text) => {
            ev.cancel = true;
            if (ev.isFirstEvent) system.run(() => warnBlocked(ev.player, text));
            return true;
        };
        if (!canInteract(ev.player, dimension, here, isContainer(ev.block))) return refuse("You cannot use that here.");
        if (ev.itemStack && !canBuild(ev.player, dimension, addVec(here, faceOffset(ev.blockFace)))) return refuse(undefined);
        return false;
    },
    "protect.interact",
);

// Entities are not blocks, so nothing above sees them: an armour stand can be stripped, a chest
// minecart emptied, a cow sheared or milked, a horse saddled and a name tag used, all inside a zone
// that stops every one of those things when it is a block. playerInteractWithEntity is the only
// stable hook for it (entityHitEntity is after-only — see the report).
const BUILT_ENTITIES = new Set([
    "minecraft:armor_stand",
    "minecraft:item_frame",
    "minecraft:glow_item_frame",
    "minecraft:painting",
    "minecraft:chest_minecart",
    "minecraft:hopper_minecart",
    "minecraft:command_block_minecart",
    "minecraft:tnt_minecart",
    "minecraft:chest_boat",
    "minecraft:end_crystal",
]);

// Items that change whatever they are used on, wherever it is standing.
const ENTITY_TOOLS = /^minecraft:(lead|name_tag|shears|bucket|saddle|.*_horse_armor|.*_dye|chest|.*_bucket)$/;

function changesEntity(typeId) {
    return !!typeId && ENTITY_TOOLS.test(typeId);
}

world.beforeEvents.playerInteractWithEntity.subscribe(
    safe("protect.entity", (ev) => {
        const { player, target, itemStack } = ev;
        if (isBossGateType(target.typeId)) return; // an admin-placed boss gate opens its menu in every zone (bosses/gates.js)
        if (target.typeId === INVSEE_VIEW) return; // an admin's /invsee chest: staff/invsee_chest.js decides who opens it
        const built = BUILT_ENTITIES.has(target.typeId);
        // `built` entities hold or display items, so the containers rule covers them too.
        if (!canInteract(player, target.dimension, target.location, built)) {
            ev.cancel = true;
            system.run(() => warnBlocked(player, "You cannot use that here."));
            return;
        }
        if (!built && !changesEntity(itemStack?.typeId)) return; // riding, trading, feeding: harmless
        if (canBuild(player, target.dimension, target.location)) return;
        ev.cancel = true;
        system.run(() => warnBlocked(player));
    }),
);

// The `gens` flag ("Players can place gens here" in Protected Zones). gens/place.js claims an egg
// click at PRIORITY.GENS and does its own canBuild check, so the build rule later in this chain
// never sees it. This runs one step earlier so a zone can keep gens out even where ordinary
// building is allowed. eggPlacement() is the SAME test place.js uses (a chest opens unless the
// player sneaks), so the two can never disagree about what counts as placing a gen. Cancelling
// here also stops vanilla placing the egg - a real block item - as a plain block.
onInteractBefore(
    PRIORITY.GENS - 1,
    (ev) => {
        if (!eggPlacement(ev)) return false;
        const target = addVec(ev.block.location, faceOffset(ev.blockFace));
        if (regionFlag(ev.block.dimension, target, "gens") !== false) return false;
        ev.cancel = true;
        if (ev.isFirstEvent) system.run(() => err(ev.player, "Gens cannot be placed in this zone."));
        return true;
    },
    "protect.gens",
);

// Safety net: nothing upstream can stop the actual placement, so undo it immediately and hand
// the item back rather than leave a block that should never have landed. A creative placement
// never took the item out of the inventory, so handing one back there would MINT one.
// The item handed back is a copy of the one the player HELD (read in the before-event, only for a
// placement that will be undone): block.getItemStack() has no lore, and a gen-marked bedrock or
// barrier handed back unmarked would then be taken by the anti-cheat's Illegal Items.
const heldAtPlace = new Map(); // player id -> { tick, stack }
world.beforeEvents.playerPlaceBlock.subscribe(
    safe("protect.placeHeld", (ev) => {
        const { player } = ev;
        if (canBuild(player, ev.dimension, ev.block.location)) return;
        const held = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
        if (held) heldAtPlace.set(player.id, { tick: system.currentTick, stack: held.clone() });
    }),
);
world.afterEvents.playerPlaceBlock.subscribe(
    safe("protect.place", (ev) => {
        const { player, block, dimension } = ev;
        const held = heldAtPlace.get(player.id);
        heldAtPlace.delete(player.id);
        if (canBuild(player, dimension, block.location)) return;
        let stack = block.getItemStack(1, true);
        if (stack && held && system.currentTick - held.tick <= 1 && held.stack.typeId === stack.typeId) {
            stack = held.stack;
            stack.amount = 1;
        }
        dimension.setBlockType(block.location, "minecraft:air");
        if (!stack || player.getGameMode() === GameMode.Creative) return;
        const container = player.getComponent("minecraft:inventory")?.container;
        const left = container?.addItem(stack);
        if (left) dimension.spawnItem(left, player.location);
    }),
);

// Explosions only impact blocks whose region allows it (flag defaults to allowed, like build).
world.beforeEvents.explosion.subscribe(
    safe("protect.explosion", (ev) => {
        const kept = ev.getImpactedBlocks().filter((b) => regionFlag(ev.dimension, b.location, "explosions") !== false);
        ev.setImpactedBlocks(kept);
    }),
);

// The stable API has no cancellable hurt event (the 2.11 beta's entityHurt is used only for plot
// entities, plots/protect.js), so pvp === false and invincible are
// enforced with effects on a 10-tick sweep instead. This CANNOT stop: knockback or a projectile
// already in flight, fall/void/fire/drowning damage, /kill, or a hit landing in the up-to-0.5s
// gap before the next sweep re-applies the effect. It is a strong deterrent, not a hard guarantee.
const lastRegion = new Map(); // player.id -> region name last seen, for enter/leave messages
const SWEEP_AMP = 255; // only this sweep gives these effects at 255, so only those are taken off

// Somewhere PvP is on (an open plot, the wild), the sweep's own weakness/resistance comes off at
// once instead of lasting its 2 s: walking from a no-PvP spawn onto an open plot, or a plot's paid
// closing running out, must not leave anyone unable to fight back. Potions, class debuffs and
// staff effects (other amplifiers) are left alone.
function dropSweepEffect(player, type) {
    try {
        if (player.getEffect(type)?.amplifier === SWEEP_AMP) player.removeEffect(type);
    } catch {
        // an effect that ended between the two calls: nothing left to take off
    }
}

every(10, "protect.sweep", () => {
    for (const player of world.getAllPlayers()) {
        const r = regionAt(player.dimension, player.location);
        if (r?.flags.pvp === false) player.addEffect("weakness", 40, { amplifier: SWEEP_AMP, showParticles: false });
        else dropSweepEffect(player, "weakness");
        if (r?.flags.invincible === true) player.addEffect("resistance", 40, { amplifier: SWEEP_AMP, showParticles: false });
        else dropSweepEffect(player, "resistance");

        const prevName = lastRegion.get(player.id);
        const name = r?.name;
        if (name === prevName) continue;
        lastRegion.set(player.id, name);
        if (prevName) {
            const leaveMsg = getRegion(prevName)?.flags.leaveMessage;
            if (leaveMsg) player.sendMessage(leaveMsg);
        }
        if (r?.flags.enterMessage) player.sendMessage(r.flags.enterMessage);
    }
});

world.afterEvents.playerLeave.subscribe((ev) => {
    lastRegion.delete(ev.playerId);
    lastWarn.delete(ev.playerId);
});

import { BlockPermutation, GameMode, system, world } from "@minecraft/server";
import { onInteractBefore, onItemUseBefore, PRIORITY, warnThrottled } from "../core/events.js";
import { cleanTier, tierSuffix } from "../core/genitem.js";
import { err, ok, sound } from "../core/ui.js";
import { addVec, clamp, faceOffset, prettyId } from "../core/util.js";
import { genTypeOfBlockId } from "./eggs.js";
import { genOpts } from "./levels.js";
import { countGens, eggTypeOf, eggUpgradesOf, getGenType, makeGenEggs, maxGens, placedBlockOf } from "./registry.js";
import { getGen, setGen } from "./storage.js";
import { canBuild, regionFlag } from "../world/regions.js";

// (Public gen mode - admins placing ownerless "public mine" gens - was removed at the owner's
// request. Every gen placed now belongs to whoever placed it; an ownerless gen already standing in
// a world from before still works: anyone may mine it, nobody may pick it up.)

export function containerOf(player) {
    return player.getComponent("minecraft:inventory")?.container;
}

// Put a stack in the player's inventory, dropping whatever does not fit at their feet so nothing
// is ever silently destroyed.
export function giveItem(player, stack) {
    const container = containerOf(player);
    const left = container ? container.addItem(stack) : stack;
    if (!left) return true;
    try {
        player.dimension.spawnItem(left, player.location);
    } catch (e) {
        warnThrottled("gens.give", e);
        return false;
    }
    return false;
}

// `count` eggs, split into stacks the item can really hold (a gen block 64; an admin-made gen's egg
// is its block's own item, so a hanging sign egg stacks to 16).
// false = some of them ended up at the player's feet.
export function giveEggs(player, typeId, count, upgrades) {
    let all = true;
    for (const stack of makeGenEggs(typeId, count, upgrades)) {
        if (!giveItem(player, stack)) all = false;
    }
    return all;
}

// The egg the player is holding RIGHT NOW, or undefined if it is no longer an egg of `typeId`.
// The click arrives in a read-only before event and the placement happens a tick later, so the
// stack from the event is a snapshot: the upgrades written into the gen must come from the stack
// that is actually about to be consumed, or a player who swaps hotbar slots in that one tick gets
// an upgraded gen while keeping the upgraded egg.
function heldEgg(player, typeId) {
    const stack = containerOf(player)?.getItem(player.selectedSlotIndex);
    return stack && eggTypeOf(stack) === typeId ? stack : undefined;
}

function takeOneEgg(player, typeId) {
    if (player.getGameMode() === GameMode.Creative) return true;
    const container = containerOf(player);
    const slot = player.selectedSlotIndex;
    const stack = container?.getItem(slot);
    // The player may have swapped slots between the click and this tick - only ever consume an
    // egg of the type we are actually placing.
    if (!stack || eggTypeOf(stack) !== typeId) return false;
    if (stack.amount > 1) {
        stack.amount -= 1;
        container.setItem(slot, stack);
    } else {
        container.setItem(slot, undefined);
    }
    return true;
}

function setBlockTo(block, blockId) {
    try {
        block.setPermutation(BlockPermutation.resolve(blockId));
        return true;
    } catch (e) {
        warnThrottled("gens.place.setBlock", e);
        return false;
    }
}

function place(player, dimension, pos, typeId) {
    const type = getGenType(typeId);
    if (!type || type.deleted) return err(player, "That gen type no longer exists.");
    if (!type.enabled) return err(player, `§f${type.name}§c gens are disabled right now.`);

    const creative = player.getGameMode() === GameMode.Creative;
    const held = heldEgg(player, typeId);
    if (!held && !creative) return err(player, "You are not holding that gen egg any more.");
    const upgrades = eggUpgradesOf(held);

    const range = dimension.heightRange;
    if (pos.y < range.min || pos.y > range.max) return err(player, "That is outside the world.");

    const block = dimension.getBlock(pos);
    if (!block) return err(player, "That chunk is not loaded yet - move closer.");
    if (!block.isAir) return err(player, "A gen needs an empty block to grow in.");
    // Two eggs on the same spot in the same tick: the first system.run below records the gen
    // synchronously, so the second one finds it here and is rejected.
    if (getGen(dimension, pos)) return err(player, "There is already a gen there.");

    // The zone rule world/protect.js applies to an egg click, again for a placement that did not come
    // through that click (the playerPlaceBlock net below).
    if (regionFlag(dimension, pos, "gens") === false) return err(player, "Gens cannot be placed in this zone.");
    if (!canBuild(player, dimension, pos)) return err(player, "You cannot build here.");
    // No limit unless an admin set one (0 = unlimited, the default). countGens, not countOf:
    // gens parked in an unloaded portable plot still count, so unloading a plot is not a way
    // around a limit that IS set.
    const max = maxGens();
    if (max > 0 && countGens(player.id) >= max) {
        return err(player, `You have hit your gen limit (§f${max}§c). Pick one up or upgrade instead.`);
    }

    // The gen block (the block recoloured, tools/make_genblocks.mjs); the plain block when there is
    // none, or when the game does not know it (packs out of step) - the gen still works as one.
    const placed = placedBlockOf(type);
    if (!setBlockTo(block, placed) && (placed === type.block || !setBlockTo(block, type.block))) {
        return err(player, `§f${prettyId(type.block)}§c could not be placed (is that block id valid?).`);
    }

    const rec = { t: typeId, o: player.id, n: player.name };
    // An egg picked up from an upgraded gen carries its level / storage slot / auto miner / tier, so
    // moving a gen never costs what was paid for it. Storage itself is always claimed on pick-up. The
    // tier is never cut to the admin's current max: it was paid for (eggs.js caps it at TIER_MAX).
    if (upgrades) {
        const o = genOpts();
        const level = clamp(Math.floor(upgrades.l ?? 0), 0, o.maxLevel);
        const slot = clamp(Math.floor(upgrades.s ?? 0), 0, o.maxStorageLevel);
        if (level) rec.l = level;
        if (slot) rec.s = slot;
        if (upgrades.m) rec.m = 1;
        if (cleanTier(upgrades.v) > 1) rec.v = cleanTier(upgrades.v);
    }
    if (type.mode === "drop") rec.d = system.currentTick + type.interval;
    setGen(dimension, pos, rec);

    if (!takeOneEgg(player, typeId)) {
        // The egg vanished between the click and now (dropped, swapped, another hand). The gen is
        // already standing and recorded; say so rather than rolling back a block the player sees.
        warnThrottled("gens.place.consume", new Error(`no egg to consume for ${typeId}`));
    }
    sound(player, "random.pop", 1.2);
    const carried = rec.l || rec.s || rec.m ? ` §7(L${rec.l ?? 0}, slot L${rec.s ?? 0}${rec.m ? ", auto miner" : ""} restored)` : "";
    ok(player, `Placed a §f${type.name}${tierSuffix(rec.v)}§a gen.${carried}`);
}

function isContainer(block) {
    try {
        return !!block?.getComponent("minecraft:inventory");
    } catch {
        return false; // unreadable: treat it as a plain block, so the egg still becomes a gen
    }
}

/**
 * The gen type this click places, or undefined when it is not a gen placement. Shared with
 * world/protect.js so the zone rule and the placement always agree on what a placement is.
 * An egg is a real block item (the gen block's own, or an old egg's plain block), so whatever we do
 * not cancel, vanilla places as a bare block with no gen behind it.
 * A chest (anything with an inventory) opens as normal when the player is not sneaking - vanilla
 * opens rather than places there. Sneaking on one, vanilla would place the block, so that click
 * is a gen placement too.
 */
export function eggPlacement(ev) {
    const typeId = eggTypeOf(ev.itemStack);
    if (!typeId) return undefined;
    if (!ev.player?.isSneaking && isContainer(ev.block)) return undefined;
    return typeId;
}

// Egg in hand + right click = place a gen on the clicked face.
onInteractBefore(
    PRIORITY.GENS,
    (ev) => {
        const typeId = eggPlacement(ev);
        if (!typeId) return false;
        // Cancel FIRST, before anything below can throw: every failure after this point leaves
        // the player holding their egg instead of a plain block standing where they clicked.
        ev.cancel = true;
        if (!ev.isFirstEvent) return true; // held button: one gen per press

        const player = ev.player;
        const dimension = ev.block.dimension;
        const pos = addVec(ev.block.location, faceOffset(ev.blockFace));
        system.run(() => {
            if (!player.isValid) return;
            place(player, dimension, pos, typeId);
        });
        return true;
    },
    "gens.place",
);

// Belt and braces. An egg is a gen block's own item, so vanilla WOULD place a bare gen block - with no
// gen record behind it, a dead block - if a click ever got past the handler above uncancelled. Any
// player placement of a gen block is therefore refused here, before it happens (nothing is placed,
// nothing is consumed), and handed to place() instead, with every check an egg click gets.
world.beforeEvents.playerPlaceBlock.subscribe((ev) => {
    if (!genTypeOfBlockId(ev.permutationToPlace?.type?.id)) return;
    ev.cancel = true; // first: nothing below may leave a record-less gen block standing
    try {
        const { player, block } = ev;
        const dimension = block.dimension;
        const pos = { x: block.location.x, y: block.location.y, z: block.location.z };
        system.run(() => {
            if (!player.isValid) return;
            const typeId = eggTypeOf(containerOf(player)?.getItem(player.selectedSlotIndex));
            if (typeId) place(player, dimension, pos, typeId);
        });
    } catch (e) {
        warnThrottled("gens.placeBlock", e);
    }
});

// An egg is a real item, and some block items do something on their own when used in the air: a
// carrots gen's egg is a carrot, a cave-vines gen's egg is glow berries - eating one would destroy
// the egg. An egg is only ever placed, so any other use of one is cancelled.
onItemUseBefore(
    PRIORITY.GENS,
    (ev) => {
        if (!eggTypeOf(ev.itemStack)) return false;
        ev.cancel = true;
        return true;
    },
    "gens.eggUse",
);

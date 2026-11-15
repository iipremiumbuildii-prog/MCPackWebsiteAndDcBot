// gens/drops_give.js - where a hand-mined gen's drops go. Two sources feed it:
//   - a gen standing as its plain vanilla block (placed before gen blocks existed, until the regrow
//     sweep swaps it): the game drops the vanilla item entity and handleDrops() collects it.
//   - a gen block (sg:genblock_*): its loot table is empty, so gens/genloot.js works out the vanilla
//     drop and giveBlockDrops() hands it over at once.
// Both end in deliver(): a double-drops event's copies, the perk drop handlers, then the inventory ->
// the gen's own storage -> the ground on the gen, and one "inventory full" message. Everything is
// tagged "From: X Generator" (core/genitem.js) before it gets there - that is what makes it sellable.
import { system } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { isGenItem, tagGenItem } from "../core/genitem.js";
import { err, info } from "../core/ui.js";
import { commas, posKey, prettyId } from "../core/util.js";
import { mayClaim } from "./actions.js";
import { rollDrops } from "./genloot.js";
import { accrue, capacityOf, productOf, storedOf, usesStorage } from "./levels.js";
import { containerOf } from "./place.js";
import { dropsToInventory, tagDrops } from "./registry.js";
import { getGenByKey, markDirty } from "./storage.js";

const DROP_RADIUS = 1.5;

// Items this module drops back on the gen (a full inventory's overflow, a re-tagged copy) are added
// to the break's "already there" set, so the second collection pass never picks them up again - with
// a double-drops event running it would otherwise copy them a second time.
function own(before, entity) {
    if (before && entity?.id) before.add(entity.id);
    return entity;
}

/** The item entities lying on a gen block right now, as a Set of entity ids. */
export function itemIdsAt(dimension, pos) {
    const ids = new Set();
    try {
        const location = { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 };
        for (const e of dimension.getEntities({ type: "minecraft:item", location, maxDistance: DROP_RADIUS })) {
            ids.add(e.id);
        }
    } catch (e) {
        warnThrottled("gens.drops.snapshot", e);
    }
    return ids;
}

// --- drop handlers (added for perkshop/: double drops, auto-smelt, auto-sell; additive) ----------
// fn(player, stacks, type) -> stacks. A hand-mined gen's drops pass through every handler AFTER they
// were tagged and after the server double-drops event added its copies, and before anything reaches
// the inventory. A handler returns the stacks the player should still receive: it may change, add
// or leave out stacks, and anything it leaves out it has already accounted for (paid for). A handler
// that throws changes nothing. `applies(player)` (optional) keeps every player it does not care
// about on the plain path, where a vanilla drop is dealt with where it lies.
const dropHandlers = [];

export function addGenDropHandler(fn, applies) {
    if (typeof fn === "function") dropHandlers.push({ fn, applies });
}

export function hasDropHandlers() {
    return dropHandlers.length > 0;
}

function handlersFor(player) {
    if (!dropHandlers.length || !player.isValid) return [];
    return dropHandlers.filter((h) => {
        try {
            return !h.applies || h.applies(player) === true;
        } catch (e) {
            warnThrottled("gens.dropHandler.applies", e);
            return false;
        }
    });
}

function runHandlers(player, stacks, type, hooks) {
    for (const h of hooks) {
        try {
            const next = h.fn(player, stacks.slice(), type);
            if (Array.isArray(next)) stacks = next.filter(Boolean);
        } catch (e) {
            warnThrottled("gens.dropHandler", e);
        }
    }
    return stacks;
}

// --- a full inventory -------------------------------------------------------------------------------
// What does not fit goes into the gen's own storage - the same count the auto miner fills and Claim
// Storage pays out - when it is the gen's product, the miner may claim that storage and there is
// room. Anything else stays on the gen, tagged. The storage only ever takes a stack that exists
// nowhere else any more (its drop entity is already gone), so nothing is both stored and on the ground.

// { rec, key, room } when `stack` may go into this gen's storage (room can be 0: full), else undefined.
function storageFor(player, dimension, pos, type, stack) {
    if (!type || !stack) return undefined;
    const key = posKey(dimension, pos);
    const rec = getGenByKey(key);
    if (!rec || !usesStorage(rec, type) || stack.typeId !== productOf(type).id) return undefined;
    if (!mayClaim(player, rec, dimension, pos)) return undefined;
    return { rec, key, room: capacityOf(rec) - accrue(rec, key) };
}

// Stores what it can of `stack` and returns the rest (undefined = all of it went in).
function toStorage(player, dimension, pos, type, stack, tally) {
    const slot = storageFor(player, dimension, pos, type, stack);
    const put = slot ? Math.max(0, Math.min(Math.floor(slot.room), stack.amount)) : 0;
    if (put > 0) {
        slot.rec.c = storedOf(slot.rec) + put;
        markDirty(slot.key);
        tally.stored += put;
        tally.item = stack.typeId;
    }
    if (put >= stack.amount) return undefined;
    if (slot) tally.full = true;
    const rest = put > 0 ? stack.clone() : stack;
    if (put > 0) rest.amount = stack.amount - put;
    tally.ground += rest.amount;
    return rest;
}

const fullAt = new Map(); // player id -> last "inventory full" message tick (one every five seconds)

function tellOverflow(player, tally) {
    if (!tally.stored && !tally.ground) return;
    const now = system.currentTick;
    if (now - (fullAt.get(player.id) ?? -1000) < 100) return;
    fullAt.set(player.id, now);
    if (tally.stored) info(player, `§eInventory full - §f${commas(tally.stored)} ${prettyId(tally.item)}§e went into this gen's storage (claim it from the gen's menu).`);
    if (tally.ground) err(player, tally.full ? "Your inventory and this gen's storage are full - the rest is lying on the gen." : "Inventory full - the rest is lying on the gen.");
}

export function forgetDropPlayer(playerId) {
    fullAt.delete(playerId);
}

// --- the shared core -----------------------------------------------------------------------------------

function contextOf(player, dimension, pos, type, before) {
    const toInventory = dropsToInventory() && player.isValid;
    return {
        player,
        dimension,
        pos,
        type,
        before,
        container: toInventory ? containerOf(player) : undefined,
        tally: { stored: 0, ground: 0 },
        location: { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 },
    };
}

// What the inventory did not take: the gen's storage, then the ground on the gen.
function afterInventory(ctx, left) {
    const rest = toStorage(ctx.player, ctx.dimension, ctx.pos, ctx.type, left, ctx.tally);
    if (rest) own(ctx.before, ctx.dimension.spawnItem(rest, ctx.location));
}

// One stack that exists nowhere in the world: inventory first, then storage, then the ground.
function giveOne(ctx, stack) {
    if (!ctx.container) {
        own(ctx.before, ctx.dimension.spawnItem(stack, ctx.location));
        return;
    }
    const left = ctx.container.addItem(stack);
    if (left) afterInventory(ctx, left);
}

/**
 * The end of both paths. `stacks` are this break's drops, tagged and no longer in the world. A
 * double-drops event adds one copy of each - handed out after the originals, so a nearly full
 * inventory keeps the real drop, not the bonus - then the handlers run, then everything is given.
 */
function deliver(ctx, stacks, double, hooks) {
    let all = double ? [...stacks, ...stacks.map((s) => s.clone())] : stacks;
    if (hooks.length && all.length) all = runHandlers(ctx.player, all, ctx.type, hooks);
    for (const stack of all) {
        try {
            giveOne(ctx, stack);
        } catch (e) {
            warnThrottled("gens.collect.give", e);
        }
    }
    if (ctx.container) tellOverflow(ctx.player, ctx.tally);
}

// `tier` is the gen's (levels.js tierOf): an evolved gen's drops say "From: X Generator V2" and sell for more.
function tagged(stack, typeName, tag, fresh, tier = 1) {
    if (!tag || isGenItem(stack)) return stack;
    return tagGenItem(fresh ? stack : stack.clone(), typeName, tier);
}

// --- a gen block: the drop is made here --------------------------------------------------------------

/**
 * A gen block broke. The game dropped nothing, so the vanilla drop for `tool` is made here (see
 * gens/genloot.js; `harvested` false = the wrong tool, nothing) and handed over through the same
 * pipeline as a collected drop. Nothing exists in the world before this runs, so nothing can be
 * taken twice. Returns how many stacks the break made (0 = nothing).
 */
export function giveBlockDrops(player, dimension, pos, type, tool, harvested, double, tier = 1) {
    const made = rollDrops(type, tool, harvested);
    if (!made.length) return 0;
    const tag = tagDrops();
    const stacks = made.map((s) => {
        try {
            return tagged(s, type.name, tag, true, tier);
        } catch (e) {
            warnThrottled("gens.loot.tag", e); // a name the lore line cannot hold: untagged beats lost
            return s;
        }
    });
    deliver(contextOf(player, dimension, pos, type, undefined), stacks, double, handlersFor(player));
    return made.length;
}

// --- a vanilla block: the drop entity is collected ---------------------------------------------------

// No handlers: each drop is dealt with where it lies, the replacement always made before the original
// goes. Ground mode swaps it for its tagged copy; otherwise it goes into the inventory, and when none
// of it fits and the gen's storage cannot take it either, it stays where it is (tagged).
function placeDrop(ctx, entity, stack, out) {
    const retagged = out !== stack;
    const swap = () => {
        own(ctx.before, ctx.dimension.spawnItem(out, entity.location));
        entity.remove();
    };
    if (!ctx.container) {
        if (retagged) swap();
        return;
    }
    const left = ctx.container.addItem(out);
    const slot = left && left.amount >= out.amount ? storageFor(ctx.player, ctx.dimension, ctx.pos, ctx.type, left) : undefined;
    if (left && left.amount >= out.amount && !(slot?.room > 0)) {
        ctx.tally.ground += left.amount;
        if (slot) ctx.tally.full = true;
        if (retagged) swap();
        return;
    }
    entity.remove();
    if (left) afterInventory(ctx, left);
}

/**
 * What the vanilla break just dropped on the gen: stamp it with the generator's lore line and, when
 * drops-to-inventory is on, move it into the miner's inventory (see deliver). Only entities that were
 * not there before the break (`before`) are taken. With drop handlers every drop entity is removed
 * BEFORE its stack is used (one that cannot be removed is left alone), so no stack can exist twice.
 * Returns how many new drops it found (0 = the drop has not appeared yet).
 */
export function handleDrops(player, dimension, pos, typeName, before, double = false, type = undefined, tier = 1) {
    const hooks = handlersFor(player);
    const ctx = contextOf(player, dimension, pos, type, before);
    const tag = tagDrops();
    if (!hooks.length && !ctx.container && !tag && !double) return 1; // nothing to do, so no second look either
    let items;
    try {
        items = dimension.getEntities({ type: "minecraft:item", location: ctx.location, maxDistance: DROP_RADIUS });
    } catch (e) {
        warnThrottled("gens.collect.find", e);
        return 1;
    }
    const claimed = []; // with handlers: every stack, taken out of the world. Without: the double copies.
    let found = 0;
    for (const entity of items) {
        if (before?.has(entity.id)) continue; // it was already lying there: somebody else's
        try {
            const stack = entity.getComponent("minecraft:item")?.itemStack;
            if (!stack) continue;
            found++;
            const out = tagged(stack, typeName, tag, false, tier);
            if (hooks.length) {
                entity.remove();
                claimed.push(out);
                continue;
            }
            if (double) claimed.push(out.clone());
            placeDrop(ctx, entity, stack, out);
        } catch (e) {
            warnThrottled("gens.collect.move", e);
        }
    }
    // With handlers the copies are added in deliver(); without, `claimed` already holds just the copies.
    deliver(ctx, claimed, hooks.length > 0 && double, hooks);
    return found;
}

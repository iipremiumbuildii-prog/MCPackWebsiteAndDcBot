import { BlockPermutation, ItemStack, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { tagGenItem, tierFactor, tierSuffix } from "../core/genitem.js";
import { addMoney, canAfford, fmtMoney, getMoney, takeMoney } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { addStat } from "../core/stats.js";
import { confirm, err, info, ok, sound } from "../core/ui.js";
import { commas, posKey, prettyId, roundMoney } from "../core/util.js";
import { getPrice } from "../eco/prices.js";
import { sellMultiplier } from "../eco/sell.js";
import { setEggOwner } from "./eggs.js";
import { genOwnerName, tellPickedUp } from "./owner.js";
import { containerOf, giveItem } from "./place.js";
import { getGenType, isGenBlockOf, makeGenEgg, tagDrops } from "./registry.js";
import { deleteGen, getGen, markDirty } from "./storage.js";
import {
    accrue,
    autoMinerCost,
    capacityOf,
    genLabel,
    genOpts,
    levelCost,
    levelOf,
    minerOn,
    minerSeconds,
    productOf,
    resetAccrual,
    storageCost,
    storageLevelOf,
    storedOf,
    takeStored,
    tierBonusText,
    tierCost,
    tierOf,
    usesStorage,
} from "./levels.js";

// Everything a gen menu button actually DOES: money in, items out, blocks changed. menu.js draws,
// this file decides. Every action re-reads the record first - a menu can sit open for minutes.

// --- blocks ---------------------------------------------------------------------------------------

export function blockAt(dimension, pos) {
    try {
        const range = dimension.heightRange;
        if (pos.y < range.min || pos.y > range.max) return undefined;
        return dimension.getBlock(pos);
    } catch (e) {
        warnThrottled("gens.actions.block", e);
        return undefined;
    }
}

export function setBlock(dimension, pos, blockId) {
    const block = blockAt(dimension, pos);
    if (!block) return false;
    try {
        block.setPermutation(BlockPermutation.resolve(blockId));
        return true;
    } catch (e) {
        warnThrottled("gens.actions.setBlock", e);
        return false;
    }
}

export function clearBlock(dimension, pos, type) {
    const block = blockAt(dimension, pos);
    if (!block) return false;
    // Mid-regrow the block is already air; only ever remove the gen's own block, never whatever
    // a player may have built in the hole. (Its own block: the gen block, or the plain block of a gen
    // placed before gen blocks existed.)
    if (!block.isAir && !isGenBlockOf(type, block.typeId)) return false;
    try {
        if (!block.isAir) block.setType("minecraft:air");
        return true;
    } catch (e) {
        warnThrottled("gens.actions.clear", e);
        return false;
    }
}

// --- helpers ----------------------------------------------------------------------------------------

function ownerPlayer(rec) {
    if (!rec?.o) return undefined;
    for (const p of world.getAllPlayers()) {
        if (p.id === rec.o) return p;
    }
    return undefined;
}

function shortfall(player, cost) {
    return `You need §f${fmtMoney(cost - getMoney(player))}§c more (§f${fmtMoney(cost)}§c in total).`;
}

// Owner or admin may upgrade, evolve and pick up; claiming is owner-only (see claimStorage).
function mayManage(player, rec) {
    return (!!rec.o && rec.o === player.id) || isAdmin(player);
}

function load(player, dimension, pos) {
    const rec = getGen(dimension, pos);
    if (!rec) {
        err(player, "That gen is gone.");
        return undefined;
    }
    const key = posKey(dimension, pos);
    accrue(rec, key); // always look at a gen with its storage up to date
    return { rec, key, type: getGenType(rec.t) };
}

// Move `count` of an item into a player's inventory, one stack at a time. Returns how many
// actually fit - the rest is the caller's problem (it stays in the gen, never on the floor).
// `typeName` (and `tier`) stamp the generator lore line that makes the items sellable (core/genitem.js).
function giveToContainer(player, itemId, count, typeName, tier = 1) {
    const container = containerOf(player);
    if (!container) return 0;
    // An admin can point a custom type's product at anything, including items that do not stack to
    // 64 (an ender pearl stops at 16, a bucket at 1). new ItemStack(id, 64) throws for those, which
    // used to report the gen as unclaimable for ever - so the real limit is read from the item.
    let perStack = 64;
    try {
        perStack = Math.max(1, new ItemStack(itemId, 1).maxAmount);
    } catch (e) {
        warnThrottled("gens.claim.item", e); // unknown item id: nothing can be handed over at all
        return 0;
    }
    const tag = tagDrops();
    let left = count;
    while (left > 0) {
        const want = Math.min(perStack, left);
        let stack;
        try {
            stack = new ItemStack(itemId, want);
            if (tag && typeName) tagGenItem(stack, typeName, tier);
        } catch (e) {
            warnThrottled("gens.claim.item", e);
            break;
        }
        const remainder = container.addItem(stack);
        const fitted = want - (remainder?.amount ?? 0);
        if (fitted <= 0) break; // inventory full
        left -= fitted;
    }
    return count - left;
}

/**
 * Pay whatever is in the gen's storage to `player`, in whichever claim mode the admin set.
 * Cash empties the storage; items only empty what fitted in the inventory. An evolved gen's storage
 * is worth its tier's +20% a tier either way: cash pays it here, items carry the tier in their tag
 * ("From: Coal Ore Generator V2") and eco/sell.js pays it when they are sold.
 * @returns {any} { count, money, items, name, error }
 */
function payStorage(player, rec, type, key) {
    const count = storedOf(rec);
    const product = productOf(type);
    const name = prettyId(product.id);
    if (count <= 0) return { count: 0, money: 0, name };
    const price = getPrice(product.id);
    const tier = tierOf(rec);
    // A product with no sell price (bedrock and the other unobtainable blocks) is paid out as items: an
    // error here would also block Evolve and Pick Up, which settle the storage first.
    if (genOpts().claimMode === "items" || !(price > 0)) {
        const moved = giveToContainer(player, product.id, count, type?.name ?? prettyId(rec.t), tier);
        takeStored(rec, moved, key);
        return { count: moved, money: 0, items: true, name };
    }
    const money = roundMoney(count * price * tierFactor(tier) * sellMultiplier(player));
    takeStored(rec, count, key);
    addMoney(player, money);
    addStat(player, "sold", count);
    return { count, money, name };
}

function describe(res) {
    if (res.items) return `§f${commas(res.count)}x ${res.name}`;
    return `§f${commas(res.count)}x ${res.name}§r for §f${fmtMoney(res.money)}`;
}

/**
 * Empty a gen's storage before it changes type or leaves the world. The owner is paid if they are
 * reachable; if they are offline nothing can be credited, so an admin has to confirm the loss in
 * so many words rather than value silently disappearing.
 * @returns {Promise<boolean>} false = abort whatever asked for this
 */
async function settleStorage(player, rec, type, key, action) {
    const count = storedOf(rec);
    if (count <= 0) return true;
    const owner = rec.o === player.id ? player : ownerPlayer(rec);
    if (owner) {
        const res = payStorage(owner, rec, type, key);
        if (res.error) return (err(player, res.error), false);
        if (storedOf(rec) > 0) {
            err(player, `§f${commas(storedOf(rec))}§c items did not fit in ${owner === player ? "your" : `§f${owner.name}§c's`} inventory. Free some space first - nothing is thrown away.`);
            return false;
        }
        if (owner === player) ok(player, `Claimed ${describe(res)}§a.`);
        else {
            info(player, `Paid §f${owner.name}§7 their storage first: ${describe(res)}§7.`);
            info(owner, `An admin ${action} your §f${genLabel(rec, type)}§7 - ${describe(res)}§7 went to you.`);
        }
        return true;
    }
    const price = getPrice(productOf(type).id);
    const worth = price > 0 ? fmtMoney(roundMoney(count * price * tierFactor(tierOf(rec)))) : "an unknown amount";
    const whose = genOwnerName(rec); // the known-players name when the record has none (gens/owner.js)
    const yes = await confirm(
        player,
        "Storage will be lost",
        `§f${whose ?? "The owner"}§r is offline, so the §f${commas(count)}§r stored items (about §f${worth}§r) cannot be paid to anyone.\n\n§cThey will be destroyed.§r Continue?`,
    );
    if (!yes) return false;
    takeStored(rec, count, key);
    info(player, `§f${commas(count)}§7 stored items were destroyed - §f${whose ?? "the owner"}§7 is offline and was credited §fnothing§7.`);
    return true;
}

// --- buying -------------------------------------------------------------------------------------------

export function buyLevel(player, dimension, pos) {
    const g = load(player, dimension, pos);
    if (!g) return;
    if (!mayManage(player, g.rec)) return err(player, "That is not your gen.");
    const o = genOpts();
    const level = levelOf(g.rec);
    if (level >= o.maxLevel) return err(player, `This gen is already at the highest level (§fL${o.maxLevel}§c).`);
    const cost = levelCost(g.type, level);
    if (!canAfford(player, cost)) return err(player, shortfall(player, cost));
    takeMoney(player, cost);
    g.rec.l = level + 1;
    markDirty(g.key);
    sound(player, "random.levelup");
    ok(player, `Auto Miner speed §fL${level + 1}§a for §f${fmtMoney(cost)}§a - it now mines every §f${minerSeconds(g.type, level + 1, tierOf(g.rec)).toFixed(1)}s§a.`);
}

export function buyStorage(player, dimension, pos) {
    const g = load(player, dimension, pos);
    if (!g) return;
    if (!mayManage(player, g.rec)) return err(player, "That is not your gen.");
    if (!usesStorage(g.rec, g.type)) return err(player, "This gen has no storage to upgrade.");
    const o = genOpts();
    const level = storageLevelOf(g.rec);
    if (level >= o.maxStorageLevel) return err(player, `Storage is already at the highest slot (§fL${o.maxStorageLevel}§c).`);
    const cost = storageCost(g.type, level);
    if (!canAfford(player, cost)) return err(player, shortfall(player, cost));
    takeMoney(player, cost);
    g.rec.s = level + 1;
    markDirty(g.key);
    sound(player, "random.levelup");
    ok(player, `Storage slot §fL${level + 1}§a - it now holds §f${commas(capacityOf(g.rec))}§a items.`);
}

export function buyAutoMiner(player, dimension, pos) {
    const g = load(player, dimension, pos);
    if (!g) return;
    if (!mayManage(player, g.rec)) return err(player, "That is not your gen.");
    if (!usesStorage(g.rec, g.type)) return err(player, "An auto miner needs a gen with storage.");
    if (g.rec.m) return err(player, "This gen already has an auto miner.");
    const cost = autoMinerCost(g.type);
    if (!canAfford(player, cost)) return err(player, shortfall(player, cost));
    takeMoney(player, cost);
    g.rec.m = 1;
    resetAccrual(g.rec); // it starts producing NOW, not from whenever this record was last touched
    accrue(g.rec, g.key);
    markDirty(g.key);
    sound(player, "random.levelup");
    ok(player, `Auto Miner installed for §f${fmtMoney(cost)}§a - it fills storage even while you are away.`);
}

// On <-> off. Switched off it produces nothing and the gen can be mined by hand again; switched on
// the gen cannot be broken. Everything produced so far is banked first, and the clock restarts on
// the way back on, so the time it was off is never paid.
export function toggleAutoMiner(player, dimension, pos) {
    const g = load(player, dimension, pos);
    if (!g) return;
    if (!mayManage(player, g.rec)) return err(player, "That is not your gen.");
    if (!g.rec.m) return err(player, "This gen has no Auto Miner.");
    if (minerOn(g.rec)) {
        accrue(g.rec, g.key);
        g.rec.p = 1;
        resetAccrual(g.rec);
        markDirty(g.key);
        ok(player, "Auto Miner §foff§a - you can mine this gen by hand now.");
    } else {
        delete g.rec.p;
        resetAccrual(g.rec);
        accrue(g.rec, g.key);
        markDirty(g.key);
        ok(player, "Auto Miner §fon§a - it mines for you; the block stays put.");
    }
}

// --- claiming -------------------------------------------------------------------------------------------

// --- claim access hook (added for plots/: teammates share the gens on a team plot; additive) ----
// fn(player, rec, dimension, pos) -> true lets a non-owner claim an OWNED gen's storage (the value
// goes to the claimer). A public gen can never be claimed, hook or not.
const claimChecks = [];

export function addClaimAccessCheck(fn) {
    if (typeof fn === "function") claimChecks.push(fn);
}

export function mayClaim(player, rec, dimension, pos) {
    if (!rec.o) return false;
    if (rec.o === player.id) return true;
    return claimChecks.some((fn) => {
        try {
            return fn(player, rec, dimension, pos) === true;
        } catch (e) {
            warnThrottled("gens.claimCheck", e);
            return false;
        }
    });
}

/**
 * claimStorage without any chat message, for a caller that reports one total (plots' "Claim All
 * Gens"). -> { ok, denied?, count, money, items?, name?, error? }
 */
export function claimStorageQuiet(player, dimension, pos) {
    const rec = getGen(dimension, pos);
    if (!rec) return { ok: false, count: 0, money: 0 };
    if (!mayClaim(player, rec, dimension, pos)) return { ok: false, denied: true, count: 0, money: 0 };
    const key = posKey(dimension, pos);
    accrue(rec, key);
    const type = getGenType(rec.t);
    if (storedOf(rec) <= 0) return { ok: true, count: 0, money: 0 };
    const res = payStorage(player, rec, type, key);
    return { ok: !res.error, ...res };
}

export function claimStorage(player, dimension, pos) {
    const g = load(player, dimension, pos);
    if (!g) return;
    if (!mayClaim(player, g.rec, dimension, pos)) return err(player, "Only the owner can claim this gen's storage.");
    const count = storedOf(g.rec);
    if (count <= 0) return info(player, "There is nothing stored yet.");
    const res = payStorage(player, g.rec, g.type, g.key);
    if (res.error) return err(player, res.error);
    if (res.count <= 0) return err(player, "Your inventory is full - nothing could be claimed.");
    sound(player, "random.orb");
    const left = storedOf(g.rec);
    ok(player, `Claimed ${describe(res)}§a.${left ? ` §7${commas(left)} left in storage (inventory full).` : ""}`);
}

// --- evolve (tiers) / pick up ------------------------------------------------------------------------------

/**
 * Evolve: at max level, the SAME gen goes up one tier (V1 -> V2 ... up to the admin's max, V5 by
 * default). Its type, level, storage slot, Auto Miner and on/off switch all stay; only `v` changes,
 * which makes its drops sell for +20% a tier and its Auto Miner run +20% a tier faster (levels.js).
 * Whatever the storage holds was made at the OLD tier, so it is paid out first (at the old tier's
 * price) - otherwise a full storage would be sold at the new tier's price it never earned.
 * `expect` ({ tier, cost }) is what the player's confirm showed: if the gen was evolved by someone else
 * or the price moved (admin tier-cost settings, the egg's price) while it sat open, nothing is charged.
 */
export async function evolveTier(player, dimension, pos, expect) {
    const g = load(player, dimension, pos);
    if (!g) return;
    if (!mayManage(player, g.rec)) return err(player, "That is not your gen.");
    const o = genOpts();
    const tier = tierOf(g.rec);
    if (tier >= o.maxTier) return err(player, `This gen is already §fV${tier}§c - the highest tier.`);
    if (levelOf(g.rec) < o.maxLevel) return err(player, `Take this gen to §fL${o.maxLevel}§c before evolving it.`);
    const cost = tierCost(g.type, tier);
    if (expect && (tier !== expect.tier || cost !== expect.cost)) return err(player, changedSince(tier, cost));
    if (!canAfford(player, cost)) return err(player, shortfall(player, cost));
    if (!(await settleStorage(player, g.rec, g.type, g.key, "evolved"))) return;
    const rec = getGen(dimension, pos);
    // The storage confirm above can sit open too: the gen may be gone, evolved or re-priced meanwhile.
    if (!rec) return err(player, "That gen is gone.");
    const now = tierOf(rec);
    const nowCost = tierCost(getGenType(rec.t) ?? g.type, now);
    if (now !== tier || nowCost !== cost) return err(player, changedSince(now, nowCost));
    if (!takeMoney(player, cost)) return err(player, shortfall(player, cost));
    accrue(rec, g.key); // the minutes since the menu opened were mined at the old pace
    rec.v = tier + 1;
    markDirty(g.key);
    sound(player, "random.levelup");
    ok(player, `Evolved to §f${genLabel(rec, g.type)}§a for §f${fmtMoney(cost)}§a - its drops sell for §f${tierBonusText(rec.v)}§a and its Auto Miner runs §f${tierBonusText(rec.v)}§a faster.`);
}

// Evolve refused because the tier or price is no longer what the player agreed to.
function changedSince(tier, cost) {
    const next = tier >= genOpts().maxTier ? "that is the highest tier" : `its next Evolve costs §f${fmtMoney(cost)}§c`;
    return `This gen is §fV${tier}§c now and ${next} - nothing was charged, have another look.`;
}

export async function pickUpGen(player, dimension, pos) {
    const g = load(player, dimension, pos);
    if (!g) return;
    if (!mayManage(player, g.rec)) return err(player, `That is not your gen - it belongs to §f${genOwnerName(g.rec) ?? "another player"}§c.`);
    // An admin picking up somebody else's gen is told whose it was, and the egg says so too
    // ("Owner: <name>", eggs.js) for whoever holds it next (gens/owner.js). Nothing else changes.
    const other = g.rec.o !== player.id;
    const ownerName = other ? genOwnerName(g.rec) : undefined;
    // The egg is built BEFORE anything is removed: if it cannot be made, the gen simply stays. The tier
    // rides on the egg like the level does (eggs.js), so a V3 gen comes back as a V3 gen.
    const upgrades = { l: levelOf(g.rec), s: storageLevelOf(g.rec), m: g.rec.m ? 1 : 0, v: tierOf(g.rec) };
    let egg;
    try {
        egg = makeGenEgg(g.rec.t, 1, upgrades);
        if (ownerName) setEggOwner(egg, ownerName);
    } catch (e) {
        warnThrottled("gens.pickup.egg", e);
        return err(player, "This gen's egg cannot be made - ask an admin. The gen was left where it is.");
    }
    if (!(await settleStorage(player, g.rec, g.type, g.key, "picked up"))) return;
    if (!getGen(dimension, pos)) return err(player, "That gen is gone.");
    if (!clearBlock(dimension, pos, g.type)) {
        return err(player, "That gen is not loaded right now - stand next to it and try again.");
    }
    deleteGen(dimension, pos);
    if (other) tellPickedUp(player, ownerName); // first: the egg arriving below needs no notice of its own
    const kept = giveItem(player, egg);
    sound(player, "random.pop");
    const carried =
        upgrades.l || upgrades.s || upgrades.m || upgrades.v > 1
            ? ` §7(${upgrades.v > 1 ? `V${upgrades.v}, ` : ""}L${upgrades.l}, slot L${upgrades.s}${upgrades.m ? ", auto miner" : ""} kept on the egg)`
            : "";
    const whose = other ? `§f${ownerName ?? "another player"}§a's` : "the";
    const done = kept ? `Picked up ${whose} §f${g.type?.name ?? g.rec.t}${tierSuffix(upgrades.v)}§a gen.` : `Picked ${other ? `up ${whose} gen` : "it up"} - your inventory was full, so the egg is at your feet.`;
    ok(player, `${done}${carried}`);
}

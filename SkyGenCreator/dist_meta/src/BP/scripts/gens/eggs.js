import { BlockPermutation, ItemStack } from "@minecraft/server";
import { cleanTier, genTitle, tierFactor } from "../core/genitem.js";
import { clamp, prettyId } from "../core/util.js";
import { GEN_BLOCKS } from "./genblocks.js";
import { rarityColor } from "./rarity.js";

// The gen egg IS the gen's own generator block: the item of sg:genblock_<gen id> (GEN_BLOCKS,
// tools/make_genblocks.mjs) - a block wearing its vanilla block's own textures, exactly what the gen stands
// as once placed - called "<Name> Generator" in the gen's rarity colour. Every custom block has an
// item of the same id, so the same item sits in the creative menu (sold gens only). An admin-made
// type has no gen block: its egg is the block's own item instead (a pale moss gen's egg is a pale
// moss block), or the generic sg:gen_custom when the block has no item form at all.
//
// A shop / pick-up egg carries one hidden lore line, "§8#<type id>", always the LAST line: lore
// survives stacking, anvils and chests, and a player cannot write lore in survival. A gen block item
// needs no lore to be an egg - its id says which gen it is - so one taken from the creative menu
// places a fresh gen. For any other item the line is what makes it an egg: a plain block, a block
// renamed on an anvil (nameTag only) and a "From: X Generator" product have no such line.
//
// Older eggs keep working, all of them read by eggTypeOf: the vanilla-block eggs made before gen
// blocks were eggs (the hidden line), the `sg:gen_<id>` items of the 25 oldest defaults and the
// shared `sg:gen_custom` (both still in BP/items, hidden from the creative menu).
export const LEGACY_PREFIX = "sg:gen_";
export const CUSTOM_EGG = "sg:gen_custom";
export const GEN_BLOCK_ITEM_PREFIX = "sg:genblock_";
const TAG = "§8#";
const UPG_TAG = "§8+";
// "Owner: <name>": only on the egg of a gen an admin picked up off somebody else (gens/actions.js
// pickUpGen), so whoever ends up holding it is told whose gen it was (gens/owner.js).
const OWNER_TAG = "§7Owner: §f";
// ItemStack.setLore (2.1.0): at most 20 lines of at most 50 characters each, or it throws.
const LORE_MAX = 50;
const ID_RE = /^[a-z0-9_]+$/;

/** The block's own item (amount 1), or undefined when the block has no item form or no longer exists. */
export function blockItem(blockId) {
    try {
        return BlockPermutation.resolve(blockId).getItemStack(1) ?? undefined;
    } catch {
        return undefined; // a block from an add-on that was removed: the generic egg stands in
    }
}

/** The item id a block turns into (redstone_wire -> redstone), or undefined. */
export function itemFormOf(blockId) {
    return blockItem(blockId)?.typeId;
}

// The gen block id of a gen type id, or undefined (own keys only: a type id "constructor" is no gen block).
function genBlockIdOf(typeId) {
    return Object.prototype.hasOwnProperty.call(GEN_BLOCKS, typeId) ? GEN_BLOCKS[typeId] : undefined;
}

/** The gen block item of a gen type id (amount 1), or undefined when it has none or the game does not know it. */
export function genBlockItem(typeId) {
    const id = genBlockIdOf(typeId);
    if (!id) return undefined;
    try {
        return new ItemStack(id, 1);
    } catch {
        return undefined; // packs out of step (scripts newer than the blocks): the old egg stands in
    }
}

/** The gen type id a gen block (item) id stands for, or undefined for any other id. */
export function genTypeOfBlockId(itemId) {
    const id = String(itemId ?? "");
    if (!id.startsWith(GEN_BLOCK_ITEM_PREFIX)) return undefined;
    const typeId = id.slice(GEN_BLOCK_ITEM_PREFIX.length);
    return genBlockIdOf(typeId) === id ? typeId : undefined;
}

/** What an egg of this type is made of: "genblock" | "block" (the block's own item) | "generic". */
export function eggKindOf(type, typeId = type?.id) {
    if (genBlockItem(typeId)) return "genblock";
    return type && itemFormOf(type.block) ? "block" : "generic";
}

// Readable description - the same two lines on every egg. Deliberately free of numbers and of
// anything a setting changes (even the gen's mode): that would make an egg bought today refuse to
// stack with one bought after an admin changed the setting.
const DESCRIPTION = ["§7Place it to start a generator.", "§7Mine the block - it grows back."];

// An egg picked up from an upgraded gen carries level / storage slot / auto miner / tier, so moving a
// gen never costs the owner what they paid for it: readable lines for the player plus one hidden
// "§8+level.storage.miner" line read back below - "§8+level.storage.miner.tier" for a gen evolved past
// V1 (an egg made before tiers has three parts and reads as V1). Such an egg does not stack with a
// plain one - on purpose, they are worth different money. `v` is only present above V1.
function normUpgrades(u) {
    if (!u) return undefined;
    const out = {
        l: Math.max(0, Math.floor(Number(u.l) || 0)),
        s: Math.max(0, Math.floor(Number(u.s) || 0)),
        m: u.m ? 1 : 0,
    };
    const v = cleanTier(u.v);
    if (v > 1) out.v = v;
    return out.l || out.s || out.m || out.v ? out : undefined;
}

function upgradeLore(u) {
    const lore = [];
    if (u.v) lore.push(`§7Tier §fV${u.v} §a(+${Math.round((tierFactor(u.v) - 1) * 100)}% sell & miner)`);
    if (u.l) lore.push(`§7Level §f${u.l}`);
    if (u.s) lore.push(`§7Storage slot §fL${u.s}`);
    if (u.m) lore.push("§7Auto Miner §ainstalled");
    lore.push(`${UPG_TAG}${u.l}.${u.s}.${u.m}${u.v ? `.${u.v}` : ""}`);
    return lore;
}

/**
 * "<type name> Generator" in its rarity colour (gens/rarity.js) - the same name every product of the gen carries ("From: <type name>
 * Generator", core/genitem.js). A type made from a block is NAMED without a trailing " Block"
 * (blockrules.js genNameFor: pale_moss_block -> "Pale Moss" -> "Pale Moss Generator"); a name an
 * admin typed, or a default such as "Bone Block", is used exactly as written. An evolved gen's egg
 * says its tier: "Coal Ore Generator V2".
 */
export function eggName(type, typeId, tier = 1) {
    return `${type ? rarityColor(type) : "§e"}${genTitle(type?.name ?? prettyId(typeId), tier)}`.slice(0, 255);
}

/**
 * One egg stack for `type` (undefined = a type that no longer exists, still given a generic egg).
 * `amount` is capped at the item's real maxAmount - callers that hand out more use splitStacks().
 * Throws when the type id cannot be carried on the hidden line (never true for ids made by
 * registry.js); callers that charge money build the egg first for exactly that reason.
 */
export function buildEgg(type, typeId, amount = 1, upgrades) {
    const id = String(typeId ?? "");
    if (!ID_RE.test(id) || TAG.length + id.length > LORE_MAX) {
        throw new Error(`gen type id "${id}" cannot be written on an egg (a-z, 0-9 and _ only, at most ${LORE_MAX - TAG.length} long)`);
    }
    const up = normUpgrades(upgrades);
    const stack = genBlockItem(id) ?? (type ? blockItem(type.block) : undefined) ?? new ItemStack(CUSTOM_EGG, 1);
    stack.amount = clamp(Math.floor(Number(amount) || 1), 1, Math.max(1, stack.maxAmount));
    stack.nameTag = eggName(type, id, up?.v);
    stack.setLore([...DESCRIPTION, ...(up ? upgradeLore(up) : []), TAG + id]);
    return stack;
}

/** `count` items of `template`, as stacks no bigger than the item's real maxAmount (16, 1...). */
export function splitStacks(template, count) {
    const max = Math.max(1, template.maxAmount);
    const out = [];
    let left = Math.max(0, Math.floor(Number(count) || 0));
    while (left > 0) {
        const piece = template.clone();
        piece.amount = Math.min(max, left);
        out.push(piece);
        left -= piece.amount;
    }
    return out;
}

/** The gen type id a stack is an egg of, on ANY item id - or undefined when it is not an egg. */
export function eggTypeOf(stack) {
    if (!stack) return undefined;
    let lore;
    try {
        lore = stack.getLore();
    } catch {
        return undefined; // a stack from a container slot that just went away
    }
    const last = lore[lore.length - 1];
    if (typeof last === "string" && last.startsWith(TAG)) {
        const id = last.slice(TAG.length);
        if (ID_RE.test(id)) return id;
    }
    const itemId = String(stack.typeId ?? "");
    // A gen block item with no hidden line: one from the creative menu (or /give) - a fresh gen.
    const fromBlock = genTypeOfBlockId(itemId);
    if (fromBlock) return fromBlock;
    // A bare legacy egg: `sg:gen_<id>` with no hidden line (or only the upgrade line).
    if (!itemId.startsWith(LEGACY_PREFIX)) return undefined;
    const suffix = itemId.slice(LEGACY_PREFIX.length);
    return suffix && suffix !== "custom" ? suffix : undefined;
}

export function isGenEgg(stack) {
    return !!eggTypeOf(stack);
}

/** The upgrades an egg carries, or undefined for a plain egg (or something that is not an egg). */
export function eggUpgradesOf(stack) {
    if (!eggTypeOf(stack)) return undefined;
    for (const line of stack.getLore()) {
        if (!line.startsWith(UPG_TAG)) continue;
        const p = line.slice(UPG_TAG.length).split(".");
        return normUpgrades({ l: Number(p[0]) || 0, s: Number(p[1]) || 0, m: p[2] === "1", v: p[3] });
    }
    return undefined;
}

/**
 * Write "Owner: <name>" on an egg, just above its hidden id line (which has to stay the LAST line).
 * Such an egg does not stack with a plain one - it is somebody's gen. Placing it makes a gen of
 * whoever places it, as with any egg; the line is information only.
 */
export function setEggOwner(stack, name) {
    const lore = stack.getLore().filter((l) => !l.startsWith(OWNER_TAG));
    lore.splice(Math.max(0, lore.length - 1), 0, `${OWNER_TAG}${String(name)}`.slice(0, LORE_MAX));
    stack.setLore(lore);
    return stack;
}

/** The name an egg says its gen belonged to (see setEggOwner), or undefined - also for anything that is not an egg. */
export function eggOwnerOf(stack) {
    if (!stack) return undefined;
    let lore;
    try {
        lore = stack.getLore();
    } catch {
        return undefined; // a stack from a container slot that just went away
    }
    if (!String(lore[lore.length - 1] ?? "").startsWith(TAG)) return undefined; // only an egg's hidden line makes it an egg
    const line = lore.find((l) => l.startsWith(OWNER_TAG));
    return line ? line.slice(OWNER_TAG.length) || undefined : undefined;
}

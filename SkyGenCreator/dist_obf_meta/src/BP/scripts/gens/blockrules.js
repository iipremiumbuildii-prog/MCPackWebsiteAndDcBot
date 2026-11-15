import { genLore } from "../core/genitem.js";
import { prettyId } from "../core/util.js";

// Which blocks can be a regrowing gen, and what a gen made from one is called. Pure data and
// string work - nothing here touches the world, so registry.js, the admin screens and the tests
// all share exactly one answer.

// A gen regrows by setting ONE block at ONE position. These cannot work that way: there is
// nothing to mine, the block flows or burns away, it is an engine internal, or it is half of a
// two-block structure that setBlockType would leave broken.
const LIQUID = "Liquids cannot be gens - they flow away and cannot be mined.";
const FIRE = "Fire cannot be a gen - it burns out and cannot be mined.";
const PORTAL = "Portal blocks cannot be gens.";
const PISTON = "Piston internals are not real blocks and cannot be gens.";
const TWO = "is two blocks big, and a gen can only regrow one block.";

const REFUSED = new Map([
    ["minecraft:air", "Air cannot be a gen - there is nothing to mine."],
    ["minecraft:water", LIQUID],
    ["minecraft:flowing_water", LIQUID],
    ["minecraft:lava", LIQUID],
    ["minecraft:flowing_lava", LIQUID],
    ["minecraft:bubble_column", LIQUID],
    ["minecraft:fire", FIRE],
    ["minecraft:soul_fire", FIRE],
    ["minecraft:portal", PORTAL],
    ["minecraft:end_portal", PORTAL],
    ["minecraft:end_gateway", PORTAL],
    ["minecraft:moving_block", PISTON],
    ["minecraft:piston_arm_collision", PISTON],
    ["minecraft:sticky_piston_arm_collision", PISTON],
    ["minecraft:bed", TWO],
    ["minecraft:tall_grass", TWO],
    ["minecraft:large_fern", TWO],
    ["minecraft:sunflower", TWO],
    ["minecraft:lilac", TWO],
    ["minecraft:rose_bush", TWO],
    ["minecraft:peony", TWO],
    ["minecraft:tall_seagrass", TWO],
    ["minecraft:pitcher_plant", TWO],
    ["minecraft:pitcher_crop", TWO],
    ["minecraft:big_dripleaf", TWO],
    ["minecraft:small_dripleaf_block", TWO],
]);

// Families matched on the id's tail (after the namespace), so an add-on's door or bed is caught
// too: "oak_door", "wooden_door", "straw_bed". "trapdoor" is one block and is NOT matched.
const TWO_BLOCK_TAIL = /(^|_)(door|bed)$/;

/** Why `blockId` cannot be a gen, as a sentence for the admin - or undefined when it can. */
export function refuseReason(blockId) {
    const id = String(blockId ?? "");
    // The recoloured gen blocks (sg:genblock_*) are what a gen of a normal block already stands as.
    if (id.startsWith("sg:genblock_")) return "That is a generator block - make a gen of the normal block instead.";
    const fixed = REFUSED.get(id);
    const tail = id.split(":").pop() ?? "";
    if (fixed === TWO || (!fixed && TWO_BLOCK_TAIL.test(tail))) return `${prettyId(id)} ${TWO}`;
    return fixed;
}

// --- names ----------------------------------------------------------------------------------------

// Everything a gen produces carries "From: <type name> Generator" (core/genitem.js), and a lore
// line may be at most 50 characters (ItemStack.setLore, 2.1.0). What that line leaves over is the
// longest name a gen type can have without its drops failing to be tagged - and so being unsellable.
export const NAME_MAX = 50 - genLore("").length;

/** A sentence saying what is wrong with a type name, or undefined when it is fine. */
export function nameProblem(name) {
    const n = String(name ?? "");
    if (!n.trim()) return "The name cannot be empty.";
    if (n.length > NAME_MAX) return `"${n}" is ${n.length} characters - a gen name can be at most ${NAME_MAX} (it goes on every item the gen produces).`;
    return undefined;
}

/** "Pale Moss Block" -> "Pale Moss": the egg reads "Pale Moss Generator", not "... Block Generator". */
export function withoutBlock(name) {
    const n = String(name ?? "");
    const cut = n.replace(/\s+Block$/i, "");
    return cut.trim() ? cut : n;
}

/**
 * The name a gen type made from `blockId` starts with. Too long for the lore line: leading words
 * are dropped first, because the noun is at the end ("Weathered Cut Copper Slab" -> "Cut Copper
 * Slab"); a single word that is still too long is cut.
 */
export function genNameFor(blockId) {
    let words = withoutBlock(prettyId(blockId)).split(" ").filter(Boolean);
    while (words.length > 1 && words.join(" ").length > NAME_MAX) words = words.slice(1);
    const name = words.join(" ") || "Block";
    return name.slice(0, NAME_MAX);
}

// --- ids ------------------------------------------------------------------------------------------

// A type id rides on the egg's hidden lore line ("§8#<id>", 50 characters at most) and inside
// every gen record, so it is kept short and plain.
export const TYPE_ID_MAX = 40;

export function cleanTypeId(text) {
    return String(text ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, TYPE_ID_MAX)
        .replace(/_+$/g, "");
}

/** "minecraft:pale_moss_block" -> "pale_moss_block"; "myaddon:ruby_ore" -> "myaddon_ruby_ore". */
export function typeIdFor(blockId) {
    const id = String(blockId ?? "");
    const base = id.startsWith("minecraft:") ? id.slice("minecraft:".length) : id.replace(":", "_");
    return cleanTypeId(base) || "block";
}

/** `base`, or `base_2`, `base_3`... - the first one `isTaken` says is free, kept within the cap. */
export function freeTypeId(base, isTaken) {
    if (!isTaken(base)) return base;
    for (let n = 2; n < 1000; n++) {
        const suffix = `_${n}`;
        const id = `${base.slice(0, TYPE_ID_MAX - suffix.length).replace(/_+$/g, "")}${suffix}`;
        if (!isTaken(id)) return id;
    }
    return undefined;
}

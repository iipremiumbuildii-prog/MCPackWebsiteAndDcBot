// sgenchant/item.js - SG enchantments on an ItemStack.
//
// The game refuses a real enchantment above its vanilla max level (addEnchantment throws
// EnchantmentLevelOutOfBoundsError, /enchant caps too), and on an item that cannot take it. So:
//   level <= the max AND the item accepts it  -> a REAL enchantment, the game does the rest;
//   anything else                             -> an SG enchant: the dynamic property PROP on the stack
//     (survives inventory moves) + a lore line in vanilla style ("§7Sharpness 32767") that starts
//     with the invisible LORE_MARK. The pack's effect code does what the level says.
// Real enchantments already on the item are kept. An item with SG enchants and no real one gets a
// real level-1 enchantment for the glint (GLINT order; remembered in the property so it goes again).
// Owner: "when encahnting make the item have glint so it doesnt look stupid". Only the game draws
// the glint, and only on an item holding a real enchantment: an item with no enchantable component
// (a stick, a block, most pack items) can never shine from a script - dullReason says so.
//
// The lore line is a second carrier: kits, the auction house and shop entries copy lore but not
// dynamic properties, so an item with marked lines and no property still has its SG enchants
// (players cannot edit lore in survival). A stackable item cannot hold a dynamic property at all -
// on those the lore is the only carrier.
//
// The anti-cheat's Illegal Enchants (anticheat/items_scan.js) only reads REAL enchantments, so an SG
// enchant can never be lowered or the item deleted for it.
import { EnchantmentTypes } from "@minecraft/server";
import { enchantName, findEnchant, levelText, MAX_LEVEL, parseLevelText } from "./data.js";

export const PROP = "sg:ench";
/** Reset, a colour, reset, grey: invisible, and no other lore line in the pack starts with it. */
export const LORE_MARK = "§r§s§r§7";
const LORE_LINES = 20; // ItemStack.setLore: at most 20 lines of at most 50 characters
const LORE_CHARS = 50;

// Harmless enchantments to borrow for the glint, in order of preference.
const GLINT = ["unbreaking", "mending", "protection", "efficiency", "power", "luck_of_the_sea", "lure", "loyalty", "quick_charge", "respiration", "aqua_affinity", "feather_falling", "impaling", "piercing", "sharpness", "density", "breach", "lunge"];
// Items the game always draws shining, enchanted or not (sg:floating_text: "minecraft:glint" in its
// JSON). They borrow no glint enchantment (an enchanted book would pass it on in an anvil) and are
// never called dull.
const SHINES_ANYWAY = new Set(["minecraft:enchanted_book", "minecraft:nether_star", "minecraft:enchanted_golden_apple", "minecraft:experience_bottle", "sg:floating_text", "tnt:sword_shadow_ativo"]);

// --- the real enchantments ------------------------------------------------------------------------

function comp(stack) {
    try {
        return stack.getComponent("minecraft:enchantable");
    } catch {
        return undefined;
    }
}

function typeOf(id) {
    try {
        return EnchantmentTypes.get(`minecraft:${id}`);
    } catch {
        return undefined;
    }
}

/** The game's max level for this enchantment (the table's when the game does not say). */
export function vanillaMax(id) {
    const m = Number(typeOf(id)?.maxLevel);
    return Number.isFinite(m) && m > 0 ? m : (findEnchant(id)?.max ?? 1);
}

function canReal(c, type, level) {
    if (!c || !type) return false;
    try {
        return c.canAddEnchantment({ type, level }) === true;
    } catch {
        return false;
    }
}

function realList(c) {
    try {
        return c ? c.getEnchantments() : [];
    } catch {
        return [];
    }
}

const shortId = (type) => String(type?.id ?? "").replace(/^minecraft:/, "");

function removeReal(c, id) {
    const type = typeOf(id);
    if (!c || !type) return false;
    try {
        if (!c.hasEnchantment(type)) return false;
        c.removeEnchantment(type);
        return true;
    } catch {
        return false;
    }
}

// --- the SG data ------------------------------------------------------------------------------------

function fromLore(stack) {
    const levels = {};
    let lore = [];
    try {
        lore = stack.getLore();
    } catch {
        return levels;
    }
    for (const line of lore) {
        if (!line.startsWith(LORE_MARK)) continue;
        for (const part of line.slice(LORE_MARK.length).split(", ")) {
            const m = /^(.+) (\S+)$/.exec(part.trim());
            const e = m && findEnchant(m[1]);
            const level = m ? parseLevelText(m[2]) : NaN;
            if (e && level >= 1 && level <= MAX_LEVEL) levels[e.id] = level;
        }
    }
    return levels;
}

/** { levels: { shortId: level }, glint?: shortId } - never throws. */
export function readSg(stack) {
    if (!stack) return { levels: {} };
    let raw;
    try {
        if (!stack.isStackable) raw = stack.getDynamicProperty(PROP);
    } catch {
        raw = undefined;
    }
    if (typeof raw === "string") {
        try {
            const d = JSON.parse(raw);
            const levels = {};
            for (const [id, l] of Object.entries(d?.l ?? {})) {
                const n = Math.floor(Number(l));
                if (findEnchant(id) && n >= 1 && n <= MAX_LEVEL) levels[id] = n;
            }
            return { levels, glint: typeof d?.g === "string" ? d.g : undefined };
        } catch {
            // a broken property: the lore below still says what the item has
        }
    }
    const levels = fromLore(stack);
    return { levels, glint: Object.keys(levels).length ? loneGlint(comp(stack)) : undefined };
}

// No property to remember the glint by: a stacking item (a plain book, if the game lets one take an
// enchantment) or a copy that kept the lore and the real enchantments (kits, the auction house). Its
// one real enchantment, at level 1 and from the GLINT list, next to SG lore is taken to be the glint -
// so it stays out of /sgenchant list and goes with the last SG enchant there too.
function loneGlint(c) {
    const real = realList(c);
    const id = real.length === 1 && real[0].level === 1 ? shortId(real[0].type) : undefined;
    return GLINT.includes(id) ? id : undefined;
}

/** Just the SG levels: { shortId: level }. */
export function sgLevels(stack) {
    return readSg(stack).levels;
}

function loreFor(levels, room) {
    const parts = Object.entries(levels).map(([id, l]) => `${enchantName(id)} ${levelText(l)}`);
    if (parts.length <= room) return parts.map((p) => LORE_MARK + p);
    // Too many for one line each: several per line, then "+N more" if even that does not fit.
    const lines = [];
    let cur = "";
    for (const p of parts) {
        const next = cur ? `${cur}, ${p}` : p;
        if ((LORE_MARK + next).length > LORE_CHARS && cur) {
            lines.push(cur);
            cur = p;
        } else cur = next;
    }
    if (cur) lines.push(cur);
    if (lines.length > room) {
        const kept = lines.slice(0, Math.max(0, room - 1));
        const shown = kept.length ? kept.join(", ").split(", ").length : 0;
        kept.push(`+${parts.length - shown} more`);
        return kept.map((l) => LORE_MARK + l);
    }
    return lines.map((l) => LORE_MARK + l);
}

function writeSg(stack, data) {
    const any = Object.keys(data.levels).length > 0;
    if (!stack.isStackable) {
        const value = any || data.glint ? JSON.stringify({ l: data.levels, ...(data.glint ? { g: data.glint } : {}) }) : undefined;
        stack.setDynamicProperty(PROP, value);
    }
    let other = [];
    try {
        other = stack.getLore().filter((l) => !l.startsWith(LORE_MARK));
    } catch {
        other = [];
    }
    // Lore already full (20 lines): never push out someone else's line - a gen egg's or crate key's tag
    // lives there. The dynamic property alone carries the SG enchants then (applyEnchant refuses a
    // stackable item in that state: it would have nowhere to keep them).
    const room = LORE_LINES - other.length;
    stack.setLore(room > 0 ? [...loreFor(data.levels, room), ...other] : other);
}

/** Can this stack keep SG enchants at all (a dynamic property, or room for a lore line)? */
export function canHoldSg(stack) {
    if (!stack.isStackable) return true;
    try {
        return stack.getLore().filter((l) => !l.startsWith(LORE_MARK)).length < LORE_LINES;
    } catch {
        return false;
    }
}

/** Adds a real enchantment; true when it is on the item afterwards. Never throws. */
function tryAdd(c, type, level) {
    if (!c || !type) return false;
    try {
        c.addEnchantment({ type, level });
        return c.hasEnchantment(type);
    } catch {
        return false; // EnchantmentTypeNotCompatibleError: the item cannot take this one
    }
}

// The glint: a real level-1 enchantment while the item has SG enchants and nothing real of its own.
// Each candidate is simply tried - addEnchantment throws on an item that cannot take it - so a
// canAddEnchantment that answers no does not stop the glint. First the ones the item has no SG level
// of; then (all of them SG already: a fishing rod with SG Unbreaking, Mending, Luck and Lure) one of
// its own SG enchantments at level 1, which every list shows as its SG level.
function refreshGlint(stack, c, data, skip) {
    if (!c) return;
    const anySg = Object.keys(data.levels).length > 0;
    const real = realList(c);
    if (data.glint && !real.some((e) => shortId(e.type) === data.glint && e.level === 1)) data.glint = undefined;
    if (!anySg) {
        if (data.glint) removeReal(c, data.glint);
        data.glint = undefined;
        return;
    }
    if (data.glint || real.length || SHINES_ANYWAY.has(stack.typeId)) return;
    for (const reuse of [false, true]) {
        for (const g of GLINT) {
            if (g === skip || (g in data.levels) !== reuse) continue;
            if (tryAdd(c, typeOf(g), 1)) {
                data.glint = g;
                return;
            }
        }
    }
}

// --- what the command and the menu call ---------------------------------------------------------------

/**
 * Put `id` at `level` on the stack (changed in place - write it back to its slot). Replaces any
 * level of the same enchantment, real or SG. Returns "real" or "sg".
 */
export function applyEnchant(stack, id, level) {
    const c = comp(stack);
    const data = readSg(stack);
    delete data.levels[id];
    removeReal(c, id);
    if (data.glint === id) data.glint = undefined;
    let mode = "sg";
    const type = typeOf(id);
    // The hidden glint must never cost a real enchantment: a Mending glint (a bow with SG Unbreaking)
    // refuses Infinity, a Loyalty glint Riptide. It comes off first; refreshGlint puts one back if the
    // item still needs it.
    if (level <= vanillaMax(id) && data.glint && !canReal(c, type, level)) {
        removeReal(c, data.glint);
        data.glint = undefined;
    }
    if (level <= vanillaMax(id) && canReal(c, type, level)) {
        try {
            c.addEnchantment({ type, level });
            mode = "real";
        } catch {
            mode = "sg";
        }
    }
    if (mode === "sg") data.levels[id] = level;
    refreshGlint(stack, c, data);
    writeSg(stack, data);
    return mode;
}

/** Take `id` off (real and SG). Returns true when there was something to take. */
export function removeEnchant(stack, id) {
    const c = comp(stack);
    const data = readSg(stack);
    const hadSg = id in data.levels;
    delete data.levels[id];
    const wasGlint = data.glint === id;
    if (wasGlint) data.glint = undefined;
    const hadReal = removeReal(c, id) && !wasGlint;
    refreshGlint(stack, c, data, id);
    writeSg(stack, data);
    return hadSg || hadReal;
}

/** Every enchantment off, real and SG. Returns how many there were (the glint not counted). */
export function clearEnchants(stack) {
    const c = comp(stack);
    const data = readSg(stack);
    const real = realList(c).filter((e) => shortId(e.type) !== data.glint);
    const n = Object.keys(data.levels).length + real.length;
    try {
        c?.removeAllEnchantments();
    } catch {
        // nothing real to remove
    }
    writeSg(stack, { levels: {} });
    return n;
}

/** [{ id, name, level, kind: "real" | "sg" | "glint" }] - real first, then SG. */
export function listEnchants(stack) {
    const data = readSg(stack);
    const out = [];
    for (const e of realList(comp(stack))) {
        const id = shortId(e.type);
        if (id in data.levels) continue; // shown as its SG level below
        out.push({ id, name: enchantName(id), level: e.level, kind: id === data.glint ? "glint" : "real" });
    }
    for (const [id, level] of Object.entries(data.levels)) out.push({ id, name: enchantName(id), level, kind: "sg" });
    return out;
}

/** Does the stack carry any SG enchant? */
export function hasSg(stack) {
    return Object.keys(sgLevels(stack)).length > 0;
}

/**
 * Why a stack with SG enchants shows no glint: "no enchantment slot" (no enchantable component) or
 * "no glint enchantment fits it" (the game refused every candidate - a pumpkin takes only curses).
 * undefined when it shines, or has no SG enchant to shine for.
 */
export function dullReason(stack) {
    if (!stack || SHINES_ANYWAY.has(stack.typeId) || !hasSg(stack)) return undefined;
    const c = comp(stack);
    if (realList(c).length) return undefined;
    return c ? "no glint enchantment fits it" : "no enchantment slot";
}

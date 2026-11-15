import { BlockTypes } from "@minecraft/server";
import { Store } from "../core/db.js";
import { settings, setSetting } from "../core/settings.js";
import { clamp, prettyId, roundMoney, withNamespace } from "../core/util.js";
// eco/prices.js imports nothing but core/db.js, so this is not a cycle.
import { DEFAULT_PRICES, getPrice, setPrice } from "../eco/prices.js";
import { DEFAULT_GEN_TYPES } from "./defaults.js";
import { GEN_BLOCKS } from "./genblocks.js";
import { cleanTypeId, freeTypeId, genNameFor, refuseReason, typeIdFor } from "./blockrules.js";
import { buildEgg, itemFormOf, splitStacks } from "./eggs.js";
import { countOf, getGen } from "./storage.js";

// Egg items live in eggs.js (pure item work, no registry import, so no cycle); the block rules in
// blockrules.js. Both are re-exported so every existing importer keeps using gens/registry.js.
export { eggTypeOf, eggUpgradesOf, isGenEgg } from "./eggs.js";
export { NAME_MAX, nameProblem, refuseReason } from "./blockrules.js";

// One table of gen types, assembled from three sources:
//   DEFAULT_GEN_TYPES  - shipped with the pack, ids are permanent (legacy `sg:gen_<id>` egg items
//                        still carry them), so admins may edit fields but never rename or remove one.
//   edits              - per-id overrides for those defaults.
//   custom             - types an admin created in game from any block (see ensureBlockType).
// A deleted custom type is moved to `removed` instead of being dropped: gens of that type are
// still standing in the world and must keep regrowing, so getGenType() still resolves them. They
// just stop appearing in menus, the shop and upgrade paths.
const store = new Store("gentypes", () => ({}));
let cache; // the merged list
let byId; // id -> type, so the per-gen sweep never does a linear find
let graves; // memoised graveyard entries, same reason
let cacheAllow; // the genAllowDroppers value the cache was built with

/**
 * Whether gens that pop items out on their own may exist (setting genAllowDroppers, default OFF).
 * While it is off, a type STORED as a drop machine is served as an ordinary block gen - `mode`
 * below is always the EFFECTIVE mode, so the dropper walk, mining, storage and every menu follow
 * it with no record migration. `machine: true` remembers what it was stored as.
 */
export function allowDroppers() {
    return settings().genAllowDroppers === true;
}

function raw() {
    const d = store.data;
    d.edits ??= {};
    d.custom ??= {};
    d.order ??= [];
    d.removed ??= {};
    return d;
}

function normalise(t) {
    const machine = t.mode === "drop";
    const mode = machine && allowDroppers() ? "drop" : "block";
    const block = String(t.block ?? "minecraft:cobblestone");
    return {
        ...t,
        mode,
        machine,
        name: String(t.name ?? prettyId(t.id)),
        block,
        // What the auto miner banks (gens/levels.js). A type made in game from a block has no
        // product of its own, so it produces that block's item - editable in the type editor.
        product: String(t.product || (machine ? (t.item ?? block) : block)),
        // the AVERAGE count of one break (lapis ore 4-9 = 6.5), to 1/100 of an item, at least 1
        productAmount: Math.max(1, Math.round((Number(t.productAmount ?? (machine ? (t.amount ?? 1) : 1)) || 1) * 100) / 100),
        // The type's OWN miner time (the auto miner's pace; mined gens respawn at once). `defaultDelay`
        // = follow the admin's default (Admin > Gens > Miner Times); levels.js baseTicks() decides.
        // A machine served as a block gen regrows on its old drop interval unless given a time.
        delay: Math.max(1, Math.floor(t.delay ?? (machine ? t.interval : undefined) ?? 40)),
        defaultDelay: mode === "block" && t.defaultDelay === true,
        interval: Math.max(1, Math.floor(t.interval ?? 100)),
        amount: Math.max(1, Math.floor(t.amount ?? 1)),
        price: Math.max(0, roundMoney(Number(t.price ?? 0) || 0)), // money has cents
        upgradeCost: Math.max(0, roundMoney(Number(t.upgradeCost ?? 0) || 0)),
        enabled: t.enabled !== false,
    };
}

const DEFAULT_IDS = new Set(DEFAULT_GEN_TYPES.map((t) => t.id));

// A custom type made in game ("Make any block a gen", /givegen) is named after its block, so when a
// later version ships that block as a DEFAULT gen the two share an id. Once per world the custom one
// is folded into the default's edits - keeping what the admin set (name, times, price, product) - and
// dropped from the custom list, so the gen is listed once and editing it works. Standing gens keep
// the same id, so nothing in the world changes.
function foldCustomIntoDefaults(d) {
    let changed = false;
    for (const id of [...d.order]) {
        if (!DEFAULT_IDS.has(id) || !d.custom[id]) continue;
        const { name, delay, defaultDelay, price, product, productAmount, enabled } = d.custom[id];
        const keep = Object.fromEntries(Object.entries({ name, delay, defaultDelay, price, product, productAmount, enabled }).filter(([, v]) => v !== undefined));
        d.edits[id] = { ...keep, ...(d.edits[id] ?? {}) };
        delete d.custom[id];
        d.order = d.order.filter((x) => x !== id);
        changed = true;
    }
    for (const id of Object.keys(d.custom)) {
        if (!DEFAULT_IDS.has(id)) continue;
        delete d.custom[id];
        changed = true;
    }
    if (changed) store.save();
}

// A default type's admin edits. The type editor used to save the product amount with every Save,
// floored (lapis ore's average 6.5 as 6): that was never an admin's choice, so it gives way to the
// default's average and older worlds' Auto Miners bank the true mean too.
function editOf(d, base) {
    const edit = d.edits[base.id] ?? {};
    const avg = Number(base.productAmount ?? 1);
    if (edit.productAmount === undefined || Number.isInteger(avg) || edit.productAmount !== Math.floor(avg)) return edit;
    const rest = { ...edit };
    delete rest.productAmount;
    return rest;
}

function build() {
    const d = raw();
    foldCustomIntoDefaults(d);
    const list = [];
    for (const base of DEFAULT_GEN_TYPES) {
        list.push(normalise({ ...base, ...editOf(d, base), id: base.id, custom: false }));
    }
    for (const id of d.order) {
        const t = d.custom[id];
        if (t) list.push(normalise({ ...t, id, custom: true }));
    }
    return list;
}

// Rebuilt when a type is edited, and when genAllowDroppers flips (it changes every drop type's
// effective mode) - checking that is one property read, cheap enough for the per-gen sweep.
function current() {
    const allow = allowDroppers();
    if (cache && allow === cacheAllow) return;
    cacheAllow = allow;
    cache = build();
    byId = new Map(cache.map((t) => [t.id, t]));
    graves = new Map();
}

function invalidate() {
    cache = undefined;
    store.save();
}

export function getGenTypes() {
    current();
    return cache;
}

// Resolves live types first, then the graveyard, so gens of a deleted custom type keep working
// from the last known definition. The returned object carries `deleted: true` in that case -
// menus use it to hide the type from anything that would create more of it.
export function getGenType(id) {
    if (!id) return undefined;
    current();
    const live = byId.get(id);
    if (live) return live;
    if (graves.has(id)) return graves.get(id);
    const gone = raw().removed[id];
    const entry = gone ? normalise({ ...gone, id, custom: true, deleted: true, enabled: false }) : undefined;
    graves.set(id, entry);
    return entry;
}

export function isDefaultType(id) {
    return DEFAULT_IDS.has(id);
}

// The block a gen of this type stands as in the world: its own gen block sg:genblock_<gen id>
// (tools/make_genblocks.mjs; GEN_BLOCKS is keyed by gen TYPE id, since two gens can grow the same
// block) when there is one, else the vanilla block itself (drop machines, admin-made gens).
// `type.block` stays the vanilla block: the tool rules and the drops. The egg is the gen block's own
// item (gens/eggs.js), so what a player holds is what they place.
export function placedBlockOf(type) {
    if (!type?.block || type.mode === "drop") return type?.block;
    return GEN_BLOCKS[type.id] ?? type.block;
}

// Whether a block standing where a gen of this type is counts as that gen: its gen block, or the plain
// vanilla block of a gen placed before gen blocks existed (the regrow sweep swaps those over).
export function isGenBlockOf(type, blockId) {
    return !!blockId && (blockId === type?.block || blockId === placedBlockOf(type));
}

// --- admin edits ---------------------------------------------------------------------------

export function editGenType(id, patch) {
    const d = raw();
    if (isDefaultType(id)) d.edits[id] = { ...(d.edits[id] ?? {}), ...patch };
    else if (d.custom[id]) d.custom[id] = { ...d.custom[id], ...patch };
    else return false;
    invalidate();
    return true;
}

export function createGenType(id, type) {
    const d = raw();
    id = cleanTypeId(id); // also capped: the id rides on the egg's 50-character hidden lore line
    if (!id || isDefaultType(id) || d.custom[id]) return undefined;
    // Stored with the INTENDED mode, not the effective one: a machine made while droppers are
    // allowed must still be a machine after the setting goes off and back on.
    d.custom[id] = { ...normalise({ ...type, id, custom: true }), mode: type.mode === "drop" ? "drop" : "block" };
    d.order.push(id);
    delete d.removed[id];
    invalidate();
    return getGenType(id);
}

export function deleteGenType(id) {
    const d = raw();
    if (!d.custom[id]) return false;
    d.removed[id] = d.custom[id]; // standing gens of this type must keep working
    delete d.custom[id];
    d.order = d.order.filter((x) => x !== id);
    invalidate();
    return true;
}

// --- any block as a gen ----------------------------------------------------------------------

/**
 * The live BLOCK-mode type that grows `blockId`, if there is one. A drop machine never counts -
 * not even while droppers are off and it is served as a block gen, or turning them back on
 * would silently turn "the gen of this block" into a machine.
 */
export function findBlockType(blockId) {
    const block = withNamespace(blockId);
    return getGenTypes().find((t) => t.mode === "block" && !t.machine && t.block === block);
}

/** What ensureBlockType() would create for `blockId` - for form defaults; nothing is stored. */
export function blockTypeDraft(blockId) {
    const block = withNamespace(blockId);
    return normalise({
        id: typeIdFor(block),
        name: genNameFor(block),
        mode: "block",
        block,
        product: itemFormOf(block) ?? block,
        productAmount: 1,
        delay: defaultDelayTicks(), // only used if an admin later switches it off the default
        defaultDelay: true,
        price: 0, // not sold until an admin prices the egg
        upgradeCost: 0,
        enabled: true,
        custom: true,
    });
}

// An id is taken by a default, a live custom type, or a retired one that grew a DIFFERENT block
// (a retired type of the same block is simply brought back - its standing gens agree with it).
function idTakenFor(block) {
    const d = raw();
    return (id) => isDefaultType(id) || !!d.custom[id] || (!!d.removed[id] && d.removed[id].block !== block);
}

/**
 * The gen type for any block: the registered block-mode type that grows it, or a new custom type
 * created and saved on the spot. Idempotent. undefined when the block cannot be a gen (see
 * refuseReason) or does not exist in this game - ask refuseReason()/BlockTypes for the reason.
 */
export function ensureBlockType(blockId) {
    const block = withNamespace(blockId);
    if (refuseReason(block) || !BlockTypes.get(block)) return undefined;
    const found = findBlockType(block);
    if (found) return found;
    const id = freeTypeId(typeIdFor(block), idTakenFor(block));
    return id ? createGenType(id, blockTypeDraft(block)) : undefined;
}

// --- eggs ----------------------------------------------------------------------------------

/** One egg stack of a type (amount capped at the item's real max stack). See gens/eggs.js. */
export function makeGenEgg(typeId, amount = 1, upgrades) {
    return buildEgg(getGenType(typeId), typeId, amount, upgrades);
}

/** `count` eggs as as many stacks as the item needs (a gen block 64, an admin-made sign gen 16). */
export function makeGenEggs(typeId, count, upgrades) {
    return splitStacks(makeGenEgg(typeId, 1, upgrades), count);
}

// --- respawn times ---------------------------------------------------------------------------

export const MIN_DELAY_TICKS = 5; // 0.25 s: the floor every gen speed is held to (levels.js)
export const MAX_DELAY_TICKS = 20 * 3600;
export const DEFAULT_DELAY_TICKS = 60; // 3 s

/** The admin's default respawn time in ticks (setting genDefaultDelay), sanitised. */
export function defaultDelayTicks() {
    const v = Math.round(Number(settings().genDefaultDelay ?? DEFAULT_DELAY_TICKS));
    return Number.isFinite(v) ? clamp(v, MIN_DELAY_TICKS, MAX_DELAY_TICKS) : DEFAULT_DELAY_TICKS;
}

export function setDefaultDelay(ticks) {
    setSetting("genDefaultDelay", clamp(Math.round(ticks), MIN_DELAY_TICKS, MAX_DELAY_TICKS));
}

/** A block type's respawn time: a number of ticks, or "default" to follow the admin's default. */
export function setTypeDelay(id, ticks) {
    const t = getGenType(id);
    if (!t || t.deleted || t.mode !== "block") return false;
    if (ticks === "default") return editGenType(id, { defaultDelay: true });
    return editGenType(id, { defaultDelay: false, delay: clamp(Math.round(ticks), MIN_DELAY_TICKS, MAX_DELAY_TICKS) });
}

/** Switch every block type to the default respawn time; returns how many changed. */
export function useDefaultDelayEverywhere() {
    const d = raw();
    let n = 0;
    for (const t of getGenTypes()) {
        if (t.mode !== "block" || t.defaultDelay) continue;
        if (isDefaultType(t.id)) d.edits[t.id] = { ...(d.edits[t.id] ?? {}), defaultDelay: true };
        else if (d.custom[t.id]) d.custom[t.id] = { ...d.custom[t.id], defaultDelay: true };
        else continue;
        n++;
    }
    if (n) invalidate();
    return n;
}

// --- cross-module API (see SPEC "Cross-module APIs") -----------------------------------------

// A gen standing on an unloaded portable plot is not in gens storage, but it is still that
// player's gen. plots/ registers a counter here at init() - late-bound on purpose, because gens
// must not import plots (plots imports gens/storage.js).
let parkedCounter;

export function setParkedGenCounter(fn) {
    parkedCounter = typeof fn === "function" ? fn : undefined;
}

export function countGens(playerId) {
    return countOf(playerId) + (parkedCounter ? parkedCounter(playerId) : 0);
}

// Regions ask this so a gen inside a protected spawn is still minable.
export function isGenBlock(dimension, pos) {
    return !!getGen(dimension, pos);
}

// --- gen settings (defaults live in core/settings.js; othersCanMine is gens-only) -------------

// 0 = no limit, which is the default: a gen cap exists only when an admin deliberately sets one.
export function maxGens() {
    const v = Math.floor(Number(settings().maxGensPerPlayer ?? 0));
    return Number.isFinite(v) && v > 0 ? v : 0;
}

/** "50", or "unlimited" - what the HUD's {maxgens} and the menus show. */
export function genLimitText() {
    const max = maxGens();
    return max > 0 ? String(max) : "unlimited";
}

// The owner wants a mined gen's drop to go straight into the miner's inventory (only a full inventory
// leaves it on the ground). That is the default; once per world, a world that had it switched off
// gets it back on. An admin can still turn it off again afterwards (Admin > Gens > Gen settings).
export function enableDropsToInventoryOnce() {
    const s = settings();
    if (s.genDropsToInvOnce === true) return false;
    const changed = s.genDropsToInventory === false;
    if (changed) setSetting("genDropsToInventory", true);
    setSetting("genDropsToInvOnce", true);
    return changed;
}

// The old default cap was 50 and a world that never touched it has 50 stored. Once per world: a
// stored 50 becomes "no limit"; the flag is set either way, so an admin who picks 50 later keeps it.
export function migrateGenCap() {
    const s = settings();
    if (s.genCapMigrated === true) return false;
    const was50 = Number(s.maxGensPerPlayer) === 50;
    if (was50) setSetting("maxGensPerPlayer", 0);
    setSetting("genCapMigrated", true);
    return was50;
}

// The five old droppers are storage-block gens now (defaults.js), broken for coal/iron/gold/
// diamond/emerald BLOCKS. A new world gets those blocks' prices from eco/prices.js DEFAULT_PRICES,
// but an existing world keeps its own stored price table where they are missing - and an unpriced
// product cannot be sold or claimed for cash. Filled in once per world, never over a set price.
export function seedBlockGenPrices() {
    if (settings().genBlockPricesSeeded === true) return 0;
    let n = 0;
    for (const base of DEFAULT_GEN_TYPES) {
        const id = base.id.endsWith("_dropper") ? base.product : undefined;
        if (!id || getPrice(id) > 0 || !(DEFAULT_PRICES[id] > 0)) continue;
        setPrice(id, DEFAULT_PRICES[id]);
        n++;
    }
    setSetting("genBlockPricesSeeded", true);
    return n;
}

export function dropsToInventory() {
    return settings().genDropsToInventory !== false;
}

// Everything a generator produces carries one "From: <type> Generator" lore line (core/genitem.js),
// which is what makes it sellable. On by default; an admin can turn it off in Gen settings.
export function tagDrops() {
    return settings().genTagDrops !== false;
}

export function othersCanMine() {
    return settings().genOthersCanMine === true;
}

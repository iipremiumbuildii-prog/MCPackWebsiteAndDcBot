// anticheat/items_pack.js - "does a pack feature hand this item out?" for the Illegal Items check
// (items_scan.js). Such an item is never illegal. Two answers:
//  - NOW: the saved data of every pack feature an admin fills with items to hand out (kits, crates,
//    shop, quests, daily / join / referral rewards, KOTH, perk shop, casino, custom menus, Discord
//    packages and Discord gives parked for offline players). Read again when a listed id turns up
//    and the last read is over 5 s old - and right before anything is taken, with unsaved store
//    changes flushed first (core/db.js batches saves by ~2 s): an admin who just put a barrier in a
//    kit is safe even if a player claims it the same second. A "give <player> <item>" command
//    reward counts too.
//  - EVER: every default-family id (items_families.js) one of those reads found is remembered in
//    the world (Store "ac_items_given", it only grows). A player keeps the spawn eggs from an event
//    kit after the admin deletes the kit, a redeem code expires or the daily rewards change. Only an
//    admin takes an id out of EVER: by putting it on the Item List's removed list (that list wins
//    over EVER, never over NOW).
//  - Gens: while "Mark everything a gen produces" is off there is no mark to read, so whatever any
//    gen type makes (deleted custom types included) counts NOW. The first time marking is seen off,
//    the world remembers it, and from then on those products count EVER: the unmarked bedrock mined
//    back then is never taken when marking is turned on again.
//
// Player-written text is never read as an item id: a KOTH holder (a team name can be anything), a
// parked Discord give's target name and every "name" / "by" field are skipped, so a team called
// "minecraft:barrier" holding a hill cannot make barriers legal for everyone.
import { system } from "@minecraft/server";
import { flushAll, loadJSON, Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { withNamespace } from "../core/util.js";
import { getGenTypes, tagDrops } from "../gens/registry.js";
import { inAnyFamily } from "./items_families.js";

// Saved data of the pack features an admin fills with items to hand out (core/db.js keys). Only
// admins (or Discord staff) write the items in these; a player-made list (auction house, team bank)
// is deliberately NOT here.
export const PACK_STORES = [
    "kits", "crates", "cratesPending", "crateCodes", "eco_shop", "quests_pool", "quests_achievements", "quests_codes", "social_daily_settings",
    "social_referral_cfg", "server_join", "server_menus", "koth", "perkshop_cfg", "casino", "discord_packages", "discord_pending",
];
// Fields that hold who did something, never what was handed out: koth hills[].holder (a player or
// TEAM name, any text), discord_pending n / k (the target's name), by (staff names), name (kit, crate,
// package, item display names - never an item id).
export const SKIP_KEYS = new Set(["holder", "by", "n", "k", "name", "mn", "in"]);
// A bare id ("zombie_spawn_egg") under one of these keys is an item id too.
const BARE_ID_KEYS = new Set(["item", "typeId", "product"]);
export const PACK_FRESH_TICKS = 100;
const ID_RE = /minecraft:[a-z0-9_.]+/g;
const CMD_RE = /\b(?:give|replaceitem)\b.*/g;

// --- reading the stores ---------------------------------------------------------------------------

function fromText(text, out) {
    for (const m of text.matchAll(ID_RE)) out.add(m[0]);
    // command rewards: "give {player} bedrock 3", "replaceitem entity {player} slot.hotbar 0 barrier"
    for (const m of text.matchAll(CMD_RE)) {
        for (const tok of m[0].split(/\s+/)) if (/^[a-z][a-z0-9_]*$/.test(tok)) out.add(`minecraft:${tok}`);
    }
}

/** Every item id a saved value names, skipping the player-written fields (SKIP_KEYS). */
export function idsIn(value, out = new Set(), depth = 0) {
    if (value === null || value === undefined || depth > 40) return out;
    if (typeof value === "string") {
        fromText(value, out);
        return out;
    }
    if (Array.isArray(value)) {
        for (const v of value) idsIn(v, out, depth + 1);
        return out;
    }
    if (typeof value !== "object") return out;
    for (const [k, v] of Object.entries(value)) {
        if (SKIP_KEYS.has(k)) continue;
        for (const m of k.matchAll(ID_RE)) out.add(m[0]); // a price table keyed by item id
        if (BARE_ID_KEYS.has(k) && typeof v === "string" && /^[a-z0-9_]+$/.test(v)) out.add(`minecraft:${v}`);
        idsIn(v, out, depth + 1);
    }
    return out;
}

/** What every gen type makes, deleted custom types included (they still stand in the world). */
function genProducts() {
    const out = new Set();
    const add = (v) => {
        if (typeof v === "string" && v) out.add(withNamespace(v));
    };
    for (const t of getGenTypes() ?? []) {
        add(t?.product);
        add(t?.block);
    }
    try {
        for (const t of Object.values(loadJSON("gentypes", undefined)?.removed ?? {})) {
            add(t?.product);
            add(t?.item);
            add(t?.block);
        }
    } catch (e) {
        warnThrottled("ac.items.pack.gentypes", e);
    }
    return out;
}

// --- EVER ------------------------------------------------------------------------------------------

const memory = new Store("ac_items_given", () => ({ ids: [], gensOff: false }));
let ever; // Set view of memory.data.ids
// The last read: when, whether unsaved edits were flushed first, the marking setting it saw, NOW,
// and the gen products that count (NOW while marking is off, EVER once it was seen off).
let cache = { at: -Infinity, flushed: false, tag: undefined, now: new Set(), gens: new Set() };

function mem() {
    const d = memory.data;
    if (!Array.isArray(d.ids)) d.ids = [];
    return d;
}

function everSet() {
    if (!ever) ever = new Set(mem().ids);
    return ever;
}

function remember(ids) {
    const set = everSet();
    let added = false;
    for (const id of ids) {
        if (set.has(id) || !inAnyFamily(id)) continue;
        set.add(id);
        mem().ids.push(id);
        added = true;
    }
    if (added) memory.save();
}

/** Has gen marking ever been seen off in this world? */
export function gensOffSeen() {
    return mem().gensOff === true;
}

/** Called often (the scan's round robin): one settings read; remembers the first time marking is off. */
export function watchGenMarking() {
    if (tagDrops() || gensOffSeen()) return;
    mem().gensOff = true;
    memory.save();
    cache.at = -Infinity; // the gen products count from now on
}

/** Default-family ids the pack has ever handed out (Item List screen). */
export function packMemory() {
    return [...everSet()];
}

/** Forget EVER and the gen-marking flag (tests). */
export function clearPackMemory() {
    memory.data = { ids: [], gensOff: false };
    ever = undefined;
    cache.at = -Infinity;
}

// --- the cached answer -----------------------------------------------------------------------------

/** Forget the cached NOW list (tests; the Item List after an edit). EVER stays. */
export function refreshPackItems() {
    cache = { at: -Infinity, flushed: false, tag: undefined, now: new Set(), gens: new Set() };
}

function read(flush) {
    if (flush) {
        try {
            flushAll();
        } catch (e) {
            warnThrottled("ac.items.pack.flush", e);
        }
    }
    const now = new Set();
    for (const key of PACK_STORES) {
        try {
            const value = loadJSON(key, undefined);
            if (value !== undefined) idsIn(value, now);
        } catch (e) {
            warnThrottled(`ac.items.pack.${key}`, e);
        }
    }
    remember(now);
    const tag = tagDrops();
    if (!tag) watchGenMarking();
    const gens = !tag || gensOffSeen() ? genProducts() : new Set();
    if (!tag) for (const id of gens) now.add(id);
    cache = { at: system.currentTick, flushed: flush, tag, now, gens };
}

function current(maxAge, flush) {
    const ok = system.currentTick - cache.at < maxAge && cache.tag === tagDrops() && (!flush || cache.flushed);
    if (!ok) read(flush);
    return cache;
}

function answer(c, id, removed) {
    if (c.now.has(id)) return true;
    if (removed?.has(id)) return false;
    return everSet().has(id) || c.gens.has(id);
}

/**
 * Does (or did) a pack feature hand this id out? `fresh`: read the stores again THIS tick (unsaved
 * edits flushed) - only right before something is taken. `removed`: the Item List's removed ids.
 * @param {string} typeId
 * @param {{ fresh?: boolean, removed?: Set<string> }} [opts]
 */
export function packHas(typeId, { fresh = false, removed } = {}) {
    const id = withNamespace(typeId);
    return answer(current(fresh ? 1 : PACK_FRESH_TICKS, fresh), id, removed);
}

/** The same question from what is cached, never reading a store (the inventory-change event). */
export function packHasCached(typeId, removed) {
    return answer(cache, withNamespace(typeId), removed);
}

/** Keep EVER current while nothing is scanned (the check off, nobody holding a listed id). */
export function keepPackMemory(maxAge) {
    current(maxAge, false);
}

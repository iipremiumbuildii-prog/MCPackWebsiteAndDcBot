// echest/config.js - the Ender Chest Slots settings, each player's unlocked count and the price
// ladder. Players start with `start` usable slots and buy the rest one at a time, in order.
//
// Price of slot number s (1-27) above the start: base x growth^(s - start - 1), rounded to three
// significant figures ($1,000 -> $1,400 -> $1,960 -> ...). Defaults ($1,000 x1.4 from slot 4) put
// slot 27 at about $2.3M and all 24 slots at about $8M: the first few cost less than the first rank
// (Miner $5k), the last ones sit between Mogul ($5M) and Legend ($50M).
import { Store } from "../core/db.js";
import { MONEY_LIMIT } from "../core/util.js";
import { SLOTS } from "./ids.js";

export const ECHEST_DEFAULTS = Object.freeze({
    enabled: true,
    start: 3, // usable slots every player starts with
    base: 1000, // price of the first slot above the start
    growth: 1.4, // each next slot costs this many times the one before
    closeChest: true, // a click on a lock item closes the ender chest before the confirm (click.js)
});
export const LIMITS = Object.freeze({ baseMin: 1, baseMax: 1e12, growthMin: 1, growthMax: 3 });

// Settings an admin changed; everything else follows ECHEST_DEFAULTS.
const store = new Store("echest_cfg", () => ({}));
const PROP = "sg:echest_slots"; // player dynamic property: their unlocked count, once it differs from the start

const num = (v, lo, hi, dflt) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

/** The live settings, every value range-checked (a hand-edited store can never break the ladder). */
export function echestCfg() {
    const raw = { ...ECHEST_DEFAULTS, ...store.data };
    return {
        enabled: raw.enabled !== false,
        start: Math.round(num(raw.start, 0, SLOTS, ECHEST_DEFAULTS.start)),
        base: Math.round(num(raw.base, LIMITS.baseMin, LIMITS.baseMax, ECHEST_DEFAULTS.base)),
        growth: num(raw.growth, LIMITS.growthMin, LIMITS.growthMax, ECHEST_DEFAULTS.growth),
        closeChest: raw.closeChest !== false,
    };
}

export function setEchestCfg(patch) {
    for (const [k, v] of Object.entries(patch)) {
        if (k in ECHEST_DEFAULTS) store.data[k] = v;
    }
    store.save();
}

export function resetEchestCfg() {
    store.data = {};
}

// --- prices ---------------------------------------------------------------------------------------

/** Three significant figures, whole dollars: 1960.0000001 -> 1960, 2296100.7 -> 2300000. */
export function nicePrice(v) {
    if (!(v > 0)) return 0;
    if (v < 1000) return Math.round(v);
    const step = 10 ** (Math.floor(Math.log10(v)) - 2);
    return Math.min(MONEY_LIMIT, Math.round(v / step) * step);
}

/** What slot number `slot` (1-27) costs; 0 for a slot every player starts with. */
export function slotPrice(slot, cfg = echestCfg()) {
    if (slot <= cfg.start || slot > SLOTS) return 0;
    return nicePrice(cfg.base * cfg.growth ** (slot - cfg.start - 1));
}

/** [{ slot, price }] for every slot that is bought, in order. */
export function priceTable(cfg = echestCfg()) {
    const out = [];
    for (let s = cfg.start + 1; s <= SLOTS; s++) out.push({ slot: s, price: slotPrice(s, cfg) });
    return out;
}

// --- each player's count --------------------------------------------------------------------------

/** Usable slots of this player: what they bought (or an admin set), never fewer than the start. */
export function unlockedCount(player, cfg = echestCfg()) {
    const v = player.getDynamicProperty(PROP);
    const own = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 0;
    return Math.min(SLOTS, Math.max(cfg.start, own));
}

/** Set the count (undefined = back to the starting slots). Clamped to 0-27. */
export function setUnlockedCount(player, n) {
    player.setDynamicProperty(PROP, n === undefined ? undefined : Math.min(SLOTS, Math.max(0, Math.round(n))));
}

/** The slot this player buys next and its price, or undefined when they have all 27. */
export function nextSlot(player, cfg = echestCfg()) {
    const have = unlockedCount(player, cfg);
    if (have >= SLOTS) return undefined;
    return { slot: have + 1, price: slotPrice(have + 1, cfg) };
}

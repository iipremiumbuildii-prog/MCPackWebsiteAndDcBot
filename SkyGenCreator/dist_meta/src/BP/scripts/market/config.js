// market/config.js - settings for the auction house, coinflip and trade. They live in their own
// Store (core/settings.js is shared and finished), merged over MARKET_DEFAULTS so a key added in a
// later version appears in old worlds automatically.
import { Store } from "../core/db.js";
import { prettyId } from "../core/util.js";
import { getRank } from "../eco/ranks.js";
import { isGenEgg } from "../gens/registry.js";

export const MARKET_DEFAULTS = {
    // Auction house
    ahEnabled: true,
    listingFee: 0, // flat, charged when the item is listed, never refunded
    commissionPct: 5, // taken from the seller's money when something sells
    maxListings: 5, // per player, unless their rank has its own number below
    rankLimits: {}, // { rankId: max listings }
    durations: [1, 6, 12, 24, 48], // hours a seller can choose from
    defaultDuration: 24,
    minPrice: 0.01, // money has cents: a stack of cobblestone may be worth less than $1
    maxPrice: 1e12,
    bidsEnabled: true,
    minBidStep: 10, // a new bid must beat the last one by at least this much...
    minBidStepPct: 5, // ...or this percentage of it, whichever is larger
    antiSnipeSeconds: 30, // a bid this close to the end pushes the end back to this much time left
    maxTotalListings: 500, // keeps the stored document (and every save of it) bounded
    // Every pack tool (wand, menu item, sell wand, admin panel...) is refused. Gen eggs are items
    // with a hidden lore line, legacy ones even carry an sg: id, so they are decided separately.
    excluded: ["sg:*"],
    allowGenEggs: true,

    // Coinflip
    cfEnabled: true,
    cfMin: 100,
    cfMax: 1e9,
    cfTaxPct: 5,
    cfExpireMinutes: 30,
    cfBroadcastAt: 10000, // results whose pot is at least this are announced to everyone
    cfMaxOpen: 3,

    // Trade
    tradeEnabled: true,
    tradeCooldown: 15, // seconds between trade requests from the same player
    tradeRequestSeconds: 60,
    tradeIdleMinutes: 5,
};

const store = new Store("market_cfg", () => ({}));
let merged;

export function mcfg() {
    if (!merged) merged = { ...MARKET_DEFAULTS, ...store.data };
    return merged;
}

// Written straight through: an admin who changes the commission and the server restarts a second
// later must not find the old number back.
export function setMcfg(key, value) {
    mcfg()[key] = value;
    store.data[key] = value;
    store.flush();
}

// ---------------------------------------------------------------------------------------------
// Clock and dice. Real time (not ticks) so a 24 hour listing survives restarts; both can be
// swapped by the tests so expiry and the coinflip do not depend on waiting or on luck.
// ---------------------------------------------------------------------------------------------

let clock = () => Date.now();
let dice = () => Math.random();

export function now() {
    return clock();
}

export function random() {
    return dice();
}

export function setMarketTestHooks(hooks = {}) {
    clock = hooks.now ?? (() => Date.now());
    dice = hooks.random ?? (() => Math.random());
}

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------

// "minecraft:diamond", "diamond" and "sg:*" style patterns.
export function matchesPattern(itemId, pattern) {
    const p = String(pattern ?? "").trim().toLowerCase();
    if (!p) return false;
    const id = String(itemId ?? "").toLowerCase();
    if (p.endsWith("*")) return id.startsWith(p.slice(0, -1));
    return id === (p.includes(":") ? p : `minecraft:${p}`);
}

/** Why this stack may not go on the auction house by the admin's rules, or undefined. */
export function excludedReason(stack) {
    if (isGenEgg(stack)) return mcfg().allowGenEggs ? undefined : "Gen eggs cannot be sold on the auction house.";
    const hit = (mcfg().excluded ?? []).find((p) => matchesPattern(stack.typeId, p));
    return hit ? `${prettyId(stack.typeId)} cannot be sold on the auction house.` : undefined;
}

export function listingLimit(player) {
    const c = mcfg();
    let rankId;
    try {
        rankId = getRank(player).id;
    } catch {
        rankId = undefined; // ranks not loaded: the default limit applies
    }
    const own = Number(c.rankLimits?.[rankId]);
    return Number.isFinite(own) && own >= 0 ? Math.floor(own) : Math.max(0, Math.floor(Number(c.maxListings) || 0));
}

export function durationChoices() {
    const list = (Array.isArray(mcfg().durations) ? mcfg().durations : MARKET_DEFAULTS.durations)
        .map((h) => Math.floor(Number(h)))
        .filter((h) => h >= 1 && h <= 24 * 30);
    return list.length ? list : MARKET_DEFAULTS.durations;
}

export function defaultDurationIndex() {
    const list = durationChoices();
    const i = list.indexOf(Math.floor(Number(mcfg().defaultDuration)));
    return i < 0 ? list.length - 1 : i;
}

// "miner=7, legend=15" <-> { miner: 7, legend: 15 }
export function parseRankLimits(text) {
    const out = {};
    for (const part of String(text ?? "").split(",")) {
        const t = part.trim();
        if (!t) continue;
        const m = /^([a-z0-9_]+)\s*=\s*(\d+)$/i.exec(t);
        if (!m) return { ok: false, error: `"${t}" is not rank=number.` };
        out[m[1].toLowerCase()] = Number(m[2]);
    }
    return { ok: true, value: out };
}

export function formatRankLimits(obj) {
    return Object.entries(obj ?? {})
        .map(([k, v]) => `${k}=${v}`)
        .join(", ");
}

// "1, 6, 24" -> [1, 6, 24]
export function parseHours(text) {
    const list = String(text ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number);
    if (!list.length || list.some((h) => !Number.isInteger(h) || h < 1 || h > 24 * 30)) {
        return { ok: false, error: "Durations must be whole hours between 1 and 720, separated by commas." };
    }
    return { ok: true, value: [...new Set(list)].sort((a, b) => a - b) };
}

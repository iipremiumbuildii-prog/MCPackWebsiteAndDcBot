import { Store } from "../core/db.js";
import { settings, setSetting } from "../core/settings.js";
import { roundMoney } from "../core/util.js";

// Sell prices: the defaults are GENERATED (eco/price_table.js, written by tools/sync_prices.mjs from
// tools/gen_roster.mjs) - in cents, every item a different price, rising with the gen ladder from
// $0.07, plus what Auto-Smelt turns raw ores and debris into. Admins can add, change or remove any
// price in-game (Admin > Economy > Prices, or /setprice).
import * as HISTORY from "./price_history.js";
import { DEFAULT_PRICES } from "./price_table.js";
export { DEFAULT_PRICES };
export * from "./price_history.js"; // OLD_DEFAULT_PRICES_V1, _V2, _V3...

const store = new Store("eco_prices", () => ({ ...DEFAULT_PRICES }));

// 0 (or missing) means "not sellable".
export function getPrice(itemTypeId) {
    if (!itemTypeId) return 0;
    // Prices may have cents ($0.05). Snapped to the cent so a hand-edited or legacy value never
    // carries float noise into a sale; nonsense reads as "not sellable".
    const v = store.data[itemTypeId];
    return typeof v === "number" && v > 0 ? roundMoney(v) || 0 : 0;
}

export function setPrice(itemTypeId, price) {
    if (!(roundMoney(price) > 0)) delete store.data[itemTypeId];
    else store.data[itemTypeId] = roundMoney(price);
    store.save();
}

// [{ id, price }] sorted by price descending, for the admin list.
export function listPrices() {
    return Object.entries(store.data)
        .map(([id, price]) => ({ id, price }))
        .sort((a, b) => b.price - a.price);
}

// Once per world (per ladder version): every price that is missing, or still equal to ANY earlier
// default (eco/price_history.js: V1, V2, V3...), becomes the current default - new gens' products
// are all missing in an older world. A price an admin set by hand is kept. Returns how many changed.
// V4 = the 425-gen USG ladder with cents. V5 = its review fixes (wheat and beetroot gens give the
// crop, gold block / diamond / emerald moved up next to the diamond block). V6 = the unobtainable
// products (bedrock, command blocks...) priced again - a tagged one sells from its own gen - which
// puts back the prices migrateDroppedPrices took out of worlds that ran V5. When the ladder changes
// again, bump PRICE_VERSION first: tools/sync_prices.mjs then moves the outgoing table into
// price_history.js as _V<n-1>.
const PRICE_VERSION = 6;
const PRICE_VERSION_FLAG = `econV${PRICE_VERSION}Migrated`;
const OLD_DEFAULTS = Object.values(HISTORY);

export function migrateEconomy() {
    if (settings()[PRICE_VERSION_FLAG] === true) return 0;
    let n = 0;
    for (const [id, price] of Object.entries(DEFAULT_PRICES)) {
        const stored = store.data[id];
        if (stored === price) continue;
        if (stored === undefined || OLD_DEFAULTS.some((old) => stored === old[id])) {
            store.data[id] = price;
            n++;
        }
    }
    if (n) store.save();
    setSetting(PRICE_VERSION_FLAG, true);
    return n;
}

// The older name, kept for callers written before the roster grew.
export const migrateEconomyV2 = migrateEconomy;

// Once per world: products that lost their default price (eco/price_history.js DROPPED_DEFAULT_PRICES)
// stop selling. (The unobtainable ones listed there are priced again since V6 and are skipped below.) A world price that
// still equals that last default, or any earlier one, is removed; a price an admin set by hand is kept.
// When DROPPED_DEFAULT_PRICES grows again, bump the flag's number.
const DROPPED_FLAG = "econDroppedV1Removed";

export function migrateDroppedPrices() {
    if (settings()[DROPPED_FLAG] === true) return 0;
    let n = 0;
    for (const [id, last] of Object.entries(HISTORY.DROPPED_DEFAULT_PRICES ?? {})) {
        const stored = store.data[id];
        if (DEFAULT_PRICES[id] !== undefined || stored === undefined) continue; // priced again, or never sold here
        if (stored === last || OLD_DEFAULTS.some((old) => stored === old[id])) {
            delete store.data[id];
            n++;
        }
    }
    if (n) store.save();
    setSetting(DROPPED_FLAG, true);
    return n;
}

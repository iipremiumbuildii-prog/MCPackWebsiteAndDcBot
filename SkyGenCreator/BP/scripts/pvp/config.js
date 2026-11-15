// pvp/config.js — every PvP option in one place. These live in their own Store rather than
// core/settings.js because core is shared and finished; the shape is the same (stored values are
// merged over the defaults, so a key added later appears in old worlds automatically).
import { Store } from "../core/db.js";

export const PVP_DEFAULTS = {
    // duels
    duelsEnabled: true,
    duelMaxWager: 1000000,
    duelCountdownSeconds: 5,
    duelTimeLimitSeconds: 300,
    duelRequestSeconds: 30,

    // bounties
    bountiesEnabled: true,
    bountyMinimum: 100,
    bountyTaxPercent: 0,
};

const store = new Store("pvp", () => ({}));
let merged;

export function pvp() {
    if (!merged) merged = { ...PVP_DEFAULTS, ...store.data };
    return merged;
}

export function setPvp(key, value) {
    pvp()[key] = value;
    store.data[key] = value;
    store.save();
}

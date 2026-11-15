// upkeep/store.js — settings for Clear Lag / Item Stacker / Mob Stacker. Kept in a Store of our
// own rather than core/settings.js: that file is finished and shared, and none of the three
// feature toggles here belong in the one global settings object every module reads from.
//
// Mine RECORDS (the resetting-mines list) live in mines_store.js, not here - they are a list of
// admin-built objects, not a handful of world-wide toggles, and giving them their own Store keeps
// a settings save (small, frequent) from ever being blocked behind a mines save (bigger, rarer).
import { Store } from "../core/db.js";

export const CLEARLAG_DEFAULTS = {
    enabled: true,
    intervalMinutes: 10, // 0 = automatic sweeps off; /clearlag still runs on demand
    keepAgeSeconds: 30,
    keepGenItems: false,
    clearXp: false,
    clearArrows: false,
    clearHostileMobs: false,
    respectZones: true,
};

export const ITEM_STACKER_DEFAULTS = {
    enabled: true,
    radius: 4,
    intervalSeconds: 5,
    labelCounts: true,
};

export const MOB_STACKER_DEFAULTS = {
    enabled: false,
    radius: 6,
    intervalSeconds: 8,
    maxStack: 20,
    allowTypes: [], // empty = every type not on the deny list (and not always-excluded) is eligible
    denyTypes: [],
};

const store = new Store("upkeep_settings", () => ({}));

function section(key, defaults) {
    const cur = store.data[key];
    return { ...defaults, ...(cur && typeof cur === "object" ? cur : {}) };
}

function setSection(key, defaults, patch) {
    store.data[key] = { ...section(key, defaults), ...patch };
    store.save();
    return store.data[key];
}

export function clearlagSettings() {
    return section("clearlag", CLEARLAG_DEFAULTS);
}
export function setClearlag(patch) {
    return setSection("clearlag", CLEARLAG_DEFAULTS, patch);
}

export function itemStackerSettings() {
    return section("itemStacker", ITEM_STACKER_DEFAULTS);
}
export function setItemStacker(patch) {
    return setSection("itemStacker", ITEM_STACKER_DEFAULTS, patch);
}

export function mobStackerSettings() {
    return section("mobStacker", MOB_STACKER_DEFAULTS);
}
export function setMobStacker(patch) {
    return setSection("mobStacker", MOB_STACKER_DEFAULTS, patch);
}

// "minecraft:zombie, minecraft:skeleton" -> ["minecraft:zombie", "minecraft:skeleton"]; blank -> [].
export function parseTypeList(text) {
    return String(text ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .map((s) => (s.includes(":") ? s : `minecraft:${s}`));
}

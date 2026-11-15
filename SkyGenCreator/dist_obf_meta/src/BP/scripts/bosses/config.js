// bosses/config.js - the admin's per-boss settings (Admin > Classes & PvP > Bosses): drops on/off, the
// dust pool of one fight and the classless money pool. One Store ("bosses"); a boss with no saved
// entry uses its defaults from data.js. Identical for every class (the EULA rule).
import { Store } from "../core/db.js";
import { BOSSES, bossById, MONEY_MAX, POOL_MAX, POOL_MIN } from "./data.js";

const store = new Store("bosses", () => ({ v: 1, bosses: {} }));

function clampInt(v, lo, hi, fallback) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

/** { on, pool, money } of a boss: its saved settings over its defaults. */
export function bossConfig(bossId) {
    const b = bossById(bossId);
    if (!b) return undefined;
    const saved = store.data.bosses?.[bossId] ?? {};
    return {
        on: saved.on !== false,
        pool: clampInt(saved.pool, POOL_MIN, POOL_MAX, b.pool),
        money: clampInt(saved.money, 0, MONEY_MAX, b.money),
    };
}

/** Change a boss's settings (clamped to the limits). Returns the new settings, or undefined for an unknown boss. */
export function setBossConfig(bossId, patch) {
    const now = bossConfig(bossId);
    if (!now) return undefined;
    const next = {
        on: patch.on === undefined ? now.on : !!patch.on,
        pool: patch.pool === undefined ? now.pool : clampInt(patch.pool, POOL_MIN, POOL_MAX, now.pool),
        money: patch.money === undefined ? now.money : clampInt(patch.money, 0, MONEY_MAX, now.money),
    };
    const data = store.data;
    data.bosses = data.bosses ?? {};
    data.bosses[bossId] = next;
    store.save();
    return next;
}

/** Every boss back to its defaults. */
export function resetBossConfig() {
    store.data.bosses = {};
    store.save();
}

/** [{ boss, cfg }] for every boss, in data.js order. */
export function allBossConfigs() {
    return BOSSES.map((boss) => ({ boss, cfg: bossConfig(boss.id) }));
}

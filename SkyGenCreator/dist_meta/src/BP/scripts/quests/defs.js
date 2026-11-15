// quests/defs.js - objective types, quest settings, and the admin-made quest pool (templates).
import { BlockTypes, ItemTypes } from "@minecraft/server";
import { Store } from "../core/db.js";
import { fmtMoney } from "../core/money.js";
import { commas, prettyId, withNamespace } from "../core/util.js";
import { getRank } from "../eco/ranks.js";

export const PERIODS = ["daily", "weekly", "once"];
export const PERIOD_LABEL = { daily: "Daily", weekly: "Weekly", once: "One-time" };

// `stat` objectives are measured as the change in a core/stats.js counter since the quest started
// (no hooks of their own). `event` objectives count matching events; `filter` names what their
// optional id list holds (empty = anything). `absolute` ones (gens owned) only make sense as
// achievements, so the quest editor does not offer them.
export const OBJECTIVES = {
    mine: { label: "Mine gen blocks", unit: "gen blocks", stat: true },
    sell: { label: "Sell items", unit: "items", stat: true },
    earn: { label: "Earn money (any way)", unit: "money", stat: true },
    break: { label: "Break blocks", unit: "blocks", event: true, filter: "block" },
    place: { label: "Place blocks", unit: "blocks", event: true, filter: "block" },
    kill_players: { label: "Kill players", unit: "players", stat: true },
    kill_mobs: { label: "Kill mobs", unit: "mobs", event: true, filter: "mob" },
    playtime: { label: "Play time (minutes)", unit: "minutes", stat: true, scale: 60 },
    consume: { label: "Eat or drink", unit: "items", event: true, filter: "item" },
    gens: { label: "Own gens", unit: "gens", absolute: true },
};
export const QUEST_TYPES = Object.keys(OBJECTIVES).filter((k) => !OBJECTIVES[k].absolute);
export const ACHIEVEMENT_TYPES = Object.keys(OBJECTIVES);

const VERB = { mine: "Mine", sell: "Sell", break: "Break", place: "Place", kill_players: "Kill", kill_mobs: "Kill", consume: "Eat or drink", gens: "Own" };
export const MAX_IDS = 24;
export const MAX_TARGET = 1e12;

export function fmtAmount(type, n) {
    return OBJECTIVES[type]?.unit === "money" ? fmtMoney(n) : commas(n);
}

function idList(ids) {
    const names = ids.slice(0, 3).map(prettyId).join(", ");
    return ids.length > 3 ? `${names} +${ids.length - 3} more` : names;
}

// "Mine 500 gen blocks", "Break 100 Oak Log, Birch Log", "Earn $10,000", "Play for 30 minutes"
export function goalText(def) {
    const o = OBJECTIVES[def?.type];
    if (!o) return "§8(unknown objective)";
    if (def.type === "earn") return `Earn ${fmtMoney(def.target)}`;
    if (def.type === "playtime") {
        const h = def.target / 60;
        if (Number.isInteger(h)) return `Play for ${commas(h)} hour${h === 1 ? "" : "s"}`;
        return `Play for ${commas(def.target)} minutes`;
    }
    // "Kill 1 player", not "Kill 1 players"
    const unit = def.target === 1 ? o.unit.replace(/s$/, "") : o.unit;
    const what = o.filter && def.ids?.length ? idList(def.ids) : unit;
    return `${VERB[def.type]} ${commas(def.target)} ${what}`;
}

// ---------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------

export const QUEST_DEFAULTS = {
    enabled: true,
    autoClaim: true, // a finished quest pays out straight away instead of waiting in /quests
    dailyCount: 3,
    weeklyCount: 2,
    resetHour: 0, // server clock; Realms run on UTC
    weeklyDay: 1, // 0 = Sunday
    achievements: true,
    announce: true, // broadcast unlocked achievements in chat
};
const settingsStore = new Store("quests_settings", () => ({}));
let merged; // read on every block break, so it is built once and rebuilt only on save

export function questSettings() {
    if (!merged) merged = { ...QUEST_DEFAULTS, ...settingsStore.data };
    return merged;
}

export function saveQuestSettings(values) {
    Object.assign(settingsStore.data, values);
    settingsStore.save();
    merged = undefined;
}

// ---------------------------------------------------------------------------------------------
// Quest pool
// ---------------------------------------------------------------------------------------------

const money = (amount) => [{ type: "money", amount }];
const q = (id, name, type, target, period, cash) => ({ id, name, type, target, period, ids: [], ranks: [], rewards: money(cash), enabled: true });

// A sensible starting pool for a SkyGen server. Ids are permanent so "Restore default quests"
// can tell which ones an admin deleted.
export const DEFAULT_POOL = [
    q("d_mine", "Gen Grinder", "mine", 500, "daily", 1000),
    q("d_sell", "Market Day", "sell", 1000, "daily", 1000),
    q("d_earn", "Big Seller", "earn", 10000, "daily", 2000),
    q("d_play", "Stay Awhile", "playtime", 30, "daily", 750),
    q("d_place", "Builder", "place", 100, "daily", 800),
    q("d_break", "Clear the Way", "break", 200, "daily", 800),
    q("d_kill", "Hunter", "kill_players", 3, "daily", 2500),
    q("d_mobs", "Monster Hunter", "kill_mobs", 15, "daily", 1000),
    q("w_mine", "Weekly Grind", "mine", 5000, "weekly", 10000),
    q("w_earn", "Weekly Profit", "earn", 100000, "weekly", 15000),
    q("w_play", "Dedicated", "playtime", 300, "weekly", 7500),
    q("w_kill", "Warlord", "kill_players", 20, "weekly", 15000),
    q("w_place", "Architect", "place", 1000, "weekly", 6000),
    q("o_mine", "First Steps", "mine", 100, "once", 500),
    q("o_sell", "Open for Business", "sell", 64, "once", 500),
    q("o_place", "Home Sweet Home", "place", 250, "once", 1000),
    q("o_play", "Making Friends", "playtime", 120, "once", 1500),
];

const pool = new Store("quests_pool", () => ({ next: 1, list: DEFAULT_POOL.map((d) => JSON.parse(JSON.stringify(d))) }));
let index; // id -> template, rebuilt whenever the list itself changes

export function questTemplates() {
    return pool.data.list;
}

export function getTemplate(id) {
    if (!index) index = new Map(questTemplates().map((d) => [d.id, d]));
    return index.get(id);
}

function changed() {
    index = undefined;
    pool.save();
}

function clampInt(v, lo, hi) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}

// Everything that reaches the store goes through here, so a bad form value cannot poison it.
export function cleanDef(def, types = QUEST_TYPES) {
    const type = types.includes(def.type) ? def.type : types[0];
    return {
        name: String(def.name ?? "").replace(/\n/g, " ").trim().slice(0, 40) || "Quest",
        type,
        target: clampInt(def.target, 1, MAX_TARGET),
        period: PERIODS.includes(def.period) ? def.period : "daily",
        ids: OBJECTIVES[type].filter && Array.isArray(def.ids) ? def.ids.slice(0, MAX_IDS).map(String) : [],
        ranks: Array.isArray(def.ranks) ? def.ranks.slice(0, 10).map(String) : [],
        rewards: Array.isArray(def.rewards) ? def.rewards : [],
        enabled: def.enabled !== false,
    };
}

export function addTemplate(def) {
    const data = pool.data;
    const id = `q${data.next++}`;
    const clean = { id, ...cleanDef(def) };
    data.list.push(clean);
    changed();
    return clean;
}

// The objective type never changes after creation: stored progress (a stat baseline or an event
// count) only means something for the type it was started under.
export function updateTemplate(id, patch) {
    const def = getTemplate(id);
    if (!def) return undefined;
    Object.assign(def, cleanDef({ ...def, ...patch, type: def.type }), { id, type: def.type });
    pool.save();
    return def;
}

export function setTemplateRewards(id, list) {
    const def = getTemplate(id);
    if (!def) return;
    def.rewards = Array.isArray(list) ? list : [];
    pool.save();
}

export function deleteTemplate(id) {
    const data = pool.data;
    const before = data.list.length;
    data.list = data.list.filter((d) => d.id !== id);
    if (data.list.length !== before) changed();
    return data.list.length !== before;
}

// Puts back any default quest that is missing; returns how many came back.
export function restoreDefaultQuests() {
    const have = new Set(questTemplates().map((d) => d.id));
    const missing = DEFAULT_POOL.filter((d) => !have.has(d.id));
    for (const d of missing) pool.data.list.push(JSON.parse(JSON.stringify(d)));
    if (missing.length) changed();
    return missing.length;
}

// ---------------------------------------------------------------------------------------------
// Filters and ranks
// ---------------------------------------------------------------------------------------------

export function matches(def, id) {
    return !def.ids?.length || def.ids.includes(id);
}

// Rank ids are a list so "Miner and up" can be written as "miner, driller, tycoon".
export function allowedFor(player, def) {
    if (!def.ranks?.length) return true;
    return def.ranks.includes(getRank(player).id);
}

export function splitList(text) {
    return [...new Set(String(text ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean))];
}

// Typed ids for a filter kind -> { ids, bad }. Blocks and items are checked against the game's own
// registries; mob ids only by shape (the stable API has no entity-type lookup we can rely on here).
export function parseIds(text, kind) {
    const ids = [];
    const bad = [];
    for (const word of splitList(text)) {
        const id = withNamespace(word);
        let valid;
        if (kind === "block") valid = !!BlockTypes.get(id);
        else if (kind === "item") valid = !!ItemTypes.get(id);
        else valid = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id);
        (valid ? ids : bad).push(id);
    }
    return { ids, bad };
}

export function parseRanks(text) {
    return splitList(text).filter((r) => /^[a-z0-9_-]{1,32}$/.test(r));
}

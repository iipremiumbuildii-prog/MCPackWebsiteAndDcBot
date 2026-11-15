// quests/achievements.js - lifetime milestones with a one-time reward and a chat broadcast.
// Stat milestones read the lifetime counter itself (mined 10,000 means 10,000 ever, including
// before this feature existed); event milestones count from when the achievement was made.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { describeRewards } from "../core/rewards.js";
import { ok } from "../core/ui.js";
import { ACHIEVEMENT_TYPES, OBJECTIVES, cleanDef, matches, questSettings } from "./defs.js";
import { payRewards } from "./pay.js";
import { flushState, markDirty, questState, rawStat } from "./state.js";

const a = (id, name, type, target, cash) => ({ id, name, type, target, ids: [], rewards: [{ type: "money", amount: cash }], enabled: true });

export const DEFAULT_ACHIEVEMENTS = [
    a("mined_1k", "Rookie Miner", "mine", 1000, 1000),
    a("mined_10k", "Gen Grinder", "mine", 10000, 10000),
    a("mined_100k", "Gen Legend", "mine", 100000, 100000),
    a("play_1h", "Settling In", "playtime", 60, 500),
    a("play_10h", "Regular", "playtime", 600, 5000),
    a("play_100h", "Veteran", "playtime", 6000, 50000),
    a("earn_10k", "Pocket Money", "earn", 10000, 1000),
    a("earn_100k", "Entrepreneur", "earn", 100000, 10000),
    a("earn_1m", "Millionaire", "earn", 1000000, 50000),
    a("earn_10m", "Magnate", "earn", 10000000, 250000),
    a("kills_1", "First Blood", "kill_players", 1, 250),
    a("kills_25", "Hunter", "kill_players", 25, 5000),
    a("kills_100", "Warlord", "kill_players", 100, 25000),
    a("gens_5", "Gen Starter", "gens", 5, 1000),
    a("gens_25", "Gen Collector", "gens", 25, 10000),
    a("gens_100", "Gen Empire", "gens", 100, 100000),
];

const copy = (v) => JSON.parse(JSON.stringify(v));
const store = new Store("quests_achievements", () => ({ next: 1, list: DEFAULT_ACHIEVEMENTS.map(copy) }));
let index;

export function achievements() {
    return store.data.list;
}

export function getAchievement(id) {
    if (!index) index = new Map(achievements().map((d) => [d.id, d]));
    return index.get(id);
}

function changed() {
    index = undefined;
    store.save();
}

function clean(def) {
    const c = cleanDef({ ...def, period: "once" }, ACHIEVEMENT_TYPES);
    return { name: c.name, type: c.type, target: c.target, ids: c.ids, rewards: c.rewards, enabled: c.enabled };
}

export function addAchievement(def) {
    const data = store.data;
    const made = { id: `a${data.next++}`, ...clean(def) };
    data.list.push(made);
    changed();
    return made;
}

// Like quests, the objective type is fixed once made (event progress belongs to its type).
export function updateAchievement(id, patch) {
    const def = getAchievement(id);
    if (!def) return undefined;
    Object.assign(def, clean({ ...def, ...patch, type: def.type }), { id, type: def.type });
    store.save();
    return def;
}

export function setAchievementRewards(id, list) {
    const def = getAchievement(id);
    if (!def) return;
    def.rewards = Array.isArray(list) ? list : [];
    store.save();
}

export function deleteAchievement(id) {
    const data = store.data;
    const before = data.list.length;
    data.list = data.list.filter((d) => d.id !== id);
    if (data.list.length !== before) changed();
    return data.list.length !== before;
}

export function restoreDefaultAchievements() {
    const have = new Set(achievements().map((d) => d.id));
    const missing = DEFAULT_ACHIEVEMENTS.filter((d) => !have.has(d.id));
    for (const d of missing) store.data.list.push(copy(d));
    if (missing.length) changed();
    return missing.length;
}

// Current value in the objective's unit (minutes for playtime, gens owned for "gens").
export function achievementValue(player, def, s = questState(player)) {
    const o = OBJECTIVES[def.type];
    if (!o) return 0;
    if (o.event) return s.ap[def.id] ?? 0;
    return Math.floor(rawStat(player, def.type) / (o.scale ?? 1));
}

export function hasAchievement(player, id) {
    return questState(player).a.includes(id);
}

// Unlock everything the player has reached. Returns the achievements unlocked just now.
export function checkAchievements(player, cfg = questSettings()) {
    if (!cfg.achievements) return [];
    const s = questState(player);
    for (const id of Object.keys(s.ap)) if (!getAchievement(id)) delete s.ap[id];
    const got = achievements().filter(
        (def) => def.enabled !== false && OBJECTIVES[def.type] && !s.a.includes(def.id) && achievementValue(player, def, s) >= def.target,
    );
    if (!got.length) return got;
    for (const def of got) {
        s.a.push(def.id);
        delete s.ap[def.id];
    }
    flushState(player); // recorded before anything is handed out
    for (const def of got) {
        payRewards(player, def.rewards);
        const reward = def.rewards?.length ? ` §7Reward: ${describeRewards(def.rewards)}` : "";
        ok(player, `Achievement unlocked: §f${def.name}§a!${reward}`);
    }
    if (cfg.announce) {
        world.sendMessage(`§6[Achievement] §f${player.name}§7 unlocked §e${got.map((d) => d.name).join("§7, §e")}§7!`);
    }
    return got;
}

// An event-counted objective moved: bump every matching achievement not yet unlocked.
export function countAchievementEvent(player, type, id, amount = 1) {
    const cfg = questSettings();
    if (!cfg.achievements) return;
    const s = questState(player);
    let changedAny = false;
    let reached = false;
    for (const def of achievements()) {
        if (def.type !== type || def.enabled === false || !matches(def, id) || s.a.includes(def.id)) continue;
        s.ap[def.id] = (s.ap[def.id] ?? 0) + amount;
        changedAny = true;
        if (s.ap[def.id] >= def.target) reached = true;
    }
    if (changedAny) markDirty(player);
    if (reached) checkAchievements(player, cfg);
}

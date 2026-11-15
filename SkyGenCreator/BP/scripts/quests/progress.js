// quests/progress.js - rolling each player's daily/weekly quests, measuring progress, claiming.
import { describeRewards } from "../core/rewards.js";
import { info, ok } from "../core/ui.js";
import { now, periodKey } from "./clock.js";
import { OBJECTIVES, allowedFor, getTemplate, matches, questSettings, questTemplates } from "./defs.js";
import { payRewards } from "./pay.js";
import { flushState, markDirty, questState, rawStat } from "./state.js";

const SLOT = { daily: "d", weekly: "w" };

function newEntry(player, def) {
    const e = { i: def.id };
    if (OBJECTIVES[def.type]?.stat) e.b = rawStat(player, def.type);
    else e.p = 0;
    return e;
}

// Progress in the objective's own unit (minutes for playtime).
export function progressOf(player, def, e) {
    const o = OBJECTIVES[def.type];
    if (!o) return 0;
    if (!o.stat) return e.p ?? 0;
    const raw = rawStat(player, def.type);
    // A stat an admin reset (or one written before this entry existed) restarts the count from
    // here instead of leaving the quest stuck below zero until the stat catches up.
    if (typeof e.b !== "number" || raw < e.b) {
        e.b = raw;
        markDirty(player);
    }
    return Math.floor((raw - e.b) / (o.scale ?? 1));
}

function isDone(player, def, e) {
    return progressOf(player, def, e) >= def.target;
}

function shuffled(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

function roll(player, period, count) {
    const pool = questTemplates().filter(
        (d) => d.period === period && d.enabled !== false && OBJECTIVES[d.type] && allowedFor(player, d),
    );
    return shuffled(pool).slice(0, Math.max(0, count));
}

function tellDone(player, def, e) {
    e.n = 1;
    markDirty(player);
    ok(player, `Quest complete: §f${def.name}§a! Claim the reward in §f/quests§a.`);
}

// Auto-claim (on unless an admin turns it off): a finished quest pays out the moment it is done
// instead of waiting in /quests. claimQuest records the claim before paying, so nothing is paid twice.
function autoClaim(player, period, id) {
    const r = claimQuest(player, period, id);
    if (r.ok) ok(player, `Quest complete: §f${r.def.name}§a! You got ${describeRewards(r.def.rewards)}§a.`);
    return r.ok;
}

// A finished quest is never lost to a reset: whatever was done but not claimed is paid out when
// the period rolls over (on the next sweep, or at the next join for a player who was away).
function payUnclaimed(player, list) {
    const due = list.filter((e) => {
        const def = getTemplate(e.i);
        return !e.c && def && def.enabled !== false && isDone(player, def, e);
    });
    if (!due.length) return;
    for (const e of due) e.c = 1;
    flushState(player);
    for (const e of due) {
        const def = getTemplate(e.i);
        payRewards(player, def.rewards);
        info(player, `§7You finished §f${def.name}§7 but did not claim it before the reset, so here it is: ${describeRewards(def.rewards)}`);
    }
}

// Roll new quests when a period has turned over, drop quests whose template was deleted (or moved
// to another period), and hand out one-time quests the player has not been given yet.
export function refreshQuests(player, t = now(), cfg = questSettings()) {
    const s = questState(player);
    let changed = false;
    for (const period of ["daily", "weekly"]) {
        const key = periodKey(period, t, cfg);
        const slot = s[SLOT[period]];
        if (slot && slot.k === key && Array.isArray(slot.q)) {
            const kept = slot.q.filter((e) => getTemplate(e.i)?.period === period);
            if (kept.length !== slot.q.length) {
                slot.q = kept;
                changed = true;
            }
            continue;
        }
        if (slot && Array.isArray(slot.q)) payUnclaimed(player, slot.q);
        const count = period === "daily" ? cfg.dailyCount : cfg.weeklyCount;
        s[SLOT[period]] = { k: key, q: roll(player, period, count).map((d) => newEntry(player, d)) };
        changed = true;
    }
    const once = new Set();
    for (const def of questTemplates()) {
        if (def.period !== "once") continue;
        once.add(def.id);
        if (!s.o[def.id] && def.enabled !== false && OBJECTIVES[def.type] && allowedFor(player, def)) {
            s.o[def.id] = newEntry(player, def);
            changed = true;
        }
    }
    for (const id of Object.keys(s.o)) {
        if (once.has(id)) continue;
        delete s.o[id];
        changed = true;
    }
    if (changed) markDirty(player);
}

// Every quest a player holds, with the period it is filed under.
function heldQuests(s) {
    return [
        ...(s.d?.q ?? []).map((e) => ["daily", e]),
        ...(s.w?.q ?? []).map((e) => ["weekly", e]),
        ...Object.values(s.o).map((e) => ["once", e]),
    ];
}

// Stat objectives move without an event, so the sweep checks them and says when one is done. With
// auto-claim on it also pays anything finished but unclaimed (e.g. done before auto-claim existed).
export function notifyFinished(player) {
    const auto = questSettings().autoClaim !== false;
    for (const [period, e] of heldQuests(questState(player))) {
        if (e.c || (e.n && !auto)) continue;
        const def = getTemplate(e.i);
        if (!def || def.enabled === false || def.period !== period) continue;
        if (!auto && !OBJECTIVES[def.type]?.stat) continue;
        if (!isDone(player, def, e)) continue;
        if (auto && autoClaim(player, period, def.id)) continue;
        if (!e.n) tellDone(player, def, e);
    }
}

// The sidebar's {quests}: today's daily plus this week's weekly quests done, e.g. "3/5". "none"
// while quests are off or nothing was rolled, so a {?} line hides.
export function questCounter(player) {
    if (!questSettings().enabled) return "none";
    let done = 0;
    let total = 0;
    for (const period of ["daily", "weekly"]) {
        for (const r of questList(player, period)) {
            total++;
            if (r.done || r.e.c) done++;
        }
    }
    return total ? `${done}/${total}` : "none";
}

// What a screen shows: [{ def, e, progress, done }] for "daily" | "weekly" | "once".
export function questList(player, period) {
    const s = questState(player);
    const entries = period === "once" ? Object.values(s.o) : (s[SLOT[period]]?.q ?? []);
    const out = [];
    for (const e of entries) {
        const def = getTemplate(e.i);
        if (!def || def.enabled === false || def.period !== period) continue;
        const progress = progressOf(player, def, e);
        out.push({ def, e, progress: Math.min(progress, def.target), done: progress >= def.target });
    }
    return out;
}

function findEntry(player, period, id) {
    const s = questState(player);
    if (period === "once") return s.o[id];
    return s[SLOT[period]]?.q?.find((x) => x.i === id);
}

export function claimQuest(player, period, id) {
    const cfg = questSettings();
    if (!cfg.enabled) return { ok: false, error: "Quests are turned off on this server." };
    refreshQuests(player, now(), cfg);
    const e = findEntry(player, period, id);
    const def = getTemplate(id);
    if (!e || !def || def.enabled === false || def.period !== period) return { ok: false, error: "That quest is no longer available." };
    if (e.c) return { ok: false, error: "You already claimed that quest." };
    if (!isDone(player, def, e)) return { ok: false, error: "That quest is not finished yet." };
    e.c = 1;
    flushState(player); // recorded before anything is handed out
    payRewards(player, def.rewards);
    return { ok: true, def };
}

// Every finished, unclaimed quest in one go; returns the templates that were paid.
export function claimAll(player) {
    const paid = [];
    for (const period of ["daily", "weekly", "once"]) {
        for (const row of questList(player, period)) {
            if (!row.done || row.e.c) continue;
            const r = claimQuest(player, period, row.def.id);
            if (r.ok) paid.push(r.def);
        }
    }
    return paid;
}

// An event-counted objective moved (a block broken, a mob killed...).
export function countQuestEvent(player, type, id, amount = 1) {
    let changed = false;
    const finished = [];
    for (const [period, e] of heldQuests(questState(player))) {
        if (!e || e.c) continue;
        const def = getTemplate(e.i);
        if (!def || def.type !== type || def.enabled === false || !matches(def, id)) continue;
        const before = e.p ?? 0;
        if (before >= def.target) continue;
        e.p = before + amount;
        changed = true;
        if (e.p >= def.target) finished.push([period, def, e]);
    }
    if (changed) markDirty(player);
    const auto = questSettings().autoClaim !== false;
    for (const [period, def, e] of finished) {
        if (!auto || !autoClaim(player, period, def.id)) tellDone(player, def, e);
    }
}

// koth/hills.js - King of the Hill: capture, contest, payouts and the event schedule.
//
// One pass a second (index.js). For every hill the eligible players inside it are grouped by team
// (a player with no team is a group of one):
//   no group        -> an unfinished capture is dropped
//   one group       -> the holder: the payout clock runs; anyone else: the capture clock runs, and
//                      reaching the hill's capture time makes them the holder
//   two or more     -> contested: BOTH clocks stop and nobody is paid until one group is left
// "Holder must stay" (default on): a holder with nobody on the hill loses it at once. Off: the hill
// stays theirs until someone else captures it - but they are still only PAID while standing on it,
// so a hill can never pay an account that is AFK somewhere else.
//
// Holders are saved (they survive a restart); capture progress and the payout countdown are not.
import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { fmtMoney, getMoney, withMoneyReason } from "../core/money.js";
import { describeRewards, giveRewards } from "../core/rewards.js";
import { addStat } from "../core/stats.js";
import { floorVec } from "../core/util.js";
import { now } from "../server/common.js";
import { getTeam } from "../social/teams.js";
import { actionBar, canPlayHill, sampleLook } from "./activity.js";
import { captureSecondsOf, clock, getEvent, inBox, kothCfg, listHills, payoutSecondsOf, save, setEvent } from "./store.js";

export const KOTH_PREFIX = "§6§l[KOTH]§r ";
const CONTEST_MSG_TICKS = 600; // "contested" broadcast at most every 30s per hill
const CAPTURE_MSG_TICKS = 200; // "captured" broadcast at most every 10s per hill
const MINUTE = 60000;

// hill.id -> { capKey, capName, progress, payLeft, contested, present: Map(playerId -> tick), msg* }
const runtime = new Map();

function rtOf(hill) {
    let rt = runtime.get(hill.id);
    if (!rt) {
        rt = { capKey: undefined, capName: "", progress: 0, payLeft: payoutSecondsOf(hill), contested: false, present: new Map(), msgContest: -1e9, msgCapture: -1e9 };
        runtime.set(hill.id, rt);
    }
    return rt;
}

export function forgetHill(id) {
    runtime.delete(id);
}

// A team is one side: teammates share a capture and never contest each other.
export function groupOf(player) {
    const t = getTeam(player);
    if (t) return { key: `t:${t.id}`, kind: "team", id: t.id, name: t.name };
    return { key: `p:${player.id}`, kind: "player", id: player.id, name: player.name };
}

function whoText(group) {
    return group.kind === "team" ? `Team ${group.name}` : group.name;
}

// --- schedule -------------------------------------------------------------------------------------

export function scheduleActive() {
    if (kothCfg().mode !== "event") return true;
    const e = getEvent();
    return !!e && e.ends > now();
}

export function eventSecondsLeft() {
    const e = getEvent();
    return e ? Math.max(0, Math.ceil((e.ends - now()) / 1000)) : 0;
}

export function clearHolders() {
    for (const hill of listHills()) hill.holder = undefined;
    runtime.clear();
    save();
}

export function resetHolder(hill) {
    hill.holder = undefined;
    runtime.delete(hill.id);
    save();
}

/** Start a timed KOTH event (schedule "event" only). @returns {{ok: boolean, error?: string, minutes?: number}} */
export function startKothEvent(minutes, by = "admin") {
    const c = kothCfg();
    if (c.mode !== "event") {
        return { ok: false, error: 'King of the Hill is always on. Set its schedule to "Only during events" first (Admin > Classes & PvP > King of the Hill > KOTH Settings).' };
    }
    const hills = listHills();
    if (!hills.length) return { ok: false, error: "There are no hills yet - make one first." };
    const mins = Math.floor(Number(minutes ?? c.eventMinutes));
    if (!Number.isFinite(mins) || mins < 1 || mins > 1440) return { ok: false, error: "Minutes must be a whole number from 1 to 1440." };
    clearHolders();
    setEvent({ ends: now() + mins * MINUTE, by });
    world.sendMessage(`${KOTH_PREFIX}§eKing of the Hill§7 is live for §f${mins}m§7! Hold §6${hills.map((h) => h.name).join("§7, §6")}§7 to get paid.`);
    return { ok: true, minutes: mins };
}

export function stopKothEvent() {
    if (!getEvent()) return { ok: false, error: "No King of the Hill event is running." };
    const kings = listHills()
        .filter((h) => h.holder)
        .map((h) => `§6${h.name}§7: §e${h.holder.name}`);
    setEvent(undefined);
    clearHolders();
    world.sendMessage(`${KOTH_PREFIX}§7King of the Hill is over.${kings.length ? ` Final kings - ${kings.join("§7, ")}` : ""}`);
    return { ok: true };
}

// Switching the schedule starts everyone from scratch: an "always" holder must not carry into an
// event, and a running event must not keep counting after the owner went back to "always".
export function setScheduleMode(mode) {
    const next = mode === "event" ? "event" : "always";
    if (kothCfg().mode === next) return false;
    if (getEvent()) setEvent(undefined);
    clearHolders();
    return true;
}

// --- the pass -------------------------------------------------------------------------------------

/** One second of King of the Hill. `players` = world.getAllPlayers(), read once by the caller. */
export function tickHills(tick, players) {
    const e = getEvent();
    if (e && e.ends <= now()) stopKothEvent();
    for (const p of players) sampleLook(p, tick);
    const cfg = kothCfg();
    const active = scheduleActive();
    const idle = Math.max(0, Math.floor(Number(cfg.idleSeconds) || 0));
    for (const hill of listHills()) {
        try {
            tickHill(hill, tick, players, active, cfg, idle);
        } catch (err) {
            warnThrottled(`koth.hill ${hill.id}`, err);
        }
    }
}

function occupants(hill, tick, players, idle) {
    const groups = new Map(); // group key -> { group, players }
    for (const p of players) {
        if (!inBox(hill, p.dimension.id, floorVec(p.location))) continue;
        if (!canPlayHill(p, tick, idle)) continue;
        const g = groupOf(p);
        const entry = groups.get(g.key) ?? { group: g, players: [] };
        entry.players.push(p);
        groups.set(g.key, entry);
    }
    return groups;
}

// Who has been on the hill since when; a team's payout goes to its longest-standing members first.
function trackPresence(rt, groups, tick) {
    const here = new Set();
    for (const e of groups.values()) {
        for (const p of e.players) {
            here.add(p.id);
            if (!rt.present.has(p.id)) rt.present.set(p.id, tick);
        }
    }
    for (const id of [...rt.present.keys()]) if (!here.has(id)) rt.present.delete(id);
}

function tickHill(hill, tick, players, active, cfg, idle) {
    const rt = rtOf(hill);
    if (!active) {
        rt.capKey = undefined;
        rt.progress = 0;
        rt.contested = false;
        rt.present.clear();
        return;
    }
    const groups = occupants(hill, tick, players, idle);
    trackPresence(rt, groups, tick);
    if (hill.holder && hill.mustStay !== false && !groups.has(hill.holder.key)) loseHill(hill, rt, players);
    if (groups.size >= 2) return contest(hill, rt, groups, tick, cfg);
    rt.contested = false;
    if (!groups.size) {
        rt.capKey = undefined;
        rt.progress = 0;
        return;
    }
    const [entry] = groups.values();
    if (hill.holder?.key === entry.group.key) {
        rt.capKey = undefined;
        rt.progress = 0;
        return holdStep(hill, rt, entry, cfg);
    }
    if (rt.capKey !== entry.group.key) {
        rt.capKey = entry.group.key;
        rt.capName = whoText(entry.group);
        rt.progress = 0;
    }
    rt.progress += 1;
    const need = captureSecondsOf(hill);
    if (rt.progress >= need) return capture(hill, rt, entry, tick, cfg);
    for (const p of entry.players) actionBar(p, `§eCapturing §6${hill.name}§e: §f${rt.progress}/${need}s`);
}

function contest(hill, rt, groups, tick, cfg) {
    if (!rt.contested) {
        rt.contested = true;
        if (cfg.announce && tick - rt.msgContest >= CONTEST_MSG_TICKS) {
            rt.msgContest = tick;
            world.sendMessage(`${KOTH_PREFIX}§6${hill.name}§c is contested!`);
        }
    }
    for (const e of groups.values()) for (const p of e.players) actionBar(p, `§c${hill.name} is contested! §7Nobody is paid until one side is left.`);
}

function capture(hill, rt, entry, tick, cfg) {
    const prev = hill.holder;
    hill.holder = { ...entry.group };
    save();
    rt.capKey = undefined;
    rt.progress = 0;
    rt.payLeft = payoutSecondsOf(hill);
    if (cfg.announce && tick - rt.msgCapture >= CAPTURE_MSG_TICKS) {
        rt.msgCapture = tick;
        world.sendMessage(`${KOTH_PREFIX}§e${whoText(entry.group)}§7 captured §6${hill.name}§7${prev ? ` from §f${prev.name}` : ""}!`);
    }
    for (const p of entry.players) {
        actionBar(p, `§aYou hold §6${hill.name}§a!`);
        p.sendMessage(`${KOTH_PREFIX}§aYou hold ${hill.name}. Stay on it: rewards every ${payoutSecondsOf(hill)}s.`);
    }
}

function loseHill(hill, rt, players) {
    const gone = hill.holder;
    hill.holder = undefined;
    save();
    rt.payLeft = payoutSecondsOf(hill);
    for (const p of players) {
        if (groupOf(p).key === gone.key) p.sendMessage(`${KOTH_PREFIX}§cYou left §6${hill.name}§c - it is up for grabs.`);
    }
}

function holdStep(hill, rt, entry, cfg) {
    const interval = payoutSecondsOf(hill);
    rt.payLeft = Math.min(rt.payLeft, interval) - 1; // an admin may have shortened the interval
    if (rt.payLeft <= 0) {
        rt.payLeft = interval;
        payout(hill, rt, entry, cfg);
    }
    for (const p of entry.players) actionBar(p, `§6King of ${hill.name}§7 - next reward in §f${clock(rt.payLeft)}`);
}

// A solo holder is paid once. A team is paid per member on the hill, up to teamPaidMax: without a
// limit, one person with a team of alt accounts would multiply every payout.
function payout(hill, rt, entry, cfg) {
    const max = entry.group.kind === "team" ? Math.max(1, Math.floor(Number(cfg.teamPaidMax) || 1)) : 1;
    const paid = [...entry.players].sort((a, b) => (rt.present.get(a.id) ?? 0) - (rt.present.get(b.id) ?? 0)).slice(0, max);
    for (const p of paid) payPlayer(hill, p);
    return paid;
}

function payPlayer(hill, p) {
    const before = getMoney(p);
    withMoneyReason("koth", () => giveRewards(p, hill.rewards));
    const gained = getMoney(p) - before;
    addStat(p, "kothpaid", 1);
    const extras = (hill.rewards ?? []).filter((r) => r?.type !== "money" && r?.type !== "balancepercent");
    const parts = [];
    if (gained > 0) parts.push(`§a+${fmtMoney(gained)}`);
    if (extras.length) parts.push(describeRewards(extras));
    p.sendMessage(`${KOTH_PREFIX}§7${hill.name}: ${parts.join("§7, ") || "§8nothing (the reward list is empty)"}`);
}

// --- what other files show --------------------------------------------------------------------------

export function payLeftOf(hill) {
    return Math.min(runtime.get(hill.id)?.payLeft ?? payoutSecondsOf(hill), payoutSecondsOf(hill));
}

export function isContested(hill) {
    return runtime.get(hill.id)?.contested === true;
}

export function labelText(hill) {
    const rt = runtime.get(hill.id);
    const lines = [`§6§l${hill.name}§r`, hill.holder ? `§7King: §e${hill.holder.name}` : "§7Uncaptured"];
    if (!scheduleActive()) lines.push("§8Opens with the next KOTH event");
    else if (rt?.contested) lines.push("§cContested!");
    else if (rt?.capKey && rt.progress > 0) lines.push(`§eCapturing: §f${rt.capName} ${rt.progress}/${captureSecondsOf(hill)}s`);
    else if (hill.holder) lines.push(`§7Next reward in §f${clock(payLeftOf(hill))}`);
    else lines.push(`§7Stand here ${captureSecondsOf(hill)}s to capture`);
    return lines.join("\n");
}

// {koth} = the first hill's holder, {kothtime} = time to its next payout (both "none" when idle).
export function kothHud() {
    const hill = listHills()[0];
    if (!hill?.holder || !scheduleActive()) return { koth: "none", kothtime: "none" };
    return { koth: hill.holder.name, kothtime: clock(payLeftOf(hill)) };
}

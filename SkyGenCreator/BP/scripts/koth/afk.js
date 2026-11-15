// koth/afk.js - AFK zones: stand inside one for the whole interval (default 5 minutes) and get the
// AFK reward list. Money in that list is multiplied by the player's prestige ("rebirth") level:
// x(1 + perLevel * level), never above maxMult - so with the defaults rebirth 3 gets x2.5. Bonus
// tiers add whole extra reward lists from a prestige level up (e.g. "Rebirth 3+").
//
// On top of that list, every payout rolls one "lucky" prize whose odds grow with the player's power
// score (rank, rebirth, gens) - see afk_power.js. /afk (afk_cmd.js) is the way there.
//
// Leaving the zone resets that player's timer. A payout is also never sooner than one full interval
// after the player's last one (lastPaid, kept across a relog for the server session), so leaving and
// coming back, relogging or hopping between zones can never pay faster than the interval.
// Being idle is the point here, so the KOTH idle flag (activity.js) is NOT consulted, and world/antiidle.js's view nudge - it turns the player's view on
// the spot and never moves them - cannot take anyone out of a zone or reset a timer.
import { system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { fmtMoney, getMoney, withMoneyReason } from "../core/money.js";
import { describeRewards, giveRewards } from "../core/rewards.js";
import { addStat } from "../core/stats.js";
import { floorMoney, floorVec } from "../core/util.js";
import { clockParts, now } from "../server/common.js";
import { prestigeLevel } from "../server/prestige.js";
import { actionBar, canEarn } from "./activity.js";
import { rollAfkPrize } from "./afk_power.js";
import { AFK_DEFAULTS, afkCfg, clock, inBox, listAfkZones, secs } from "./store.js";

export const AFK_PREFIX = "§b§l[AFK]§r ";
export const AFK_INTERVAL_LIMITS = [30, 3600];

const timers = new Map(); // player.id -> { zoneId, left (seconds), time (seconds in the zone) }
const lastPaid = new Map(); // player.id -> system.currentTick of their last AFK payout (not cleared on leave)

export function afkIntervalSeconds(cfg = afkCfg()) {
    return secs(cfg.intervalSeconds, AFK_DEFAULTS.intervalSeconds, AFK_INTERVAL_LIMITS[0], AFK_INTERVAL_LIMITS[1]);
}

export function afkMultiplier(level, cfg = afkCfg()) {
    const per = Math.max(0, Number(cfg.perLevel) || 0);
    const cap = Math.max(1, Number(cfg.maxMult) || 1);
    return Math.min(cap, 1 + per * Math.max(0, Math.floor(level) || 0));
}

export function multText(m) {
    return `x${Math.round(m * 100) / 100}`;
}

export function afkZoneAt(player) {
    const pos = floorVec(player.location);
    const dimId = player.dimension.id;
    return listAfkZones().find((z) => inBox(z, dimId, pos));
}

// Money rewards scale with the multiplier; everything else (items, keys, commands) is given as is -
// the bonus tiers are how an admin scales those.
export function scaledRewards(list, mult) {
    return (list ?? []).map((r) => (r?.type === "money" ? { ...r, amount: floorMoney((Number(r.amount) || 0) * mult) || 0 } : r)); // down to the cent
}

export function unlockedTiers(level, cfg = afkCfg()) {
    return cfg.tiers.filter((t) => level >= t.level);
}

/** The exact list one AFK payout gives this player right now. */
export function afkRewardsFor(player, cfg = afkCfg()) {
    const level = prestigeLevel(player);
    const mult = afkMultiplier(level, cfg);
    const list = scaledRewards(cfg.rewards, mult);
    for (const t of unlockedTiers(level, cfg)) list.push(...t.rewards);
    return { level, mult, list };
}

// --- the daily limit (0 = none) ------------------------------------------------------------------

function todayKey() {
    return clockParts(now()).key;
}

export function afkPaidToday(player) {
    const d = getPlayerData(player, "afkday", undefined);
    return d && d.d === todayKey() ? Math.max(0, Math.floor(Number(d.n) || 0)) : 0;
}

function countToday(player) {
    setPlayerData(player, "afkday", { d: todayKey(), n: afkPaidToday(player) + 1 });
}

/** /reset (koth/reset.js): today's AFK reward count and any AFK-zone countdown. */
export function forgetAfk(player) {
    timers.delete(player.id);
    lastPaid.delete(player.id);
    setPlayerData(player, "afkday", undefined);
}

// --- paying --------------------------------------------------------------------------------------

export function payAfk(player, cfg = afkCfg()) {
    const cap = Math.max(0, Math.floor(Number(cfg.dailyCap) || 0));
    if (cap > 0 && afkPaidToday(player) >= cap) {
        player.sendMessage(`${AFK_PREFIX}§7You have had all ${cap} AFK rewards for today. Come back tomorrow!`);
        return false;
    }
    const { level, mult, list } = afkRewardsFor(player, cfg);
    const before = getMoney(player);
    let lucky;
    withMoneyReason("afk", () => {
        giveRewards(player, list);
        lucky = rollAfkPrize(player, cfg);
    });
    const total = Math.max(0, getMoney(player) - before);
    const luckyMoney = (lucky?.given ?? []).reduce((s, r) => s + (r.type === "money" ? Number(r.amount) || 0 : 0), 0);
    const gained = Math.max(0, total - luckyMoney);
    countToday(player);
    addStat(player, "afkpaid", 1);
    if (total) addStat(player, "afkmoney", total);
    lastPaid.set(player.id, system.currentTick);
    const extras = list.filter((r) => r?.type !== "money" && r?.type !== "balancepercent");
    const parts = [];
    if (gained) parts.push(`§a+${fmtMoney(gained)}`);
    if (extras.length) parts.push(describeRewards(extras));
    const bonus = level > 0 ? ` §7(Rebirth ${level}: ${multText(mult)} money)` : "";
    player.sendMessage(`${AFK_PREFIX}§7AFK reward: ${parts.join("§7, ") || "§7nothing (the reward list is empty)"}${bonus}`);
    if (lucky) player.sendMessage(`${AFK_PREFIX}§7Lucky roll §f(power ${lucky.score})§7: ${lucky.text}`);
    return true;
}

function stepPlayer(p, cfg, interval) {
    const zone = afkZoneAt(p);
    let t = timers.get(p.id);
    if (!zone || !canEarn(p)) {
        if (t) {
            timers.delete(p.id);
            if (!zone) actionBar(p, "§7You left the AFK zone - the AFK timer was reset");
        }
        return;
    }
    if (!t || t.zoneId !== zone.id) {
        t = { zoneId: zone.id, left: interval, time: t?.time ?? 0 }; // a zone hop keeps the AFK time, not the countdown
        timers.set(p.id, t);
    }
    t.time++;
    t.left = Math.min(t.left, interval) - 1; // an admin may have shortened the interval
    if (t.left <= 0) {
        const since = lastPaid.get(p.id);
        const wait = since === undefined ? 0 : Math.ceil((since + interval * 20 - system.currentTick) / 20);
        if (wait > 0) {
            t.left = wait; // paid less than one interval ago (a relog or zone hop): not yet
        } else {
            t.left = interval;
            payAfk(p, cfg);
        }
    }
    actionBar(p, `§bAFK reward in §f${clock(t.left)}§7 | AFK time §f${clock(t.time)}`);
}

/** One second of AFK zones. `players` = world.getAllPlayers(), read once by the caller. */
export function tickAfk(players) {
    if (!listAfkZones().length && !timers.size) return;
    const cfg = afkCfg();
    const interval = afkIntervalSeconds(cfg);
    for (const p of players) {
        try {
            stepPlayer(p, cfg, interval);
        } catch (e) {
            warnThrottled("koth.afk.player", e);
        }
    }
}

export function afkSecondsLeft(player) {
    return timers.get(player.id)?.left;
}

/** Seconds this player has been in AFK zones without leaving, or undefined outside one. */
export function afkSecondsIn(player) {
    return timers.get(player.id)?.time;
}

// {afktime}: time to this player's next AFK reward while they stand in a zone, {afkfor}: how long they
// have been AFK there - each "none" outside a zone.
export function afkHud(player) {
    const left = afkSecondsLeft(player);
    const time = afkSecondsIn(player);
    return { afktime: left === undefined ? "none" : clock(left), afkfor: time === undefined ? "none" : clock(time) };
}

world.afterEvents.playerLeave.subscribe((ev) => timers.delete(ev.playerId));

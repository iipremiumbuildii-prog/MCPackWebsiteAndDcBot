// koth/afk.js - AFK zones: stand inside one for the whole interval (default 5 minutes) and get the
// AFK reward list. Money in that list is multiplied by the player's prestige ("rebirth") level:
// x(1 + perLevel * level), never above maxMult - so with the defaults rebirth 3 gets x2.5. Bonus
// tiers add whole extra reward lists from a prestige level up (e.g. "Rebirth 3+").
//
// Leaving the zone resets that player's timer. Being idle is the point here, so the KOTH idle flag
// (activity.js) is NOT consulted, and world/antiidle.js's view nudge - it turns the player's view on
// the spot and never moves them - cannot take anyone out of a zone or reset a timer.
import { world } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { fmtMoney, getMoney, withMoneyReason } from "../core/money.js";
import { describeRewards, giveRewards } from "../core/rewards.js";
import { addStat } from "../core/stats.js";
import { floorMoney, floorVec } from "../core/util.js";
import { clockParts, now } from "../server/common.js";
import { prestigeLevel } from "../server/prestige.js";
import { actionBar, canEarn } from "./activity.js";
import { AFK_DEFAULTS, afkCfg, clock, inBox, listAfkZones, secs } from "./store.js";

export const AFK_PREFIX = "§b§l[AFK]§r ";
export const AFK_INTERVAL_LIMITS = [30, 3600];

const timers = new Map(); // player.id -> { zoneId, left (seconds) }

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
    withMoneyReason("afk", () => giveRewards(player, list));
    const gained = Math.max(0, getMoney(player) - before);
    countToday(player);
    addStat(player, "afkpaid", 1);
    if (gained) addStat(player, "afkmoney", gained);
    const extras = list.filter((r) => r?.type !== "money" && r?.type !== "balancepercent");
    const parts = [];
    if (gained) parts.push(`§a+${fmtMoney(gained)}`);
    if (extras.length) parts.push(describeRewards(extras));
    const bonus = level > 0 ? ` §7(Rebirth ${level}: ${multText(mult)} money)` : "";
    player.sendMessage(`${AFK_PREFIX}§7AFK reward: ${parts.join("§7, ") || "§8nothing (the reward list is empty)"}${bonus}`);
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
        t = { zoneId: zone.id, left: interval };
        timers.set(p.id, t);
    }
    t.left = Math.min(t.left, interval) - 1; // an admin may have shortened the interval
    if (t.left <= 0) {
        t.left = interval;
        payAfk(p, cfg);
    }
    actionBar(p, `§bAFK reward in §f${clock(t.left)}`);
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

// {afktime}: time to this player's next AFK reward while they stand in a zone, else "none".
export function afkHud(player) {
    const left = afkSecondsLeft(player);
    return { afktime: left === undefined ? "none" : clock(left) };
}

world.afterEvents.playerLeave.subscribe((ev) => timers.delete(ev.playerId));

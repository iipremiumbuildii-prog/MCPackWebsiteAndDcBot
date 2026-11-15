// social/daily.js — a once-per-24h claim. The money part is unchanged from v1.1 (base + bonus per
// streak day, capped; the streak resets after 48h idle), and on top of it come a 7-day reward track,
// a weekly bonus for every 7 days in a row, and an optional streak freeze (missed days forgiven).
//
// Per player (same key and shape as v1.1, so streaks stored by older worlds carry on):
//   "daily" = { last: <ms of the last claim>, streak: <days in a row> }
import { Store, getPlayerData, setPlayerData } from "../core/db.js";
import { addMoney, fmtMoney } from "../core/money.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { describeRewards } from "../core/rewards.js";
import { editRewards } from "../core/rewards_ui.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { clamp, duration, parseAmount, roundMoney } from "../core/util.js";
import { DAY_MS, now } from "../quests/clock.js";
import { payRewards } from "../quests/pay.js";

export const TRACK_DAYS = 7;
const ICON = "textures/items/cake";
const money = (amount) => ({ type: "money", amount });
const item = (typeId, amount) => ({ type: "item", item: { typeId, amount } });
const copy = (v) => JSON.parse(JSON.stringify(v));

// Extra rewards per day of the 7-day track, given on top of the streak money.
export const DEFAULT_TRACK = [
    [item("minecraft:bread", 16)],
    [money(250)],
    [item("minecraft:iron_ingot", 8)],
    [money(500)],
    [item("minecraft:diamond", 3)],
    [money(1000)],
    [{ type: "egg", gen: "coal", amount: 1 }, money(2500)],
];
export const DEFAULT_WEEKLY_BONUS = [money(5000)];

const store = new Store("social_daily_settings", () => ({ enabled: true, base: 100, bonus: 20, cap: 2000 }));

// Worlds from before the track existed stored only the money fields; the rest is filled in here.
// freezeDays defaults to 0 so an existing world keeps exactly the old 48h streak rule.
export function dailySettings() {
    const s = store.data;
    if (!Array.isArray(s.track)) s.track = copy(DEFAULT_TRACK);
    while (s.track.length < TRACK_DAYS) s.track.push([]);
    if (!Array.isArray(s.weekly)) s.weekly = copy(DEFAULT_WEEKLY_BONUS);
    if (!Number.isFinite(s.freezeDays)) s.freezeDays = 0;
    return s;
}
export function saveDailySettings() {
    store.save();
}

function state(player) {
    return getPlayerData(player, "daily", { last: 0, streak: 0 });
}

export function timeUntilReady(player) {
    return Math.max(0, DAY_MS - (now() - state(player).last));
}

export function currentStreak(player) {
    return state(player).streak;
}

/** /reset (social/reset.js): no streak and nothing claimed - the next claim is day 1 again. */
export function resetDaily(player) {
    setPlayerData(player, "daily", undefined);
}

// Day 1-7 of the track for a given streak.
export function trackDay(streak) {
    return ((Math.max(1, streak) - 1) % TRACK_DAYS) + 1;
}

export function moneyFor(streak, cfg = dailySettings()) {
    return roundMoney(Math.min(cfg.cap, cfg.base + cfg.bonus * streak)); // base/bonus may have cents
}

// What a claim at time t would do to the streak.
function streakAt(s, t, cfg) {
    const elapsed = t - s.last;
    const keep = DAY_MS * (2 + Math.max(0, cfg.freezeDays));
    if (!s.last || elapsed > keep) return { streak: 1, froze: false, lost: !!s.last && s.streak > 1 };
    return { streak: s.streak + 1, froze: elapsed > DAY_MS * 2, lost: false };
}

// Everything a claim at this streak hands out, money first (for display).
function rewardsFor(streak, cfg) {
    const list = [money(moneyFor(streak, cfg)), ...(cfg.track[trackDay(streak) - 1] ?? [])];
    if (streak % TRACK_DAYS === 0) list.push(...cfg.weekly);
    return list;
}

export function claimDaily(player) {
    const cfg = dailySettings();
    if (!cfg.enabled) return { ok: false, error: "Daily rewards are disabled." };
    const s = state(player);
    const t = now();
    const elapsed = t - s.last;
    if (elapsed < DAY_MS) return { ok: false, error: "not_ready", wait: DAY_MS - elapsed };
    const { streak, froze } = streakAt(s, t, cfg);
    const reward = moneyFor(streak, cfg);
    const day = trackDay(streak);
    const dayRewards = cfg.track[day - 1] ?? [];
    const weekly = streak % TRACK_DAYS === 0;
    const extras = [...dayRewards, ...(weekly ? cfg.weekly : [])];
    setPlayerData(player, "daily", { last: t, streak }); // recorded before anything is handed out
    addMoney(player, reward, false);
    if (extras.length) payRewards(player, extras);
    if (froze) info(player, "§bStreak freeze: you missed a day but kept your streak.");
    if (dayRewards.length) info(player, `Day ${day} reward: ${describeRewards(dayRewards)}`);
    if (weekly && cfg.weekly.length) info(player, `§67 days in a row! Weekly bonus: ${describeRewards(cfg.weekly)}`);
    return { ok: true, reward, streak, day, froze, weekly, extras };
}

// ---------------------------------------------------------------------------------------------
// GUI
// ---------------------------------------------------------------------------------------------

function trackText(cfg, nextDay) {
    const lines = [];
    for (let d = 1; d <= TRACK_DAYS; d++) {
        const mark = d < nextDay ? "§a[x]" : d === nextDay ? "§e[>]" : "§8[ ]";
        const list = cfg.track[d - 1] ?? [];
        lines.push(`${mark} §fDay ${d}§7: ${list.length ? describeRewards(list) : "§8streak money only"}`);
    }
    return lines.join("\n");
}

export function openDaily(player, back) {
    const cfg = dailySettings();
    const s = state(player);
    const t = now();
    const wait = Math.max(0, DAY_MS - (t - s.last));
    const next = streakAt(s, t + wait, cfg); // the claim that is ready now, or the next one
    const after = next.streak + 1; // one day after that
    const bonusIn = next.streak % TRACK_DAYS === 0 ? 1 : TRACK_DAYS + 1 - (next.streak % TRACK_DAYS);
    const lines = [];
    if (!cfg.enabled) lines.push("§cDaily rewards are turned off on this server.\n");
    lines.push(`§7Streak: §f${s.streak} day${s.streak === 1 ? "" : "s"} in a row`);
    if (next.lost) lines.push("§cYou missed too many days - your streak starts again at Day 1.");
    else if (next.froze) lines.push("§bYou missed a day, but a streak freeze will keep your streak.");
    if (wait > 0) {
        lines.push(`§7Next reward in §f${duration(Math.ceil(wait / 1000))}§7.`);
        lines.push(`§6Tomorrow §7(Day ${trackDay(next.streak)}): ${describeRewards(rewardsFor(next.streak, cfg))}`);
        lines.push(`§6The day after §7(Day ${trackDay(after)}): ${describeRewards(rewardsFor(after, cfg))}`);
    } else {
        lines.push("§aYour reward is ready!");
        lines.push(`§6Today §7(Day ${trackDay(next.streak)}): ${describeRewards(rewardsFor(next.streak, cfg))}`);
        lines.push(`§6Tomorrow §7(Day ${trackDay(after)}): ${describeRewards(rewardsFor(after, cfg))}`);
    }
    if (cfg.weekly.length) {
        const when = bonusIn === 1 ? "with the next claim" : `in ${bonusIn} claims`;
        lines.push(`§6Weekly bonus §7(7 days in a row, ${when}): ${describeRewards(cfg.weekly)}`);
    }
    if (cfg.freezeDays > 0) lines.push(`§bStreak freeze: up to ${cfg.freezeDays} missed day${cfg.freezeDays === 1 ? "" : "s"} forgiven.`);
    lines.push("", "§l7-day track", trackText(cfg, trackDay(next.streak)));
    return menu(player, {
        title: "Daily Reward",
        body: lines.join("\n"),
        buttons: [
            cfg.enabled &&
                wait <= 0 && {
                    text: "§a§lClaim",
                    icon: ICON,
                    run: () => {
                        const r = claimDaily(player);
                        if (!r.ok) err(player, r.error === "not_ready" ? "Not ready yet - look again." : r.error);
                        else ok(player, `Claimed ${fmtMoney(r.reward)} (streak ${r.streak}).`);
                        return openDaily(player, back);
                    },
                },
        ],
        back,
    });
}
export const dailyPlayerMenu = { text: "Daily Reward", icon: ICON, group: "economy", open: openDaily };

// --- admin ---------------------------------------------------------------------------------------

function adminOnly(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

function editList(player, title, read, write, back) {
    return editRewards(player, {
        title,
        rewards: read,
        withChance: false,
        save: (list) => {
            write(list);
            saveDailySettings();
        },
        back: () => back(),
    });
}

function openDailyAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const cfg = dailySettings();
    const again = () => openDailyAdmin(player, back);
    const count = (list) => (list.length ? `${list.length} reward${list.length === 1 ? "" : "s"}` : "streak money only");
    return menu(player, {
        title: "Daily Reward",
        body:
            `§7Every claim pays §f${fmtMoney(cfg.base)}§7 + §f${fmtMoney(cfg.bonus)}§7 per streak day (at most §f${fmtMoney(cfg.cap)}§7), ` +
            `plus that day's track rewards, plus the weekly bonus on every 7th day in a row.\n` +
            `§7Streak freeze: §f${cfg.freezeDays ? `${cfg.freezeDays} missed day(s) forgiven` : "off"}§7. Status: ${cfg.enabled ? "§aon" : "§coff"}`,
        buttons: [
            { text: "Money, streak and freeze", icon: "textures/ui/settings_glyph_color_2x", run: adminOnly(player, () => openMoneySettings(player, again)) },
            ...cfg.track.slice(0, TRACK_DAYS).map((list, i) => ({
                text: `§lDay ${i + 1}§r\n§8${count(list)}`,
                icon: ICON,
                run: adminOnly(player, () =>
                    editList(player, `Daily reward: Day ${i + 1}`, () => dailySettings().track[i] ?? [], (l) => (dailySettings().track[i] = l), again),
                ),
            })),
            {
                text: `§lWeekly bonus§r §8(7 days)\n§8${count(cfg.weekly)}`,
                icon: ICON,
                run: adminOnly(player, () => editList(player, "Weekly bonus", () => dailySettings().weekly, (l) => (dailySettings().weekly = l), again)),
            },
        ],
        back,
    });
}

async function openMoneySettings(player, back) {
    const s = dailySettings();
    const res = await modal(player, {
        title: "Daily Reward Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Daily reward enabled", value: s.enabled },
            { key: "base", type: "text", label: "Base reward", value: String(s.base) },
            { key: "bonus", type: "text", label: "Bonus per streak day", value: String(s.bonus) },
            { key: "cap", type: "text", label: "Max money per claim (cap)", value: String(s.cap) },
            {
                key: "freezeDays",
                type: "slider",
                label: "Streak freeze: missed days that do not break a streak (0 = off, the classic 48h rule)",
                min: 0,
                max: 7,
                value: s.freezeDays,
            },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const base = parseAmount(res.base);
    const bonus = parseAmount(res.bonus);
    const cap = parseAmount(res.cap);
    if (![base, bonus, cap].every((n) => Number.isFinite(n) && n >= 0)) {
        err(player, "Base, bonus and cap must all be numbers.");
        return back();
    }
    s.enabled = !!res.enabled;
    s.base = base;
    s.bonus = bonus;
    s.cap = cap;
    s.freezeDays = clamp(Math.floor(Number(res.freezeDays) || 0), 0, 7);
    saveDailySettings();
    ok(player, "Daily reward settings saved.");
    return back();
}
export const dailyAdminMenu = { text: "Daily Reward", icon: ICON, open: openDailyAdmin };

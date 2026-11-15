// quests/ui_player.js - what players see: quests, one-time quests, achievements, redeem a code.
import { describeRewards } from "../core/rewards.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { achievementValue, achievements } from "./achievements.js";
import { nextReset, now } from "./clock.js";
import { OBJECTIVES, fmtAmount, goalText, questSettings } from "./defs.js";
import { claimAll, claimQuest, questList, refreshQuests } from "./progress.js";
import { lockedFor, redeemCode } from "./redeem.js";
import { questState } from "./state.js";

export const ICONS = {
    quests: "textures/ui/icon_book_writable",
    achievements: "textures/ui/permissions_op_crown",
    redeem: "textures/items/name_tag",
    claim: "textures/ui/confirm",
};

// A text progress bar: §a|||||§8|||||||||||||||
export function bar(cur, target, width = 20) {
    const filled = target > 0 ? Math.max(0, Math.min(width, Math.floor((cur / target) * width))) : width;
    return `§a${"|".repeat(filled)}§8${"|".repeat(width - filled)}`;
}

function progressLine(type, cur, target) {
    return `  ${bar(cur, target)} §f${fmtAmount(type, cur)}§7/§f${fmtAmount(type, target)}`;
}

function row(r) {
    if (r.e.c) return `§a[Claimed] §7${r.def.name}`;
    const head = r.done ? `§a[Done] §f${r.def.name}` : `§e> §f${r.def.name}`;
    return [
        `${head} §8- ${goalText(r.def)}`,
        progressLine(r.def.type, r.progress, r.def.target),
        `  §7Reward: ${describeRewards(r.def.rewards)}`,
    ].join("\n");
}

function section(title, rows, empty) {
    return `${title}\n${rows.length ? rows.map(row).join("\n") : `§8${empty}`}`;
}

function resetIn(period, t, cfg) {
    return duration(Math.ceil((nextReset(period, t, cfg) - t) / 1000));
}

function doClaim(player, period, id, again) {
    const r = claimQuest(player, period, id);
    if (r.ok) ok(player, `Claimed §f${r.def.name}§a: ${describeRewards(r.def.rewards)}`);
    else err(player, r.error);
    return again();
}

function doClaimAll(player, again) {
    const paid = claimAll(player);
    if (paid.length) ok(player, `Claimed ${paid.length} quest${paid.length === 1 ? "" : "s"}: ${paid.map((d) => d.name).join(", ")}.`);
    else err(player, "There is nothing to claim.");
    return again();
}

const claimButton = (player, period, r, again) => ({
    text: `§a§lClaim§r §f${r.def.name}`,
    icon: ICONS.claim,
    run: () => doClaim(player, period, r.def.id, again),
});

export function openQuests(player, back) {
    const cfg = questSettings();
    if (!cfg.enabled) {
        return menu(player, {
            title: "Quests",
            body: "§7Quests are turned off on this server.",
            buttons: [{ text: "§lAchievements", icon: ICONS.achievements, run: () => openAchievements(player, back) }],
            back,
        });
    }
    const t = now();
    refreshQuests(player, t, cfg);
    const again = () => openQuests(player, back);
    const daily = questList(player, "daily");
    const weekly = questList(player, "weekly");
    const once = questList(player, "once");
    const ready = (r) => r.done && !r.e.c;
    const readyCount = [...daily, ...weekly, ...once].filter(ready).length;
    const onceOpen = once.filter((r) => !r.e.c);
    const onceReady = once.filter(ready).length;
    const s = questState(player);
    const achTotal = achievements().filter((d) => d.enabled !== false).length;
    const body = [
        section(`§6§lDaily§r §8- new quests in ${resetIn("daily", t, cfg)}`, daily, "No daily quests right now."),
        section(`§6§lWeekly§r §8- new quests in ${resetIn("weekly", t, cfg)}`, weekly, "No weekly quests right now."),
    ].join("\n\n");
    return menu(player, {
        title: "Quests",
        body,
        buttons: [
            readyCount > 1 && { text: `§a§lClaim all§r §8(${readyCount})`, icon: ICONS.claim, run: () => doClaimAll(player, again) },
            ...daily.filter(ready).map((r) => claimButton(player, "daily", r, again)),
            ...weekly.filter(ready).map((r) => claimButton(player, "weekly", r, again)),
            {
                text: `§lOne-time quests§r\n§8${onceOpen.length} open${onceReady ? `, §a${onceReady} ready` : ""}`,
                icon: ICONS.quests,
                run: () => openOnceQuests(player, again),
            },
            {
                text: `§lAchievements§r\n§8${s.a.filter((id) => achievements().some((d) => d.id === id)).length}/${achTotal} unlocked`,
                icon: ICONS.achievements,
                run: () => openAchievements(player, again),
            },
            { text: "Redeem a code", icon: ICONS.redeem, run: () => openRedeem(player, again) },
        ],
        back,
    });
}

export function openOnceQuests(player, back) {
    refreshQuests(player);
    const again = () => openOnceQuests(player, back);
    // unfinished first, then finished-but-unclaimed, then claimed
    const rank = (r) => (r.e.c ? 2 : r.done ? 0 : 1);
    const rows = questList(player, "once").sort((x, y) => rank(x) - rank(y));
    return menu(player, {
        title: "One-time Quests",
        body: rows.length ? `§7Each of these can be done once.\n\n${rows.map(row).join("\n")}` : "§8There are no one-time quests right now.",
        buttons: rows.filter((r) => r.done && !r.e.c).map((r) => claimButton(player, "once", r, again)),
        back,
    });
}

export function openAchievements(player, back) {
    const cfg = questSettings();
    if (!cfg.achievements) {
        return menu(player, { title: "Achievements", body: "§7Achievements are turned off on this server.", buttons: [], back });
    }
    const s = questState(player);
    const list = achievements().filter((d) => d.enabled !== false && OBJECTIVES[d.type]);
    const earned = list.filter((d) => s.a.includes(d.id));
    const next = list
        .filter((d) => !s.a.includes(d.id))
        .map((def) => ({ def, v: Math.min(def.target, achievementValue(player, def, s)) }))
        .sort((x, y) => y.v / y.def.target - x.v / x.def.target);
    const nextText = next.map(({ def, v }) =>
        [`§e> §f${def.name} §8- ${goalText(def)}`, progressLine(def.type, v, def.target), `  §7Reward: ${describeRewards(def.rewards)}`].join("\n"),
    );
    const earnedText = earned.map((def) => `§a[x] §f${def.name} §8- ${goalText(def)}`);
    return menu(player, {
        title: "Achievements",
        body: [
            `§7Unlocked §f${earned.length}§7 of §f${list.length}§7.`,
            `§6§lNext§r\n${nextText.length ? nextText.join("\n") : "§8You have unlocked every achievement!"}`,
            `§6§lUnlocked§r\n${earnedText.length ? earnedText.join("\n") : "§8None yet."}`,
        ].join("\n\n"),
        buttons: [],
        back,
    });
}

export function reportRedeem(player, r) {
    if (r.ok) ok(player, `Code §f${r.code.code.toUpperCase()}§a redeemed: ${describeRewards(r.code.rewards)}`);
    else err(player, r.error);
}

export async function openRedeem(player, back) {
    if (lockedFor(player) > 0) {
        reportRedeem(player, redeemCode(player, "")); // says how long the lockout has left
        return back?.();
    }
    const res = await modal(player, {
        title: "Redeem a Code",
        submit: "Redeem",
        fields: [{ key: "code", type: "text", label: "Type the code (capitals do not matter).", placeholder: "SUMMER" }],
    });
    if (!res) return back?.();
    if (!res.code) err(player, "Type a code first.");
    else reportRedeem(player, redeemCode(player, res.code));
    return back?.();
}

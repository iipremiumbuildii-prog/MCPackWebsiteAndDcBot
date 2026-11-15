// classes/quests_ui.js - the Class Quests and Bounties screens CORE's class menu opens.
// Button lines stay within 24 visible characters (core/ui.js BUTTON_LINE_MAX).
import { menu } from "../core/ui.js";
import { commas, duration } from "../core/util.js";
import { BOUNTY_SLOTS, bountyView, questView } from "./quests_logic.js";
import { actLabel, goalText, progressLine, rewardText, unlocksFor } from "./quests_text.js";

const ICONS = {
    quests: "textures/ui/icon_book_writable",
    done: "textures/items/book_enchanted",
    bounties: "textures/ui/timer",
};

const NO_CLASS =
    "§7You have not joined a class yet.\n\n§fAncient Shrines§7 are hidden around the world. Find one, interact with it, and its path - and its story - becomes yours.";

function noClass(player, title, back) {
    return menu(player, { title, body: NO_CLASS, buttons: [], back, closeText: back ? undefined : "Close" });
}

function story(text) {
    return text ? `§7§o${text}§r` : "";
}

function currentQuestText(v) {
    const { pos, def, bag } = v;
    const list = pos.act.quests ?? [];
    const unlocks = unlocksFor(pos.quest, pos.a, pos.last);
    const lines = [`${def.color ?? "§6"}§l${pos.act.name ?? actLabel(pos.a)}§r §7(${actLabel(pos.a)} of ${v.acts.length})`];
    if (pos.act.story) lines.push(story(pos.act.story));
    lines.push("", `§e> §f§l${pos.quest.name ?? "?"}§r §7(quest ${pos.q + 1} of ${list.length})`);
    if (pos.quest.story) lines.push(story(pos.quest.story));
    lines.push(
        "",
        `§7Goal: §f${goalText(pos.quest.objective)}`,
        progressLine(pos.quest.objective, bag.p),
        `§7Reward: ${rewardText(pos.quest.reward, unlocks)}`,
    );
    return lines.join("\n");
}

function finishedText(v) {
    return [
        `${v.def.color ?? "§6"}§lQuestline complete§r`,
        `§7Every act of the §f${v.def.name}§7 story is done. You carry the title §f${v.def.title ?? ""}§7.`,
        "",
        "§7Your daily bounties keep coming - they pay money, class XP and a short perk.",
    ].join("\n");
}

/** CORE's class menu: the current act and quest with its story, progress and reward. */
export function openClassQuests(player, back) {
    const v = questView(player);
    if (!v) return noClass(player, "Class Quests", back);
    const again = () => openClassQuests(player, back);
    const total = v.acts.reduce((n, act) => n + (Array.isArray(act?.quests) ? act.quests.length : 0), 0);
    const body = [`§7Story progress: §f${v.done.length}§7/§f${total}§7 quests`, "", v.pos.done ? finishedText(v) : currentQuestText(v)].join("\n");
    const b = bountyView(player);
    const bountiesDone = b ? b.rows.filter((r) => r.b.c).length : 0;
    return menu(player, {
        title: `${v.def.name} Quests`,
        body,
        buttons: [
            v.done.length && {
                text: `§lCompleted§r\n§8${commas(v.done.length)} quest${v.done.length === 1 ? "" : "s"}`,
                icon: ICONS.done,
                run: () => openCompletedQuests(player, again),
            },
            {
                text: `§lBounties§r\n§8${bountiesDone}/${b?.rows.length ?? BOUNTY_SLOTS} done today`,
                icon: ICONS.bounties,
                run: () => openClassBounties(player, again),
            },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
}

/** Every finished quest, act by act, with its story - the part of the tale already told. */
export function openCompletedQuests(player, back) {
    const v = questView(player);
    if (!v) return noClass(player, "Completed Quests", back);
    const parts = [];
    let act = -1;
    for (const d of v.done) {
        if (d.a !== act) {
            act = d.a;
            parts.push(`${parts.length ? "\n" : ""}${v.def.color ?? "§6"}§l${d.act.name ?? actLabel(d.a)}§r`);
        }
        parts.push(`§a[Done] §f${d.quest.name ?? "?"} §7- ${goalText(d.quest.objective)}`);
        if (d.quest.story) parts.push(story(d.quest.story));
    }
    return menu(player, {
        title: "Completed Quests",
        body: parts.length ? parts.join("\n") : "§7No quests finished yet - your story is just starting.",
        buttons: [],
        back,
        closeText: back ? undefined : "Close",
    });
}

function bountyRow(r) {
    if (r.b.c) return `§a[Done] §f${r.def.name ?? "?"} §7- ${goalText(r.def.objective)}`;
    return [
        `§e> §f${r.def.name ?? "?"} §7- ${goalText(r.def.objective)}`,
        progressLine(r.def.objective, r.b.p),
        `  §7Reward: ${rewardText(r.def.reward)}`,
    ].join("\n");
}

/** CORE's class menu: today's three bounties, their progress and rewards, and when they re-roll. */
export function openClassBounties(player, back) {
    const v = bountyView(player);
    if (!v) return noClass(player, "Class Bounties", back);
    const again = () => openClassBounties(player, back);
    const done = v.rows.filter((r) => r.b.c).length;
    const body = [
        `§6§lToday's bounties§r §7- new ones in §f${duration(v.left)}`,
        `§7Done today: §f${done}/${v.rows.length}§7   All time: §f${commas(Number(v.bag.n) || 0)}`,
        "",
        v.rows.length ? v.rows.map(bountyRow).join("\n\n") : "§7This class has no bounties.",
        "",
        "§7Each bounty pays once a day. Finishing one also counts for a bounty quest.",
    ].join("\n");
    return menu(player, {
        title: `${v.def.name} Bounties`,
        body,
        buttons: [{ text: "§lRefresh", icon: "textures/ui/refresh", run: again }],
        back,
        closeText: back ? undefined : "Close",
    });
}

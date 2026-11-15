// quests/admin_quests.js - the admin hub (quests, achievements, codes) and the quest pool editor.
import { requireAdmin } from "../core/perm.js";
import { editRewards } from "../core/rewards_ui.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { clamp } from "../core/util.js";
import { ADMIN_ICONS as I, adminOnly, detailsForm, summaryOf } from "./admin_form.js";
import { openAchievementAdmin, openCodeAdmin } from "./admin_more.js";
import { achievements } from "./achievements.js";
import { WEEKDAYS, clockText, now } from "./clock.js";
import {
    OBJECTIVES,
    PERIOD_LABEL,
    QUEST_TYPES,
    addTemplate,
    deleteTemplate,
    getTemplate,
    goalText,
    questSettings,
    questTemplates,
    restoreDefaultQuests,
    saveQuestSettings,
    setTemplateRewards,
    updateTemplate,
} from "./defs.js";
import { listCodes } from "./redeem.js";

const pad = (n) => (n < 10 ? `0${n}` : String(n));

export function openQuestAdmin(player, back) {
    if (!requireAdmin(player)) return undefined;
    const cfg = questSettings();
    const list = questTemplates();
    const count = (p) => list.filter((d) => d.period === p).length;
    const again = () => openQuestAdmin(player, back);
    return menu(player, {
        title: "Quests & Rewards",
        body:
            `§7Quests are ${cfg.enabled ? "§aon" : "§coff"}§7: each player gets §f${cfg.dailyCount}§7 daily and §f${cfg.weeklyCount}§7 weekly ` +
            `quests, new ones at §f${pad(cfg.resetHour)}:00§7 server time (weekly on §f${WEEKDAYS[cfg.weeklyDay] ?? "?"}§7).\n` +
            `§7Server time now: §f${clockText(now())}`,
        buttons: [
            { text: `§lDaily quests§r\n§8${count("daily")} in the pool`, icon: I.quests, run: adminOnly(player, () => openPool(player, "daily", again)) },
            { text: `§lWeekly quests§r\n§8${count("weekly")} in the pool`, icon: I.quests, run: adminOnly(player, () => openPool(player, "weekly", again)) },
            { text: `§lOne-time quests§r\n§8${count("once")} quests`, icon: I.quests, run: adminOnly(player, () => openPool(player, "once", again)) },
            { text: "§2+ New quest", icon: I.add, run: adminOnly(player, () => newQuest(player, again)) },
            { text: "Quest settings", icon: I.settings, run: adminOnly(player, () => openQuestSettings(player, again)) },
            { text: `§lAchievements§r\n§8${achievements().length} milestones`, icon: I.achievements, run: adminOnly(player, () => openAchievementAdmin(player, again)) },
            { text: `§lRedeem codes§r\n§8${listCodes().length} codes`, icon: I.codes, run: adminOnly(player, () => openCodeAdmin(player, again)) },
            { text: "Restore default quests", icon: I.restore, run: adminOnly(player, () => restoreQuests(player, again)) },
        ],
        back,
    });
}

function restoreQuests(player, back) {
    const n = restoreDefaultQuests();
    if (n) ok(player, `Put back ${n} default quest${n === 1 ? "" : "s"}.`);
    else ok(player, "Every default quest is already there.");
    return back();
}

function openPool(player, period, back) {
    const again = () => openPool(player, period, back);
    const cfg = questSettings();
    const list = questTemplates().filter((d) => d.period === period);
    const each = period === "daily" ? cfg.dailyCount : cfg.weeklyCount;
    const about = period === "once" ? "Every player gets each of these once." : `Each player is dealt §f${each}§7 of these at random.`;
    return menu(player, {
        title: `${PERIOD_LABEL[period]} quests`,
        body: list.length ? `§7${list.length} quest${list.length === 1 ? "" : "s"}. ${about}` : "§7None yet.",
        buttons: [
            ...list.map((d) => ({
                text: `${d.enabled === false ? "§8" : "§f"}${d.name}${d.enabled === false ? " (off)" : ""}§r\n§8${goalText(d)}`,
                run: adminOnly(player, () => openTemplate(player, d.id, again)),
            })),
            { text: "§2+ New quest", icon: I.add, run: adminOnly(player, () => newQuest(player, again)) },
        ],
        back,
    });
}

function rewardsEditor(player, id, back) {
    const def = getTemplate(id);
    if (!def) return back();
    return editRewards(player, {
        title: `Rewards: ${def.name}`,
        rewards: () => getTemplate(id)?.rewards ?? [],
        withChance: false,
        save: (list) => setTemplateRewards(id, list),
        back: () => back(),
    });
}

function openTemplate(player, id, back) {
    const def = getTemplate(id);
    if (!def) {
        err(player, "That quest was deleted.");
        return back();
    }
    const again = () => openTemplate(player, id, back);
    return menu(player, {
        title: def.name,
        body: summaryOf(def, true),
        buttons: [
            { text: "Edit details", icon: I.edit, run: adminOnly(player, () => editTemplate(player, id, again)) },
            { text: `Rewards §8(${def.rewards?.length ?? 0})`, icon: I.rewards, run: adminOnly(player, () => rewardsEditor(player, id, again)) },
            {
                text: def.enabled === false ? "§aEnable" : "Disable",
                run: adminOnly(player, () => {
                    updateTemplate(id, { enabled: def.enabled === false });
                    return again();
                }),
            },
            { text: "§cDelete", icon: I.delete, run: adminOnly(player, () => deleteQuest(player, id, back, again)) },
        ],
        back,
    });
}

async function editTemplate(player, id, back) {
    const def = getTemplate(id);
    if (!def) return back();
    const values = await detailsForm(player, { title: `Edit: ${def.name}`, type: def.type, def, quest: true });
    if (values && updateTemplate(id, values)) ok(player, "Quest saved.");
    return back();
}

async function deleteQuest(player, id, back, again) {
    const def = getTemplate(id);
    if (!def) return back();
    const yes = await confirm(player, "Delete quest", `Delete §f${def.name}§r? Players who have it lose it (unfinished progress is dropped).`, "Delete");
    if (!yes) return again();
    if (!requireAdmin(player)) return undefined;
    deleteTemplate(id);
    ok(player, `Deleted ${def.name}.`);
    return back();
}

function newQuest(player, back) {
    return menu(player, {
        title: "New quest",
        body: "§7What should players do?",
        buttons: QUEST_TYPES.map((type) => ({ text: OBJECTIVES[type].label, run: adminOnly(player, () => createQuest(player, type, back)) })),
        back,
    });
}

async function createQuest(player, type, back) {
    const values = await detailsForm(player, { title: `New quest: ${OBJECTIVES[type].label}`, type, def: undefined, quest: true });
    if (!values) return back();
    const def = addTemplate({ ...values, type, rewards: [] });
    ok(player, `Quest §f${def.name}§a made. Now add its rewards.`);
    return rewardsEditor(player, def.id, () => openTemplate(player, def.id, back));
}

async function openQuestSettings(player, back) {
    const cfg = questSettings();
    const res = await modal(player, {
        title: "Quest Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Quests enabled", value: cfg.enabled },
            { key: "autoClaim", type: "toggle", label: "Auto-claim: pay a quest's reward the moment it is finished", value: cfg.autoClaim !== false },
            { key: "dailyCount", type: "slider", label: "Daily quests per player (from the next reset)", min: 0, max: 10, value: cfg.dailyCount },
            { key: "weeklyCount", type: "slider", label: "Weekly quests per player (from the next reset)", min: 0, max: 10, value: cfg.weeklyCount },
            {
                key: "resetHour",
                type: "slider",
                label: `Reset hour, SERVER clock (Realms: UTC; now ${clockText(now())}). Changing hour or day re-rolls all quests.`,
                min: 0,
                max: 23,
                value: cfg.resetHour,
            },
            { key: "weeklyDay", type: "dropdown", label: "Weekly quests reset on", options: WEEKDAYS, value: cfg.weeklyDay },
            { key: "achievements", type: "toggle", label: "Achievements enabled", value: cfg.achievements },
            { key: "announce", type: "toggle", label: "Announce unlocked achievements in chat", value: cfg.announce },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const int = (v, lo, hi, fb) => (Number.isFinite(Number(v)) ? clamp(Math.floor(Number(v)), lo, hi) : fb);
    saveQuestSettings({
        enabled: !!res.enabled,
        autoClaim: !!res.autoClaim,
        dailyCount: int(res.dailyCount, 0, 10, cfg.dailyCount),
        weeklyCount: int(res.weeklyCount, 0, 10, cfg.weeklyCount),
        resetHour: int(res.resetHour, 0, 23, cfg.resetHour),
        weeklyDay: int(res.weeklyDay, 0, 6, cfg.weeklyDay),
        achievements: !!res.achievements,
        announce: !!res.announce,
    });
    ok(player, "Quest settings saved.");
    return back();
}

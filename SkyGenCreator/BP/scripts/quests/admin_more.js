// quests/admin_more.js - admin screens for achievements and redeem codes.
import { requireAdmin } from "../core/perm.js";
import { describeRewards } from "../core/rewards.js";
import { editRewards } from "../core/rewards_ui.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { commas, duration, parseCount } from "../core/util.js";
import { ADMIN_ICONS as I, adminOnly, detailsForm, summaryOf } from "./admin_form.js";
import {
    achievements,
    addAchievement,
    deleteAchievement,
    getAchievement,
    restoreDefaultAchievements,
    setAchievementRewards,
    updateAchievement,
} from "./achievements.js";
import { DAY_MS, now } from "./clock.js";
import { ACHIEVEMENT_TYPES, OBJECTIVES, goalText } from "./defs.js";
import { codeStatus, createCode, deleteCode, getCode, listCodes, setCodeLimits, setCodeRewards } from "./redeem.js";

// ---------------------------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------------------------

export function openAchievementAdmin(player, back) {
    const again = () => openAchievementAdmin(player, back);
    const list = achievements();
    return menu(player, {
        title: "Achievements",
        body:
            "§7Milestones a player unlocks once, with a reward and a chat announcement. Mined, earned, kills, " +
            "play time and gens count lifetime totals; block, mob and food ones count from when they were made.",
        buttons: [
            { text: "§2+ New achievement", icon: I.add, run: adminOnly(player, () => newAchievement(player, again)) },
            ...list.map((d) => ({
                text: `${d.enabled === false ? "§8" : "§f"}${d.name}${d.enabled === false ? " (off)" : ""}§r\n§8${goalText(d)}`,
                run: adminOnly(player, () => openAchievement(player, d.id, again)),
            })),
            { text: "Restore the defaults", icon: I.restore, run: adminOnly(player, () => restoreAchievements(player, again)) },
        ],
        back,
    });
}

function restoreAchievements(player, back) {
    const n = restoreDefaultAchievements();
    ok(player, n ? `Put back ${n} default achievement${n === 1 ? "" : "s"}.` : "Every default achievement is already there.");
    return back();
}

function achievementRewards(player, id, back) {
    const def = getAchievement(id);
    if (!def) return back();
    return editRewards(player, {
        title: `Rewards: ${def.name}`,
        rewards: () => getAchievement(id)?.rewards ?? [],
        withChance: false,
        save: (list) => setAchievementRewards(id, list),
        back: () => back(),
    });
}

function openAchievement(player, id, back) {
    const def = getAchievement(id);
    if (!def) {
        err(player, "That achievement was deleted.");
        return back();
    }
    const again = () => openAchievement(player, id, back);
    return menu(player, {
        title: def.name,
        body: summaryOf(def, false),
        buttons: [
            { text: "Edit details", icon: I.edit, run: adminOnly(player, () => editAchievement(player, id, again)) },
            { text: `Rewards §8(${def.rewards?.length ?? 0})`, icon: I.rewards, run: adminOnly(player, () => achievementRewards(player, id, again)) },
            {
                text: def.enabled === false ? "§aEnable" : "Disable",
                run: adminOnly(player, () => {
                    updateAchievement(id, { enabled: def.enabled === false });
                    return again();
                }),
            },
            { text: "§cDelete", icon: I.delete, run: adminOnly(player, () => removeAchievement(player, id, back, again)) },
        ],
        back,
    });
}

async function editAchievement(player, id, back) {
    const def = getAchievement(id);
    if (!def) return back();
    const values = await detailsForm(player, { title: `Edit: ${def.name}`, type: def.type, def, quest: false });
    if (values && updateAchievement(id, values)) ok(player, "Achievement saved.");
    return back();
}

async function removeAchievement(player, id, back, again) {
    const def = getAchievement(id);
    if (!def) return back();
    if (!(await confirm(player, "Delete achievement", `Delete §f${def.name}§r?`, "Delete"))) return again();
    if (!requireAdmin(player)) return undefined;
    deleteAchievement(id);
    ok(player, `Deleted ${def.name}.`);
    return back();
}

function newAchievement(player, back) {
    return menu(player, {
        title: "New achievement",
        body: "§7What should players reach?",
        buttons: ACHIEVEMENT_TYPES.map((type) => ({
            text: OBJECTIVES[type].label,
            run: adminOnly(player, () => createAchievement(player, type, back)),
        })),
        back,
    });
}

async function createAchievement(player, type, back) {
    const values = await detailsForm(player, { title: `New achievement: ${OBJECTIVES[type].label}`, type, def: undefined, quest: false });
    if (!values) return back();
    const def = addAchievement({ ...values, type, rewards: [] });
    ok(player, `Achievement §f${def.name}§a made. Now add its rewards.`);
    return achievementRewards(player, def.id, () => openAchievement(player, def.id, back));
}

// ---------------------------------------------------------------------------------------------
// Redeem codes
// ---------------------------------------------------------------------------------------------

function limitsText(c, t) {
    // "12/100 used, 6d 23h left" - short enough for the code's button line
    const uses = c.max > 0 ? `${commas(c.uses)}/${commas(c.max)} used` : `${commas(c.uses)} used`;
    const status = codeStatus(c, t);
    if (status !== "active") return `${uses}, §c${status}`;
    return c.expires ? `${uses}, ${duration(Math.ceil((c.expires - t) / 1000))} left` : `${uses}, never ends`;
}

export function openCodeAdmin(player, back) {
    const again = () => openCodeAdmin(player, back);
    const t = now();
    const list = listCodes();
    return menu(player, {
        title: "Redeem Codes",
        body:
            `§7${list.length} code${list.length === 1 ? "" : "s"}. Players type §f/redeem <code>§7 or use the menu. ` +
            "Each player can use a code once; 5 wrong guesses lock a player out for 10 minutes.",
        buttons: [
            { text: "§2+ New code", icon: I.add, run: adminOnly(player, () => newCode(player, again)) },
            ...list.map((c) => ({
                text: `§l${c.code.toUpperCase()}§r\n§8${limitsText(c, t)}`,
                icon: I.codes,
                run: adminOnly(player, () => openCode(player, c.id, again)),
            })),
        ],
        back,
    });
}

function codeRewards(player, id, back) {
    const c = getCode(id);
    if (!c) return back();
    return editRewards(player, {
        title: `Rewards: ${c.code.toUpperCase()}`,
        rewards: () => getCode(id)?.rewards ?? [],
        withChance: false,
        save: (list) => setCodeRewards(id, list),
        back: () => back(),
    });
}

function limitFields(c) {
    const days = c?.expires ? Math.max(1, Math.ceil((c.expires - now()) / DAY_MS)) : 0;
    return [
        { key: "max", type: "text", label: "Total uses allowed (0 = no limit)", value: String(c?.max ?? 0), placeholder: "100" },
        { key: "days", type: "text", label: "Ends in how many days (0 = never)", value: String(days), placeholder: "7" },
    ];
}

function readLimits(player, res) {
    const max = parseCount(res.max || "0");
    const days = parseCount(res.days || "0");
    if (!Number.isFinite(max) || max < 0) return void err(player, "Total uses must be 0 or more.");
    if (!Number.isFinite(days) || days < 0 || days > 3650) return void err(player, "Days must be from 0 to 3650.");
    return { max, days };
}

async function newCode(player, back) {
    const res = await modal(player, {
        title: "New redeem code",
        fields: [
            { key: "code", type: "text", label: "The code (3-24 letters, digits, - or _; capitals do not matter)", placeholder: "SUMMER" },
            ...limitFields(undefined),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const limits = readLimits(player, res);
    if (!limits) return back();
    const made = createCode(res.code, limits);
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    ok(player, `Code §f${made.code.code.toUpperCase()}§a made. Now add its rewards.`);
    return codeRewards(player, made.code.id, () => openCode(player, made.code.id, back));
}

function openCode(player, id, back) {
    const c = getCode(id);
    if (!c) {
        err(player, "That code was deleted.");
        return back();
    }
    const again = () => openCode(player, id, back);
    return menu(player, {
        title: c.code.toUpperCase(),
        body: [
            `§7Code: §f${c.code.toUpperCase()}`,
            `§7Status: §f${codeStatus(c, now())}`,
            `§7Uses: §f${limitsText(c, now())}`,
            `§7Rewards: ${c.rewards?.length ? describeRewards(c.rewards) : "§cnone yet - players cannot redeem it"}`,
        ].join("\n"),
        buttons: [
            { text: `Rewards §8(${c.rewards?.length ?? 0})`, icon: I.rewards, run: adminOnly(player, () => codeRewards(player, id, again)) },
            { text: "Change limits", icon: I.timer, run: adminOnly(player, () => editLimits(player, id, again)) },
            { text: "§cDelete", icon: I.delete, run: adminOnly(player, () => removeCode(player, id, back, again)) },
        ],
        back,
    });
}

async function editLimits(player, id, back) {
    const c = getCode(id);
    if (!c) return back();
    const res = await modal(player, { title: `Limits: ${c.code.toUpperCase()}`, fields: limitFields(c) });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const limits = readLimits(player, res);
    if (limits && setCodeLimits(id, limits)) ok(player, "Limits saved.");
    return back();
}

async function removeCode(player, id, back, again) {
    const c = getCode(id);
    if (!c) return back();
    if (!(await confirm(player, "Delete code", `Delete §f${c.code.toUpperCase()}§r? It stops working at once.`, "Delete"))) return again();
    if (!requireAdmin(player)) return undefined;
    deleteCode(id);
    ok(player, `Deleted ${c.code.toUpperCase()}.`);
    return back();
}

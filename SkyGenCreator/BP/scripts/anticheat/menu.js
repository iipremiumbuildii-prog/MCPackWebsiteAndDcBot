// anticheat/menu.js - Admin > Players & Staff > Anti-Cheat. The front page (status + global
// settings), one screen per group with every check's on/off state, and each check's own screen
// (on/off, action, punishment and its thresholds - drawn from the check's `settings`, so a check
// file never builds a menu). Recent Flags and Player Lookup live in menu_players.js.
// Every button line fits 24 characters; no §0/§8 reaches form text except through core/ui.js.
import { requireAdmin } from "../core/perm.js";
import { confirm, flow, menu, modal, ok } from "../core/ui.js";
import {
    acCfg,
    alertsOn,
    BASE_LIMITS,
    checkCfg,
    GROUP_NAMES,
    GLOBAL_LIMITS,
    GROUPS,
    listChecks,
    PUNISHES,
    resetCheckCfg,
    setAcCfg,
    setAlertsOn,
    setCheckCfg,
    setTesterMode,
    testerMode,
} from "./core.js";
import { recentFlags } from "./core_log.js";
import { openLookup, openRecentFlags } from "./menu_players.js";

const ICONS = {
    combat: "textures/items/iron_sword",
    movement: "textures/items/feather",
    blocks: "textures/items/diamond_pickaxe",
    items: "textures/blocks/chest_front",
    chat: "textures/items/book_writable",
};
const ACTION_LABELS = ["Block (cancel / set back)", "Alert staff only"];
const PUNISH_LABELS = { none: "None", kick: "Kick", ban: "Temp ban" };
export const BAN_PRESETS = [5, 15, 30, 60, 180, 720, 1440, 4320, 10080];

// Admin-only: re-checked when each button is tapped (a stale form keeps its buttons).
function act(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

function onCount(group) {
    const list = listChecks(group);
    return { on: list.filter((c) => checkCfg(c.id).on).length, all: list.length };
}

export function fmtMinutes(m) {
    if (m % 1440 === 0) return `${m / 1440} d`;
    if (m % 60 === 0) return `${m / 60} h`;
    return `${m} min`;
}

/** The front page. */
export function openAntiCheat(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openAntiCheat(player, back);
    const g = acCfg();
    const total = listChecks();
    const on = total.filter((c) => checkCfg(c.id).on).length;
    const flags = recentFlags(1000).length;
    const body = [
        `§7Anti-Cheat: ${g.enabled ? "§aON" : "§cOFF"}§7   Checks on: §f${on}/${total.length}`,
        `§7Admins: §f${g.exemptAdmins ? "exempt" : "checked"}§7   Test me: ${testerMode(player) ? "§aON" : "§7off"}`,
        `§7Your alerts: ${alertsOn(player) && g.alerts ? "§aON" : "§coff"}§7   Flags kept: §f${flags}`,
        "",
        "§7Each check can block, alert staff, and (only if you turn it on) kick or temp-ban. Creative players (except for Creative Lock) and the §fac:bypass§7 tag are never checked.",
    ].join("\n");
    const groups = GROUPS.filter((gr) => listChecks(gr).length);
    return menu(player, {
        title: "§lAnti-Cheat",
        body,
        buttons: [
            { text: `§lSettings§r\n§8${g.enabled ? "on" : "OFF"}, alerts, Test me`, icon: "textures/ui/settings_glyph_color_2x", run: act(player, () => openGlobal(player, again)) },
            ...groups.map((gr) => {
                const n = onCount(gr);
                return { text: `§l${GROUP_NAMES[gr]}§r\n§8${n.on}/${n.all} checks on`, icon: ICONS[gr], run: act(player, () => openGroup(player, gr, again)) };
            }),
            { text: "§lRecent Flags§r\n§8who failed what", icon: "textures/ui/book_edit_default", run: act(player, () => openRecentFlags(player, again)) },
            { text: "§lPlayer Lookup§r\n§8VL, reset, bypass", icon: "textures/ui/magnifyingGlass", run: act(player, () => openLookup(player, again)) },
        ],
        back,
    });
}

/** Global settings: on/off, exempt admins, alerts, cooldown, log, and the admin's own toggles. */
export async function openGlobal(player, back) {
    const g = acCfg();
    const res = await modal(player, {
        title: "Anti-Cheat Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "§fAnti-Cheat on\n§7Off = no check runs at all.", value: g.enabled },
            { key: "exemptAdmins", type: "toggle", label: "§fExempt admins\n§7Admins are never checked (unless Test me is on).", value: g.exemptAdmins },
            { key: "alerts", type: "toggle", label: "§fAlert staff in chat\n§7[AC] lines to admins and moderators.", value: g.alerts },
            { key: "alertCooldownSec", type: "slider", label: "§fAlert cooldown (seconds)\n§7One alert per player and check in this time.", min: GLOBAL_LIMITS.alertCooldownSec[0], max: GLOBAL_LIMITS.alertCooldownSec[1], value: g.alertCooldownSec },
            { key: "logFlags", type: "toggle", label: "§fKeep a flag log\n§7Recent Flags + the staff log.", value: g.logFlags },
            { key: "mine", type: "toggle", label: "§fMy alerts\n§7Your own [AC] lines.", value: alertsOn(player) },
            { key: "tester", type: "toggle", label: "§fTest me\n§7Check ME like a normal player, to try the checks (play in survival).", value: testerMode(player) },
        ],
        submit: "Save",
    });
    if (!res || !requireAdmin(player)) return back?.();
    const { mine, tester, ...global } = res;
    setAcCfg(global);
    setAlertsOn(player, mine);
    setTesterMode(player, tester);
    ok(player, tester ? "Anti-Cheat settings saved. Test me is ON - the checks now watch you." : "Anti-Cheat settings saved.");
    return back?.();
}

function checkLine(c) {
    const cfg = checkCfg(c.id);
    const first = cfg.on ? `§a${c.name}` : `§c${c.name} §7(off)`;
    const second = cfg.punish === "none" || c.noVl ? cfg.action : `${cfg.action}, ${cfg.punish} at ${cfg.punishAt}`;
    return `${first}\n§8${second}`;
}

/** One group: every check (tap to open), all on / all off. */
export function openGroup(player, group, back) {
    const again = () => openGroup(player, group, back);
    const list = listChecks(group);
    const setAll = (on) =>
        act(player, () => {
            for (const c of list) setCheckCfg(c.id, { on });
            ok(player, `Every ${GROUP_NAMES[group].toLowerCase()} check is now ${on ? "on" : "off"}.`);
            return again();
        });
    return menu(player, {
        title: `${GROUP_NAMES[group]} Checks`,
        body: list.map((c) => `§f${c.name}§7 - ${c.about}`).join("\n"),
        buttons: [
            ...list.map((c) => ({ text: checkLine(c), run: act(player, () => openCheck(player, c.id, again)) })),
            { text: "§aTurn All On", run: setAll(true) },
            { text: "§cTurn All Off", run: setAll(false) },
        ],
        back,
    });
}

function describe(def, cfg) {
    const lines = [
        `§7${def.about}`,
        "",
        `§7Status: ${cfg.on ? "§aON" : "§cOFF"}§7   Action: §f${cfg.action === "block" ? "block" : "alert only"}`,
    ];
    if (def.noVl) lines.push("§7Adds no VL: never kicks or bans.");
    else {
        lines.push(
            `§7Punish: §f${PUNISH_LABELS[cfg.punish]}${cfg.punish === "none" ? "" : `§7 at VL §f${cfg.punishAt}`}${cfg.punish === "ban" ? `§7 for §f${fmtMinutes(cfg.banMinutes)}` : ""}`,
            `§7VL decay: §f${cfg.decay}§7 every 30 s`,
        );
    }
    for (const s of def.settings) {
        const v = cfg[s.key];
        const shown = s.type === "toggle" ? (v ? "on" : "off") : s.type === "dropdown" ? optionLabel(s, v) : v;
        lines.push(`§7${firstLine(s.label)}: §f${shown}`);
    }
    return lines.join("\n");
}

const firstLine = (t) => String(t ?? "").split("\n")[0];
const optValue = (o) => (o && typeof o === "object" ? o.value : o);
const optLabel = (o) => (o && typeof o === "object" ? (o.label ?? String(o.value)) : String(o));
function optionLabel(s, v) {
    const o = (s.options ?? []).find((x) => optValue(x) === v);
    return o === undefined ? String(v) : optLabel(o);
}

/**
 * One check's screen: summary + edit / on-off / defaults, plus the check's own extra screens: a
 * check file may set `screens: [{ text, icon?, open(player, back) }]` on its definition (or on the
 * entry registerCheck returned) for something a settings slider cannot hold, like an item list.
 */
export function openCheck(player, id, back) {
    const def = listChecks().find((c) => c.id === id);
    if (!def) return back?.();
    const again = () => openCheck(player, id, back);
    const cfg = checkCfg(id);
    const extra = (Array.isArray(def.screens) ? def.screens : []).filter((s) => s && typeof s.open === "function");
    return menu(player, {
        title: def.name,
        body: describe(def, cfg),
        buttons: [
            { text: "§lEdit Settings§r\n§8action, punish, limits", icon: "textures/ui/settings_glyph_color_2x", run: act(player, () => editCheck(player, id, again)) },
            ...extra.map((s) => ({ text: s.text, icon: s.icon, run: act(player, () => s.open(player, again)) })),
            {
                text: cfg.on ? "§cTurn Off" : "§aTurn On",
                run: act(player, () => {
                    setCheckCfg(id, { on: !cfg.on });
                    ok(player, `${def.name} is now ${cfg.on ? "off" : "on"}.`);
                    return again();
                }),
            },
            {
                text: "Reset to Defaults",
                run: act(player, async () => {
                    if (await confirm(player, def.name, `Put every setting of ${def.name} back to its default?`, "Reset")) {
                        if (!requireAdmin(player)) return undefined;
                        resetCheckCfg(id);
                        ok(player, `${def.name} is back to its defaults.`);
                    }
                    return again();
                }),
            },
        ],
        back,
    });
}

/** The modal with every value of a check: base fields first, then the check's own settings. */
export function checkFields(def, cfg) {
    const bans = BAN_PRESETS.includes(cfg.banMinutes) ? BAN_PRESETS : [...BAN_PRESETS, cfg.banMinutes].sort((a, b) => a - b);
    /** @type {any[]} */
    const fields = [
        { key: "on", type: "toggle", label: `§7${def.about}\n\n§fCheck on`, value: cfg.on },
        { key: "action", type: "dropdown", label: "§fWhen it fails", options: ACTION_LABELS, value: cfg.action === "block" ? 0 : 1 },
    ];
    // A check that adds no VL has nothing to punish at: those four would only mislead.
    if (!def.noVl) {
        fields.push(
            { key: "punish", type: "dropdown", label: "§fPunishment\n§7Only when the VL below is reached.", options: PUNISHES.map((p) => PUNISH_LABELS[p]), value: PUNISHES.indexOf(cfg.punish) },
            { key: "punishAt", type: "slider", label: "§fPunish at VL", min: BASE_LIMITS.punishAt[0], max: BASE_LIMITS.punishAt[1], value: cfg.punishAt },
            { key: "banMinutes", type: "dropdown", label: "§fTemp ban length", options: bans.map(fmtMinutes), value: bans.indexOf(cfg.banMinutes), __values: bans },
            { key: "decay", type: "slider", label: "§fVL removed every 30 s", min: BASE_LIMITS.decay[0], max: BASE_LIMITS.decay[1], step: 0.5, value: cfg.decay },
        );
    }
    for (const s of def.settings) {
        const v = cfg[s.key];
        if (s.type === "toggle") fields.push({ key: s.key, type: "toggle", label: `§f${s.label}`, value: !!v });
        else if (s.type === "slider") {
            const min = s.min ?? 0;
            const max = s.max ?? Math.max(min + 1, Number(v) || 1);
            fields.push({ key: s.key, type: "slider", label: `§f${s.label}`, min, max, step: s.step ?? 1, value: Math.min(max, Math.max(min, Number(v) || min)) });
        } else if (s.type === "dropdown") {
            const opts = s.options ?? [];
            const at = Math.max(0, opts.findIndex((o) => optValue(o) === v));
            fields.push({ key: s.key, type: "dropdown", label: `§f${s.label}`, options: opts.map(optLabel), value: at, __values: opts.map(optValue) });
        }
    }
    return fields;
}

/** Turn the modal's answers back into a config patch. */
export function patchFrom(fields, res) {
    const patch = {};
    for (const f of fields) {
        const v = res[f.key];
        if (v === undefined) continue;
        if (f.key === "action") patch.action = v === 0 ? "block" : "alert";
        else if (f.key === "punish") patch.punish = PUNISHES[v] ?? "none";
        else if (f.__values) patch[f.key] = f.__values[v];
        else patch[f.key] = v;
    }
    return patch;
}

export async function editCheck(player, id, back) {
    const def = listChecks().find((c) => c.id === id);
    if (!def) return back?.();
    const fields = checkFields(def, checkCfg(id));
    const res = await modal(player, { title: def.name, fields, submit: "Save" });
    if (!res || !requireAdmin(player)) return back?.();
    setCheckCfg(id, patchFrom(fields, res));
    ok(player, `${def.name} saved.`);
    return back?.();
}

/** /ac with no arguments. */
export function openFromCommand(player) {
    flow(player, () => openAntiCheat(player));
}

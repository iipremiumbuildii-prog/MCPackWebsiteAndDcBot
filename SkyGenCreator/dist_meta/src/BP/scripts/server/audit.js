// server/audit.js - economy audit log. Every balance change that goes through core/money.js's
// setMoney() (so addMoney, takeMoney, sales, shop, /pay, /eco, rewards...) is recorded through
// the onMoneyChange hook: who, how much, the new balance, the reason when the caller gave one, and
// when. Kept in one capped Store (oldest entries fall off), with an admin viewer, a "large change"
// alert to online admins and a top-earners-of-the-last-24-hours list.
import { Store } from "../core/db.js";
import { command } from "../core/cmd.js";
import { fmtMoney, onMoneyChange } from "../core/money.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, flow, menu, modal, ok } from "../core/ui.js";
import { clamp, duration, parseAmount, parseCount, roundMoney } from "../core/util.js";
import { now, tellAdmins } from "./common.js";
import { onBankChange } from "../social/bank.js";

export const AUDIT_DEFAULTS = {
    enabled: true,
    max: 500, // entries kept; the oldest go first
    alertAt: 1000000, // one change this big (either way) pings every online admin; 0 = never
};
const DAY_MS = 86400000;
const PAGE = 20;

// e: [[time ms, playerId, playerName, delta, balanceAfter, reason], ...] oldest first. Arrays, not
// objects, because 500 entries of repeated key names would cost a third of the storage.
const store = new Store("server_audit", () => ({ cfg: {}, e: [] }));

export function auditCfg() {
    return { ...AUDIT_DEFAULTS, ...(store.data.cfg ?? {}) };
}

function saveCfg(patch) {
    store.data.cfg = { ...(store.data.cfg ?? {}), ...patch };
    store.save();
}

export function auditEntries() {
    return store.data.e;
}

export function recordChange({ player, before, after, reason }) {
    const c = auditCfg();
    if (!c.enabled) return;
    const delta = roundMoney(after - before); // balances have cents: 12.4 - 12.1 is 0.3, not 0.3000000000000007
    const list = store.data.e;
    list.push([now(), player.id, player.name, delta, after, reason ? String(reason).slice(0, 24) : ""]);
    const max = clamp(Math.floor(Number(c.max) || AUDIT_DEFAULTS.max), 50, 5000);
    if (list.length > max) list.splice(0, list.length - max);
    store.save();
    const alertAt = Number(c.alertAt) || 0;
    if (alertAt > 0 && Math.abs(delta) >= alertAt) {
        tellAdmins(
            `§8[§cEco Alert§8]§r §f${player.name}§7's balance ${delta > 0 ? "§arose" : "§cfell"}§7 by §f${fmtMoney(Math.abs(delta))}` +
                `§7 to §f${fmtMoney(after)}${reason ? ` §8(${reason})` : ""}§7. §8/ecolog ${player.name}`,
        );
    }
}

export function clearAudit() {
    store.data.e = [];
    store.save();
}

// Positive changes summed per player since `sinceMs`: [{ id, name, total }] biggest first.
export function topEarners(sinceMs = now() - DAY_MS, count = 10) {
    const sums = new Map();
    for (const [t, id, name, delta] of store.data.e) {
        if (t < sinceMs || delta <= 0) continue;
        const row = sums.get(id) ?? { id, name, total: 0 };
        row.total += delta;
        row.name = name;
        sums.set(id, row);
    }
    return [...sums.values()].sort((a, b) => b.total - a.total).slice(0, count);
}

export function entriesFor(nameOrId) {
    const key = String(nameOrId ?? "").toLowerCase();
    return store.data.e.filter((e) => e[1] === nameOrId || String(e[2]).toLowerCase() === key);
}

function ago(t) {
    return duration(Math.max(0, (now() - t) / 1000));
}

export function formatEntry(e) {
    const [t, , name, delta, after, reason] = e;
    const sign = delta >= 0 ? "§a+" : "§c-";
    return `§8${ago(t)} ago §f${name} ${sign}${fmtMoney(Math.abs(delta))} §8-> §7${fmtMoney(after)}${reason ? ` §8(${reason})` : ""}`;
}

export function initAudit() {
    onMoneyChange(recordChange);
    // Bank interest is paid into the BANK, so the wallet hook never sees it. Deposits and
    // withdrawals already show up on the wallet side; only interest is new money.
    onBankChange((ev) => {
        if (ev.reason === "interest") recordChange({ ...ev, reason: "bank interest" });
    });
}

// ---------------------------------------------------------------------------------------------
// Viewer
// ---------------------------------------------------------------------------------------------

function listBody(list, page) {
    if (!list.length) return "§7Nothing recorded yet.";
    const newest = [...list].reverse();
    const pages = Math.max(1, Math.ceil(newest.length / PAGE));
    const p = clamp(page, 0, pages - 1);
    const rows = newest.slice(p * PAGE, (p + 1) * PAGE).map(formatEntry);
    return `§7Page ${p + 1}/${pages} - newest first\n\n${rows.join("\n")}`;
}

function openList(player, title, getList, page, back) {
    const list = getList();
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    const again = (p) => () => openList(player, title, getList, p, back);
    return menu(player, {
        title,
        body: listBody(list, page),
        buttons: [page + 1 < pages && { text: "Older >", run: again(page + 1) }, page > 0 && { text: "< Newer", run: again(page - 1) }],
        back,
    });
}

function openByPlayer(player, back) {
    const seen = new Map(); // id -> latest name, newest first
    for (let i = store.data.e.length - 1; i >= 0 && seen.size < 40; i--) {
        const e = store.data.e[i];
        if (!seen.has(e[1])) seen.set(e[1], e[2]);
    }
    const again = () => openByPlayer(player, back);
    return menu(player, {
        title: "Economy Log - Players",
        body: seen.size ? "§7Players with recorded changes, most recent first." : "§7Nothing recorded yet.",
        buttons: [...seen.entries()].map(([id, name]) => ({
            text: name,
            run: () => openList(player, `Log: ${name}`, () => entriesFor(id), 0, again),
        })),
        back,
    });
}

function openTop(player, back) {
    const rows = topEarners();
    const body = rows.length
        ? rows.map((r, i) => `§e#${i + 1} §f${r.name} §a+${fmtMoney(r.total)}`).join("\n")
        : "§7Nobody earned anything in the last 24 hours (or the log does not reach back that far).";
    return menu(player, { title: "Top Earners - 24h", body: `${body}\n\n§8Sum of every increase, including transfers received.`, buttons: [], back });
}

async function openSettings(player, back) {
    const c = auditCfg();
    const res = await modal(player, {
        title: "Economy Log Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Record balance changes", value: c.enabled },
            { key: "max", type: "text", label: "Entries to keep (50 - 5000; the oldest go first)", value: String(c.max) },
            { key: "alertAt", type: "text", label: "Alert online admins about one change of at least (0 = never; 1m, 500k...)", value: String(c.alertAt) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const max = parseCount(res.max); // entries, not money
    const alertAt = parseAmount(res.alertAt);
    if (!Number.isFinite(max) || max < 50 || max > 5000) return err(player, "Entries to keep must be between 50 and 5000.");
    if (!Number.isFinite(alertAt) || alertAt < 0) return err(player, "The alert amount must be 0 or more.");
    saveCfg({ enabled: !!res.enabled, max, alertAt });
    ok(player, "Economy log settings saved.");
    return back();
}

export function openAuditAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openAuditAdmin(player, back);
    const list = store.data.e;
    const c = auditCfg();
    const oldest = list.length ? `§7Oldest entry: §f${ago(list[0][0])} ago` : "§7Nothing recorded yet.";
    return menu(player, {
        title: "Economy Log",
        body:
            `§7Recording: ${c.enabled ? "§aon" : "§coff"}§7 · §f${list.length}§7/${c.max} entries\n${oldest}\n` +
            `§7Large-change alert: §f${c.alertAt > 0 ? fmtMoney(c.alertAt) : "off"}\n\n` +
            "§8Reasons are shown when the paying feature labels them (sales, prestige, events, starting balance).",
        buttons: [
            { text: "Recent changes", icon: "textures/items/paper", run: () => openList(player, "Economy Log", () => store.data.e, 0, again) },
            { text: "By player", icon: "textures/items/name_tag", run: () => openByPlayer(player, again) },
            { text: "Top earners (24h)", icon: "textures/items/emerald", run: () => openTop(player, again) },
            { text: "Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
            {
                text: "§cClear the log",
                run: async () => {
                    if (!(await confirm(player, "Clear the log", "Delete every recorded balance change?", "Clear"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    clearAudit();
                    ok(player, "Economy log cleared.");
                    return again();
                },
            },
        ],
        back,
    });
}

command(
    { name: "ecolog", description: "Economy audit log (optionally for one player)", permission: "admin", params: [{ name: "player", type: "string", optional: true }] },
    (ctx, name) =>
        flow(ctx.player, (p) => (name ? openList(p, `Log: ${name}`, () => entriesFor(name), 0, undefined) : openAuditAdmin(p, undefined))),
);

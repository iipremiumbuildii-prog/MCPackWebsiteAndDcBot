// server/prestige.js - prestige / rebirth. A player on the TOP rank may start over: rank back to the
// first rank, money down to a kept percentage (default 0%), prestige level +1. Each level is a
// permanent sell-multiplier bonus (eco/sell.js source) and a name-tag prefix like "§d[P3]"
// (eco/ranks.js name-tag part), and {prestige} is on the scoreboard.
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { fmtMoney, getMoney, setMoney } from "../core/money.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, flow, menu, modal, ok } from "../core/ui.js";
import { clamp, floorMoney, template } from "../core/util.js";
import { addNameTagPart, applyPrefix, getRank, listRanks, setPlayerRank } from "../eco/ranks.js";
import { addSellMultiplierSource } from "../eco/sell.js";
import { intOr, oneLine } from "./common.js";

export const PRESTIGE_DEFAULTS = {
    enabled: true,
    max: 10, // highest prestige level; 0 = no limit
    bonus: 0.1, // sell multiplier added per level (P3 = x1.3)
    keep: 0, // % of the balance kept when prestiging
    prefix: "§d[P{level}]§r ",
};

const store = new Store("server_prestige", () => ({}));
const cache = new Map(); // player id -> level

export function prestigeCfg() {
    return { ...PRESTIGE_DEFAULTS, ...store.data };
}

function saveCfg(patch) {
    Object.assign(store.data, patch);
    store.save();
}

export function prestigeLevel(player) {
    let n = cache.get(player.id);
    if (n === undefined) {
        const raw = Number(getPlayerData(player, "prestige", 0));
        n = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
        cache.set(player.id, n);
    }
    return n;
}

export function setPrestigeLevel(player, level) {
    const v = Math.max(0, Math.floor(Number(level) || 0));
    setPlayerData(player, "prestige", v);
    cache.set(player.id, v);
    applyPrefix(player);
    return v;
}

export function prestigeMultiplier(player) {
    const lvl = prestigeLevel(player);
    if (!lvl) return 1;
    const b = Number(prestigeCfg().bonus);
    return 1 + (Number.isFinite(b) && b > 0 ? b : 0) * lvl;
}

export function prestigeTag(player) {
    const lvl = prestigeLevel(player);
    return lvl > 0 ? template(prestigeCfg().prefix, { level: String(lvl) }) : "";
}

// { ok: true, next } or { ok: false, error } - the one place that decides who may prestige.
export function prestigeCheck(player) {
    const c = prestigeCfg();
    if (!c.enabled) return { ok: false, error: "Prestige is turned off on this server." };
    const ladder = listRanks();
    if (ladder.length < 2) return { ok: false, error: "The rank ladder needs at least two ranks before anyone can prestige." };
    const top = ladder[ladder.length - 1];
    if (getRank(player).id !== top.id) return { ok: false, error: `Reach ${top.name}§r (the top rank) to prestige.` };
    const max = Math.max(0, Math.floor(Number(c.max) || 0));
    if (max > 0 && prestigeLevel(player) >= max) return { ok: false, error: `You are already at the highest prestige (P${max}).` };
    return { ok: true, next: prestigeLevel(player) + 1 };
}

export function doPrestige(player) {
    const check = prestigeCheck(player);
    if (!check.ok) return check;
    const keepPct = clamp(Number(prestigeCfg().keep) || 0, 0, 100);
    const kept = floorMoney((getMoney(player) * keepPct) / 100); // down to the cent
    setMoney(player, kept, "prestige");
    setPlayerRank(player, listRanks()[0].id);
    const level = setPrestigeLevel(player, check.next);
    world.sendMessage(`§d§l[PRESTIGE]§r §f${player.name}§7 reached §dPrestige ${level}§7!`);
    return { ok: true, level, kept };
}

// --- hooks (top level is fine: these only store a function) ---------------------------------------

addSellMultiplierSource(prestigeMultiplier);
addNameTagPart((player) => {
    const tag = prestigeTag(player);
    return tag ? { before: tag } : undefined;
});

export function initPrestige() {
    world.afterEvents.playerLeave.subscribe((ev) => cache.delete(ev.playerId));
}

// ---------------------------------------------------------------------------------------------
// Player screen
// ---------------------------------------------------------------------------------------------

function fmtMult(n) {
    return `x${Math.round(n * 100) / 100}`;
}

export function openPrestige(player, back) {
    const c = prestigeCfg();
    const lvl = prestigeLevel(player);
    const check = prestigeCheck(player);
    const bonus = Math.max(0, Number(c.bonus) || 0);
    const first = listRanks()[0];
    const body = [
        `§7Your prestige: §d${lvl ? `P${lvl}` : "none yet"}`,
        `§7Prestige sell bonus: §f${fmtMult(1 + bonus * lvl)}`,
        check.ok ? `§7After prestiging: §dP${check.next}§7, sell bonus §f${fmtMult(1 + bonus * check.next)}` : `§c${check.error}`,
        "",
        `§7Prestiging puts you back to §f${first?.name ?? "the first rank"}§7 and your money to §f${c.keep}%§7 ` +
            `(${fmtMoney(floorMoney((getMoney(player) * clamp(Number(c.keep) || 0, 0, 100)) / 100))} of ${fmtMoney(getMoney(player))}). ` +
            "The bonus and the tag are permanent.",
    ].join("\n");
    return menu(player, {
        title: "Prestige",
        body,
        buttons: [
            check.ok && {
                text: `§d§lPrestige to P${check.next}`,
                icon: "textures/items/nether_star",
                run: async () => {
                    const yes = await confirm(
                        player,
                        "Prestige",
                        `Reset your rank to ${first?.name ?? "the first rank"}§r and your money to ${c.keep}% for Prestige ${check.next}?`,
                        "Prestige",
                    );
                    if (!yes) return back?.();
                    const res = doPrestige(player);
                    if (!res.ok) return err(player, res.error);
                    ok(player, `You are now Prestige ${res.level}!`);
                    return back?.();
                },
            },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

async function openSettings(player, back) {
    const c = prestigeCfg();
    const res = await modal(player, {
        title: "Prestige Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Prestige on (unlocked at the top rank)", value: c.enabled },
            { key: "max", type: "slider", label: "Highest prestige level (0 = no limit)", min: 0, max: 100, value: clamp(Number(c.max) || 0, 0, 100) },
            { key: "bonus", type: "text", label: "Sell multiplier added per level (0.1 = +10% each)", value: String(c.bonus) },
            { key: "keep", type: "slider", label: "% of money kept when prestiging", min: 0, max: 100, value: clamp(Number(c.keep) || 0, 0, 100) },
            { key: "prefix", type: "text", label: "Name-tag prefix ({level}; colour codes allowed)", value: c.prefix },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const bonus = parseFloat(String(res.bonus).replace(",", "."));
    if (!Number.isFinite(bonus) || bonus < 0 || bonus > 100) return err(player, "The bonus per level must be between 0 and 100.");
    saveCfg({ enabled: !!res.enabled, max: res.max, bonus, keep: res.keep, prefix: oneLine(res.prefix, 32) || PRESTIGE_DEFAULTS.prefix });
    for (const p of world.getAllPlayers()) applyPrefix(p); // the prefix text may have changed
    ok(player, "Prestige settings saved.");
    return back();
}

async function setFor(player, target, back) {
    const res = await modal(player, {
        title: `${target.name}: Prestige`,
        fields: [{ key: "level", type: "text", label: "Prestige level (0 removes it)", value: String(prestigeLevel(target)) }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const n = intOr(res.level, NaN);
    if (!Number.isFinite(n) || n < 0 || n > 1000) return err(player, "Enter a level from 0 to 1000.");
    if (!target.isValid) return err(player, "That player left.");
    setPrestigeLevel(target, n);
    ok(player, `${target.name} is now P${n}.`);
    return back();
}

export function openPrestigeAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const c = prestigeCfg();
    const again = () => openPrestigeAdmin(player, back);
    const ladder = listRanks();
    const top = ladder[ladder.length - 1];
    return menu(player, {
        title: "Prestige",
        body:
            `§7Status: ${c.enabled ? "§aon" : "§coff"}§7 · unlocked at §f${top?.name ?? "?"}§7 · max §f${c.max > 0 ? `P${c.max}` : "none"}\n` +
            `§7Bonus: §f+${c.bonus}§7 sell multiplier per level · money kept: §f${c.keep}%\n` +
            "§7Players use §f/prestige§7 or the menu (Economy). Scoreboard value: §f{prestige}",
        buttons: [
            { text: "Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
            ...world.getAllPlayers().map((p) => ({ text: `${p.name}\n§8P${prestigeLevel(p)}`, run: () => setFor(player, p, again) })),
        ],
        back,
    });
}

export const prestigePlayerMenu = { text: "Prestige", icon: "textures/items/nether_star", group: "economy", open: openPrestige };

command({ name: "prestige", description: "Prestige: restart from the first rank for a permanent sell bonus" }, (ctx) =>
    flow(ctx.player, (p) => openPrestige(p, undefined)),
);

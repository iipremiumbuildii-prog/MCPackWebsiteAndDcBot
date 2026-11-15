// perkshop/admin.js - Admin > Perk Shop: per-perk settings (on/off, max level, price per level, timed
// passes, allowed ranks), give / remove perks for an online player, and a price table. Every action
// re-checks requireAdmin() at the moment it is tapped (a form drawn before a demotion stays usable).
import { world } from "@minecraft/server";
import { MAX_MONEY, fmtMoney } from "../core/money.js";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { commas, duration, parseAmount } from "../core/util.js";
import { listRanks } from "../eco/ranks.js";
import { cleanPass, ladderTotal, MAX_PASS_HOURS, PERKS, perkCfg, perkDef, resetPerkCfg, roman, setPerkCfg } from "./catalog.js";
import { rankNames } from "./buy.js";
import { syncEffects } from "./effects.js";
import { activePass, ownedLevel, passSecondsLeft, perkSummary, setOwnedLevel, setPass } from "./perks.js";

// What owners keep asking for that the Script API cannot deliver.
export const NOT_POSSIBLE =
    "§lWhat cannot be sold as a perk§r\n" +
    "§7This comes up a lot, but the Script API cannot do it, so it is not in the shop:\n\n" +
    "§f- Flight.§7 Letting a survival player fly needs the mayfly ability, and only Education Edition's /ability command can set it.\n\n" +
    "§7Chat colour and chat tags come from chat ranks (§f/chatrank§7), not from perks.";

function run(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

function perkButton(def) {
    const cfg = perkCfg(def.id);
    const state = cfg.enabled ? "§2on" : "§coff";
    // the cheapest and dearest level: every level's price does not fit on one line
    const prices = cfg.prices.slice(0, cfg.maxLevel).map(fmtMoney);
    const range = prices.length > 1 ? `${prices[0]} - ${prices[prices.length - 1]}` : (prices[0] ?? "");
    return `${def.name} §8(${state}§8)\n§8${range}`;
}

export function openPerkAdmin(player, back) {
    const again = () => openPerkAdmin(player, back);
    return menu(player, {
        title: "Perk Shop",
        body:
            "§7Players buy perks with money in §f/perks§7 (Menu > Gens & Shop > Perk Shop). Tap a perk to change its price, levels, passes or who may buy it.\n" +
            "§8Not possible with the stable API: flight, true no-fall-damage, chat colour - see the last button.",
        buttons: [
            ...PERKS.map((def) => ({ text: perkButton(def), icon: def.icon, run: run(player, () => openPerkSettings(player, def.id, again)) })),
            { text: "§2Give / remove perks\n§8for an online player", icon: "textures/items/paper", run: run(player, () => pickTarget(player, again)) },
            { text: "Price table", icon: "textures/items/paper", run: run(player, () => priceTable(player, again)) },
            { text: "What can't be a perk?", icon: "textures/ui/book_edit_default", run: () => menu(player, { title: "Not possible", body: NOT_POSSIBLE, buttons: [], back: again }) },
        ],
        back,
    });
}

// --- one perk's settings ----------------------------------------------------------------------------

function settingsBody(def, cfg) {
    const prices = cfg.prices.map((p, i) => `§7${roman(i + 1)}: §f${fmtMoney(p)}${i + 1 > cfg.maxLevel ? " §8(not for sale)" : ""}`).join("\n");
    const passes = cfg.passes.length ? cfg.passes.map((p) => `§f${p.hours}h§7 Level ${roman(p.level)} - §f${fmtMoney(p.price)}`).join("\n") : "§8none";
    return (
        `§f${def.about}\n\n` +
        `§7For sale: ${cfg.enabled ? "§ayes" : "§cno - and it stops working for everyone who owns it until you switch it back on"}\n` +
        `§7Levels for sale: §f${cfg.maxLevel}§7 of ${def.max}\n${prices}\n\n` +
        `§7Timed passes:\n${passes}\n\n` +
        `§7Who may buy it: §f${cfg.ranks.length ? rankNames(cfg.ranks) : "every rank"} §8(owners keep a perk if their rank changes)`
    );
}

export function openPerkSettings(player, id, back) {
    const again = () => openPerkSettings(player, id, back);
    const def = perkDef(id);
    const cfg = perkCfg(id);
    return menu(player, {
        title: def.name,
        body: settingsBody(def, cfg),
        buttons: [
            { text: "On/off, levels, prices", icon: "textures/ui/settings_glyph_color_2x", run: run(player, () => editPrices(player, id, again)) },
            { text: "Timed passes", icon: "textures/ui/timer", run: run(player, () => editPasses(player, id, again)) },
            { text: "Who may buy it", icon: "textures/ui/permissions_op_crown", run: run(player, () => editRanks(player, id, again)) },
            { text: "§cReset to defaults", icon: "textures/ui/refresh", run: run(player, () => resetDefaults(player, id, again)) },
        ],
        back,
    });
}

async function editPrices(player, id, back) {
    const def = perkDef(id);
    const cfg = perkCfg(id);
    const res = await modal(player, {
        title: def.name,
        fields: [
            { key: "enabled", type: "toggle", label: "For sale and working", value: cfg.enabled },
            def.max > 1 && { key: "maxLevel", type: "slider", label: "Levels for sale", min: 1, max: def.max, value: cfg.maxLevel },
            ...cfg.prices.map((p, i) => ({ key: `p${i}`, type: "text", label: `Price of ${def.max > 1 ? `Level ${roman(i + 1)}` : "the perk"} (1500, 25k, 2.5m)`, value: String(p) })),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const prices = [];
    for (let i = 0; i < cfg.prices.length; i++) {
        const n = parseAmount(res[`p${i}`]);
        if (!Number.isFinite(n) || n < 0 || n > MAX_MONEY) {
            err(player, `"${res[`p${i}`]}" is not a price. Nothing was changed.`);
            return back();
        }
        prices.push(n);
    }
    setPerkCfg(id, { enabled: !!res.enabled, maxLevel: def.max > 1 ? Math.floor(res.maxLevel) : 1, prices });
    for (const p of world.getAllPlayers()) syncEffects(p); // switching a perk off takes its effects away now
    ok(player, `${def.name} saved.`);
    return back();
}

function editPasses(player, id, back) {
    const again = () => editPasses(player, id, back);
    const def = perkDef(id);
    const cfg = perkCfg(id);
    return menu(player, {
        title: `${def.name} passes`,
        body: "§7A pass gives a level for a number of hours of REAL time (it keeps running while the player is offline). Buying the same pass again adds its hours on top. Tap a pass to delete it.",
        buttons: [
            ...cfg.passes.map((p, i) => ({
                text: `${p.hours}h - Level ${roman(p.level)}\n§8${fmtMoney(p.price)}`,
                run: run(player, () => deletePass(player, id, i, p, again)),
            })),
            { text: "§2Add a pass", icon: "textures/ui/color_plus", run: run(player, () => addPassForm(player, id, again)) },
        ],
        back,
    });
}

async function addPassForm(player, id, back) {
    const def = perkDef(id);
    const res = await modal(player, {
        title: "Add a pass",
        fields: [
            { key: "hours", type: "text", label: `Hours (1-${MAX_PASS_HOURS})`, placeholder: "24" },
            { key: "price", type: "text", label: "Price (1500, 25k, 2.5m)", placeholder: "25000" },
            def.max > 1 && { key: "level", type: "slider", label: "Level it gives", min: 1, max: def.max, value: def.max },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const pass = cleanPass(def, { hours: Number(res.hours), price: parseAmount(res.price), level: res.level ?? 1 });
    if (!pass || String(pass.hours) !== String(res.hours).trim()) {
        err(player, `Hours must be a whole number from 1 to ${MAX_PASS_HOURS} and the price a valid amount.`);
        return back();
    }
    setPerkCfg(id, { passes: [...perkCfg(id).passes, pass] });
    ok(player, `Added a ${pass.hours}h pass for ${fmtMoney(pass.price)}.`);
    return back();
}

async function deletePass(player, id, index, pass, back) {
    if (!(await confirm(player, "Delete pass", `Delete the ${pass.hours}h pass (${fmtMoney(pass.price)})? Passes players already bought keep running.`, "Delete"))) return back();
    if (!requireAdmin(player)) return undefined;
    const list = perkCfg(id).passes;
    const now = list[index];
    if (!now || now.hours !== pass.hours || now.price !== pass.price || now.level !== pass.level) {
        err(player, "The pass list changed while you were looking - look again.");
        return back();
    }
    setPerkCfg(id, { passes: list.filter((_, i) => i !== index) });
    ok(player, "Pass deleted.");
    return back();
}

async function editRanks(player, id, back) {
    const def = perkDef(id);
    const cfg = perkCfg(id);
    const ranks = listRanks();
    const res = await modal(player, {
        title: `${def.name} - ranks`,
        fields: ranks.map((r) => ({ key: r.id, type: "toggle", label: `${r.name} may buy it`, value: cfg.ranks.includes(r.id) })),
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const chosen = ranks.filter((r) => res[r.id]).map((r) => r.id);
    // All ticked means the same as none ticked: everyone. Stored as "everyone" so a new rank added
    // later is not locked out by accident.
    setPerkCfg(id, { ranks: chosen.length === ranks.length ? [] : chosen });
    ok(player, chosen.length && chosen.length < ranks.length ? `${def.name}: only ${rankNames(chosen)} may buy it.` : `${def.name}: every rank may buy it.`);
    return back();
}

async function resetDefaults(player, id, back) {
    const def = perkDef(id);
    if (!(await confirm(player, "Reset", `Put ${def.name}'s price, levels, passes and ranks back to the defaults?`, "Reset"))) return back();
    if (!requireAdmin(player)) return undefined;
    resetPerkCfg(id);
    ok(player, `${def.name} is back to its defaults.`);
    return back();
}

// --- price table ------------------------------------------------------------------------------------

export function priceTableText() {
    return PERKS.map((def) => {
        const cfg = perkCfg(def.id);
        const levels = cfg.prices.slice(0, cfg.maxLevel).map((p, i) => (def.max > 1 ? `${roman(i + 1)} ${fmtMoney(p)}` : fmtMoney(p)));
        const passes = cfg.passes.map((p) => `${p.hours}h${def.max > 1 ? ` ${roman(p.level)}` : ""} ${fmtMoney(p.price)}`);
        const total = def.max > 1 && cfg.maxLevel > 1 ? ` §8(all: ${fmtMoney(ladderTotal(cfg))})` : "";
        return `${cfg.enabled ? "§f" : "§8"}${def.name}${cfg.enabled ? "" : " (off)"}§7: ${levels.join(" · ")}${total}${passes.length ? `\n  §7passes: ${passes.join(" · ")}` : ""}`;
    }).join("\n");
}

function priceTable(player, back) {
    return menu(player, { title: "Perk prices", body: priceTableText(), buttons: [], back });
}

// --- give / remove for a player ---------------------------------------------------------------------

async function pickTarget(player, back) {
    const online = world.getAllPlayers();
    const res = await modal(player, {
        title: "Give / remove perks",
        fields: [{ key: "who", type: "dropdown", label: "Player", options: online.map((p) => p.name) }],
    });
    if (!res) return back();
    const target = online[res.who];
    if (!target?.isValid) {
        err(player, "That player is not online any more.");
        return back();
    }
    return openTarget(player, target, back);
}

function targetBody(target) {
    const d = perkSummary(target);
    const rows = PERKS.map((def) => {
        const owned = d.l[def.id] ?? 0;
        const pass = activePass(target, def.id);
        if (!owned && !pass) return undefined;
        const parts = [];
        if (owned) parts.push(`Level ${roman(owned)}`);
        if (pass) parts.push(`pass ${roman(pass.l)} (${duration(passSecondsLeft(pass))} left)`);
        if (d.off[def.id]) parts.push("§cswitched off");
        return `§f${def.name}§7: ${parts.join(", ")}`;
    }).filter(Boolean);
    return rows.length ? rows.join("\n") : "§7No perks yet.";
}

function openTarget(player, target, back) {
    const again = () => openTarget(player, target, back);
    if (!target.isValid) {
        err(player, "That player is not online any more.");
        return back();
    }
    return menu(player, {
        title: target.name,
        body: targetBody(target),
        buttons: PERKS.map((def) => ({
            text: `${def.name}\n§8owns ${ownedLevel(target, def.id) ? roman(ownedLevel(target, def.id)) : "nothing"}`,
            run: run(player, () => editTargetPerk(player, target, def.id, again)),
        })),
        back,
    });
}

async function editTargetPerk(player, target, id, back) {
    const def = perkDef(id);
    const pass = activePass(target, id);
    const res = await modal(player, {
        title: `${target.name}: ${def.name}`,
        fields: [
            { key: "level", type: "slider", label: "Permanent level (0 = remove)", min: 0, max: def.max, value: ownedLevel(target, id) },
            { key: "hours", type: "text", label: "Timed pass: hours from now (0 = remove the pass, empty = leave it)", placeholder: pass ? String(Math.ceil(passSecondsLeft(pass) / 3600)) : "" },
            def.max > 1 && { key: "passLevel", type: "slider", label: "Pass level", min: 1, max: def.max, value: pass?.l ?? def.max },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    if (!target.isValid) {
        err(player, "That player left - nothing was changed.");
        return back();
    }
    const hoursText = String(res.hours ?? "").trim();
    const hours = Number(hoursText);
    if (hoursText && (!Number.isFinite(hours) || hours < 0 || hours > MAX_PASS_HOURS)) {
        err(player, `Hours must be a number from 0 to ${MAX_PASS_HOURS}. Nothing was changed.`);
        return back();
    }
    setOwnedLevel(target, id, Math.floor(res.level));
    if (hoursText) setPass(target, id, res.passLevel ?? 1, hours);
    syncEffects(target);
    const now = ownedLevel(target, id);
    console.warn(`[SkyGen] ${player.name} set ${target.name}'s ${def.name} to level ${now}${hoursText ? `, pass ${hours}h` : ""}`);
    ok(player, `${target.name}: ${def.name} is now ${now ? `Level ${roman(now)}` : "not owned"}${hoursText ? (hours > 0 ? `, pass ${commas(hours)}h` : ", no pass") : ""}.`);
    if (target !== player) ok(target, `An admin changed your §f${def.name}§a perk. §7(/perks)`);
    return back();
}

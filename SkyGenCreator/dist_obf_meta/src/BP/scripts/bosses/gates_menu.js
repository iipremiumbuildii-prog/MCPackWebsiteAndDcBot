// bosses/gates_menu.js - the GATE MENU a player gets by tapping (interacting with) a boss gate
// (bosses/gates.js subscribes the event). Title: the gate's name. Body: the boss's lore, its health over
// every form, what it drops for THIS player (their own class's dust share + beginner items; classless:
// money - config.js), the admin's challenge cost, the cooldown and the top 3 slayers (slayers.js).
// Buttons: Challenge (+ its status: ready / cooldown / boss already awake / Peaceful / needs the cost),
// Top Slayers (the full top 10), an admin's Gate Settings, and Close.
import { isAdmin } from "../core/perm.js";
import { flow, menu } from "../core/ui.js";
import { fmtMoney, getMoney } from "../core/money.js";
import { commas } from "../core/util.js";
import { classById } from "../classes/data.js";
import { getClassId } from "../classes/state.js";
import { bossConfig } from "./config.js";
import { bossById, MIN_SHARE } from "./data.js";
import { challengeGate, challengeStatus, cooldownLeft, itemCount } from "./gates_challenge.js";
import { gateOfBoss, totalHp } from "./gates_data.js";
import { costOf } from "./gates_store.js";
import { slayerKills, topSlayers } from "./slayers.js";

const CROWN = "textures/ui/permissions_op_crown";

function healthLine(spec) {
    const n = spec.hp.length;
    const total = commas(totalHp(spec));
    return n > 1 ? `§c${total}§7 over ${n} forms (${spec.hp.join(" + ")})` : `§c${total}`;
}

/** What this boss drops for `player`: their own class's dust + beginner items, or money when classless. */
export function dropsLine(player, boss) {
    const cfg = bossConfig(boss.id);
    if (!cfg?.on) return "§cThis boss's drops are switched off right now.";
    const c = classById(getClassId(player));
    const floor = `Under ${Math.round(MIN_SHARE * 100)}% of the damage gets nothing.`;
    if (c) {
        return `${c.color}${c.name} Dust§7 (your share of ${cfg.pool} a fight) and ${c.color}${c.name}§7 beginner items, shared by damage. ${floor}`;
    }
    return `§a${fmtMoney(cfg.money)}§7 shared by damage. ${floor} §eChoose a class in My Class§7 and it drops class dust and gear for you instead.`;
}

function costLine(player, gate, spec) {
    const c = costOf(gate);
    if (c.mode === "money") {
        return c.money > 0 ? `§a${fmtMoney(c.money)}§7 (you have ${fmtMoney(getMoney(player))})` : "§afree";
    }
    return `§f1x ${spec.itemName}§7 (you have ${itemCount(player, spec.item)})`;
}

function slayerLines(bossId, count) {
    const top = topSlayers(bossId, count);
    if (!top.length) return ["§7Nobody yet - be the first!"];
    return top.map((r) => `§f${r.rank}. ${r.name} §7- ${r.kills} ${r.kills === 1 ? "kill" : "kills"}`);
}

/** The gate menu's body text for `player` (tests read it too). */
export function gateMenuBody(player, gate) {
    const spec = gateOfBoss(gate.boss);
    const boss = bossById(gate.boss);
    const c = costOf(gate);
    const lines = [
        `§7${spec.lore}`,
        "",
        `§fHealth: ${healthLine(spec)}`,
        `§fDrops: §7${dropsLine(player, boss)}`,
        `§fChallenge cost: ${costLine(player, gate, spec)}`,
        `§fCooldown: §7${c.cooldown}s between challenges${cooldownLeft(gate) ? ` (§e${cooldownLeft(gate)}s left§7)` : ""}`,
        "",
        `§6Top slayers:`,
        ...slayerLines(boss.id, 3),
    ];
    return lines.join("\n");
}

/** Open a gate's menu (bosses/gates.js on a tap; `gate`: its registry record). */
export function openGateMenu(player, gate, adminOpen) {
    const spec = gateOfBoss(gate?.boss);
    const boss = bossById(gate?.boss);
    if (!spec || !boss) return undefined;
    const again = () => openGateMenu(player, gate, adminOpen);
    const st = challengeStatus(player, gate);
    return menu(player, {
        title: spec.name,
        body: gateMenuBody(player, gate),
        buttons: [
            { text: `Challenge\n${st.line}`, icon: boss.icon, run: () => challengeGate(player, gate) },
            { text: "Top Slayers\n§7the top 10", icon: CROWN, run: () => openTopSlayers(player, gate, again) },
            adminOpen && isAdmin(player) && !gate.untracked && { text: "Gate Settings\n§7admin: cost, remove", icon: "textures/ui/settings_glyph_color_2x", run: () => adminOpen(player, gate, again) },
        ],
        closeText: "Close",
    });
}

/** The full top 10 of a gate's boss, and the player's own count. */
export function openTopSlayers(player, gate, back) {
    const boss = bossById(gate.boss);
    const mine = slayerKills(player, boss.id);
    const rank = topSlayers(boss.id, 1000).find((r) => r.id === player.id)?.rank;
    return menu(player, {
        title: `${boss.name}: Top Slayers`,
        body:
            `§7Counted when the boss falls: every player who is paid for the fight (at least ${Math.round(MIN_SHARE * 100)}% of the damage) gets one kill.\n\n` +
            `${slayerLines(boss.id, 10).join("\n")}\n\n§fYou: §e${mine}§7 ${mine === 1 ? "kill" : "kills"}${rank ? ` (#${rank})` : ""}`,
        buttons: [],
        back,
    });
}

/** Open the gate menu as its own UI flow (a tap on the gate). */
export function showGateMenu(player, gate, adminOpen) {
    flow(player, () => openGateMenu(player, gate, adminOpen));
}

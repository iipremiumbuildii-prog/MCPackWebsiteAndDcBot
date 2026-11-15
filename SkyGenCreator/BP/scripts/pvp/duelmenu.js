// pvp/duelmenu.js — the player-facing Duels screen. Most players are on a phone, so everything
// /duel can do is reachable from here too.
import { world } from "@minecraft/server";
import { fmtMoney } from "../core/money.js";
import { topOf } from "../core/stats.js";
import { menu, modal } from "../core/ui.js";
import { commas } from "../core/util.js";
import { firstFreeArena, listArenas } from "./arenas.js";
import { pvp } from "./config.js";
import { challenge, duelRecord, inDuel, incomingRequest, openRequestForm } from "./duels.js";
import { isVanished } from "../staff/config.js";

export function openDuelsMenu(player, back) {
    const s = pvp();
    const req = incomingRequest(player.id);
    const record = duelRecord(player);
    const arenas = listArenas().length;
    const body = !s.duelsEnabled
        ? "§cDuels are turned off on this server."
        : `§7Your record: §a${record.wins}W §7/ §c${record.losses}L\n` +
          `§7Arenas: §f${arenas}§7 · ${firstFreeArena() ? "§aone is free" : "§call busy"}\n` +
          `§7Max wager: §f${fmtMoney(s.duelMaxWager)}`;
    return menu(player, {
        title: "Duels",
        body,
        buttons: [
            s.duelsEnabled && {
                text: "§aChallenge a player",
                icon: "textures/items/iron_sword",
                run: () => openChallengeList(player, back),
            },
            req && {
                text: `§ePending: ${req.fromName}\n§r§8tap to accept or deny`,
                icon: "textures/ui/confirm",
                run: (p) => openRequestForm(p, req),
            },
            { text: "Top duelists", icon: "textures/ui/permissions_op_crown", run: () => openTopDuelists(player, back) },
        ],
        back,
    });
}

function openChallengeList(player, back) {
    const others = world.getAllPlayers().filter((p) => p.id !== player.id && !isVanished(p));
    return menu(player, {
        title: "Challenge",
        body: others.length ? "§7Pick someone to duel." : "§7Nobody else is online.",
        buttons: others.map((p) => ({
            text: `${p.name}${inDuel(p) ? "\n§r§8already duelling" : ""}`,
            run: () => openWagerForm(player, p, back),
        })),
        back: () => openDuelsMenu(player, back),
    });
}

async function openWagerForm(player, target, back) {
    const res = await modal(player, {
        title: `Duel ${target.name}`,
        fields: [
            {
                key: "wager",
                type: "text",
                label: `Wager §7(blank for none, max ${fmtMoney(pvp().duelMaxWager)})`,
                placeholder: "0",
            },
        ],
    });
    if (!res) return openDuelsMenu(player, back);
    // challenge() re-validates everything, including whether the target is still online.
    challenge(player, target, res.wager);
    return undefined;
}

function openTopDuelists(player, back) {
    const rows = topOf("duelWins", 10);
    const body = rows.length
        ? rows.map((r, i) => `§7${i + 1}. §f${r.name} §8- §a${commas(r.value)}§7 wins`).join("\n")
        : "§7Nobody has won a duel yet.";
    return menu(player, { title: "Top Duelists", body, buttons: [], back: () => openDuelsMenu(player, back) });
}

export const duelsPlayerMenu = { text: "Duels", icon: "textures/items/iron_sword", group: "pvp", open: openDuelsMenu };

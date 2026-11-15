// pvp/admin.js — the PvP section of /admin: arenas, duel settings, bounty settings.
import { fmtMoney } from "../core/money.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { openCombatBasic, openPvpExtrasAdmin } from "../world/combat.js";
import { openArenasAdmin } from "./arenas.js";
import { openBountyAdmin } from "./bounties.js";
import { pvp, setPvp } from "./config.js";

export function openPvpAdmin(player, back) {
    const s = pvp();
    const home = () => openPvpAdmin(player, back);
    return menu(player, {
        title: "PvP & Combat",
        body:
            `§7Duels: §f${s.duelsEnabled ? "on" : "off"}§7 · max wager §f${fmtMoney(s.duelMaxWager)}\n` +
            `§7Bounties: §f${s.bountiesEnabled ? "on" : "off"}§7 · minimum §f${fmtMoney(s.bountyMinimum)}§7 · tax §f${s.bountyTaxPercent}%`,
        buttons: [
            { text: "Combat Rules\n§8kill money, combat tag", icon: "textures/items/iron_sword", run: () => openCombatBasic(player, home) },
            { text: "PvP Extras\n§8steal, cooldowns", icon: "textures/items/apple_golden", run: () => openPvpExtrasAdmin(player, home) },
            { text: "Duel Arenas", icon: "textures/ui/icon_recipe_equipment", run: () => openArenasAdmin(player, home) },
            { text: "Duel Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openDuelSettings(player, home) },
            { text: "Bounty Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openBountySettings(player, home) },
            { text: "Clear a Bounty", icon: "textures/ui/cancel", run: () => openBountyAdmin(player, home) },
        ],
        back,
    });
}

async function openDuelSettings(player, back) {
    const s = pvp();
    const res = await modal(player, {
        title: "Duel Settings",
        fields: [
            { key: "duelsEnabled", type: "toggle", label: "Duels enabled", value: s.duelsEnabled },
            { key: "duelMaxWager", type: "text", label: "Largest wager (e.g. 1m)", value: String(s.duelMaxWager) },
            { key: "duelCountdownSeconds", type: "slider", label: "Countdown before FIGHT (seconds)", min: 1, max: 15, value: s.duelCountdownSeconds },
            { key: "duelRequestSeconds", type: "slider", label: "Request expires after (seconds)", min: 5, max: 120, step: 5, value: s.duelRequestSeconds },
            { key: "duelTimeLimitSeconds", type: "slider", label: "Duel time limit (seconds)", min: 30, max: 900, step: 30, value: s.duelTimeLimitSeconds },
        ],
    });
    if (!res) return back();
    const max = parseAmount(res.duelMaxWager);
    if (!Number.isFinite(max) || max < 0) {
        err(player, "Largest wager must be a number.");
        return openDuelSettings(player, back);
    }
    setPvp("duelsEnabled", res.duelsEnabled);
    setPvp("duelMaxWager", max);
    setPvp("duelCountdownSeconds", res.duelCountdownSeconds);
    setPvp("duelRequestSeconds", res.duelRequestSeconds);
    setPvp("duelTimeLimitSeconds", res.duelTimeLimitSeconds);
    ok(player, "Duel settings saved.");
    return back();
}

async function openBountySettings(player, back) {
    const s = pvp();
    const res = await modal(player, {
        title: "Bounty Settings",
        fields: [
            { key: "bountiesEnabled", type: "toggle", label: "Bounties enabled", value: s.bountiesEnabled },
            { key: "bountyMinimum", type: "text", label: "Smallest bounty a player may place", value: String(s.bountyMinimum) },
            { key: "bountyTaxPercent", type: "slider", label: "Tax kept from a payout (%)", min: 0, max: 100, value: s.bountyTaxPercent },
        ],
    });
    if (!res) return back();
    const min = parseAmount(res.bountyMinimum);
    if (!Number.isFinite(min) || min <= 0) {
        err(player, "The smallest bounty must be a positive number.");
        return openBountySettings(player, back);
    }
    setPvp("bountiesEnabled", res.bountiesEnabled);
    setPvp("bountyMinimum", min);
    setPvp("bountyTaxPercent", res.bountyTaxPercent);
    ok(player, "Bounty settings saved.");
    return back();
}

export const pvpAdminMenu = { id: "pvp", text: "PvP & Combat\n§8duels, bounties, rules", icon: "textures/items/iron_sword", open: openPvpAdmin };

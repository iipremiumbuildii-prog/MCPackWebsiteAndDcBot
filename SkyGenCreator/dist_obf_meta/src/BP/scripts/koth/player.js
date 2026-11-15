// koth/player.js - what players see: "King of the Hill" (menu group PvP) - where the hills are, who
// holds them, what they pay and a teleport to each - and "AFK Rewards" (menu group Economy) - the AFK
// zones and what THIS player's rebirth level makes of the reward.
import { describeRewards } from "../core/rewards.js";
import { fmtMoney } from "../core/money.js";
import { menu } from "../core/ui.js";
import { requestTeleport } from "../world/warps.js";
import { afkIntervalSeconds, afkRewardsFor, afkSecondsLeft, multText, unlockedTiers } from "./afk.js";
import { destOf, whereText } from "./area.js";
import { eventSecondsLeft, isContested, scheduleActive } from "./hills.js";
import { afkCfg, captureSecondsOf, clock, kothCfg, listAfkZones, listHills, payoutSecondsOf } from "./store.js";

const CROWN = "textures/ui/permissions_op_crown";

function scheduleLine() {
    if (kothCfg().mode !== "event") return "§7King of the Hill is §aalways on§7.";
    if (scheduleActive()) return `§7A King of the Hill event is §alive§7 for §f${clock(eventSecondsLeft())}§7 more.`;
    return "§7King of the Hill runs as events - §enone is running right now§7. Watch chat for the next one.";
}

function hillLine(h) {
    const king = h.holder ? `§e${h.holder.name}` : "§7nobody";
    const state = isContested(h) ? " §c(contested)" : "";
    return `§6${h.name}§7 at §f${whereText(h)}\n§7  King: ${king}${state}§7 · every §f${payoutSecondsOf(h)}s§7: ${describeRewards(h.rewards)}`;
}

export function openKothPlayer(player, back) {
    const hills = listHills();
    const body = [
        scheduleLine(),
        "§7Stand on a hill with no other player (teammates are fine) to capture it, then stay on it to be paid. " +
            "Two players or teams on one hill = §ccontested§7: nobody is paid until one side is left. " +
            "Players who have not moved their view for a while cannot capture.",
        "",
        hills.length ? hills.map(hillLine).join("\n") : "§8There are no hills yet.",
    ].join("\n");
    return menu(player, {
        title: "King of the Hill",
        body,
        buttons: hills.map((h) => ({
            text: `Go to ${h.name}\n§8capture in ${captureSecondsOf(h)}s`,
            icon: CROWN,
            run: () => requestTeleport(player, destOf(h), h.name),
        })),
        back,
    });
}

export function openAfkPlayer(player, back) {
    const cfg = afkCfg();
    const zones = listAfkZones();
    const { level, mult, list } = afkRewardsFor(player, cfg);
    const left = afkSecondsLeft(player);
    const tiers = cfg.tiers.filter((t) => t.rewards.length);
    const unlocked = new Set(unlockedTiers(level, cfg));
    const money = list.filter((r) => r?.type === "money").reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const lines = [
        `§7Stand in an AFK zone for §f${clock(afkIntervalSeconds(cfg))}§7 (leaving resets the timer) to get: ${describeRewards(list)}`,
        `§7Your rebirth: §f${level}§7 - money ${multText(mult)}${money ? ` = §a${fmtMoney(money)}§7 per reward` : ""}. Higher rebirths get more.`,
    ];
    if (tiers.length) {
        lines.push(`§7Rebirth bonuses: ${tiers.map((t) => `${unlocked.has(t) ? "§a" : "§8"}R${t.level}+: ${describeRewards(t.rewards)}`).join("§7; ")}`);
    }
    if (left !== undefined) lines.push(`§bYou are in an AFK zone: next reward in ${clock(left)}.`);
    lines.push("", zones.length ? zones.map((z) => `§b${z.name}§7 at §f${whereText(z)}`).join("\n") : "§8There are no AFK zones yet.");
    return menu(player, {
        title: "AFK Rewards",
        body: lines.join("\n"),
        buttons: zones.map((z) => ({ text: `Go to ${z.name}`, icon: "textures/ui/timer", run: () => requestTeleport(player, destOf(z), z.name) })),
        back,
    });
}

export const kothPlayerMenu = { text: "King of the Hill", icon: CROWN, group: "pvp", open: openKothPlayer };
export const afkPlayerMenu = { text: "AFK Rewards", icon: "textures/ui/timer", group: "economy", open: openAfkPlayer };

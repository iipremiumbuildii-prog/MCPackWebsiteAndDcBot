// koth/player.js - what players see: "King of the Hill" (menu group PvP) - where the hills are, who
// holds them, what they pay and a teleport to each - and "AFK Rewards" (menu group Economy) - the AFK
// zones, what THIS player's rebirth level makes of the reward, their power score and lucky-roll odds.
import { describeRewards } from "../core/rewards.js";
import { fmtMoney } from "../core/money.js";
import { menu } from "../core/ui.js";
import { requestTeleport } from "../world/warps.js";
import { afkIntervalSeconds, afkRewardsFor, afkSecondsIn, afkSecondsLeft, multText, unlockedTiers } from "./afk.js";
import { afkSession, toggleAfk } from "./afk_cmd.js";
import { luckyOdds, pctText, powerCfg, PRIZES, RARITIES } from "./afk_power.js";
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

// The "AFK Rewards" screen: the normal reward, the player's power score (and what it is made of),
// their odds on the lucky roll right now, and a Go AFK button (/afk).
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
        lines.push(`§7Rebirth bonuses: ${tiers.map((t) => `${unlocked.has(t) ? "§a" : "§7"}R${t.level}+: ${describeRewards(t.rewards)}`).join("§7; ")}`);
    }
    const pc = powerCfg(cfg);
    if (pc.enabled) {
        const odds = luckyOdds(player, cfg, pc); // exactly what the next roll uses
        const ps = odds.ps;
        lines.push(
            "",
            `§ePower score: §f${ps.score}§7/100 §7(rank ${ps.parts.rank} + rebirth ${ps.parts.rebirth} + gens ${ps.parts.gens} + best gen ${ps.parts.best})`,
            `§7Every reward also rolls a §elucky prize§7. Rank up, rebirth and better gens for better odds:`,
            RARITIES.map((r, i) => `${r.colour}${r.name} ${pctText(odds.rarity[i])}`).join("§7, "),
            `§7Money prize now: §a${fmtMoney(odds.money)}§7 (from your gens' income) - key chances grow with it. Prizes: ${PRIZES.map((p) => `${RARITIES[p.rarity].colour}${p.name}`).join("§7, ")}`,
        );
    }
    const inFor = afkSecondsIn(player);
    if (left !== undefined) lines.push(`§bYou are AFK (${clock(inFor ?? 0)}): next reward in ${clock(left)}.`);
    lines.push("", zones.length ? zones.map((z) => `§b${z.name}§7 at §f${whereText(z)}`).join("\n") : "§7There are no AFK zones yet.");
    return menu(player, {
        title: "AFK Rewards",
        body: lines.join("\n"),
        buttons: [
            zones.length && { text: afkSession(player)?.active ? "Stop AFK\n§7back to where you were" : "Go AFK\n§7same as /afk", icon: "textures/ui/timer", run: () => void toggleAfk(player) },
            ...zones.map((z) => ({ text: `Go to ${z.name}`, icon: "textures/ui/timer", run: () => requestTeleport(player, destOf(z), z.name) })),
        ],
        back,
    });
}

export const kothPlayerMenu = { text: "King of the Hill", icon: CROWN, group: "pvp", open: openKothPlayer };
export const afkPlayerMenu = { text: "AFK Rewards", icon: "textures/ui/timer", group: "economy", open: openAfkPlayer };

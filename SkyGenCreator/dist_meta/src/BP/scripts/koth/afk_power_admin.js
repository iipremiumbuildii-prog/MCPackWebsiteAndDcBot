// koth/afk_power_admin.js - AFK Zones > Lucky roll: switch the power-scaled lucky roll on/off, the
// money prize (multiplier, floor, cap), the max odds shift, the key cap (keyAfford), and which crate each
// key prize gives; plus
// the "/afk goes to" zone picker. Every change re-checks requireAdmin() when it is applied.
import { requireAdmin } from "../core/perm.js";
import { fmtMoney } from "../core/money.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { listCrates, plainName } from "../crates/store.js";
import { afkDestination, setAfkDestination } from "./afk_cmd.js";
import { KEY_SLOTS, keyValuer, oddsAt, pctText, POWER_LIMITS, powerCfg, PRIZES, RARITIES, rarityOdds, setPowerCfg } from "./afk_power.js";
import { listAfkZones } from "./store.js";

function oddsLine(score, pc) {
    const odds = rarityOdds(score, pc);
    return `§7Power §f${score}§7: ${RARITIES.map((r, i) => `${r.colour}${r.name} ${pctText(odds[i])}`).join("§7, ")}`;
}

// "Common $1,455, Rare $5,593, ..." - what one key of each slot's crate is worth (afk_power.js keyValuer).
function keyWorthText(pc) {
    const value = keyValuer();
    const seen = new Set();
    const parts = [];
    for (const s of KEY_SLOTS) {
        const id = pc.keys[s.id];
        if (!id || seen.has(id) || !listCrates().some((c) => c.id === id)) continue;
        seen.add(id);
        parts.push(`${keyName(id)} §a${fmtMoney(Math.round(value(id)))}§7`);
    }
    return parts.join(", ") || "§7no key prizes";
}

function keyName(id) {
    if (!id) return "§7none (money)";
    const c = listCrates().find((x) => x.id === id);
    return c ? `§f${plainName(c)}` : `§c"${id}" missing (money)`;
}

export function openPowerAdmin(player, back) {
    const again = () => openPowerAdmin(player, back);
    const pc = powerCfg();
    const table = oddsAt(0, pc)
        .map((r) => `${RARITIES[r.prize.rarity].colour}${r.prize.name}§7 ${pctText(r.pct)}`)
        .join("§7, ");
    const body = [
        `§7Lucky roll: ${pc.enabled ? "§aON" : "§cOFF"}§7 - every AFK payout also rolls one prize; a higher power score (rank, rebirth, gens) makes rarer prizes likelier.`,
        `§7Money prize: gen income x interval x §f${pc.moneyMult}§7, between §f${fmtMoney(pc.minMoney)}§7 and §f${fmtMoney(pc.maxMoney)}§7.`,
        `§7Max odds shift: §f${pc.maxShift}§7 (each rarity step x${Math.round((1 + pc.maxShift) * 100) / 100} at power 100).`,
        `§7Key cap: §fx${pc.keyAfford}§7 - a key prize has its full chance only once ${pc.keyAfford} x the player's money prize covers what its keys are worth; ` +
            "below that its chance shrinks in proportion and the rest goes to the money prizes, so keys never swamp a small income. " +
            `Worth per key now: ${keyWorthText(pc)}. The odds below are before the cap (late game).`,
        `§7Prizes at power 0: ${table}`,
        oddsLine(0, pc),
        oddsLine(50, pc),
        oddsLine(100, pc),
        `§7Keys: ${KEY_SLOTS.map((s) => `${s.label.replace(" prize", "")}: ${keyName(pc.keys[s.id])}`).join("§7; ")}`,
    ].join("\n");
    return menu(player, {
        title: "AFK Lucky Roll",
        body,
        buttons: [
            { text: "Settings\n§7on/off, money, odds", icon: "textures/ui/gear", run: () => openPowerSettings(player, again) },
            { text: "Key prizes\n§7which crate each", icon: "textures/blocks/chest_front", run: () => openKeySlots(player, again) },
        ],
        back,
    });
}

function parseNum(text) {
    const n = parseFloat(String(text ?? "").replace(/[$,\s]/g, "").replace(/^x/i, ""));
    return Number.isFinite(n) ? n : NaN;
}

async function openPowerSettings(player, back) {
    const pc = powerCfg();
    const res = await modal(player, {
        title: "Lucky Roll Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Lucky roll on every AFK payout", value: pc.enabled },
            { key: "moneyMult", type: "text", label: "Money prize = gen income for one interval x this (0 - 20)", value: String(pc.moneyMult) },
            { key: "minMoney", type: "text", label: "Smallest money prize", value: String(pc.minMoney) },
            { key: "maxMoney", type: "text", label: "Biggest money prize (Bonus Pay / Jackpot multiply it)", value: String(pc.maxMoney) },
            { key: "shift", type: "slider", label: "Max odds shift x10 (10 = each rarity x2 at power 100, 0 = none)", min: 0, max: 50, value: Math.round(pc.maxShift * 10) },
            {
                key: "keyAfford",
                type: "text",
                label: "Key cap: full key chance once this x the money prize covers the key (default 2, 0 = none)",
                value: String(pc.keyAfford),
            },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const moneyMult = parseNum(res.moneyMult);
    const minMoney = parseNum(res.minMoney);
    const maxMoney = parseNum(res.maxMoney);
    const keyAfford = parseNum(res.keyAfford);
    const inRange = (v, lim) => Number.isFinite(v) && v >= lim[0] && v <= lim[1];
    if (!inRange(moneyMult, POWER_LIMITS.moneyMult)) {
        err(player, "The money multiplier must be a number from 0 to 20.");
        return back();
    }
    if (!inRange(minMoney, POWER_LIMITS.minMoney) || !inRange(maxMoney, POWER_LIMITS.maxMoney) || maxMoney < minMoney) {
        err(player, "The money prize limits must be numbers, and the biggest must not be below the smallest.");
        return back();
    }
    if (!inRange(keyAfford, POWER_LIMITS.keyAfford)) {
        err(player, `The key cap must be a number from 0 to ${POWER_LIMITS.keyAfford[1]}.`);
        return back();
    }
    setPowerCfg({
        enabled: res.enabled === true,
        moneyMult: Math.round(moneyMult * 100) / 100,
        minMoney: Math.round(minMoney * 100) / 100,
        maxMoney: Math.round(maxMoney * 100) / 100,
        maxShift: Math.min(5, Math.max(0, Math.round(Number(res.shift) || 0) / 10)),
        keyAfford: Math.round(keyAfford * 100) / 100,
    });
    ok(player, "Lucky roll settings saved.");
    return back();
}

async function openKeySlots(player, back) {
    const crates = listCrates();
    const pc = powerCfg();
    const options = ["None - pay money instead", ...crates.map((c) => plainName(c))];
    const res = await modal(player, {
        title: "Key Prizes",
        fields: KEY_SLOTS.map((s) => {
            const i = crates.findIndex((c) => c.id === pc.keys[s.id]);
            const used = PRIZES.filter((p) => p.key === s.id).map((p) => p.name).join(", ");
            return { key: s.id, type: "dropdown", label: `${s.label} §7(${used})`, options, value: i < 0 ? 0 : i + 1 };
        }),
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const keys = {};
    for (const s of KEY_SLOTS) {
        const i = Math.floor(Number(res[s.id]) || 0);
        keys[s.id] = i > 0 && crates[i - 1] ? crates[i - 1].id : "";
    }
    setPowerCfg({ keys });
    ok(player, "Key prizes saved.");
    return back();
}

/** "/afk goes to" - pick the AFK zone /afk teleports to. */
export async function openAfkDestination(player, back) {
    const zones = listAfkZones();
    if (!zones.length) {
        err(player, "Make an AFK zone first.");
        return back();
    }
    const cur = afkDestination();
    const res = await modal(player, {
        title: "/afk goes to",
        fields: [{ key: "zone", type: "dropdown", label: "The AFK zone /afk teleports players to", options: zones.map((z) => z.name), value: Math.max(0, zones.indexOf(cur)) }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const z = zones[Math.floor(Number(res.zone) || 0)];
    if (!z) return back();
    setAfkDestination(z.id);
    ok(player, `/afk now goes to "${z.name}".`);
    return back();
}

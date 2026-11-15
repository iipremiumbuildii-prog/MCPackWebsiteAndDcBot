// koth/pulse.js - the two things KOTH adds to the shared economy:
//   - the "balancepercent" reward type (core/rewards.js registerRewardType): a percentage of the
//     player's own wallet, capped and with a floor, usable in any reward list the pack has;
//   - Pulse Dust (sg:pulse_dust): sellable although no generator made it (eco/sell.js exemption),
//     with a default price written ONCE per world so an admin's own price is never overwritten.
import { world } from "@minecraft/server";
import { addMoney, fmtMoney, getMoney, MAX_MONEY } from "../core/money.js";
import { registerRewardType } from "../core/rewards.js";
import { err, modal } from "../core/ui.js";
import { floorMoney, parseAmount, roundMoney } from "../core/util.js";
import { getPrice, setPrice } from "../eco/prices.js";
import { addSellExemption } from "../eco/sell.js";
import { PERCENT_DEFAULT, PULSE_DUST, PULSE_PRICE } from "./store.js";

// World flag: the default Pulse Dust price has been written once. Separate from the koth Store so
// nothing that resets hills or AFK zones can ever make it write the price again.
const PRICE_FLAG = "sg:koth_pulse_price_set";

// --- the percentage reward ----------------------------------------------------------------------

function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
}

/**
 * What one "balancepercent" reward pays a player holding `balance`: percent of it, raised to the
 * minimum, then held to the cap. The cap wins over the minimum if an admin ever sets min > cap -
 * this reward exists to keep a billionaire from printing money, so the cap is the rule that holds.
 */
export function percentAmount(balance, r) {
    const pct = Math.min(100, Math.max(0, num(r?.percent, PERCENT_DEFAULT.percent)));
    // In cents: the cap and the minimum may have cents, and the percentage is rounded DOWN to the cent.
    const cap = Math.max(0, roundMoney(num(r?.cap, PERCENT_DEFAULT.cap)) || 0);
    const min = Math.max(0, roundMoney(num(r?.min, PERCENT_DEFAULT.min)) || 0);
    let amount = floorMoney((Math.max(0, balance) * pct) / 100);
    amount = Math.max(amount, min);
    if (cap > 0) amount = Math.min(amount, cap);
    return Math.min(MAX_MONEY, amount);
}

function pctText(p) {
    const n = num(p, PERCENT_DEFAULT.percent);
    return `${Math.round(n * 100) / 100}%`;
}

export function describePercent(r) {
    const cap = roundMoney(num(r?.cap, PERCENT_DEFAULT.cap)) || 0;
    const min = roundMoney(num(r?.min, PERCENT_DEFAULT.min)) || 0;
    return `§a${pctText(r?.percent)} of your balance §7(${fmtMoney(min)} - ${cap > 0 ? fmtMoney(cap) : "no cap"})`;
}

async function pickPercent(player) {
    const res = await modal(player, {
        title: "Add % of balance",
        fields: [
            { key: "percent", type: "text", label: "Percent of the player's wallet (0.01 - 100)", value: String(PERCENT_DEFAULT.percent) },
            { key: "cap", type: "text", label: "Most it can pay at once (e.g. 250k)", value: "250k" },
            { key: "min", type: "text", label: "Least it pays, even to a player with nothing", value: String(PERCENT_DEFAULT.min) },
        ],
    });
    if (!res) return undefined;
    const percent = parseFloat(String(res.percent).replace(",", ".").replace("%", ""));
    const cap = parseAmount(res.cap);
    const min = parseAmount(res.min);
    if (!Number.isFinite(percent) || percent < 0.01 || percent > 100) {
        err(player, "The percent must be between 0.01 and 100.");
        return undefined;
    }
    if (!Number.isFinite(cap) || cap < 0.01 || cap > MAX_MONEY || !Number.isFinite(min) || min < 0 || min > cap) {
        err(player, "The cap must be at least 0.01, and the minimum between 0 and the cap.");
        return undefined;
    }
    return { percent: Math.round(percent * 100) / 100, cap, min };
}

registerRewardType("balancepercent", {
    label: "% of balance",
    // Never "earned": it is a reward, and it scales with a balance the player already has.
    give(player, r) {
        addMoney(player, percentAmount(getMoney(player), r), false);
        return true;
    },
    describe: describePercent,
    pick: pickPercent,
});

// --- Pulse Dust -----------------------------------------------------------------------------------

// Only this module (and whatever crates / reward lists an admin fills with it) hands Pulse Dust out,
// and it has no recipe, so letting it past the "gen items only" sell rule opens no money loop.
addSellExemption((stack) => stack?.typeId === PULSE_DUST);

export function pulsePrice() {
    return getPrice(PULSE_DUST);
}

export function setPulsePrice(price) {
    setPrice(PULSE_DUST, Math.max(0, roundMoney(price) || 0)); // cents allowed
}

// Called from init(): the first time this pack runs in a world, Pulse Dust gets its default price.
// Never again - an admin who changes the price, or removes it (0 = not sellable), keeps their choice.
export function ensurePulsePrice() {
    if (world.getDynamicProperty(PRICE_FLAG) === true) return false;
    if (getPrice(PULSE_DUST) <= 0) setPrice(PULSE_DUST, PULSE_PRICE);
    world.setDynamicProperty(PRICE_FLAG, true);
    return true;
}

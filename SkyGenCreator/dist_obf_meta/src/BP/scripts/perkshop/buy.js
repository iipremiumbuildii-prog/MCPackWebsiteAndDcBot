// perkshop/buy.js - the only code that takes money for a perk. The shop shows a price and a level,
// the player confirms, and ONLY THEN is everything checked again against the live state: the form
// may have been open for a minute while an admin changed the price, the player bought the same level
// from a second window, or spent the money elsewhere. Anything that no longer matches is refused -
// a player is never charged anything but the exact price they agreed to, for the exact thing shown.
import { addMoney, fmtMoney, getMoney, takeMoney, withMoneyReason } from "../core/money.js";
import { duration } from "../core/util.js";
import { getRank, listRanks } from "../eco/ranks.js";
import { levelPrice, MAX_PASS_HOURS, perkCfg, perkDef, roman } from "./catalog.js";
import { activePass, addPass, now, ownedLevel, setOwnedLevel } from "./perks.js";

const REASON = "perk shop"; // money-change label, only reaches the audit log
const HOUR = 3600000;

function fail(reason) {
    return { ok: false, reason };
}

// Empty list = every rank may buy. The list only limits BUYING: a perk someone already owns keeps
// working if their rank changes (they paid for it).
export function rankAllowed(player, cfg) {
    if (!cfg.ranks.length) return true;
    return cfg.ranks.includes(getRank(player).id);
}

export function rankNames(ids) {
    const names = new Map(listRanks().map((r) => [r.id, r.name]));
    return ids.map((id) => names.get(id) ?? id).join(", ");
}

function forSale(player, id) {
    const def = perkDef(id);
    const cfg = perkCfg(id);
    if (!def || !cfg?.enabled) return { error: "That perk is not for sale right now." };
    if (!rankAllowed(player, cfg)) return { error: `Only these ranks can buy ${def.name}: ${rankNames(cfg.ranks)}.` };
    return { def, cfg };
}

// Take the money, then write the perk. If the write throws, the money goes straight back.
function charge(player, price, grant) {
    if (!withMoneyReason(REASON, () => takeMoney(player, price))) {
        return fail(`You need ${fmtMoney(price)} for that - you have ${fmtMoney(getMoney(player))}.`);
    }
    try {
        grant();
    } catch (e) {
        withMoneyReason(REASON, () => addMoney(player, price, false));
        throw e;
    }
    return { ok: true };
}

// Buy `level` (the next one) for `price` - both exactly as the player saw them.
export function buyLevel(player, id, level, price) {
    const { def, cfg, error } = forSale(player, id);
    if (error) return fail(error);
    const owned = ownedLevel(player, id);
    if (owned >= level) return fail(`You already own ${def.name} ${roman(owned)}.`);
    if (owned !== level - 1) return fail("Your perk level changed while you were looking - open the shop again.");
    if (level > cfg.maxLevel) return fail(`${def.name} ${roman(level)} is not for sale.`);
    const live = levelPrice(cfg, level);
    if (live !== price) return fail(`The price changed to ${fmtMoney(live)} while you were looking - open the shop again.`);
    return charge(player, price, () => setOwnedLevel(player, id, level));
}

// Why this pass cannot be bought by this player right now, or undefined. Shared by the shop (to
// hide or explain the button) and buyPass (to refuse before any money moves).
export function passProblem(player, id, pass) {
    const def = perkDef(id);
    const owned = ownedLevel(player, id);
    if (owned >= pass.level) return `You already own ${def.name} ${roman(owned)} for good.`;
    const running = activePass(player, id);
    if (running && running.l !== pass.level) {
        return `You already have a ${def.name} ${roman(running.l)} pass running - let it run out first.`;
    }
    const left = running ? running.u - now() : 0;
    if (left + pass.hours * HOUR > MAX_PASS_HOURS * HOUR) {
        return `A pass can run for at most ${MAX_PASS_HOURS / 24} days at a time (${duration(left / 1000)} left now).`;
    }
    return undefined;
}

// Buy the pass at `index` of the perk's pass list, which the player saw as `shown` {hours, price, level}.
export function buyPass(player, id, index, shown) {
    const { cfg, error } = forSale(player, id);
    if (error) return fail(error);
    const pass = cfg.passes[index];
    if (!pass || pass.hours !== shown.hours || pass.price !== shown.price || pass.level !== shown.level) {
        return fail("That pass changed while you were looking - open the shop again.");
    }
    const problem = passProblem(player, id, pass);
    if (problem) return fail(problem);
    return charge(player, pass.price, () => {
        const res = addPass(player, id, pass.level, pass.hours);
        if (!res.ok) throw new Error(res.reason); // cannot happen after passProblem; refunded if it does
    });
}

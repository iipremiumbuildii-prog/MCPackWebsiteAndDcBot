// perkshop/rewards.js - perks as a reward type, so crates, quests, redeem codes and daily rewards can
// hand one out (core/rewards.js). Plain JSON like every reward:
//   { type: "perk", perk: "haste", level: 2 }              raise the permanent level to at least 2
//   { type: "perk", perk: "keepinv", level: 1, hours: 24 } a 24-hour pass (added on top of a running one)
//   { ..., hours: 720, topUp: true }   time past the 30-day cap is cut instead of the reward failing
//                                      (store packages: a re-bought pass fills up to the cap)
import { registerRewardType } from "../core/rewards.js";
import { err, info, modal, ok } from "../core/ui.js";
import { MAX_PASS_HOURS, PERKS, perkCfg, perkDef, roman } from "./catalog.js";
import { activePass, addPass, grantLevel, ownedLevel, topUpPass } from "./perks.js";
import { syncEffects } from "./effects.js";

function levelOf(def, r) {
    return Math.max(1, Math.min(def.max, Math.floor(Number(r.level)) || 1));
}

function hoursOf(r) {
    const h = Math.floor(Number(r.hours));
    return Number.isFinite(h) && h > 0 ? Math.min(MAX_PASS_HOURS, h) : 0;
}

function nameOf(def, level) {
    return def.max > 1 ? `${def.name} ${roman(level)}` : def.name;
}

// "24h", "7-day": whole days from two days up.
function lengthOf(hours) {
    return hours >= 48 && hours % 24 === 0 ? `${hours / 24}-day` : `${hours}h`;
}

export function givePerkReward(player, r) {
    const def = perkDef(r?.perk);
    if (!def) return false;
    const level = levelOf(def, r);
    const hours = hoursOf(r);
    const off = perkCfg(def.id)?.enabled ? "" : " §8(the server has it switched off right now)";
    if (hours > 0) {
        const res = r.topUp ? topUpPass(player, def.id, level, hours) : addPass(player, def.id, level, hours, true);
        if (!res.ok) {
            err(player, `Your ${nameOf(def, level)} pass could not be added: ${res.reason}`);
            return false;
        }
        if (res.cut) {
            const kept = activePass(player, def.id)?.l ?? level;
            ok(player, `Your §f${nameOf(def, kept)}§a pass is topped up to the ${MAX_PASS_HOURS / 24}-day maximum!${off}`);
        } else ok(player, `You got a ${lengthOf(hours)} §f${nameOf(def, level)}§a pass!${off}`);
    } else if (grantLevel(player, def.id, level)) {
        ok(player, `You got the §f${nameOf(def, level)}§a perk!${off}`);
    } else {
        info(player, `You already own §f${nameOf(def, ownedLevel(player, def.id))}§7 - that perk reward changed nothing.`);
    }
    syncEffects(player);
    return true;
}

export function describePerkReward(r) {
    const def = perkDef(r?.perk);
    if (!def) return `§8(unknown perk "${r?.perk}")`;
    const hours = hoursOf(r);
    return `§d${nameOf(def, levelOf(def, r))} ${hours ? `${lengthOf(hours)} pass` : "perk"}`;
}

// The reward editor's "Add Perk" button (core/rewards_ui.js). Admin-only screen.
async function pickPerkReward(player) {
    const res = await modal(player, {
        title: "Add a perk",
        fields: [
            { key: "perk", type: "dropdown", label: "Perk", options: PERKS.map((p) => `${p.name} (max ${roman(p.max)})`) },
            { key: "level", type: "slider", label: "Level (capped at the perk's max)", min: 1, max: 3, value: 1 },
            { key: "hours", type: "text", label: `Hours for a timed pass (1-${MAX_PASS_HOURS}), or empty for a permanent level`, placeholder: "24" },
        ],
    });
    if (!res) return undefined;
    const def = PERKS[res.perk];
    if (!def) return undefined;
    const level = Math.max(1, Math.min(def.max, Math.floor(res.level)));
    if (!res.hours) return { perk: def.id, level };
    const hours = Number(res.hours);
    if (!Number.isInteger(hours) || hours < 1 || hours > MAX_PASS_HOURS) {
        err(player, `Hours must be a whole number from 1 to ${MAX_PASS_HOURS}.`);
        return undefined;
    }
    return { perk: def.id, level, hours };
}

registerRewardType("perk", {
    label: "Perk",
    give: givePerkReward,
    describe: describePerkReward,
    pick: pickPerkReward,
});

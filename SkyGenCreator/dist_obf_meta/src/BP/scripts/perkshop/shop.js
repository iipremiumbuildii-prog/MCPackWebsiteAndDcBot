// perkshop/shop.js - the player side: /perks and Menu > Gens & Shop > Perk Shop. One card per perk with
// what it does, what the player owns, the next level's price, running passes and an on/off switch.
// Buying always goes through a confirm and buy.js re-checks everything at that moment.
import { fmtMoney, getMoney } from "../core/money.js";
import { confirm, err, menu, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { getRank } from "../eco/ranks.js";
import { sellMultiplier } from "../eco/sell.js";
import { levelPrice, PERKS, perkCfg, perkDef, roman, SELL_BOOST } from "./catalog.js";
import { buyLevel, buyPass, passProblem, rankAllowed, rankNames } from "./buy.js";
import { syncEffects } from "./effects.js";
import { activeLevel, activePass, isSwitchedOn, ownedLevel, passSecondsLeft, perkLevel, setSwitchedOn } from "./perks.js";

function levelName(def, level) {
    return def.max > 1 ? `${def.name} ${roman(level)}` : def.name;
}

// Button texts, exported so tests can pick them without copying colour codes.
export const PERK_SHOP_BUTTONS = {
    buyLevel: (def, level, price) => `§2Buy ${def.max > 1 ? `Level ${roman(level)}` : "it"}\n§8${fmtMoney(price)}`,
    buyPass: (pass, def) => `§2${pass.hours}h pass${def.max > 1 ? ` - Level ${roman(pass.level)}` : ""}\n§8${fmtMoney(pass.price)}`,
    switchOff: "§cSwitch off",
    switchOn: "§aSwitch on",
};
const B = PERK_SHOP_BUTTONS;

// Perks the shop shows: switched on by the admin.
function shopPerks() {
    return PERKS.filter((def) => perkCfg(def.id).enabled);
}

// The list button for one perk (exported for tests).
export function cardButton(player, id) {
    const def = perkDef(id);
    const cfg = perkCfg(id);
    const owned = ownedLevel(player, id);
    const level = perkLevel(player, id);
    const pass = activePass(player, id);
    let status;
    if (level > 0 && !isSwitchedOn(player, id)) status = "§coff";
    else if (pass && pass.l > owned) status = `§bpass: ${duration(passSecondsLeft(pass))} left`;
    else if (owned >= cfg.maxLevel) status = owned > 0 ? "§aowned" : "§8not for sale";
    else status = `§8${owned ? "next" : "from"}: ${fmtMoney(levelPrice(cfg, owned + 1))}`;
    const badge = level > 0 ? ` §a${def.max > 1 ? roman(level) : "*"}` : "";
    return `§l${def.name}§r${badge}\n${status}`;
}

export function openPerkShop(player, back) {
    const again = () => openPerkShop(player, back);
    const list = shopPerks();
    return menu(player, {
        title: "§lPerk Shop",
        body:
            `§7Balance: §a${fmtMoney(getMoney(player))}\n` +
            "§7Perks work the moment you buy them. Tap one to see it, buy the next level, or switch it off.\n" +
            "§8Timed passes count down in real time - also while you are offline.",
        buttons: list.length
            ? list.map((def) => ({ text: cardButton(player, def.id), icon: def.icon, run: () => openPerkCard(player, def.id, again) }))
            : [{ text: "§8No perks on sale now", run: again }],
        back,
    });
}

function levelsText(def, owned, cfg) {
    if (def.max === 1) return `§7${def.levels[0]}`;
    return def.levels
        .map((text, i) => {
            const n = i + 1;
            const colour = n <= owned ? "§a" : n === owned + 1 ? "§f" : "§8";
            const sale = n > cfg.maxLevel ? " §8(not for sale)" : n > owned ? ` §8- ${fmtMoney(levelPrice(cfg, n))}` : "";
            return `${colour}${roman(n)}: ${text}${sale}`;
        })
        .join("\n");
}

function boostText(player) {
    const level = activeLevel(player, "sellboost");
    const now = sellMultiplier(player);
    const next = Math.min(3, ownedLevel(player, "sellboost") + 1);
    const withNext = (now / (SELL_BOOST[level] ?? 1)) * SELL_BOOST[next];
    let text = `\n§7Your total sell multiplier now: §f${now.toFixed(2)}x §8(rank x boosters x events x this perk)`;
    if (next > ownedLevel(player, "sellboost")) text += `\n§7With Level ${roman(next)}: §f${withNext.toFixed(2)}x`;
    return text;
}

function cardBody(player, def, cfg) {
    const owned = ownedLevel(player, def.id);
    const level = perkLevel(player, def.id);
    const pass = activePass(player, def.id);
    const lines = [`§f${def.about}`, "", levelsText(def, owned, cfg), ""];
    lines.push(owned ? `§7You own: §a${levelName(def, owned)}§7, for good.` : "§7You do not own this perk yet.");
    if (pass) {
        lines.push(`§7Pass: §b${levelName(def, pass.l)}§7, §f${duration(passSecondsLeft(pass))}§7 left. §8It counts down in real time, also while you are offline.`);
    }
    if (level > 0) lines.push(isSwitchedOn(player, def.id) ? "§7Status: §aON" : "§7Status: §cOFF §7- switch it on below.");
    if (cfg.ranks.length) lines.push(`§7Only these ranks can buy it: §f${rankNames(cfg.ranks)} §8(you are ${getRank(player).name})`);
    if (def.id === "sellboost") lines.push(boostText(player));
    lines.push(`\n§7Balance: §a${fmtMoney(getMoney(player))}`);
    return lines.join("\n");
}

export function openPerkCard(player, id, back) {
    const again = () => openPerkCard(player, id, back);
    const def = perkDef(id);
    const cfg = perkCfg(id);
    if (!def || !cfg.enabled) {
        err(player, "That perk is not for sale right now.");
        return back?.();
    }
    const owned = ownedLevel(player, id);
    const next = owned + 1;
    const mayBuy = rankAllowed(player, cfg);
    const on = isSwitchedOn(player, id);
    return menu(player, {
        title: def.name,
        body: cardBody(player, def, cfg),
        buttons: [
            mayBuy && next <= cfg.maxLevel && {
                text: B.buyLevel(def, next, levelPrice(cfg, next)),
                run: () => confirmLevel(player, def, next, levelPrice(cfg, next), again),
            },
            ...cfg.passes.map((pass, i) => mayBuy && pass.level > owned && {
                text: B.buyPass(pass, def),
                run: () => confirmPass(player, def, i, pass, again),
            }),
            perkLevel(player, id) > 0 && {
                text: on ? B.switchOff : B.switchOn,
                run: () => {
                    setSwitchedOn(player, id, !on);
                    syncEffects(player);
                    ok(player, `${def.name} is now ${on ? "§coff" : "§aon"}§a.`);
                    return again();
                },
            },
        ],
        back,
    });
}

async function confirmLevel(player, def, level, price, back) {
    const yes = await confirm(
        player,
        `Buy ${def.name}`,
        `Buy §f${levelName(def, level)}§r for §a${fmtMoney(price)}§r?\n\n§7${def.levels[level - 1]}\n\n§7You have §a${fmtMoney(getMoney(player))}§7. It is yours for good.`,
        "Buy",
    );
    if (!yes) return back();
    const res = buyLevel(player, def.id, level, price);
    if (!res.ok) {
        err(player, res.reason);
        return back();
    }
    syncEffects(player);
    ok(player, `You bought §f${levelName(def, level)}§a for ${fmtMoney(price)}!`);
    return back();
}

async function confirmPass(player, def, index, pass, back) {
    const problem = passProblem(player, def.id, pass);
    if (problem) {
        err(player, problem);
        return back();
    }
    const yes = await confirm(
        player,
        `${def.name} pass`,
        `Buy a §f${pass.hours}h ${levelName(def, pass.level)}§r pass for §a${fmtMoney(pass.price)}§r?\n\n` +
            "§7It runs on real time: the clock keeps going while you are offline. A second pass of the same level adds its time on top.\n\n" +
            `§7You have §a${fmtMoney(getMoney(player))}§7.`,
        "Buy",
    );
    if (!yes) return back();
    const res = buyPass(player, def.id, index, pass);
    if (!res.ok) {
        err(player, res.reason);
        return back();
    }
    syncEffects(player);
    ok(player, `You bought a ${pass.hours}h §f${levelName(def, pass.level)}§a pass!`);
    return back();
}

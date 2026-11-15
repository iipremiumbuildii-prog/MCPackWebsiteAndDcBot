// eco/genshop.js - the Gen Shop: every gen egg for sale, sorted into seven rarities (gens/rarity.js)
// the way the owner's reference server does it:
//     Common      61 gens - from $25
//     Uncommon    ...
// A rarity holds up to ~76 gens, so it opens as pages of PAGE_SIZE with Next / Previous. Any gen can
// be bought outright - gen skipping is allowed. Each gen shows what one block of it is worth (every
// gen respawns instantly), so a player can see what a skip buys them. Legacy gens (price 0) are not sold.
// Button lines stay within 24 visible characters, in colours the dark forms can show.
import { command } from "../core/cmd.js";
import { affordCount, fmtMoney, getMoney, MAX_MONEY, takeMoney } from "../core/money.js";
import { err, flow, menu, modal, ok } from "../core/ui.js";
import { commas, prettyId, roundMoney } from "../core/util.js";
import { GEN_DROPS } from "../gens/drops.js";
import { genOpts } from "../gens/levels.js";
import { RARITIES, rarityColor, rarityInfo, rarityOf } from "../gens/rarity.js";
import { getGenType, getGenTypes, makeGenEggs } from "../gens/registry.js";
import { requiredTool, toolFor, toolText } from "../gens/tools.js";
import { getPrice } from "./prices.js";

export const MAX_PER_BUY = 64;
export const PAGE_SIZE = 20;
const LINE_MAX = 24;

/** Gens that are for sale right now, cheapest first. */
export function genShopTypes() {
    return getGenTypes()
        .filter((t) => t.price > 0 && t.enabled !== false && !t.deleted)
        .sort((a, b) => a.price - b.price || (a.rung ?? 0) - (b.rung ?? 0) || a.name.localeCompare(b.name));
}

/** [{ rarity, types, from }] for every rarity that has at least one gen for sale. */
export function genShopSections() {
    const all = genShopTypes();
    return RARITIES.map((r) => {
        const types = all.filter((t) => rarityOf(t) === r.id);
        return { rarity: r, types, from: types.length ? types[0].price : 0 };
    }).filter((s) => s.types.length);
}

// The drop rule of a default gen (gens/drops.js), while the type still grows what it was made for -
// an admin who changed a default's block or product gets the plain productAmount instead.
function dropRule(type) {
    const rule = GEN_DROPS[type?.id];
    return rule && rule.block === type.block && rule.item === type.product ? rule : undefined;
}

/** How many items one block of this gen gives on average (no Fortune). */
export function dropCount(type) {
    const rule = dropRule(type);
    return rule ? (rule.min + rule.max) / 2 : Math.max(1, Number(type?.productAmount) || 1); // productAmount is an average already
}

/** What one block of this gen sells for (the drop's price x how many drop). */
export function valuePerBlock(type) {
    return roundMoney(getPrice(type?.product) * dropCount(type));
}

function name(type) {
    return `${rarityColor(type)}${type.name} Generator`;
}

const visible = (text) => Array.from(String(text).replace(/§./g, "")).length;
// Money short enough for a button line: "$0.07", "$999.95", "$1.23k", "$123k", "$4.56M".
function short(n) {
    if (!(n >= 1000 && n < 1e6)) return fmtMoney(n);
    const k = n / 1000;
    const digits = k >= 100 ? 0 : k >= 10 ? 1 : 2;
    return `${fmtMoney(0).slice(0, -1)}${Number(k.toFixed(digits))}k`;
}
// The first line that fits of several ever shorter ones.
const fit = (...options) => options.find((o) => visible(o) <= LINE_MAX) ?? options[options.length - 1];

export function openGenShop(player, back) {
    const sections = genShopSections();
    if (!sections.length) return err(player, "No gens are for sale right now.");
    return menu(player, {
        title: "Gen Shop",
        body: `§7Balance §a${fmtMoney(getMoney(player))}\n§7Every gen can be bought outright - skip ahead whenever you can afford it.`,
        buttons: sections.map((s) => {
            const count = `${s.types.length} gen${s.types.length === 1 ? "" : "s"}`;
            return {
                text: `${s.rarity.color}${s.rarity.name}\n§7${fit(`${count} - from ${short(s.from)}`, count)}`,
                run: () => openRarity(player, s.rarity.id, () => openGenShop(player, back)),
            };
        }),
        back,
        closeText: "Close",
    });
}

function openRarity(player, rarityId, back, page = 0) {
    const section = genShopSections().find((s) => s.rarity.id === rarityId);
    if (!section) return err(player, "That section has nothing for sale any more.");
    // pages of at most PAGE_SIZE, evened out (61 gens = 4 pages of 16/15, never 20/20/20/1)
    const pages = Math.max(1, Math.ceil(section.types.length / PAGE_SIZE));
    const size = Math.ceil(section.types.length / pages);
    const at = Math.min(Math.max(0, Math.floor(page) || 0), pages - 1);
    const shown = section.types.slice(at * size, (at + 1) * size);
    const balance = getMoney(player);
    const again = () => openRarity(player, rarityId, back, at);
    const first = at * size + 1;
    return menu(player, {
        title: `${section.rarity.color}${section.rarity.name} Gens${pages > 1 ? ` §7${at + 1}/${pages}` : ""}`,
        body:
            `§7Balance §a${fmtMoney(balance)}` +
            (pages > 1 ? `\n§7Page ${at + 1} of ${pages} - gens ${first}-${first + shown.length - 1} of ${section.types.length}` : ""),
        buttons: [
            ...shown.map((t) => {
                const price = `${affordCount(balance, t.price) > 0 ? "§a" : "§c"}${short(t.price)}`;
                const worth = short(valuePerBlock(t));
                return {
                    text: `${rarityColor(t)}${t.name}\n${fit(`${price} §7· ${worth}/block`, `${price} §7· ${worth}`, price)}`,
                    run: () => openGen(player, t.id, again),
                };
            }),
            at > 0 && { text: "§e« Previous page", run: () => openRarity(player, rarityId, back, at - 1) },
            at < pages - 1 && { text: "§eNext page »", run: () => openRarity(player, rarityId, back, at + 1) },
        ],
        back,
    });
}

function dropsLine(t) {
    const rule = dropRule(t);
    const count = rule && rule.max > rule.min ? `${rule.min}-${rule.max}x ` : dropCount(t) > 1 ? `${dropCount(t)}x ` : "";
    const each = getPrice(t.product);
    const fortune = rule?.fortune ? " §7(+Fortune)" : "";
    return `§7Drops: §f${count}${prettyId(t.product)}${fortune} §7(${each > 0 ? fmtMoney(each) : "§cno price"}§7 each)`;
}

function openGen(player, id, back) {
    const t = getGenType(id);
    if (!t || t.deleted || !t.enabled || !(t.price > 0)) return err(player, "That gen is not for sale any more.");
    const balance = getMoney(player);
    const afford = affordCount(balance, t.price); // in cents: prices may be $12.40
    const o = genOpts();
    const tool = toolFor(t.block);
    const lines = [
        `§7Rarity: ${rarityInfo(rarityOf(t)).color}${rarityInfo(rarityOf(t)).name}`,
        `§7Price: §a${fmtMoney(t.price)}`,
        `§7Grows: §f${prettyId(t.block)}`,
        dropsLine(t),
        `§7Worth: §a${fmtMoney(valuePerBlock(t))}§7 a block, respawns instantly`,
        `§7Mine with: §f${toolText(tool)}${requiredTool(t.block) ? "§7 (anything else gets nothing)" : ""}`,
        // Evolve keeps the gen and raises its tier (gens/levels.js tierCost): say what it gives.
        o.maxTier > 1 ? `§7At level ${o.maxLevel}: Evolve to V2${o.maxTier > 2 ? `-V${o.maxTier}` : ""}, +20% sell and miner speed a tier` : undefined,
        "",
        `§7Balance §a${fmtMoney(balance)}`,
        afford > 0 ? `§7You can afford §f${commas(afford)}` : `§cYou need ${fmtMoney(roundMoney(t.price - balance))} more.`,
    ].filter((l) => l !== undefined);
    return menu(player, {
        title: name(t),
        body: lines.join("\n"),
        buttons: [
            afford > 0 && { text: `§aBuy 1\n§7${short(t.price)}`, run: () => buy(player, id, 1, t.price, back) },
            afford > 1 && { text: "§aBuy more...", run: () => buyMany(player, id, t.price, afford, back) },
        ],
        back,
    });
}

async function buyMany(player, id, shownPrice, afford, back) {
    const max = Math.max(1, Math.min(afford, MAX_PER_BUY));
    const res = await modal(player, {
        title: "How many?",
        fields: [{ key: "qty", type: "slider", label: `Eggs (${fmtMoney(shownPrice)} each)`, min: 1, max, step: 1, value: 1 }],
    });
    if (!res) return back?.();
    return buy(player, id, Math.floor(Number(res.qty) || 1), shownPrice, back);
}

/**
 * The one place money is taken. Everything is checked again here - the form may have sat open
 * while an admin changed the price or disabled the gen, or while the player spent their money -
 * and the eggs are built BEFORE charging, so a type that cannot be made never costs anything.
 */
export function buy(player, id, qty, shownPrice, back) {
    const t = getGenType(id);
    if (!t || t.deleted || !t.enabled || !(t.price > 0)) {
        err(player, "That gen is not for sale any more. You were not charged.");
        return back?.();
    }
    if (t.price !== shownPrice) {
        err(player, `The price changed to ${fmtMoney(t.price)} - have another look. You were not charged.`);
        return back?.();
    }
    const n = Math.max(1, Math.min(MAX_PER_BUY, Math.floor(qty)));
    const cost = roundMoney(n * t.price); // 3 x $12.40 is $37.20, not 37.199999999999996
    if (!Number.isFinite(cost) || cost <= 0 || cost > MAX_MONEY) {
        err(player, "That quantity is out of range.");
        return back?.();
    }
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) {
        err(player, "No inventory found - you were not charged.");
        return back?.();
    }
    let stacks;
    try {
        stacks = makeGenEggs(id, n);
    } catch (e) {
        console.warn(`[SkyGen] gen shop: egg "${id}" cannot be made: ${e}`);
        err(player, "That gen cannot be made right now - tell an admin. You were not charged.");
        return back?.();
    }
    if (!takeMoney(player, cost)) {
        err(player, `You can no longer afford that - you need ${fmtMoney(roundMoney(cost - getMoney(player)))} more.`);
        return back?.();
    }
    for (const stack of stacks) {
        const left = container.addItem(stack);
        if (left) player.dimension.spawnItem(left, player.location);
    }
    ok(player, `Bought ${commas(n)}x ${name(t)}§r for ${fmtMoney(cost)}.`);
    return back?.();
}

command({ name: "genshop", description: "Open the Gen Shop - every generator, by rarity" }, (ctx) => flow(ctx.player, (p) => openGenShop(p)));

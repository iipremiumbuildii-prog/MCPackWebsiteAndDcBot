import { ItemStack } from "@minecraft/server";
import { affordCount, fmtMoney, getMoney, MAX_MONEY, takeMoney } from "../core/money.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { commas, roundMoney } from "../core/util.js";
import { blockPrice, BROWSE_LISTS, browseList, canBuyBlock, searchBlocks } from "./blocks.js";
// Cycle with shop.js is fine: both sides only reach across at call time, and both bindings are
// hoisted function declarations (same arrangement as ranks.js <-> teams.js).
import { giveStack } from "./shop.js";

// "Buy any block": a search box for people who know what they want, and tap-through lists for
// people on a phone. Nothing here is stored per entry - the catalogue and the prices come from
// blocks.js, so a blacklist or price change takes effect on the next screen.

const RESULT_LIMIT = 30;

function priceLine(id) {
    return `§a${fmtMoney(blockPrice(id))}§r §7each`;
}

export function openBlockShop(player, back) {
    const again = () => openBlockShop(player, back);
    return menu(player, {
        title: "Blocks",
        body: `§7Balance §a${fmtMoney(getMoney(player))}\n§7Search for any block, or tap a list below.`,
        buttons: [
            { text: "§lSearch...§r\n§8type part of a name", icon: "textures/ui/magnifyingGlass", run: () => searchFlow(player, again) },
            ...BROWSE_LISTS.map((l) => ({ text: l.name, icon: l.icon, run: () => openList(player, l, again) })),
        ],
        back,
    });
}

async function searchFlow(player, back) {
    const res = await modal(player, {
        title: "Search Blocks",
        fields: [{ key: "q", type: "text", label: "Block name", placeholder: "type part of a block name, e.g. moss, plank, glass" }],
    });
    if (!res) return back();
    const query = String(res.q ?? "").trim();
    if (!query) return back();
    const results = searchBlocks(query, RESULT_LIMIT);
    if (!results.length) {
        err(player, `Nothing matches "${query}". Try a shorter word, like "moss" or "stone".`);
        return back();
    }
    return openResults(player, `"${query}"`, results, back);
}

function openList(player, list, back) {
    const results = browseList(list.id, list.limit ?? RESULT_LIMIT);
    if (!results.length) {
        err(player, "Nothing in that list can be bought right now.");
        return back();
    }
    return openResults(player, list.name, results, back);
}

function openResults(player, label, results, back) {
    const again = () => openResults(player, label, results, back);
    return menu(player, {
        title: `Blocks: ${label}`,
        body: `§7Balance §a${fmtMoney(getMoney(player))}\n§7${commas(results.length)} result${results.length === 1 ? "" : "s"}${results.length >= RESULT_LIMIT ? " (narrow the search for more)" : ""}`,
        buttons: results.map((b) => ({ text: `${b.name}\n${priceLine(b.id)}`, run: () => openBlockEntry(player, b, again) })),
        back,
    });
}

function openBlockEntry(player, block, back) {
    const price = blockPrice(block.id);
    const balance = getMoney(player);
    const afford = affordCount(balance, price); // counted in cents
    return menu(player, {
        title: block.name,
        body:
            `§7${block.id}\n§7Price §a${fmtMoney(price)}§7 each\n§7Balance §a${fmtMoney(balance)}\n` +
            (afford > 0 ? `§7You can afford §f${commas(afford)}` : `§cYou need ${fmtMoney(price - balance)} more.`),
        buttons: [afford > 0 && { text: "Buy...", run: () => buyBlockFlow(player, block, Math.min(afford, 2304), back) }],
        back,
    });
}

// 2304 = 36 full stacks, one whole inventory. Anything over that is dropped at the player's feet
// by giveStack(), which is fine but not worth a slider that goes to a million.
//
// Exported because this is the step a replayed form lands on: the client re-sends a button press
// against a screen that was drawn earlier, so this is where the catalogue has to be re-checked.
export async function buyBlockFlow(player, block, maxQty, back) {
    const price = blockPrice(block.id);
    const res = await modal(player, {
        title: `Buy ${block.name}`,
        fields: [{ key: "qty", type: "slider", label: `How many (${fmtMoney(price)} each)`, min: 1, max: Math.max(1, maxQty), step: 1, value: Math.min(64, maxQty) }],
    });
    if (!res) return back();
    const qty = Math.max(1, Math.min(Math.floor(Number(res.qty) || 1), maxQty));
    // Re-checked here, not only when the list was built: an admin may have blacklisted the block
    // (or added a gen that produces it) while this form sat open, and a form can be replayed.
    if (!canBuyBlock(block.id)) {
        err(player, `${block.name} is not for sale.`);
        return back();
    }
    const cost = roundMoney(qty * price); // block prices may have cents
    if (!Number.isFinite(cost) || cost <= 0 || cost > MAX_MONEY) {
        err(player, "That quantity is out of range.");
        return back();
    }
    let template;
    try {
        template = new ItemStack(block.id, 1);
    } catch (e) {
        // hasItemForm() should have caught this; if the engine still refuses, nobody gets charged
        console.warn(`[SkyGen] shop: ${block.id} has no item form: ${e}`);
        err(player, `${block.name} cannot be given as an item. You were not charged.`);
        return back();
    }
    if (!player.getComponent("minecraft:inventory")?.container) {
        err(player, "No inventory found - you were not charged.");
        return back();
    }
    if (!takeMoney(player, cost)) {
        err(player, `You can no longer afford that - you need ${fmtMoney(cost - getMoney(player))} more.`);
        return back();
    }
    giveStack(player, template, qty);
    ok(player, `Bought ${commas(qty)}x ${block.name} for ${fmtMoney(cost)}.`);
    return back();
}

import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { fmtMoney, getMoney, MAX_MONEY } from "../core/money.js";
import { settings, setSetting } from "../core/settings.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { clip, err, menu, modal, ok } from "../core/ui.js";
import { moneyNum, parseAmount } from "../core/util.js";

import { getRank, initRanks, openRankAdmin, openRankup } from "./ranks.js";
import { reportSale, sellContainer, sellMultiplier } from "./sell.js";
import { getBoosterSeconds } from "./boosters.js";
import { migrateShopV2, openShop } from "./shop.js";
import { openShopAdmin } from "./shop_admin.js";
import { listPrices, migrateDroppedPrices, migrateEconomyV2, setPrice } from "./prices.js";
import { openGenShop } from "./genshop.js";
import "./balance.js"; // side effect: registers /bal /pay /baltop /eco

// ---------------------------------------------------------------------------------------------
// Prices admin panel (/setprice on a held item is the fast path; this is the in-game one)
// ---------------------------------------------------------------------------------------------

function pricesBody() {
    const rows = listPrices();
    if (!rows.length) return "§7Nothing is priced yet.";
    return rows.map((r) => `§f${r.id.replace("minecraft:", "")} §8- §a${fmtMoney(r.price)}`).join("\n");
}

async function editPrice(player, id, back) {
    const current = listPrices().find((r) => r.id === id)?.price ?? 0;
    const res = await modal(player, { title: id.replace("minecraft:", ""), fields: [{ key: "price", type: "text", label: "Price (0 removes)", value: String(current) }] });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const price = parseAmount(res.price);
    if (!Number.isFinite(price) || price < 0 || price > MAX_MONEY) return err(player, "Price must be a number (cents allowed: 0.05, 12.40).");
    setPrice(id, price);
    ok(player, "Price saved.");
    return back();
}

function openPricesAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    return menu(player, {
        title: "Prices",
        body: pricesBody() + "\n\n§7Tip: hold an item and run §f/setprice <price>§7 to add or change one fast.",
        buttons: listPrices().map((r) => ({ text: clip(r.id.replace("minecraft:", "")), run: () => editPrice(player, r.id, () => openPricesAdmin(player, back)) })),
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Economy settings admin panel (kill reward / death loss are edited here but paid out by
// world/combat.js - this module owns the setting, not the behaviour)
// ---------------------------------------------------------------------------------------------

const MIRROR_MODES = ["write", "two-way", "off"];
const MIRROR_LABELS = [
    "Write balances to the objective (safe)",
    "Two-way: outside score edits change balances",
    "Off: do not touch the objective",
];

async function openEcoSettings(player, back) {
    const s = settings();
    const res = await modal(player, {
        title: "Economy Settings",
        // (kill reward and % lost on death live in PvP & Combat > Combat Rules)
        fields: [
            { key: "currency", type: "text", label: "Currency symbol", value: s.currency },
            { key: "startingBalance", type: "text", label: "Starting balance for new players", value: String(s.startingBalance) },
            {
                key: "sellOnlyGenItems",
                type: "toggle",
                label: "Only items from generators can be sold\n§7On (recommended): only generator-tagged items sell, so shop blocks cannot be resold for profit.",
                value: s.sellOnlyGenItems,
            },
            {
                key: "moneyMirror",
                type: "dropdown",
                label: "Money scoreboard objective\n§7Two-way lets command blocks pay players, but resetting the objective then wipes every balance.",
                options: MIRROR_LABELS,
                value: Math.max(0, MIRROR_MODES.indexOf(s.moneyMirror)),
            },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const startingBalance = parseAmount(res.startingBalance);
    if (!Number.isFinite(startingBalance) || startingBalance < 0 || startingBalance > MAX_MONEY) return err(player, "Starting balance must be a number.");
    if (res.currency) setSetting("currency", res.currency);
    setSetting("startingBalance", startingBalance);
    setSetting("sellOnlyGenItems", !!res.sellOnlyGenItems);
    setSetting("moneyMirror", MIRROR_MODES[res.moneyMirror] ?? "write");
    ok(player, "Economy settings saved.");
    return back();
}

// ---------------------------------------------------------------------------------------------
// Module registration
// ---------------------------------------------------------------------------------------------

// {money} on the board: "1,250", "1,250.50" with cents, "3.42M" from a million up.
function formatMoney(n) {
    return moneyNum(n);
}

registerModule({
    id: "eco",
    init() {
        initRanks();
        const moved = migrateEconomyV2(); // once per world: untouched prices move to the new ladder
        if (moved) console.warn(`[SkyGen] economy v2: ${moved} sell prices moved to the new gen ladder.`);
        const dropped = migrateDroppedPrices(); // once per world: unobtainable products stop selling
        if (dropped) console.warn(`[SkyGen] economy: ${dropped} unobtainable items no longer sell.`);
        migrateShopV2(); // once per world: every tool, enchanted tools, enchanting supplies
    },
    adminMenu: [
        { id: "eco.prices", text: "Sell Prices\n§8what gen items sell for", icon: "textures/items/emerald", open: openPricesAdmin },
        { id: "eco.shop", text: "Shop Editor\n§8categories, block prices", icon: "textures/ui/icon_recipe_item", open: openShopAdmin },
        { id: "eco.ranks", text: "Rank Ladder\n§8/rankup ranks", icon: "textures/ui/permissions_op_crown", open: openRankAdmin },
        { id: "eco.settings", text: "Economy Settings\n§8currency, start money", icon: "textures/ui/settings_glyph_color_2x", open: openEcoSettings },
    ],
    playerMenu: [
        { text: "Gen Shop", icon: "textures/items/egg", group: "economy", open: openGenShop },
        { text: "Shop", icon: "textures/items/emerald", open: openShop },
        {
            text: "Sell All",
            icon: "textures/items/iron_pickaxe",
            open: (player, back) => {
                const container = player.getComponent("minecraft:inventory")?.container;
                if (!container) {
                    err(player, "No inventory found.");
                    return back?.();
                }
                reportSale(player, sellContainer(player, container), (text) => err(player, text));
                return back?.();
            },
        },
        { text: "Rank Up", icon: "textures/ui/permissions_op_crown", open: (player, back) => openRankup(player, back) },
    ],
    // Runs for every player on every HUD pass, so it reads the rank once and derives the
    // multiplier from it rather than going back to the player's dynamic properties a second time.
    hud(player) {
        const seconds = getBoosterSeconds(player);
        const rank = getRank(player);
        const mult = sellMultiplier(player);
        return {
            money: formatMoney(getMoney(player)),
            rank: rank.name,
            multiplier: mult.toFixed(2),
            booster: seconds > 0 ? `${mult.toFixed(2)}x (${Math.ceil(seconds / 60)}m)` : "none",
        };
    },
});

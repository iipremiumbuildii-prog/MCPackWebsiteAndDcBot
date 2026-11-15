// echest/screens.js - the player side: /echest and Menu > Gens & Shop > Ender Chest Slots (unlocked
// X/27, the next slot's price, Buy), and the buy confirm drawn like a chest: 3 rows of 9 tiles, green
// Buy on the left, the lock in the middle, red Cancel on the right (the owner's picture). The grid is
// the casino's grid9 layout (casino/look.js + RP/ui/server_form.json); without the resource pack the
// same form is a plain list of 27 buttons, which still works.
import { casinoTitle } from "../casino/look.js";
import { fmtMoney, getMoney } from "../core/money.js";
import { err, menu, ok } from "../core/ui.js";
import { buySlot } from "./buy.js";
import { echestCfg, nextSlot, slotPrice, unlockedCount } from "./config.js";
import { SLOTS } from "./ids.js";

export const LOCK_ICON = "textures/items/locked_slot";
export const BUY_ICON = "textures/blocks/concrete_lime";
export const CANCEL_ICON = "textures/blocks/concrete_red";
export const GRID_TITLE = "BUY ENDER CHEST SLOT?";

/** What tile `i` (0-26, row by row) of the confirm does: "buy" (columns 0-3), "lock" (4), "cancel" (5-8). */
export function gridTile(i) {
    const col = i % 9;
    return col <= 3 ? "buy" : col === 4 ? "lock" : "cancel";
}

function gridTitle() {
    try {
        return casinoTitle("grid9", GRID_TITLE);
    } catch {
        return GRID_TITLE; // an older look.js without grid9: the plain list still works
    }
}

/**
 * Ask "buy slot N for $X?" on the chest grid. `wait` = how many ticks the form keeps retrying while
 * another screen is up (the ender chest after a click). Resolves true for Buy, false for Cancel or
 * closing. A tap on the lock in the middle shows the grid again (at most 5 times).
 */
export async function askBuy(player, slot, price, wait = 200) {
    for (let tries = 0; tries < 5; tries++) {
        // No back / closeText: exactly 27 tiles, 3 full rows of the grid.
        const chosen = await menu(player, {
            title: gridTitle(),
            body: [`§fEnder chest slot §e${slot}§f of ${SLOTS}`, `§fPrice: §a${fmtMoney(price)}`, `§7You have ${fmtMoney(getMoney(player))}`, "§aGreen = Buy   §cRed = Cancel"].join("\n"),
            buttons: Array.from({ length: SLOTS }, (_, i) => {
                const kind = gridTile(i);
                return { text: "", icon: kind === "buy" ? BUY_ICON : kind === "lock" ? LOCK_ICON : CANCEL_ICON, kind };
            }),
            wait,
        });
        if (!chosen) return false;
        if (chosen.kind !== "lock") return chosen.kind === "buy";
        wait = 200; // the ender chest is long closed by now
    }
    return false;
}

/** Confirm, then buy through buy.js (which re-checks the slot and price) and tell the player. */
export async function confirmAndBuy(player, slot, price, wait) {
    if (!(await askBuy(player, slot, price, wait))) return false;
    const res = buySlot(player, slot, price);
    if (!res.ok) {
        err(player, res.reason);
        return false;
    }
    ok(player, `Ender chest slot ${slot} unlocked for ${fmtMoney(price)}. You have ${slot}/${SLOTS} slots.`);
    return true;
}

// Button texts, exported so tests can pick them without copying colour codes.
export const ECHEST_BUTTONS = {
    buy: (slot, price) => `§2Buy Slot ${slot}\n§8${fmtMoney(price)}`,
    prices: "Price List\n§8every slot's price",
};

function priceList(player, back) {
    const cfg = echestCfg();
    const have = unlockedCount(player, cfg);
    const lines = [];
    for (let s = cfg.start + 1; s <= SLOTS; s++) lines.push(`${s <= have ? "§a" : "§f"}Slot ${s}: ${fmtMoney(slotPrice(s, cfg))}${s <= have ? " §7(yours)" : ""}`);
    return menu(player, { title: "Ender Chest Prices", body: lines.join("\n") || "§7Every slot is free.", buttons: [], back });
}

/** The player screen: unlocked X/27, the next slot and its price, Buy (with the grid confirm). */
export function openEchest(player, back) {
    const cfg = echestCfg();
    const again = () => openEchest(player, back);
    if (!cfg.enabled) {
        return menu(player, { title: "Ender Chest Slots", body: "§7Every ender chest slot is open on this server - there is nothing to buy.", buttons: [], back, closeText: back ? undefined : "Close" });
    }
    const have = unlockedCount(player, cfg);
    const next = nextSlot(player, cfg);
    const body = [
        `§fUnlocked: §e${have}/${SLOTS}§f ender chest slots`,
        next ? `§fNext: slot §e${next.slot}§f for §a${fmtMoney(next.price)}` : "§aYou have every slot!",
        `§7Your cash: ${fmtMoney(getMoney(player))}`,
        "",
        "§7Locked slots show a red lock in your ender chest. Click one to buy the next slot there too.",
        "§7Slots unlock in order, and each costs more than the last.",
    ].join("\n");
    return menu(player, {
        title: "Ender Chest Slots",
        body,
        buttons: [
            next && {
                text: ECHEST_BUTTONS.buy(next.slot, next.price),
                icon: LOCK_ICON,
                run: async () => {
                    await confirmAndBuy(player, next.slot, next.price);
                    return again();
                },
            },
            { text: ECHEST_BUTTONS.prices, icon: "textures/items/paper", run: () => priceList(player, again) },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
}

// market/index.js - the player market: Auction House (/ah), Coinflip (/coinflip) and a safe
// two-player Trade (/trade). main.js imports this for side effects.
//
// Where the money and items are at every moment (the anti-dupe contract):
//   - a listing's item and an auction's highest bid live in the "market_ah" Store,
//   - a coinflip's stakes live in "market_cf" (decided flips too, until they are paid),
//   - anything owed to a player lives in their collection box ("market_box"),
//   - a trade holds nothing: both inventories are only touched in the single swap step.
// Each of those Stores is flushed the moment a change is made, before anything is handed out.
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every, safe } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { err, flow } from "../core/ui.js";
import { sweepListings } from "./ah.js";
import { openMarketAdmin } from "./ah_admin.js";
import { DEFAULT_VIEW, openAuctionHouse, openBox, openBrowse, openSearch, setAdminOpener } from "./ah_menu.js";
import { openMine, openSell } from "./ah_sell.js";
import { onJoin } from "./box.js";
import { openCoinflipMenu, startCoinflip, sweepFlips } from "./coinflip.js";
import { onTradeLeave, sweepTrades } from "./trade.js";
import { openTradeMenu, sendRequest } from "./trade_menu.js";

setAdminOpener(openMarketAdmin);

const AH_ACTIONS = ["browse", "sell", "mine", "collect", "search"];

command(
    {
        name: "ah",
        description: "Open the auction house (browse, sell the item in your hand, your listings, collection box)",
        params: [{ name: "action", type: "enum", values: AH_ACTIONS, optional: true }],
    },
    (ctx, action) =>
        flow(ctx.player, (p) => {
            switch (action) {
                case "browse":
                    return openBrowse(p, DEFAULT_VIEW, undefined);
                case "sell":
                    return openSell(p, undefined);
                case "mine":
                    return openMine(p, undefined);
                case "collect":
                    return openBox(p, undefined);
                case "search":
                    return openSearch(p, undefined);
                default:
                    return openAuctionHouse(p, undefined);
            }
        }),
);

command(
    {
        name: "coinflip",
        description: "Start a coinflip for an amount, or open the coinflip menu",
        params: [{ name: "amount", type: "string", optional: true }],
    },
    (ctx, amount) => {
        if (amount === undefined) return flow(ctx.player, (p) => openCoinflipMenu(p, undefined));
        return startCoinflip(ctx.player, amount);
    },
);

command(
    {
        name: "trade",
        description: "Send (or accept) a trade request, or open your current trade",
        params: [{ name: "player", type: "player", optional: true }],
    },
    (ctx, players) => {
        if (players === undefined) return flow(ctx.player, (p) => openTradeMenu(p, undefined));
        const target = players[0];
        if (!target) return err(ctx.player, "That player is not online.");
        if (players.length > 1) return err(ctx.player, "Pick one player to trade with.");
        return sendRequest(ctx.player, target);
    },
);

function initMarket() {
    world.afterEvents.playerSpawn.subscribe(
        safe("market.join", (ev) => {
            if (ev.initialSpawn) onJoin(ev.player);
        }),
    );
    world.afterEvents.playerLeave.subscribe(safe("market.leave", (ev) => onTradeLeave(ev.playerId, ev.playerName)));
    // Once a second: end listings, refund stale coinflips, pay flips whose animation a restart
    // interrupted, and expire trade requests / idle trades.
    const sweep = () => {
        sweepListings();
        sweepFlips();
        sweepTrades();
    };
    every(20, "market.sweep", sweep);
}

registerModule({
    id: "market",
    init: initMarket,
    adminMenu: { text: "Market", icon: "textures/items/emerald", open: openMarketAdmin },
    playerMenu: [
        { text: "Auction House", icon: "textures/items/gold_ingot", group: "economy", open: openAuctionHouse },
        { text: "Coinflip", icon: "textures/items/emerald", group: "economy", open: openCoinflipMenu },
        { text: "Trade", icon: "textures/items/emerald", group: "economy", open: openTradeMenu },
    ],
});

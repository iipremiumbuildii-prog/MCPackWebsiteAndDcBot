// Scenario tests for market/ (auction house, coinflip, trade). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.market.test.mjs
// Every flow a player drives goes through the form mock (an unanswered form fails the test).
// NOT covered here: durability / dye colour round trips and enchantments inside inventories (the
// mock has no durability or dyeable component, and its ItemStack.clone() drops enchantments), item
// icons, and real-engine form timing (UserBusy while chat is open).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const MARKET = fileURLToPath(new URL("../../BP/scripts/market/ah.js", import.meta.url));
if (!existsSync(MARKET)) {
    test("SKIP market (no BP/scripts/market/ah.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    await import("../../BP/scripts/market/index.js");
    const cfg = await import("../../BP/scripts/market/config.js");
    const ah = await import("../../BP/scripts/market/ah.js");
    const box = await import("../../BP/scripts/market/box.js");
    const ahMenu = await import("../../BP/scripts/market/ah_menu.js");
    const ahSell = await import("../../BP/scripts/market/ah_sell.js");
    const ahAdmin = await import("../../BP/scripts/market/ah_admin.js");
    const cf = await import("../../BP/scripts/market/coinflip.js");
    const trade = await import("../../BP/scripts/market/trade.js");
    const tradeMenu = await import("../../BP/scripts/market/trade_menu.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    H.fireStartup();
    H.fireWorldLoad();
    getModule("market").init();

    let clock = 1_700_000_000_000;
    let dice = 0.1; // < 0.5: the coinflip's creator wins
    cfg.setMarketTestHooks({ now: () => clock, random: () => dice });

    // -------------------------------------------------------------------------------------------
    // helpers
    // -------------------------------------------------------------------------------------------
    const inv = (p) => p.getComponent("minecraft:inventory").container;
    let serial = 0;
    function player(name, money = 1000, op = false) {
        const p = H.addPlayer({ name: `${name}${++serial}`, op });
        setMoney(p, money);
        return p;
    }
    function give(p, slot, id, amount = 1, lore) {
        const s = new ItemStack(id, amount);
        if (lore) s.setLore(lore);
        inv(p).setItem(slot, s);
    }
    function count(p, id) {
        let n = 0;
        for (let i = 0; i < 36; i++) {
            const s = inv(p).getItem(i);
            if (s?.typeId === id) n += s.amount;
        }
        return n;
    }
    function goOffline(p) {
        H.removePlayer(p);
        H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    }
    function comeBack(p) {
        H.rejoinPlayer(p);
        H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    }
    const said = (p, re) => p.messages.some((m) => re.test(m));
    const ids = () => new Set(ah.allListings().map((l) => l.id));
    const newListing = (before) => ah.allListings().find((l) => !before.has(l.id));
    async function settle() {
        for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    }
    function fresh() {
        ui.clear();
        H.clearExceptions();
    }
    function clean(label) {
        assert.equal(ui.hasUnansweredForm(), false, `${label}: ${ui.takeUnansweredFailure()}`);
        const ex = H.getExceptions();
        assert.deepEqual(ex, [], `${label} threw: ${ex[0]?.stack ?? ex[0]}`);
    }
    // Queue the answers for the sell flow: type menu, the numbers, the confirm.
    function answerSell(p, { mode = "fixed", amount, price = "500", start = "100", buyNow = "", hours = 0 } = {}) {
        const stack = inv(p).getItem(p.selectedSlotIndex);
        ui.respond(p, { selection: mode === "fixed" ? 0 : 1 });
        const values = [];
        if (stack.amount > 1) values.push(amount ?? stack.amount);
        if (mode === "fixed") values.push(price);
        else values.push(start, buyNow);
        values.push(hours);
        ui.respond(p, { formValues: values });
        ui.respond(p, { selection: 1 });
    }
    // Straight through the rules (no forms) for tests about what happens AFTER listing.
    function listDirect(p, slot, extra = {}) {
        p.selectedSlotIndex = slot;
        const prep = ah.prepareSale(p);
        assert.ok(prep.ok, prep.error);
        const r = ah.createListing(p, { slot, snap: prep.snap, cat: prep.cat, type: "fixed", amount: prep.snap.amount, price: 300, hours: 24, ...extra });
        assert.ok(r.ok, r.error);
        return r.listing;
    }

    // -------------------------------------------------------------------------------------------
    // Auction house
    // -------------------------------------------------------------------------------------------

    test("list through the sell forms, buy through the listing screen: seller offline -> price minus commission in the box, paid once on join", async () => {
        fresh();
        cfg.setMcfg("listingFee", 10);
        const seller = player("Seller");
        const buyer = player("Buyer");
        give(seller, 0, "minecraft:diamond", 64);
        seller.selectedSlotIndex = 0;
        const before = ids();
        answerSell(seller, { amount: 40, price: "1k" });
        await ahSell.openSell(seller);
        const l = newListing(before);
        assert.ok(l, `no listing: ${seller.messages.join(" | ")}`);
        assert.equal(l.item.amount, 40);
        assert.equal(l.price, 1000);
        assert.equal(inv(seller).getItem(0).amount, 24, "the rest of the stack stays in the slot");
        assert.equal(getMoney(seller), 990, "listing fee taken");

        goOffline(seller);
        ui.respond(buyer, { selection: 0 }); // Buy now
        ui.respond(buyer, { selection: 1 }); // Buy
        await ahMenu.openListing(buyer, l.id);
        assert.equal(ah.getListing(l.id), undefined, "sold listings leave the Store");
        assert.equal(getMoney(buyer), 0);
        assert.equal(count(buyer, "minecraft:diamond"), 40);
        assert.equal(box.peekBox(seller.id).money, 950, "1000 minus 5% commission is owed");
        assert.equal(getMoney(seller), 990, "an offline balance is never touched");

        comeBack(seller);
        assert.equal(getMoney(seller), 1940, "credited on join");
        assert.equal(box.peekBox(seller.id), undefined, "and the box is empty afterwards");
        assert.ok(said(seller, /bought your/), "the sale is reported on join");
        H.fireAfter("playerSpawn", { player: seller, initialSpawn: true });
        assert.equal(getMoney(seller), 1940, "a second join pays nothing twice");
        cfg.setMcfg("listingFee", 0);
        clean("list/buy");
    });

    test("two buyers racing for one listing: exactly one gets it, the other is refused at commit and keeps their money", async () => {
        fresh();
        const seller = player("RaceSeller");
        const b1 = player("RaceA");
        const b2 = player("RaceB");
        give(seller, 0, "minecraft:emerald", 10);
        const l = listDirect(seller, 0, { price: 300 });
        for (const b of [b1, b2]) {
            ui.respond(b, { selection: 0 });
            ui.respond(b, { selection: 1 });
        }
        // Both screens open on the same listing before either confirms.
        await Promise.all([ahMenu.openListing(b1, l.id), ahMenu.openListing(b2, l.id)]);
        const winners = [b1, b2].filter((b) => count(b, "minecraft:emerald") === 10);
        assert.equal(winners.length, 1, "exactly one buyer has the emeralds");
        const [winner] = winners;
        const loser = winner === b1 ? b2 : b1;
        assert.equal(count(loser, "minecraft:emerald"), 0);
        assert.equal(getMoney(winner), 700);
        assert.equal(getMoney(loser), 1000, "the loser paid nothing");
        assert.ok(said(loser, /Too late/), `loser was refused at commit: ${loser.messages.join(" | ")}`);
        assert.equal(getMoney(seller), 1000 + 285, "the seller was paid exactly once");
        assert.equal(ah.buyNow(loser, l.id, 300).ok, false, "a stale view can never buy it again");
        clean("race");
    });

    test("hotbar swap while the sell forms are open: the recorded slot is used; a changed slot lists nothing", async () => {
        fresh();
        const p = player("Swapper");
        give(p, 0, "minecraft:diamond", 64);
        give(p, 1, "minecraft:dirt", 1);
        p.selectedSlotIndex = 0;
        let before = ids();
        answerSell(p);
        const pending = ahSell.openSell(p); // slot + snapshot are fixed synchronously here
        p.selectedSlotIndex = 1; // the hotbar swap the old dupe used
        await pending;
        const l = newListing(before);
        assert.ok(l, "the diamonds were listed");
        assert.equal(l.item.typeId, "minecraft:diamond");
        assert.equal(l.item.amount, 64);
        assert.equal(inv(p).getItem(0), undefined, "taken from the recorded slot");
        assert.equal(inv(p).getItem(1)?.typeId, "minecraft:dirt", "the newly selected slot was not touched");

        // The stack in the recorded slot is swapped for a cheaper one.
        give(p, 2, "minecraft:gold_ingot", 64);
        p.selectedSlotIndex = 2;
        before = ids();
        answerSell(p);
        const pending2 = ahSell.openSell(p);
        give(p, 2, "minecraft:dirt", 64);
        await pending2;
        assert.equal(newListing(before), undefined, "nothing was listed");
        assert.equal(inv(p).getItem(2).typeId, "minecraft:dirt");
        assert.equal(inv(p).getItem(2).amount, 64, "nothing was taken");
        assert.ok(said(p, /changed while the menu was open/));

        // Part of the stack is dropped while the form is open.
        give(p, 3, "minecraft:gold_ingot", 64);
        p.selectedSlotIndex = 3;
        before = ids();
        answerSell(p);
        const pending3 = ahSell.openSell(p);
        give(p, 3, "minecraft:gold_ingot", 10);
        await pending3;
        assert.equal(newListing(before), undefined);
        assert.equal(inv(p).getItem(3).amount, 10);
        clean("hotbar swap");
    });

    test("cancel from My listings -> item in the collection box -> claimed from the box menu", async () => {
        fresh();
        const p = player("Canceller");
        give(p, 0, "minecraft:iron_ingot", 32);
        const l = listDirect(p, 0);
        assert.equal(inv(p).getItem(0), undefined);
        ui.respond(p, { selection: 0 }); // the listing
        ui.respond(p, { selection: 0 }); // Cancel listing
        ui.respond(p, { selection: 1 }); // Take down
        ui.respond(p, { canceled: true }); // My listings, re-opened
        await ahSell.openMine(p);
        assert.equal(ah.getListing(l.id), undefined);
        assert.equal(box.peekBox(p.id).items.length, 1);
        assert.equal(count(p, "minecraft:iron_ingot"), 0, "cancelled items go to the box, not straight back");

        ui.respond(p, { selection: 0 }); // Claim everything
        ui.respond(p, { canceled: true }); // box re-opened
        await ahMenu.openBox(p);
        assert.equal(count(p, "minecraft:iron_ingot"), 32);
        assert.equal(box.peekBox(p.id), undefined, "claimed exactly once");
        clean("cancel");
    });

    test("an expired listing goes to the seller's collection box", async () => {
        fresh();
        const p = player("Expirer");
        give(p, 0, "minecraft:coal", 16);
        const l = listDirect(p, 0, { hours: 1 });
        clock += 3600 * 1000 + 1;
        H.runTicks(21);
        assert.equal(ah.getListing(l.id), undefined);
        const b = box.peekBox(p.id);
        assert.equal(b.items.length, 1);
        assert.equal(b.items[0].item.amount, 16);
        assert.match(b.items[0].note, /Expired/);
        assert.ok(said(p, /expired/));
        clean("expiry");
    });

    test("bids: minimum raise, outbid refunds (online and offline), anti-snipe, auction end", async () => {
        fresh();
        const s = player("AucSeller");
        const b1 = player("AucBid1");
        const b2 = player("AucBid2");
        give(s, 0, "minecraft:netherite_ingot", 1);
        s.selectedSlotIndex = 0;
        const before = ids();
        answerSell(s, { mode: "auction", start: "100", buyNow: "1000" });
        await ahSell.openSell(s);
        const l = newListing(before);
        assert.ok(l && l.type === "auction", `auction listed: ${s.messages.join(" | ")}`);

        ui.respond(b1, { selection: 1 }); // Bid (Buy now is button 0)
        ui.respond(b1, { formValues: ["100"] });
        ui.respond(b1, { selection: 1 });
        await ahMenu.openListing(b1, l.id);
        assert.equal(getMoney(b1), 900, "the bid is held");

        assert.equal(ah.placeBid(b2, l.id, 105).ok, false, "below the minimum raise (10)");
        assert.ok(ah.placeBid(b2, l.id, 150).ok);
        assert.equal(getMoney(b2), 850);
        assert.equal(getMoney(b1), 1000, "an online outbid bidder is refunded at once");

        assert.ok(ah.placeBid(b1, l.id, 200).ok);
        assert.equal(getMoney(b2), 1000);
        goOffline(b1);
        assert.ok(ah.placeBid(b2, l.id, 300).ok);
        assert.equal(box.peekBox(b1.id).money, 200, "an offline outbid bidder is refunded to the box");
        comeBack(b1);
        assert.equal(getMoney(b1), 1000);

        assert.equal(ah.placeBid(s, l.id, 500).ok, false, "no bidding on your own auction");
        assert.equal(ah.cancelListing(s, l.id).ok, false, "an auction with bids cannot be pulled");

        clock = ah.getListing(l.id).ends - 5000;
        assert.ok(ah.placeBid(b1, l.id, 400).ok);
        assert.equal(ah.getListing(l.id).ends, clock + 30000, "a last-second bid extends the auction");
        assert.equal(getMoney(b2), 1000);

        clock = ah.getListing(l.id).ends + 1;
        H.runTicks(21);
        assert.equal(ah.getListing(l.id), undefined);
        assert.equal(box.peekBox(b1.id).items[0].item.typeId, "minecraft:netherite_ingot", "the winner's item waits in their box");
        assert.equal(getMoney(b1), 600);
        assert.equal(getMoney(s), 1000 + 380, "seller got 400 minus 5%");
        clean("bids");
    });

    test("buying or bidding on your own listing is refused", () => {
        fresh();
        const p = player("SelfBuyer");
        give(p, 0, "minecraft:gold_ingot", 8);
        give(p, 1, "minecraft:gold_ingot", 9);
        const fixed = listDirect(p, 0, { price: 50 });
        const auction = listDirect(p, 1, { type: "auction", start: 10, buyNow: 0, price: 0 });
        const r1 = ah.buyNow(p, fixed.id, 50);
        assert.equal(r1.ok, false);
        assert.match(r1.error, /own listing/);
        assert.equal(ah.placeBid(p, auction.id, 10).ok, false);
        assert.equal(getMoney(p), 1000);
        assert.ok(ah.getListing(fixed.id) && ah.getListing(auction.id));
        clean("own");
    });

    test("a full inventory sends the purchase to the collection box, never the ground", async () => {
        fresh();
        const s = player("FullSeller");
        const b = player("FullBuyer");
        give(s, 0, "minecraft:diamond", 40);
        const l = listDirect(s, 0, { price: 100 });
        for (let i = 0; i < 36; i++) give(b, i, "minecraft:dirt", 64);
        ui.respond(b, { selection: 0 });
        ui.respond(b, { selection: 1 });
        await ahMenu.openListing(b, l.id);
        assert.equal(count(b, "minecraft:diamond"), 0);
        assert.equal(box.peekBox(b.id).items[0].item.amount, 40, "it waits in the box");
        assert.ok(said(b, /collection box/));
        inv(b).setItem(5, undefined);
        ui.respond(b, { selection: 1 }); // the item itself (button 0 is Claim everything)
        ui.respond(b, { canceled: true });
        await ahMenu.openBox(b);
        assert.equal(count(b, "minecraft:diamond"), 40);
        assert.equal(box.peekBox(b.id), undefined);
        clean("full inventory");
    });

    test("excluded and unsafe items are refused; gen eggs are allowed; an admin excludes the item in hand", async () => {
        fresh();
        const p = player("Excluder");
        give(p, 0, "sg:wand", 1);
        p.selectedSlotIndex = 0;
        H.runCommand(p, "ah sell");
        H.runTicks(1);
        await settle();
        assert.ok(said(p, /cannot be sold/), p.messages.join(" | "));

        give(p, 0, "minecraft:coal_ore", 3, ["§7Place it to start a generator.", "§8#coal"]);
        assert.ok(ah.prepareSale(p).ok, "a gen egg (vanilla block + hidden lore line) may be sold");
        assert.equal(ah.prepareSale(p).cat, "eggs");
        give(p, 0, "sg:gen_coal", 1);
        assert.ok(ah.prepareSale(p).ok, "a legacy sg:gen_ egg is an egg, not a tool");
        for (const id of ["minecraft:shulker_box", "minecraft:potion", "minecraft:written_book", "minecraft:white_banner"]) {
            give(p, 0, id, 1);
            assert.equal(ah.prepareSale(p).ok, false, `${id} must be refused`);
        }

        const admin = player("MarketAdmin", 0, true);
        give(admin, 0, "minecraft:diamond", 1);
        admin.selectedSlotIndex = 0;
        ui.respond(admin, { selection: 0 }); // Exclude the item in my hand
        ui.respond(admin, { canceled: true });
        await ahAdmin.openExcluded(admin);
        assert.ok(cfg.mcfg().excluded.includes("minecraft:diamond"));
        give(p, 0, "minecraft:diamond", 5);
        const r = ah.prepareSale(p);
        assert.equal(r.ok, false);
        assert.match(r.error, /cannot be sold/);
        cfg.setMcfg("excluded", ["sg:*"]);
        assert.ok(ah.prepareSale(p).ok);
        clean("excluded");
    });

    // -------------------------------------------------------------------------------------------
    // Coinflip
    // -------------------------------------------------------------------------------------------

    test("coinflip: escrow on create and join, action-bar animation, winner paid minus tax, broadcast", async () => {
        fresh();
        cfg.setMcfg("cfBroadcastAt", 1000);
        const a = player("FlipA");
        const b = player("FlipB");
        H.runCommand(a, "coinflip 500");
        H.runTicks(1);
        const flip = cf.openFlips().find((f) => f.pid === a.id);
        assert.ok(flip, a.messages.join(" | "));
        assert.equal(getMoney(a), 500, "the stake is escrowed at once");
        assert.equal(cf.joinFlip(a, flip.id, 500).ok, false, "nobody flips against themselves");

        const others = cf.openFlips().filter((f) => f.pid !== b.id);
        ui.respond(b, { selection: 1 + others.findIndex((f) => f.id === flip.id) });
        ui.respond(b, { selection: 1 });
        await cf.openCoinflipMenu(b);
        assert.equal(getMoney(b), 500, "the joiner's stake is escrowed too");
        assert.equal(cf.getFlip(flip.id), undefined);
        H.runTicks(40);
        assert.equal(getMoney(a), 500 + 950, "pot 1000 minus 5% tax");
        assert.equal(getMoney(b), 500);
        assert.match(a.hud.actionBar ?? "", /wins/);
        assert.equal(a.hud.title, undefined, "the title channel belongs to the scoreboard");
        assert.ok(H.worldMessages().some((m) => /won/.test(m)), "big results are broadcast");
        assert.equal(cf.settleFlip(flip.id), false, "a settled flip cannot pay again");

        dice = 0.9; // the joiner wins this one
        const r = cf.createFlip(a, 200);
        assert.ok(r.ok);
        assert.ok(cf.joinFlip(b, r.flip.id, 200).ok);
        H.runTicks(40);
        assert.equal(getMoney(b), 500 - 200 + 380);
        dice = 0.1;
        cfg.setMcfg("cfBroadcastAt", 10000);
        clean("coinflip");
    });

    test("coinflip: cancel refunds, expiry refunds (to the box when offline), min/max and open limits", async () => {
        fresh();
        const a = player("FlipC");
        const r = cf.createFlip(a, 300);
        assert.ok(r.ok);
        assert.equal(getMoney(a), 700);
        const others = cf.openFlips().filter((f) => f.pid !== a.id);
        ui.respond(a, { selection: 1 + others.length }); // own flip (listed after everyone else's)
        ui.respond(a, { selection: 1 });
        ui.respond(a, { canceled: true }); // menu re-opened
        await cf.openCoinflipMenu(a);
        assert.equal(cf.getFlip(r.flip.id), undefined);
        assert.equal(getMoney(a), 1000);

        assert.equal(cf.createFlip(a, 50).ok, false, "below the minimum");
        assert.equal(cf.createFlip(a, 2e9).ok, false, "above the maximum");
        for (let i = 0; i < 3; i++) assert.ok(cf.createFlip(a, 100).ok);
        assert.equal(cf.createFlip(a, 100).ok, false, "at most 3 open flips");
        for (const f of cf.openFlips().filter((x) => x.pid === a.id)) assert.ok(cf.cancelFlip(a, f.id).ok);
        assert.equal(getMoney(a), 1000);

        const c = player("FlipD");
        const r2 = cf.createFlip(c, 200);
        goOffline(c);
        clock += 31 * 60000;
        H.runTicks(21);
        assert.equal(cf.getFlip(r2.flip.id), undefined, "expired");
        assert.equal(box.peekBox(c.id).money, 200);
        comeBack(c);
        assert.equal(getMoney(c), 1000);
        clean("coinflip cancel/expiry");
    });

    // -------------------------------------------------------------------------------------------
    // Trade
    // -------------------------------------------------------------------------------------------

    test("trade: /trade request -> accept form -> both build offers -> both confirm -> swapped", async () => {
        fresh();
        const a = player("TradeA", 500);
        const b = player("TradeB", 500);
        give(a, 0, "minecraft:diamond", 10);
        give(b, 0, "minecraft:dirt", 3);
        give(b, 2, "minecraft:emerald", 5);
        ui.respond(b, { selection: 0 }); // the request prompt: Accept
        ui.respond(a, { canceled: true }); // trade windows open for both
        ui.respond(b, { canceled: true });
        H.runCommand(a, `trade ${b.name}`);
        H.runTicks(1);
        await settle();
        assert.ok(trade.sessionOf(a.id) && trade.sessionOf(a.id) === trade.sessionOf(b.id), a.messages.join(" | "));

        ui.respond(a, { selection: 0 }); // Edit my offer
        ui.respond(a, { formValues: [true, "100"] }); // diamonds + 100
        ui.respond(a, { canceled: true });
        await tradeMenu.openTradeWindow(a);
        ui.respond(b, { selection: 0 });
        ui.respond(b, { formValues: [false, true, "0"] }); // the emeralds only
        ui.respond(b, { canceled: true });
        await tradeMenu.openTradeWindow(b);
        assert.equal(trade.confirmTrade(a, 1).ok, false, "a confirm from an older screen is refused");

        ui.respond(a, { selection: 1 }); // Confirm trade
        await tradeMenu.openTradeWindow(a);
        assert.equal(count(a, "minecraft:diamond"), 10, "nothing moves on one confirm");
        ui.respond(b, { selection: 1 });
        await tradeMenu.openTradeWindow(b);

        assert.equal(count(a, "minecraft:emerald"), 5);
        assert.equal(count(a, "minecraft:diamond"), 0);
        assert.equal(count(b, "minecraft:diamond"), 10);
        assert.equal(count(b, "minecraft:emerald"), 0);
        assert.equal(count(b, "minecraft:dirt"), 3, "unoffered items stay put");
        assert.equal(getMoney(a), 400);
        assert.equal(getMoney(b), 600);
        assert.equal(trade.sessionOf(a.id), undefined);
        clean("trade");
    });

    test("trade: a slot that changed before the last confirm cancels the trade with nothing moved", async () => {
        fresh();
        const a = player("TradeC", 500);
        const b = player("TradeD", 500);
        give(a, 0, "minecraft:diamond", 10);
        give(b, 2, "minecraft:emerald", 5);
        assert.ok(trade.requestTrade(a, b).ok);
        assert.ok(trade.acceptTrade(b, a.id).ok);
        assert.ok(trade.setOffer(a, [0], 0).ok);
        assert.ok(trade.setOffer(b, [2], 50).ok);
        assert.ok(trade.confirmTrade(a, trade.sessionOf(a.id).version).ok);
        give(a, 0, "minecraft:diamond", 9); // one diamond quietly removed
        ui.respond(b, { selection: 1 }); // B confirms through the window
        await tradeMenu.openTradeWindow(b);
        assert.equal(count(a, "minecraft:diamond"), 9);
        assert.equal(count(a, "minecraft:emerald"), 0);
        assert.equal(count(b, "minecraft:emerald"), 5);
        assert.equal(count(b, "minecraft:diamond"), 0);
        assert.equal(getMoney(a), 500);
        assert.equal(getMoney(b), 500);
        assert.equal(trade.sessionOf(a.id), undefined, "the trade is over");
        assert.ok(said(a, /offer changed/) && said(b, /nothing moved/));
        clean("trade changed");
    });

    test("trade: leaving cancels; one trade at a time; request cooldown", () => {
        fresh();
        const a = player("TradeE");
        const b = player("TradeF");
        const c = player("TradeG");
        give(a, 0, "minecraft:diamond", 4);
        assert.ok(trade.requestTrade(a, b).ok);
        const again = trade.requestTrade(a, c);
        assert.equal(again.ok, false);
        assert.match(again.error, /Wait/);
        assert.ok(trade.acceptTrade(b, a.id).ok);
        const busy = trade.requestTrade(c, a);
        assert.equal(busy.ok, false);
        assert.match(busy.error, /already trading/);
        assert.ok(trade.setOffer(a, [0], 0).ok);
        goOffline(b);
        assert.equal(trade.sessionOf(a.id), undefined);
        assert.ok(said(a, /left/));
        assert.equal(count(a, "minecraft:diamond"), 4);
        comeBack(b);
        clean("trade leave");
    });

    // -------------------------------------------------------------------------------------------
    // Admin
    // -------------------------------------------------------------------------------------------

    test("admin: settings form (bad input saves nothing), listing limit, remove a listing, stats screen", async () => {
        fresh();
        const admin = player("AhAdmin", 0, true);
        const form = (fee) => [true, fee, 10, "3", "miner=4", "2, 12", "12", "5", "1m", true, "20", 5, "30", "400", true];
        ui.respond(admin, { selection: 0 }); // Auction house settings
        ui.respond(admin, { formValues: form("25") });
        ui.respond(admin, { canceled: true }); // admin menu re-opened
        await ahAdmin.openMarketAdmin(admin);
        const c = cfg.mcfg();
        assert.equal(c.listingFee, 25);
        assert.equal(c.commissionPct, 10);
        assert.equal(c.maxListings, 3);
        assert.deepEqual(c.rankLimits, { miner: 4 });
        assert.deepEqual(c.durations, [2, 12]);
        assert.equal(c.maxPrice, 1e6);
        ui.respond(admin, { selection: 0 });
        ui.respond(admin, { formValues: form("lots") });
        ui.respond(admin, { canceled: true });
        await ahAdmin.openMarketAdmin(admin);
        assert.equal(cfg.mcfg().listingFee, 25, "a bad number saves nothing");

        const s = player("LimitSeller");
        for (let i = 0; i < 4; i++) give(s, i, "minecraft:emerald", 7 + i);
        const listed = [0, 1, 2].map((i) => listDirect(s, i, { price: 100 }));
        s.selectedSlotIndex = 3;
        const prep = ah.prepareSale(s);
        const fourth = ah.createListing(s, { slot: 3, snap: prep.snap, cat: prep.cat, type: "fixed", amount: prep.snap.amount, price: 100, hours: 2 });
        assert.equal(fourth.ok, false);
        assert.match(fourth.error, /3 of your 3/);
        assert.equal(getMoney(s), 1000 - 75, "three listing fees");

        const rmSeller = player("RmSeller");
        const bidder = player("RmBidder");
        give(rmSeller, 0, "minecraft:quartz", 12);
        const l = listDirect(rmSeller, 0, { type: "auction", start: 40, buyNow: 0, price: 0, hours: 2 });
        assert.ok(ah.placeBid(bidder, l.id, 50).ok);
        ui.respond(admin, { selection: 1 }); // Remove (admin); Bid is button 0
        ui.respond(admin, { selection: 1 });
        await ahMenu.openListing(admin, l.id);
        assert.equal(ah.getListing(l.id), undefined);
        assert.equal(box.peekBox(rmSeller.id).items[0].item.typeId, "minecraft:quartz", "the item goes to the seller's box");
        assert.equal(getMoney(bidder), 1000, "the held bid is refunded");

        ui.respond(admin, { selection: 6 }); // Market stats
        ui.respond(admin, { canceled: true });
        await ahAdmin.openMarketAdmin(admin);
        for (const k of ["listingFee", "commissionPct", "maxListings", "rankLimits", "durations", "defaultDuration", "minPrice", "maxPrice", "minBidStep", "maxTotalListings"]) {
            cfg.setMcfg(k, cfg.MARKET_DEFAULTS[k]);
        }
        for (const x of listed) ah.cancelListing(s, x.id);
        clean("admin");
    });

    // -------------------------------------------------------------------------------------------
    // Restart
    // -------------------------------------------------------------------------------------------

    test("a script restart mid-listing, mid-bid, mid-flip and with money owed loses nothing and pays nothing twice", async () => {
        fresh();
        const s = player("RsSeller");
        const bidder = player("RsBidder");
        const buyer = player("RsBuyer", 5000);
        const fa = player("RsFlipA");
        const fb = player("RsFlipB");
        const away = player("RsAway");
        give(s, 0, "minecraft:gold_ingot", 64);
        give(s, 1, "minecraft:iron_ingot", 16);
        give(away, 0, "minecraft:lapis_lazuli", 20);
        const auction = listDirect(s, 0, { type: "auction", start: 100, buyNow: 900, price: 0 });
        const fixed = listDirect(s, 1, { price: 300 });
        const awayListing = listDirect(away, 0, { price: 250 });
        assert.ok(ah.placeBid(bidder, auction.id, 200).ok);
        goOffline(away);
        assert.ok(ah.buyNow(buyer, awayListing.id, 250).ok);
        const flip = cf.createFlip(fa, 500).flip;
        assert.ok(cf.joinFlip(fb, flip.id, 500).ok); // decided, animation not yet played

        H.reloadScripts();
        const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=2");
        await import("../../BP/scripts/market/index.js?sgreload=2");
        const cfg2 = await import("../../BP/scripts/market/config.js?sgreload=2");
        const ah2 = await import("../../BP/scripts/market/ah.js?sgreload=2");
        const box2 = await import("../../BP/scripts/market/box.js?sgreload=2");
        const cf2 = await import("../../BP/scripts/market/coinflip.js?sgreload=2");
        cfg2.setMarketTestHooks({ now: () => clock, random: () => dice });
        H.fireWorldLoad();
        modules2.getModule("market").init();

        assert.equal(ah2.getListing(auction.id)?.bid, 200, "the auction and its held bid survived");
        assert.ok(ah2.getListing(fixed.id), "the fixed listing survived");
        assert.equal(box2.peekBox(away.id)?.money, 237.5, "money owed to an offline seller survived (250 - 5% = $237.50, cents kept)");
        assert.ok(cf2.flippingNow().some((f) => f.id === flip.id), "the decided flip survived");

        assert.ok(ah2.buyNow(buyer, auction.id, 900).ok);
        assert.equal(getMoney(bidder), 1000, "the held bid was refunded after the restart");
        assert.ok(ah2.buyNow(buyer, fixed.id, 300).ok);
        assert.equal(count(buyer, "minecraft:gold_ingot"), 64);
        assert.equal(count(buyer, "minecraft:iron_ingot"), 16);
        assert.equal(getMoney(s), 1000 + 855 + 285);

        clock += 10000;
        H.runTicks(21); // the new sweeper pays the interrupted flip
        assert.equal(getMoney(fa), 500 + 950);
        assert.equal(cf2.settleFlip(flip.id), false);
        comeBack(away);
        assert.equal(getMoney(away), 1237.5);
        clean("restart");
    });

    await run();
}

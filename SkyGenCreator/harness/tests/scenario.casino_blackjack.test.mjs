// Scenario tests for casino/blackjack.js (in-game money only): every rule branch with a rigged shoe
// (the rng is stubbed so the next cards are exactly the ones named), the screens and the money through
// the casino core (bet, double and split bets, payouts, the economy log), a closed form resuming the
// same hand, the idle timeout standing for the player - and the house edge: a seeded basic-strategy
// simulation must land within tolerance of the configured RTP. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_blackjack.test.mjs
// To measure the natural RTP again (NATURAL_RTP / WIN_SHARE in blackjack.js), set BJ_SIM_HANDS:
//   BJ_SIM_HANDS=20000000 node --import ./harness/register.mjs harness/tests/scenario.casino_blackjack.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

if (!existsSync(fileURLToPath(new URL("../../BP/scripts/casino/blackjack.js", import.meta.url)))) {
    test("SKIP casino blackjack (no BP/scripts/casino/blackjack.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { env, ui, shown, player, plain, first, said, logFor, fresh, clean, formOf, assertLines } = L;
    const { casino } = await L.setupCasino();
    const { getMoney } = L.M;
    const BJ = await import(`${L.S}casino/blackjack.js`);
    const { deal, applyMove, results, standAll, handTotal, cardValue, canDouble, canSplit, paysFor } = BJ;
    const ID = "blackjack";
    const CLASSIC = { win: 2, bj: 2.5 };

    // --- a rigged shoe: the next rng() calls deal exactly these cards ------------------------------
    // drawCard() picks from a fresh 6-deck shoe less the cards on the table, so the stub mirrors the
    // table: rigOn(state, ...) starts from a hand in progress; "|" marks a new round (empty table).
    const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
    const card = (name) => {
        const [r, s = "S"] = name.split("-");
        assert.ok(RANKS.includes(r) && "SHDC".includes(s), `bad card ${name}`);
        return RANKS.indexOf(r) + 13 * "SHDC".indexOf(s);
    };
    let queue = [];
    let used = [];
    const riggedRng = () => {
        let c = queue.shift();
        if (c === "|") {
            used = [];
            c = queue.shift();
        }
        if (c === undefined) throw new Error("the rigged shoe ran out: the game drew a card the test did not expect");
        const left = new Array(52).fill(BJ.DECKS);
        for (const u of used) left[u]--;
        let idx = 0;
        for (let k = 0; k < c; k++) idx += left[k];
        const n = 52 * BJ.DECKS - used.length;
        used.push(c);
        return (idx + 0.5) / n;
    };
    /** The next cards, in deal order: player, dealer up, player, dealer hole, then every draw. */
    const rig = (...names) => {
        queue = names.map((x) => (x === "|" ? x : card(x)));
        used = [];
        casino.setCasinoTestHooks({ rng: riggedRng });
    };
    const rigOn = (st, ...names) => {
        rig(...names);
        used = [...st.dealer, ...st.hands.flatMap((h) => h.cards)];
    };
    const names = (cards) => cards.map(BJ.cardName).join(" ");
    const table = (...cards) => {
        rig(...cards);
        return deal(100, CLASSIC);
    };
    const res = (st) => results(st).hands.map((h) => h.res).join(",");

    // --- basic strategy: 6 decks, dealer stands on soft 17, double after split, split once, no surrender
    function strategy(st) {
        const h = st.hands[st.cur];
        const up = cardValue(st.dealer[0]);
        const d = up === 1 ? 11 : up;
        const { total, soft } = handTotal(h.cards);
        if (canSplit(st)) {
            const v = cardValue(h.cards[0]);
            if (v === 1 || v === 8 || (v === 9 && ![7, 10, 11].includes(d)) || ([2, 3, 7].includes(v) && d <= 7) || (v === 6 && d <= 6) || (v === 4 && (d === 5 || d === 6))) return "split";
        }
        const dbl = canDouble(st);
        if (soft) {
            if (total >= 19) return "stand";
            if (total === 18) return d >= 3 && d <= 6 && dbl ? "double" : d <= 8 ? "stand" : "hit";
            const from = { 17: 3, 16: 4, 15: 4, 14: 5, 13: 5 }[total] ?? 99;
            return d >= from && d <= 6 && dbl ? "double" : "hit";
        }
        if (total >= 17) return "stand";
        if (total >= 13) return d <= 6 ? "stand" : "hit";
        if (total === 12) return d >= 4 && d <= 6 ? "stand" : "hit";
        if (total === 11) return d <= 10 && dbl ? "double" : "hit";
        if (total === 10) return d <= 9 && dbl ? "double" : "hit";
        if (total === 9) return d >= 3 && d <= 6 && dbl ? "double" : "hit";
        return "hit";
    }

    function mulberry32(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /** n basic-strategy rounds. RTP = paid / wagered (double and split bets count as wagered). */
    function simulate(n, pays, seed) {
        casino.setCasinoTestHooks({ rng: mulberry32(seed) });
        let wagered = 0;
        let paid = 0;
        let winnings = 0;
        let sp = 0; // sums for the ratio estimator's standard error
        let sb = 0;
        let spp = 0;
        let spb = 0;
        let sbb = 0;
        for (let i = 0; i < n; i++) {
            const st = deal(1, pays);
            for (let guard = 0; st.phase === "play"; guard++) {
                if (guard > 30) throw new Error("a round that never ends");
                applyMove(st, strategy(st));
            }
            const r = results(st);
            wagered += r.bet;
            paid += r.payout;
            for (const h of r.hands) if (h.res === "win" || h.res === "blackjack") winnings += h.pay - h.bet;
            sp += r.payout;
            sb += r.bet;
            spp += r.payout * r.payout;
            spb += r.payout * r.bet;
            sbb += r.bet * r.bet;
        }
        const R = paid / wagered;
        const varD = (spp - 2 * R * spb + R * R * sbb) / (n - 1); // Var(payout - R * bet), mean ~ 0
        const se = Math.sqrt(varD / n) / (sb / n);
        return { rtp: R, winShare: winnings / wagered, perInitial: 1 + (paid - wagered) / n, se };
    }

    test("cards: names, values, soft and hard totals, blackjack; suits are letters (the fonts have no suit glyphs)", () => {
        assert.deepEqual([0, 12, 13 + 9, 26 + 6, 39 + 10].map(BJ.cardName), ["A-S", "K-S", "10-H", "7-D", "J-C"]);
        assert.deepEqual(["A-S", "2-H", "9-D", "10-C", "J-S", "Q-H", "K-D"].map(card).map(cardValue), [1, 2, 9, 10, 10, 10, 10]);
        const t = (...c) => handTotal(c.map(card));
        assert.deepEqual(t("A", "6"), { total: 17, soft: true });
        assert.deepEqual(t("A", "6", "10"), { total: 17, soft: false }, "the ace drops to 1 rather than bust");
        assert.deepEqual(t("A", "A", "9"), { total: 21, soft: true }, "only one ace counts 11");
        assert.deepEqual(t("K", "Q", "5"), { total: 25, soft: false });
        assert.equal(BJ.isBlackjack(["A", "K"].map(card)), true);
        assert.equal(BJ.isBlackjack(["7", "7", "7"].map(card)), false, "21 in three cards is not a blackjack");
    });

    test("the shoe: 6 decks, fresh every round, never more of a card than the shoe holds; deal order", () => {
        casino.setCasinoTestHooks({ rng: () => 0 });
        const st = { dealer: [], hands: [{ cards: [] }] };
        for (let i = 0; i < 8; i++) st.hands[0].cards.push(BJ.drawCard(st));
        assert.equal(names(st.hands[0].cards), "A-S A-S A-S A-S A-S A-S 2-S 2-S", "only six aces of spades");
        casino.setCasinoTestHooks({ rng: () => 0.9999999 });
        assert.equal(BJ.cardName(BJ.drawCard({ dealer: [], hands: [{ cards: [] }] })), "K-C");
        rig("7-H", "Q-D", "2-C", "5-S");
        const d = deal(50, CLASSIC);
        assert.equal(names(d.hands[0].cards), "7-H 2-C", "player, dealer, player, dealer");
        assert.equal(names(d.dealer), "Q-D 5-S");
        assert.deepEqual([d.phase, d.bet, d.hands[0].bet, d.win, d.bj], ["play", 50, 50, 2, 2.5]);
    });

    test("naturals: player blackjack pays 3:2 at once, dealer blackjack wins at once (peek), both = push", () => {
        let st = table("A-S", "9-H", "K-D", "7-C");
        assert.equal(st.phase, "done", "no moves after a blackjack");
        let r = results(st);
        assert.deepEqual([r.hands[0].res, r.payout, st.dealer.length], ["blackjack", 250, 2], "bet 100 -> 250, the dealer does not draw");
        st = table("10-S", "A-H", "9-D", "K-C");
        r = results(st);
        assert.deepEqual([st.phase, r.dealerBJ, r.hands[0].res, r.payout], ["done", true, "lose", 0]);
        st = table("A-S", "A-H", "Q-D", "J-C");
        assert.deepEqual([res(st), results(st).payout], ["push", 100], "both blackjack: the bet comes back");
        st = table("10-S", "A-H", "9-D", "5-C");
        assert.equal(st.phase, "play", "an ace up with no blackjack underneath: play on (no insurance)");
    });

    test("hit, bust, 21, stand; the dealer hits soft 16 and 16, stands on soft 17 and every 17", () => {
        let st = table("10-S", "9-H", "6-D", "7-C", "K-S");
        applyMove(st, "hit");
        assert.deepEqual([st.phase, res(st), results(st).payout, st.dealer.length], ["done", "bust", 0, 2], "bust: lost; the dealer does not draw");
        st = table("5-S", "9-H", "6-D", "7-C", "10-S", "5-H");
        applyMove(st, "hit");
        assert.equal(st.phase, "done", "21 stands by itself");
        assert.deepEqual([handTotal(st.dealer).total, res(st), results(st).payout], [21, "push", 100], "the dealer drew to 21: push");
        st = table("10-S", "A-H", "9-D", "5-C", "2-S");
        applyMove(st, "stand");
        assert.equal(names(st.dealer), "A-H 5-C 2-S", "soft 16 hits, soft 18 stands");
        assert.deepEqual([res(st), results(st).payout], ["win", 200], "19 beats 18: 1:1");
        st = table("10-S", "A-H", "9-D", "6-C");
        applyMove(st, "stand");
        assert.deepEqual([st.dealer.length, res(st)], [2, "win"], "soft 17 stands");
        st = table("10-S", "10-H", "7-D", "7-C");
        applyMove(st, "stand");
        assert.deepEqual([st.dealer.length, res(st), results(st).payout], [2, "push", 100], "17 v 17");
        st = table("10-S", "10-H", "7-D", "6-C", "A-D");
        applyMove(st, "stand");
        assert.deepEqual([names(st.dealer), handTotal(st.dealer).soft, res(st)], ["10-H 6-C A-D", false, "push"], "16 hits; a hard 17 stands");
        st = table("10-S", "10-H", "6-D", "6-C", "K-D");
        applyMove(st, "stand");
        assert.deepEqual([handTotal(st.dealer).total, res(st), results(st).payout], [26, "win", 200], "the dealer busts");
        st = table("10-S", "10-H", "7-D", "9-C");
        applyMove(st, "stand");
        assert.deepEqual([res(st), results(st).payout], ["lose", 0], "17 v 19");
    });

    test("double: first two cards only, doubles the bet, exactly one card; a win pays on the doubled bet", () => {
        let st = table("5-S", "6-H", "6-D", "10-C", "2-S", "10-D");
        assert.equal(canDouble(st), true);
        applyMove(st, "double");
        const h = st.hands[0];
        assert.deepEqual([h.bet, h.doubled, h.cards.length, st.phase], [200, true, 3, "done"], "one card, even on 13");
        assert.deepEqual([res(st), results(st).bet, results(st).payout], ["win", 200, 400], "13 v the dealer's 26");
        st = table("5-S", "6-H", "2-D", "10-C", "3-S");
        applyMove(st, "hit");
        assert.equal(canDouble(st), false, "not after a hit");
        applyMove(st, "double");
        assert.deepEqual([st.n, st.hands[0].cards.length, st.hands[0].bet], [1, 3, 100], "a refused move changes nothing");
    });

    test("split: a pair of one value, once; each hand its own bet, double after split; split aces get one card, 21 is no blackjack", () => {
        let st = table("8-S", "5-H", "8-D", "10-C", "3-S", "9-S", "10-H", "7-D");
        assert.equal(canSplit(st), true);
        applyMove(st, "split");
        assert.deepEqual([names(st.hands[0].cards), names(st.hands[1].cards), st.cur], ["8-S 3-S", "8-D 9-S", 0]);
        assert.deepEqual([canSplit(st), canDouble(st)], [false, true], "split once; double after split");
        applyMove(st, "double");
        assert.equal(st.cur, 1, "the second hand is played next");
        applyMove(st, "stand");
        const r = results(st);
        assert.deepEqual([st.phase, res(st), r.bet, r.payout], ["done", "win,win", 300, 600], "21 (doubled) and 17 v the dealer's 22");
        st = table("K-S", "5-H", "Q-D", "10-C");
        assert.equal(canSplit(st), true, "K and Q are one value");
        st = table("8-S", "5-H", "8-D", "10-C", "8-H", "2-S");
        applyMove(st, "split");
        assert.equal(canSplit(st), false, "a second pair is not split again");
        st = table("A-S", "5-H", "A-D", "10-C", "K-S", "9-H", "7-D");
        applyMove(st, "split");
        assert.deepEqual([st.phase, names(st.hands[0].cards), names(st.hands[1].cards)], ["done", "A-S K-S", "A-D 9-H"], "one card each, then the dealer");
        assert.deepEqual([res(st), results(st).payout], ["win,win", 400], "A-K after a split is 21, paid 1:1 (not 3:2)");
        st = table("9-S", "7-H", "9-D", "10-C", "K-S", "5-S", "Q-D");
        applyMove(st, "split");
        applyMove(st, "hit");
        applyMove(st, "stand");
        assert.deepEqual([res(st), results(st).payout, results(st).bet], ["bust,lose", 0, 200], "19 bust, 14 v 17");
    });

    test("standAll (the idle timeout): every open hand stands, the dealer finishes; a finished round is left alone", () => {
        const st = table("10-S", "9-H", "6-D", "7-C", "6-S");
        standAll(st);
        assert.deepEqual([st.phase, st.n, res(st), results(st).payout], ["done", 1, "win", 200], "16 v the dealer's 22");
        const nat = table("A-S", "9-H", "K-D", "7-C");
        standAll(nat);
        assert.deepEqual([nat.n, nat.dealer.length, res(nat)], [0, 2, "blackjack"]);
    });

    test("payouts follow the configured RTP: the default is the classic 1:1 and 3:2; lower RTP pays less per win", () => {
        assert.deepEqual(paysFor(BJ.DEFAULT_RTP), CLASSIC);
        assert.equal(casino.gameCfg(ID).rtp, BJ.DEFAULT_RTP, "Blackjack's own default RTP");
        const p97 = paysFor(97);
        assert.ok(p97.win < 2 && p97.win > 1.9, `97%: a win pays ${p97.win}x`);
        assert.ok(Math.abs((p97.bj - 1) / (p97.win - 1) - 1.5) < 0.001, "a blackjack still pays 1.5 times a win");
        assert.ok(paysFor(100).win > 2, "100%: a little over 1:1");
        assert.deepEqual(paysFor(50), { win: 1, bj: 1 }, "the floor: a win returns the stake, never less");
    });

    test(`house edge: ${process.env.BJ_SIM_HANDS ? "measure" : "200k"} seeded basic-strategy rounds land on the configured RTP`, () => {
        const measure = Number(process.env.BJ_SIM_HANDS);
        if (measure > 0) {
            const m = simulate(measure, CLASSIC, 20260928);
            console.log(`# MEASURE ${measure} hands: NATURAL_RTP ${m.rtp.toFixed(5)} WIN_SHARE ${m.winShare.toFixed(5)} per-initial-bet ${m.perInitial.toFixed(5)} se ${m.se.toFixed(5)}`);
            return;
        }
        const N = 200000;
        for (const rtp of [BJ.DEFAULT_RTP, 97, 90]) {
            const m = simulate(N, paysFor(rtp), 12345);
            const off = m.rtp - rtp / 100;
            console.log(`# blackjack RTP ${rtp}%: measured ${(m.rtp * 100).toFixed(3)}% (se ${(m.se * 100).toFixed(3)}%, per first bet ${(m.perInitial * 100).toFixed(3)}%)`);
            assert.ok(Math.abs(off) < 4 * m.se, `RTP ${rtp}%: measured ${(m.rtp * 100).toFixed(3)}%, ${(off / m.se).toFixed(1)} standard errors off`);
            assert.ok(m.se < 0.004, "200k rounds pin the RTP to well under half a percent");
        }
        const natural = simulate(N, CLASSIC, 777);
        assert.ok(Math.abs(natural.rtp - BJ.NATURAL_RTP) < 4 * natural.se, `NATURAL_RTP ${BJ.NATURAL_RTP} v measured ${natural.rtp.toFixed(5)}`);
        assert.ok(Math.abs(natural.winShare - BJ.WIN_SHARE) < 0.005, `WIN_SHARE ${BJ.WIN_SHARE} v measured ${natural.winShare.toFixed(5)}`);
    });

    // --- the game through the casino: forms, money, economy log --------------------------------------
    const play = (p, back) => casino.openGame(p, ID, back);
    const btns = (f) => f.buttons.map(first);

    test("a round: bet, table (hole card hidden, bet, multiplier, potential payout), stand, result, Play Again / Change bet", async () => {
        fresh();
        assert.match(readFileSync(new URL(`${L.S}casino/games.js`, import.meta.url), "utf8"), /^import "\.\/blackjack\.js";$/m, "games.js imports blackjack");
        assert.ok(casino.listGames().some((g) => g.id === ID && g.name === "Blackjack"));
        const p = player("Dealt", 1000);
        rig("10-S", "9-H", "Q-D", "7-C", "6-S");
        ui.respond(p, { selection: 2 }); // the $100 chip deals at once
        ui.respond(p, { selection: 1 }); // Stand
        ui.respond(p, { canceled: true });
        await play(p);
        const [tbl, done] = shown.slice(-2);
        assert.deepEqual(btns(tbl), ["Hit", "Stand", "Double", "Split", "How to play"]);
        const tb = plain(tbl.body);
        assert.match(tb, /How to play: get closer to 21/);
        assert.match(tb, /Dealer: 9-H \[\?\]/);
        assert.ok(!tb.includes("7-C"), "the hole card stays hidden");
        assert.match(tb, /You: 10-S Q-D = 20/);
        assert.match(tb, /Bet: \$100 {2}Win pays 2x = \$200/);
        assert.match(tb, /Blackjack pays 3:2/);
        assert.match(plain(done.body), /You win \$100!/);
        assert.match(plain(done.body), /Dealer: 9-H 7-C 6-S = 22 bust/);
        assert.deepEqual(btns(done), ["Play again", "Change bet", "Lobby"]);
        assert.deepEqual([L.layoutOf(tbl), L.layoutOf(done), L.titleOf(tbl)], ["table", "table", "§lBlackjack"], "the table GUI");
        assert.equal(shown.length, 3, "chips, table, result: nothing in between");
        for (const f of [tbl, done]) assertLines(f, f.title);
        assert.equal(getMoney(p), 1100);
        assert.deepEqual(logFor(p).slice(-2), [[-100, "casino blackjack"], [200, "casino blackjack win"]]);
        assert.equal(casino.activeGame(p, ID), undefined, "settled and closed");
        assert.deepEqual(casino.recentRounds(p)[0], { ...casino.recentRounds(p)[0], game: "Blackjack", bet: 100, payout: 200, detail: "win 20 vs 22" });

        rig("10-S", "A-H", "9-D", "K-C");
        ui.respond(p, { selection: 0 }); // the last-bet chip: $100
        ui.respond(p, { selection: 1 }); // Change bet -> the chips again
        ui.respond(p, { canceled: true });
        await play(p);
        assert.match(plain(shown.at(-2).body), /Dealer blackjack - you lose/, "no table: the dealer peeked");
        assert.equal(plain(shown.at(-1).buttons[0]), "$100\nlast bet");
        assert.equal(L.layoutOf(shown.at(-1)), "grid4");
        assert.equal(getMoney(p), 1000);
        clean("round");
    });

    test("double and split through the forms take their extra bets through the core", async () => {
        fresh();
        const p = player("Doubler", 1000);
        rig("5-S", "6-H", "6-D", "10-C", "10-H", "9-S");
        ui.respond(p, { selection: 2 }); // the $100 chip deals at once
        ui.respond(p, { selection: 2 }); // Double
        ui.respond(p, { canceled: true });
        await play(p);
        assert.equal(getMoney(p), 1200, "200 on the table, 400 back");
        assert.deepEqual(logFor(p).slice(-3), [[-100, "casino blackjack"], [-100, "casino blackjack"], [400, "casino blackjack win"]]);
        assert.match(plain(shown.at(-1).body), /You: 5-S 6-D 10-H = 21 \(doubled\) win/);

        const q = player("Splitter", 1000);
        rig("8-S", "5-H", "8-D", "10-C", "3-S", "9-S", "10-H", "7-D");
        ui.respond(q, { selection: 2 }); // the $100 chip deals at once
        ui.respond(q, { selection: 3 }); // Split
        ui.respond(q, { selection: 2 }); // Double hand 1 (8 3)
        ui.respond(q, { selection: 1 }); // Stand hand 2 (8 9)
        ui.respond(q, { canceled: true });
        await play(q);
        const [, split1, hand2, done] = shown.slice(-4); // the pair, hand 1 after the split, hand 2, the result
        assert.deepEqual(btns(split1), ["Hit", "Stand", "Double", "How to play"], "no second split");
        assert.match(plain(hand2.body), /Hand 1: 8-S 3-S 10-H = 21 \(doubled\)/);
        assert.match(plain(hand2.body), /Hand 2: 8-D 9-S = 17 < your move/);
        assert.match(plain(hand2.body), /Bet: \$300 \(2 hands\)/);
        assert.match(plain(done.body), /You win \$300!/);
        assert.equal(getMoney(q), 1300);
        assert.deepEqual(logFor(q).slice(-4).map((e) => e[0]), [-100, -100, -100, 600]);
        clean("double/split");
    });

    test("closing the table keeps the hand: reopening resumes the same cards; Play Again deals a new hand at the same bet", async () => {
        fresh();
        const p = player("Leaver", 1000);
        rig("10-S", "9-H", "6-D", "7-C");
        ui.respond(p, { selection: 2 }); // the $100 chip deals at once
        ui.respond(p, { canceled: true }); // walks away from the table
        await play(p);
        const st = casino.activeGame(p, ID);
        assert.deepEqual([names(st.hands[0].cards), getMoney(p)], ["10-S 6-D", 900], "the hand is saved, the bet taken once");
        const list = await formOf(p, () => casino.openCasino(p));
        assert.ok(list.buttons.some((b) => /^Blackjack\nround in progress$/.test(plain(b.text))));

        rigOn(st, "5-S", "2-D", "|", "A-S", "9-H", "K-D", "7-C");
        const from = shown.length;
        ui.respond(p, { selection: 0 }); // Hit: 21, the dealer draws to 18
        ui.respond(p, { selection: 0 }); // Play again: $100 in one tap, dealt a blackjack
        ui.respond(p, { canceled: true });
        await play(p);
        assert.match(plain(shown[from].body), /You: 10-S 6-D = 16/, "resumed, not re-dealt");
        assert.match(plain(shown.at(-1).body), /Blackjack! You win \$150/);
        assert.equal(getMoney(p), 1000 - 100 + 200 - 100 + 250);
        assert.equal(casino.activeGame(p, ID), undefined);
        clean("resume");
    });

    test("idle for the timeout: the hand stands for the player and is paid; the casino says so", async () => {
        fresh();
        const p = player("Sleeper", 1000);
        rig("10-S", "9-H", "6-D", "7-C");
        ui.respond(p, { selection: 2 }); // the $100 chip deals at once
        ui.respond(p, { canceled: true });
        await play(p);
        rigOn(casino.activeGame(p, ID), "6-S");
        env.clock += 9 * 60000;
        casino.sweepPlayer(p);
        assert.ok(casino.activeGame(p, ID), "9 minutes: still waiting");
        env.clock += 60001;
        casino.sweepPlayer(p);
        assert.equal(casino.activeGame(p, ID), undefined);
        assert.equal(getMoney(p), 1100, "stood on 16, the dealer bust");
        assert.ok(said(p, /left open, so it was finished for you/));
        assert.ok(said(p, /Blackjack: win 16 vs 22 - paid \$200 on a \$100 bet/));
        clean("timeout");
    });

    test("no Double without the money for it; How to play; a closed game still lets a hand in progress finish", async () => {
        fresh();
        const p = player("AllIn", 100);
        rig("5-S", "6-H", "6-D", "10-C");
        ui.respond(p, { selection: 2 }); // All in $100
        ui.respond(p, { selection: 2 }); // How to play
        ui.respond(p, { selection: 0 }); // Back to the table
        ui.respond(p, { canceled: true });
        await play(p);
        const tables = shown.filter((f) => plain(f.title) === "Blackjack" && /Dealer:.*\[\?\]/.test(plain(f.body)));
        assert.equal(tables.length, 2, "the table, the rules, the table again");
        assert.deepEqual(btns(tables[1]), ["Hit", "Stand", "How to play"], "no Double: the balance is 0");
        const rules = shown.find((f) => L.titleOf(f) === "How to play");
        for (const f of shown) assert.ok(L.layoutOf(f), `every Blackjack form is a casino GUI: ${plain(f.title)}`);
        assert.match(plain(rules.body), /stands on every 17, soft 17 too/);
        assert.match(plain(rules.body), /Split.*Once per round/);
        assertLines(rules, "rules");

        casino.setGameCfg(ID, { enabled: false });
        rigOn(casino.activeGame(p, ID), "K-S");
        ui.respond(p, { selection: 1 }); // Stand: 11 v 26
        ui.respond(p, { canceled: true });
        await play(p);
        assert.equal(getMoney(p), 200, "the round in progress finished although the game is closed");
        const late = player("Late", 1000);
        await play(late, () => undefined);
        assert.ok(said(late, /Blackjack is closed/), "no new rounds");
        casino.setGameCfg(ID, { enabled: true, rtp: BJ.DEFAULT_RTP });
        clean("closed");
    });

    await run();
}

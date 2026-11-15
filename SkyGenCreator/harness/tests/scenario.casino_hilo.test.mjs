// Scenario tests for casino/hilo.js (Hi-Lo): the odds (exact, every call from every rank), every rule
// branch with a stubbed rng (right / wrong / tie / impossible calls, stale forms, cash out, the top
// multiplier, idle rounds), the screens (chips, table, resume after closing, result, Play again,
// Change bet, a round finished while its form was open) and a seeded 200k-round simulation of the
// house edge. Shared set-up: casino_lib.mjs. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_hilo.test.mjs
import assert from "node:assert/strict";
import { ActionFormData } from "../mock/server-ui.js";
import { test, run } from "./lib.mjs";

const L = await import("./casino_lib.mjs");
const { H, ui, env, shown, player, tick, plain, first, said, fresh, clean, formOf, assertLines, indexOf, logFor } = L;
const M = await L.setupCasino();
const { casino, stats } = M;
const hilo = await import(`${L.S}casino/hilo.js`);
const ID = hilo.HILO_ID;

// Stubbed rng: queued values first, then env.dice. deal(...cards) queues the next cards drawn.
const seq = [];
const stubRng = () => (seq.length ? seq.shift() : env.dice);
casino.setCasinoTestHooks({ rng: stubRng });
const deal = (...cards) => seq.push(...cards.map((c) => (c + 0.5) / hilo.CARDS));
/** Card number of `rank` (1 = ace .. 13 = king) in `suit` (0 spades, 1 hearts, 2 diamonds, 3 clubs). */
const card = (rank, suit = 0) => suit * 13 + rank - 1;
const RTP = 0.97;
const near = (a, b, label, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${label}: ${a} vs ${b}`);
const bal = (p) => M.getMoney(p);
const txt = (b) => plain(b.text ?? b); // a button of a discovered form ({ text, icon }) or of `shown` (text)
/** Start a $`bet` round whose first card is `from`. */
function started(p, from, bet = 100) {
    deal(from);
    const res = hilo.startHilo(p, bet);
    assert.ok(res.ok, `start: ${res.error}`);
    return res.state;
}

test("odds: every possible call from every rank pays back exactly the RTP; Higher on a king and Lower on an ace are not offered", () => {
    for (let r = 1; r <= 13; r++) {
        assert.equal(hilo.winRanks(r, "hi") + hilo.winRanks(r, "lo") + hilo.winRanks(r, "eq"), 13, `rank ${r}: the ranks add up`);
        for (const g of hilo.GUESSES) {
            if (!hilo.canGuess(r, g)) continue;
            near(hilo.chanceOf(r, g) * hilo.fairOdds(r, g) * RTP, RTP, `rank ${r} ${g}`);
        }
    }
    assert.deepEqual([hilo.canGuess(13, "hi"), hilo.canGuess(1, "lo"), hilo.fairOdds(13, "hi"), hilo.canGuess(7, "x")], [false, false, 0, false]);
    assert.deepEqual([hilo.fairOdds(7, "hi"), hilo.fairOdds(1, "hi"), hilo.fairOdds(5, "eq")], [13 / 6, 13 / 12, 13]);
    assert.deepEqual([hilo.isRight(card(7), "hi", card(7, 2)), hilo.isRight(card(7), "lo", card(7, 3)), hilo.isRight(card(7), "eq", card(7, 1))], [false, false, true], "a tie loses Higher and Lower");

    // Exact: two calls in a row (the likelier of Higher / Lower, else Same), from every first card,
    // over every pair of next ranks - the average payout is the RTP.
    const likely = (r) => (hilo.winRanks(r, "hi") >= hilo.winRanks(r, "lo") ? "hi" : "lo");
    for (const pick of [likely, () => "eq", (r) => (r % 2 ? likely(r) : "eq")]) {
        let ev = 0;
        for (let a = 1; a <= 13; a++) {
            const s0 = { id: "x", c: card(a), n: 0, x: 1, r: RTP, h: [] };
            for (let b = 1; b <= 13; b++) {
                const s1 = hilo.stepState(s0, pick(a), card(b));
                if (!s1.right) continue;
                for (let c = 1; c <= 13; c++) {
                    const s2 = hilo.stepState(s1.state, pick(b), card(c));
                    if (s2.right) ev += hilo.multOf(s2.state) / 13 ** 3;
                }
            }
        }
        near(ev, RTP, "two calls, exact", 1e-12);
    }
    assert.deepEqual([hilo.fmtX(2.1016), hilo.fmtX(12.61), hilo.fmtXs(6364.17), hilo.fmtX(4682082.7)], ["x2.10", "x12.61", "x6.36K", "x4.68M"]);
});

test("a round: the bet is taken and the first card drawn; one round at a time; refused bets take nothing", () => {
    fresh();
    const p = player("Hl", 1000);
    const st = started(p, card(7, 1));
    assert.deepEqual([st.c, st.n, st.x, st.r, st.h], [card(7, 1), 0, 1, RTP, []]);
    assert.deepEqual(casino.activeGame(p, ID), st, "saved on the player");
    assert.equal(casino.roundOf(p, ID).bet, 100);
    assert.equal(bal(p), 900);
    assert.match(hilo.startHilo(p, 100).error, /Finish your Hi-Lo round first/);
    assert.equal(bal(p), 900, "a second round takes nothing");
    assert.deepEqual(hilo.cashOutHilo(p, st.id).kind, "none", "no cash out before a right call");
    assert.equal(bal(p), 900);

    const poor = player("HlPoor", 50);
    assert.match(hilo.startHilo(poor, 100).error, /You need \$100/);
    assert.match(hilo.startHilo(poor, 5).error, /Bets on Hi-Lo are \$10 - /);
    assert.equal(casino.activeGame(poor, ID), undefined);
    casino.setGameCfg(ID, { enabled: false });
    assert.match(hilo.startHilo(poor, 20).error, /Hi-Lo is closed/);
    casino.setGameCfg(ID, { enabled: true });
    assert.equal(bal(poor), 50);
    casino.refundBet(p, ID);
    clean("round");
});

test("calls: Higher, Lower and Same when right raise the multiplier by fair odds; cash out pays bet x multiplier", () => {
    fresh();
    const p = player("HlWin", 1000);
    const st = started(p, card(7));
    deal(card(9, 1));
    let res = hilo.guessHilo(p, "hi", st.id);
    assert.deepEqual([res.kind, res.from, res.card, res.state.c, res.state.n, res.state.h], ["right", card(7), card(9, 1), card(9, 1), 1, [card(7)]]);
    near(res.mult, (13 / 6) * RTP, "7 higher");
    assert.deepEqual(casino.activeGame(p, ID), res.state, "saved after the step");
    deal(card(3, 2));
    res = hilo.guessHilo(p, "lo", st.id);
    near(res.mult, (13 / 6) * (13 / 8) * RTP, "then 9 lower");
    deal(card(3, 3));
    res = hilo.guessHilo(p, "eq", st.id);
    const mult = (13 / 6) * (13 / 8) * 13 * RTP;
    near(res.mult, mult, "then 3 the same");
    assert.deepEqual(res.state.h, [card(7), card(9, 1), card(3, 2)]);
    assert.equal(bal(p), 900, "nothing paid until the cash out");

    const out = hilo.cashOutHilo(p, st.id);
    const pay = M.floorMoney(100 * mult);
    assert.deepEqual([out.kind, out.settled.ok, out.settled.payout], ["cashed", true, pay]);
    assert.equal(bal(p), M.roundMoney(900 + pay));
    assert.deepEqual(logFor(p).slice(-2), [[-100, "casino hilo"], [pay, "casino hilo win"]], "both legs in the economy log");
    assert.match(casino.recentRounds(p)[0].detail, /cashed out x44\.39 \(3 right\)/);
    assert.equal(casino.activeGame(p, ID), undefined, "the round is closed");
    assert.equal(hilo.cashOutHilo(p, st.id).kind, "gone", "and cannot be paid twice");
    assert.deepEqual([stats.playerStats(p.id).played, stats.playerStats(p.id).won, stats.playerStats(p.id).wagered], [1, 1, 100]);
    clean("right");
});

test("calls: wrong calls lose the bet (ties lose Higher and Lower); impossible, unknown and stale calls change nothing", () => {
    fresh();
    const p = player("HlLose", 10000);
    const cases = [
        ["hi", card(7), card(7, 1), "tie on Higher"],
        ["lo", card(7), card(7, 2), "tie on Lower"],
        ["hi", card(7), card(2), "lower card on Higher"],
        ["lo", card(7), card(12), "higher card on Lower"],
        ["eq", card(7), card(8), "a different rank on Same"],
    ];
    for (const [g, from, next, label] of cases) {
        const before = bal(p);
        const st = started(p, from);
        deal(next);
        const res = hilo.guessHilo(p, g, st.id);
        assert.deepEqual([res.kind, res.settled.ok, res.settled.payout, res.card], ["wrong", true, 0, next], label);
        assert.equal(bal(p), before - 100, `${label}: the bet is lost`);
        assert.equal(casino.activeGame(p, ID), undefined, `${label}: the round is over`);
    }
    assert.match(casino.recentRounds(p)[0].detail, /7-S the same, got 8-S \(0 right\)/);

    const king = started(p, card(13));
    const left = seq.length;
    for (const g of ["hi", "x", undefined]) assert.equal(hilo.guessHilo(p, g, king.id).kind, "none", `king ${g}`);
    assert.equal(seq.length, left, "no card drawn for a refused call");
    assert.deepEqual(casino.activeGame(p, ID), king, "the round is untouched");
    deal(card(1));
    const right = hilo.guessHilo(p, "lo", king.id);
    assert.equal(right.kind, "right");
    assert.equal(hilo.guessHilo(p, "lo", right.state.id).kind, "none", "Lower on an ace");
    deal(card(5));
    assert.equal(hilo.guessHilo(p, "hi", "an-older-round").kind, "stale");
    assert.equal(seq.length, 1, "a stale form draws nothing");
    seq.length = 0;
    assert.equal(hilo.cashOutHilo(p, "an-older-round").kind, "stale");
    assert.ok(hilo.cashOutHilo(p, king.id).settled.ok);
    assert.equal(hilo.guessHilo(p, "hi").kind, "gone", "no round");
    clean("wrong");
});

test("top multiplier: the right call that reaches x1,000,000 cashes the round out by itself", () => {
    fresh();
    const p = player("HlTop", 1000);
    const st = started(p, card(5), 10);
    let res;
    for (let i = 1; i <= 6; i++) {
        deal(card(5, i % 4));
        res = hilo.guessHilo(p, "eq", st.id);
        if (i < 6) assert.equal(res.kind, "right", `call ${i}`);
    }
    const mult = 13 ** 6 * RTP;
    assert.equal(res.kind, "top");
    near(res.mult, mult, "six Sames");
    assert.equal(res.settled.payout, M.floorMoney(10 * mult));
    assert.equal(bal(p), M.roundMoney(990 + M.floorMoney(10 * mult)));
    assert.equal(casino.activeGame(p, ID), undefined);
    assert.ok(H.worldMessages().some((m) => /won .* on Hi-Lo/.test(plain(m))), "a big win is announced");
    clean("top");
});

test("idle rounds: resolve() cashes out at the multiplier, gives the bet back before a right call, refunds a broken round", () => {
    fresh();
    const idle = () => {
        env.clock += 10 * 60000 + 1;
        casino.sweepPlayer(a);
        casino.sweepPlayer(b);
        casino.sweepPlayer(c);
    };
    const a = player("HlIdleA", 1000);
    const b = player("HlIdleB", 1000);
    const c = player("HlIdleC", 1000);
    started(a, card(9));
    const sb = started(b, card(2));
    deal(card(11));
    const mult = hilo.guessHilo(b, "hi", sb.id).mult;
    started(c, card(4));
    casino.saveActive(c, ID, { broken: true });
    idle();
    assert.deepEqual([bal(a), casino.activeGame(a, ID)], [1000, undefined], "no right call yet: the bet back");
    assert.match(casino.recentRounds(a)[0].detail, /idle, bet back x1\.00/);
    assert.equal(bal(b), M.roundMoney(900 + M.floorMoney(100 * mult)), "cashed out at its multiplier");
    assert.match(casino.recentRounds(b)[0].detail, /idle, cashed out x1\.14 \(1 right\)/);
    assert.deepEqual([bal(c), casino.roundOf(c, ID)], [1000, undefined], "a broken round is refunded");
    assert.ok(said(b, /Hi-Lo round was left open/) && said(c, /refunded/));
    clean("idle");
});

test("RTP comes from Casino Settings and is fixed for a round when it starts", () => {
    fresh();
    const p = player("HlRtp", 1000);
    casino.setGameCfg(ID, { rtp: 90 });
    const st = started(p, card(7));
    assert.equal(st.r, 0.9);
    casino.setGameCfg(ID, { rtp: 99 });
    deal(card(1));
    near(hilo.guessHilo(p, "lo", st.id).mult, (13 / 6) * 0.9, "the round keeps 90%");
    casino.setGameCfg(ID, { rtp: 97 });
    hilo.cashOutHilo(p, st.id);
    clean("rtp");
});

test("screens: chips (one tap deals), table (closing keeps the round and reopening resumes it), a right call, cash out, Play again in one tap, Change bet", async () => {
    fresh();
    const p = player("HlUi", 1000);
    const chipsF = await formOf(p, () => hilo.openHilo(p));
    assert.equal(L.layoutOf(chipsF), "grid4", "no round: Hi-Lo opens on the chips");
    assert.match(plain(chipsF.body), /How to play: call the next card Higher, Lower or the Same/);
    assert.match(plain(chipsF.body), /Higher than a 7 is right 46% of the time and pays x2\.10; Same pays x12\.61/);

    ui.respond(p, { selection: L.chipIndex(chipsF, 100) }); // one tap: $100 and the first card
    ui.respond(p, { canceled: true }); // close the table
    deal(card(7));
    await hilo.openHilo(p);
    const table = shown.at(-1);
    assert.equal(L.layoutOf(table), "table");
    assert.deepEqual(
        table.buttons.map(txt),
        ["Higher than 7 (46%)\nx2.10 - $210.16", "Lower than 7 (46%)\nx2.10 - $210.16", "Same as 7 (8%)\nx12.61 - $1,261", "Close"],
    );
    assert.match(plain(table.body), /Bet: \$100 {3}Right calls: 0\nMake one right call to be able to cash out\.\n\nCard: \[ 7 of Spades \]/);
    assert.match(plain(table.body), /How to play:/);
    assert.equal(bal(p), 900);

    const again = await formOf(p, () => hilo.openHilo(p));
    assert.equal(again.body, table.body, "reopening shows the same card");

    shown.length = 0;
    ui.respond(p, { selection: 0 }); // Higher than 7
    ui.respond(p, { selection: 3 }); // Cash Out (after Higher, Lower and Same)
    ui.respond(p, { selection: 0 }); // Play again
    ui.respond(p, { canceled: true }); // close the new round's table
    deal(card(10, 1), card(4));
    await hilo.openHilo(p);
    assert.equal(shown.length, 4, "table, table, result, the new table: Play again deals at once");
    const [, right, result, next] = shown;
    assert.match(plain(right.body), /^Right! 7-S then 10-H - higher\.\nBet: \$100 {3}Right calls: 1\nMultiplier: x2\.10 {3}Cash out: \$210\.16/);
    assert.match(plain(right.body), /Before: 7-S/);
    assert.equal(txt(right.buttons[3]), "Cash Out\n$210.16 (x2.10)");
    assert.equal(txt(right.buttons[indexOf(right, "Higher than 10 (23%)")]), "Higher than 10 (23%)\nx9.10 - $910.72");
    assert.match(plain(result.body), /Cashed out! x2\.10 paid \$210\.16 \(\+\$110\.16\)/);
    assert.deepEqual(result.buttons.map(txt), ["Play again\nbet $100", "Change bet\npick a chip", "Lobby\nall games"]);
    assert.match(plain(next.body), /Card: \[ 4 of Spades \]/);
    assert.equal(bal(p), M.roundMoney(1000 - 100 + 210.16 - 100), "Play again took the same bet");

    shown.length = 0;
    ui.respond(p, { selection: 1 }); // Lower than 4
    ui.respond(p, { selection: 1 }); // Change bet
    ui.respond(p, { canceled: true }); // close the chips
    deal(card(9));
    await hilo.openHilo(p);
    assert.match(plain(shown[1].body), /^Wrong! After 4-S you called lower and got 9-S\. You lost \$100\./);
    assert.match(plain(shown[1].body), /Card: \[ 9 of Spades \]\nRight calls: 0\nCards: 4-S 9-S/);
    assert.match(plain(shown[2].body), /Bets: \$10 - /, "Change bet opened the chips");
    assert.equal(L.layoutOf(shown[2]), "grid4");
    assert.equal(casino.activeGame(p, ID), undefined);
    for (const f of shown) {
        assertLines(f, f.title);
        assert.ok(L.layoutOf(f), `every Hi-Lo form is a casino GUI: ${plain(f.title)}`);
    }
    clean("screens");
});

test("screens: a king has no Higher and an ace no Lower; Back keeps the round; the Casino list and /casino open Hi-Lo", async () => {
    fresh();
    const p = player("HlUi2", 1000);
    started(p, card(13, 2));
    const k = await formOf(p, () => hilo.openHilo(p));
    assert.deepEqual(k.buttons.map((x) => first(x.text)), ["Lower than K (92%)", "Same as K (8%)", "Close"]);
    assert.match(plain(k.body), /Card: \[ K of Diamonds \]/);
    assert.deepEqual(k.buttons.map((x) => x.icon).slice(0, 2), ["textures/ui/down_arrow", "textures/items/ender_eye"]);
    assertLines(k, "king table");
    casino.refundBet(p, ID);
    started(p, card(1, 3));
    const a = await formOf(p, () => hilo.openHilo(p, () => undefined));
    assert.deepEqual(a.buttons.map((x) => first(x.text)), ["Higher than A (92%)", "Same as A (8%)", "« Back"]);
    let backs = 0;
    ui.respond(p, { selection: 2 });
    await hilo.openHilo(p, () => backs++);
    assert.equal(backs, 1);
    assert.ok(casino.activeGame(p, ID), "Back keeps the round open");

    const list = await formOf(p, () => casino.openCasino(p));
    assert.equal(plain(list.buttons[indexOf(list, "Hi-Lo")].text), "Hi-Lo\nround in progress");
    casino.refundBet(p, ID);
    const list2 = await formOf(p, () => casino.openCasino(p));
    assert.equal(plain(list2.buttons[indexOf(list2, "Hi-Lo")].text), "Hi-Lo");
    assert.equal(list2.buttons[indexOf(list2, "Hi-Lo")].icon, "textures/items/painting");
    ui.respond(p, { canceled: true });
    H.runCommand(p, "/casino hilo");
    H.runTicks(1);
    await tick();
    assert.equal(L.titleOf(shown.at(-1)), "§lHi-Lo - Bet", "/casino hilo opened Hi-Lo's chips");
    assert.equal(plain(shown.at(-1).buttons[0]), "$100\nlast bet");
    clean("screens 2");
});

test("screens: a round finished by the idle sweep while its form was open is paid once and explained", async () => {
    fresh();
    const p = player("HlRace", 1000);
    const st = started(p, card(6));
    deal(card(12));
    const mult = hilo.guessHilo(p, "hi", st.id).mult;
    const realShow = ActionFormData.prototype.show;
    ActionFormData.prototype.show = function (pl) {
        ActionFormData.prototype.show = realShow;
        env.clock += 11 * 60000;
        casino.sweepPlayer(pl); // the round is cashed out while the table is on screen
        return realShow.call(this, pl);
    };
    ui.respond(p, { selection: 3 }); // Cash Out (after Higher, Lower, Same), too late
    ui.respond(p, { canceled: true });
    await hilo.openHilo(p);
    assert.equal(bal(p), M.roundMoney(900 + M.floorMoney(100 * mult)), "paid once");
    assert.match(plain(shown.at(-1).body), /That round is over - it was finished while it sat idle/);
    clean("race");
});

// --- the house edge, measured ----------------------------------------------------------------------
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

const likely = (r) => (hilo.winRanks(r, "hi") >= hilo.winRanks(r, "lo") ? "hi" : "lo");
const anyCall = (r, rand) => {
    const ok = hilo.GUESSES.filter((g) => hilo.canGuess(r, g));
    return ok[Math.floor(rand() * ok.length)];
};
// [label, call(rank, rand), right calls before cashing out]
const STRATEGIES = [
    ["likelier side, cash out after 1", likely, 1],
    ["likelier side, cash out after 2", likely, 2],
    ["likelier side, cash out after 3", likely, 3],
    ["any call, cash out after 1", anyCall, 1],
    ["Same, cash out after 1", () => "eq", 1],
];

/** Rounds played with the game's own draw and step (a $100 bet, payouts floored to the cent). */
function simulate(rounds, rtp, seed, strategies = STRATEGIES) {
    const rand = mulberry32(seed);
    casino.setCasinoTestHooks({ rng: rand });
    const per = strategies.map(() => ({ n: 0, paid: 0, sq: 0 }));
    try {
        for (let i = 0; i < rounds; i++) {
            const k = i % strategies.length;
            const [, call, target] = strategies[k];
            let st = hilo.newState(rtp);
            let back = 0;
            for (;;) {
                const step = hilo.stepState(st, call(hilo.rankOf(st.c), rand), hilo.drawCard());
                if (!step.right) break;
                st = step.state;
                if (st.n >= target || hilo.multOf(st) >= hilo.MAX_MULT) {
                    back = M.floorMoney(100 * hilo.multOf(st)) / 100;
                    break;
                }
            }
            per[k].n++;
            per[k].paid += back;
            per[k].sq += back * back;
        }
    } finally {
        casino.setCasinoTestHooks({ rng: stubRng });
    }
    const sum = (f) => per.reduce((s, x) => s + f(x), 0);
    const all = { n: sum((x) => x.n), paid: sum((x) => x.paid), sq: sum((x) => x.sq) };
    const stat = (x) => {
        const mean = x.paid / x.n;
        return { mean, se: Math.sqrt(Math.max(0, x.sq / x.n - mean * mean) / x.n) };
    };
    return { all: stat(all), per: per.map(stat) };
}

test("house edge: 200,000 seeded rounds of five strategies pay back the configured RTP (97%), and 90% when set", () => {
    const res = simulate(200000, RTP, 20260928);
    const { mean, se } = res.all;
    console.log(`# hilo sim: 200000 rounds, RTP ${(mean * 100).toFixed(3)}% (se ${(se * 100).toFixed(3)}%), configured 97%`);
    STRATEGIES.forEach(([label], i) => console.log(`#   ${label}: ${(res.per[i].mean * 100).toFixed(2)}% (se ${(res.per[i].se * 100).toFixed(2)}%)`));
    assert.ok(Math.abs(mean - RTP) < 4 * se + 0.001, `measured ${mean}, se ${se}`);
    res.per.forEach((x, i) => assert.ok(Math.abs(x.mean - RTP) < 4 * x.se + 0.001, `${STRATEGIES[i][0]}: ${x.mean} (se ${x.se})`));

    const low = simulate(60000, 0.9, 7, STRATEGIES.slice(0, 2));
    console.log(`# hilo sim at 90%: ${(low.all.mean * 100).toFixed(3)}% (se ${(low.all.se * 100).toFixed(3)}%)`);
    assert.ok(Math.abs(low.all.mean - 0.9) < 4 * low.all.se + 0.001, `90%: ${low.all.mean}`);
});

test("house edge through the real money path: 3,000 seeded rounds keep the balance, the log and the stats exact", () => {
    fresh();
    const p = player("HlSim", 1000000);
    const rand = mulberry32(99);
    casino.setCasinoTestHooks({ rng: rand });
    let paid = 0;
    const N = 3000;
    try {
        for (let i = 0; i < N; i++) {
            const st = hilo.startHilo(p, 100).state;
            const target = 1 + (i % 3);
            for (;;) {
                const res = hilo.guessHilo(p, likely(hilo.rankOf(casino.activeGame(p, ID).c)), st.id);
                if (res.kind === "wrong") break;
                if (res.state.n >= target) {
                    paid += hilo.cashOutHilo(p, st.id).settled.payout;
                    break;
                }
            }
        }
    } finally {
        casino.setCasinoTestHooks({ rng: stubRng });
    }
    paid = M.roundMoney(paid);
    console.log(`# hilo money path: ${N} rounds, paid back ${((paid / (N * 100)) * 100).toFixed(2)}%`);
    assert.equal(bal(p), M.roundMoney(1000000 - N * 100 + paid), "balance = start - bets + payouts");
    const s = stats.playerStats(p.id);
    assert.deepEqual([s.played, s.wagered, M.roundMoney(s.paid)], [N, N * 100, paid], "casino stats");
    assert.equal(casino.activeGame(p, ID), undefined);
    assert.ok(paid / (N * 100) > 0.9 && paid / (N * 100) < 1.04, "near the RTP");
    clean("money path");
});

await run();

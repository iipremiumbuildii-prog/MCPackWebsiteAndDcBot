// Scenario tests for casino/roulette.js (European single-zero roulette): every bet's numbers against an
// independent table, the exact return of every bet over all 37 pockets, a seeded 200k-spin simulation
// against the configured RTP, the money path (chips = takeBet, a spin = one settle, Clear = refund),
// the table limits, the idle sweep spinning a table, and the screens (table, pick, single number,
// result, Play Again). Uses casino_lib.mjs; run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_roulette.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";

const L = await import("./casino_lib.mjs");
const { H, ui, env, shown, player, tick, plain, first, said, fresh, clean, formOf, assertLines, indexOf, logFor } = L;
const M = await L.setupCasino();
const { casino } = M;
const R = await import(`${L.S}casino/roulette.js`);
const ID = "roulette";
R.setRouletteTestHooks({ frames: 0 });
const stubRng = () => casino.setCasinoTestHooks({ rng: () => env.dice });
const land = (x) => (env.dice = (x + 0.5) / 37); // rngInt(37) -> x
const pockets = Array.from({ length: 37 }, (_, x) => x);

// Written out by hand, independently of roulette.js.
const REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const EXPECT = {
    red: (x) => REDS.includes(x),
    black: (x) => x !== 0 && !REDS.includes(x),
    odd: (x) => x % 2 === 1,
    even: (x) => x !== 0 && x % 2 === 0,
    low: (x) => x >= 1 && x <= 18,
    high: (x) => x >= 19,
    dozen: (x, n) => x >= 12 * n - 11 && x <= 12 * n,
    column: (x, n) => x !== 0 && x % 3 === n % 3,
    number: (x, n) => x === n,
};
const ALL = [
    ...["red", "black", "odd", "even", "low", "high"].map((t) => ({ t })),
    ...[1, 2, 3].map((n) => ({ t: "dozen", n })),
    ...[1, 2, 3].map((n) => ({ t: "column", n })),
    ...pockets.map((n) => ({ t: "number", n })),
];
const BASE = { red: 2, black: 2, odd: 2, even: 2, low: 2, high: 2, dozen: 3, column: 3, number: 36 };

function mulberry32(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

test("the wheel: 18 red, 18 black, a green 0; every bet covers exactly its numbers; bad bets are refused", () => {
    assert.deepEqual([...R.RED].sort((a, b) => a - b), REDS);
    assert.deepEqual(pockets.map(R.colourWord).filter((c) => c === "Black").length, 18);
    assert.equal(R.colourWord(0), "Green");
    for (const b of ALL) {
        for (const x of pockets) assert.equal(R.betWins(b, x), EXPECT[b.t](x, b.n), `${R.betName(b)} on ${x}`);
        const hits = pockets.filter((x) => R.betWins(b, x)).length;
        assert.equal(hits, { 2: 18, 3: 12, 36: 1 }[BASE[b.t]], `${R.betName(b)} covers ${hits}`);
    }
    assert.deepEqual(ALL.filter((b) => R.betWins(b, 0)).map(R.betKey), ["number0"], "0 loses every bet but a chip on 0");
    assert.deepEqual(pockets.filter((x) => R.betWins({ t: "column", n: 1 }, x)), [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34]);
    assert.deepEqual([12, 13, 24, 25].map((x) => [1, 2, 3].find((n) => R.betWins({ t: "dozen", n }, x))), [1, 2, 2, 3]);
    for (const bad of [{ t: "toString" }, { t: "dozen", n: 4 }, { t: "red", n: 1 }, { t: "number", n: 37 }, { t: "number", n: 1.5 }, { t: "number" }, { t: "red", a: -1 }, null]) {
        assert.equal(R.validBet(bad), false, JSON.stringify(bad));
    }
    assert.equal(R.validBet({ t: "number", n: 0, a: 5 }), true);
    assert.equal(casino.getGame(ID).name, "Roulette");
    assert.equal(casino.gameCfg(ID).rtp, 97.3, "default RTP = the wheel's own 36/37");
});

test("exact return: classic x2 / x3 / x36 at the default; any other RTP scales every bet to exactly that RTP", () => {
    const r0 = casino.rtpOf(ID);
    assert.equal(R.payScale(r0), 1);
    assert.deepEqual(["red", "dozen", "column", "number"].map((t) => R.multOf(t, r0)), [2, 3, 3, 36]);
    for (const b of ALL) {
        const ev = pockets.reduce((s, x) => s + R.betPay({ ...b, a: 100 }, x, r0), 0) / 37 / 100;
        assert.ok(Math.abs(ev - 36 / 37) < 1e-12, `${R.betName(b)} returns ${ev}`);
    }
    for (const r of [0.5, 0.9, 0.95, 0.97, 0.99, 1]) {
        assert.notEqual(R.payScale(r), 1, `${r} is scaled`);
        for (const b of ALL) {
            const ev = pockets.reduce((s, x) => s + R.betPay({ ...b, a: 1e6 }, x, r), 0) / 37 / 1e6;
            assert.ok(Math.abs(ev - r) < 2e-8, `${R.betName(b)} at RTP ${r} returns ${ev}`);
        }
    }
    assert.deepEqual([R.fmtX(2), R.fmtX(1.952777), R.fmtX(36), R.fmtX(35.9999)], ["x2", "x1.95", "x36", "x35.99"]);
});

test("seeded 200k-spin simulation: a uniform wheel, and the table returns the configured RTP", () => {
    const slip = [{ t: "red" }, { t: "odd" }, { t: "high" }, { t: "dozen", n: 2 }, { t: "column", n: 3 }, { t: "number", n: 17 }].map((b) => ({ ...b, a: 100 }));
    const N = 200000;
    for (const rtp of [97.3, 95]) {
        assert.ok(casino.setGameCfg(ID, { rtp }).ok);
        const r = casino.rtpOf(ID);
        casino.setCasinoTestHooks({ rng: mulberry32(rtp === 95 ? 7 : 20260928) });
        const counts = new Array(37).fill(0);
        const per = slip.map(() => 0);
        let sum = 0;
        let sumSq = 0;
        for (let i = 0; i < N; i++) {
            const x = casino.rngInt(37);
            counts[x]++;
            let spin = 0;
            slip.forEach((b, k) => {
                const p = R.betPay(b, x, r);
                per[k] += p;
                spin += p;
            });
            const ret = spin / R.slipTotal(slip);
            sum += ret;
            sumSq += ret * ret;
        }
        const chi2 = counts.reduce((s, c) => s + (c - N / 37) ** 2 / (N / 37), 0);
        assert.ok(chi2 < 80, `pocket counts look biased (chi-square ${chi2.toFixed(1)}, 36 df)`);
        const mean = sum / N;
        const sd = Math.sqrt((sumSq / N - mean * mean) / N);
        const target = R.payScale(r) === 1 ? 36 / 37 : r;
        assert.ok(Math.abs(mean - target) < 4 * sd, `table RTP ${mean} vs ${target} (sd ${sd})`);
        slip.forEach((b, k) => {
            const m = R.multOf(b.t, r);
            const p = 1 / m / (target / m) / m; // the chance a bet wins: base / 37 numbers covered
            const chance = { 2: 18, 3: 12, 36: 1 }[BASE[b.t]] / 37;
            const betSd = m * Math.sqrt((chance * (1 - chance)) / N);
            const got = per[k] / (b.a * N);
            assert.ok(Math.abs(got - target) < 4.5 * betSd, `${R.betName(b)} RTP ${got} vs ${target}`);
            void p;
        });
        console.log(`# roulette RTP ${rtp}%: measured ${(mean * 100).toFixed(3)}% over ${N} spins (expected ${(target * 100).toFixed(3)}%, sd ${(sd * 100).toFixed(3)}), chi-square ${chi2.toFixed(1)}`);
    }
    casino.setGameCfg(ID, { rtp: 97.3 });
    stubRng();
});

test("money: chips are takeBets on one round, the same bet adds up, one settle pays the whole table", () => {
    fresh();
    stubRng();
    const p = player("Spinner", 10000);
    const a = R.placeBet(p, { t: "red" }, 100);
    assert.ok(a.ok, a.error);
    const id = a.state.id;
    for (const [bet, amt] of [[{ t: "dozen", n: 2 }, 50], [{ t: "number", n: 17 }, 10], [{ t: "column", n: 2 }, 20], [{ t: "red" }, 100]]) {
        const r = R.placeBet(p, bet, amt, id);
        assert.ok(r.ok, r.error);
    }
    const st = casino.activeGame(p, ID);
    assert.deepEqual(st.b.map((b) => [R.betKey(b), b.a]), [["red", 200], ["dozen2", 50], ["number17", 10], ["column2", 20]]);
    assert.equal(casino.roundOf(p, ID).bet, 280);
    assert.equal(M.getMoney(p), 9720);
    land(17); // black, 2nd dozen, column 2
    const out = R.spinTable(p, id);
    assert.equal(out.kind, "spun");
    assert.equal(out.number, 17);
    assert.deepEqual([out.settled.bet, out.settled.payout, out.settled.profit], [280, 150 + 360 + 60, 290]);
    assert.equal(M.getMoney(p), 10290);
    assert.equal(casino.activeGame(p, ID), undefined);
    assert.equal(R.spinTable(p, id).kind, "gone", "a spin is paid once");
    assert.equal(M.getMoney(p), 10290);
    assert.equal(casino.recentRounds(p)[0].detail, "17 Black, 3/4 bets won");
    const log = logFor(p);
    assert.deepEqual(log.at(-1), [570, "casino roulette win"]);
    assert.equal(log.filter(([, why]) => why === "casino roulette").reduce((s, [d]) => s + d, 0), -280);

    // every bet on a few pockets, through the money path
    for (const x of [0, 1, 2, 18, 19, 36]) {
        for (const b of ALL.filter((k) => k.t !== "number" || k.n === x || k.n === 0)) {
            const before = M.getMoney(p);
            assert.ok(R.placeBet(p, b, 10).ok);
            land(x);
            const s = R.spinTable(p).settled;
            const want = EXPECT[b.t](x, b.n) ? 10 * BASE[b.t] : 0;
            assert.equal(s.payout, want, `${R.betName(b)} on ${x}`);
            assert.equal(M.getMoney(p), before - 10 + want);
        }
    }
    clean("money");
});

test("money: 2,000 seeded spins through the real path pay exactly what the table says", () => {
    fresh();
    const p = player("Grinder", 1e7);
    casino.setCasinoTestHooks({ rng: mulberry32(99) });
    const slip = [{ t: "black", a: 30 }, { t: "column", n: 1, a: 20 }, { t: "number", n: 0, a: 10 }];
    let expected = M.getMoney(p);
    let paid = 0;
    for (let i = 0; i < 2000; i++) {
        let id;
        for (const b of slip) id = R.placeBet(p, b, b.a, id).state.id;
        const out = R.spinTable(p, id);
        const want = R.payoutFor(slip, out.number, casino.rtpOf(ID));
        assert.equal(out.settled.payout, want);
        paid += want;
        expected = Math.round((expected - 60 + want) * 100) / 100;
    }
    assert.equal(M.getMoney(p), expected);
    console.log(`# roulette money path: 2000 spins, paid back ${((paid / 120000) * 100).toFixed(2)}% of $120,000`);
    stubRng();
    clean("grinder");
});

test("limits: min bet, balance, 10 bets a spin, the table maximum, a closed game, stale screens, Clear Bets", () => {
    fresh();
    stubRng();
    const p = player("Limits", 5000);
    assert.match(R.placeBet(p, { t: "red" }, 5).error, /Bets on Roulette are \$10 - \$1\.00M/);
    assert.match(R.placeBet(player("Broke", 50), { t: "red" }, 100).error, /You need \$100/);
    assert.match(R.placeBet(p, { t: "dozen", n: 7 }, 10).error, /not a roulette bet/);
    let id;
    for (let n = 1; n <= 10; n++) id = R.placeBet(p, { t: "number", n }, 10, id).state.id;
    assert.match(R.placeBet(p, { t: "number", n: 11 }, 10, id).error, /takes 10 bets a spin/);
    assert.ok(R.placeBet(p, { t: "number", n: 3 }, 10, id).ok, "adding to a bet already down is fine");
    assert.equal(R.placeBet(p, { t: "red" }, 10, "old-round").stale, true);
    assert.deepEqual(R.clearTable(p, "old-round"), { ok: false, stale: true });
    const before = M.getMoney(p);
    assert.deepEqual(R.clearTable(p, id), { ok: true, amount: 110 });
    assert.equal(M.getMoney(p), before + 110);
    assert.deepEqual(logFor(p).at(-1), [110, "casino refund"]);
    assert.deepEqual(R.clearTable(p, id), { ok: false, gone: true });

    casino.setGameCfg(ID, { maxBet: 500 });
    id = R.placeBet(p, { t: "red" }, 300).state.id;
    assert.match(R.placeBet(p, { t: "black" }, 300, id).error, /table limit is \$500 a spin - you can add up to \$200/);
    assert.ok(R.placeBet(p, { t: "black" }, 200, id).ok);
    assert.match(R.placeBet(p, { t: "odd" }, 10, id).error, /table is full/);
    casino.setGameCfg(ID, { maxBet: 1000000, enabled: false });
    assert.match(R.placeBet(p, { t: "odd" }, 10, id).error, /Roulette is closed right now\. You can still spin/);
    assert.match(R.placeBet(player("Late", 500), { t: "odd" }, 10).error, /^Roulette is closed right now\.$/);
    land(0);
    const out = R.spinTable(p, id);
    assert.deepEqual([out.kind, out.settled.payout], ["spun", 0], "a closed game still spins the chips down; 0 takes red and black");
    casino.setGameCfg(ID, { enabled: true });
    clean("limits");
});

test("an idle table is spun by the sweep (result in chat); an unreadable one is refunded", () => {
    fresh();
    stubRng();
    const p = player("Idle", 1000);
    const id = R.placeBet(p, { t: "black" }, 100).state.id;
    R.placeBet(p, { t: "number", n: 2 }, 10, id);
    env.clock += 9 * 60000;
    casino.sweepPlayer(p);
    assert.ok(casino.activeGame(p, ID), "9 minutes: still on the table");
    land(2);
    env.clock += 60001;
    casino.sweepPlayer(p);
    assert.equal(casino.activeGame(p, ID), undefined);
    assert.equal(M.getMoney(p), 1000 - 110 + 200 + 360);
    assert.ok(said(p, /Roulette round was left open/));
    assert.ok(said(p, /your table was spun - the ball landed on 2 Black, \$560 came back on your \$110/), p.messages.map(plain).join(" | "));

    const q = player("Garbled", 1000);
    assert.ok(casino.takeBet(q, ID, 50).ok);
    casino.saveActive(q, ID, { id: "x", b: [{ t: "nope", a: 50 }], r: 0.97 });
    env.clock += 11 * 60000;
    casino.sweepPlayer(q);
    assert.equal(M.getMoney(q), 1000, "resolve() leaves a table it cannot read open, so core refunds it");
    clean("idle");
});

test("screens: Even Money > Red > a quick bet > Spin > result > Play Again > New Bets", async () => {
    fresh();
    stubRng();
    land(7); // 7 red
    const p = player("Walker", 1000);
    const t0 = await formOf(p, () => R.openRoulette(p));
    assertLines(t0, "empty table");
    assert.deepEqual(t0.buttons.map((b) => first(b.text)), ["Even Money", "Dozens & Columns", "Single Number", "Close"]);
    assert.match(plain(t0.body), /No chips on the table yet/);
    assert.match(plain(t0.body), /How to play: .*\(x2\).*\(x3\).*\(x36, 35 to 1\)/);
    assert.equal(plain(t0.buttons[2].text), "Single Number\none of 0 - 36: x36");
    ui.respond(p, { selection: 0 }); // Even Money
    ui.respond(p, { selection: 0 }); // Red
    ui.respond(p, { selection: 0 }); // askBet: Minimum bet $10
    ui.respond(p, { selection: 0 }); // table: Spin
    ui.respond(p, { selection: 0 }); // result: Play Again
    ui.respond(p, { selection: 1 }); // result: New Bets
    ui.respond(p, { selection: 3 }); // empty table: Close
    await R.openRoulette(p);
    for (const f of shown) assertLines(f, f.title);
    const titles = shown.map((f) => plain(f.title));
    assert.deepEqual(titles, ["Roulette", "Roulette - Even Money", "Roulette", "Roulette", "Roulette", "Roulette", "Roulette"]);
    assert.deepEqual(shown[1].buttons.map((b) => plain(b).replace("\n", " / ")).slice(0, 2), ["Red / 18 red numbers, x2", "Black / 18 black numbers, x2"]);
    assert.match(plain(shown[2].body), /Chips on Red - a win pays x2/);
    const table = plain(shown[3].body);
    assert.match(table, /\$10 on Red\. Add more bets or Spin\./);
    assert.match(table, /On the table: \$10 in 1 bet/);
    assert.match(table, /- Red: \$10 x2 = \$20/);
    assert.match(table, /Best number pays: \$20/);
    assert.equal(plain(shown[3].buttons[0]), "Spin\n$10 on 1 bet");
    const result = plain(shown[4].body);
    assert.match(result, /The ball lands on 7 Red/);
    assert.match(result, /\+ Red: \$10 -> \$20/);
    assert.match(result, /Paid \$20 on \$10 \(\+\$10\)/);
    assert.equal(plain(shown[4].buttons[0]), "Play Again\nsame bets, $10");
    assert.match(plain(shown[5].body), /Last spins: 7, 7/);
    assert.equal(M.getMoney(p), 1020);
    assert.equal(casino.activeGame(p, ID), undefined);
    clean("walk");
});

test("screens: Single Number and a dozen stay on the table after closing, reopen resumes, Clear Bets refunds", async () => {
    fresh();
    stubRng();
    const p = player("Numbers", 1000);
    ui.respond(p, { selection: 2 }); // Single Number
    ui.respond(p, { formValues: [17] });
    ui.respond(p, { selection: 1 }); // askBet: 10% = $100
    ui.respond(p, { selection: 2 }); // table (Spin first now): Dozens & Columns
    ui.respond(p, { selection: 1 }); // 2nd Dozen
    ui.respond(p, { selection: 1 }); // askBet: Same as last $100, Minimum bet $10 <-
    ui.respond(p, { canceled: true }); // closed the table
    await R.openRoulette(p);
    const modalShown = shown.length; // action forms only are recorded; the flow went on after the modal
    assert.ok(modalShown >= 5);
    const st = casino.activeGame(p, ID);
    assert.deepEqual(st.b.map((b) => [R.betName(b), b.a]), [["Number 17", 100], ["2nd Dozen", 10]]);
    assert.equal(M.getMoney(p), 890);

    const t = await formOf(p, () => casino.openGame(p, ID));
    assert.equal(first(t.buttons[0].text), "Spin", "reopening resumes the table");
    assert.match(plain(t.body), /Number 17: \$100 x36 = \$3,600/);
    assert.match(plain(t.body), /2nd Dozen: \$10 x3 = \$30/);
    assert.match(plain(t.body), /Best number pays: \$3,630/);
    shown.length = 0;
    ui.respond(p, { selection: indexOf(t, "Clear Bets") });
    ui.respond(p, { canceled: true });
    await R.openRoulette(p);
    assert.match(plain(shown.at(-1).body), /Your \$110 in chips came back/);
    assert.equal(M.getMoney(p), 1000);
    assert.equal(casino.activeGame(p, ID), undefined);
    clean("numbers");
});

test("screens: Play Again without the money goes back to the table with the reason; a scaled RTP shows its multipliers", async () => {
    fresh();
    stubRng();
    const p = player("Short", 15);
    assert.ok(R.placeBet(p, { t: "red" }, 10).ok);
    land(2);
    ui.respond(p, { selection: 0 }); // Spin
    ui.respond(p, { selection: 0 }); // Play Again
    ui.respond(p, { canceled: true });
    await R.openRoulette(p);
    assert.match(plain(shown[1].body), /You lost \$10\./);
    assert.match(plain(shown.at(-1).body), /You need \$10 for that bet - you have \$5/);
    assert.equal(M.getMoney(p), 5);

    casino.setGameCfg(ID, { rtp: 95 });
    const rich = player("Scaled", 1000);
    const f = await formOf(rich, () => R.openRoulette(rich));
    assert.deepEqual(f.buttons.slice(0, 3).map((b) => plain(b.text).split("\n")[1]), ["red, odd, 1-18: x1.95", "12 numbers: x2.92", "one of 0 - 36: x35.15"]);
    assert.doesNotMatch(plain(f.body), /35 to 1/);
    assert.ok(R.placeBet(rich, { t: "red" }, 100).ok);
    land(1);
    assert.equal(R.spinTable(rich).settled.payout, 195.27);
    casino.setGameCfg(ID, { rtp: 97.3 });
    clean("again");
});

test("the spin ticker runs along the wheel and lands on the number (action bar and title)", async () => {
    fresh();
    stubRng();
    R.setRouletteTestHooks({ frames: 6 });
    const p = player("Watcher", 1000);
    assert.ok(R.placeBet(p, { t: "number", n: 32 }, 10).ok);
    land(32);
    ui.respond(p, { selection: 0 }); // Spin
    ui.respond(p, { canceled: true }); // the result
    let done = false;
    const flow = R.openRoulette(p).then(() => (done = true));
    for (let i = 0; i < 400 && !done; i++) {
        H.runTicks(1);
        await tick(2);
    }
    await flow;
    assert.ok(done, "the result form came up after the ticker");
    assert.equal(plain(p.hud.actionBar), "The ball lands on 32 Red");
    assert.equal(plain(p.hud.titles.at(-1).text), "32");
    assert.equal(plain(p.hud.titles.at(-1).options.subtitle), "Red");
    assert.equal(M.getMoney(p), 1350);
    R.setRouletteTestHooks({ frames: 0 });
    clean("ticker");
});

await run();

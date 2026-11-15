// Scenario tests for casino/dice.js - Dice for in-game money (never real money): the rules on both
// sides for every target (a roll of exactly the target loses), the RTP proven exactly over all 10,000
// rolls and by seeded 200k-round simulations through the real roll, rounds through the real money
// path (stake, payout, economy log, stats), a cut-off round finished with its SAVED roll (reopen, idle
// timeout, unreadable -> refund) and every screen. Shared set-up: casino_lib.mjs. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_dice.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const has = (p) => existsSync(fileURLToPath(new URL(`../../BP/scripts/casino/${p}`, import.meta.url)));
if (!has("core.js") || !has("dice.js")) {
    test("SKIP casino dice (no BP/scripts/casino/dice.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { H, ui, env, shown, player, tick, plain, first, said, logFor, fresh, clean, formOf, indexOf, S } = L;
    const { casino, stats, getMoney, setMoney, toCents } = await L.setupCasino();
    const D = await import(`${S}casino/dice.js`);

    /** The next roll comes out as `n` (0 - 9999 = 0.00 - 99.99). */
    const rollAs = (n) => {
        env.dice = (n + 0.5) / D.ROLLS;
    };
    const txt = (b) => plain(b?.text ?? b); // a discovered form has { text, icon } buttons, `shown` has strings
    const lines = (f) => f.buttons.map((b) => first(txt(b)));
    const body = (f) => plain(f?.body);
    const lastForm = L.lastTitled; // by title, the casino GUI marker stripped

    /** Seeded PRNG (mulberry32): the same numbers on every machine. */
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

    /** A random pick the table offers at `rtp`, from its own seeded stream. */
    function randomPick(next, rtp) {
        for (;;) {
            const side = next() < 0.5 ? "under" : "over";
            const target = D.TARGET_MIN + Math.floor(next() * (D.TARGET_MAX - D.TARGET_MIN + 1));
            if (D.playable(side, target, rtp)) return [side, target];
        }
    }

    /** n rounds of $100 through the real roll (core rng -> rollDice) and payoutOf. */
    function simulate(n, seed, pick, rtp) {
        const picks = mulberry32(seed ^ 0x9e3779b9);
        casino.setCasinoTestHooks({ rng: mulberry32(seed) });
        let staked = 0;
        let paid = 0;
        let variance = 0;
        let expected = 0;
        try {
            for (let i = 0; i < n; i++) {
                const [side, target] = pick(picks);
                paid += D.payoutOf(100, side, target, rtp, D.rollDice());
                staked += 100;
                const p = D.winCount(side, target) / D.ROLLS;
                const m = D.diceMult(side, target, rtp);
                expected += p * m;
                variance += p * m * m - (p * m) ** 2;
            }
        } finally {
            casino.setCasinoTestHooks({ rng: () => env.dice });
        }
        return { measured: paid / staked, expected: expected / n, sigma: Math.sqrt(variance) / n };
    }

    const pct = (x) => `${(x * 100).toFixed(3)}%`;

    test("rules: winning rolls, chances and multipliers on both sides; exactly the target loses; bad picks", () => {
        fresh();
        assert.deepEqual(
            [["under", 50], ["over", 50], ["under", 2], ["over", 98], ["under", 98], ["over", 2]].map(([s, t]) => D.winCount(s, t)),
            [5000, 4999, 200, 199, 9800, 9799],
        );
        assert.deepEqual([D.winChance("under", 50), D.winChance("over", 50), D.winChance("over", 90)], [50, 49.99, 9.99]);
        const cases = [
            ["under", 50, 4999, true],
            ["under", 50, 5000, false],
            ["under", 50, 5001, false],
            ["over", 50, 5000, false],
            ["over", 50, 5001, true],
            ["over", 50, 4999, false],
            ["under", 2, 0, true],
            ["under", 2, 199, true],
            ["under", 2, 200, false],
            ["over", 98, 9800, false],
            ["over", 98, 9801, true],
            ["over", 98, 9999, true],
            ["over", 2, 0, false],
            ["under", 98, 9999, false],
        ];
        for (const [side, t, roll, want] of cases) assert.equal(D.isWin(side, t, roll), want, `${side} ${t} with ${roll}`);
        for (let t = D.TARGET_MIN; t <= D.TARGET_MAX; t++) {
            for (const side of ["under", "over"]) {
                let wins = 0;
                for (let roll = 0; roll < D.ROLLS; roll++) if (D.isWin(side, t, roll)) wins++;
                assert.equal(wins, D.winCount(side, t), `${side} ${t}: the winning rolls counted one by one`);
                assert.equal(D.isWin(side, t, t * 100), false, `${side} ${t}: a roll of exactly the target loses`);
            }
        }
        assert.deepEqual(
            [D.diceMult("under", 50, 0.97), D.diceMult("under", 2, 0.97), D.diceMult("over", 50, 1)].map((m) => D.fmtX(m)),
            ["1.94x", "48.5x", "2.0004x"],
        );
        assert.equal(D.fmtX(D.diceMult("over", 50, 0.97)), "1.9403x", "rounded down: never more than it pays");
        assert.equal(D.fmtX(D.diceMult("over", 98, 0.97)), "48.7437x");
        assert.equal(D.fmtX(D.diceMult("over", 10, 0.97), 2), "1.07x");
        assert.deepEqual([0, 5000, 3721, 9999].map(D.fmtRoll), ["0.00", "50.00", "37.21", "99.99"]);
        const picks = [["under", 1], ["over", 99], ["under", 50.5], ["under", "50"], ["sideways", 50], ["over", 2], ["under", 98]];
        assert.deepEqual(picks.map(([s, t]) => D.validPick(s, t)), [false, false, false, false, false, true, true]);
        const offered = [["under", 96], ["under", 97], ["under", 98], ["over", 2], ["over", 3], ["over", 98]];
        assert.deepEqual(offered.map(([s, t]) => D.playable(s, t, 0.97)), [true, false, false, false, true, true], "a win must pay more than the bet");
        assert.deepEqual([D.playable("under", 98, 1), D.playable("over", 2, 1), D.playable("under", 50, 0.5), D.playable("under", 49, 0.5)], [true, true, false, true]);
        clean("rules");
    });

    test("exact RTP: every target 2 - 98 on both sides, summed over all 10,000 rolls, pays the configured RTP", () => {
        fresh();
        for (const rtp of [0.97, 0.9, 1, 0.5]) {
            let worst = 0;
            for (let t = D.TARGET_MIN; t <= D.TARGET_MAX; t++) {
                for (const side of ["under", "over"]) {
                    let total = 0;
                    for (let roll = 0; roll < D.ROLLS; roll++) total += D.payoutOf(100, side, t, rtp, roll);
                    const ret = total / (100 * D.ROLLS);
                    assert.ok(ret <= rtp + 1e-12, `${side} ${t} at ${rtp}: ${ret} is over the RTP`);
                    assert.ok(rtp - ret < 0.0001, `${side} ${t} at ${rtp}: ${ret} (only the cent rounding may cost)`);
                    worst = Math.max(worst, rtp - ret);
                }
            }
            console.log(`# dice exact RTP ${pct(rtp)}: all 194 picks x 10,000 rolls within ${pct(worst)} (cents rounded down on $100)`);
        }
        clean("exact");
    });

    test("seeded simulation: 200k rounds each through the real roll land within 4 sigma of the RTP, under 100%", () => {
        fresh();
        const N = 200000;
        const runs = [
            ["Under 50 at 97%", 12345, () => ["under", 50], 0.97],
            ["mixed picks at 97%", 777, (next) => randomPick(next, 0.97), 0.97],
            ["Over 75 at 90%", 4242, () => ["over", 75], 0.9],
            ["Under 10 at 97%", 99, () => ["under", 10], 0.97],
        ];
        for (const [label, seed, pick, rtp] of runs) {
            const r = simulate(N, seed, pick, rtp);
            const tol = 4 * r.sigma + 0.0001;
            console.log(`# dice sim ${label}: measured RTP ${pct(r.measured)} (expected ${pct(r.expected)}, +/- ${pct(tol)} at 4 sigma)`);
            assert.ok(Math.abs(r.measured - r.expected) < tol, `${label}: ${r.measured} vs ${r.expected} +/- ${tol}`);
            assert.ok(Math.abs(r.expected - rtp) < 0.0001, `${label}: the picks' exact return is the RTP`);
            assert.ok(r.measured < 1, `${label}: the house keeps its edge`);
        }
        const again = simulate(1000, 12345, () => ["under", 50], 0.97);
        const same = simulate(1000, 12345, () => ["under", 50], 0.97);
        assert.equal(again.measured, same.measured, "a seed replays exactly");
        clean("simulation");
    });

    test("a round through the money path: stake taken at once, wins pay bet x multiplier, losses nothing; log, stats, history", () => {
        fresh();
        const p = player("Roller", 1000);
        const play = (side, t, amount, roll) => {
            rollAs(roll);
            return D.playRound(p, side, t, amount);
        };
        let r = play("under", 50, 100, 2500);
        assert.deepEqual([r.ok, r.win, r.state.roll, r.bet, r.pay, getMoney(p)], [true, true, 2500, 100, 194, 1094]);
        assert.deepEqual(logFor(p).slice(-2), [[-100, "casino dice"], [194, "casino dice win"]], "both legs in the economy log");
        assert.deepEqual([casino.activeGame(p, "dice"), casino.roundOf(p, "dice")], [undefined, undefined], "the round is closed");
        r = play("under", 50, 100, 5000);
        assert.deepEqual([r.win, r.pay, getMoney(p)], [false, 0, 994], "Under 50 with 50.00 loses");
        assert.deepEqual(logFor(p).at(-1), [-100, "casino dice"]);
        r = play("over", 50, 100, 5000);
        assert.deepEqual([r.win, getMoney(p)], [false, 894], "Over 50 with 50.00 loses too");
        r = play("over", 50, 100, 5001);
        assert.deepEqual([r.win, r.pay, getMoney(p)], [true, 194.03, 988.03], "Over 50 pays 1.9403x, cents rounded down");
        r = play("over", 98, 100, 9999);
        assert.deepEqual([r.pay, getMoney(p)], [4874.37, 5762.4], "Over 98 (1.99%) pays 48.7437x");
        r = play("under", 2, 100, 199);
        assert.deepEqual([r.pay, getMoney(p)], [4850, 10512.4], "Under 2 (2%) pays 48.5x");
        const s = stats.playerStats(p.id);
        assert.deepEqual([s.played, s.won, s.wagered, s.paid], [6, 4, 600, 10112.4]);
        assert.equal(casino.recentRounds(p)[0].detail, "Under 2: rolled 1.99");

        const before = getMoney(p);
        const refused = [
            [["under", 99, 100], /target of 2 - 98/],
            [["sideways", 50, 100], /Under or Over/],
            [["under", 97, 100], /Under 97 would pay back no more than your bet \(1x\)/],
            [["over", 2, 100], /Over 2 would pay back no more than your bet \(0\.9898x\)/],
            [["under", 50, 5], /Bets on Dice are \$10 - /],
            [["under", 50, 2000000], /Bets on Dice are/],
            [["under", 50, 20000], /You need \$20,000 for that bet - you have \$10,512\.40/],
        ];
        for (const [[side, t, amount], re] of refused) {
            const x = D.playRound(p, side, t, amount);
            assert.equal(x.ok, false, `${side} ${t} ${amount}`);
            assert.match(x.error, re);
        }
        casino.setGameCfg("dice", { enabled: false });
        assert.match(D.playRound(p, "under", 50, 100).error, /Dice is closed/);
        casino.setGameCfg("dice", { enabled: true, rtp: 100 });
        assert.deepEqual([getMoney(p), casino.roundOf(p, "dice")], [before, undefined], "a refused bet moves nothing");
        r = play("under", 98, 100, 0);
        assert.deepEqual([r.ok, r.pay], [true, 102.04], "at RTP 100% Under 98 is offered and pays 1.0204x");
        casino.setGameCfg("dice", { rtp: 97 });
        clean("money path");
    });

    test("3,000 seeded rounds through playRound: balance, stats and payouts agree to the cent", () => {
        fresh();
        const p = player("Grinder", 1000000);
        const picks = mulberry32(31337);
        casino.setCasinoTestHooks({ rng: mulberry32(8675309) });
        let paid = 0;
        try {
            for (let i = 0; i < 3000; i++) {
                const [side, t] = randomPick(picks, 0.97);
                const r = D.playRound(p, side, t, 100);
                assert.ok(r.ok, r.error);
                assert.equal(r.pay, D.payoutOf(100, side, t, 0.97, r.state.roll));
                paid += toCents(r.pay);
            }
        } finally {
            casino.setCasinoTestHooks({ rng: () => env.dice });
        }
        assert.equal(toCents(getMoney(p)), toCents(1000000) - 300000 * 100 + paid, "every cent is accounted for");
        const s = stats.playerStats(p.id);
        assert.deepEqual([s.played, toCents(s.wagered), toCents(s.paid)], [3000, 30000000, paid]);
        clean("scale");
    });

    test("a cut-off round: reopening finishes it with the SAVED roll; no roll yet -> rolled now; unreadable -> refunded", async () => {
        fresh();
        const p = player("Cut", 1000);
        const cutOff = (state) => {
            assert.ok(casino.takeBet(p, "dice", 100).ok);
            casino.saveActive(p, "dice", state);
        };
        cutOff({ v: 1, id: "a", side: "under", target: 50, bet: 100, rtp: 0.97, roll: 1234 });
        rollAs(9000); // would lose: must not be used
        ui.respond(p, { canceled: true });
        await casino.openGame(p, "dice");
        let f = lastForm("§lDice");
        assert.match(body(f), /last roll was still open/);
        assert.match(body(f), /Roll: 12\.34/);
        assert.match(body(f), /12\.34 is under 50 - you win!/);
        assert.equal(getMoney(p), 1094);

        cutOff({ v: 1, id: "b", side: "over", target: 50, bet: 100, rtp: 0.97 });
        rollAs(7000);
        ui.respond(p, { canceled: true });
        await casino.openGame(p, "dice");
        assert.match(body(lastForm("§lDice")), /Roll: 70\.00/);
        assert.equal(getMoney(p), 1188.03);

        cutOff({ v: 1, id: "c", side: "under", target: 50, bet: 100, rtp: 0.97, roll: 9000 });
        const r = D.playRound(p, "over", 10, 500);
        assert.deepEqual([r.ok, r.resumed, r.state.id, r.win, getMoney(p)], [true, true, "c", false, 1088.03], "the open round ends first; no new bet");

        cutOff({ junk: true });
        ui.respond(p, { canceled: true });
        await casino.openGame(p, "dice");
        assert.ok(said(p, /could not be read, so your \$100 bet was refunded/));
        assert.deepEqual([getMoney(p), casino.roundOf(p, "dice")], [1088.03, undefined]);
        clean("cut off");
    });

    test("idle timeout: resolve() rolls a round left open (or uses its saved roll), pays it and says so", () => {
        fresh();
        const p = player("Idle", 1000);
        const leave = (state) => {
            assert.ok(casino.takeBet(p, "dice", 100).ok);
            casino.saveActive(p, "dice", state);
        };
        leave({ v: 1, id: "i1", side: "under", target: 50, bet: 100, rtp: 0.97 });
        rollAs(2500);
        env.clock += 5 * 60000;
        casino.sweepPlayer(p);
        assert.ok(casino.activeGame(p, "dice"), "5 minutes is not idle yet");
        env.clock += 5 * 60000;
        casino.sweepPlayer(p);
        assert.ok(said(p, /Dice: rolled 25\.00 on Under 50 - paid \$194\./));
        assert.deepEqual([getMoney(p), casino.roundOf(p, "dice")], [1094, undefined]);

        leave({ v: 1, id: "i2", side: "under", target: 50, bet: 100, rtp: 0.97, roll: 6000 });
        rollAs(100); // would win: must not be used
        env.clock += 10 * 60000;
        casino.sweepPlayer(p);
        assert.ok(said(p, /Dice: rolled 60\.00 on Under 50 - lost \$100\./));
        assert.equal(getMoney(p), 994);

        leave({ nope: 1 });
        env.clock += 10 * 60000;
        casino.sweepPlayer(p);
        assert.ok(said(p, /refunded/));
        assert.deepEqual([getMoney(p), casino.roundOf(p, "dice")], [994, undefined]);
        clean("timeout");
    });

    test("screens: first roll asks the bet; result; Play Again; the table's bet, chances, multipliers and payouts", async () => {
        fresh();
        const p = player("Screens", 1000);
        let backs = 0;
        const back = () => backs++;
        const open = () => casino.openGame(p, "dice", back);
        const t0 = await formOf(p, open);
        assert.deepEqual(lines(t0), ["Roll Under 50", "Roll Over 50", "Change bet", "Change target", "How to play", "« Back"]);
        assert.deepEqual([txt(t0.buttons[0]), txt(t0.buttons[1])], ["Roll Under 50\n50%, pays 1.94x", "Roll Over 50\n49.99%, pays 1.94x"]);
        assert.match(body(t0), /How to play: pick a target/);
        assert.match(body(t0), /Bet: you pick it when you roll/);
        assert.match(body(t0), /Under 50: 50% chance, 1\.94x\n/);
        assert.match(body(t0), /Over 50: 49\.99% chance, 1\.9403x\n/);
        assert.match(body(t0), /Target: 50\n0 =+ 100/, "the target and the 0 - 100 bar");
        assert.equal(L.layoutOf(t0), "table");

        const bets = await formOf(p, () => casino.askBet(p, "dice"));
        rollAs(2500);
        ui.respond(p, { selection: 0 }); // Roll Under 50
        ui.respond(p, { selection: L.chipIndex(bets, 100) }); // one tap on the $100 chip rolls
        ui.respond(p, { canceled: true }); // the result
        await open();
        let f = lastForm("§lDice");
        for (const re of [/Roll: 25\.00/, /25\.00 is under 50 - you win!/, /Bet: \$100 on Under 50/, /Multiplier: 1\.94x \(50% chance\)/, /Paid: \$194 \(\+\$94\)/, /0 =+O=+ 100/]) {
            assert.match(body(f), re);
        }
        assert.deepEqual(lines(f), ["Play again", "Change bet", "Lobby", "Side or target"]);
        assert.equal(txt(f.buttons[0]), "Play again\nUnder 50, $100");
        assert.equal(L.layoutOf(f), "table");
        assert.equal(getMoney(p), 1094);

        rollAs(7000);
        ui.respond(p, { selection: 0 }); // Roll Under 50: the remembered $100, no bet screen
        ui.respond(p, { selection: 0 }); // Play again
        ui.respond(p, { canceled: true });
        await open();
        f = lastForm("§lDice");
        assert.match(body(f), /70\.00 is not under 50 - you lose\./);
        assert.match(body(f), /Lost: \$100/);
        assert.equal(getMoney(p), 894);

        const t1 = await formOf(p, open);
        assert.match(body(t1), /Bet: \$100/);
        assert.match(body(t1), /Under 50: 50% chance, 1\.94x = \$194\n/);
        assert.match(body(t1), /Over 50: 49\.99% chance, 1\.9403x = \$194\.03/);
        assert.equal(txt(t1.buttons[2]), "Change bet\nnow $100");

        ui.respond(p, { selection: 4 }); // How to play
        ui.respond(p, { canceled: true });
        await open();
        const rules = lastForm("§lDice rules");
        for (const re of [/0\.00 to 99\.99/, /exactly the target loses both ways/, /RTP 97%/, /Under 50 50% pays 1\.94x/]) assert.match(body(rules), re);
        ui.respond(p, { selection: indexOf(t0, "« Back") });
        await open();
        assert.equal(backs, 1, "Back goes to the casino");
        clean("screens 1");
    });

    test("screens: target presets and exact target; change bet; refused bet and a pick not offered are explained; /casino dice", async () => {
        fresh();
        const p = player("Targets", 1000);
        const open = () => casino.openGame(p, "dice", () => undefined);
        ui.respond(p, { selection: 3 }); // Change target
        ui.respond(p, { selection: 0 }); // Target 10
        ui.respond(p, { canceled: true });
        await open();
        const tf = lastForm("§lDice - Target");
        assert.deepEqual(lines(tf), ["Target 10", "Target 25", "Target 50", "Target 75", "Target 90", "Exact", "« Back"]);
        assert.equal(txt(tf.buttons[0]), "Target 10\nU 9.7x, O 1.07x");
        assert.equal(L.layoutOf(tf), "grid3");
        assert.equal(D.pickOf(p).target, 10);
        assert.equal(txt(lastForm("§lDice").buttons[0]), "Roll Under 10\n10%, pays 9.7x");

        ui.respond(p, { selection: 3 });
        ui.respond(p, { selection: indexOf(tf, "Exact") });
        ui.respond(p, { formValues: [73] });
        ui.respond(p, { canceled: true });
        await open();
        assert.deepEqual([D.pickOf(p).target, first(txt(lastForm("§lDice").buttons[1]))], [73, "Roll Over 73"]);

        const bets = await formOf(p, () => casino.askBet(p, "dice"));
        ui.respond(p, { selection: 2 }); // Change bet
        ui.respond(p, { selection: indexOf(bets, "Custom") });
        ui.respond(p, { formValues: ["250"] });
        ui.respond(p, { canceled: true });
        await open();
        assert.equal(D.pickOf(p).bet, 250);
        assert.equal(txt(lastForm("§lDice").buttons[2]), "Change bet\nnow $250");

        setMoney(p, 100);
        ui.respond(p, { selection: 0 }); // Roll Under 73 with the remembered $250
        ui.respond(p, { canceled: true });
        await open();
        assert.match(body(lastForm("§lDice")), /You need \$250 for that bet - you have \$100/);

        ui.respond(p, { selection: 3 });
        ui.respond(p, { selection: indexOf(tf, "Exact") });
        ui.respond(p, { formValues: [98] });
        ui.respond(p, { selection: 0 }); // Roll Under 98
        ui.respond(p, { canceled: true });
        await open();
        const t98 = lastForm("§lDice");
        assert.equal(txt(t98.buttons[0]), "Roll Under 98\npays less than the bet");
        assert.match(body(t98), /Under 98 would pay back no more than your bet \(0\.9897x\)/);
        assert.match(body(t98), /Under 98: 98% chance, 0\.9897x - not offered/);
        assert.equal(getMoney(p), 100, "nothing was taken");

        const list = await formOf(p, () => casino.openCasino(p));
        const i = indexOf(list, "Dice");
        assert.deepEqual([txt(list.buttons[i]), list.buttons[i].icon], ["Dice", "textures/ui/random_dice"]);
        ui.respond(p, { canceled: true });
        H.runCommand(p, "/casino dice");
        H.runTicks(1);
        await tick();
        assert.equal(L.titleOf(shown.at(-1)), "§lDice");
        const closeOnly = await formOf(p, () => casino.openGame(p, "dice"));
        assert.equal(lines(closeOnly).at(-1), "Close", "opened without a way back: Close");
        clean("screens 2");
    });

    test("screens: Change bet on a result rolls the same pick from one chip tap; every Dice form is a casino GUI", async () => {
        fresh();
        const p = player("Rechip", 1000);
        rollAs(2500);
        ui.respond(p, { selection: 0 }); // Roll Under 50: no bet yet, so the chips
        ui.respond(p, { selection: 0 }); // the $10 chip rolls at once
        ui.respond(p, { selection: 1 }); // Change bet
        ui.respond(p, { selection: 2 }); // chips: $10 last, $20 x2, $50 5% - rolls Under 50 at once
        ui.respond(p, { canceled: true });
        await casino.openGame(p, "dice", () => undefined);
        assert.deepEqual(shown.map(L.layoutOf), ["table", "grid4", "table", "grid4", "table"], "table, chips, result, chips, result: nothing in between");
        assert.match(body(shown.at(-1)), /Bet: \$50 on Under 50/);
        assert.deepEqual([getMoney(p), D.pickOf(p).bet], [toCents(1000 - 10 + 19.4 - 50 + 97) / 100, 50]);
        clean("rechip");
    });

    await run();
}

// Scenario tests for casino/slots.js - Slots (in-game money only): the paytable's exact return at
// every RTP setting, every line rule with the reels stubbed through the casino's one rng, the money
// path (stake, payout, economy log, stats), a spin cut off before it was paid (reopen and idle
// sweep), the screens, and a seeded 1,000,000-spin simulation of the house edge. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_slots.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

if (!existsSync(fileURLToPath(new URL("../../BP/scripts/casino/slots.js", import.meta.url)))) {
    test("SKIP casino slots (no BP/scripts/casino/slots.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { H, ui, env, shown, player, tick, plain, first, said, logFor, fresh, clean, formOf, assertLines, indexOf } = L;
    const { casino, stats, getMoney } = await L.setupCasino();
    const S = await import(`${L.S}casino/slots.js`);
    const ID = "slots";

    // Reels on demand: each queued value is the middle of that symbol's first stop on the strip.
    const queue = [];
    casino.setCasinoTestHooks({ rng: () => (queue.length ? queue.shift() : env.dice) });
    const [W, D, E, G, I, C] = [0, 1, 2, 3, 4, 5];
    const at = (sym) => (S.STRIP.indexOf(sym) + 0.5) / S.STRIP.length;
    const force = (...syms) => queue.push(...syms.map(at));

    // The rules written out again, independently of slots.js: the test's own reference.
    function reference(reels) {
        const real = reels.filter((s) => s !== W);
        if (!real.length) return ["3 Creepers", 250];
        if (real.every((s) => s === real[0])) return [["3 Creepers", "3 Diamonds", "3 Emeralds", "3 Gold", "3 Iron", "3 Coal"][real[0]], [250, 100, 50, 25, 5, 2][real[0]]];
        const d = reels.filter((s) => s === D).length;
        if (d === 2) return ["2 Diamonds", 6];
        if (d === 1) return ["1 Diamond", 1];
        return ["No win", 0];
    }

    test("the paytable is exact: 20-stop reels, 7,760 of 8,000 = 97%, and every RTP setting is hit exactly", () => {
        fresh();
        assert.equal(casino.getGame(ID)?.name, "Slots", "registered");
        assert.deepEqual(S.SYMBOLS.map((s) => [s.name, s.w]), [["Creeper", 1], ["Diamond", 1], ["Emerald", 2], ["Gold", 3], ["Iron", 5], ["Coal", 8]]);
        assert.equal(S.STRIP.length, 20);
        assert.equal(S.TOTAL_LINES, 8000);
        assert.deepEqual(
            S.paytable(1).map((r) => [r.label, r.mult, r.n]),
            [["3 Creepers", 250, 1], ["3 Diamonds", 100, 7], ["3 Emeralds", 50, 26], ["3 Gold", 25, 63], ["3 Iron", 5, 215], ["3 Coal", 2, 728], ["2 Diamonds", 6, 54], ["1 Diamond", 1, 1080], ["No win", 0, 5826]],
        );
        // Every one of the 20^3 stop combinations, by the test's own rules: same prize, same total.
        let sum = 0;
        const counts = {};
        for (const a of S.STRIP) {
            for (const b of S.STRIP) {
                for (const c of S.STRIP) {
                    const [label, pay] = reference([a, b, c]);
                    assert.equal(S.winLabel(S.lineWin([a, b, c])), label, `${[a, b, c]}`);
                    counts[label] = (counts[label] ?? 0) + 1;
                    sum += pay;
                }
            }
        }
        assert.equal(sum, 7760, "7,760 paid back per 8,000 bet");
        for (const r of S.paytable(1)) assert.equal(counts[r.label], r.n, r.label);
        assert.equal(S.scaleFor(0.97), 1, "the default RTP is the table as written");
        assert.ok(Math.abs(S.exactReturn(1) - 0.97) < 1e-12);
        for (const rtp of [0.5, 0.8, 0.9, 0.95, 0.99, 1]) {
            const k = S.scaleFor(rtp);
            assert.ok(Math.abs(S.exactReturn(k) - rtp) < 1e-8, `RTP ${rtp}: ${S.exactReturn(k)}`);
            assert.equal(S.paytable(k).find((r) => r.label === "1 Diamond").mult, 1, "the bet back never scales");
        }
        assert.equal(casino.gameCfg(ID).rtp, 97);
        assert.deepEqual([S.fmtX(250), S.fmtX(229.0419), S.fmtX(0.8749), S.fmtX(1)], ["x250", "x229.04", "x0.87", "x1"]);
    });

    test("every line rule, spun for real money with the reels stubbed", () => {
        fresh();
        const p = player("Reels", 100000);
        const cases = [
            [[W, W, W], "triple", "3 Creepers", 250],
            [[D, D, D], "triple", "3 Diamonds", 100],
            [[D, W, D], "triple", "3 Diamonds", 100],
            [[W, W, D], "triple", "3 Diamonds", 100],
            [[E, W, E], "triple", "3 Emeralds", 50],
            [[G, G, G], "triple", "3 Gold", 25],
            [[I, W, I], "triple", "3 Iron", 5],
            [[W, C, W], "triple", "3 Coal", 2],
            [[D, D, C], "two", "2 Diamonds", 6],
            [[C, D, D], "two", "2 Diamonds", 6],
            [[D, C, I], "one", "1 Diamond", 1],
            [[W, D, C], "one", "1 Diamond", 1],
            [[C, I, G], "none", "No win", 0],
            [[W, C, I], "none", "No win", 0],
            [[E, E, G], "none", "No win", 0],
        ];
        for (const [reels, kind, label, mult] of cases) {
            const before = getMoney(p);
            force(...reels);
            const res = S.spinSlots(p, 10);
            assert.ok(res.ok, `${reels}: ${res.error}`);
            assert.deepEqual(res.reels, reels, "the stubbed stops");
            assert.deepEqual([res.win.kind, S.winLabel(res.win), res.mult], [kind, label, mult], `${reels}`);
            assert.deepEqual([res.settled.bet, res.settled.payout], [10, 10 * mult]);
            assert.equal(getMoney(p), before - 10 + 10 * mult, `${label}: balance`);
            assert.equal(casino.activeGame(p, ID), undefined, "nothing left open");
        }
        assert.equal(queue.length, 0, "three rng draws a spin");
        clean("lines");
    });

    test("money: the stake and the payout go through core into the economy log; stats, history and the big-win announcement", () => {
        fresh();
        H.clearWorldMessages();
        const p = player("Jackpot", 5000);
        const logged = logFor(p).length;
        force(W, W, W);
        const res = S.spinSlots(p, 100);
        assert.deepEqual([res.settled.payout, res.settled.profit], [25000, 24900]);
        assert.equal(getMoney(p), 5000 - 100 + 25000);
        assert.deepEqual(logFor(p).slice(logged), [[-100, "casino slots"], [25000, "casino slots win"]]);
        force(C, I, G);
        S.spinSlots(p, 100);
        assert.deepEqual(logFor(p).slice(logged + 2), [[-100, "casino slots"]], "a loss logs only the stake");
        const st = stats.playerStats(p.id);
        assert.deepEqual([st.played, st.won, st.wagered, st.paid, st.biggest, st.biggestGame, st.biggestX], [2, 1, 200, 25000, 25000, "Slots", 250]);
        const hist = casino.recentRounds(p);
        assert.equal(hist[0].detail, "Coal Iron Gold: no win");
        assert.equal(hist[1].detail, "Creeper Creeper Creeper: x250");
        assert.equal(H.worldMessages().length, 0, "a $24,900 profit is under the $100k announce line");
        force(W, W, W);
        S.spinSlots(p, 1000);
        assert.ok(H.worldMessages().some((m) => new RegExp(`${p.name} won \\$250,000 on Slots`).test(plain(m))), "announced");
        H.clearWorldMessages();
        clean("money");
    });

    test("refused spins take nothing: closed game, a bet out of range, not enough money, a spin still being paid", () => {
        fresh();
        const p = player("Refused", 1000);
        casino.setGameCfg(ID, { enabled: false });
        assert.match(S.spinSlots(p, 10).error, /Slots is closed/);
        casino.setGameCfg(ID, { enabled: true });
        assert.match(S.spinSlots(p, 5).error, /Bets on Slots are \$10 - \$1\.00M/);
        assert.match(S.spinSlots(p, 2000).error, /You need \$2,000 for that bet/);
        assert.ok(casino.takeBet(p, ID, 10).ok);
        assert.ok(casino.saveActive(p, ID, { id: "cut", reels: [C, C, C], k: 1 }));
        assert.match(S.spinSlots(p, 10).error, /still being paid/);
        assert.equal(getMoney(p), 990, "only the cut-off stake is out");
        assert.equal(queue.length, 0);
        S.finishPending(p);
        assert.equal(getMoney(p), 1010, "3 Coal paid x2 from the saved reels");
        clean("refused");
    });

    test("another RTP scales every prize but the bet back; k is fixed when the reels stop", () => {
        fresh();
        const p = player("Rtp", 10000);
        assert.ok(casino.setGameCfg(ID, { rtp: 90 }).ok);
        const k = S.scaleFor(0.9);
        assert.ok(Math.abs(k - (0.9 * 8000 - 1080) / 6680) < 1e-9);
        assert.deepEqual(S.paytable().map((r) => S.fmtX(r.mult)), ["x229.04", "x91.61", "x45.80", "x22.90", "x4.58", "x1.83", "x5.49", "x1", "x0"]);
        force(G, G, G);
        const res = S.spinSlots(p, 100);
        assert.equal(res.settled.payout, Math.floor(100 * 25 * k * 100) / 100);
        force(D, C, I);
        assert.equal(S.spinSlots(p, 100).settled.payout, 100, "1 Diamond is still the bet back");

        assert.ok(casino.takeBet(p, ID, 100).ok);
        casino.saveActive(p, ID, { id: "old", reels: [G, G, G], k: 1 });
        S.finishPending(p);
        assert.equal(casino.recentRounds(p)[0].payout, 2500, "a spin saved at 97% pays at 97%");
        casino.setGameCfg(ID, { rtp: 97 });
        clean("rtp");
    });

    test("a spin cut off before it was paid: reopening pays it from the saved reels; so does the idle sweep; unreadable = refunded", async () => {
        fresh();
        const p = player("CutOff", 1000);
        assert.ok(casino.takeBet(p, ID, 50).ok);
        casino.saveActive(p, ID, { id: "a", reels: [G, W, G], k: 1 });
        ui.respond(p, { canceled: true });
        await S.openSlots(p);
        assert.equal(getMoney(p), 1000 - 50 + 1250);
        assert.match(plain(shown.at(-1).body), /cut off/);
        assert.match(plain(shown.at(-1).body), /\[ Gold \] \[ Creeper \] \[ Gold \]/);
        assert.match(plain(shown.at(-1).body), /3 Gold! x25 pays \$1,250/);
        assert.equal(casino.activeGame(p, ID), undefined);

        const before = getMoney(p);
        assert.ok(casino.takeBet(p, ID, 50).ok);
        casino.saveActive(p, ID, { id: "b", reels: [D, D, C], k: 1 });
        env.clock += 11 * 60000;
        casino.sweepPlayer(p);
        assert.equal(getMoney(p), before - 50 + 300, "the idle sweep paid 2 Diamonds (x6)");
        assert.ok(said(p, /Slots round was left open, so it was finished for you/));
        assert.match(casino.recentRounds(p)[0].detail, /Diamond Diamond Coal: x6 \(idle\)/);

        assert.ok(casino.takeBet(p, ID, 50).ok);
        casino.saveActive(p, ID, { id: "c", reels: [9] });
        env.clock += 11 * 60000;
        casino.sweepPlayer(p);
        assert.equal(getMoney(p), before + 250, "an unreadable spin is refunded by core");
        assert.ok(said(p, /bet of \$50 was refunded/));

        assert.ok(casino.takeBet(p, ID, 50).ok);
        casino.saveActive(p, ID, { reels: "junk" });
        ui.respond(p, { canceled: true });
        await S.openSlots(p);
        assert.equal(getMoney(p), before + 250, "and so is one found on reopening");
        assert.ok(said(p, /could not be read/));
        assert.equal(L.titleOf(shown.at(-1)), "§lSlots - Bet", "then the chips");
        clean("cut off");
    });

    test("screens: a chip spins in one tap; the reel table (bet, multiplier, payout, top prize); Play again is one tap; Change bet; Paytable", async () => {
        fresh();
        const p = player("Spinner", 1000);
        const chipsF = await formOf(p, () => S.openSlots(p));
        assertLines(chipsF, "chips");
        assert.equal(L.layoutOf(chipsF), "grid4", "Slots opens on the chip screen");
        assert.deepEqual(chipsF.buttons.map((b) => first(b.text)).slice(-3), ["Custom", "Paytable", "Close"]);
        assert.match(plain(chipsF.body), /How to play: pick a bet and spin/);
        assert.match(plain(chipsF.body), /Top prize: 3 Creepers x250 the bet/);

        shown.length = 0;
        force(G, G, G);
        ui.respond(p, { selection: L.chipIndex(chipsF, 10) }); // one tap: the $10 chip spins
        force(C, I, G);
        ui.respond(p, { selection: 0 }); // Play again ($10)
        ui.respond(p, { selection: 1 }); // Change bet
        force(D, C, I);
        ui.respond(p, { selection: 3 }); // chips: $10 last, $20 x2, $50 5%, $100 10% (of $1,230)
        ui.respond(p, { selection: 3 }); // Paytable
        ui.respond(p, { selection: 0 }); // « Back to the result
        ui.respond(p, { canceled: true });
        await S.openSlots(p);
        await tick();
        const results = shown.filter((f) => /Multiplier:/.test(plain(f.body)));
        assert.equal(results.length, 4, "three spins, and the last result again after the paytable");
        assert.equal(shown.length, 7, "chips, spin, spin, chips, spin, paytable, result: no screen in between");
        const [r1, r2, r3] = results.map((f) => plain(f.body));
        assert.match(r1, />> \[ Gold \] \[ Gold \] \[ Gold \] <<\n-+ PAYLINE -+/);
        assert.match(r1, /3 Gold! x25 pays \$250 \(\+\$240\)/);
        assert.match(r1, /Bet: \$10 {3}Multiplier: x25 {3}Payout: \$250/);
        assert.match(r1, /Top prize at this bet: 3 Creepers x250 = \$2,500/);
        assert.match(r2, /No win\. You lost \$10\./);
        assert.match(r3, /1 Diamond! x1 pays \$100 \(your bet back\)/);
        assert.deepEqual(results[0].buttons.map((b) => plain(b.text ?? b)), ["Play again\nspin for $10", "Change bet\npick a chip", "Lobby\nall games", "Paytable\nprizes and chances"]);
        for (const f of shown) {
            assertLines(f, f.title);
            assert.ok(L.layoutOf(f), `every Slots form is a casino GUI: ${plain(f.title)}`);
        }
        assert.deepEqual([L.layoutOf(results[0]), L.layoutOf(shown[0])], ["table", "grid4"]);
        const table = L.lastTitled("§lSlots - Paytable");
        assert.ok(table, "the paytable opened");
        const tb = plain(table.body);
        for (const line of ["3 Creepers - x250 - 1 in 8,000", "3 Diamonds - x100 - 1 in 1,143", "3 Coal - x2 - 1 in 11", "2 Diamonds - x6 - 1 in 148", "1 Diamond - bet back - 1 in 7.4"]) {
            assert.ok(tb.includes(line), `paytable: ${line}`);
        }
        assert.match(tb, /Any prize: 1 in 3\.7 \(27\.2%\)\. Return to player: 97%/);
        assert.match(tb, /Each reel has 20 stops: Creeper 1, Diamond 1, Emerald 2, Gold 3, Iron 5, Coal 8/);
        assert.equal(getMoney(p), 1000 - 10 + 250 - 10 - 100 + 100);
        const again = await formOf(p, () => S.openSlots(p));
        assert.match(plain(again.body), /Last spin: Diamond Coal Iron: x1 \(\$100 -> \$100\)/);
        assert.equal(plain(again.buttons[0].text), "$100\nlast bet", "the last bet is the first chip");
        clean("screens");
    });

    test("screens: Back on the chips goes back; Play again without the money shows the chips with the reason; Lobby; the Casino tile", async () => {
        fresh();
        const p = player("Short", 15);
        let backs = 0;
        const f = await formOf(p, () => S.openSlots(p, () => backs++));
        assert.deepEqual(f.buttons.map((b) => first(b.text)), ["$10", "$15", "Custom", "Paytable", "« Back"]);
        ui.respond(p, { selection: indexOf(f, "« Back") });
        await S.openSlots(p, () => backs++);
        assert.equal(backs, 1, "Back on the chips leaves Slots");

        shown.length = 0;
        ui.respond(p, { selection: 0 }); // $10
        force(C, I, G);
        ui.respond(p, { selection: 0 }); // Play again: $5 left, refused
        ui.respond(p, { canceled: true }); // the chips, with the reason
        await S.openSlots(p);
        assert.equal(getMoney(p), 5);
        assert.equal(L.titleOf(shown.at(-1)), "§lSlots - Bet");
        assert.match(plain(shown.at(-1).body), /You need \$10 for that bet - you have \$5/);
        assert.match(plain(shown.at(-1).body), /You need at least \$10 to play/);

        const q = player("Lobbyist", 100);
        shown.length = 0;
        ui.respond(q, { selection: 0 }); // $10
        force(C, I, G);
        ui.respond(q, { selection: 2 }); // Lobby
        ui.respond(q, { canceled: true });
        await S.openSlots(q);
        assert.deepEqual([L.layoutOf(shown.at(-1)), L.titleOf(shown.at(-1))], ["grid3", "§lCasino"], "Lobby opened the casino");

        const list = await formOf(p, () => casino.openCasino(p));
        assertLines(list, "casino list");
        const i = indexOf(list, "Slots");
        assert.equal(plain(list.buttons[i].text), "Slots");
        assert.equal(list.buttons[i].icon, "textures/blocks/diamond_ore");
        clean("screens 2");
    });

    // mulberry32: a small seeded generator, so the simulation is the same on every run.
    function seeded(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function simulate(spins, k, seed) {
        casino.setCasinoTestHooks({ rng: seeded(seed) });
        const seen = {};
        let paid = 0;
        for (let i = 0; i < spins; i++) {
            const win = S.lineWin(S.spinReels());
            const label = S.winLabel(win);
            seen[label] = (seen[label] ?? 0) + 1;
            paid += S.multOf(win, k);
        }
        casino.setCasinoTestHooks({ rng: () => (queue.length ? queue.shift() : env.dice) });
        const table = S.paytable(k);
        const mean = table.reduce((s, r) => s + r.chance * r.mult, 0);
        const sd = Math.sqrt(table.reduce((s, r) => s + r.chance * r.mult ** 2, 0) - mean ** 2);
        return { rtp: paid / spins, se: sd / Math.sqrt(spins), seen, table, mean };
    }

    test("seeded simulation: 1,000,000 spins return 97% within 4 standard errors; every prize turns up at its exact rate", () => {
        const N = 1000000;
        const sim = simulate(N, 1, 20260928);
        assert.ok(Math.abs(sim.mean - 0.97) < 1e-12);
        console.log(`# slots: measured RTP ${(sim.rtp * 100).toFixed(3)}% over ${N} spins (exact 97%, 1 SE = ${(sim.se * 100).toFixed(3)}%)`);
        assert.ok(Math.abs(sim.rtp - 0.97) < 4 * sim.se, `measured ${sim.rtp}`);
        for (const r of sim.table) {
            const got = (sim.seen[r.label] ?? 0) / N;
            const tol = 5 * Math.sqrt((r.chance * (1 - r.chance)) / N);
            assert.ok(Math.abs(got - r.chance) < tol, `${r.label}: ${got} vs ${r.chance}`);
        }
        const low = simulate(200000, S.scaleFor(0.9), 7);
        console.log(`# slots: RTP 90% setting measured ${(low.rtp * 100).toFixed(3)}% over 200000 spins (1 SE = ${(low.se * 100).toFixed(3)}%)`);
        assert.ok(Math.abs(low.rtp - 0.9) < 4 * low.se, `measured ${low.rtp}`);
    });

    test("seeded simulation with real money: 20,000 spins, every cent accounted for, the return near 97%", () => {
        fresh();
        const p = player("Grinder", 1000000);
        casino.setCasinoTestHooks({ rng: seeded(424242) });
        const n = 20000;
        let paid = 0;
        for (let i = 0; i < n; i++) {
            const res = S.spinSlots(p, 10);
            assert.ok(res.ok, res.error);
            paid += res.settled.payout;
        }
        casino.setCasinoTestHooks({ rng: () => (queue.length ? queue.shift() : env.dice) });
        assert.equal(Math.round(getMoney(p) * 100), Math.round((1000000 - 10 * n + paid) * 100), "balance = start - stakes + payouts");
        const st = stats.playerStats(p.id);
        assert.deepEqual([st.played, st.wagered, Math.round(st.paid * 100)], [n, 10 * n, Math.round(paid * 100)]);
        const rtp = paid / (10 * n);
        const se = 5.485 / Math.sqrt(n);
        console.log(`# slots: real-money run returned ${(rtp * 100).toFixed(2)}% over ${n} spins (1 SE = ${(se * 100).toFixed(2)}%)`);
        assert.ok(Math.abs(rtp - 0.97) < 4 * se);
        clean("grind");
    });

    await run();
}

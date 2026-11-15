// Scenario tests for casino/core.js - the casino's money rules (in-game money only): bet checks, the
// stake taken at once, settle paying exactly once into the economy log, stats, rounds kept on the
// player (relog, restart) and the idle-round auto-resolve. The screens are scenario.casino_screens.
// Stand-in games come from casino_lib.mjs. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_core.test.mjs
// NOT covered here: each real game's odds and screens (their own test files), real-engine form timing.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

if (!existsSync(fileURLToPath(new URL("../../BP/scripts/casino/core.js", import.meta.url)))) {
    test("SKIP casino core (no BP/scripts/casino/core.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { H, env, resolved, player, tick, said, logFor, fresh, clean, formOf, plain } = L;
    const { casino, stats, getMoney, resetParts, resetPlayer } = await L.setupCasino();

    test("defaults: every game on, $10 - $1,000,000, RTP 97% (3% edge); a game's own defaults win; Coinflip is listed", () => {
        fresh();
        const c = casino.casinoCfg();
        assert.deepEqual([c.enabled, c.timeoutMin, c.broadcastAt], [true, 10, 100000]);
        assert.deepEqual(c.games.tdice, { enabled: true, minBet: 10, maxBet: 1000000, rtp: 97, edge: 0.03 });
        assert.equal(casino.rtpOf("tdice"), 0.97);
        assert.deepEqual([c.games.thigh.minBet, c.games.thigh.maxBet, c.games.thigh.rtp], [1000, 1000000, 99]);
        assert.equal(casino.getGame("coinflip")?.external, true, "market's Coinflip is in the casino list");
        assert.equal(c.games.coinflip.enabled, true);
        const ids = casino.listGames().map((g) => g.id);
        assert.ok(ids.indexOf("coinflip") > ids.indexOf("thigh"), "Coinflip sorts after the games (order 90)");
        assert.throws(() => casino.registerGame({ id: "tdice", open() {} }), /twice/);
        assert.throws(() => casino.registerGame({ id: "noopen" }), /open/);
        clean("defaults");
    });

    test("takeBet refuses a bad bet and changes nothing: unknown/external game, min, max, not a number, balance, closed", () => {
        fresh();
        const p = player("Bettor", 500);
        const bad = [
            ["nope", 100, /does not exist/],
            ["coinflip", 100, /takes its bets itself/],
            ["tdice", 5, /Bets on Test Dice are \$10 - /],
            ["tdice", 2000000, /Bets on Test Dice are/],
            ["thigh", 500, /Bets on High Roller are \$1,000 - /],
            ["tdice", NaN, /not an amount/],
            ["tdice", -50, /not an amount/],
            ["tdice", "abc", /not an amount/],
            ["tdice", 600, /You need \$600/],
        ];
        for (const [id, amount, re] of bad) {
            const r = casino.takeBet(p, id, amount);
            assert.equal(r.ok, false, `${id} ${amount}`);
            assert.match(r.error, re);
        }
        casino.setGameCfg("tdice", { enabled: false });
        assert.match(casino.takeBet(p, "tdice", 50).error, /Test Dice is closed/);
        casino.setGameCfg("tdice", { enabled: true });
        casino.setCasinoCfg({ enabled: false });
        assert.match(casino.takeBet(p, "tdice", 50).error, /casino is closed/);
        casino.setCasinoCfg({ enabled: true });
        assert.equal(getMoney(p), 500, "not a cent moved");
        assert.equal(casino.roundOf(p, "tdice"), undefined, "no open bet");
        clean("bad bets");
    });

    test("takeBet takes the stake at once; settle pays, logs to the economy log and closes the round exactly once", () => {
        fresh();
        const p = player("Winner", 1000);
        const r = casino.takeBet(p, "tdice", 100);
        assert.deepEqual([r.ok, r.amount, r.total, r.balance], [true, 100, 100, 900]);
        assert.equal(getMoney(p), 900, "deducted immediately");
        assert.equal(casino.roundOf(p, "tdice").bet, 100, "the open bet is recorded");
        const s = casino.settle(p, "tdice", 100, 250, "rolled a 6");
        assert.deepEqual([s.ok, s.bet, s.payout, s.profit, s.balance], [true, 100, 250, 150, 1150]);
        assert.equal(casino.roundOf(p, "tdice"), undefined, "closed");
        const again = casino.settle(p, "tdice", 100, 250, "again");
        assert.equal(again.ok, false);
        assert.equal(getMoney(p), 1150, "a second settle pays nothing");
        assert.deepEqual(logFor(p).slice(-2), [[-100, "casino tdice"], [250, "casino tdice win"]], "both legs in the economy log");

        assert.ok(casino.takeBet(p, "tdice", 50).ok);
        const lost = casino.settle(p, "tdice", 50, 0, "rolled a 1");
        assert.deepEqual([lost.payout, lost.profit, getMoney(p)], [0, -50, 1100], "payout 0 = lost");
        assert.ok(casino.takeBet(p, "tdice", 10).ok);
        assert.equal(casino.settle(p, "tdice", 10, 10 * 1.3333333, "x").payout, 13.33, "never a fraction of a cent");
        assert.ok(casino.takeBet(p, "tdice", 10).ok);
        assert.equal(casino.settle(p, "tdice", 10, NaN, "x").payout, 0, "a broken payout pays nothing");
        assert.equal(getMoney(p), 1093.33, "1100 - 10 + 13.33 - 10 + 0");
        clean("take/settle");
    });

    test("stats: played, wagered, paid, biggest win, history (newest first, 5), totals and Top Winners", () => {
        fresh();
        const a = player("StatA", 10000);
        const b = player("StatB", 10000);
        const before = stats.casinoTotals();
        const round = (p, bet, pay, detail) => {
            assert.ok(casino.takeBet(p, "tdice", bet).ok);
            casino.settle(p, "tdice", bet, pay, detail);
        };
        round(a, 100, 0, "r1");
        round(a, 200, 500, "r2");
        round(a, 100, 150, "r3");
        round(b, 1000, 3000, "big");
        round(b, 50, 0, "r");
        const sa = stats.playerStats(a.id);
        assert.deepEqual([sa.played, sa.won, sa.wagered, sa.paid, sa.net, sa.biggest, sa.biggestGame, sa.biggestX], [3, 2, 400, 650, 250, 500, "Test Dice", 2.5]);
        const top = stats.topWinners().map((r) => r.id);
        assert.ok(top.includes(a.id) && top.indexOf(b.id) < top.indexOf(a.id), "B (+1,950) ranks above A (+250)");
        assert.equal(stats.biggestWins()[0].id, b.id);
        const after = stats.casinoTotals();
        assert.deepEqual([after.played - before.played, after.wagered - before.wagered, after.paid - before.paid], [5, 1450, 3650]);
        for (let i = 0; i < 4; i++) round(a, 10, 0, `h${i}`);
        const h = casino.recentRounds(a);
        assert.equal(h.length, 5, "the last five rounds");
        assert.equal(h[0].detail, "h3", "newest first");
        assert.deepEqual([h[4].game, h[4].bet, h[4].payout, h[4].detail], ["Test Dice", 100, 150, "r3"]);
        clean("stats");
    });

    test("a multi-step round lives on the player: resume, double down adds to the stake, a closed game still finishes", async () => {
        fresh();
        const p = player("Miner", 5000);
        assert.ok(casino.takeBet(p, "tmines", 1000).ok);
        assert.equal(casino.saveActive(p, "tmines", { picks: [3], mult: 1.2 }), true);
        const st = casino.activeGame(p, "tmines");
        assert.deepEqual(st, { picks: [3], mult: 1.2 }, "reopening finds the round");
        st.picks.push(99);
        assert.deepEqual(casino.activeGame(p, "tmines").picks, [3], "a copy: only saveActive changes the round");

        casino.setGameCfg("tmines", { enabled: false });
        const dd = casino.takeBet(p, "tmines", 1000);
        assert.ok(dd.ok, dd.error);
        assert.equal(dd.total, 2000, "double down: added to the open round");
        assert.equal(getMoney(p), 3000);
        assert.match(casino.takeBet(player("Other", 5000), "tmines", 100).error, /closed/, "nobody starts a new round of a closed game");
        const list = await formOf(p, () => casino.openCasino(p));
        assert.ok(list.buttons.some((b) => /round in progress/.test(plain(b.text))), "the casino shows the round to finish");
        casino.setGameCfg("tmines", { enabled: true });

        const s = casino.settle(p, "tmines", 2000, 2000 * 1.2, "2 gems");
        assert.deepEqual([s.bet, s.payout, getMoney(p)], [2000, 2400, 5400]);
        assert.equal(casino.activeGame(p, "tmines"), undefined, "settle clears the round");
        casino.clearActive(p, "tmines"); // nothing left: a no-op
        assert.ok(casino.takeBet(p, "tmines", 100).ok);
        casino.saveActive(p, "tmines", { mult: 1 });
        casino.clearActive(p, "tmines");
        assert.equal(casino.activeGame(p, "tmines"), undefined, "clearActive drops the state");
        assert.equal(casino.roundOf(p, "tmines").bet, 100, "the stake stays open until settle (or the idle refund)");
        casino.settle(p, "tmines", 100, 100, "push");
        assert.equal(getMoney(p), 5400);
        clean("multi-step");
    });

    test("idle rounds: 10 min after the last move the game's resolve() finishes it; no resolve / a throw / left open -> refund", async () => {
        fresh();
        env.resolveMode = "cashout";
        resolved.length = 0;
        const p = player("Idle", 5000);
        assert.ok(casino.takeBet(p, "tmines", 1000).ok);
        casino.saveActive(p, "tmines", { mult: 1.5 });
        env.clock += 9 * 60000;
        casino.sweepRounds();
        assert.ok(casino.activeGame(p, "tmines"), "9 minutes: still open");
        casino.saveActive(p, "tmines", { mult: 2 }); // a move restarts the idle clock
        env.clock += 9 * 60000;
        casino.sweepRounds();
        assert.ok(casino.activeGame(p, "tmines"), "9 minutes after the last move: still open");
        env.clock += 60001;
        H.runTicks(100); // the module's own sweep
        assert.equal(resolved.length, 1, "resolve() ran once");
        assert.deepEqual(resolved[0].state, { mult: 2 });
        assert.deepEqual([resolved[0].round.bet, resolved[0].round.reason], [1000, "timeout"]);
        assert.equal(casino.roundOf(p, "tmines"), undefined);
        assert.equal(getMoney(p), 6000, "cashed out at 2x by the game itself");
        assert.ok(said(p, /left open, so it was finished for you/));

        assert.ok(casino.takeBet(p, "tplain", 100).ok);
        casino.saveActive(p, "tplain", { step: 1 });
        env.clock += 10 * 60000;
        casino.sweepRounds();
        assert.equal(casino.roundOf(p, "tplain"), undefined);
        assert.equal(getMoney(p), 6000, "a game without resolve(): the stake is refunded");
        assert.ok(said(p, /Test Plain bet of \$100 was refunded/));

        for (const mode of ["throw", "leave"]) {
            env.resolveMode = mode;
            assert.ok(casino.takeBet(p, "tmines", 100).ok);
            casino.saveActive(p, "tmines", { mult: 3 });
            env.clock += 10 * 60000;
            casino.sweepRounds();
            assert.equal(casino.roundOf(p, "tmines"), undefined, mode);
            assert.equal(getMoney(p), 6000, `${mode}: refunded`);
        }
        env.resolveMode = "async";
        assert.ok(casino.takeBet(p, "tmines", 100).ok);
        casino.saveActive(p, "tmines", { mult: 3 });
        env.clock += 10 * 60000;
        casino.sweepRounds();
        casino.sweepRounds(); // still resolving: not started twice
        await tick();
        assert.equal(getMoney(p), 6200, "an async resolve() pays once");
        assert.equal(resolved.filter((r) => r.round.bet === 100 && r.state.mult === 3).length, 3, "throw + leave + async, once each");

        assert.ok(casino.takeBet(p, "tdice", 100).ok); // a stake whose round never saved anything
        env.clock += 60000;
        casino.sweepRounds();
        assert.equal(getMoney(p), 6100, "1 minute: left alone");
        env.clock += 61000;
        casino.sweepRounds();
        assert.equal(getMoney(p), 6200, "2 minutes: refunded");
        assert.ok(casino.takeBet(p, "tdice", 100).ok);
        env.clock += 121000;
        assert.ok(casino.takeBet(p, "tdice", 50).ok, "the next bet refunds the cut-off one first");
        assert.equal(casino.roundOf(p, "tdice").bet, 50);
        casino.settle(p, "tdice", 50, 0, "lost");
        assert.equal(getMoney(p), 6150);
        env.resolveMode = "cashout";
        clean("idle");
    });

    test("a round survives a relog; one left idle past the timeout is finished on the next join", () => {
        fresh();
        const p = player("Relog", 1000);
        assert.ok(casino.takeBet(p, "tmines", 100).ok);
        casino.saveActive(p, "tmines", { mult: 1.5 });
        const leave = () => {
            H.removePlayer(p);
            H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
        };
        const join = () => {
            H.rejoinPlayer(p);
            H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        };
        leave();
        env.clock += 60000;
        join();
        assert.deepEqual(casino.activeGame(p, "tmines"), { mult: 1.5 }, "back after a minute: resumes");
        leave();
        env.clock += 11 * 60000;
        casino.sweepRounds(); // offline: the sweep only sees online players
        join();
        assert.equal(casino.roundOf(p, "tmines"), undefined, "finished on join");
        assert.equal(getMoney(p), 1050);
        clean("relog");
    });

    test("big wins are announced to everyone from the configured profit (0 = never)", () => {
        fresh();
        casino.setCasinoCfg({ broadcastAt: 1000 });
        H.clearWorldMessages();
        const p = player("Lucky", 5000);
        const play = (pay) => {
            assert.ok(casino.takeBet(p, "tdice", 100).ok);
            casino.settle(p, "tdice", 100, pay, "x");
        };
        play(1000);
        assert.equal(H.worldMessages().length, 0, "a profit of 900 is not announced");
        play(1100);
        assert.ok(H.worldMessages().some((m) => new RegExp(`${p.name} won \\$1,100 on Test Dice`).test(plain(m))));
        H.clearWorldMessages();
        casino.setCasinoCfg({ broadcastAt: 0 });
        play(100000);
        assert.equal(H.worldMessages().length, 0);
        casino.setCasinoCfg({ broadcastAt: 100000 });
        clean("announce");
    });

    test("/reset (Casino part): open bets refunded, stats row, history and rounds gone", () => {
        fresh();
        const part = resetParts().find((x) => x.id === "casino");
        assert.ok(part && part.on && part.order < 90, "on by default, before the money part");
        const p = player("Resetme", 1000);
        assert.ok(casino.takeBet(p, "tdice", 100).ok);
        casino.settle(p, "tdice", 100, 300, "x");
        assert.ok(casino.takeBet(p, "tmines", 200).ok);
        casino.saveActive(p, "tmines", { mult: 2 });
        assert.equal(getMoney(p), 1000);
        const out = resetPlayer({ id: p.id, name: p.name, player: p }, ["casino"]);
        assert.deepEqual(out.failed, []);
        assert.equal(getMoney(p), 1200, "the open bet came back");
        assert.equal(stats.playerStats(p.id).played, 0);
        assert.deepEqual(casino.recentRounds(p), []);
        assert.equal(casino.roundOf(p, "tmines"), undefined);
        clean("reset");
    });

    test("rng(): the one random helper, stubbable, always in [0, 1)", () => {
        const at = (v) => {
            env.dice = v;
            return casino.rng();
        };
        assert.equal(at(0.5), 0.5);
        assert.equal(casino.rngInt(6), 3);
        assert.ok(at(1) < 1);
        assert.equal(casino.rngInt(6), 5);
        assert.equal(at(NaN), 0);
        assert.equal(at(-3), 0);
        env.dice = 0.5;
    });

    test("a round survives a script restart (update, crash) and is still finished by the game afterwards", async () => {
        fresh();
        const p = player("Restart", 1000);
        assert.ok(casino.takeBet(p, "tmines", 100).ok);
        casino.saveActive(p, "tmines", { picks: [1, 2], mult: 1.3 });
        H.fireShutdown();
        H.reloadScripts();
        const mods2 = await import(`${L.S}core/modules.js?sgreload=2`);
        await import(`${L.S}casino/index.js?sgreload=2`);
        const core2 = await import(`${L.S}casino/core.js?sgreload=2`);
        H.fireWorldLoad();
        mods2.getModule("casino").init();
        core2.setCasinoTestHooks({ now: () => env.clock });
        core2.registerGame({ id: "tmines", name: "Test Mines", open: () => undefined, resolve: (pl, st, r) => core2.settle(pl, "tmines", r.bet, r.bet * st.mult, "after") });
        assert.deepEqual(core2.activeGame(p, "tmines"), { picks: [1, 2], mult: 1.3 });
        assert.equal(core2.roundOf(p, "tmines").bet, 100);
        assert.equal(getMoney(p), 900);
        env.clock += 10 * 60000;
        H.runTicks(100);
        assert.equal(core2.roundOf(p, "tmines"), undefined);
        assert.equal(getMoney(p), 1030);
        clean("restart");
    });

    await run();
}

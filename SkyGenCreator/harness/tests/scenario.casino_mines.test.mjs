// Scenario tests for casino/mines.js (in-game money only): the odds (exact for every mines/gems pair,
// and a seeded 200k-round simulation through the real money path), every rule with a stubbed rng
// (gem, mine, cash out, board cleared, random tile, stale/closed forms, a bad round), the round kept
// on the player (close, relog, idle timeout -> cash out at the multiplier) and the screens as a
// player walks them (one grid5 board screen: tiles 0-24, then Cash Out, Random - one tap a move).
// Money goes only through casino/core.js; the set-up is casino_lib.mjs. From ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_mines.test.mjs
// rng stub: env.dice = 0 puts the m mines on the first m tiles (A1, A2, ...); ~1 picks the last.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

if (!existsSync(fileURLToPath(new URL("../../BP/scripts/casino/mines.js", import.meta.url)))) {
    test("SKIP casino mines (no BP/scripts/casino/mines.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { H, ui, env, shown, player, plain, first, said, logFor, fresh, clean, formOf, assertLines, layoutOf } = L;
    const { casino, stats, getMoney } = await L.setupCasino();
    const mines = await import(`${L.S}casino/mines.js`);
    const { ActionFormData } = await import("../mock/server-ui.js");
    const ID = "mines";
    const LAST = 0.9999999;

    // A hook that runs as each action form is shown, before its queued answer (for "while the form was open").
    // Each `shown` entry also gets the buttons' icons (casino_lib records the texts only).
    let beforeShow;
    const realShow = ActionFormData.prototype.show;
    ActionFormData.prototype.show = function (pl) {
        if (beforeShow) beforeShow(plain(this._title), pl);
        const out = realShow.call(this, pl);
        shown.at(-1).icons = this._buttons.map((b) => b.icon ?? "");
        return out;
    };
    const pick = (p, ...selections) => selections.forEach((s) => ui.respond(p, s === "x" ? { canceled: true } : { selection: s }));
    const titles = () => shown.map((f) => plain(f.title));
    const lastBody = (title) => plain(shown.filter((f) => plain(f.title) === title).at(-1)?.body);
    const pay = (bet, m, g, rtp = 0.97) => Math.floor(bet * mines.minesMult(m, g, rtp) * 100 + 1e-6) / 100;
    const choose = (n, k) => {
        let c = 1;
        for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
        return c;
    };
    const start = (p, m, bet, dice = 0) => {
        env.dice = dice;
        const r = mines.startMines(p, m, bet);
        assert.ok(r.ok, r.error);
        return r.state;
    };
    // The board / result screens: tiles 0-24, then (board) Cash Out, Random or (result) Again, Bet, Mines, Lobby.
    const CASH = 25;
    const RANDOM = 26;
    const AGAIN = 25;
    /** Where the chip for `amount` sits on p's bet screen right now. */
    const chip = (p, amount) => {
        const i = casino.betChips(casino.gameCfg(ID), getMoney(p), casino.lastBet(p, ID)).findIndex((c) => c.amount === amount);
        assert.ok(i >= 0, `no $${amount} chip`);
        return i;
    };

    test("odds: gems pay fair odds x RTP, exactly, for every mines count and every number of gems", () => {
        for (let m = 1; m <= 24; m++) {
            assert.equal(mines.minesMult(m, 0, 0.97), 1, "no gem yet: the bet itself");
            let prev = 1;
            for (let g = 1; g <= 25 - m; g++) {
                const x = mines.minesMult(m, g, 0.97);
                assert.ok(Math.abs(mines.survival(m, g) * x - 0.97) < 1e-9, `m=${m} g=${g}: expected return is the RTP`);
                assert.ok(x > prev, `m=${m} g=${g}: every gem raises the multiplier`);
                prev = x;
            }
            assert.ok(Math.abs(mines.fairMult(m, 25 - m) / choose(25, m) - 1) < 1e-9, `m=${m}: clearing the board is 1 in C(25, m)`);
        }
        assert.equal(mines.minesMult(24, 1, 0.97), 24.25);
        assert.equal(mines.fmtX(mines.minesMult(1, 1, 0.97)), "x1.01");
        assert.equal(mines.fmtX(mines.minesMult(3, 1, 0.97)), "x1.10");
        assert.equal(mines.fmtX(6364.1799), "x6,364.17", "rounded down: never shows more than it pays");
        assert.equal(mines.fmtX(mines.minesMult(12, 13, 0.97)), "x5.04M");
        assert.equal(mines.fmtXs(6364.17), "x6.36K");
        assert.equal(mines.fmtX(NaN), "x0.00");
        assert.equal(mines.minesMult(3, 2, 0.9) / mines.minesMult(3, 2, 0.97), 0.9 / 0.97, "the RTP setting scales every multiplier");
        assert.deepEqual([mines.tileName(0), mines.tileName(7), mines.tileName(24)], ["A1", "B3", "E5"]);
        env.dice = 0;
        assert.deepEqual(mines.drawDistinct(25, 3), [0, 1, 2]);
        env.dice = LAST;
        assert.deepEqual(mines.drawDistinct(25, 3), [22, 23, 24]);
        env.dice = 0.5;
        const d = mines.drawDistinct(25, 24);
        assert.equal(new Set(d).size, 24, "distinct tiles");
    });

    test("start: the stake is taken at once, mines placed by the rng; bad mines counts and bad bets move nothing", () => {
        fresh();
        const p = player("Start", 1000);
        for (const bad of [0, 25, 1.5, "x", undefined]) assert.match(mines.startMines(p, bad, 100).error, /Pick 1 - 24 mines/);
        assert.match(mines.startMines(p, 3, 5).error, /Bets on Mines are \$10 - /);
        assert.match(mines.startMines(p, 3, 5000).error, /You need \$5,000/);
        casino.setGameCfg(ID, { enabled: false });
        assert.match(mines.startMines(p, 3, 100).error, /Mines is closed/);
        casino.setGameCfg(ID, { enabled: true });
        assert.equal(getMoney(p), 1000, "nothing moved");
        const st = start(p, 3, 100);
        assert.deepEqual([st.m, st.b, st.o, st.r], [3, [0, 1, 2], [], 0.97]);
        assert.equal(getMoney(p), 900, "stake taken");
        assert.deepEqual(casino.activeGame(p, ID), st, "saved on the player at once");
        assert.equal(casino.roundOf(p, ID).bet, 100);
        assert.match(mines.startMines(p, 5, 100).error, /Finish your Mines round first/);
        assert.equal(getMoney(p), 900, "a second round is refused before any money moves");
        assert.deepEqual(logFor(p).at(-1), [-100, "casino mines"]);
        assert.deepEqual(mines.cashOutMines(p).kind, "none", "no cash out before the first gem");
        assert.equal(getMoney(p), 900);
        clean("start");
    });

    test("gem, cash out, mine, board cleared, random tile: payouts, the economy log, stats and history", () => {
        fresh();
        const p = player("Rules", 10000);
        const st = start(p, 3, 100);
        let r = mines.pickTile(p, 24, st.id);
        assert.deepEqual([r.kind, r.state.o, r.mult], ["gem", [24], mines.minesMult(3, 1, 0.97)]);
        assert.deepEqual(casino.activeGame(p, ID).o, [24], "every step is saved");
        for (const t of [24, -1, 25, 2.5, "A1"]) assert.equal(mines.pickTile(p, t, st.id).kind, "none", `tile ${t}`);
        assert.equal(mines.pickTile(p, 23, "an older round").kind, "stale", "a form drawn for another round changes nothing");
        assert.deepEqual(casino.activeGame(p, ID).o, [24]);
        env.dice = LAST;
        r = mines.pickRandom(p, st.id);
        assert.deepEqual([r.kind, r.state.o], ["gem", [24, 23]], "Random Tile opens one closed tile through the rng");
        r = mines.cashOutMines(p, st.id);
        const won = pay(100, 3, 2);
        assert.deepEqual([r.kind, r.settled.payout, r.settled.profit], ["cashed", won, won - 100]);
        assert.equal(getMoney(p), 9900 + won);
        assert.deepEqual(logFor(p).slice(-2), [[-100, "casino mines"], [won, "casino mines win"]]);
        assert.equal(mines.cashOutMines(p, st.id).kind, "gone", "paid once");
        assert.equal(mines.pickTile(p, 20, st.id).kind, "gone");
        assert.equal(casino.recentRounds(p)[0].detail, "cash out x1.25: 2 gems, 3 mines");

        const st2 = start(p, 5, 200);
        assert.equal(mines.pickTile(p, 20, st2.id).kind, "gem");
        r = mines.pickTile(p, 3, st2.id);
        assert.deepEqual([r.kind, r.state.hit, r.settled.payout, r.settled.profit], ["mine", 3, 0, -200]);
        assert.equal(getMoney(p), 9700 + won, "the stake is lost");
        assert.deepEqual(logFor(p).at(-1), [-200, "casino mines"], "a loss pays nothing");
        assert.equal(casino.recentRounds(p)[0].detail, "mine at A4: 1 gem, 5 mines");
        assert.equal(casino.activeGame(p, ID), undefined);

        const st3 = start(p, 24, 10);
        env.dice = 0;
        assert.equal(mines.pickRandom(p, st3.id).kind, "mine", "Random Tile can hit a mine too");
        const st4 = start(p, 24, 10);
        r = mines.pickTile(p, 24, st4.id);
        assert.deepEqual([r.kind, r.settled.payout], ["clear", 242.5], "the only gem clears the board: 24.25x");
        const st5 = start(p, 1, 10);
        for (let t = 24; t > 1; t--) assert.equal(mines.pickTile(p, t, st5.id).kind, "gem");
        r = mines.pickTile(p, 1, st5.id);
        assert.deepEqual([r.kind, r.state.o.length, r.settled.payout], ["clear", 24, pay(10, 1, 24)], "every safe tile opened: paid by itself");
        const s = stats.playerStats(p.id);
        assert.deepEqual([s.played, s.won, s.wagered], [5, 3, 330]);
        clean("rules");
    });

    test("the RTP is fixed when a round starts; a closed game still lets an open round finish", () => {
        fresh();
        const p = player("Rtp", 10000);
        const st = start(p, 3, 100);
        casino.setGameCfg(ID, { rtp: 90, enabled: false });
        assert.equal(mines.pickTile(p, 24, st.id).kind, "gem", "closed: the open round still plays");
        assert.equal(mines.cashOutMines(p, st.id).settled.payout, pay(100, 3, 1, 0.97), "paid at the RTP it started with");
        assert.match(mines.startMines(p, 3, 100).error, /Mines is closed/);
        casino.setGameCfg(ID, { enabled: true });
        const st2 = start(p, 3, 100);
        assert.equal(st2.r, 0.9);
        mines.pickTile(p, 24, st2.id);
        assert.equal(mines.cashOutMines(p, st2.id).settled.payout, pay(100, 3, 1, 0.9));
        casino.setGameCfg(ID, { rtp: 97 });
        clean("rtp");
    });

    test("idle rounds: resolve() cashes out at the multiplier, bet back with no gem; a broken round is refunded", () => {
        fresh();
        const p = player("Idle", 1000);
        const st = start(p, 3, 100);
        mines.pickTile(p, 24, st.id);
        mines.pickTile(p, 23, st.id);
        env.clock += 9 * 60000;
        casino.sweepRounds();
        assert.ok(casino.activeGame(p, ID), "9 minutes: still open");
        env.clock += 60001;
        H.runTicks(100); // the casino module's own sweep
        assert.equal(casino.roundOf(p, ID), undefined);
        assert.equal(getMoney(p), 900 + pay(100, 3, 2), "cashed out at 2 gems");
        assert.ok(said(p, /Mines round was left open, so it was finished for you/));
        assert.equal(casino.recentRounds(p)[0].detail, "idle x1.25: 2 gems, 3 mines");

        const before = getMoney(p);
        start(p, 10, 50);
        env.clock += 10 * 60000;
        casino.sweepRounds();
        assert.equal(getMoney(p), before, "nothing opened: the bet back");
        assert.equal(casino.recentRounds(p)[0].detail, "idle, bet back x1.00: 0 gems, 10 mines");

        assert.ok(casino.takeBet(p, ID, 100).ok);
        casino.saveActive(p, ID, { junk: true });
        env.clock += 10 * 60000;
        casino.sweepRounds();
        assert.equal(getMoney(p), before, "an unreadable round is refunded by core");
        assert.ok(said(p, /Mines bet of \$100 was refunded/));
        clean("idle");
    });

    test("screens: pick mines, a chip, tap a tile, cash out - one grid5 board, every line fits a phone", async () => {
        fresh();
        const p = player("Screens", 1000);
        env.dice = 0;
        const setup = await formOf(p, () => mines.openMines(p));
        assertLines(setup, "setup");
        assert.equal(layoutOf(setup), "grid3");
        assert.deepEqual(setup.buttons.map((b) => plain(b.text).replace("\n", " ")), [
            "1 Mine gem x1.01",
            "3 Mines gem x1.10",
            "5 Mines gem x1.21",
            "10 Mines gem x1.61",
            "24 Mines gem x24.25",
            "Other 1 - 24 mines",
            "Close",
        ]);
        assert.match(plain(setup.body), /How to play/);
        shown.length = 0;
        pick(p, 1, chip(p, 100), 24, CASH, "x"); // 3 Mines, $100, E5 (a gem), Cash Out, close the result
        await mines.openMines(p);
        assert.deepEqual(titles(), ["Mines", "Mines - Bet", "Mines", "Mines", "Mines"]);
        assert.deepEqual(shown.map(layoutOf), ["grid3", "grid4", "grid5", "grid5", "grid5"]);
        const [b0, b1] = shown.slice(2, 4);
        const names = Array.from({ length: 25 }, (_, i) => mines.tileName(i));
        assert.deepEqual(b0.buttons.map(first), [...names, "Cash Out", "Random", "Close"]);
        assert.equal(plain(b0.buttons[CASH]), "Cash Out\ndig first");
        const icons = (f) => f.icons.slice(0, 25).map((t) => t.split("/").pop());
        assert.deepEqual(icons(b0), Array(25).fill("stone"), "every tile closed");
        assert.deepEqual(icons(b1), [...Array(24).fill("stone"), "diamond"], "E5 opened: a gem");
        assert.equal(plain(b1.buttons[CASH]), `Cash Out\n$${pay(100, 3, 1)}`);
        assert.equal(plain(b1.buttons[RANDOM]), "Random\nx1.25");
        assert.match(plain(b1.body), /Bet: \$100 {3}Mines: 3/);
        assert.match(plain(b1.body), /Gems: 1\/22 {3}Now: x1\.10/);
        assert.match(plain(b1.body), /Cash out: \$110\.22/);
        assert.match(plain(b1.body), /Next gem: x1\.25 \(\$125\.97\)\nMine chance: 12\.5%/);
        const result = shown.at(-1);
        assert.match(plain(result.body), /Cashed out! x1\.10 paid \$110\.22 \(\+\$10\.22\)/);
        assert.deepEqual(icons(result).slice(0, 5), ["tnt_side", "tnt_side", "tnt_side", "stone", "stone"], "the result shows the mines as TNT");
        assert.equal(icons(result)[24], "diamond");
        assert.deepEqual(result.buttons.slice(25).map(first), ["Again", "Bet", "Mines", "Lobby", "Close"]);
        assert.equal(plain(result.buttons[AGAIN]), "Again\n$100");
        assert.equal(getMoney(p), 1010.22);
        assert.equal(casino.activeGame(p, ID), undefined);
        clean("screens");
    });

    test("screens: TNT, Again with the same bet and mines, Random, back to the mines count; Other clears 24 mines", async () => {
        fresh();
        const p = player("Boom", 1000);
        env.dice = 0;
        // 1 Mine, $10, A1 (the mine), Again, Random (A1 again), Mines (the count screen), close it
        pick(p, 0, chip(p, 10), 0, AGAIN, RANDOM, AGAIN + 2, "x");
        await mines.openMines(p);
        const results = shown.filter((f) => /BOOM!/.test(plain(f.body)));
        assert.equal(results.length, 2, "two mines hit");
        assert.match(plain(results[0].body), /TNT at A1\. You lost \$10\./);
        assert.deepEqual([plain(results[0].buttons[0]), results[0].icons[0]], ["BOOM", "textures/blocks/tnt_side"]);
        assert.equal(plain(results[0].buttons[AGAIN]), "Again\n$10");
        assert.equal(getMoney(p), 980, "two $10 rounds lost");
        const setups = shown.filter((f) => f.buttons.some((b) => first(b) === "1 Mine"));
        assert.equal(setups.length, 2, "Mines went back to the mines count");
        assert.equal(plain(setups[1].buttons[0]), "Again\n$10, 1 mine", "which now starts the same round in one tap");

        fresh();
        const q = player("Clear", 1000);
        // Other -> slider 24, $10, E5 (the only gem), close the result
        ui.respond(q, { selection: 5 });
        ui.respond(q, { formValues: [24] });
        pick(q, chip(q, 10), 24, "x");
        await mines.openMines(q);
        assert.match(lastBody("Mines"), /Board cleared! x24\.25 paid \$242\.50/);
        assert.equal(getMoney(q), 1232.5);
        clean("boom");
    });

    test("a whole round is one tap per action and every screen asks for a casino layout (casinoTitle)", async () => {
        fresh();
        const p = player("Tapper", 1000);
        env.dice = 0;
        // first round: 3 Mines + a chip (2 taps, the only choices), E5, E4, Cash Out, Again, D5, Cash Out, close
        const taps = [1, chip(p, 100), 24, 23, CASH, AGAIN, 19, CASH, "x"];
        pick(p, ...taps);
        await mines.openMines(p);
        assert.equal(shown.length, taps.length, "one screen per tap - no extra menus in between");
        assert.deepEqual(shown.map(layoutOf), ["grid3", "grid4", "grid5", "grid5", "grid5", "grid5", "grid5", "grid5", "grid5"]);
        const gems = shown.slice(2).map((f) => plain(f.body).match(/Gems: (\d+)/)?.[1]);
        assert.deepEqual(gems, ["0", "1", "2", undefined, "0", "1", undefined], "each tile tap opened one tile; Again started a fresh board");
        assert.equal(getMoney(p), Math.round((800 + pay(100, 3, 2) + pay(100, 3, 1)) * 100) / 100, "two rounds paid: 2 gems, then 1");
        // the next visit starts the same round in ONE tap from the mines count screen
        shown.length = 0;
        pick(p, 0, "x");
        await mines.openMines(p);
        assert.equal(plain(shown[0].buttons[0]), "Again\n$100, 3 mines");
        assert.deepEqual([shown.length, layoutOf(shown[1]), casino.roundOf(p, ID)?.bet], [2, "grid5", 100]);
        casino.refundBet(p, ID);
        clean("taps");
    });

    test("closing the form keeps the round: reopening, a relog and /casino resume it; the list shows it in progress", async () => {
        fresh();
        const p = player("Resume", 1000);
        const st = start(p, 5, 100);
        mines.pickTile(p, 24, st.id);
        pick(p, "x");
        await mines.openMines(p);
        assert.deepEqual(casino.activeGame(p, ID).o, [24], "closed: the round waits");
        H.removePlayer(p);
        H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
        env.clock += 60000;
        H.rejoinPlayer(p);
        H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        const list = await formOf(p, () => casino.openCasino(p));
        assert.ok(list.buttons.some((b) => plain(b.text) === "Mines\nround in progress"));
        casino.setGameCfg(ID, { enabled: false });
        pick(p, "x");
        H.runCommand(p, "/casino mines");
        H.runTicks(1);
        await L.tick();
        assert.match(lastBody("Mines"), /Gems: 1\/20/, "/casino mines reopens the board, even with Mines closed");
        casino.setGameCfg(ID, { enabled: true });
        pick(p, CASH, "x"); // Cash Out, close the result
        await mines.openMines(p);
        assert.equal(getMoney(p), 900 + pay(100, 5, 1));
        clean("resume");
    });

    test("a round finished by the idle timeout while a form was open: the pick changes nothing, the player is told", async () => {
        fresh();
        const p = player("Late", 1000);
        const st = start(p, 3, 100);
        mines.pickTile(p, 24, st.id);
        beforeShow = (title) => {
            if (title !== "Mines") return;
            beforeShow = undefined; // the board is up: the player sits on it past the timeout
            env.clock += 10 * 60000;
            casino.sweepRounds();
        };
        pick(p, 4, "x"); // A5 once timed out, close the setup screen
        await mines.openMines(p);
        assert.equal(getMoney(p), 900 + pay(100, 3, 1), "the timeout cashed out once; the late pick did nothing");
        assert.match(lastBody("Mines"), /That round is over - it was finished while it sat idle/);

        const q = player("Broken", 1000);
        assert.ok(casino.takeBet(q, ID, 100).ok);
        casino.saveActive(q, ID, { m: 3, b: [1, 1, 2], o: [], id: "x", r: 0.97 });
        pick(q, "x");
        await mines.openMines(q);
        assert.equal(getMoney(q), 1000, "a round that cannot be read is refunded");
        assert.ok(said(q, /could not be read, so your bet of \$100 was refunded/));
        clean("late");
    });

    test("big numbers still fit: $1M bet, 12 mines, 12 gems (x388K); the Casino lists Mines", async () => {
        fresh();
        const p = player("Whale", 5000000);
        const st = start(p, 12, 1000000);
        for (let t = 24; t > 12; t--) mines.pickTile(p, t, st.id);
        const board = await formOf(p, () => mines.openMines(p));
        assertLines(board, "big board");
        assert.equal(plain(board.buttons[CASH].text), "Cash Out\n$388B");
        assert.match(plain(board.body), /Now: x388,\d{3}\.\d\d\nCash out: \$388B/);
        assert.deepEqual(board.buttons.slice(12, 25).map((b) => b.icon.split("/").pop()), ["stone", ...Array(12).fill("diamond")], "C4..E5 are gems");
        const looker = player("Looker", 10);
        const list = await formOf(looker, () => casino.openCasino(looker));
        assertLines(list, "list");
        assert.ok(list.buttons.some((b) => plain(b.text) === "Mines"), "a lobby tile");
        assert.equal(casino.getGame(ID).order, 10);
        mines.cashOutMines(p, st.id);
        clean("big");
    });

    test("house edge: 200,000 seeded rounds through the real money path land on the configured RTP", () => {
        fresh();
        // A mix of mines counts and cash-out points (1 - 6 gems), each with moderate variance so the
        // measured RTP has a small standard error. Mines are placed and Random Tile picks with the rng.
        const plan = [[1, 1], [1, 3], [1, 6], [2, 1], [2, 4], [3, 1], [3, 2], [3, 4], [5, 1], [5, 3], [8, 1], [8, 2], [10, 1], [15, 1]];
        const N = 200000;
        const BET = 100;
        let seed = 0x5eed1234;
        const mulberry = () => {
            seed = (seed + 0x6d2b79f5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        casino.setCasinoTestHooks({ rng: mulberry });
        const p = player("Sim", 1e9);
        let hits = 0;
        let clears = 0;
        const t0 = Date.now();
        for (let n = 0; n < N; n++) {
            const [m, target] = plan[n % plan.length];
            const r = mines.startMines(p, m, BET);
            if (!r.ok) throw new Error(r.error);
            let res;
            do res = mines.pickRandom(p, r.state.id);
            while (res.kind === "gem" && res.state.o.length < target);
            if (res.kind === "gem") res = mines.cashOutMines(p, r.state.id);
            if (res.kind === "mine") hits++;
            if (res.kind === "clear") clears++;
            if (!res.settled?.ok) throw new Error(`round ${n} was not settled (${res.kind})`);
        }
        casino.setCasinoTestHooks({ rng: () => env.dice });
        const s = stats.playerStats(p.id);
        const rtp = s.paid / s.wagered;
        const variance = plan.reduce((a, [m, g]) => {
            const q = mines.survival(m, g);
            const x = mines.minesMult(m, g, 0.97);
            return a + q * x * x - (q * x) ** 2;
        }, 0) / plan.length;
        const se = Math.sqrt(variance / N);
        console.log(`# mines sim: ${N} rounds, wagered $${s.wagered}, paid $${s.paid}, RTP ${(rtp * 100).toFixed(3)}% ` +
            `(configured 97%, 1 s.e. ${(se * 100).toFixed(3)}%), mines hit ${hits}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
        assert.deepEqual([s.played, s.wagered], [N, N * BET]);
        assert.equal(getMoney(p), 1e9 - s.wagered + s.paid, "the balance moved by exactly bets out and payouts in");
        assert.ok(Math.abs(rtp - 0.97) < 4 * se, `measured RTP ${rtp} is more than 4 s.e. (${4 * se}) from 97%`);
        assert.ok(Math.abs(rtp - 0.97) < 0.01, "within one point of 97%");
        assert.ok(hits > N * 0.2 && hits < N * 0.5, `${hits} rounds lost to a mine`);
        assert.equal(clears, 0, "no plan clears a board");
        assert.equal(casino.activeGame(p, ID), undefined);
        clean("sim");
    });

    await run();
}

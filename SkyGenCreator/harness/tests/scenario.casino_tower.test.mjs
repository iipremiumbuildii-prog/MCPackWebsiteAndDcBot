// Scenario tests for casino/tower.js - Tower (in-game money only): 8 levels of 3 doors; Easy hides 1
// trap a level, Medium 1 or 2 (not shown), Hard 2. A safe door climbs, a trap loses the bet, Cash Out
// pays after level 1, level 8 cashes out by itself. Checked here: the odds exactly (every rng path
// enumerated), every rule branch with a stubbed rng, the screens (one grid3 screen a level: 3 doors,
// Cash Out; resume after closing, Play again in one tap, the idle timeout) and the house edge by a
// seeded 200k-round simulation through the real money path. The casino's own money rules are
// scenario.casino_core. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_tower.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const file = (p) => fileURLToPath(new URL(p, import.meta.url));
if (!existsSync(file("../../BP/scripts/casino/core.js")) || !existsSync(file("../../BP/scripts/casino/tower.js"))) {
    test("SKIP casino tower (no BP/scripts/casino/tower.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { H, ui, env, shown, player, tick, plain, first, said, logFor, fresh, clean, formOf, assertLines, indexOf, layoutOf } = L;
    const { casino, getMoney } = await L.setupCasino();
    const T = await import(`${L.S}casino/tower.js`);
    const { ActionFormData } = await import("../mock/server-ui.js");
    const ID = "tower";
    const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
    const stubRng = (fn) => casino.setCasinoTestHooks({ rng: fn });
    const restoreRng = () => casino.setCasinoTestHooks({ rng: () => env.dice });
    const MIN = 60000;

    // mulberry32: a small seeded PRNG, so the simulation is the same on every run
    function seeded(a) {
        return () => {
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    test("odds: a level pays fair odds x RTP - x1.5 (Easy), x2 (Medium), x3 (Hard) before the edge; shown rounded down", () => {
        fresh();
        assert.deepEqual(T.DIFF_IDS, ["easy", "medium", "hard"]);
        assert.deepEqual(T.DIFF_IDS.map(T.levelFactor), [1.5, 2, 3], "exact ratios");
        assert.deepEqual(T.DIFF_IDS.map((d) => T.safeChance(d)), [2 / 3, 0.5, 1 / 3]);
        assert.deepEqual([T.LEVELS, T.DOORS], [8, 3]);
        assert.equal(casino.rtpOf(ID), 0.97, "the default RTP");
        for (const d of T.DIFF_IDS) {
            assert.equal(T.towerMult(d, 0), 1, "no level climbed = the bet back");
            for (let k = 1; k <= 8; k++) assert.ok(near(T.towerMult(d, k), T.levelFactor(d) ** k * 0.97), `${d} level ${k}`);
        }
        const shown8 = T.DIFF_IDS.map((d) => [T.fmtX(T.towerMult(d, 1)), T.fmtX(T.towerMult(d, 8))]);
        assert.deepEqual(shown8, [["x1.45", "x24.86"], ["x1.94", "x248.32"], ["x2.91", "x6,364.17"]]);
        assert.equal(T.fmtXs(T.towerMult("hard", 8)), "x6.36K", "short form on a button");
        assert.equal(T.fmtX(1.4599999), "x1.45", "never shown higher than it is");
        clean("odds");
    });

    test("the tower is drawn fairly: over every rng path a picked door is a trap exactly 1/3, 1/2, 2/3 of the time, whichever door - so every cash-out level returns exactly RTP", () => {
        fresh();
        const GRID = 6; // rngInt(n) for n = 1, 2, 3 splits these 6 equally likely values evenly
        for (const d of T.DIFF_IDS) {
            const trap = [0, 0, 0];
            const counts = {};
            let paths = 0;
            for (let a = 0; a < GRID; a++) {
                for (let b = 0; b < GRID; b++) {
                    for (let c = 0; c < GRID; c++) {
                        const seq = [a, b, c].map((k) => (k + 0.5) / GRID);
                        stubRng(() => seq.shift() ?? 0.5);
                        const level = T.buildTower(d)[0]; // a level uses at most 3 rng values
                        paths++;
                        counts[level.length] = (counts[level.length] ?? 0) + 1;
                        for (const door of level) trap[door]++;
                    }
                }
            }
            const q = 1 - T.safeChance(d);
            for (let door = 0; door < 3; door++) assert.ok(near(trap[door] / paths, q), `${d}: door ${door} is a trap ${trap[door]}/${paths}`);
            const each = T.DIFFS[d].traps.length;
            assert.deepEqual(Object.keys(counts).map(Number).sort(), [...T.DIFFS[d].traps].sort(), `${d}: trap counts`);
            for (const n of T.DIFFS[d].traps) assert.equal(counts[n], paths / each, `${d}: ${n} trap(s) on 1/${each} of the paths`);
            for (let k = 1; k <= 8; k++) {
                const ev = (1 - q) ** k * T.towerMult(d, k);
                assert.ok(near(ev, 0.97), `${d}: cashing out after level ${k} returns ${ev}, not 0.97`);
            }
        }
        restoreRng();
        clean("fair draw");
    });

    test("a round: the stake is taken at once, a safe door climbs (saved), Cash Out pays bet x multiplier into the economy log", () => {
        fresh();
        env.dice = 0.5; // Easy: the trap is the middle door on every level
        const p = player("Climber", 1000);
        const r = T.startTower(p, "easy", 100);
        assert.equal(r.ok, true, r.error);
        assert.equal(getMoney(p), 900, "deducted immediately");
        assert.deepEqual(r.state.b, Array(8).fill([1]));
        assert.deepEqual([casino.roundOf(p, ID).bet, casino.activeGame(p, ID).p], [100, []]);
        assert.equal(T.cashOutTower(p, r.state.id).kind, "none", "no Cash Out before level 1");
        const s1 = T.pickDoor(p, 0, r.state.id);
        assert.deepEqual([s1.kind, s1.mult], ["safe", 1.5 * 0.97]);
        assert.deepEqual(casino.activeGame(p, ID).p, [0], "saved after the step");
        assert.equal(T.pickDoor(p, 2, r.state.id).kind, "safe");
        const out = T.cashOutTower(p, r.state.id);
        assert.equal(out.kind, "cashed");
        assert.deepEqual([out.settled.bet, out.settled.payout, out.settled.profit], [100, 218.25, 118.25], "100 x 2.25 x 0.97");
        assert.equal(getMoney(p), 1118.25);
        assert.deepEqual([casino.roundOf(p, ID), casino.activeGame(p, ID)], [undefined, undefined], "the round is closed");
        assert.deepEqual(logFor(p).slice(-2), [[-100, "casino tower"], [218.25, "casino tower win"]]);
        assert.equal(casino.recentRounds(p)[0].detail, "cashed out x2.18 L2/8 Easy");
        assert.equal(T.cashOutTower(p, r.state.id).kind, "gone", "nothing to cash twice");
        assert.equal(getMoney(p), 1118.25);
        clean("round");
    });

    test("a trap is a fall: the bet is lost, the round is over, and the whole tower is shown", () => {
        fresh();
        env.dice = 0.5;
        const p = player("Faller", 1000);
        const r = T.startTower(p, "easy", 100);
        assert.equal(T.pickDoor(p, 0, r.state.id).kind, "safe");
        const f = T.pickDoor(p, 1, r.state.id);
        assert.equal(f.kind, "fall");
        assert.deepEqual([f.settled.payout, f.settled.profit, f.state.hit], [0, -100, 1]);
        assert.equal(getMoney(p), 900);
        assert.deepEqual([casino.roundOf(p, ID), casino.activeGame(p, ID)], [undefined, undefined]);
        assert.deepEqual(logFor(p).slice(-1), [[-100, "casino tower"]], "no payout entry");
        assert.equal(casino.recentRounds(p)[0].detail, "fell on L2/8 Easy");
        const revealed = plain(T.towerText(f.state, true));
        assert.equal((revealed.match(/✖/g) ?? []).length, 8, "every trap is shown after the round");
        assert.match(plain(T.levelText(f.state, 0, true)), /L1 +◆ ✖ ◇/, "level 1: the door picked, the others");
        assert.deepEqual([T.pickDoor(p, 0, r.state.id).kind, T.cashOutTower(p).kind], ["gone", "gone"]);
        clean("fall");
    });

    test("level 8 cashes out by itself at the top multiplier (Easy x24.86, Medium x248.32, Hard x6,364.17)", () => {
        fresh();
        env.dice = 0.5; // Medium and Hard: traps behind the middle and right doors
        for (const [d, pay] of [["easy", 248.6], ["medium", 2483.2], ["hard", 63641.7]]) {
            const p = player(`Top${d}`, 1000);
            const r = T.startTower(p, d, 10);
            assert.equal(r.ok, true, r.error);
            if (d !== "easy") assert.deepEqual(r.state.b[0], [1, 2]);
            for (let i = 1; i < 8; i++) assert.equal(T.pickDoor(p, 0, r.state.id).kind, "safe", `${d} level ${i}`);
            const top = T.pickDoor(p, 0, r.state.id);
            assert.equal(top.kind, "top", d);
            assert.equal(top.settled.payout, pay, d);
            assert.equal(getMoney(p), Math.round((990 + pay) * 100) / 100, d);
            assert.equal(casino.activeGame(p, ID), undefined);
            assert.match(casino.recentRounds(p)[0].detail, /^top x.+ L8\/8 /);
        }
        clean("top");
    });

    test("refused: a bad difficulty, too little money, a closed game, a second round; a stale form, a bad door and a finished round change nothing", () => {
        fresh();
        env.dice = 0.5;
        const p = player("Refused", 50);
        assert.match(T.startTower(p, "extreme", 10).error, /Easy, Medium or Hard/);
        assert.match(T.startTower(p, "easy", 100).error, /You need \$100/);
        assert.match(T.startTower(p, "easy", 5).error, /Bets on Tower are \$10 - /);
        casino.setGameCfg(ID, { enabled: false });
        assert.match(T.startTower(p, "easy", 10).error, /Tower is closed/);
        casino.setGameCfg(ID, { enabled: true });
        assert.deepEqual([getMoney(p), casino.roundOf(p, ID), casino.activeGame(p, ID)], [50, undefined, undefined], "nothing taken or saved");

        const r = T.startTower(p, "easy", 10);
        assert.equal(r.ok, true);
        assert.match(T.startTower(p, "hard", 10).error, /Finish your Tower round first/);
        assert.equal(getMoney(p), 40, "one stake only");
        assert.equal(T.pickDoor(p, 0, "an.old.round").kind, "stale");
        assert.equal(T.cashOutTower(p, "an.old.round").kind, "stale");
        for (const bad of [3, -1, 1.5, "x", undefined]) assert.equal(T.pickDoor(p, bad, r.state.id).kind, "none", String(bad));
        assert.deepEqual(casino.activeGame(p, ID).p, [], "no step taken");

        casino.setGameCfg(ID, { enabled: false }); // a round in progress can still be finished
        assert.equal(T.pickDoor(p, 2, r.state.id).kind, "safe");
        assert.equal(T.cashOutTower(p, r.state.id).settled.payout, 14.55);
        casino.setGameCfg(ID, { enabled: true });
        assert.equal(T.pickDoor(p, 0, r.state.id).kind, "gone");
        assert.equal(getMoney(p), 54.55);
        clean("refused");
    });

    test("RTP: an admin change sets the multipliers of new rounds; a round keeps the RTP it started with", () => {
        fresh();
        env.dice = 0.5;
        const p = player("Rtp", 1000);
        const r = T.startTower(p, "easy", 100);
        casino.setGameCfg(ID, { rtp: 90 });
        assert.ok(near(T.towerMult("hard", 1), 2.7), "new rounds: 3 x 0.90");
        assert.equal(T.pickDoor(p, 0, r.state.id).mult, 1.5 * 0.97, "the running round keeps 97%");
        assert.equal(T.cashOutTower(p, r.state.id).settled.payout, 145.5);
        const r2 = T.startTower(p, "easy", 100);
        assert.equal(r2.state.r, 0.9);
        assert.equal(T.pickDoor(p, 0, r2.state.id).mult, 1.5 * 0.9);
        T.cashOutTower(p, r2.state.id);
        casino.setGameCfg(ID, { rtp: 97 });
        clean("rtp");
    });

    test("idle rounds: cashed out at the multiplier after 10 minutes (the bet back before level 1); a broken round is refunded", async () => {
        fresh();
        env.dice = 0.5;
        const a = player("IdleA", 1000);
        const ra = T.startTower(a, "easy", 100);
        T.pickDoor(a, 0, ra.state.id);
        env.clock += 9 * MIN;
        casino.sweepPlayer(a);
        assert.ok(casino.activeGame(a, ID), "9 minutes: still open");
        env.clock += 1 * MIN;
        casino.sweepPlayer(a);
        assert.equal(casino.activeGame(a, ID), undefined);
        assert.equal(getMoney(a), 1045.5, "cashed out at x1.455");
        assert.match(casino.recentRounds(a)[0].detail, /^idle, cashed out x1\.45 L1\/8 Easy/);
        assert.ok(said(a, /Tower round was left open/));

        const b = player("IdleB", 1000);
        T.startTower(b, "medium", 100);
        env.clock += 10 * MIN;
        casino.sweepPlayer(b);
        assert.equal(getMoney(b), 1000, "no level climbed: the bet back");
        assert.match(casino.recentRounds(b)[0].detail, /^idle, bet back x1\.00 L0\/8 Medium/);

        const c = player("IdleC", 1000);
        T.startTower(c, "hard", 100);
        casino.saveActive(c, ID, { id: "x", d: "nope" });
        env.clock += 10 * MIN;
        casino.sweepPlayer(c);
        assert.deepEqual([getMoney(c), casino.roundOf(c, ID)], [1000, undefined], "resolve() left it open: core refunded it");
        assert.ok(said(c, /refunded/));

        const d = player("Broken", 1000);
        T.startTower(d, "easy", 100);
        casino.saveActive(d, ID, { id: 5 });
        ui.respond(d, { canceled: true }); // the setup screen after the refund
        await T.openTower(d);
        assert.deepEqual([getMoney(d), casino.roundOf(d, ID)], [1000, undefined]);
        assert.ok(said(d, /could not be read, so your bet of \$100 was refunded/));
        clean("idle");
    });

    test("screens: difficulty, bet, climb, close - reopening resumes the round; Cash Out, Play again, a fall, New game", async () => {
        fresh();
        env.dice = 0.5;
        const p = player("Screens", 1000);
        const setup = await formOf(p, () => T.openTower(p));
        assertLines(setup, "setup");
        assert.equal(layoutOf(setup), "grid3");
        assert.deepEqual(
            setup.buttons.map((b) => plain(b.text).replace("\n", " ")),
            ["Easy top x24.86", "Medium top x248.32", "Hard top x6.36K", "Close"],
        );
        assert.match(plain(setup.body), /How to play: pick one of 3 doors/);
        assert.match(plain(setup.body), /Hard: 2 traps behind 3 doors, top x6,364\.17/);

        ui.respond(p, { selection: 0 }); // Easy
        ui.respond(p, { selection: 0 }); // the $10 chip (the minimum)
        ui.respond(p, { selection: 0 }); // Left: safe
        ui.respond(p, { canceled: true }); // closed on level 2
        await T.openTower(p);
        assert.deepEqual([getMoney(p), casino.activeGame(p, ID).p], [990, [0]], "the round waits");

        const tower = await formOf(p, () => T.openTower(p));
        assert.equal(plain(tower.title), "Tower - Level 2", "reopening resumes the round");
        assert.equal(layoutOf(tower), "grid3", "one screen a level: a row of 3 doors, then Cash Out");
        assertLines(tower, "tower");
        assert.deepEqual(tower.buttons.map((b) => first(b.text)), ["Left", "Middle", "Right", "Cash Out", "Close"]);
        assert.deepEqual([plain(tower.buttons[0].text), tower.buttons[0].icon], ["Left\nx2.18", "textures/items/door_birch"]);
        assert.equal(plain(tower.buttons[3].text), "Cash Out\n$14.55");
        const body = plain(tower.body);
        assert.match(body, /Bet: \$10 +Easy\nLevel: 1\/8 +Now: x1\.45\nCash out: \$14\.55/);
        assert.match(body, /Level 2: x2\.18 \(\$21\.82\)\nSafe chance: 66\.7%/);
        assert.match(body, /» L2 +■ ■ ■ +x2\.18/, "the level being climbed is marked");
        assert.match(body, /L1 +◆ ■ ■/, "the door picked on level 1");
        assert.match(body, /How to play/);

        shown.length = 0;
        ui.respond(p, { selection: indexOf(tower, "Cash Out") });
        ui.respond(p, { selection: 0 }); // Play again: $10, Easy
        ui.respond(p, { canceled: true }); // the new round, closed
        await T.openTower(p);
        const cashed = shown.find((f) => /Cashed out!/.test(plain(f.body)));
        assert.ok(cashed, "the result screen");
        assert.deepEqual(cashed.buttons.map((b) => plain(b).replace("\n", " ")), [
            "Play again $10",
            "Change bet pick a chip",
            "New game difficulty",
            "Lobby all games",
            "Close",
        ]);
        assert.match(plain(cashed.body), /x1\.45 paid \$14\.55 \(\+\$4\.55\)/);
        assert.deepEqual(shown.map((f) => plain(f.title)), ["Tower - Level 2", "Tower", "Tower - Level 1"], "Play again is one tap to the next round");
        assert.equal(getMoney(p), 994.55, "paid once, then the same bet again");
        assert.deepEqual(casino.activeGame(p, ID).p, [], "Play again started a new round");

        shown.length = 0;
        ui.respond(p, { selection: 1 }); // Middle: a trap
        ui.respond(p, { selection: 2 }); // New game
        ui.respond(p, { canceled: true }); // the setup screen
        await T.openTower(p);
        const fell = shown.find((f) => /You fell!/.test(plain(f.body)));
        assert.ok(fell, "the fall screen");
        assert.match(plain(fell.body), /A trap behind the middle door on level 1\. You lost \$10\./);
        assert.deepEqual([plain(shown.at(-1).title), layoutOf(shown.at(-1))], ["Tower", "grid3"], "New game: back to the difficulties");
        assert.match(plain(shown.at(-1).body), /Pick a difficulty/);
        assert.equal(plain(shown.at(-1).buttons[0]), "Again\n$10, Easy", "which now starts the same round in one tap");
        assert.equal(getMoney(p), 994.55, "the fall lost the Play again stake, already taken");
        assert.equal(casino.activeGame(p, ID), undefined);
        clean("screens");
    });

    test("screens: a round the idle timeout finished while its form was up is explained, and paid once", async () => {
        fresh();
        env.dice = 0.5;
        const p = player("Late", 1000);
        const r = T.startTower(p, "easy", 100);
        T.pickDoor(p, 0, r.state.id);
        const realShow = ActionFormData.prototype.show;
        let swept = false;
        ActionFormData.prototype.show = function (pl) {
            if (!swept && String(this._title).includes("Tower - Level")) {
                swept = true; // the player sits on the form past the timeout
                env.clock += 10 * MIN;
                casino.sweepPlayer(pl);
            }
            return realShow.call(this, pl);
        };
        try {
            ui.respond(p, { selection: 0 }); // Left Door - on a round that is already over
            ui.respond(p, { canceled: true }); // the setup screen
            await T.openTower(p);
        } finally {
            ActionFormData.prototype.show = realShow;
        }
        assert.ok(swept);
        assert.match(plain(shown.at(-1).body), /That round is over - it was finished while it sat idle/);
        assert.equal(getMoney(p), 1045.5, "cashed out by the timeout, nothing more");
        clean("late");
    });

    test("Tower is in the Casino list and /casino tower opens it; the game moves money only through core.js", async () => {
        fresh();
        const g = casino.getGame(ID);
        assert.deepEqual([g.name, typeof g.resolve, g.external], ["Tower", "function", undefined]);
        const p = player("Lobby", 1000);
        const list = await formOf(p, () => casino.openCasino(p));
        const b = list.buttons[indexOf(list, "Tower")];
        assert.deepEqual([plain(b.text), b.icon], ["Tower", "textures/blocks/stonebrick_carved"]);
        ui.respond(p, { canceled: true });
        H.runCommand(p, "/casino tower");
        H.runTicks(1);
        await tick();
        assert.equal(plain(shown.at(-1)?.title), "Tower");
        const src = readFileSync(file("../../BP/scripts/casino/tower.js"), "utf8");
        assert.doesNotMatch(src, /\b(addMoney|takeMoney|setMoney|withMoneyReason)\b/, "no money moves outside takeBet/settle");
        clean("lobby");
    });

    test("house edge: a seeded 200k-round simulation through the real money path returns the configured RTP (97%)", () => {
        fresh();
        stubRng(seeded(0x70e7)); // the tower draws
        const choose = seeded(20260928); // the player's doors and cash-out levels, a stream of their own
        const CAP = { easy: 8, medium: 4, hard: 3 }; // cash out at a random level 1..CAP (keeps the variance testable)
        const ROUNDS = 200000;
        const BET = 100;
        const p = player("Sim", 1e9);
        const startBal = getMoney(p);
        const t = Object.fromEntries(T.DIFF_IDS.map((d) => [d, { rounds: 0, wagered: 0, paid: 0, picks: 0, safe: 0 }]));
        for (let i = 0; i < ROUNDS; i++) {
            const d = T.DIFF_IDS[i % 3];
            const target = 1 + Math.floor(choose() * CAP[d]);
            const r = T.startTower(p, d, BET);
            if (!r.ok) assert.fail(`round ${i}: ${r.error}`);
            const x = t[d];
            x.rounds++;
            x.wagered += BET * 100; // cents
            let res;
            for (;;) {
                res = T.pickDoor(p, Math.floor(choose() * 3), r.state.id);
                x.picks++;
                if (res.kind === "fall") break;
                if (res.kind !== "safe" && res.kind !== "top") assert.fail(`round ${i}: ${res.kind}`);
                x.safe++;
                if (res.kind === "top") break;
                if (res.state.p.length >= target) {
                    res = T.cashOutTower(p, r.state.id);
                    break;
                }
            }
            x.paid += Math.round(res.settled.payout * 100);
        }
        restoreRng();
        let wagered = 0;
        let paid = 0;
        let variance = 0;
        const lines = [];
        for (const d of T.DIFF_IDS) {
            const x = t[d];
            const F = T.levelFactor(d);
            const meanFk = Array.from({ length: CAP[d] }, (_, k) => F ** (k + 1)).reduce((s, v) => s + v, 0) / CAP[d];
            const v = 0.97 ** 2 * (meanFk - 1); // per-round variance of the return: rtp^2 (F^k - 1), averaged over k
            const sd = Math.sqrt(v / x.rounds);
            const rtp = x.paid / x.wagered;
            const safe = x.safe / x.picks;
            const q = T.safeChance(d);
            lines.push(`${d} ${(rtp * 100).toFixed(2)}% (sd ${(sd * 100).toFixed(2)}), safe picks ${(safe * 100).toFixed(2)}% of ${x.picks}`);
            assert.ok(Math.abs(rtp - 0.97) < 4 * sd, `${d}: RTP ${rtp} is more than 4 sd (${sd}) from 0.97`);
            assert.ok(Math.abs(safe - q) < 4 * Math.sqrt((q * (1 - q)) / x.picks), `${d}: ${safe} of picks were safe, expected ${q}`);
            wagered += x.wagered;
            paid += x.paid;
            variance += v * x.rounds;
        }
        const rtp = paid / wagered;
        const sd = Math.sqrt(variance) / ROUNDS;
        console.log(`# tower simulation, ${ROUNDS} rounds at RTP 97%: overall ${(rtp * 100).toFixed(2)}% (sd ${(sd * 100).toFixed(2)}); ${lines.join("; ")}`);
        assert.ok(Math.abs(rtp - 0.97) < 4 * sd, `overall RTP ${rtp} is more than 4 sd (${sd}) from 0.97`);
        assert.ok(rtp < 1, "the house keeps its edge");
        assert.equal(Math.round(getMoney(p) * 100), Math.round(startBal * 100) - wagered + paid, "every cent went through takeBet/settle");
        assert.equal(casino.activeGame(p, ID), undefined);
        clean("simulation");
    });

    await run();
}

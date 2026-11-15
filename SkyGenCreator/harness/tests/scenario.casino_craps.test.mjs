// Scenario tests for casino/craps.js (in-game money only): every come-out and point-phase rule for
// Pass Line and Don't Pass with stubbed dice, odds behind the line, money only through the casino
// core (bet taken at once, paid once, economy log, stats), the round kept on the player (close the
// form and reopen resumes it), the idle-timeout roll-out, the screens, and the house edge: an exact
// enumeration of the dice plus a seeded 200,000-round simulation per bet against the configured RTP.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_craps.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const has = (rel) => existsSync(fileURLToPath(new URL(`../../BP/scripts/${rel}`, import.meta.url)));
if (!has("casino/core.js") || !has("casino/craps.js")) {
    test("SKIP casino craps (no BP/scripts/casino/craps.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { ActionFormData, ModalFormData } = await import("../mock/server-ui.js");
    const { H, ui, env, shown, player, tick, plain, first, said, logFor, fresh, clean, assertLines } = L;
    const { casino, stats, getMoney } = await L.setupCasino();
    const C = await import(`${L.S}casino/craps.js`);
    const ID = "craps";

    // --- dice: queued faces first, then a seeded generator when a test sets one, else a loud failure
    const queue = [];
    let src = null;
    casino.setCasinoTestHooks({
        rng: () => {
            if (queue.length) return queue.shift();
            if (src) return src();
            throw new Error("craps test: a roll with no dice queued");
        },
    });
    const dice = (...pairs) => pairs.forEach(([a, b]) => queue.push((a - 0.5) / 6, (b - 0.5) / 6));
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
    const PAIR = { 2: [1, 1], 3: [1, 2], 4: [1, 3], 5: [2, 3], 6: [2, 4], 7: [3, 4], 8: [2, 6], 9: [4, 5], 10: [4, 6], 11: [5, 6], 12: [6, 6] };
    const fl = (x) => Math.floor(x * 100 + 1e-6) / 100;
    const m = (x) => Math.round(x * 100) / 100;

    // --- scripted answers: a string picks the button whose first line (colours off) matches it
    const script = new Map();
    const plan = (p, ...answers) => script.set(p.id, [...(script.get(p.id) ?? []), ...answers]);
    for (const Cls of [ActionFormData, ModalFormData]) {
        const prev = Cls.prototype.show;
        Cls.prototype.show = function (pl) {
            const q = script.get(pl.id);
            if (q?.length) {
                const a = q.shift();
                if (typeof a !== "string") ui.respond(pl, a);
                else {
                    const i = this._buttons.findIndex((b) => first(b.text) === a);
                    if (i < 0) throw new Error(`no "${a}" button on ${plain(this._title)}: ${this._buttons.map((b) => first(b.text)).join(" | ")}`);
                    ui.respond(pl, { selection: i });
                }
            }
            return prev.call(this, pl);
        };
    }

    const setup = (name, money = 1000) => {
        fresh();
        queue.length = 0;
        src = null;
        script.clear();
        return player(name, money);
    };
    const start = (p, side, amount = 100) => {
        const r = C.startRound(p, side, amount);
        assert.ok(r.ok, r.error);
        return r.state;
    };
    const roll = (p, t) => {
        dice(PAIR[t]);
        return C.rollRound(p);
    };

    test("rules: come-out 7/11 win and 2/3/12 lose on Pass; Don't wins 2/3, loses 7/11, pushes 12; the point, then point or 7", () => {
        const come = { 2: ["lose", "win"], 3: ["lose", "win"], 7: ["win", "lose"], 11: ["win", "lose"], 12: ["lose", "push"] };
        for (let t = 2; t <= 12; t++) {
            const [ps, ds] = come[t] ?? ["point", "point"];
            assert.equal(C.judge("pass", 0, t), ps, `pass come-out ${t}`);
            assert.equal(C.judge("dont", 0, t), ds, `don't come-out ${t}`);
        }
        for (const pt of [4, 5, 6, 8, 9, 10]) {
            for (let t = 2; t <= 12; t++) {
                const [ps, ds] = t === pt ? ["win", "lose"] : t === 7 ? ["lose", "win"] : ["roll", "roll"];
                assert.equal(C.judge("pass", pt, t), ps, `pass point ${pt} roll ${t}`);
                assert.equal(C.judge("dont", pt, t), ds, `don't point ${pt} roll ${t}`);
            }
        }
        let st = { side: "pass", bet: 10, odds: 0, point: 0, rtp: 0.97, n: 0, rolls: [] };
        const s1 = C.applyRoll(st, [2, 3]);
        assert.deepEqual([s1.outcome, s1.total, s1.state.point, s1.state.n, st.point], ["point", 5, 5, 1, 0], "the point is set on a new object");
        st = s1.state;
        for (let i = 0; i < 20; i++) st = C.applyRoll(st, [1, 2]).state;
        assert.deepEqual([st.point, st.n, st.rolls.length], [5, 21, 12], "the point stays; the history keeps the last 12 rolls");
        assert.deepEqual(C.payoutOf({ ...st, bet: 100 }, "push"), { line: 100, odds: 0, total: 100 });
        assert.deepEqual(C.payoutOf({ ...st, bet: 100, odds: 50 }, "lose"), { line: 0, odds: 0, total: 0 });
        assert.equal(C.storyOf(0, 12, "push"), "12 on the come-out, a push");
        assert.equal(C.storyOf(0, 3, "lose"), "craps 3");
        assert.equal(C.storyOf(9, 7, "lose"), "seven out on 9");
        assert.equal(C.storyOf(9, 9, "win"), "point 9 hit");
    });

    test("house edge, exact: enumerating the dice, each bet (and a line bet with 1x-3x odds) returns the configured RTP", () => {
        const P = (t) => (6 - Math.abs(t - 7)) / 36;
        let passWin = P(7) + P(11);
        let dontWin = P(2) + P(3);
        for (const pt of [4, 5, 6, 8, 9, 10]) {
            passWin += (P(pt) * P(pt)) / (P(pt) + P(7));
            dontWin += (P(pt) * P(7)) / (P(pt) + P(7));
        }
        assert.ok(Math.abs(passWin - C.PASS_WIN) < 1e-12 && Math.abs(dontWin - C.DONT_WIN) < 1e-12, "the win chances in craps.js");
        assert.ok(Math.abs(P(12) - C.DONT_PUSH) < 1e-12);
        const exact = (side, rtp, k) => {
            let ret = 0;
            let staked = 0;
            for (let t = 2; t <= 12; t++) {
                const out = C.judge(side, 0, t);
                if (out !== "point") {
                    staked += P(t);
                    ret += P(t) * (out === "win" ? C.lineMult(side, rtp) : out === "push" ? 1 : 0);
                    continue;
                }
                const win = side === "pass" ? P(t) / (P(t) + P(7)) : P(7) / (P(t) + P(7));
                staked += P(t) * (1 + k);
                ret += P(t) * win * (C.lineMult(side, rtp) + k * C.oddsMult(side, t, rtp));
            }
            return ret / staked;
        };
        for (const rtp of [0.97, 1, 0.9, 0.75]) {
            for (const side of ["pass", "dont"]) {
                for (const k of [0, 1, 3]) assert.ok(Math.abs(exact(side, rtp, k) - rtp) < 1e-12, `${side} ${k}x odds at ${rtp}: ${exact(side, rtp, k)}`);
            }
        }
        // at 100% the odds are the table's true odds
        const mults = [4, 5, 6].map((pt) => [C.oddsMult("pass", pt, 1), C.oddsMult("dont", pt, 1)].map((x) => Math.round(x * 1e4) / 1e4));
        assert.deepEqual(mults, [[3, 1.5], [2.5, 1.6667], [2.2, 1.8333]]);
        assert.deepEqual([C.oddsMult("pass", 10, 1), C.oddsMult("pass", 7, 1)], [3, 0]);
    });

    test("house edge, simulated: 200,000+ seeded rounds per bet land within 1 point (and 4 standard errors) of the RTP", () => {
        const sim = (side, k, rounds, rtp, seed) => {
            src = mulberry32(seed);
            let staked = 0;
            let paid = 0;
            const rows = [];
            for (let i = 0; i < rounds; i++) {
                let st = { side, bet: 100, odds: 0, point: 0, rtp, n: 0, rolls: [] };
                for (;;) {
                    const step = C.applyRoll(st, C.throwDice());
                    st = step.state;
                    if (step.outcome === "point" && k) st.odds = 100 * k;
                    if (step.outcome === "point" || step.outcome === "roll") continue;
                    const pay = C.payoutOf(st, step.outcome).total;
                    staked += st.bet + st.odds;
                    paid += pay;
                    rows.push(pay, st.bet + st.odds);
                    break;
                }
            }
            const r = paid / staked;
            let ss = 0;
            for (let i = 0; i < rows.length; i += 2) ss += (rows[i] - r * rows[i + 1]) ** 2;
            src = null;
            return { r, se: Math.sqrt(ss) / staked };
        };
        // 3x odds swing more, so those runs are twice as long to keep the standard error as tight
        const out = [];
        const runs = [["pass", 0, 0.97, 1, 200000], ["dont", 0, 0.97, 2, 200000], ["pass", 3, 0.97, 3, 400000], ["dont", 3, 0.97, 4, 400000], ["pass", 0, 0.9, 5, 200000]];
        for (const [side, k, rtp, seed, rounds] of runs) {
            const { r, se } = sim(side, k, rounds, rtp, seed);
            out.push(`${side}${k ? ` +${k}x odds` : ""} @${rtp * 100}% x${rounds / 1000}k: ${(r * 100).toFixed(3)}% (se ${(se * 100).toFixed(3)})`);
            assert.ok(se < 0.0025, `${side} ${k}: a standard error of ${se} is too loose to prove anything`);
            assert.ok(Math.abs(r - rtp) < Math.min(0.01, 4 * se + 0.0005), `${side} ${k}x odds: measured ${r}, RTP ${rtp}`);
        }
        console.log(`# craps measured RTP: ${out.join("; ")}`);
    });

    test("Pass Line: the bet is taken at once; a come-out 7 pays 1.967x into the economy log and the stats", () => {
        const p = setup("Shooter");
        const st = start(p, "pass");
        assert.equal(getMoney(p), 900, "the stake left at once");
        assert.deepEqual([st.side, st.bet, st.point, st.rtp], ["pass", 100, 0, 0.97]);
        assert.equal(casino.activeGame(p, ID).t0, st.t0, "saved on the player");
        assert.match(C.startRound(p, "pass", 100).error, /Finish your Craps round first/);
        assert.match(C.startRound(p, "field", 100).error, /Pick Pass Line or Don't Pass/);
        const out = roll(p, 7);
        assert.deepEqual([out.ok, out.outcome, out.done, out.pay.total], [true, "win", true, fl((100 * 0.97) / C.PASS_WIN)]);
        assert.equal(getMoney(p), m(900 + 196.78));
        assert.equal(casino.activeGame(p, ID), undefined, "the round is closed");
        assert.equal(casino.roundOf(p, ID), undefined);
        assert.deepEqual(logFor(p).slice(-2), [[-100, "casino craps"], [196.78, "casino craps win"]]);
        const s = stats.playerStats(p.id);
        assert.deepEqual([s.played, s.won, s.wagered, s.paid], [1, 1, 100, 196.78]);
        assert.match(C.rollRound(p).error, /already over/, "no second roll, no second payout");
        assert.equal(getMoney(p), 1096.78);
        clean("pass 7");
    });

    test("come-out, every branch with money: Pass 11 wins, 2/3/12 lose; Don't 2/3 win, 12 is a push, 7/11 lose", () => {
        const p = setup("ComeOut", 10000);
        const cases = [["pass", 11, 196.78], ["pass", 2, 0], ["pass", 3, 0], ["pass", 12, 0], ["dont", 2, 196.58], ["dont", 3, 196.58], ["dont", 12, 100], ["dont", 7, 0], ["dont", 11, 0]];
        for (const [side, t, paid] of cases) {
            const before = getMoney(p);
            start(p, side);
            const out = roll(p, t);
            assert.ok(out.done, `${side} ${t} ends the round`);
            assert.equal(out.pay.total, paid, `${side} come-out ${t}`);
            assert.equal(Math.round((getMoney(p) - before) * 100) / 100, Math.round((paid - 100) * 100) / 100, `${side} ${t} balance`);
            assert.equal(casino.activeGame(p, ID), undefined);
        }
        assert.equal(fl((100 * (0.97 - 1 / 36)) / C.DONT_WIN), 196.58);
        assert.equal(logFor(p).at(-1)[1], "casino craps", "a lost round logs only the stake");
        clean("come-out");
    });

    test("point phase: the point is saved, other totals keep rolling, the point wins Pass / a 7 wins Don't", () => {
        const p = setup("Pointer", 10000);
        start(p, "pass");
        let out = roll(p, 6);
        assert.deepEqual([out.outcome, out.done, casino.activeGame(p, ID).point], ["point", false, 6]);
        for (const t of [2, 3, 11, 12, 10, 8]) {
            out = roll(p, t);
            assert.deepEqual([out.outcome, out.done], ["roll", false], `a ${t} with the point on 6 keeps rolling`);
        }
        assert.equal(casino.activeGame(p, ID).n, 7, "every roll saved");
        out = roll(p, 6);
        assert.deepEqual([out.outcome, out.pay.total], ["win", 196.78]);
        assert.deepEqual(out.state.rolls.map((d) => d[0] + d[1]), [6, 2, 3, 11, 12, 10, 8, 6]);

        const cases = [["pass", 8, 7, 0], ["dont", 4, 7, 196.58], ["dont", 5, 5, 0], ["pass", 10, 10, 196.78], ["dont", 9, 9, 0]];
        for (const [side, pt, last, paid] of cases) {
            const before = getMoney(p);
            start(p, side);
            assert.equal(roll(p, pt).outcome, "point");
            out = roll(p, last);
            assert.equal(out.pay.total, paid, `${side} point ${pt} then ${last}`);
            assert.equal(Math.round((getMoney(p) - before) * 100) / 100, Math.round((paid - 100) * 100) / 100);
        }
        assert.match(casino.recentRounds(p)[0].detail, /Don't: point 9 hit/);
        clean("point");
    });

    test("odds: only after the point, 1x-3x within balance and max bet, once; a win pays true odds x RTP, a seven-out loses them", () => {
        const p = setup("Odds", 1000);
        start(p, "pass");
        assert.deepEqual(C.oddsChoices(p, casino.activeGame(p, ID)), [], "no odds on the come-out");
        assert.match(C.placeOdds(p, 100).error, /once the point is set/);
        roll(p, 4);
        const st = casino.activeGame(p, ID);
        assert.deepEqual(C.oddsChoices(p, st), [{ k: 1, amount: 100, pays: 291 }, { k: 2, amount: 200, pays: 582 }, { k: 3, amount: 300, pays: 873 }]);
        assert.match(C.placeOdds(p, 301).error, /up to 3x your bet \(\$300\)/);
        assert.match(C.placeOdds(p, 100, st.t0 + 1).error, /already over/, "a screen from another round cannot add odds");
        assert.ok(C.placeOdds(p, 300, st.t0).ok);
        assert.equal(getMoney(p), 600);
        assert.match(C.placeOdds(p, 100).error, /already on/);
        assert.deepEqual(C.oddsChoices(p, casino.activeGame(p, ID)), []);
        const out = roll(p, 4);
        assert.deepEqual([out.pay.line, out.pay.odds, out.pay.total], [196.78, 873, 1069.78]);
        assert.equal(getMoney(p), 1669.78);
        assert.deepEqual(logFor(p).slice(-3), [[-100, "casino craps"], [-300, "casino craps"], [1069.78, "casino craps win"]]);
        assert.equal(stats.playerStats(p.id).wagered, 400, "the odds count as wagered");

        start(p, "dont");
        roll(p, 10);
        assert.ok(C.placeOdds(p, 100).ok);
        assert.deepEqual(roll(p, 7).pay, { line: 196.58, odds: 145.5, total: 342.08 }, "a lay on 10 pays 1.5x x RTP");
        start(p, "pass");
        roll(p, 5);
        assert.ok(C.placeOdds(p, 200).ok);
        const before = getMoney(p);
        assert.equal(roll(p, 7).pay.total, 0, "seven out: line and odds lost");
        assert.equal(getMoney(p), before);

        const poor = setup("PoorOdds", 250);
        start(poor, "pass");
        roll(poor, 6);
        assert.deepEqual(C.oddsChoices(poor, casino.activeGame(poor, ID)).map((o) => o.k), [1], "the balance caps the odds");
        casino.setGameCfg(ID, { maxBet: 150 });
        const rich = player("RichOdds", 5000);
        start(rich, "pass");
        roll(rich, 8);
        assert.deepEqual(C.oddsChoices(rich, casino.activeGame(rich, ID)).map((o) => o.k), [1], "the max bet caps the odds");
        assert.match(C.placeOdds(rich, 200).error, /Bets on Craps are/);
        roll(rich, 7);
        casino.setGameCfg(ID, { maxBet: 1000000, rtp: 60 });
        start(rich, "dont");
        roll(rich, 4);
        assert.deepEqual(C.oddsChoices(rich, casino.activeGame(rich, ID)), [], "at 60% a lay on 4 would pay back 0.9x: not offered");
        assert.match(C.placeOdds(rich, 100).error, /not offered/);
        casino.setGameCfg(ID, { rtp: 97 });
        clean("odds");
    });

    test("the RTP is fixed when the round starts; Casino Settings changes the payouts of new rounds", () => {
        const p = setup("Rtp", 10000);
        start(p, "pass");
        casino.setGameCfg(ID, { rtp: 100 });
        assert.equal(roll(p, 7).pay.total, 196.78, "the round kept its 97%");
        start(p, "pass");
        assert.equal(roll(p, 11).pay.total, fl(495 / 244 * 100), "a new round pays 2.028x at 100%");
        casino.setGameCfg(ID, { rtp: 97, enabled: false });
        assert.match(C.startRound(p, "pass", 100).error, /Craps is closed/);
        casino.setGameCfg(ID, { enabled: true });
        clean("rtp");
    });

    test("idle timeout: the dice roll the round out and pay it; not before; an unreadable round is refunded", async () => {
        const p = setup("Idle", 1000);
        start(p, "pass");
        roll(p, 4);
        env.clock += 9 * 60000;
        casino.sweepPlayer(p);
        assert.ok(casino.activeGame(p, ID), "9 minutes: still waiting");
        env.clock += 60000;
        dice(PAIR[10], PAIR[7]);
        casino.sweepPlayer(p);
        assert.equal(casino.activeGame(p, ID), undefined);
        assert.equal(getMoney(p), 900);
        assert.ok(said(p, /Craps: 3 roll\(s\), seven out on 4 - lost \$100/), p.messages.map(plain).join(" / "));
        assert.equal(stats.playerStats(p.id).played, 1);

        const t0 = start(p, "dont").t0;
        env.clock += 10 * 60000;
        dice(PAIR[3]);
        casino.sweepPlayer(p);
        assert.equal(getMoney(p), m(800 + 196.58), "a come-out 3 wins Don't Pass for them");
        assert.match(C.rollRound(p, t0).error, /already over/, "the old table's Roll button does nothing");
        assert.equal(queue.length, 0);

        assert.ok(casino.takeBet(p, ID, 100).ok);
        casino.saveActive(p, ID, { side: "field" });
        const bal = getMoney(p);
        plan(p, { canceled: true });
        await casino.openGame(p, ID);
        assert.equal(getMoney(p), bal + 100, "refunded");
        assert.ok(said(p, /could not be read, so your \$100 bet was refunded/));
        assert.ok(casino.takeBet(p, ID, 50).ok);
        casino.saveActive(p, ID, { side: "field" });
        env.clock += 10 * 60000;
        casino.sweepPlayer(p);
        assert.equal(getMoney(p), bal + 100, "the sweep refunds what resolve() cannot finish");
        clean("idle");
    });

    test("screens: pick a side, bet, roll, add odds, close; reopening resumes the round; Play Again; every line fits", async () => {
        const p = setup("Screens", 10000);
        dice(PAIR[6]);
        plan(p, "Pass Line", "$1,000", "Roll the dice", "Add odds", "1x odds: $1,000", { canceled: true }); // the $1,000 chip starts the round
        await casino.openGame(p, ID);
        let st = casino.activeGame(p, ID);
        assert.deepEqual([st.side, st.bet, st.point, st.odds], ["pass", 1000, 6, 1000], "closing the form kept the round");
        assert.equal(getMoney(p), 8000);
        const table = shown.at(-1);
        assert.deepEqual([L.layoutOf(table), L.titleOf(table)], ["table", "§lCraps"]);
        for (const re of [/How to play: roll a 6 again before a 7/, /Bet: Pass Line \$1,000 \+ odds \$1,000/, /Multiplier: 1\.967x, odds 2\.134x/, /Potential payout: \$4,101\.82/, /Point: 6/, /Last roll: \[2\] \[4\] = 6/]) {
            assert.match(plain(table.body), re);
        }
        assert.ok(!table.buttons.some((b) => first(b) === "Add odds"), "odds go on once");

        fresh();
        dice(PAIR[6]);
        plan(p, "Roll the dice", "Play again", { canceled: true });
        await casino.openGame(p, ID);
        assert.match(plain(shown[0].body), /Point: 6/, "reopened straight onto the table");
        const result = shown.find((f) => /you win/.test(plain(f.body)));
        assert.ok(result, "the result screen");
        assert.match(plain(result.body), /Point 6 hit - you win!/);
        assert.match(plain(result.body), /Paid: \$4,101\.82 \(\+\$2,101\.82\)/);
        st = casino.activeGame(p, ID);
        assert.deepEqual([st.side, st.bet, st.point], ["pass", 1000, 0], "Play Again started the same bet");
        assert.equal(getMoney(p), m(8000 + 4101.82 - 1000));

        dice(PAIR[12]);
        plan(p, "Roll the dice", "Other side", "Don't Pass", { canceled: true });
        await casino.openGame(p, ID);
        assert.match(plain(shown.find((f) => /Lost:/.test(plain(f.body))).body), /Craps 12 - you lose\./);
        assert.equal(casino.activeGame(p, ID), undefined, "closing the bet screen starts nothing");

        plan(p, "How to play", { canceled: true });
        await casino.openGame(p, ID);
        assert.match(plain(shown.at(-1).body), /12 is a push/);
        for (const f of shown) {
            assertLines(f, plain(f.title));
            if (L.titleOf(f) === "§lCraps") assert.match(plain(f.body), /How to play/, "every Craps screen says how to play");
            assert.ok(L.layoutOf(f), `every Craps form is a casino GUI: ${plain(f.title)}`);
        }
        clean("screens");
    });

    test("the Casino lists Craps; /casino craps opens it; a closed Craps still lets a round in progress finish", async () => {
        const p = setup("Lobby", 1000);
        const list = await L.formOf(p, () => casino.openCasino(p));
        assertLines(list, "casino list");
        const b = list.buttons.find((x) => first(x.text) === "Craps");
        assert.ok(b, "Craps is in the Casino");
        assert.equal(plain(b.text), "Craps");
        plan(p, { canceled: true });
        H.runCommand(p, "/casino craps");
        H.runTicks(1);
        await tick();
        assert.equal(L.titleOf(shown.at(-1)), "§lCraps");

        start(p, "pass");
        roll(p, 9);
        casino.setGameCfg(ID, { enabled: false });
        plan(p, { canceled: true });
        await casino.openGame(p, ID);
        assert.match(plain(shown.at(-1).body), /Point: 9/, "the table, not an error");
        dice(PAIR[9]);
        plan(p, "Roll the dice", "Play again", { canceled: true });
        await casino.openGame(p, ID);
        assert.match(plain(shown.at(-1).body), /Craps is closed right now/, "Play Again explains the game is closed");
        assert.equal(casino.activeGame(p, ID), undefined);
        assert.equal(getMoney(p), 1096.78);
        casino.setGameCfg(ID, { enabled: true });
        clean("lobby");
    });

    test("screens: Change bet on a result starts the same side from one chip tap; Play again is one tap", async () => {
        const p = setup("Rechip", 1000);
        dice(PAIR[7], PAIR[11]);
        plan(p, "Pass Line", "$100", "Roll the dice", "Play again", "Roll the dice", "Change bet", "$50", { canceled: true });
        await casino.openGame(p, ID);
        assert.deepEqual(shown.map(L.layoutOf), ["table", "grid4", "table", "table", "table", "table", "grid4", "table"], "start, chips, table, result, table, result, chips, table");
        const st = casino.activeGame(p, ID);
        assert.deepEqual([st.side, st.bet, st.point], ["pass", 50, 0], "the $50 chip started Pass Line at once");
        const win = fl(100 * C.lineMult("pass", 0.97));
        assert.equal(getMoney(p), m(1000 - 100 + win - 100 + win - 50));
        clean("rechip");
    });

    test("2,000 seeded rounds through the real money path: every cent is accounted for", () => {
        const p = setup("Marathon", 10000000);
        const pick = mulberry32(99);
        src = mulberry32(7);
        let staked = 0;
        let paid = 0;
        for (let i = 0; i < 2000; i++) {
            start(p, pick() < 0.5 ? "pass" : "dont");
            staked += 100;
            for (;;) {
                const st = casino.activeGame(p, ID);
                if (st.point && !st.odds && pick() < 0.5) {
                    assert.ok(C.placeOdds(p, 200).ok);
                    staked += 200;
                }
                const out = C.rollRound(p);
                assert.ok(out.ok, out.error);
                if (out.done) {
                    paid += out.pay.total;
                    break;
                }
            }
        }
        src = null;
        staked = Math.round(staked * 100) / 100;
        paid = Math.round(paid * 100) / 100;
        const s = stats.playerStats(p.id);
        assert.deepEqual([s.played, s.wagered, s.paid], [2000, staked, paid]);
        assert.equal(getMoney(p), Math.round((10000000 - staked + paid) * 100) / 100);
        console.log(`# craps money path: 2,000 rounds, $${staked} staked, $${paid} paid (${((paid / staked) * 100).toFixed(2)}%)`);
        clean("marathon");
    });

    await run();
}

// casino/craps.js - Craps for in-game money (never real money). Bet Pass Line or Don't Pass, then every
// roll of the two dice is one button press: the come-out roll, then (when a point is set) rolls until
// the point or a 7. Odds behind the line (1x - 3x the bet) are optional once the point is set.
// Money moves ONLY through ./core.js (takeBet / settle). The round is saved on the player after every
// roll, so closing the form never loses it; a round left idle for the casino timeout is rolled out
// to the end by resolve() (a line bet cannot be taken back, exactly as at a real table).
//
// Payouts come from the game's RTP (Casino Settings, 97% by default) so that EVERY bet returns that
// share on average, whichever side or odds a player picks (payouts include the stake):
//   Pass Line win     rtp / P(win)                  P(win) = 244/495    (2.029x at 100%, 1.967x at 97%)
//   Don't Pass win    (rtp - 1/36) / P(win)         P(win) = 949/1980   (a come-out 12 is a push)
//   odds (Pass)       true odds x rtp               4/10: 3x, 5/9: 2.5x, 6/8: 2.2x      (at 100%)
//   odds (Don't)      true lay odds x rtp           4/10: 1.5x, 5/9: 1.667x, 6/8: 1.833x
// At a very low RTP an odds win could pay back less than its stake; odds are not offered on such a point.
import { fmtMoney, getMoney } from "../core/money.js";
import { err, info, menu, sound } from "../core/ui.js";
import { floorMoney, roundMoney } from "../core/util.js";
import { activeGame, askBet, chipMoney, casinoCfg, checkBet, now, refundBet, registerGame, replayButtons, rngInt, roundOf, rtpOf, saveActive, settle, takeBet } from "./core.js";
import { casinoTitle } from "./look.js";

const ID = "craps";
export const WAYS = { 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3 }; // ways (of 36) to roll each point
export const PASS_WIN = 244 / 495;
export const DONT_WIN = 949 / 1980;
export const DONT_PUSH = 1 / 36;
export const ODDS_MAX = 3;
const HISTORY = 12;
const MAX_AUTO_ROLLS = 1000;
export const SIDES = { pass: "Pass Line", dont: "Don't Pass" };

// --- the rules (pure) ------------------------------------------------------------------------------
/** What a line win pays back per $1 (stake included) at return-to-player `rtp` (0.97). */
export function lineMult(side, rtp) {
    return side === "dont" ? (rtp - DONT_PUSH) / DONT_WIN : rtp / PASS_WIN;
}

/** What an odds win pays back per $1 (stake included) on `point`. */
export function oddsMult(side, point, rtp) {
    const w = WAYS[point];
    if (!w) return 0;
    return side === "dont" ? (rtp * (w + 6)) / 6 : (rtp * (w + 6)) / w;
}

/** Two dice, 1 - 6 each, from the casino's one random helper. */
export function throwDice() {
    return [1 + rngInt(6), 1 + rngInt(6)];
}

/** One roll's verdict: "win" | "lose" | "push" | "point" (a point is set) | "roll" (keep rolling). */
export function judge(side, point, total) {
    const pass = side !== "dont";
    if (!point) {
        if (total === 7 || total === 11) return pass ? "win" : "lose";
        if (total === 2 || total === 3) return pass ? "lose" : "win";
        if (total === 12) return pass ? "lose" : "push";
        return "point";
    }
    if (total === point) return pass ? "win" : "lose";
    if (total === 7) return pass ? "lose" : "win";
    return "roll";
}

/** A roll applied to a round (pure): { state (a new object), outcome, total, dice }. */
export function applyRoll(state, dice) {
    const total = dice[0] + dice[1];
    const outcome = judge(state.side, state.point, total);
    const next = { ...state, n: (state.n ?? 0) + 1, rolls: [...(state.rolls ?? []), dice].slice(-HISTORY) };
    if (outcome === "point") next.point = total;
    return { state: next, outcome, total, dice };
}

/** Everything a finished round pays back, stakes included: { line, odds, total } (whole cents). */
export function payoutOf(state, outcome) {
    const odds0 = state.odds > 0 ? state.odds : 0;
    if (outcome === "push") return { line: state.bet, odds: odds0, total: roundMoney(state.bet + odds0) };
    if (outcome !== "win") return { line: 0, odds: 0, total: 0 };
    const line = floorMoney(state.bet * lineMult(state.side, state.rtp));
    const odds = odds0 ? floorMoney(odds0 * oddsMult(state.side, state.point, state.rtp)) : 0;
    return { line, odds, total: roundMoney(line + odds) };
}

/** A few words on how a finished round went (point = the point when it ended, 0 on the come-out). */
export function storyOf(point, total, outcome) {
    if (outcome === "push") return "12 on the come-out, a push";
    if (!point) return total === 7 || total === 11 ? `${total} on the come-out` : `craps ${total}`;
    return total === 7 ? `seven out on ${point}` : `point ${point} hit`;
}

function validState(s) {
    return !!s && typeof s === "object" && !!SIDES[s.side] && s.bet > 0 && s.rtp > 0 && (s.point === 0 || !!WAYS[s.point]) && Array.isArray(s.rolls);
}

const detailOf = (st, total, outcome) => `${st.side === "dont" ? "Don't" : "Pass"}${st.odds > 0 ? " +odds" : ""}: ${storyOf(st.point, total, outcome)}`;

// --- rounds (money through core.js only) -----------------------------------------------------------
/** Take the line bet and open a round. -> { ok, error?, state } */
export function startRound(player, side, amount) {
    if (!SIDES[side]) return { ok: false, error: "Pick Pass Line or Don't Pass." };
    if (activeGame(player, ID) !== undefined) return { ok: false, error: "Finish your Craps round first." };
    if (roundOf(player, ID)) refundBet(player, ID); // a stake whose round was cut off before it saved goes back
    const r = takeBet(player, ID, amount);
    if (!r.ok) return { ok: false, error: r.error };
    const state = { v: 1, t0: now(), side, bet: r.amount, odds: 0, point: 0, rtp: rtpOf(ID), n: 0, rolls: [] };
    if (!saveActive(player, ID, state)) {
        refundBet(player, ID);
        return { ok: false, error: "Your Craps round could not be saved, so your bet was refunded." };
    }
    return { ok: true, state };
}

/** True when odds can go on this round's point: set, none yet, and a win would pay more than the stake. */
export function oddsOpen(st) {
    return validState(st) && !!st.point && !(st.odds > 0) && oddsMult(st.side, st.point, st.rtp) > 1;
}

/** Odds a player can add now: [{ k, amount, pays }] (1x - 3x the line bet, within the limits and balance). */
export function oddsChoices(player, st) {
    if (!oddsOpen(st)) return [];
    const out = [];
    for (let k = 1; k <= ODDS_MAX; k++) {
        const amount = roundMoney(st.bet * k);
        if (!checkBet(player, ID, amount, true)) out.push({ k, amount, pays: floorMoney(amount * oddsMult(st.side, st.point, st.rtp)) });
    }
    return out;
}

/** Put odds behind the line (once a round, point set). `t0` = the round the screen showed. */
export function placeOdds(player, amount, t0) {
    const st = activeGame(player, ID);
    if (!validState(st) || (t0 !== undefined && st.t0 !== t0)) return { ok: false, error: "That Craps round is already over." };
    if (!st.point) return { ok: false, error: "Odds go on once the point is set." };
    if (st.odds > 0) return { ok: false, error: "Your odds bet is already on." };
    if (!oddsOpen(st)) return { ok: false, error: "Odds are not offered at this table's payouts." };
    const a = roundMoney(Number(amount));
    const cap = roundMoney(st.bet * ODDS_MAX);
    if (!(a > 0) || a > cap) return { ok: false, error: `Odds can be up to ${ODDS_MAX}x your bet (${fmtMoney(cap)}).` };
    const r = takeBet(player, ID, a);
    if (!r.ok) return { ok: false, error: r.error };
    st.odds = r.amount;
    saveActive(player, ID, st);
    return { ok: true, state: st };
}

/** Roll once. -> { ok, error?, dice, total, outcome, state, done, pay?, res? } (res = settle()'s answer). */
export function rollRound(player, t0) {
    const st = activeGame(player, ID);
    if (!validState(st) || (t0 !== undefined && st.t0 !== t0)) return { ok: false, error: "That Craps round is already over." };
    const step = applyRoll(st, throwDice());
    if (step.outcome === "point" || step.outcome === "roll") {
        saveActive(player, ID, step.state);
        return { ok: true, ...step, done: false };
    }
    const pay = payoutOf(step.state, step.outcome);
    const res = settle(player, ID, roundMoney(st.bet + st.odds), pay.total, detailOf(step.state, step.total, step.outcome));
    return { ok: res.ok, error: res.error, ...step, done: true, pay, res };
}

/** Idle timeout: the dice keep rolling until the round is decided, then it is paid as usual. */
function resolveCraps(player, state, round) {
    if (!validState(state)) return undefined; // left open: core refunds it
    let st = state;
    for (let i = 0; i < MAX_AUTO_ROLLS; i++) {
        const step = applyRoll(st, throwDice());
        st = step.state;
        if (step.outcome === "point" || step.outcome === "roll") continue;
        const pay = payoutOf(st, step.outcome);
        const res = settle(player, ID, round.bet, pay.total, detailOf(st, step.total, step.outcome));
        if (res.ok) {
            const how = pay.total > 0 ? `paid ${fmtMoney(pay.total)}` : `lost ${fmtMoney(res.bet)}`;
            info(player, `Craps: ${st.n} roll(s), ${storyOf(st.point, step.total, step.outcome)} - ${how}.`);
        }
        return res;
    }
    return undefined;
}

/// --- screens -----------------------------------------------------------------------------------------
// The table (casino/look.js "table"): the point and the last roll big in the middle, Roll / Add odds
// as the action row. A side opens the chip screen (a chip starts the round); the result has Play
// again (same side, same bet) as one tap.
const fmtX = (m) => `${Math.floor(m * 1000 + 1e-6) / 1000}x`;
const sum = (d) => d[0] + d[1];
const diceText = (d) => `§f[${d[0]}] [${d[1]}]§7 = §e${sum(d)}`;
const closeOf = (back) => (back ? undefined : "Close");
const TITLE = casinoTitle("table", "§lCraps");

function howNow(st) {
    if (!st.point) return st.side === "pass" ? "7 or 11 wins; 2, 3 or 12 loses; any other total is the point." : "2 or 3 wins; 7 or 11 loses; 12 is a push; any other total is the point.";
    return st.side === "pass" ? `roll a ${st.point} again before a 7 to win.` : `a 7 before another ${st.point} wins.`;
}

function openCraps(player, back) {
    const st = activeGame(player, ID);
    if (st === undefined) return startScreen(player, back);
    if (!validState(st)) {
        const back$ = refundBet(player, ID);
        err(player, `Your Craps round could not be read, so your ${fmtMoney(back$)} bet was refunded.`);
        return startScreen(player, back);
    }
    return tableScreen(player, back);
}

function startScreen(player, back, note) {
    const rtp = rtpOf(ID);
    const again = () => startScreen(player, back);
    return menu(player, {
        title: TITLE,
        body: [
            note && `§c${note}`,
            "§7How to play: §fbet Pass Line or Don't Pass, then roll two dice. How to play has the full rules.",
            `§7Balance: §a${fmtMoney(getMoney(player))}`,
            `§7Wins pay: §fPass Line ${fmtX(lineMult("pass", rtp))}§7, §fDon't Pass ${fmtX(lineMult("dont", rtp))}`,
        ]
            .filter(Boolean)
            .join("\n"),
        buttons: [
            { text: `§lPass Line§r\n§7wins pay ${fmtX(lineMult("pass", rtp))}`, icon: "textures/items/bone", run: () => newRound(player, "pass", back) },
            { text: `§lDon't Pass§r\n§7wins pay ${fmtX(lineMult("dont", rtp))}`, icon: "textures/blocks/bone_block_side", run: () => newRound(player, "dont", back) },
            { text: "How to play\n§7rules and payouts", icon: "textures/items/paper", run: () => rulesScreen(player, again) },
        ],
        back,
        closeText: closeOf(back),
    });
}

/** A new round on `side`: the chip screen (or `amount` straight away for Play again), then the table. */
async function newRound(player, side, back, amount) {
    if (activeGame(player, ID) !== undefined) return tableScreen(player, back);
    const how = `§7How to play: §f${SIDES[side]} - ${howNow({ side, point: 0 })}`;
    const bet = amount ?? (await askBet(player, ID, () => startScreen(player, back), undefined, { how }));
    if (bet === undefined) return undefined;
    const r = startRound(player, side, bet);
    if (!r.ok) return startScreen(player, back, r.error);
    return tableScreen(player, back);
}

function tableScreen(player, back, note) {
    const st = activeGame(player, ID);
    if (!validState(st)) return startScreen(player, back);
    const lm = lineMult(st.side, st.rtp);
    const om = st.point ? oddsMult(st.side, st.point, st.rtp) : 0;
    const win = payoutOf(st, "win").total;
    const last = st.rolls[st.rolls.length - 1];
    const need = st.side === "pass" ? `a ${st.point} before a 7` : `a 7 before a ${st.point}`;
    const canOdds = oddsChoices(player, st).length > 0;
    return menu(player, {
        title: TITLE,
        body: [
            note && `§c${note}`,
            st.point ? `§7Point: §e§l${st.point}§r   §7need §f${need}` : "§7Next: §f§lthe come-out roll§r",
            last && `§7Last roll: §l${diceText(last)}§r`,
            st.rolls.length > 1 && `§7Rolls: §f${st.rolls.map(sum).join(", ")}`,
            "",
            `§7Bet: §f${SIDES[st.side]} §a${fmtMoney(st.bet)}${st.odds > 0 ? `§7 + odds §a${fmtMoney(st.odds)}` : ""}`,
            `§7Multiplier: §f${fmtX(lm)}${st.odds > 0 ? `§7, odds §f${fmtX(om)}` : ""}`,
            `§7Potential payout: §a${fmtMoney(win)}`,
            `§7How to play: §f${howNow(st)}`,
            `§7You can close this: the round waits for you (${casinoCfg().timeoutMin} min, then it is rolled out).`,
        ]
            .filter((l) => l !== undefined && l !== false && l !== null)
            .join("\n"),
        buttons: [
            { text: `§l§aRoll the dice§r\n§7${st.point ? `need ${need}` : "the come-out roll"}`, icon: "textures/ui/refresh", run: () => rollScreen(player, back, st.t0) },
            canOdds && { text: `§lAdd odds§r\n§7up to ${ODDS_MAX}x, pays ${fmtX(om)}`, icon: "textures/ui/color_plus", run: () => oddsScreen(player, back, st.t0) },
            { text: "How to play\n§7rules and payouts", icon: "textures/items/paper", run: () => rulesScreen(player, () => tableScreen(player, back)) },
        ],
        back,
        closeText: closeOf(back),
    });
}

function rollScreen(player, back, t0) {
    const out = /** @type {any} */ (rollRound(player, t0));
    if (!out.dice) {
        info(player, "That Craps round was already finished.");
        return startScreen(player, back);
    }
    if (!out.done) {
        sound(player, "random.click");
        return tableScreen(player, back);
    }
    const bet = out.res?.bet ?? 0;
    sound(player, out.pay.total > bet ? "random.levelup" : out.outcome === "push" ? "random.pop" : "note.bass");
    return resultScreen(player, back, out);
}

function resultScreen(player, back, out) {
    const st = out.state;
    const staked = out.res?.bet ?? roundMoney(st.bet + st.odds);
    const paid = out.pay.total;
    const story = storyOf(st.point, out.total, out.outcome);
    const head = out.outcome === "win" ? `§a§l${story} - you win!` : out.outcome === "push" ? `§e§l${story}: your bet is back.` : `§c§l${story} - you lose.`;
    return menu(player, {
        title: TITLE,
        body: [
            `§7Roll: §l${diceText(out.dice)}§r`,
            head.replace(/^((?:§.)+)(.)/, (m, c, ch) => c + ch.toUpperCase()),
            "",
            `§7Bet: §f${SIDES[st.side]} ${fmtMoney(st.bet)}${st.odds > 0 ? ` + odds ${fmtMoney(st.odds)}` : ""}`,
            paid > staked ? `§7Paid: §a${fmtMoney(paid)} §7(+${fmtMoney(roundMoney(paid - staked))})` : paid > 0 ? `§7Returned: §f${fmtMoney(paid)}` : `§7Lost: §c${fmtMoney(staked)}`,
            st.rolls.length > 1 && `§7Rolls: §f${st.rolls.map(sum).join(", ")}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}`,
            "§7How to play: §fPlay again keeps the side and the bet; Other side switches Pass and Don't.",
        ]
            .filter((l) => l !== undefined && l !== false)
            .join("\n"),
        buttons: [
            ...replayButtons(
                player,
                back,
                st.bet,
                () => newRound(player, st.side, back, st.bet),
                () => newRound(player, st.side, back),
                `${SIDES[st.side]} ${fmtMoney(st.bet)}`,
            ),
            { text: "Other side\n§7Pass or Don't Pass", icon: "textures/items/bone", run: () => startScreen(player, back) },
        ],
    });
}

function oddsScreen(player, back, t0) {
    const st = activeGame(player, ID);
    const toTable = () => tableScreen(player, back);
    if (!validState(st) || st.t0 !== t0 || !st.point || st.odds > 0) return toTable();
    const need = st.side === "pass" ? `a ${st.point} before a 7` : `a 7 before a ${st.point}`;
    const opts = oddsChoices(player, st);
    return menu(player, {
        title: casinoTitle("grid3", "§lCraps - Odds"),
        body: [
            `§7How to play: §fodds ride with your ${SIDES[st.side]} bet and win with it (${need}).`,
            `§7Odds pay §f${fmtX(oddsMult(st.side, st.point, st.rtp))}§7 (the true odds x RTP).`,
            `§7Your bet: §f${fmtMoney(st.bet)}§7, point §e${st.point}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}`,
            !opts.length && "§cYou cannot add odds right now.",
        ]
            .filter(Boolean)
            .join("\n"),
        buttons: opts.map((o) => ({
            text: `§l${o.k}x odds: ${chipMoney(o.amount)}§r\n§7pays ${chipMoney(o.pays)}`,
            icon: "textures/ui/color_plus",
            run: () => {
                const r = placeOdds(player, o.amount, t0);
                return tableScreen(player, back, r.ok ? undefined : r.error);
            },
        })),
        back: toTable,
    });
}

function rulesScreen(player, back) {
    const rtp = rtpOf(ID);
    const odds = (p) => `§7${p} or ${14 - p}: §fPass ${fmtX(oddsMult("pass", p, rtp))}§7, §fDon't ${fmtX(oddsMult("dont", p, rtp))}`;
    return menu(player, {
        title: casinoTitle("table", "§lCraps rules"),
        body: [
            "§7Two dice are rolled; only their total counts. Every bet is in-game money.",
            "§fPass Line: §7the first roll (the come-out) wins on 7 or 11 and loses on 2, 3 or 12. Any other total becomes the point: keep rolling - the point again wins, a 7 loses.",
            "§fDon't Pass: §7the opposite. 2 or 3 wins, 7 or 11 loses, 12 is a push (your bet comes back). Once the point is set, a 7 wins and the point loses.",
            `§fOdds: §7once the point is set you can add 1x - ${ODDS_MAX}x your bet. They win or lose with your line bet and pay the true odds x RTP:`,
            odds(4),
            odds(5),
            odds(6),
            `§fLine wins pay: §7Pass Line ${fmtX(lineMult("pass", rtp))}, Don't Pass ${fmtX(lineMult("dont", rtp))} (your bet included; RTP ${Math.round(rtp * 1000) / 10}%).`,
            `§7Your round is saved: close the form and come back any time. Left for ${casinoCfg().timeoutMin} minutes, it is rolled out for you.`,
        ].join("\n"),
        buttons: [],
        back,
    });
}

registerGame({
    id: ID,
    name: "Craps",
    icon: "textures/items/bone",
    blurb: "pass or don't pass",
    open: openCraps,
    resolve: resolveCraps,
});

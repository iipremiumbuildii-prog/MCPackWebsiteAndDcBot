// casino/hilo.js - Hi-Lo (in-game money only, never real money). A card is shown and the player calls
// the next card Higher, Lower or the Same. Every right call raises the multiplier by that call's fair
// odds; a wrong call loses the bet; Cash Out pays bet x multiplier any time after the first right
// call. Money moves ONLY through ./core.js (askBet / takeBet / settle).
//
// Cards: 0..51, rank = c % 13 (0 = ace, the lowest .. 12 = king, the highest), suit = floor(c / 13)
// (spades, hearts, diamonds, clubs). Every card comes from a freshly shuffled 52-card deck, so each
// rank is exactly 1/13 whatever came before and the odds on screen are exact. From rank r (1 = ace ..
// 13 = king) Higher wins on 13 - r ranks, Lower on r - 1 ranks, Same on 1 rank; a tie loses Higher
// and Lower. Higher is not offered on a king, nor Lower on an ace (neither can win).
//
// Odds: after n right calls the multiplier is RTP x the product of 13 / (winning ranks) over those
// calls - fair odds, with the RTP (fixed for the round when it starts) taken once per round. So a
// round returns RTP on average whichever calls are made and whenever the player cashes out
// (scenario.casino_hilo proves it exactly and with a seeded 200k-round simulation). A right call
// that takes the multiplier to MAX_MULT or more cashes the round out by itself.
//
// The round is kept on the player (activeGame/saveActive): closing a form, a relog or a restart shows
// the same card again. A round left idle is cashed out at its multiplier by resolve() (the bet back
// when no call was right yet). Cards are written "7-H" / "7 of Hearts": the game's fonts have no suit
// symbols (see casino/blackjack.js).
import { fmtMoney, getMoney } from "../core/money.js";
import { err, menu, sound } from "../core/ui.js";
import { compact, floorMoney } from "../core/util.js";
import { activeGame, askBet, gameCfg, gameClosed, now, refundBet, registerGame, rngInt, roundOf, rtpOf, saveActive, settle, takeBet } from "./core.js";

export const HILO_ID = "hilo";
const ID = HILO_ID;
export const RANKS = 13;
export const CARDS = 52;
export const MAX_MULT = 1000000; // a right call that reaches x1,000,000 cashes out by itself
const TRAIL = 6; // earlier cards kept for the screen

const RANK_NAMES = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["S", "H", "D", "C"];
const SUIT_NAMES = ["Spades", "Hearts", "Diamonds", "Clubs"];
export const GUESSES = ["hi", "lo", "eq"];
const CALL = { hi: "Higher than", lo: "Lower than", eq: "Same as" };
const WORD = { hi: "higher", lo: "lower", eq: "the same" };

const ICON = {
    game: "textures/items/painting",
    hi: "textures/ui/up_arrow",
    lo: "textures/ui/down_arrow",
    eq: "textures/items/ender_eye",
    cash: "textures/items/emerald",
    again: "textures/ui/refresh",
    change: "textures/items/gold_ingot",
};
const HOW =
    "§7How to play: call the next card §fHigher§7, §fLower§7 or the §fSame§7. Aces are low, kings are high. " +
    "Every right call raises the multiplier; a wrong call loses the bet. Cash out any time after your first right call.";

// --- cards ---------------------------------------------------------------------------------------
/** 1 = ace (the lowest) .. 13 = king (the highest). */
export const rankOf = (c) => (c % RANKS) + 1;
export const cardName = (c) => `${RANK_NAMES[c % RANKS]}-${SUITS[Math.floor(c / RANKS)]}`;
export const cardLong = (c) => `${RANK_NAMES[c % RANKS]} of ${SUIT_NAMES[Math.floor(c / RANKS)]}`;
const suitColour = (c) => (Math.floor(c / RANKS) === 1 || Math.floor(c / RANKS) === 2 ? "§c" : "§f");
const cardText = (c) => `${suitColour(c)}${cardName(c)}`;

/** One card from a freshly shuffled deck, through the casino's one rng. */
export const drawCard = () => rngInt(CARDS);

// --- odds ----------------------------------------------------------------------------------------
/** How many of the 13 ranks make `guess` right from rank `r` (1..13). */
export function winRanks(r, guess) {
    if (guess === "hi") return RANKS - r;
    if (guess === "lo") return r - 1;
    return guess === "eq" ? 1 : 0;
}

export const canGuess = (r, guess) => winRanks(r, guess) > 0;
export const chanceOf = (r, guess) => winRanks(r, guess) / RANKS;

/** One over the chance of a right call: 13 / winning ranks (0 = the call cannot win). */
export function fairOdds(r, guess) {
    const w = winRanks(r, guess);
    return w > 0 ? RANKS / w : 0;
}

/** Is `next` a right call of `guess` after `card`? */
export function isRight(card, guess, next) {
    const a = rankOf(card);
    const b = rankOf(next);
    return guess === "hi" ? b > a : guess === "lo" ? b < a : guess === "eq" && b === a;
}

/** "x1.23", "x6,364.17", "x5.04M" - rounded DOWN to the hundredth, as nothing pays more than shown. */
export function fmtX(mult) {
    const v = Math.floor(Number(mult) * 100 + 1e-7) / 100;
    if (!Number.isFinite(v)) return "x0.00";
    if (v >= 1e6) return `x${compact(v)}`;
    const [whole, cents] = v.toFixed(2).split(".");
    return `x${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

/** fmtX for a button line: "x6.36K" from a thousand up, so a line stays inside 24 characters. */
export const fmtXs = (mult) => (mult >= 1000 ? `x${compact(Math.floor(mult * 100) / 100)}` : fmtX(mult));

// --- the round -------------------------------------------------------------------------------------
// state = { id, c: the card showing, n: right calls, x: product of their fair odds, r: RTP fraction,
//           h: earlier cards (oldest first, at most TRAIL) }
export function validState(st) {
    return (
        !!st &&
        typeof st === "object" &&
        typeof st.id === "string" &&
        Number.isInteger(st.c) &&
        st.c >= 0 &&
        st.c < CARDS &&
        Number.isInteger(st.n) &&
        st.n >= 0 &&
        Number.isFinite(st.x) &&
        st.x >= 1 &&
        Number(st.r) > 0 &&
        Array.isArray(st.h)
    );
}

/** What the round pays per 1 bet right now: 1 (the bet back) before the first right call. */
export const multOf = (st) => (st.n > 0 ? st.x * Number(st.r) : 1);
/** What the round would pay per 1 bet after a right `guess` from the card showing. */
export const nextMult = (st, guess) => st.x * fairOdds(rankOf(st.c), guess) * Number(st.r);
const betOf = (player) => roundOf(player, ID)?.bet ?? 0;

let serial = 0;
const newRoundId = () => `${now().toString(36)}.${(++serial).toString(36)}`;

export function newState(rtp = rtpOf(ID)) {
    return { id: newRoundId(), c: drawCard(), n: 0, x: 1, r: rtp, h: [] };
}

/** The pure step: `next` drawn after a `guess` -> { right, state } (a new object; `st` is untouched). */
export function stepState(st, guess, next) {
    if (!isRight(st.c, guess, next)) return { right: false, state: st };
    const x = st.x * fairOdds(rankOf(st.c), guess);
    return { right: true, state: { ...st, c: next, n: st.n + 1, x, h: [...st.h, st.c].slice(-TRAIL) } };
}

/** Start a round: { ok, error?, state?, bet? }. The stake is taken here. */
export function startHilo(player, amount) {
    if (activeGame(player, ID) !== undefined) return { ok: false, error: "Finish your Hi-Lo round first." };
    const bet = takeBet(player, ID, amount);
    if (!bet.ok) return bet;
    const state = newState();
    if (!saveActive(player, ID, state)) {
        refundBet(player, ID);
        return { ok: false, error: "That round could not be saved - your bet was refunded." };
    }
    return { ok: true, state, bet: bet.total };
}

function finish(player, st, bet, why) {
    const mult = multOf(st);
    const settled = settle(player, ID, bet, floorMoney(bet * mult), `${why} ${fmtX(mult)} (${st.n} right)`);
    return { kind: "cashed", state: st, settled, mult };
}

/**
 * Call the next card of the round `roundId` (a form drawn for an older round changes nothing).
 * -> { kind: "right" | "wrong" | "top" | "none" | "stale" | "gone", state?, from?, card?, guess?, settled?, mult? }
 */
export function guessHilo(player, guess, roundId) {
    const st = activeGame(player, ID);
    if (!validState(st)) return { kind: "gone" };
    if (roundId !== undefined && st.id !== roundId) return { kind: "stale", state: st };
    if (!GUESSES.includes(guess) || !canGuess(rankOf(st.c), guess)) return { kind: "none", state: st };
    const bet = betOf(player);
    const card = drawCard();
    const step = stepState(st, guess, card);
    const told = { from: st.c, card, guess };
    if (!step.right) {
        const settled = settle(player, ID, bet, 0, `${cardName(st.c)} ${WORD[guess]}, got ${cardName(card)} (${st.n} right)`);
        return { kind: "wrong", state: st, settled, mult: 0, ...told };
    }
    saveActive(player, ID, step.state);
    if (multOf(step.state) >= MAX_MULT) return { ...finish(player, step.state, bet, "top multiplier"), kind: "top", ...told };
    return { kind: "right", state: step.state, mult: multOf(step.state), ...told };
}

/** Cash out at the multiplier: { kind: "cashed" | "none" (no right call yet) | "stale" | "gone", ... }. */
export function cashOutHilo(player, roundId) {
    const st = activeGame(player, ID);
    if (!validState(st)) return { kind: "gone" };
    if (roundId !== undefined && st.id !== roundId) return { kind: "stale", state: st };
    if (st.n < 1) return { kind: "none", state: st };
    return finish(player, st, betOf(player), "cashed out");
}

/** The idle sweep (core.js): cash out at the current multiplier; no right call yet = the bet back. */
function resolve(player, state, round) {
    if (!validState(state)) return undefined; // left open: core refunds the stake
    return finish(player, state, round.bet, state.n ? "idle, cashed out" : "idle, bet back");
}

// --- screens -------------------------------------------------------------------------------------
const pct = (r, guess) => `${Math.round(chanceOf(r, guess) * 100)}%`;
const trailText = (cards) => cards.map(cardText).join(" ");

export function openHilo(player, back) {
    return activeGame(player, ID) !== undefined ? tableScreen(player, back) : introScreen(player, back);
}

async function introScreen(player, back, note) {
    const c = gameCfg(ID);
    const rtp = rtpOf(ID);
    const chosen = await menu(player, {
        title: "§lHi-Lo",
        body: [
            note && `§e${note}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}   §7Bets: §f${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}`,
            HOW,
            `§7The riskier the call, the more it pays: Higher than a 7 is right ${pct(7, "hi")} of the time and pays §e${fmtX(
                fairOdds(7, "hi") * rtp,
            )}§7; Same pays §e${fmtX(fairOdds(7, "eq") * rtp)}§7. Every card comes from a freshly shuffled deck.`,
        ]
            .filter(Boolean)
            .join("\n\n"),
        buttons: [{ text: "§a§lPlace a Bet\n§7then see the first card", icon: ICON.game, play: true }],
        back,
        closeText: back ? undefined : "Close",
    });
    return chosen?.play ? playRound(player, back) : undefined;
}

/** Bet (or reuse `amount` for Play Again), start the round, then the table. */
async function playRound(player, back, amount) {
    let bet = amount;
    let note;
    for (;;) {
        if (bet === undefined) {
            bet = await askBet(player, ID, () => introScreen(player, back), note);
            if (bet === undefined) return undefined;
        }
        const res = startHilo(player, bet);
        if (res.ok || activeGame(player, ID) !== undefined) return tableScreen(player, back); // or one already running
        const closed = gameClosed(ID);
        if (closed) {
            err(player, closed);
            return back?.();
        }
        note = res.error;
        bet = undefined;
    }
}

function tableBody(st, bet, note) {
    const mult = multOf(st);
    return [
        note,
        `§7Bet: §f${fmtMoney(bet)}   §7Right calls: §b${st.n}`,
        st.n ? `§7Multiplier: §e${fmtX(mult)}   §7Cash out: §a${fmtMoney(floorMoney(bet * mult))}` : "§7Make one right call to be able to cash out.",
        "",
        `§7Card: §l${suitColour(st.c)}${cardLong(st.c)}§r`,
        st.h.length > 0 && `§7Before: ${trailText(st.h)}`,
        "",
        HOW,
        "§7Back keeps this round open for later.",
    ]
        .filter((l) => l !== undefined && l !== false)
        .join("\n");
}

async function tableScreen(player, back) {
    let note;
    for (;;) {
        const st = activeGame(player, ID);
        if (st === undefined) return introScreen(player, back, "That round is over - it was finished while it sat idle.");
        if (!validState(st)) {
            const refunded = refundBet(player, ID);
            err(player, `That Hi-Lo round could not be read, so your bet of ${fmtMoney(refunded)} was refunded.`);
            return introScreen(player, back);
        }
        const bet = betOf(player);
        const r = rankOf(st.c);
        const mult = multOf(st);
        const chosen = await menu(player, {
            title: "§lHi-Lo",
            body: tableBody(st, bet, note),
            buttons: [
                st.n > 0 && { text: `§a§lCash Out\n§a${fmtMoney(floorMoney(bet * mult))} (${fmtXs(mult)})`, icon: ICON.cash, cash: true },
                ...GUESSES.filter((g) => canGuess(r, g)).map((g) => ({
                    text: `§l${CALL[g]} ${RANK_NAMES[r - 1]}§r §7(${pct(r, g)})\n§e${fmtXs(nextMult(st, g))} §7- §a${fmtMoney(floorMoney(bet * nextMult(st, g)))}`,
                    icon: ICON[g],
                    guess: g,
                })),
            ],
            back,
            closeText: back ? undefined : "Close",
        });
        if (!chosen || chosen.run || (!chosen.guess && !chosen.cash)) return undefined; // closed or Back: the round waits
        const res = chosen.cash ? cashOutHilo(player, st.id) : guessHilo(player, chosen.guess, st.id);
        note = undefined;
        if (res.settled && !res.settled.ok) continue; // finished elsewhere meanwhile (the idle sweep)
        if (res.kind === "right") {
            sound(player, "random.orb");
            note = `§a§lRight!§r §7${cardText(res.from)}§7 then ${cardText(res.card)}§7 - ${WORD[res.guess]}.`;
        } else if (res.kind === "wrong" || res.kind === "top" || res.kind === "cashed") return resultScreen(player, res, back);
        // stale, none or gone: draw the table as it is now
    }
}

async function resultScreen(player, res, back) {
    const st = res.state;
    const s = res.settled ?? {};
    const lost = res.kind === "wrong";
    sound(player, lost ? "note.bass" : "random.levelup");
    const profit = s.profit ?? 0;
    const head = lost
        ? `§c§lWrong!§r §7After ${cardText(res.from)}§7 you called §f${WORD[res.guess]}§7 and got ${cardText(res.card)}§7. You lost §c${fmtMoney(s.bet ?? 0)}§7.`
        : `§a§l${res.kind === "top" ? "Top multiplier!" : "Cashed out!"}§r §7${fmtX(res.mult)} paid §a${fmtMoney(s.payout ?? 0)}§7 (${
              profit >= 0 ? "§a+" : "§c-"
          }${fmtMoney(Math.abs(profit))}§7).`;
    const cards = lost ? [...st.h, st.c, res.card] : [...st.h, st.c];
    const chosen = await menu(player, {
        title: "§lHi-Lo",
        body: [head, `§7Right calls: §b${st.n}`, `§7Cards: ${trailText(cards.slice(-(TRAIL + 1)))}`, "", `§7Balance: §a${fmtMoney(getMoney(player))}`].join("\n"),
        buttons: [
            s.bet > 0 && { text: `§a§lPlay Again\n§7bet ${fmtMoney(s.bet)}`, icon: ICON.again, again: true },
            { text: "§fChange Bet\n§7pick a new amount", icon: ICON.change, change: true },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
    if (chosen?.again) return playRound(player, back, s.bet);
    if (chosen?.change) return playRound(player, back);
    return undefined;
}

registerGame({
    id: ID,
    name: "Hi-Lo",
    icon: ICON.game,
    blurb: "higher or lower?",
    order: 40,
    open: openHilo,
    resolve,
});

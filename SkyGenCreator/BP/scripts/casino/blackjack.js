// casino/blackjack.js - Blackjack against the dealer, for in-game money (never real money). Money moves
// ONLY through ./core.js: askBet/takeBet for the bet (and the extra bet of a double or a split),
// settle() for the result. The hand is saved on the player after every move (saveActive), so closing
// the form, a relog or a restart never re-deals it; a hand left idle is stood for you (resolve()).
//
// Rules: a 6-deck shoe shuffled for every round. The dealer draws to 16 and stands on every 17 (soft
// 17 too) and checks for blackjack when showing an ace or a ten. Blackjack pays 3:2, a win 1:1, a
// push gives the bet back. Hit / Stand / Double (first two cards of a hand, one more card) / Split
// (a pair of the same value, once; split aces get one card each; 21 after a split is not a
// blackjack). No insurance, no surrender.
//
// House edge: with those rules and perfect basic strategy the game pays back NATURAL_RTP. The
// configured RTP (Admin > Casino Settings) scales the WINNINGS of a win and of a blackjack:
// paysFor(). At the default (the natural RTP) that is exactly 1:1 and 3:2; at 97% a win pays about
// 1.94x. The multipliers are fixed when the cards are dealt and shown on every screen.
// scenario.casino_blackjack.test.mjs plays millions of basic-strategy hands to prove it.
//
// Cards: 0..51, rank = c % 13 (0 = ace .. 12 = king), suit = floor(c / 13) (spades, hearts,
// diamonds, clubs). Shown as "K-S 7-H": the game's fonts have no suit symbols (checked: neither
// Mojangles.ttf nor the smooth font pages include U+2660-2667).
import { casinoCfg, gameCfg, gameClosed, activeGame, askBet, chipMoney, registerGame, replayButtons, rngInt, saveActive, settle, takeBet } from "./core.js";
import { casinoTitle } from "./look.js";
import { fmtMoney, getMoney } from "../core/money.js";
import { clip, err, info, menu, sound } from "../core/ui.js";
import { floorMoney, roundMoney } from "../core/util.js";

export const ID = "blackjack";
export const DECKS = 6;
// Measured with basic strategy over 200M hands (seeded; see the test): the natural return per unit
// bet, and the share of it that is winnings (the sum of every hand's profit on a win or blackjack).
export const NATURAL_RTP = 0.99537;
export const WIN_SHARE = 0.46165;

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["S", "H", "D", "C"];
const HOW = "§7How to play: get closer to 21 than the dealer without going over.";

// --- cards ---------------------------------------------------------------------------------------
export const cardName = (c) => `${RANKS[c % 13]}-${SUITS[Math.floor(c / 13)]}`;
const redSuit = (c) => Math.floor(c / 13) === 1 || Math.floor(c / 13) === 2;
const cardText = (c) => `${redSuit(c) ? "§c" : "§f"}${cardName(c)}`;
const cardsText = (cards) => cards.map(cardText).join(" ");

/** Ace = 1 here; handTotal() counts one ace as 11 when that does not bust the hand. */
export function cardValue(c) {
    const r = c % 13;
    return r === 0 ? 1 : Math.min(10, r + 1);
}

export function handTotal(cards) {
    let t = 0;
    let ace = false;
    for (const c of cards) {
        const v = cardValue(c);
        t += v;
        if (v === 1) ace = true;
    }
    const soft = ace && t + 10 <= 21;
    return { total: soft ? t + 10 : t, soft };
}

export const isBlackjack = (cards) => cards.length === 2 && handTotal(cards).total === 21;

const allCards = (st) => [...st.dealer, ...st.hands.flatMap((h) => h.cards)];

/** One card from a fresh 6-deck shoe, less the cards already on the table this round. */
export function drawCard(st) {
    const left = new Array(52).fill(DECKS);
    const used = allCards(st);
    for (const c of used) left[c]--;
    let r = rngInt(52 * DECKS - used.length);
    for (let c = 0; c < 52; c++) {
        if (r < left[c]) return c;
        r -= left[c];
    }
    return 51;
}

// --- payouts -------------------------------------------------------------------------------------
/** RTP (percent) -> { win, bj }: what a win and a blackjack pay back, stake included. */
export function paysFor(rtp) {
    let f = 1 + (Number(rtp) / 100 - NATURAL_RTP) / WIN_SHARE;
    if (!Number.isFinite(f) || Math.abs(f - 1) < 0.002) f = 1; // the default: the classic 1:1 and 3:2
    f = Math.max(0, f); // at the bottom a win only returns the stake
    const r4 = (x) => Math.round(x * 10000) / 10000;
    return { win: r4(1 + f), bj: r4(1 + 1.5 * f) };
}

/** The default RTP: the natural one, so a new server deals the classic 1:1 and 3:2 table. */
export const DEFAULT_RTP = Math.round(NATURAL_RTP * 1000) / 10;

export const fmtX = (x) => `${Number(Number(x).toFixed(3))}x`;
const bjText = (st) => (st.bj === 2.5 ? "3:2 (2.5x)" : fmtX(st.bj));

// --- the round -----------------------------------------------------------------------------------
// state = { v, n (moves made), bet (the first bet), win, bj (pays, fixed at the deal), dealer: [cards],
//           hands: [{ cards, bet, done, doubled?, aces? }], cur (hand being played), split, phase }
export function deal(bet, pays) {
    const st = { v: 1, n: 0, bet, win: pays.win, bj: pays.bj, dealer: [], hands: [{ cards: [], bet, done: false }], cur: 0, split: false, phase: "play" };
    const h = st.hands[0];
    h.cards.push(drawCard(st));
    st.dealer.push(drawCard(st));
    h.cards.push(drawCard(st));
    st.dealer.push(drawCard(st)); // the hole card: drawn now, shown at the end
    // The dealer checks the hole card when showing an ace or a ten: a dealer blackjack ends the
    // round at once (only a player blackjack pushes); a player blackjack is paid at once.
    if (isBlackjack(st.dealer) || isBlackjack(h.cards)) {
        h.done = true;
        st.phase = "done";
    }
    return st;
}

const handNow = (st) => (st.phase === "play" ? st.hands[st.cur] : undefined);

export function canDouble(st) {
    const h = handNow(st);
    return !!h && !h.done && h.cards.length === 2;
}

export function canSplit(st) {
    const h = handNow(st);
    return !!h && !st.split && st.hands.length === 1 && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]);
}

function dealerPlays(st) {
    if (st.hands.every((h) => handTotal(h.cards).total > 21)) return; // every hand bust: nothing to beat
    while (handTotal(st.dealer).total < 17) st.dealer.push(drawCard(st));
}

function advance(st) {
    while (st.cur < st.hands.length && st.hands[st.cur].done) st.cur++;
    if (st.cur < st.hands.length) return;
    st.cur = st.hands.length - 1;
    dealerPlays(st);
    st.phase = "done";
}

/**
 * hit | stand | double | split on the hand being played (mutates and returns st). Double and split
 * only change the table: the caller has already taken the extra bet through takeBet().
 */
export function applyMove(st, move) {
    const h = handNow(st);
    if (!h || h.done) return st;
    if (move === "hit") {
        h.cards.push(drawCard(st));
        if (handTotal(h.cards).total >= 21) h.done = true; // bust, or 21: nothing left to decide
    } else if (move === "stand") {
        h.done = true;
    } else if (move === "double" && canDouble(st)) {
        h.bet = roundMoney(h.bet * 2);
        h.doubled = true;
        h.cards.push(drawCard(st));
        h.done = true;
    } else if (move === "split" && canSplit(st)) {
        const aces = cardValue(h.cards[0]) === 1;
        st.split = true;
        st.hands = h.cards.map((c) => ({ cards: [c], bet: h.bet, done: false }));
        for (const x of st.hands) {
            x.cards.push(drawCard(st));
            if (aces) x.aces = true;
            if (aces || handTotal(x.cards).total === 21) x.done = true; // split aces: one card each
        }
    } else return st;
    st.n++;
    advance(st);
    return st;
}

/** Stand on every hand still open and let the dealer finish (the idle timeout). */
export function standAll(st) {
    if (st.phase !== "play") return st;
    for (const h of st.hands) h.done = true;
    st.n++;
    advance(st);
    return st;
}

/** A finished round -> { dealer, dealerBJ, hands: [{ total, res, bet, pay }], bet, payout }. */
export function results(st) {
    const dealer = handTotal(st.dealer).total;
    const dealerBJ = isBlackjack(st.dealer);
    const hands = st.hands.map((h) => {
        const total = handTotal(h.cards).total;
        const nat = !st.split && isBlackjack(h.cards);
        let res;
        if (dealerBJ) res = nat ? "push" : "lose";
        else if (nat) res = "blackjack";
        else if (total > 21) res = "bust";
        else if (dealer > 21 || total > dealer) res = "win";
        else res = total === dealer ? "push" : "lose";
        const pay = res === "blackjack" ? h.bet * st.bj : res === "win" ? h.bet * st.win : res === "push" ? h.bet : 0;
        return { total, res, bet: h.bet, pay };
    });
    const bet = roundMoney(hands.reduce((s, h) => s + h.bet, 0));
    return { dealer, dealerBJ, hands, bet, payout: hands.reduce((s, h) => s + h.pay, 0) };
}

function detailOf(r) {
    if (r.dealerBJ) return r.hands[0].res === "push" ? "push, both blackjack" : "dealer blackjack";
    const one = (h) => (h.res === "blackjack" ? "blackjack" : h.res === "bust" ? `bust ${h.total}` : `${h.res} ${h.total}`);
    const vs = r.hands.every((h) => h.res === "bust" || h.res === "blackjack") ? "" : ` vs ${r.dealer}`;
    return `${r.hands.length > 1 ? "split: " : ""}${r.hands.map(one).join(", ")}${vs}`;
}

/// --- screens -------------------------------------------------------------------------------------
// No hand: the chip screen (a chip deals at once). A hand: the table (casino/look.js "table") with the
// dealer's and the player's cards and totals big in the middle, Hit / Stand / Double / Split as the
// action row. The result: Play again deals the same bet in one tap.
const totalText = (cards) => {
    const t = handTotal(cards);
    if (isBlackjack(cards)) return "§6blackjack";
    if (t.total > 21) return `§c${t.total} bust`;
    return `§f${t.soft ? "soft " : ""}${t.total}`;
};
const staked = (st) => roundMoney(st.hands.reduce((s, h) => s + h.bet, 0));

function handLines(st, showResult) {
    const res = showResult ? results(st).hands : [];
    const tag = { win: "§a win", blackjack: "§6 blackjack!", push: "§e push", lose: "§c lose", bust: "§c bust" };
    return st.hands.map((h, i) => {
        const name = st.hands.length > 1 ? `Hand ${i + 1}` : "You";
        const extra = [
            h.doubled && "§6 (doubled)",
            showResult && res[i].res !== "bust" && tag[res[i].res],
            !showResult && st.hands.length > 1 && i === st.cur && "§e < your move",
        ];
        return `§7${name}: §l${cardsText(h.cards)} §7= §l${totalText(h.cards)}§r${extra.filter(Boolean).join("")}`;
    });
}

function tableForm(player, st, back) {
    const up = st.dealer[0];
    const h = st.hands[st.cur];
    const bet = staked(st);
    const body = [
        `§7Dealer: §l${cardText(up)} §7[?]§r  §7shows §f${cardValue(up) === 1 ? "A" : cardValue(up)}`,
        "",
        ...handLines(st, false),
        "",
        `§7Bet: §a${fmtMoney(bet)}§7${st.hands.length > 1 ? " (2 hands)" : ""}  Win pays §f${fmtX(st.win)}§7 = §a${fmtMoney(floorMoney(bet * st.win))}`,
        `§7Blackjack pays §f${bjText(st)}§7. Dealer stands on 17.`,
        `§7Balance: §a${fmtMoney(getMoney(player))}`,
        HOW,
        `§7Back keeps your hand; after ${casinoCfg().timeoutMin} min idle it stands.`,
    ];
    const afford = getMoney(player) >= h.bet;
    return {
        title: casinoTitle("table", "§lBlackjack"),
        body: body.join("\n"),
        buttons: [
            { text: "§lHit\n§7take a card", icon: "textures/ui/color_plus", act: "hit" },
            { text: `§lStand\n§7stay on ${handTotal(h.cards).total}`, icon: "textures/ui/confirm", act: "stand" },
            canDouble(st) && afford && { text: `§lDouble\n§7${clip(`+${chipMoney(h.bet)}, one card`)}`, icon: "textures/items/gold_ingot", act: "double" },
            canSplit(st) && afford && { text: `§lSplit\n§7${clip(`+${chipMoney(h.bet)}, two hands`)}`, icon: "textures/ui/copy", act: "split" },
            { text: "How to play\n§7rules and payouts", icon: "textures/items/book_normal", act: "rules" },
        ],
        back,
    };
}

/** The rules for a table paying `pays` ({ win, bj }: a dealt hand's, or the configured ones). */
async function showRules(player, pays) {
    const lines = [
        "§fBeat the dealer: finish closer to 21 without going over (bust).",
        "§72-10 count their number, J Q K count 10, an ace counts 1 or 11.",
        `§7Blackjack = an ace and a ten as your first two cards. It pays §f${bjText(pays)}§7.`,
        `§7A win pays §f${fmtX(pays.win)}§7 back (your bet included). A tie (push) returns your bet.`,
        "§7The dealer draws to 16 and stands on every 17, soft 17 too.",
        "§7Showing an ace or a ten, the dealer checks for blackjack first.",
        "§fHit§7: take a card.  §fStand§7: keep your hand.",
        "§fDouble§7: on your first two cards, bet the same again and take exactly one card.",
        "§fSplit§7: a pair of the same value becomes two hands, each with its own bet. Once per round. Split aces get one card each; 21 after a split is not a blackjack.",
        "§7No insurance, no surrender. A 6-deck shoe, shuffled every round.",
        `§7Leave the table any time: your hand waits. After ${casinoCfg().timeoutMin} minutes idle it stands for you.`,
    ];
    return menu(player, { title: casinoTitle("table", "How to play"), body: lines.join("\n"), buttons: [], back: () => undefined });
}

/** Settle a finished round through the core. -> results + { ok, payout, profit } */
function finishRound(player, st) {
    const r = results(st);
    const s = settle(player, ID, r.bet, r.payout, detailOf(r));
    return { ...r, ok: s.ok, paid: s.payout ?? 0, profit: s.profit ?? 0 };
}

function headline(r) {
    if (r.dealerBJ && r.hands[0].res === "lose") return "§c§lDealer blackjack - you lose.";
    if (r.hands.length === 1 && r.hands[0].res === "blackjack") return `§6§lBlackjack! You win ${fmtMoney(r.profit)}.`;
    if (r.profit > 0) return `§a§lYou win ${fmtMoney(r.profit)}!`;
    if (r.profit === 0) return "§e§lPush - your bet is back.";
    return r.hands.every((h) => h.res === "bust") ? "§c§lBust - you lose." : "§c§lDealer wins.";
}

async function showResult(player, st, r, back) {
    sound(player, r.profit > 0 ? "random.orb" : r.profit === 0 ? "random.click" : "note.bass");
    const body = [
        headline(r),
        "",
        `§7Dealer: §l${cardsText(st.dealer)} §7= §l${totalText(st.dealer)}§r`,
        ...handLines(st, true),
        "",
        `§7Bet §f${fmtMoney(r.bet)}§7 -> paid §a${fmtMoney(r.paid)}§7 (${r.profit >= 0 ? "§a+" : "§c-"}${fmtMoney(Math.abs(r.profit))}§7)`,
        `§7Balance: §a${fmtMoney(getMoney(player))}`,
    ];
    // again/change are read by playRound; their run() does nothing, Lobby's runs `back`
    const [again, change, lobby] = replayButtons(player, back, st.bet, () => undefined, () => undefined, `bet ${fmtMoney(st.bet)}`);
    return menu(player, {
        title: casinoTitle("table", "§lBlackjack"),
        body: body.join("\n"),
        buttons: [again && { ...again, again: st.bet }, { ...change, change: true }, lobby],
    });
}

// One hand from deal (or resume) to the result screen. -> { again: bet } | { change: true } | undefined
async function playRound(player, back) {
    for (;;) {
        const st = activeGame(player, ID);
        if (!st) return undefined;
        if (st.phase === "done") {
            const r = finishRound(player, st);
            if (!r.ok) return void err(player, "That hand was already finished.");
            const pick = await showResult(player, st, r, back);
            return pick?.again !== undefined ? { again: pick.again } : pick?.change ? { change: true } : undefined;
        }
        const pick = await menu(player, tableForm(player, st, back));
        if (!pick?.act) return undefined; // closed, or Back (already ran): the hand waits
        if (pick.act === "rules") {
            if (!(await showRules(player, st))) return undefined;
            continue;
        }
        const cur = activeGame(player, ID); // read again: the idle timeout may have finished it meanwhile
        if (!cur) return void err(player, "That hand was already finished - it sat idle too long.");
        if (cur.n !== st.n) continue; // it moved on elsewhere: show where it is now
        const problem = move(player, cur, pick.act);
        if (problem) err(player, problem);
    }
}

function move(player, st, act) {
    if (act === "double" || act === "split") {
        if (!(act === "double" ? canDouble(st) : canSplit(st))) return "You cannot do that with this hand.";
        const t = takeBet(player, ID, st.hands[st.cur].bet);
        if (!t.ok) return t.error;
    }
    applyMove(st, act);
    saveActive(player, ID, st);
    return undefined;
}

/** The chip screen: how the table pays, and a Rules tile. */
function betExtra(player, back) {
    const pays = paysFor(gameCfg(ID).rtp);
    return {
        how: [HOW, `§7A win pays §f${fmtX(pays.win)}§7, blackjack §f${bjText(pays)}§7. Dealer stands on 17.`],
        tiles: [
            {
                text: "§lRules\n§7how to play",
                icon: "textures/items/book_normal",
                run: async () => ((await showRules(player, pays)) ? openBlackjack(player, back) : undefined),
            },
        ],
    };
}

async function openBlackjack(player, back) {
    let bet; // set by Play again; otherwise the chip screen asks
    let note;
    for (;;) {
        if (!activeGame(player, ID)) {
            const amount = bet ?? (await askBet(player, ID, back, note, betExtra(player, back)));
            if (amount === undefined) return undefined; // closed, Back or Rules (already ran)
            const t = takeBet(player, ID, amount);
            if (!t.ok) {
                if (gameClosed(ID)) {
                    err(player, t.error);
                    return back?.();
                }
                note = t.error; // shown over the chips
                bet = undefined;
                continue;
            }
            note = undefined;
            saveActive(player, ID, deal(t.amount, paysFor(gameCfg(ID).rtp)));
        }
        const end = await playRound(player, back);
        if (!end) return undefined;
        bet = end.again;
    }
}

registerGame({
    id: ID,
    name: "Blackjack",
    icon: "textures/items/paper",
    blurb: "beat the dealer to 21",
    order: 20,
    defaults: { rtp: DEFAULT_RTP },
    open: openBlackjack,
    // Idle for the timeout: every open hand stands, the dealer finishes, the result is paid.
    resolve(player, state) {
        const r = finishRound(player, standAll(state));
        if (r.ok) info(player, `Blackjack: ${detailOf(r)} - paid ${fmtMoney(r.paid)} on a ${fmtMoney(r.bet)} bet.`);
        return r;
    },
});

// casino/mines.js - Mines (in-game money only). A 5 x 5 board hides 1 - 24 mines, placed when the
// round starts. Every gem the player opens raises the multiplier; a mine loses the bet; Cash Out
// pays bet x multiplier any time after the first gem, and opening every safe tile cashes out by
// itself. Money moves ONLY through ./core.js (takeBet / settle).
//
// Odds: after g gems with m mines the fair multiplier is the product over i < g of
// (25 - i) / (25 - m - i) - one over the chance of surviving g picks - times the game's RTP, which
// is fixed for the round when it starts. So cashing out after any number of picks returns RTP on
// average, whatever the player does (scenario.casino_mines checks it exactly for every mines/gems
// pair and by a seeded 200k-round simulation through the real money path).
//
// Screens: ONE board screen (casino/look.js grid5 - with the resource pack a 5 x 5 board of tiles):
// the 25 tiles A1..E5 (stone = closed, diamond = a gem), then Cash Out and Random, so every move is
// one tap. The result screen shows the whole board (TNT = the mines) with Again (same bet, one tap),
// Bet (the chip screen), Mines (change the count) and Lobby. Without the pack it is a button list.
// The round is kept on the player (activeGame/saveActive), so closing a form, a relog or a restart
// resumes it; a round left idle is cashed out at its multiplier by resolve() (the bet back when
// nothing was opened yet).
import { fmtMoney, getMoney } from "../core/money.js";
import { err, menu, modal, sound } from "../core/ui.js";
import { compact, floorMoney } from "../core/util.js";
import { activeGame, askBet, chipMoney, gameCfg, gameClosed, lastBet, lobbyButton, now, refundBet, registerGame, rngInt, roundOf, rtpOf, saveActive, settle, takeBet } from "./core.js";
import { casinoTitle } from "./look.js";

export const MINES_ID = "mines";
const ID = MINES_ID;
export const SIZE = 5;
export const TILES = SIZE * SIZE;
export const MAX_MINES = TILES - 1;
const ROWS = "ABCDE";
export const MINE_CHOICES = [1, 3, 5, 10, 24];

const ICON = {
    game: "textures/blocks/tnt_side",
    hidden: "textures/blocks/stone",
    gem: "textures/items/diamond",
    mine: "textures/blocks/tnt_side",
    cash: "textures/items/emerald",
    random: "textures/ui/random_dice",
    again: "textures/ui/refresh",
    chips: "textures/items/gold_ingot",
    edit: "textures/ui/book_edit_default",
};
const HOW =
    "§7How to play: tap a stone to dig it (or Random). A gem §b◆§7 raises the multiplier; TNT " +
    "loses the bet. Cash out any time after your first gem.";

// --- odds --------------------------------------------------------------------------------------
/** One over the chance of opening `gems` safe tiles in a row with `mines` mines on the board. */
export function fairMult(mines, gems) {
    let m = 1;
    for (let i = 0; i < gems; i++) m *= (TILES - i) / (TILES - mines - i);
    return m;
}

/** The chance of opening `gems` safe tiles in a row with `mines` mines on the board. */
export function survival(mines, gems) {
    return 1 / fairMult(mines, gems);
}

/** What `gems` gems pay per 1 bet: fair odds x RTP (a fraction, 0.97). 0 gems = 1 (the bet back). */
export function minesMult(mines, gems, rtp = rtpOf(ID)) {
    return gems > 0 ? fairMult(mines, gems) * rtp : 1;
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
export function fmtXs(mult) {
    return mult >= 1000 ? `x${compact(Math.floor(mult * 100) / 100)}` : fmtX(mult);
}

export const tileName = (i) => `${ROWS[Math.floor(i / SIZE)]}${(i % SIZE) + 1}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** `k` different numbers from 0..n-1 (sorted), drawn through the casino's one rng. */
export function drawDistinct(n, k) {
    const pool = Array.from({ length: n }, (_, i) => i);
    const out = [];
    for (let j = 0; j < k && pool.length; j++) out.push(pool.splice(rngInt(pool.length), 1)[0]);
    return out.sort((a, b) => a - b);
}

let serial = 0;
export const newRoundId = () => `${now().toString(36)}.${(++serial).toString(36)}`;

// --- the round ---------------------------------------------------------------------------------
// state = { id, m: mines, b: [mine tiles], o: [opened gem tiles, in order], r: RTP fraction }
const isTile = (i) => Number.isInteger(i) && i >= 0 && i < TILES;
function valid(st) {
    return (
        !!st &&
        typeof st === "object" &&
        typeof st.id === "string" &&
        Number.isInteger(st.m) &&
        st.m >= 1 &&
        st.m <= MAX_MINES &&
        Array.isArray(st.b) &&
        st.b.length === st.m &&
        st.b.every(isTile) &&
        new Set(st.b).size === st.m &&
        Array.isArray(st.o) &&
        st.o.every((i) => isTile(i) && !st.b.includes(i)) &&
        Number(st.r) > 0 &&
        Number(st.r) <= 1
    );
}

const multOf = (st, gems = st.o.length) => minesMult(st.m, gems, Number(st.r));
const tail = (st) => `${plural(st.o.length, "gem", "gems")}, ${plural(st.m, "mine", "mines")}`;

/** Start a round: { ok, error?, state?, bet? }. The stake is taken here. */
export function startMines(player, mines, amount) {
    const m = Number(mines);
    if (!Number.isInteger(m) || m < 1 || m > MAX_MINES) return { ok: false, error: `Pick 1 - ${MAX_MINES} mines.` };
    if (activeGame(player, ID) !== undefined) return { ok: false, error: "Finish your Mines round first." };
    const bet = takeBet(player, ID, amount);
    if (!bet.ok) return bet;
    const state = { id: newRoundId(), m, b: drawDistinct(TILES, m), o: [], r: rtpOf(ID) };
    if (!saveActive(player, ID, state)) {
        refundBet(player, ID);
        return { ok: false, error: "That round could not be saved - your bet was refunded." };
    }
    return { ok: true, state, bet: bet.total };
}

function finish(player, st, bet, why) {
    const mult = multOf(st);
    const pay = floorMoney(bet * mult);
    const settled = settle(player, ID, bet, pay, `${why} ${fmtX(mult)}: ${tail(st)}`);
    return { kind: "cashed", state: st, settled, mult };
}

/** Checks shared by every move (one read of the round): { st, bet } for the round `roundId`, or the result to return. */
function current(player, roundId) {
    const round = roundOf(player, ID);
    const st = round?.state;
    if (!valid(st)) return { out: { kind: "gone" } };
    if (roundId !== undefined && st.id !== roundId) return { out: { kind: "stale", state: st } };
    return { st, bet: round.bet };
}

function open(player, st, bet, i) {
    if (!isTile(i) || st.o.includes(i)) return { kind: "none", state: st };
    if (st.b.includes(i)) {
        st.hit = i;
        const settled = settle(player, ID, bet, 0, `mine at ${tileName(i)}: ${tail(st)}`);
        return { kind: "mine", state: st, settled, mult: 0 };
    }
    st.o.push(i);
    saveActive(player, ID, st);
    if (st.o.length >= TILES - st.m) return { ...finish(player, st, bet, "cleared"), kind: "clear" };
    return { kind: "gem", state: st, mult: multOf(st) };
}

/**
 * Open tile `tile` (0..24; A1 = 0, E5 = 24) of the round `roundId` (a form drawn for an older round
 * changes nothing). -> { kind: "gem" | "mine" | "clear" | "none" | "stale" | "gone", state?, settled?, mult? }
 */
export function pickTile(player, tile, roundId) {
    const { st, bet, out } = current(player, roundId);
    return out ?? open(player, st, bet, Number(tile));
}

/** Open a random unopened tile (one tap on a phone). Same results as pickTile. */
export function pickRandom(player, roundId) {
    const { st, bet, out } = current(player, roundId);
    if (out) return out;
    const closed = [];
    for (let i = 0; i < TILES; i++) if (!st.o.includes(i)) closed.push(i);
    return open(player, st, bet, closed[rngInt(closed.length)]);
}

/** Cash out at the multiplier, after at least one gem: { kind: "cashed" | "none" | "stale" | "gone", ... }. */
export function cashOutMines(player, roundId) {
    const { st, bet, out } = current(player, roundId);
    if (out) return out;
    if (!st.o.length) return { kind: "none", state: st };
    return finish(player, st, bet, "cash out");
}

/** The idle sweep (core.js): cash out at the current multiplier; nothing opened = the bet back. */
function resolve(player, state, round) {
    if (!valid(state)) return undefined; // left open: core refunds the stake
    return finish(player, state, round.bet, state.o.length ? "idle" : "idle, bet back");
}

// --- screens -------------------------------------------------------------------------------------
const lastMines = new Map(); // player id -> mines count of their last round (the setup screen's Again tile)

/** Money for a narrow tile: "$110.22", "$12.3K", "$388B". */
function tileMoney(v) {
    return chipMoney(v);
}

/** Board tile `i` as a button: stone = closed, diamond = gem; `over` also shows the mines (TNT). */
function tileButton(st, i, over) {
    const name = tileName(i);
    if (st.o.includes(i)) return { text: `§b${name}`, icon: ICON.gem, tile: i };
    if (over && st.hit === i) return { text: "§e§lBOOM", icon: ICON.mine, tile: i };
    if (over && st.b.includes(i)) return { text: `§c${name}`, icon: ICON.mine, tile: i };
    return { text: `§7${name}`, icon: ICON.hidden, tile: i };
}

function status(st, bet) {
    const gems = st.o.length;
    const mult = multOf(st);
    const lines = [
        `§7Bet: §f${fmtMoney(bet)}   §7Mines: §c${st.m}`,
        `§7Gems: §b${gems}§7/${TILES - st.m}   §7Now: §e${fmtX(mult)}`,
        gems ? `§7Cash out: §a${fmtMoney(floorMoney(bet * mult))}` : "§7Tap a stone to start.",
    ];
    if (gems < TILES - st.m) {
        const next = multOf(st, gems + 1);
        const risk = Math.round((st.m / (TILES - gems)) * 1000) / 10;
        lines.push(`§7Next gem: §e${fmtX(next)} §7(§a${fmtMoney(floorMoney(bet * next))}§7)`, `§7Mine chance: §c${risk}%`);
    }
    return lines;
}

export function openMines(player, back) {
    return activeGame(player, ID) !== undefined ? boardScreen(player, back) : setupScreen(player, back);
}

async function setupScreen(player, back, note) {
    const c = gameCfg(ID);
    const rtp = rtpOf(ID);
    const last = lastBet(player, ID);
    const m = lastMines.get(player.id);
    const chosen = await menu(player, {
        title: casinoTitle("grid3", "§lMines"),
        body: [
            note && `§e${note}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}   §7Bets: §f${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}`,
            HOW,
            "§fHow many mines? More mines, bigger multipliers.",
        ]
            .filter(Boolean)
            .join("\n\n"),
        buttons: [
            last && m && { text: `§a§lAgain§r\n§7${chipMoney(last)}, ${plural(m, "mine", "mines")}`, icon: ICON.again, mines: m, amount: last },
            ...MINE_CHOICES.map((n) => ({
                text: `§f§l${plural(n, "Mine", "Mines")}\n§7gem ${fmtXs(minesMult(n, 1, rtp))}`,
                icon: n === 1 ? ICON.gem : ICON.game,
                mines: n,
            })),
            { text: "§eOther\n§71 - 24 mines", icon: ICON.edit, other: true },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
    if (!chosen || chosen.run || (!chosen.mines && !chosen.other)) return undefined;
    let mines = chosen.mines;
    if (chosen.other) {
        const res = await modal(player, {
            title: "Mines",
            fields: [{ key: "m", type: "slider", label: "Mines on the board", min: 1, max: MAX_MINES, value: 3 }],
        });
        if (!res) return setupScreen(player, back);
        mines = Number(res.m);
    }
    return playRound(player, mines, back, chosen.amount);
}

/** Bet (or reuse `amount` for Again), start the round, then the board. */
async function playRound(player, mines, back, amount) {
    let bet = amount;
    let note;
    for (;;) {
        if (bet === undefined) {
            bet = await askBet(player, ID, () => setupScreen(player, back), note);
            if (bet === undefined) return undefined;
        }
        const res = startMines(player, mines, bet);
        if (res.ok) {
            lastMines.set(player.id, mines);
            return boardScreen(player, back);
        }
        if (activeGame(player, ID) !== undefined) return boardScreen(player, back); // one already running
        const closed = gameClosed(ID);
        if (closed) {
            err(player, closed);
            return back?.();
        }
        note = res.error;
        bet = undefined;
    }
}

async function boardScreen(player, back) {
    for (;;) {
        const round = roundOf(player, ID);
        const st = round?.state;
        if (st === undefined) return setupScreen(player, back, "That round is over - it was finished while it sat idle.");
        if (!valid(st)) {
            const refunded = refundBet(player, ID);
            err(player, `That Mines round could not be read, so your bet of ${fmtMoney(refunded)} was refunded.`);
            return setupScreen(player, back);
        }
        const bet = round.bet;
        const mult = multOf(st);
        const chosen = await menu(player, {
            title: casinoTitle("grid5", "§lMines"),
            body: [...status(st, bet), "", HOW, "§7Back keeps this round open for later."].join("\n"),
            buttons: [
                ...Array.from({ length: TILES }, (_, i) => tileButton(st, i, false)),
                st.o.length > 0
                    ? { text: `§a§lCash Out\n§a${tileMoney(floorMoney(bet * mult))}`, icon: ICON.cash, cash: true }
                    : { text: "§7Cash Out\n§7dig first", icon: ICON.cash, cash: true },
                { text: `§e§lRandom\n§7${fmtXs(multOf(st, st.o.length + 1))}`, icon: ICON.random, random: true },
            ],
            back,
            closeText: back ? undefined : "Close",
        });
        if (!chosen || chosen.run || (chosen.tile === undefined && !chosen.cash && !chosen.random)) return undefined; // the round waits
        let res;
        if (chosen.cash) res = cashOutMines(player, st.id);
        else if (chosen.random) res = pickRandom(player, st.id);
        else res = pickTile(player, chosen.tile, st.id);
        if (res.kind === "gem") sound(player, "random.orb");
        else if (res.kind === "mine" || res.kind === "clear" || res.kind === "cashed") return resultScreen(player, res, back);
        // stale, none (an open gem, Cash Out before a gem) or gone: draw the board as it is now
    }
}

async function resultScreen(player, res, back) {
    const st = res.state;
    const s = res.settled ?? {};
    const lost = res.kind === "mine";
    sound(player, lost ? "random.explode" : "random.levelup");
    let head;
    if (!s.ok) head = "§eThat round was already finished - nothing more was paid.";
    else if (lost) head = `§c§lBOOM!§r §7TNT at §f${tileName(st.hit)}§7. You lost §c${fmtMoney(s.bet)}§7.`;
    else {
        const sign = s.profit >= 0 ? "§a+" : "§c-";
        head = `§a§l${res.kind === "clear" ? "Board cleared!" : "Cashed out!"}§r §7${fmtX(res.mult)} paid §a${fmtMoney(s.payout)}§7 (${sign}${fmtMoney(Math.abs(s.profit))}§7).`;
    }
    const mines = plural(st.m, "mine", "mines");
    for (;;) {
        const chosen = await menu(player, {
            title: casinoTitle("grid5", "§lMines"),
            body: [
                head,
                `§7Gems found: §b${st.o.length}§7 with §c${mines}§7.`,
                s.bet > 0 && `§7Again = same bet, §f${fmtMoney(s.bet)}§7, ${mines}.`,
                `§7Balance: §a${fmtMoney(getMoney(player))}`,
            ]
                .filter(Boolean)
                .join("\n"),
            buttons: [
                ...Array.from({ length: TILES }, (_, i) => tileButton(st, i, true)),
                s.bet > 0 && { text: `§a§lAgain\n§a${tileMoney(s.bet)}`, icon: ICON.again, run: () => playRound(player, st.m, back, s.bet) },
                { text: "§lBet\n§7change", icon: ICON.chips, run: () => playRound(player, st.m, back) },
                { text: "§lMines\n§7change", icon: ICON.edit, run: () => setupScreen(player, back) },
                { ...lobbyButton(player, back), text: "§lLobby" },
            ],
            back,
            closeText: back ? undefined : "Close",
        });
        if (chosen?.tile === undefined) return undefined; // closed, or a button that already ran
        // a tile of the finished board: nothing to open, show it again
    }
}

registerGame({
    id: ID,
    name: "Mines",
    icon: ICON.game,
    blurb: "find gems, dodge mines",
    order: 10,
    open: openMines,
    resolve,
});

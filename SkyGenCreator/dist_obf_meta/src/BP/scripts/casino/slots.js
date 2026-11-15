// casino/slots.js - Slots (in-game money only). Three reels of Minecraft blocks; one payline. Money
// moves ONLY through ./core.js (takeBet / settle).
//
// Reels: every reel is the same 20-stop strip, spun on its own through the casino's one rng():
//   Creeper 1 (wild), Diamond 1, Emerald 2, Gold 3, Iron 5, Coal 8.
// Line (the best one pays, never two): three of a kind - a Creeper counts as any block, and three
// Creepers are the top prize; otherwise 2 Diamonds anywhere; otherwise 1 Diamond = the bet back.
//
// Paytable at the default RTP of 97% (x the bet, stake included) and how many of the 8,000 equally
// likely lines give it:
//   3 Creepers x250 (1)   3 Diamonds x100 (7)   3 Emeralds x50 (26)   3 Gold x25 (63)
//   3 Iron x5 (215)       3 Coal x2 (728)       2 Diamonds x6 (54)    1 Diamond x1 (1,080)
//   return = (250 + 700 + 1,300 + 1,575 + 1,075 + 1,456 + 324 + 1,080) / 8,000 = 7,760 / 8,000 = 97%
// Hit rate 27.2% (13.7% pay more than the bet). Another RTP (Casino Settings, 50 - 100%) scales
// every prize except the bet back by k = (RTP x 8,000 - 1,080) / 6,680, so the return is exactly the
// setting (k = 1 at 97%). k is fixed when the reels stop. scenario.casino_slots checks this exactly
// and by a seeded simulation.
//
// A spin is one step: the stake is taken, the reels are saved on the player (saveActive), then the
// line is paid. A spin cut off in between (a crash) is paid from the saved reels when Slots is
// opened again, or by resolve() when the idle sweep finds it.
import { fmtMoney, getMoney } from "../core/money.js";
import { clip, err, menu, sound } from "../core/ui.js";
import { commas, floorMoney } from "../core/util.js";
import { activeGame, askBet, gameCfg, gameClosed, now, recentRounds, refundBet, registerGame, rngInt, roundOf, rtpOf, saveActive, settle, takeBet } from "./core.js";

export const SLOTS_ID = "slots";
const ID = SLOTS_ID;
const NAME = "Slots";

// id, name, plural, colour, stops on the strip, three-of-a-kind pay at 97%
export const SYMBOLS = [
    { id: "creeper", name: "Creeper", many: "Creepers", c: "§2", w: 1, pay: 250 },
    { id: "diamond", name: "Diamond", many: "Diamonds", c: "§b", w: 1, pay: 100 },
    { id: "emerald", name: "Emerald", many: "Emeralds", c: "§a", w: 2, pay: 50 },
    { id: "gold", name: "Gold", many: "Gold", c: "§6", w: 3, pay: 25 },
    { id: "iron", name: "Iron", many: "Iron", c: "§f", w: 5, pay: 5 },
    { id: "coal", name: "Coal", many: "Coal", c: "§7", w: 8, pay: 2 },
];
export const WILD = 0;
export const DIAMOND = 1;
export const TWO_DIAMONDS = 6;
export const BASE_RTP = 0.97;
export const REELS = 3;
/** The strip every reel spins: symbol indices, one per stop. */
export const STRIP = SYMBOLS.flatMap((s, i) => Array.from({ length: s.w }, () => i));

const ICON = {
    game: "textures/blocks/diamond_ore",
    spin: "textures/items/emerald",
    again: "textures/ui/refresh",
    bet: "textures/items/gold_ingot",
    table: "textures/items/book_normal",
};
const HOW =
    "§7How to play: pick a bet and spin. Three of a kind wins - a §2Creeper§7 is wild and counts as any block. " +
    "Diamonds pay even without three: 2 Diamonds win, 1 gives your bet back.";

// --- the line ------------------------------------------------------------------------------------
/**
 * What a line of three symbol indices wins, at base (97%) pays:
 * { kind: "triple" | "two" | "one" | "none", sym?, base }. "one" is the bet back and never scales.
 */
export function lineWin(reels) {
    const real = reels.filter((s) => s !== WILD);
    if (!real.length) return { kind: "triple", sym: WILD, base: SYMBOLS[WILD].pay };
    if (real.every((s) => s === real[0])) return { kind: "triple", sym: real[0], base: SYMBOLS[real[0]].pay };
    const d = reels.filter((s) => s === DIAMOND).length;
    if (d >= 2) return { kind: "two", base: TWO_DIAMONDS };
    if (d === 1) return { kind: "one", base: 1 };
    return { kind: "none", base: 0 };
}

export function winLabel(win) {
    if (win.kind === "triple") return `3 ${SYMBOLS[win.sym].many}`;
    if (win.kind === "two") return "2 Diamonds";
    if (win.kind === "one") return "1 Diamond";
    return "No win";
}

/** The multiplier (x the bet, stake included) a win pays with prize scale k. */
export function multOf(win, k = 1) {
    if (win.kind === "one") return 1;
    return win.base * k;
}

// Every one of the 20^3 lines, counted once at load: n per prize, and the return split into the
// fixed bet-back part and the part the RTP scales.
const LINES = STRIP.length ** REELS;
const COUNTS = new Map(); // label -> { win, n }
let fixedReturn = 0;
let scaledReturn = 0;
for (let a = 0; a < SYMBOLS.length; a++) {
    for (let b = 0; b < SYMBOLS.length; b++) {
        for (let c = 0; c < SYMBOLS.length; c++) {
            const n = SYMBOLS[a].w * SYMBOLS[b].w * SYMBOLS[c].w;
            const win = lineWin([a, b, c]);
            const label = winLabel(win);
            const row = COUNTS.get(label) ?? { win, n: 0 };
            row.n += n;
            COUNTS.set(label, row);
            if (win.kind === "one") fixedReturn += n;
            else scaledReturn += n * win.base;
        }
    }
}

/** Prize scale for an RTP fraction (0.97 -> 1): the return is then exactly `rtp`. */
export function scaleFor(rtp) {
    const k = (Number(rtp) * LINES - fixedReturn) / scaledReturn;
    return Number.isFinite(k) ? Math.max(0, Math.round(k * 1e9) / 1e9) : 1;
}

/** The exact return of a spin with prize scale k (enumerated, not simulated). */
export function exactReturn(k) {
    return (fixedReturn + k * scaledReturn) / LINES;
}

/** The paytable: [{ label, win, mult, n, chance }] best first; chance of `n` in LINES. */
export function paytable(k = scaleFor(rtpOf(ID))) {
    const order = ["3 Creepers", "3 Diamonds", "3 Emeralds", "3 Gold", "3 Iron", "3 Coal", "2 Diamonds", "1 Diamond", "No win"];
    return order.map((label) => {
        const { win, n } = COUNTS.get(label);
        return { label, win, mult: multOf(win, k), n, chance: n / LINES };
    });
}

export const TOTAL_LINES = LINES;

/** Three reel stops through the casino's rng: symbol indices. */
export function spinReels() {
    return Array.from({ length: REELS }, () => STRIP[rngInt(STRIP.length)]);
}

/** "x25", "x48.51", "x0.87" - rounded DOWN to the hundredth, as nothing pays more than shown. */
export function fmtX(mult) {
    const v = Math.floor(Number(mult) * 100 + 1e-7) / 100;
    if (!Number.isFinite(v)) return "x0";
    return Number.isInteger(v) ? `x${commas(v)}` : `x${v.toFixed(2)}`;
}

const oneIn = (chance) => {
    const v = 1 / chance;
    return v >= 10 ? `1 in ${commas(Math.round(v))}` : `1 in ${v.toFixed(1)}`;
};

export const reelText = (reels) => reels.map((s) => `§7[ ${SYMBOLS[s].c}§l${SYMBOLS[s].name}§r§7 ]`).join(" ");
const reelNames = (reels) => reels.map((s) => SYMBOLS[s].name).join(" ");

// --- a spin ------------------------------------------------------------------------------------------
// state = { id, reels: [3 symbol indices], k: prize scale fixed at the spin }
let serial = 0;
function valid(st) {
    return (
        !!st &&
        typeof st === "object" &&
        Array.isArray(st.reels) &&
        st.reels.length === REELS &&
        st.reels.every((s) => Number.isInteger(s) && s >= 0 && s < SYMBOLS.length) &&
        Number.isFinite(Number(st.k)) &&
        Number(st.k) >= 0
    );
}

/** Pay a saved spin: -> { ok, reels, win, mult, settled, bet } (settled.ok false = already paid). */
function payLine(player, st, bet, note) {
    const win = lineWin(st.reels);
    const mult = multOf(win, Number(st.k));
    const what = win.kind === "none" ? "no win" : fmtX(mult);
    const settled = settle(player, ID, bet, floorMoney(bet * mult), clip(`${reelNames(st.reels)}: ${what}${note ?? ""}`, 40));
    return { ok: settled.ok, reels: st.reels, win, mult, settled, bet: settled.bet ?? bet };
}

/**
 * One spin: take `amount`, stop the reels, save them, pay the line.
 * -> { ok, error?, reels?, win?, mult?, settled?, bet? }
 */
export function spinSlots(player, amount) {
    if (activeGame(player, ID) !== undefined) return { ok: false, error: "Your last spin is still being paid." };
    const taken = takeBet(player, ID, amount);
    if (!taken.ok) return { ok: false, error: taken.error };
    const st = { id: `${now().toString(36)}.${(++serial).toString(36)}`, reels: spinReels(), k: scaleFor(rtpOf(ID)) };
    if (!saveActive(player, ID, st)) {
        refundBet(player, ID);
        return { ok: false, error: "That spin could not be saved - your bet was refunded." };
    }
    return payLine(player, st, taken.total);
}

/** A spin that was saved but never paid (cut off): pay it now. -> payLine result | undefined */
export function finishPending(player, note) {
    const st = activeGame(player, ID);
    if (st === undefined) return undefined;
    const bet = roundOf(player, ID)?.bet ?? 0;
    if (!valid(st)) {
        const back = refundBet(player, ID);
        err(player, `That Slots spin could not be read, so your bet of ${fmtMoney(back)} was refunded.`);
        return undefined;
    }
    return payLine(player, st, bet, note);
}

/** The idle sweep (core.js): a saved spin is paid from its reels; anything unreadable is refunded by core. */
function resolve(player, state, round) {
    if (!valid(state)) return undefined;
    return payLine(player, state, round.bet, " (idle)");
}

// --- screens -------------------------------------------------------------------------------------
export function openSlots(player, back) {
    if (activeGame(player, ID) !== undefined) {
        const res = finishPending(player);
        if (res?.ok) {
            playSound(player, res);
            return resultScreen(player, res, back, "Your last spin was cut off - here it is, paid.");
        }
    }
    return mainScreen(player, back);
}

function lastSpinLine(player) {
    const r = recentRounds(player).find((x) => x.game === NAME);
    return r && `§7Last spin: §f${r.detail}§7 (${fmtMoney(r.bet)} -> ${r.payout > 0 ? "§a" : "§c"}${fmtMoney(r.payout)}§7)`;
}

async function mainScreen(player, back, note) {
    const again = () => mainScreen(player, back);
    const c = gameCfg(ID);
    const top = paytable()[0];
    const chosen = await menu(player, {
        title: "§lSlots",
        body: [
            note && `§e${note}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}   §7Bets: §f${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}`,
            HOW,
            `§7Top prize: §23 Creepers §e${fmtX(top.mult)}§7 the bet.`,
            lastSpinLine(player),
        ]
            .filter(Boolean)
            .join("\n\n"),
        buttons: [
            { text: "§a§lSpin\n§7pick your bet", icon: ICON.spin, spin: true },
            { text: "§fPaytable\n§7prizes and chances", icon: ICON.table, run: () => paytableScreen(player, again) },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
    if (chosen?.spin) return playRound(player, back);
    return undefined;
}

/** Bet (or reuse `amount` for Play Again), spin, then the result. */
async function playRound(player, back, amount) {
    let bet = amount;
    let note;
    for (;;) {
        if (bet === undefined) {
            bet = await askBet(player, ID, () => mainScreen(player, back), note);
            if (bet === undefined) return undefined;
        }
        const res = spinSlots(player, bet);
        if (res.ok) {
            playSound(player, res);
            return resultScreen(player, res, back);
        }
        if (activeGame(player, ID) !== undefined) return openSlots(player, back); // a cut-off spin: pay and show it
        const closed = gameClosed(ID);
        if (closed) {
            err(player, closed);
            return back?.();
        }
        note = res.error;
        bet = undefined;
    }
}

function headline(res) {
    const s = res.settled;
    const label = winLabel(res.win);
    if (res.win.kind === "none") return `§c§lNo win.§r §7You lost §c${fmtMoney(s.bet)}§7.`;
    const gain = s.profit > 0 ? `§a+${fmtMoney(s.profit)}` : s.profit < 0 ? `§c-${fmtMoney(-s.profit)}` : "§fyour bet back";
    const big = res.win.kind === "triple" && res.win.sym === WILD ? "§6§lJACKPOT! " : "§a§l";
    return `${big}${label}!§r §7${fmtX(res.mult)} pays §a${fmtMoney(s.payout)}§7 (${gain}§7).`;
}

function playSound(player, res) {
    const s = res.settled;
    if (res.win.kind === "triple" && res.mult >= 25) sound(player, "random.levelup");
    else if (s.profit > 0) sound(player, "random.orb");
    else if (s.payout > 0) sound(player, "random.pop");
    else sound(player, "note.bass");
}

async function resultScreen(player, res, back, note) {
    const s = res.settled;
    const again = () => resultScreen(player, res, back);
    const top = paytable()[0];
    const chosen = await menu(player, {
        title: "§lSlots",
        body: [
            note && `§e${note}`,
            reelText(res.reels),
            headline(res),
            `§7Bet: §f${fmtMoney(s.bet)}   §7Multiplier: §e${fmtX(res.mult)}   §7Payout: §a${fmtMoney(s.payout)}`,
            `§7Top prize at this bet: §23 Creepers §e${fmtX(top.mult)}§7 = §a${fmtMoney(floorMoney(s.bet * top.mult))}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}`,
            HOW,
        ]
            .filter(Boolean)
            .join("\n\n"),
        buttons: [
            s.bet > 0 && { text: `§a§lPlay Again\n§7${clip(`spin for ${fmtMoney(s.bet)}`)}`, icon: ICON.again, again: true },
            { text: "§fChange Bet\n§7pick a new amount", icon: ICON.bet, change: true },
            { text: "§fPaytable\n§7prizes and chances", icon: ICON.table, run: () => paytableScreen(player, again) },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
    if (chosen?.again) return playRound(player, back, s.bet);
    if (chosen?.change) return playRound(player, back);
    return undefined;
}

async function paytableScreen(player, back) {
    const cfg = gameCfg(ID);
    const table = paytable();
    const lines = table
        .filter((r) => r.win.kind !== "none")
        .map((r) => {
            const colour = r.win.kind === "triple" ? SYMBOLS[r.win.sym].c : SYMBOLS[DIAMOND].c;
            const pay = r.win.kind === "one" ? "bet back" : fmtX(r.mult);
            return `${colour}${r.label}§7 - §e${pay}§7 - ${oneIn(r.chance)}`;
        });
    const hit = 1 - table.find((r) => r.win.kind === "none").chance;
    const reels = SYMBOLS.map((s) => `${s.c}${s.name} ${s.w}`).join("§7, ");
    return menu(player, {
        title: "§lSlots - Paytable",
        body: [
            "§fPrizes pay x the bet (your bet included). The best prize on the line pays.",
            lines.join("\n"),
            `§7A §2Creeper§7 is wild: it counts as any block, so §bDiamond Creeper Diamond§7 is 3 Diamonds.`,
            `§7Any prize: ${oneIn(hit)} (${(hit * 100).toFixed(1)}%). Return to player: §f${cfg.rtp}%§7 of every bet over time.`,
            `§7Each reel has ${STRIP.length} stops: ${reels}§7.`,
        ].join("\n\n"),
        buttons: [],
        back,
        closeText: back ? undefined : "Close",
    });
}

registerGame({
    id: ID,
    name: NAME,
    icon: ICON.game,
    blurb: "3 reels, Creepers wild",
    order: 30,
    open: openSlots,
    resolve,
});

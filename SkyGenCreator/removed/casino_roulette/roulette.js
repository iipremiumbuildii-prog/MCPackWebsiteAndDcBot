// casino/roulette.js - European roulette (in-game money only): a green 0 and 1 - 36, 18 red and 18
// black. The player puts chips on the table - up to MAX_BETS bets a spin: Red/Black, Odd/Even,
// Low 1-18 / High 19-36, a dozen, a column or one number - then spins; the one number settles them all.
// Money moves ONLY through ./core.js: every chip is a takeBet() on the open round, a spin is one
// settle() for the whole table and "Clear Bets" is refundBet().
//
// Odds: a fair wheel, rngInt(37). The classic payouts - 1 to 1 (x2 back), 2 to 1 (x3) and 35 to 1
// (x36) - return 36/37 = 97.30% on every bet, which is this game's default RTP (97.3). Any other RTP
// an admin sets scales every payout by rtp / (36/37), so each bet returns exactly that RTP on average
// (scenario.casino_roulette checks it over all 37 pockets and by a seeded 200k-spin simulation).
//
// Round: the chips are saved on the player (activeGame/saveActive) from the first chip on, so a
// closed form, a relog or a restart leaves them on the table. A table left idle for the casino's
// timeout is spun by resolve() (no more bets: the wheel turns) and the result is sent in chat.
import { system } from "@minecraft/server";
import { fmtMoney, getMoney } from "../core/money.js";
import { clip, info, menu, modal, sound } from "../core/ui.js";
import { floorMoney, roundMoney } from "../core/util.js";
import { activeGame, askBet, gameCfg, gameClosed, now, refundBet, registerGame, rngInt, roundOf, rtpOf, saveActive, settle, takeBet } from "./core.js";

export const ROULETTE_ID = "roulette";
const ID = ROULETTE_ID;
export const POCKETS = 37;
export const WHEEL_RTP = 36 / 37;
export const DEFAULT_RTP = 97.3; // percent: pays the classic odds (see payScale)
export const MAX_BETS = 10;
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
// The pockets in the order they sit on a European wheel (the spin ticker runs along it).
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const ORD = ["", "1st", "2nd", "3rd"];

const ICON = {
    game: "textures/blocks/target_side",
    spin: "textures/items/clock_item",
    red: "textures/blocks/wool_colored_red",
    black: "textures/blocks/wool_colored_black",
    chip: "textures/items/gold_nugget",
    dozen: "textures/items/paper",
    number: "textures/items/nether_star",
    clear: "textures/ui/trash_default",
    again: "textures/ui/refresh",
    table: "textures/ui/arrow_left",
};

// --- the bets ------------------------------------------------------------------------------------
// base = paid back per 1 on a win, stake included; n = the range of a dozen / column / number.
export const BETS = {
    red: { base: 2, name: () => "Red", span: "18 red numbers", wins: (x) => RED.has(x) },
    black: { base: 2, name: () => "Black", span: "18 black numbers", wins: (x) => x > 0 && !RED.has(x) },
    odd: { base: 2, name: () => "Odd", span: "1, 3, 5 ... 35", wins: (x) => x > 0 && x % 2 === 1 },
    even: { base: 2, name: () => "Even", span: "2, 4, 6 ... 36", wins: (x) => x > 0 && x % 2 === 0 },
    low: { base: 2, name: () => "Low 1-18", span: "1 - 18", wins: (x) => x >= 1 && x <= 18 },
    high: { base: 2, name: () => "High 19-36", span: "19 - 36", wins: (x) => x >= 19 && x <= 36 },
    dozen: { base: 3, n: [1, 3], name: (n) => `${ORD[n]} Dozen`, span: (n) => `${n * 12 - 11} - ${n * 12}`, wins: (x, n) => x > 0 && Math.ceil(x / 12) === n },
    column: { base: 3, n: [1, 3], name: (n) => `Column ${n}`, span: (n) => `${n}, ${n + 3}, ${n + 6} ... ${n + 33}`, wins: (x, n) => x > 0 && ((x - 1) % 3) + 1 === n },
    number: { base: 36, n: [0, 36], name: (n) => `Number ${n}`, span: (n) => `${n}`, wins: (x, n) => x === n },
};
const GROUPS = {
    even: { title: "Even Money", kinds: ["red", "black", "odd", "even", "low", "high"].map((t) => ({ t })) },
    dozen: { title: "Dozens & Columns", kinds: [1, 2, 3].map((n) => ({ t: "dozen", n })).concat([1, 2, 3].map((n) => ({ t: "column", n }))) },
};

/** A bet { t, n?, a? } the table takes (a, when given, a positive amount). */
export function validBet(b) {
    const k = b && typeof b === "object" ? BETS[b.t] : undefined;
    if (!k || !Object.prototype.hasOwnProperty.call(BETS, b.t)) return false;
    if (k.n ? !(Number.isInteger(b.n) && b.n >= k.n[0] && b.n <= k.n[1]) : b.n !== undefined) return false;
    return b.a === undefined || (Number.isFinite(b.a) && b.a > 0);
}

export const betKey = (b) => `${b.t}${b.n ?? ""}`;
export const betName = (b) => BETS[b.t].name(b.n);
export const betWins = (b, x) => BETS[b.t].wins(x, b.n);
const spanOf = (b) => (typeof BETS[b.t].span === "function" ? BETS[b.t].span(b.n) : BETS[b.t].span);
export const pocketColour = (x) => (x === 0 ? "§a" : RED.has(x) ? "§c" : "§f");
export const colourWord = (x) => (x === 0 ? "Green" : RED.has(x) ? "Red" : "Black");
export const pocketText = (x) => `${pocketColour(x)}${x} ${colourWord(x)}`;
const betColour = (b) => (b.t === "red" ? "§c" : b.t === "number" ? pocketColour(b.n) : "§f");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** 1 at the wheel's own RTP (97.25 - 97.35%): the classic odds. Otherwise rtp / (36/37). */
export function payScale(r) {
    const v = Number(r);
    return Math.abs(v - WHEEL_RTP) < 0.0005 ? 1 : v / WHEEL_RTP;
}

/** Paid back per 1 on a winning bet of kind `t`, stake included. */
export const multOf = (t, r = rtpOf(ID)) => BETS[t].base * payScale(r);

/** What bet `b` pays back when the ball lands on `x` (0 = lost), down to the cent. */
export function betPay(b, x, r) {
    return betWins(b, x) ? floorMoney(b.a * multOf(b.t, r)) : 0;
}

export function payoutFor(bets, x, r) {
    return roundMoney(bets.reduce((s, b) => s + betPay(b, x, r), 0));
}

/** The most the table can pay back on one number. */
export function bestCase(bets, r) {
    let best = 0;
    for (let x = 0; x < POCKETS; x++) best = Math.max(best, payoutFor(bets, x, r));
    return best;
}

export const slipTotal = (bets) => roundMoney(bets.reduce((s, b) => s + b.a, 0));

/** "x2", "x1.99", "x35.89" - rounded DOWN to the hundredth: nothing pays less than shown. */
export function fmtX(m) {
    const v = Math.floor(Number(m) * 100 + 1e-7) / 100;
    if (!Number.isFinite(v)) return "x0";
    return Number.isInteger(v) ? `x${v}` : `x${v.toFixed(2)}`;
}

let serial = 0;
const newRoundId = () => `${now().toString(36)}.${(++serial).toString(36)}`;

// The last numbers each player saw (a table's marquee; lost on a restart, which is fine).
const lastSpins = new Map();
function remember(player, x) {
    lastSpins.set(player.id, [x, ...(lastSpins.get(player.id) ?? [])].slice(0, 8));
}
function lastLine(player) {
    const list = lastSpins.get(player.id);
    return list?.length ? `§7Last spins: ${list.map((x) => `${pocketColour(x)}${x}`).join("§7, ")}` : undefined;
}

// --- the round -------------------------------------------------------------------------------------
// state = { id, b: [{ t, n?, a }], r: RTP fraction fixed when the first chip went down }
function valid(st) {
    return (
        !!st &&
        typeof st === "object" &&
        typeof st.id === "string" &&
        Array.isArray(st.b) &&
        st.b.length >= 1 &&
        st.b.length <= MAX_BETS &&
        st.b.every((b) => validBet(b) && b.a !== undefined) &&
        Number(st.r) > 0 &&
        Number(st.r) <= 1
    );
}

/**
 * Put `amount` on bet { t, n? } for the table the screen showed (`expectId`: its round id, undefined
 * for an empty table). -> { ok, error?, stale?, state?, amount? }. The same bet twice adds up.
 */
export function placeBet(player, bet, amount, expectId) {
    const st = activeGame(player, ID);
    if ((st?.id ?? undefined) !== expectId) return { ok: false, stale: true, error: "The table changed - here it is now." };
    const b = { t: bet?.t, ...(bet?.n !== undefined ? { n: bet.n } : {}) };
    if (!validBet(b)) return { ok: false, error: "That is not a roulette bet." };
    if (st !== undefined && !valid(st)) return { ok: false, error: "Your table could not be read." };
    const closed = gameClosed(ID);
    if (closed) return { ok: false, error: st ? `${closed} You can still spin or clear your bets.` : closed };
    const bets = st?.b ?? [];
    const same = bets.find((x) => betKey(x) === betKey(b));
    if (!same && bets.length >= MAX_BETS) return { ok: false, error: `The table takes ${MAX_BETS} bets a spin - add to one you have.` };
    const c = gameCfg(ID);
    const room = roundMoney(c.maxBet - slipTotal(bets));
    const a = roundMoney(Number(amount));
    if (a > room) {
        return { ok: false, error: room >= c.minBet ? `The table limit is ${fmtMoney(c.maxBet)} a spin - you can add up to ${fmtMoney(room)}.` : `The table is full: ${fmtMoney(c.maxBet)} a spin.` };
    }
    const taken = takeBet(player, ID, a);
    if (!taken.ok) return { ok: false, error: taken.error };
    const next = st ?? { id: newRoundId(), b: [], r: rtpOf(ID) };
    if (same) same.a = roundMoney(same.a + taken.amount);
    else next.b.push({ ...b, a: taken.amount });
    if (!saveActive(player, ID, next)) {
        const back = refundBet(player, ID);
        return { ok: false, error: `Your bets could not be saved, so ${fmtMoney(back)} was refunded.` };
    }
    return { ok: true, state: next, amount: taken.amount };
}

/** Take every chip back before the spin: { ok, amount } | { ok: false, stale | gone }. */
export function clearTable(player, expectId) {
    const st = activeGame(player, ID);
    if (st === undefined) return { ok: false, gone: true };
    if (st.id !== expectId) return { ok: false, stale: true };
    return { ok: true, amount: refundBet(player, ID) };
}

function spinWith(player, st, bet) {
    const x = rngInt(POCKETS);
    const staked = slipTotal(st.b);
    // A chip taken but missing from the slip (a save that failed) comes back; a slip larger than what
    // was taken is paid in proportion - a spin never pays for chips it did not take.
    const scale = staked > bet ? bet / staked : 1;
    const won = st.b.filter((b) => betWins(b, x)).length;
    const pay = floorMoney(payoutFor(st.b, x, st.r) * scale + Math.max(0, bet - staked));
    const settled = settle(player, ID, bet, pay, `${x} ${colourWord(x)}, ${won}/${st.b.length} bets won`);
    if (!settled.ok) return { kind: "gone" };
    remember(player, x);
    return { kind: "spun", number: x, state: st, settled, won };
}

/** Spin the table the screen showed: { kind: "spun", number, state, settled, won } | { kind: "stale" | "gone" | "bad" }. */
export function spinTable(player, expectId) {
    const st = activeGame(player, ID);
    if (st === undefined) return { kind: "gone" };
    if (expectId !== undefined && st.id !== expectId) return { kind: "stale" };
    if (!valid(st)) return { kind: "bad" };
    return spinWith(player, st, roundOf(player, ID)?.bet ?? 0);
}

/** Play Again: the same bets go down again (one takeBet for the lot) and the wheel spins. */
export function rebetAndSpin(player, bets) {
    if (activeGame(player, ID) !== undefined) return { kind: "busy", error: "Your chips are already on the table." };
    const list = (Array.isArray(bets) ? bets : [])
        .filter((b) => validBet(b) && b.a !== undefined)
        .slice(0, MAX_BETS)
        .map((b) => ({ ...b }));
    if (!list.length) return { kind: "none", error: "There are no bets to repeat." };
    const taken = takeBet(player, ID, slipTotal(list));
    if (!taken.ok) return { kind: "refused", error: taken.error };
    const st = { id: newRoundId(), b: list, r: rtpOf(ID) };
    if (!saveActive(player, ID, st)) {
        refundBet(player, ID);
        return { kind: "refused", error: "That spin could not be saved - your bet was refunded." };
    }
    return spinTable(player, st.id);
}

/** The idle sweep (core.js): no more bets - the wheel turns, and the result goes to chat. */
function resolve(player, state, round) {
    if (!valid(state)) return undefined; // left open: core refunds the chips
    const res = spinWith(player, state, round.bet);
    if (res.kind !== "spun") return undefined;
    const s = res.settled;
    const paid = s.payout > 0 ? `${fmtMoney(s.payout)} came back on your ${fmtMoney(s.bet)}` : `your ${fmtMoney(s.bet)} was lost`;
    info(player, `Roulette: your table was spun - the ball landed on ${pocketText(res.number)}§7, ${paid}.`);
    return s;
}

// --- screens ---------------------------------------------------------------------------------------
let spinFrames = 10;
/** Tests: frames = how many ticker steps a spin shows before the result (0 = straight to it). */
export function setRouletteTestHooks({ frames } = {}) {
    if (frames !== undefined) spinFrames = Math.max(0, Math.floor(frames));
}

/** The ball runs along the wheel and slows down onto `x` (action bar + a title). Decoration only. */
async function spinShow(player, x) {
    if (spinFrames <= 0) return;
    const at = WHEEL.indexOf(x);
    try {
        for (let i = spinFrames; i > 0; i--) {
            player.onScreenDisplay.setActionBar(`§7Spinning... ${pocketText(WHEEL[(at - i + POCKETS * 4) % POCKETS])}`);
            sound(player, "random.click", 0.8 + (spinFrames - i) * 0.05);
            await system.waitTicks(i <= 3 ? 5 : 2);
        }
        player.onScreenDisplay.setActionBar(`§7The ball lands on ${pocketText(x)}`);
        player.onScreenDisplay.setTitle(`${pocketColour(x)}§l${x}`, { fadeInDuration: 0, stayDuration: 30, fadeOutDuration: 10, subtitle: `${pocketColour(x)}${colourWord(x)}` });
    } catch {
        // the player left mid-spin: the money is already settled
    }
}

function howTo(r) {
    const classic = payScale(r) === 1;
    return (
        `§7How to play: put chips on red/black, odd/even or low/high (${fmtX(multOf("red", r))}), a dozen or ` +
        `a column (${fmtX(multOf("dozen", r))}) or one number (${fmtX(multOf("number", r))}${classic ? ", 35 to 1" : ""}), ` +
        "then Spin. The green 0 loses every bet except a chip on 0."
    );
}

function tableBody(player, st, note) {
    const r = st?.r ?? rtpOf(ID);
    const bets = st?.b ?? [];
    const c = gameCfg(ID);
    const out = [note && `§e${note}`, `§7Balance: §a${fmtMoney(getMoney(player))}   §7Table: §f${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}`];
    if (bets.length) {
        out.push(`§7On the table: §f${fmtMoney(slipTotal(bets))}§7 in ${plural(bets.length, "bet", "bets")}`);
        for (const b of bets) {
            const m = multOf(b.t, r);
            out.push(`§7- ${betColour(b)}${betName(b)}§7: §f${fmtMoney(b.a)} §7${fmtX(m)} = §a${fmtMoney(floorMoney(b.a * m))}`);
        }
        out.push(`§7Best number pays: §a${fmtMoney(bestCase(bets, r))}`);
    } else out.push("§7No chips on the table yet - pick a bet below.");
    out.push(lastLine(player), "", howTo(r));
    if (bets.length) out.push("§7Back keeps your chips on the table.");
    return out.filter((v) => typeof v === "string").join("\n");
}

/** Roulette: the table, the result, Play Again - one loop, so a long session never nests. */
export async function openRoulette(player, back) {
    let next = { to: "table" };
    for (;;) {
        if (next.to === "table") next = await tableScreen(player, back, next.note);
        else if (next.to === "result") next = await resultScreen(player, next.res, back);
        else return undefined;
    }
}

const IDLE_NOTE = "That table was spun while it sat idle - the result is in chat.";

async function tableScreen(player, back, note) {
    for (;;) {
        let st = activeGame(player, ID);
        if (st !== undefined && !valid(st)) {
            const refunded = refundBet(player, ID);
            note = `That table could not be read, so your ${fmtMoney(refunded)} was refunded.`;
            st = undefined;
        }
        const bets = st?.b ?? [];
        const r = st?.r ?? rtpOf(ID);
        const chosen = await menu(player, {
            title: "§lRoulette",
            body: tableBody(player, st, note),
            buttons: [
                bets.length > 0 && { text: `§a§lSpin\n${clip(`§7${fmtMoney(slipTotal(bets))} on ${plural(bets.length, "bet", "bets")}`)}`, icon: ICON.spin, spin: true },
                { text: `§lEven Money\n§7red, odd, 1-18: ${fmtX(multOf("red", r))}`, icon: ICON.red, group: "even" },
                { text: `§lDozens & Columns\n§712 numbers: ${fmtX(multOf("dozen", r))}`, icon: ICON.dozen, group: "dozen" },
                { text: `§lSingle Number\n§7one of 0 - 36: ${fmtX(multOf("number", r))}`, icon: ICON.number, group: "number" },
                bets.length > 0 && { text: "§cClear Bets\n§7take your chips back", icon: ICON.clear, clear: true },
            ],
            back,
            closeText: back ? undefined : "Close",
        });
        note = undefined;
        if (!chosen || chosen.run) return { to: "done" };
        const id = st?.id;
        if (chosen.spin) {
            const res = spinTable(player, id);
            if (res.kind === "spun") return { to: "result", res };
            note = res.kind === "gone" ? IDLE_NOTE : "The table changed - here it is now.";
            continue;
        }
        if (chosen.clear) {
            const res = clearTable(player, id);
            if (res.ok) sound(player, "random.pop");
            note = res.ok ? `Your ${fmtMoney(res.amount)} in chips came back.` : res.gone ? IDLE_NOTE : "The table changed - here it is now.";
            continue;
        }
        const bet = await pickBet(player, chosen.group, st, r);
        if (bet === undefined) return { to: "done" }; // closed: the chips wait on the table
        if (bet === "table") continue;
        const placed = await chipScreen(player, bet, id, r);
        if (placed === undefined) return { to: "done" };
        note = placed.note;
    }
}

/** Pick one bet of a group: { t, n? } | "table" | undefined (closed). */
async function pickBet(player, group, st, r) {
    const bets = st?.b ?? [];
    if (group === "number") {
        const lastNum = [...bets].reverse().find((b) => b.t === "number")?.n ?? 0;
        const res = await modal(player, {
            title: "Single Number",
            fields: [
                {
                    key: "n",
                    type: "dropdown",
                    label: `One number, 0 - 36. A win pays ${fmtX(multOf("number", r))} your chips${payScale(r) === 1 ? " (35 to 1)" : ""}.`,
                    options: Array.from({ length: POCKETS }, (_, x) => pocketText(x)),
                    value: lastNum,
                },
            ],
        });
        if (!res) return "table";
        const n = Number(res.n);
        return Number.isInteger(n) && n >= 0 && n < POCKETS ? { t: "number", n } : "table";
    }
    const g = GROUPS[group];
    if (!g) return "table";
    const m = multOf(g.kinds[0].t, r);
    const hits = g.kinds[0].t === "red" ? 18 : 12;
    const chosen = await menu(player, {
        title: `§lRoulette - ${g.title}`,
        body: [
            `§7Balance: §a${fmtMoney(getMoney(player))}   §7On the table: §f${fmtMoney(slipTotal(bets))}`,
            `§7A win pays §e${fmtX(m)}§7 your chips (${hits} of the 37 numbers). The green 0 loses these bets.`,
        ].join("\n"),
        buttons: [
            ...g.kinds.map((k) => {
                const on = bets.find((b) => betKey(b) === betKey(k));
                const sub = on ? `§e${fmtMoney(on.a)} on it, ${fmtX(m)}` : `§7${spanOf(k)}, ${fmtX(m)}`;
                return { text: `${betColour(k)}§l${betName(k)}\n${clip(sub)}`, icon: ICON[k.t] ?? (k.n ? ICON.dozen : ICON.chip), bet: k };
            }),
            { text: "§l« Table", icon: ICON.table, table: true },
        ],
    });
    if (!chosen) return undefined;
    return chosen.bet ?? "table";
}

/** The bet amount for `bet` (the core's bet picker), then the chip goes down: { note } | undefined (closed). */
async function chipScreen(player, bet, expectId, r) {
    let problem;
    for (;;) {
        const closed = gameClosed(ID);
        if (closed) return { note: expectId ? `${closed} You can still spin or clear your bets.` : closed };
        let wentBack = false;
        const head = `§eChips on ${betName(bet)} - a win pays ${fmtX(multOf(bet.t, r))}`;
        const amount = await askBet(player, ID, () => (wentBack = true), problem ? `${problem}\n${head}` : head);
        if (amount === undefined) return wentBack ? { note: undefined } : undefined;
        const res = placeBet(player, bet, amount, expectId);
        if (res.ok) {
            sound(player, "random.click");
            return { note: `${fmtMoney(res.amount)} on ${betName(bet)}. Add more bets or Spin.` };
        }
        if (res.stale) return { note: activeGame(player, ID) === undefined ? IDLE_NOTE : res.error };
        problem = res.error;
    }
}

async function resultScreen(player, res, back) {
    await spinShow(player, res.number);
    const x = res.number;
    const st = res.state;
    const s = res.settled;
    const profit = s.profit ?? 0;
    if (profit > 0) sound(player, "random.levelup");
    else if (s.payout > 0) sound(player, "random.orb");
    else sound(player, "note.bass");
    const lines = st.b.map((b) => {
        const p = betPay(b, x, st.r);
        return p > 0 ? `§a+ ${betName(b)}: ${fmtMoney(b.a)} -> ${fmtMoney(p)}` : `§7- ${betName(b)}: ${fmtMoney(b.a)} lost`;
    });
    const sum =
        s.payout > 0
            ? `§7Paid §a${fmtMoney(s.payout)}§7 on §f${fmtMoney(s.bet)}§7 (${profit >= 0 ? `§a+${fmtMoney(profit)}` : `§c-${fmtMoney(-profit)}`}§7).`
            : `§cYou lost ${fmtMoney(s.bet)}.`;
    const chosen = await menu(player, {
        title: "§lRoulette",
        body: [`§7The ball lands on §l${pocketText(x)}§r`, "", ...lines, "", sum, lastLine(player), `§7Balance: §a${fmtMoney(getMoney(player))}`]
            .filter((v) => typeof v === "string")
            .join("\n"),
        buttons: [
            s.bet > 0 && { text: clip(`§a§lPlay Again\n§7same bets, ${fmtMoney(slipTotal(st.b))}`), icon: ICON.again, again: true },
            { text: "§fNew Bets\n§7an empty table", icon: ICON.game, fresh: true },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
    if (chosen?.again) {
        const next = rebetAndSpin(player, st.b);
        return next.kind === "spun" ? { to: "result", res: next } : { to: "table", note: next.error ?? "The table changed - here it is now." };
    }
    if (chosen?.fresh) return { to: "table" };
    return { to: "done" };
}

registerGame({
    id: ID,
    name: "Roulette",
    icon: ICON.game,
    blurb: "red, black or a number",
    order: 40,
    defaults: { rtp: DEFAULT_RTP },
    open: openRoulette,
    resolve,
});

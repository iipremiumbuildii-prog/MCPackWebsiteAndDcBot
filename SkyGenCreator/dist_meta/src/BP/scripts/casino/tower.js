// casino/tower.js - Tower (in-game money only). A tower of 8 levels, 3 doors on each; some doors on
// every level are traps. The player picks one door per level: a safe door climbs one level and
// raises the multiplier, a trap is a fall and the bet is lost. Cash Out pays bet x multiplier any
// time after the first level; reaching level 8 cashes out by itself. Money moves ONLY through
// ./core.js (takeBet / settle).
//
// Difficulty = traps per level: Easy 1 of 3 (a pick is safe 2/3), Medium 1 or 2 of 3 drawn per
// level and not shown (safe 1/2), Hard 2 of 3 (safe 1/3). The whole tower is drawn when the round
// starts. After k levels the fair multiplier is (1 / safe chance)^k - one over the chance of
// surviving k picks - times the game's RTP, fixed for the round when it starts. So cashing out at
// any level returns RTP on average, whatever the player does (scenario.casino_tower checks it
// exactly and by a seeded 200k-round simulation).
//
// Screens: ONE screen per level (casino/look.js grid3 - with the resource pack a row of 3 door
// tiles, then Cash Out and Back under them); the tower is drawn in the body, top level first, so
// every move is one tap. The result screen offers Play again (same bet, one tap), Change bet, New
// game and Lobby. The round is kept on the player (activeGame/saveActive), so closing a form, a
// relog or a restart resumes it; a round left idle is cashed out at its multiplier by resolve()
// (the bet back when no level was climbed yet).
import { fmtMoney, getMoney } from "../core/money.js";
import { err, menu, sound } from "../core/ui.js";
import { compact, floorMoney } from "../core/util.js";
import { activeGame, askBet, chipMoney, gameCfg, gameClosed, lastBet, now, refundBet, registerGame, replayButtons, rngInt, roundOf, rtpOf, saveActive, settle, takeBet } from "./core.js";
import { casinoTitle } from "./look.js";

export const TOWER_ID = "tower";
const ID = TOWER_ID;
export const LEVELS = 8;
export const DOORS = 3;
export const DOOR_NAMES = ["Left", "Middle", "Right"];

/** traps: the trap counts a level can have (one is drawn per level, each equally likely). */
export const DIFFS = {
    easy: { name: "Easy", color: "§a", traps: [1], say: "1 trap behind 3 doors" },
    medium: { name: "Medium", color: "§e", traps: [1, 2], say: "1 or 2 traps (hidden)" },
    hard: { name: "Hard", color: "§c", traps: [2], say: "2 traps behind 3 doors" },
};
export const DIFF_IDS = Object.keys(DIFFS);

const ICON = {
    game: "textures/blocks/stonebrick_carved",
    cash: "textures/items/emerald",
    again: "textures/ui/refresh",
    easy: "textures/items/door_birch",
    medium: "textures/items/door_spruce",
    hard: "textures/items/door_iron",
};
// Glyphs on the tower (the same set as Mines).
const G = { hidden: "§f■", dim: "§7■", safe: "§a◆", trap: "§c✖", boom: "§e§l✖§r", open: "§7◇" };
const HOW =
    "§7How to play: pick one of 3 doors on each level. A safe door climbs one level and raises the " +
    "multiplier; a trap is a fall and the bet is lost. Cash out any time after level 1, or reach " +
    "level 8 for the top prize.";

// --- odds --------------------------------------------------------------------------------------
/** The chance one pick is safe: the average over the trap counts of (doors - traps) / doors. */
export function safeChance(diff) {
    const t = DIFFS[diff].traps;
    return t.reduce((s, n) => s + (DOORS - n), 0) / (DOORS * t.length);
}

/** One over safeChance, as an exact ratio (Easy 1.5, Medium 2, Hard 3). */
export function levelFactor(diff) {
    const t = DIFFS[diff].traps;
    return (DOORS * t.length) / t.reduce((s, n) => s + (DOORS - n), 0);
}

/** One over the chance of climbing `levels` levels in a row. */
export function fairMult(diff, levels) {
    return levelFactor(diff) ** levels;
}

/** What `levels` climbed levels pay per 1 bet: fair odds x RTP (a fraction, 0.97). 0 levels = 1. */
export function towerMult(diff, levels, rtp = rtpOf(ID)) {
    return levels > 0 ? fairMult(diff, levels) * rtp : 1;
}

/** "x1.45", "x6,364.17" - rounded DOWN to the hundredth, as nothing pays more than shown. */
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

/** `k` different numbers from 0..n-1 (sorted), drawn through the casino's one rng. */
function drawDistinct(n, k) {
    const pool = Array.from({ length: n }, (_, i) => i);
    const out = [];
    for (let j = 0; j < k && pool.length; j++) out.push(pool.splice(rngInt(pool.length), 1)[0]);
    return out.sort((a, b) => a - b);
}

/** The trap doors of every level, bottom first: [[door, ...] x 8]. rng: a trap count, then the doors. */
export function buildTower(diff) {
    const t = DIFFS[diff].traps;
    return Array.from({ length: LEVELS }, () => drawDistinct(DOORS, t[rngInt(t.length)]));
}

let serial = 0;
const newRoundId = () => `${now().toString(36)}.${(++serial).toString(36)}`;

// --- the round ---------------------------------------------------------------------------------
// state = { id, d: difficulty, b: [trap doors per level], p: [the door picked on each level climbed], r: RTP fraction }
const isDoor = (v) => Number.isInteger(v) && v >= 0 && v < DOORS;

function valid(st) {
    return (
        !!st &&
        typeof st === "object" &&
        typeof st.id === "string" &&
        DIFF_IDS.includes(st.d) &&
        Array.isArray(st.b) &&
        st.b.length === LEVELS &&
        st.b.every((l) => Array.isArray(l) && l.length >= 1 && l.length < DOORS && l.every(isDoor)) &&
        Array.isArray(st.p) &&
        st.p.length <= LEVELS &&
        st.p.every(isDoor) &&
        Number(st.r) > 0
    );
}

const multOf = (st, levels = st.p.length) => towerMult(st.d, levels, Number(st.r));
const betOf = (player) => roundOf(player, ID)?.bet ?? 0;

/** Start a round: { ok, error?, state?, bet? }. The stake is taken here. */
export function startTower(player, diff, amount) {
    if (!DIFF_IDS.includes(diff)) return { ok: false, error: "Pick Easy, Medium or Hard." };
    if (activeGame(player, ID) !== undefined) return { ok: false, error: "Finish your Tower round first." };
    const bet = takeBet(player, ID, amount);
    if (!bet.ok) return bet;
    const state = { id: newRoundId(), d: diff, b: buildTower(diff), p: [], r: rtpOf(ID) };
    if (!saveActive(player, ID, state)) {
        refundBet(player, ID);
        return { ok: false, error: "That round could not be saved - your bet was refunded." };
    }
    return { ok: true, state, bet: bet.total };
}

function finish(player, st, bet, why, kind = "cashed") {
    const mult = multOf(st);
    const pay = floorMoney(bet * mult);
    const settled = settle(player, ID, bet, pay, `${why} ${fmtX(mult)} L${st.p.length}/${LEVELS} ${DIFFS[st.d].name}`);
    return { kind, state: st, settled, mult };
}

/**
 * Pick door `door` (0 left, 1 middle, 2 right) on the next level of the round `roundId` (a form
 * drawn for an older round changes nothing).
 * -> { kind: "safe" | "fall" | "top" | "none" | "stale" | "gone", state?, settled?, mult? }
 */
export function pickDoor(player, door, roundId) {
    const st = activeGame(player, ID);
    if (!valid(st)) return { kind: "gone" };
    if (roundId !== undefined && st.id !== roundId) return { kind: "stale", state: st };
    const d = Number(door);
    if (!isDoor(d) || st.p.length >= LEVELS) return { kind: "none", state: st };
    const level = st.p.length; // 0-based: the level being climbed
    const bet = betOf(player);
    if (st.b[level].includes(d)) {
        st.hit = d;
        const settled = settle(player, ID, bet, 0, `fell on L${level + 1}/${LEVELS} ${DIFFS[st.d].name}`);
        return { kind: "fall", state: st, settled, mult: 0 };
    }
    st.p.push(d);
    saveActive(player, ID, st);
    if (st.p.length >= LEVELS) return finish(player, st, bet, "top", "top");
    return { kind: "safe", state: st, mult: multOf(st) };
}

/** Cash out at the multiplier: { kind: "cashed" | "none" (no level climbed yet) | "stale" | "gone", ... }. */
export function cashOutTower(player, roundId) {
    const st = activeGame(player, ID);
    if (!valid(st)) return { kind: "gone" };
    if (roundId !== undefined && st.id !== roundId) return { kind: "stale", state: st };
    if (st.p.length === 0) return { kind: "none", state: st };
    return finish(player, st, betOf(player), "cashed out");
}

/** The idle sweep (core.js): cash out at the current multiplier; no level climbed = the bet back. */
function resolve(player, state, round) {
    if (!valid(state)) return undefined; // left open: core refunds the stake
    return finish(player, state, round.bet, state.p.length ? "idle, cashed out" : "idle, bet back");
}

// --- screens -------------------------------------------------------------------------------------
const lastDiff = new Map(); // player id -> difficulty of their last round (the setup screen's Again tile)

function glyph(st, level, door, over) {
    const climbed = level < st.p.length;
    if (climbed && st.p[level] === door) return G.safe;
    if (!over) return climbed ? G.dim : G.hidden;
    const trap = st.b[level].includes(door);
    if (trap && st.hit === door && level === st.p.length) return G.boom;
    return trap ? G.trap : G.open;
}

/** One level as text: "» L3  ■ ■ ■   x3.27". `level` is 0-based. */
export function levelText(st, level, over = false) {
    const here = !over && level === st.p.length;
    const doors = Array.from({ length: DOORS }, (_, d) => glyph(st, level, d, over)).join(" ");
    const col = level < st.p.length ? "§a" : here ? "§e" : "§7";
    return `${here ? "§e» " : "§7   "}${col}L${level + 1}  ${doors}   ${col}${fmtX(multOf(st, level + 1))}`;
}

/** The tower, top level first. */
export function towerText(st, over = false) {
    return Array.from({ length: LEVELS }, (_, i) => levelText(st, LEVELS - 1 - i, over)).join("\n");
}

function status(st, bet) {
    const level = st.p.length;
    const df = DIFFS[st.d];
    const mult = multOf(st);
    const lines = [
        `§7Bet: §f${fmtMoney(bet)}   ${df.color}${df.name}`,
        `§7Level: §f${level}§7/${LEVELS}   §7Now: §e${fmtX(mult)}`,
        level ? `§7Cash out: §a${fmtMoney(floorMoney(bet * mult))}` : "§7Pick a door to climb to level 1.",
    ];
    if (level < LEVELS) {
        const next = multOf(st, level + 1);
        const safe = Math.round(safeChance(st.d) * 1000) / 10;
        lines.push(`§7Level ${level + 1}: §e${fmtX(next)} §7(§a${fmtMoney(floorMoney(bet * next))}§7)`, `§7Safe chance: §a${safe}%`);
    }
    return lines;
}

export function openTower(player, back) {
    return activeGame(player, ID) !== undefined ? towerScreen(player, back) : setupScreen(player, back);
}

async function setupScreen(player, back, note) {
    const c = gameCfg(ID);
    const rtp = rtpOf(ID);
    const last = lastBet(player, ID);
    const d = lastDiff.get(player.id);
    const chosen = await menu(player, {
        title: casinoTitle("grid3", "§lTower"),
        body: [
            note && `§e${note}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}   §7Bets: §f${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}`,
            HOW,
            [
                "§fPick a difficulty:",
                ...DIFF_IDS.map((id) => `${DIFFS[id].color}${DIFFS[id].name}§7: ${DIFFS[id].say}, top §e${fmtX(towerMult(id, LEVELS, rtp))}`),
            ].join("\n"),
        ]
            .filter(Boolean)
            .join("\n\n"),
        buttons: [
            last && d && { text: `§a§lAgain§r\n§7${chipMoney(last)}, ${DIFFS[d].name}`, icon: ICON.again, diff: d, amount: last },
            ...DIFF_IDS.map((id) => ({
                text: `${DIFFS[id].color}§l${DIFFS[id].name}\n§7top ${fmtXs(towerMult(id, LEVELS, rtp))}`,
                icon: ICON[id],
                diff: id,
            })),
        ],
        back,
        closeText: back ? undefined : "Close",
    });
    if (!chosen?.diff) return undefined;
    return playRound(player, chosen.diff, back, chosen.amount);
}

/** Bet (or reuse `amount` for Play again), start the round, then the tower. */
async function playRound(player, diff, back, amount) {
    let bet = amount;
    let note;
    for (;;) {
        if (bet === undefined) {
            bet = await askBet(player, ID, () => setupScreen(player, back), note);
            if (bet === undefined) return undefined;
        }
        const res = startTower(player, diff, bet);
        if (res.ok) {
            lastDiff.set(player.id, diff);
            return towerScreen(player, back);
        }
        if (activeGame(player, ID) !== undefined) return towerScreen(player, back); // one already running
        const closed = gameClosed(ID);
        if (closed) {
            err(player, closed);
            return back?.();
        }
        note = res.error;
        bet = undefined;
    }
}

async function towerScreen(player, back) {
    for (;;) {
        const st = activeGame(player, ID);
        if (st === undefined) return setupScreen(player, back, "That round is over - it was finished while it sat idle.");
        if (!valid(st)) {
            const refunded = refundBet(player, ID);
            err(player, `That Tower round could not be read, so your bet of ${fmtMoney(refunded)} was refunded.`);
            return setupScreen(player, back);
        }
        const bet = betOf(player);
        const level = st.p.length;
        const mult = multOf(st);
        const next = fmtXs(multOf(st, level + 1));
        const chosen = await menu(player, {
            title: casinoTitle("grid3", `§lTower - Level ${Math.min(level + 1, LEVELS)}`),
            body: [...status(st, bet), "", towerText(st), "", HOW, "§7Closing this keeps the round open for later."].join("\n"),
            buttons: [
                ...DOOR_NAMES.map((name, d) => ({ text: `§f§l${name}\n§7${next}`, icon: ICON[st.d], door: d })),
                level > 0
                    ? { text: `§a§lCash Out\n§a${chipMoney(floorMoney(bet * mult))}`, icon: ICON.cash, cash: true }
                    : { text: "§7Cash Out\n§7climb first", icon: ICON.cash, cash: true },
            ],
            back,
            closeText: back ? undefined : "Close",
        });
        if (!chosen || chosen.run || (chosen.door === undefined && !chosen.cash)) return undefined; // closed or Back: the round waits
        const res = chosen.cash ? cashOutTower(player, st.id) : pickDoor(player, chosen.door, st.id);
        if (res.kind === "safe") sound(player, "random.orb");
        else if (res.kind === "fall" || res.kind === "top" || res.kind === "cashed") return resultScreen(player, res, back);
        // stale, none (Cash Out before level 1) or gone: draw the tower as it is now
    }
}

async function resultScreen(player, res, back) {
    const st = res.state;
    const s = res.settled ?? {};
    const df = DIFFS[st.d];
    const fell = res.kind === "fall";
    sound(player, fell ? "damage.fallbig" : "random.levelup");
    const won = `§7${fmtX(res.mult)} paid §a${fmtMoney(s.payout ?? 0)}§7 (${(s.profit ?? 0) >= 0 ? "§a+" : "§c-"}${fmtMoney(Math.abs(s.profit ?? 0))}§7).`;
    const head = fell
        ? `§c§lYou fell!§r §7A trap behind the ${DOOR_NAMES[st.hit].toLowerCase()} door on level §f${st.p.length + 1}§7. You lost §c${fmtMoney(s.bet ?? 0)}§7.`
        : `§a§l${res.kind === "top" ? "Top of the tower!" : "Cashed out!"}§r ${won}`;
    const [again, change, lobby] = replayButtons(
        player,
        back,
        s.bet,
        () => playRound(player, st.d, back, s.bet),
        () => playRound(player, st.d, back),
        fmtMoney(s.bet ?? 0),
    );
    await menu(player, {
        title: casinoTitle("grid3", "§lTower"),
        body: [
            head,
            `§7Climbed: §f${st.p.length}§7/${LEVELS} on ${df.color}${df.name}`,
            "",
            towerText(st, true),
            "",
            `§7Balance: §a${fmtMoney(getMoney(player))}`,
        ].join("\n"),
        buttons: [again, change, { text: "§lNew game\n§7difficulty", icon: ICON.game, run: () => setupScreen(player, back) }, lobby],
        back,
        closeText: back ? undefined : "Close",
    });
    return undefined; // every button ran its own screen
}

registerGame({
    id: ID,
    name: "Tower",
    icon: ICON.game,
    blurb: "climb 8 levels of doors",
    order: 20,
    open: openTower,
    resolve,
});

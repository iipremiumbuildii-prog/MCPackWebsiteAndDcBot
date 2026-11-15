// casino/dice.js - Dice for in-game money (never real money). The roll is a number from 0.00 to 99.99:
// 10,000 values, all equally likely. The player picks a target from 2 to 98 and rolls Under it (wins
// below the target) or Over it (wins above it); a roll of exactly the target loses both ways. A win
// pays bet x RTP / win chance, stake included, so every target on either side returns the game's RTP
// (Casino Settings, 97% by default) on average:
//   Under T   wins on 0.00 .. T-0.01    chance T%           Under 50: 50%     pays 1.94x   (at 97%)
//   Over T    wins on T+0.01 .. 99.99   chance (99.99-T)%   Over 50: 49.99%   pays 1.9403x
// A pick whose win would pay back no more than the bet (Under 97/98 and Over 2 at 97%) is refused.
// scenario.casino_dice checks the RTP exactly over all 10,000 rolls and by seeded 200k-round runs.
//
// Money moves ONLY through ./core.js (takeBet / settle). A round is saved (saveActive) as soon as its
// bet is taken and again with its roll before it is paid, so a round that is ever cut off in between
// is finished - with the same roll - when Dice opens again, or by resolve() after the casino's idle
// timeout. The player's last target and bet are remembered (sg:dice_pick): Roll is one tap.
import { getPlayerData, setPlayerData } from "../core/db.js";
import { fmtMoney, getMoney } from "../core/money.js";
import { err, info, menu, modal, sound } from "../core/ui.js";
import { floorMoney, roundMoney } from "../core/util.js";
import { activeGame, askBet, chipMoney, casinoCfg, now, refundBet, registerGame, replayButtons, rngInt, roundOf, rtpOf, saveActive, settle, takeBet } from "./core.js";
import { casinoTitle } from "./look.js";

export const DICE_ID = "dice";
const ID = DICE_ID;
export const ROLLS = 10000; // the roll in hundredths: 0 = 0.00 .. 9999 = 99.99
export const TARGET_MIN = 2;
export const TARGET_MAX = 98;
export const SIDES = { under: "Under", over: "Over" };
const PRESETS = [10, 25, 50, 75, 90];
const PICK_KEY = "dice_pick";
const ICON = {
    game: "textures/ui/random_dice",
    under: "textures/ui/arrow_down",
    over: "textures/ui/up_arrow",
    bet: "textures/items/gold_ingot",
    target: "textures/blocks/target_top",
    exact: "textures/ui/book_edit_default",
    rules: "textures/items/book_normal",
};
const HOW = "§7How to play: §fpick a target, then roll Under or Over it. The roll is 0.00 - 99.99.";

// --- the rules (pure) ----------------------------------------------------------------------------
/** A side and target the table takes: "under" | "over" and a whole number 2 - 98. */
export function validPick(side, target) {
    return (side === "under" || side === "over") && Number.isInteger(target) && target >= TARGET_MIN && target <= TARGET_MAX;
}

/** How many of the 10,000 rolls win: Under T -> T x 100, Over T -> 9,999 - T x 100. */
export function winCount(side, target) {
    return side === "under" ? target * 100 : ROLLS - 1 - target * 100;
}

/** Win chance in percent: Under 50 -> 50, Over 50 -> 49.99. */
export function winChance(side, target) {
    return winCount(side, target) / 100;
}

/** What a win pays back per $1 bet, stake included: RTP (a fraction, 0.97) / win chance. */
export function diceMult(side, target, rtp) {
    return (rtp * ROLLS) / winCount(side, target);
}

/** A pick is offered only when its win pays back more than the bet. */
export function playable(side, target, rtp) {
    return validPick(side, target) && diceMult(side, target, rtp) > 1;
}

/** Does `roll` (0 - 9999) win? Under: below the target. Over: above it. Equal: neither. */
export function isWin(side, target, roll) {
    const at = target * 100;
    return side === "under" ? roll < at : roll > at;
}

/** Everything a round pays back (0 = lost), floored to the cent. */
export function payoutOf(bet, side, target, rtp, roll) {
    return isWin(side, target, roll) ? floorMoney(bet * diceMult(side, target, rtp)) : 0;
}

/** One roll through the casino's single random helper: 0 - 9999, read as 0.00 - 99.99. */
export function rollDice() {
    return rngInt(ROLLS);
}

export const fmtRoll = (roll) => (roll / 100).toFixed(2);

/** "1.94x", "1.9403x", "97x" - rounded DOWN to `places` decimals: a win never pays less than shown. */
export function fmtX(mult, places = 4) {
    const f = 10 ** places;
    const v = Math.floor(Number(mult) * f + 1e-7) / f;
    return Number.isFinite(v) ? `${v.toFixed(places).replace(/\.?0+$/, "")}x` : "0x";
}

const pickName = (side, target) => `${SIDES[side] ?? "?"} ${target}`;
const pct = (rtp) => `${Math.round(rtp * 10000) / 100}%`;

// --- rounds (money through core.js only) -----------------------------------------------------------
// state = { v: 1, id, side, target, bet, rtp (a fraction, fixed when the bet is taken), roll? (0 - 9999) }
function validState(s) {
    return (
        !!s &&
        typeof s === "object" &&
        validPick(s.side, s.target) &&
        Number(s.bet) > 0 &&
        Number(s.rtp) > 0 &&
        Number(s.rtp) <= 1 &&
        (s.roll === undefined || (Number.isInteger(s.roll) && s.roll >= 0 && s.roll < ROLLS))
    );
}

let serial = 0;
const newId = () => `${now().toString(36)}.${(++serial).toString(36)}`;

/** Roll (unless the round already has its roll), keep the roll, then pay. -> result (see playRound) */
function finishRound(player, st) {
    const s = { ...st };
    if (s.roll === undefined) {
        s.roll = rollDice();
        saveActive(player, ID, s); // kept before any money moves: a round cut off here keeps this roll
    }
    const bet = roundOf(player, ID)?.bet ?? s.bet;
    const pay = payoutOf(bet, s.side, s.target, s.rtp, s.roll);
    const res = settle(player, ID, bet, pay, `${pickName(s.side, s.target)}: rolled ${fmtRoll(s.roll)}`);
    if (!res.ok) return { ok: false, error: res.error, state: s };
    const win = isWin(s.side, s.target, s.roll);
    return { ok: true, state: s, win, mult: diceMult(s.side, s.target, s.rtp), bet: res.bet, pay: res.payout, balance: res.balance };
}

/** Finish an open round; one that cannot be read is refunded. */
function finishOpen(player, st) {
    if (validState(st)) return finishRound(player, st);
    const back = refundBet(player, ID);
    return { ok: false, error: `Your Dice round could not be read, so your ${fmtMoney(back)} bet was refunded.` };
}

/**
 * Bet `amount` on `side` of `target` and roll: the stake is taken, the round saved, rolled, saved with
 * its roll, then paid. -> { ok, error?, state?, win?, mult?, bet?, pay?, balance?, resumed? }
 * A round of this player's that is still open is finished instead (its result, resumed: true).
 */
export function playRound(player, side, target, amount) {
    if (!validPick(side, target)) return { ok: false, error: `Pick Under or Over and a target of ${TARGET_MIN} - ${TARGET_MAX}.` };
    const open = activeGame(player, ID);
    if (open !== undefined) return { ...finishOpen(player, open), resumed: true };
    const rtp = rtpOf(ID);
    if (!playable(side, target, rtp)) {
        return { ok: false, error: `${pickName(side, target)} would pay back no more than your bet (${fmtX(diceMult(side, target, rtp))}). Pick a lower win chance.` };
    }
    if (roundOf(player, ID)) refundBet(player, ID); // a stake whose round never saved goes back first
    const r = takeBet(player, ID, amount);
    if (!r.ok) return { ok: false, error: r.error };
    const state = { v: 1, id: newId(), side, target, bet: r.amount, rtp };
    if (!saveActive(player, ID, state)) {
        refundBet(player, ID);
        return { ok: false, error: "That roll could not be saved - your bet was refunded." };
    }
    return finishRound(player, state);
}

/** Idle timeout (or a round cut off): rolled - or its saved roll used - and paid as usual. */
function resolveDice(player, state) {
    if (!validState(state)) return undefined; // left open: core refunds the bet
    const out = finishRound(player, state);
    if (out.ok) {
        const how = out.pay > 0 ? `paid ${fmtMoney(out.pay)}` : `lost ${fmtMoney(out.bet)}`;
        info(player, `Dice: rolled ${fmtRoll(out.state.roll)} on ${pickName(state.side, state.target)} - ${how}.`);
    }
    return out;
}

// --- the player's table: last target and bet -------------------------------------------------------
/** { target, bet } - target 50 and no bet until the player picks them. */
export function pickOf(player) {
    const d = getPlayerData(player, PICK_KEY, undefined);
    const o = d && typeof d === "object" ? d : {};
    return { target: validPick("under", o.target) ? o.target : 50, bet: Number(o.bet) > 0 ? roundMoney(Number(o.bet)) : undefined };
}

function setPick(player, patch) {
    try {
        setPlayerData(player, PICK_KEY, { ...pickOf(player), ...patch });
    } catch {
        // remembering the table is a convenience; the round itself never depends on it
    }
}

/// --- screens -----------------------------------------------------------------------------------------
// The table (casino/look.js "table"): the target and a 0 - 100 bar big in the middle, Roll Under /
// Roll Over as the action row. The result shows the roll on that bar; Play again is one tap.
const closeOf = (back) => (back ? undefined : "Close");
const BAR = 25; // cells of the 0 - 100 bar

/** The 0 - 100 bar: the winning side green, the losing side red, the roll (if any) as a white O. */
function bar(side, target, roll) {
    const at = roll === undefined ? -1 : Math.min(BAR - 1, Math.floor((roll / ROLLS) * BAR));
    let out = "";
    for (let i = 0; i < BAR; i++) {
        const mid = ((i + 0.5) / BAR) * 100;
        out += i === at ? "§f§lO§r" : `${(side === "under" ? mid < target : mid > target) ? "§a" : "§c"}=`;
    }
    return `§70 ${out} §7100`;
}

function openDice(player, back) {
    const st = activeGame(player, ID);
    if (st === undefined) return tableScreen(player, back);
    const out = finishOpen(player, st);
    if (!out.ok) {
        err(player, out.error);
        return tableScreen(player, back);
    }
    return resultScreen(player, back, out, true);
}

/** One side on the table: win chance, multiplier and (with a bet) the potential payout. */
function sideLine(side, target, rtp, bet) {
    const m = diceMult(side, target, rtp);
    const head = `§f${pickName(side, target)}§7: ${winChance(side, target)}% chance, `;
    if (!playable(side, target, rtp)) return `${head}§c${fmtX(m)} - not offered`;
    return `${head}§f${fmtX(m)}${bet ? `§7 = §a${fmtMoney(floorMoney(bet * m))}` : ""}`;
}

function tableScreen(player, back, note) {
    const { target, bet } = pickOf(player);
    const rtp = rtpOf(ID);
    const sideButton = (side) => ({
        text: `§lRoll ${pickName(side, target)}§r\n${playable(side, target, rtp) ? `§7${winChance(side, target)}%, pays ${fmtX(diceMult(side, target, rtp), 2)}` : "§cpays less than the bet"}`,
        icon: ICON[side],
        run: () => rollScreen(player, back, side, target),
    });
    return menu(player, {
        title: casinoTitle("table", "§lDice"),
        body: [
            note && `§c${note}`,
            `§7Target: §e§l${target}§r`,
            bar("under", target),
            `§7Bet: §f${bet ? fmtMoney(bet) : "you pick it when you roll"}   §7Balance: §a${fmtMoney(getMoney(player))}`,
            sideLine("under", target, rtp, bet),
            sideLine("over", target, rtp, bet),
            HOW,
        ]
            .filter(Boolean)
            .join("\n"),
        buttons: [
            sideButton("under"),
            sideButton("over"),
            { text: `Change bet\n§7${bet ? `now ${chipMoney(bet)}` : "pick an amount"}`, icon: ICON.bet, run: () => changeBet(player, back) },
            { text: `Change target\n§7now ${target} (${TARGET_MIN} - ${TARGET_MAX})`, icon: ICON.target, run: () => targetScreen(player, back) },
            { text: "How to play\n§7rules and payouts", icon: ICON.rules, run: () => rulesScreen(player, () => tableScreen(player, back)) },
        ],
        back,
        closeText: closeOf(back),
    });
}

/** Roll `side` of `target` with `amount`, else the remembered bet, else (the first time) the chips. */
async function rollScreen(player, back, side, target, amount) {
    let bet = amount ?? pickOf(player).bet;
    if (bet === undefined) {
        bet = await askBet(player, ID, () => tableScreen(player, back));
        if (bet === undefined) return undefined;
    }
    setPick(player, { target, bet });
    const out = /** @type {any} */ (playRound(player, side, target, bet));
    if (!out.ok) return tableScreen(player, back, out.error);
    sound(player, out.pay > out.bet ? "random.levelup" : "note.bass");
    return resultScreen(player, back, out, out.resumed);
}

/** From the table: a chip sets the bet (no side picked yet). From a result: it rolls that pick at once. */
async function changeBet(player, back, side, target) {
    const bet = await askBet(player, ID, () => tableScreen(player, back));
    if (bet === undefined) return undefined;
    if (side) return rollScreen(player, back, side, target, bet);
    setPick(player, { bet });
    return tableScreen(player, back);
}

function targetScreen(player, back) {
    const { target } = pickOf(player);
    const rtp = rtpOf(ID);
    const toTable = () => tableScreen(player, back);
    return menu(player, {
        title: casinoTitle("grid3", "§lDice - Target"),
        body: [
            `§7Target now: §e${target}`,
            "§7Under wins below the target, Over above it. A low target makes Under a long shot that pays big; a high one does the same for Over.",
        ].join("\n"),
        buttons: [
            ...PRESETS.map((t) => ({
                text: `${t === target ? "§a" : ""}§lTarget ${t}§r\n§7U ${fmtX(diceMult("under", t, rtp), 2)}, O ${fmtX(diceMult("over", t, rtp), 2)}`,
                icon: ICON.target,
                run: () => {
                    setPick(player, { target: t });
                    return toTable();
                },
            })),
            { text: `§e§lExact§r\n§7${TARGET_MIN} - ${TARGET_MAX}`, icon: ICON.exact, run: () => exactTarget(player, back) },
        ],
        back: toTable,
    });
}

async function exactTarget(player, back) {
    const res = await modal(player, {
        title: "Dice target",
        fields: [{ key: "target", type: "slider", label: `Target (${TARGET_MIN} - ${TARGET_MAX})`, min: TARGET_MIN, max: TARGET_MAX, value: pickOf(player).target }],
    });
    if (!res) return targetScreen(player, back);
    const t = Math.round(Number(res.target));
    if (validPick("under", t)) setPick(player, { target: t });
    return tableScreen(player, back);
}

function resultScreen(player, back, out, resumed) {
    const s = out.state;
    const name = pickName(s.side, s.target);
    const roll = fmtRoll(s.roll);
    const profit = roundMoney(out.pay - out.bet);
    return menu(player, {
        title: casinoTitle("table", "§lDice"),
        body: [
            resumed && "§eYour last roll was still open - this is how it ended.",
            `§7Roll: ${out.win ? "§a" : "§c"}§l${roll}§r   §7Target: §e${name}`,
            bar(s.side, s.target, s.roll),
            out.win ? `§a§l${roll} is ${s.side} ${s.target} - you win!` : `§c§l${roll} is not ${s.side} ${s.target} - you lose.`,
            `§7Bet: §f${fmtMoney(out.bet)}§7 on §f${name}   §7Multiplier: §f${fmtX(out.mult)}§7 (${winChance(s.side, s.target)}% chance)`,
            out.pay > 0 ? `§7Paid: §a${fmtMoney(out.pay)}§7 (${profit >= 0 ? "+" : "-"}${fmtMoney(Math.abs(profit))})` : `§7Lost: §c${fmtMoney(out.bet)}`,
            `§7Balance: §a${fmtMoney(getMoney(player))}`,
        ]
            .filter(Boolean)
            .join("\n"),
        buttons: [
            ...replayButtons(
                player,
                back,
                out.bet,
                () => rollScreen(player, back, s.side, s.target, out.bet),
                () => changeBet(player, back, s.side, s.target),
                `${name}, ${fmtMoney(out.bet)}`,
            ),
            { text: "Side or target\n§7back to the table", icon: ICON.game, run: () => tableScreen(player, back) },
        ],
    });
}

function rulesScreen(player, back) {
    const rtp = rtpOf(ID);
    const ex = (side, t) => `§f${pickName(side, t)}§7 ${winChance(side, t)}% pays §f${fmtX(diceMult(side, t, rtp))}`;
    return menu(player, {
        title: casinoTitle("table", "§lDice rules"),
        body: [
            "§7Every bet is in-game money.",
            "§fThe roll: §7a number from 0.00 to 99.99. All 10,000 values are equally likely.",
            `§fTarget: §7any whole number from ${TARGET_MIN} to ${TARGET_MAX}.`,
            "§fRoll Under: §7wins when the roll is below the target. Win chance: the target, in %.",
            "§fRoll Over: §7wins when the roll is above the target. Win chance: 99.99 minus the target, in %.",
            "§7A roll of exactly the target loses both ways.",
            `§fA win pays: §7your bet x RTP / win chance, your bet included (RTP ${pct(rtp)}).`,
            `§7${ex("under", 50)}§7, ${ex("over", 50)}§7, ${ex("under", 10)}§7, ${ex("over", 90)}`,
            "§7A pick whose win would pay back no more than your bet is not offered.",
            `§7The roll is paid the moment it lands. A roll that is ever cut off is finished with the same roll when you open Dice again, or after ${casinoCfg().timeoutMin} minutes.`,
        ].join("\n"),
        buttons: [],
        back,
    });
}

registerGame({
    id: ID,
    name: "Dice",
    icon: ICON.game,
    blurb: "roll under or over",
    open: openDice,
    resolve: resolveDice,
});

// social/bank.js — a balance separate from the wallet, so it is not touched by the death-loss %,
// plus bank interest.
// Cross-module contract: getBank(player). hud(player) -> { bank, interest, interesttime }.
//
// hud/values.js imports this file very early in main.js's import graph, so it imports core/ files
// only and does nothing at top level beyond declaring things: the timers start in initBank().
import { world } from "@minecraft/server";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { addMoney, fmtMoney, getMoney, MAX_MONEY, takeMoney, withMoneyReason } from "../core/money.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { duration, floorMoney, moneyNum, parseAmount, roundMoney } from "../core/util.js";

// Like core/money.js's wallet balance, this is a raw number in the player's own dynamic
// properties - not the small-JSON helper in core/db.js, and not capped by the scoreboard.
const BANK = "sg:bank";

export function getBank(player) {
    const v = player.getDynamicProperty(BANK);
    return typeof v === "number" && Number.isFinite(v) ? Math.min(MAX_MONEY, Math.max(0, roundMoney(v))) : 0; // cents allowed
}

// --- change hook ---------------------------------------------------------------------------------
// Bank money never passes through core/money.js's setMoney(), so the economy audit (onMoneyChange)
// cannot see it. listener({ player, before, after, reason }) runs after every setBank() that changed
// the balance; reason is "interest" for interest, "deposit"/"withdraw", "admin", or undefined.
const bankListeners = [];

export function onBankChange(listener) {
    if (typeof listener === "function") bankListeners.push(listener);
}

function notifyBank(player, before, after, reason) {
    for (const fn of bankListeners) {
        try {
            fn({ player, before, after, reason });
        } catch (e) {
            warnThrottled("bank.onBankChange", e);
        }
    }
}

export function setBank(player, amount, reason) {
    if (typeof amount !== "number" || !Number.isFinite(amount)) {
        console.warn(`[SkyGen] refused to set ${player?.name}'s bank to ${amount}`);
        return getBank(player);
    }
    // Read the interest state BEFORE the write: a state created right now starts from the old
    // balance, so money put in during a player's very first interval counts from the next one.
    const st = stateOf(player);
    const before = getBank(player);
    const value = Math.min(MAX_MONEY, Math.max(0, roundMoney(amount)));
    player.setDynamicProperty(BANK, value);
    if (value < st.low) {
        st.low = value;
        saveState(player, st); // at once: a restart must never forget that the balance dipped
    }
    if (value !== before) notifyBank(player, before, value, reason);
    return value;
}

export function deposit(player, amount) {
    const n = roundMoney(amount);
    if (!(n > 0)) return { ok: false, error: "Enter a valid amount." };
    if (getBank(player) + n > MAX_MONEY) return { ok: false, error: "The bank cannot hold that much." };
    if (!withMoneyReason("bank deposit", () => takeMoney(player, n))) return { ok: false, error: "You do not have that much money." };
    setBank(player, getBank(player) + n, "deposit");
    return { ok: true };
}

export function withdraw(player, amount) {
    const n = roundMoney(amount);
    if (!(n > 0)) return { ok: false, error: "Enter a valid amount." };
    if (getBank(player) < n) return { ok: false, error: "You do not have that much in the bank." };
    setBank(player, getBank(player) - n, "withdraw");
    withMoneyReason("bank withdraw", () => addMoney(player, n, false));
    return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Interest
//
// Every `intMinutes` minutes a player spends ONLINE, the bank pays intRate % of the LOWEST bank
// balance they had since the last payout - if that lowest balance was at least intMin - capped at
// intMaxPay. The lowest balance is what makes it ungameable: money deposited a second before the
// payout was not there all interval, so it earns nothing until the next one; moving money out and
// back in drops the minimum. Offline time never counts, and nothing is paid while offline.
// ---------------------------------------------------------------------------------------------

// The first bank build stored { interestPercent, interestCap } in this document with a different
// meaning (a daily % and a balance cap). The new keys have new names, so an old world's saved cap of
// 1,000,000 can never turn into a 1,000,000-per-payout cap; the old keys are simply ignored.
export const INTEREST_DEFAULTS = {
    intOn: true,
    intMin: 10000, // the lowest bank balance that earns anything
    intRate: 0.5, // percent per interval
    intMinutes: 30, // minutes online between payouts
    intMaxPay: 25000, // the most one payout can be
};
export const INTEREST_LIMITS = { minutes: [1, 1440], rate: [0.001, 100] };

const store = new Store("social_bank_settings", () => ({}));

export function interestSettings() {
    const s = { ...INTEREST_DEFAULTS };
    for (const k of Object.keys(INTEREST_DEFAULTS)) {
        const v = store.data[k];
        if (typeof v === typeof INTEREST_DEFAULTS[k] && (typeof v !== "number" || Number.isFinite(v))) s[k] = v;
    }
    return s;
}

export function setInterestSettings(patch) {
    for (const k of Object.keys(INTEREST_DEFAULTS)) if (k in patch) store.data[k] = patch[k];
    store.save();
}

function periodSeconds(s) {
    return Math.round(Math.min(INTEREST_LIMITS.minutes[1], Math.max(INTEREST_LIMITS.minutes[0], s.intMinutes)) * 60);
}

// What a payout on a lowest balance of `low` is worth under settings `s`.
export function interestFor(low, s = interestSettings()) {
    if (!s.intOn || !(low > 0) || low < s.intMin) return 0;
    return Math.max(0, Math.min(s.intMaxPay, floorMoney((low * s.intRate) / 100)));
}

// Per player: e = seconds online in the current interval, low = lowest bank balance since it began.
// Kept in memory while they are online and in their own dynamic properties ("sg:bank_int") across
// logouts and restarts - the progress survives a logout, but only online seconds ever add to it.
const STATE_KEY = "bank_int";
const states = new Map(); // player.id -> { e, low }

function validState(v) {
    return v && Number.isFinite(v.e) && v.e >= 0 && Number.isFinite(v.low) && v.low >= 0 ? { e: v.e, low: v.low } : undefined;
}

function stateOf(player) {
    let st = states.get(player.id);
    if (!st) {
        st = validState(getPlayerData(player, STATE_KEY, undefined)) ?? { e: 0, low: getBank(player) };
        states.set(player.id, st);
    }
    return st;
}

function saveState(player, st) {
    setPlayerData(player, STATE_KEY, { e: st.e, low: st.low });
}

/** /reset (social/reset.js): an empty bank and a fresh interest interval, as for a new player. */
export function resetBank(player) {
    setBank(player, 0, "reset");
    states.delete(player.id);
    setPlayerData(player, STATE_KEY, undefined);
}

function payInterest(player, st, s) {
    const amount = interestFor(st.low, s);
    let balance = getBank(player);
    if (amount > 0) {
        // Paid into the bank, never the wallet, and never through addMoney(): it is not "earned",
        // so it cannot push earning quests or achievements along.
        balance = setBank(player, balance + amount, "interest");
        info(player, `Bank interest: §a+${fmtMoney(amount)}`);
    }
    st.e = 0;
    st.low = balance; // the next interval starts from what is in the bank right now
    saveState(player, st);
    return amount;
}

const TICK_SECONDS = 1;

function interestTick() {
    const s = interestSettings();
    if (!s.intOn) return;
    const period = periodSeconds(s);
    for (const player of world.getAllPlayers()) {
        const st = stateOf(player);
        // Also catches a balance lowered by anything that wrote the property without setBank().
        const bank = getBank(player);
        if (bank < st.low) st.low = bank;
        st.e += TICK_SECONDS;
        if (st.e >= period) payInterest(player, st, s);
    }
}

function saveOnline() {
    for (const player of world.getAllPlayers()) {
        const st = states.get(player.id);
        if (st) saveState(player, st);
    }
}

// Screen / HUD view of one player's interest: { on, amount, low, left (seconds), s }.
export function interestPreview(player) {
    const s = interestSettings();
    const st = stateOf(player);
    const low = Math.min(st.low, getBank(player));
    return { on: s.intOn, amount: interestFor(low, s), low, left: Math.max(0, periodSeconds(s) - st.e), s };
}

export function initBank() {
    every(20 * TICK_SECONDS, "social.bank.interest", interestTick);
    every(1200, "social.bank.save", saveOnline); // the in-memory seconds, once a minute
    // Read-only context, but dynamic properties may be written here (core/stats.js does the same).
    world.beforeEvents.playerLeave.subscribe((ev) => {
        try {
            const st = states.get(ev.player.id);
            if (st) saveState(ev.player, st);
        } catch (e) {
            warnThrottled("social.bank.leave", e); // at most a minute of online seconds is lost
        }
        states.delete(ev.player.id);
    });
}

export function hud(player) {
    const p = interestPreview(player);
    return {
        bank: moneyNum(getBank(player)),
        interest: moneyNum(p.amount),
        interesttime: p.on ? duration(p.left) : "off",
    };
}

// ---------------------------------------------------------------------------------------------
// GUI
// ---------------------------------------------------------------------------------------------

function rateText(s) {
    return `${Number(s.intRate.toFixed(3))}%`;
}

function interestBody(player) {
    const p = interestPreview(player);
    if (!p.on) return "§7Interest: §8off";
    const s = p.s;
    const lines = [
        `§7Interest: §f${rateText(s)}§7 every §f${duration(periodSeconds(s))}§7 you are online, when you keep at least ` +
            `§f${fmtMoney(s.intMin)}§7 in the bank (at most §f${fmtMoney(s.intMaxPay)}§7 a payout).`,
    ];
    if (p.amount > 0) lines.push(`§7Next payout in §f${duration(p.left)}§7: §a+${fmtMoney(p.amount)}`);
    else lines.push(`§7Next payout in §f${duration(p.left)}§7: §8nothing yet - your lowest balance this time was ${fmtMoney(p.low)}.`);
    lines.push("§8It is paid on your LOWEST bank balance since the last payout, so money you put in now starts earning from the next one.");
    return lines.join("\n");
}

export function openBank(player, back) {
    return menu(player, {
        title: "Bank",
        body: `§7Wallet: §f${fmtMoney(getMoney(player))}\n§7Bank: §f${fmtMoney(getBank(player))}\n\n${interestBody(player)}`,
        buttons: [
            { text: "Deposit...", run: () => openDeposit(player, back) },
            {
                text: "§7Deposit All",
                run: () => {
                    const r = deposit(player, getMoney(player));
                    if (!r.ok) err(player, r.error);
                    else ok(player, "Deposited everything.");
                    return openBank(player, back);
                },
            },
            { text: "Withdraw...", run: () => openWithdraw(player, back) },
            {
                text: "§7Withdraw All",
                run: () => {
                    const r = withdraw(player, getBank(player));
                    if (!r.ok) err(player, r.error);
                    else ok(player, "Withdrew everything.");
                    return openBank(player, back);
                },
            },
        ],
        back,
    });
}

async function openDeposit(player, back) {
    const res = await modal(player, {
        title: "Deposit",
        fields: [{ key: "amount", type: "text", label: `Amount (wallet: ${fmtMoney(getMoney(player))})`, placeholder: "100" }],
    });
    if (!res) return openBank(player, back);
    const amount = parseAmount(res.amount);
    const r = deposit(player, amount);
    if (!r.ok) err(player, r.error);
    else ok(player, `Deposited ${fmtMoney(amount)}.`);
    return openBank(player, back);
}

async function openWithdraw(player, back) {
    const res = await modal(player, {
        title: "Withdraw",
        fields: [{ key: "amount", type: "text", label: `Amount (bank: ${fmtMoney(getBank(player))})`, placeholder: "100" }],
    });
    if (!res) return openBank(player, back);
    const amount = parseAmount(res.amount);
    const r = withdraw(player, amount);
    if (!r.ok) err(player, r.error);
    else ok(player, `Withdrew ${fmtMoney(amount)}.`);
    return openBank(player, back);
}

export const bankPlayerMenu = { text: "Bank", icon: "textures/items/emerald", group: "economy", open: openBank };

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

function adminRun(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

// "" / garbage -> NaN; a number within [lo, hi] otherwise.
function numberIn(text, lo, hi, parse = parseAmount) {
    const v = parse(text);
    return Number.isFinite(v) && v >= lo && v <= hi ? v : NaN;
}

async function openInterestSettings(player, back) {
    const s = interestSettings();
    const [mLo, mHi] = INTEREST_LIMITS.minutes;
    const res = await modal(player, {
        title: "Bank Interest",
        fields: [
            { key: "on", type: "toggle", label: "Pay bank interest", value: s.intOn },
            { key: "min", type: "text", label: "Minimum bank balance that earns interest", value: String(s.intMin) },
            { key: "rate", type: "text", label: "Interest % per payout (0.5 = half a percent)", value: String(s.intRate) },
            { key: "minutes", type: "text", label: `Minutes ONLINE between payouts (${mLo}-${mHi})`, value: String(s.intMinutes) },
            { key: "max", type: "text", label: "Most one payout can be", value: String(s.intMaxPay) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const min = numberIn(res.min, 0, MAX_MONEY);
    const rate = numberIn(res.rate, INTEREST_LIMITS.rate[0], INTEREST_LIMITS.rate[1], Number);
    const minutes = numberIn(res.minutes, mLo, mHi, (t) => Math.floor(Number(t)));
    const max = numberIn(res.max, 1, MAX_MONEY);
    const bad = [
        Number.isNaN(min) && "the minimum balance",
        Number.isNaN(rate) && `the interest % (above 0, at most ${INTEREST_LIMITS.rate[1]})`,
        Number.isNaN(minutes) && `the minutes (${mLo}-${mHi})`,
        Number.isNaN(max) && "the most per payout (at least 1)",
    ].filter(Boolean);
    if (bad.length) {
        err(player, `Nothing saved - check ${bad.join(", ")}.`);
        return back();
    }
    setInterestSettings({ intOn: !!res.on, intMin: min, intRate: rate, intMinutes: minutes, intMaxPay: max });
    ok(player, res.on ? `Bank interest: ${rate}% every ${minutes}m online, from ${fmtMoney(min)}, at most ${fmtMoney(max)}.` : "Bank interest is off.");
    return back();
}

function pickPlayerForBank(player, back) {
    const online = world.getAllPlayers();
    if (!online.length) return err(player, "No players online.");
    return menu(player, {
        title: "Set Player Bank Balance",
        buttons: online.map((p) => ({ text: `${p.name} (${fmtMoney(getBank(p))})`, run: adminRun(player, () => setPlayerBank(player, p, back)) })),
        back,
    });
}

async function setPlayerBank(player, target, back) {
    const res = await modal(player, { title: `${target.name}'s Bank`, fields: [{ key: "amount", type: "text", label: "New balance", value: String(getBank(target)) }] });
    if (!res) return pickPlayerForBank(player, back);
    if (!requireAdmin(player)) return undefined;
    const amount = parseAmount(res.amount);
    if (!Number.isFinite(amount) || amount < 0 || amount > MAX_MONEY) {
        err(player, "Balance must be a number.");
        return pickPlayerForBank(player, back);
    }
    if (!target.isValid) {
        err(player, "That player left.");
        return pickPlayerForBank(player, back);
    }
    setBank(target, amount, "admin");
    ok(player, `${target.name}'s bank balance is now ${fmtMoney(amount)}.`);
    return pickPlayerForBank(player, back);
}

export function openBankAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const self = () => openBankAdmin(player, back);
    const s = interestSettings();
    // "0.5% / 30m 0s, $10,000+": the rate, how often, and the lowest balance that earns it
    const summary = s.intOn ? `${rateText(s)} / ${duration(periodSeconds(s))}, ${fmtMoney(s.intMin)}+` : "off";
    return menu(player, {
        title: "Bank",
        buttons: [
            { text: `Interest Settings\n§8${summary}`, run: adminRun(player, () => openInterestSettings(player, self)) },
            { text: "Set a Player's Balance", run: adminRun(player, () => pickPlayerForBank(player, self)) },
        ],
        back,
    });
}
export const bankAdminMenu = { text: "Bank", icon: "textures/items/emerald", open: openBankAdmin };

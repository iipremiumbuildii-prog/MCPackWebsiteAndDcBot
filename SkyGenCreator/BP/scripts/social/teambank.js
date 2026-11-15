// social/teambank.js - a shared bank per team, with simple (NEVER compounding) daily interest.
// The screens are in teambank_menu.js; /team bank|deposit|withdraw is in commands.js.
//
// The rules (the owner's words: "if you have more than 10k in your team bank there is a 3% interest
// you get every day, not exponential, if the player puts in 10k then they get interest on the 10k
// not the money they get after it the next day"):
//  - Any member may DEPOSIT. Only the team owner may WITHDRAW, unless the owner switches on
//    "members may withdraw" for their team. Teams have no officer rank, and owner-only by default
//    stops a freshly invited member from emptying the bank and leaving.
//  - PRINCIPAL = what members actually put in. Interest is paid into the bank but never becomes
//    principal, so $10,000 deposited pays $300 every day - day after day - never 3% of $10,300.
//  - A WITHDRAWAL takes earned interest first and only then principal (principal = min(principal,
//    what is left)). Taking your interest out never lowers what you earn tomorrow.
//  - The threshold is checked on the PRINCIPAL, and it is "at least": exactly $10,000 deposited
//    earns (the owner's own example); interest can never lift a team over the threshold.
//  - Paid ONCE a day at a fixed hour of the server clock (payoutHour, default 00:00 - the same clock
//    as the quest reset: a Realm runs on UTC). Offline teams earn too. If the world was not running
//    at payout time (a Realm that sleeps, a restart), the missed days are paid when it next runs,
//    at most CATCH_UP_DAYS of them, on the principal as it stood - every deposit and withdrawal
//    first settles what was due, so a deposit made after a missed payout never earns that payout.
//    Money deposited any time before a payout earns that payout.
//  - DISBAND: the whole balance goes to the team owner - the one person who could have withdrawn
//    it all anyway. An owner who is offline (an admin disbanded the team) gets it on their next join.
//  - A member who leaves or is kicked leaves their deposits in the team bank.
// Money safety: the Store is changed and FLUSHED before any wallet is paid (withdraw, disband,
// owed), and a deposit is written the same tick the wallet was charged - a restart can never pay
// the same money twice. Amounts are in cents (core/money.js).
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { addMoney, fmtMoney, MAX_MONEY, takeMoney, withMoneyReason } from "../core/money.js";
import { info } from "../core/ui.js";
import { floorMoney, roundMoney } from "../core/util.js";
import { dayStart, now } from "../quests/clock.js";
import { getTeamById, onTeamChange, teamIdOf } from "./teams.js";

export const TEAM_BANK_DEFAULTS = {
    tbOn: true,
    tbThreshold: 10000, // principal needed to earn anything (at least this much)
    tbRate: 3, // percent of the principal per day
    tbHour: 0, // payout hour, server clock
};
export const TEAM_BANK_LIMITS = { rate: [0.01, 100], hour: [0, 23] };
export const CATCH_UP_DAYS = 7;
const LOG_MAX = 10;

const settingsStore = new Store("social_teambank_settings", () => ({}));
// banks: { [teamId]: { bal, p (principal), last (ms of the payout this bank is settled up to), open, log } }
// owed:  { [playerId]: { n: name, m: money } } - disband payouts to an owner who was offline
const store = new Store("social_teambank", () => ({ banks: {}, owed: {} }));

export function teamBankSettings() {
    const s = { ...TEAM_BANK_DEFAULTS };
    for (const k of Object.keys(TEAM_BANK_DEFAULTS)) {
        const v = settingsStore.data[k];
        if (typeof v === typeof TEAM_BANK_DEFAULTS[k] && (typeof v !== "number" || Number.isFinite(v))) s[k] = v;
    }
    s.tbHour = Math.min(23, Math.max(0, Math.floor(s.tbHour)));
    return s;
}

export function setTeamBankSettings(patch) {
    // Settle every bank first: days already due are paid under the rules that were in force.
    settleAll();
    for (const k of Object.keys(TEAM_BANK_DEFAULTS)) if (k in patch) settingsStore.data[k] = patch[k];
    settingsStore.flush();
}

// --- clock ----------------------------------------------------------------------------------------

/** The most recent payout moment at or before t. */
export function lastPayoutAt(t = now(), s = teamBankSettings()) {
    return dayStart(t, s.tbHour).getTime();
}

/** The first payout moment after t. */
export function nextPayoutAt(t = now(), s = teamBankSettings()) {
    const d = dayStart(t, s.tbHour);
    d.setDate(d.getDate() + 1);
    return d.getTime();
}

// How many payout moments fall in (from, to] - counted with calendar days, so a daylight-saving
// change never shifts the hour. Stops counting past `cap`.
function payoutsBetween(from, to, s, cap) {
    const end = dayStart(to, s.tbHour).getTime();
    const d = dayStart(from, s.tbHour);
    let n = 0;
    while (n < cap) {
        d.setDate(d.getDate() + 1);
        if (d.getTime() > end) break;
        n++;
    }
    return n;
}

/** One day's interest on `principal`: rate % of it when it is at least the threshold, else 0. */
export function dailyInterest(principal, s = teamBankSettings()) {
    if (!s.tbOn || !(principal > 0) || principal < s.tbThreshold) return 0;
    return Math.max(0, floorMoney((principal * s.tbRate) / 100) || 0); // down to the cent
}

// --- records --------------------------------------------------------------------------------------

function bankOf(teamId, create) {
    let b = store.data.banks[teamId];
    if (!b && create) {
        b = store.data.banks[teamId] = { bal: 0, p: 0, last: lastPayoutAt(), open: false, log: [] };
    }
    if (b) {
        // A hand-edited or damaged record must not poison arithmetic.
        b.bal = Math.min(MAX_MONEY, Math.max(0, roundMoney(b.bal) || 0));
        b.p = Math.min(b.bal, Math.max(0, roundMoney(b.p) || 0));
        if (!Number.isFinite(b.last)) b.last = lastPayoutAt();
        if (!Array.isArray(b.log)) b.log = [];
    }
    return b;
}

function addLog(b, who, kind, amount) {
    b.log.push([now(), String(who ?? "?").slice(0, 24), kind, amount]);
    if (b.log.length > LOG_MAX) b.log.splice(0, b.log.length - LOG_MAX);
}

// Pays every payout that fell due since this bank was last settled. Changes the record in memory
// only - the caller flushes. Returns what was paid.
function settle(b, t = now(), s = teamBankSettings()) {
    const end = lastPayoutAt(t, s);
    if (!(end > b.last)) return 0; // nothing due (or the clock went backwards: wait for it)
    const days = payoutsBetween(b.last, t, s, CATCH_UP_DAYS);
    b.last = end;
    const each = dailyInterest(b.p, s);
    if (!(days > 0 && each > 0)) return 0;
    const paid = Math.max(0, Math.min(roundMoney(each * days), roundMoney(MAX_MONEY - b.bal)));
    if (!(paid > 0)) return 0;
    b.bal = roundMoney(b.bal + paid);
    addLog(b, "Interest", "int", paid);
    return paid;
}

function onlineById(id) {
    return world.getAllPlayers().find((p) => p.id === id);
}

function tellMembers(teamId, text, exceptId) {
    const team = getTeamById(teamId);
    if (!team) return;
    for (const m of team.members) {
        if (m.id === exceptId) continue;
        const p = onlineById(m.id);
        if (p) info(p, text);
    }
}

/** Settle every team's bank (the periodic pass, world start, settings changes). Returns total paid. */
export function settleAll() {
    const s = teamBankSettings();
    const t = now();
    const paid = [];
    for (const [id, b] of Object.entries(store.data.banks)) {
        if (!getTeamById(id)) continue; // no team (a failed disband): kept as it is, never paid on
        const amount = settle(bankOf(id, false), t, s);
        if (amount > 0) paid.push([id, amount]);
    }
    if (paid.length) store.flush(); // on disk before anyone is told
    for (const [id, amount] of paid) {
        const b = store.data.banks[id];
        tellMembers(id, `Team bank interest: §a+${fmtMoney(amount)}§7 (${s.tbRate}% of the ${fmtMoney(b.p)} deposited).`);
    }
    return paid.reduce((sum, [, a]) => roundMoney(sum + a), 0);
}

// --- reading ----------------------------------------------------------------------------------------

/** Everything a screen needs about a team's bank. Settles first, so the numbers are current. */
export function teamBankView(teamId) {
    const s = teamBankSettings();
    const b = bankOf(teamId, false);
    if (b && settle(b, now(), s) > 0) store.flush();
    const bal = b?.bal ?? 0;
    const principal = b?.p ?? 0;
    return {
        bal,
        principal,
        earned: roundMoney(bal - principal),
        open: b?.open === true,
        next: nextPayoutAt(now(), s),
        amount: dailyInterest(principal, s),
        log: b ? b.log.slice() : [],
        s,
    };
}

export function teamBankBalance(teamId) {
    return teamBankView(teamId).bal;
}

/** May this player take money out of their team's bank? */
export function canWithdraw(player) {
    const team = getTeamById(teamIdOf(player.id));
    if (!team) return false;
    return team.ownerId === player.id || store.data.banks[team.id]?.open === true;
}

// --- actions: { ok, error } or { ok: true, amount, bal } ----------------------------------------------

const fail = (error) => ({ ok: false, error });

function myTeam(player) {
    const team = getTeamById(teamIdOf(player.id));
    return team ? team : undefined;
}

export function deposit(player, amount) {
    const team = myTeam(player);
    if (!team) return fail("You are not in a team.");
    const n = roundMoney(amount);
    if (!(n > 0)) return fail("Enter an amount of money above $0 (cents are fine: 12.50).");
    const b = bankOf(team.id, true);
    settle(b); // anything due is paid on the principal as it stood BEFORE this deposit
    if (b.bal + n > MAX_MONEY) {
        store.flush();
        return fail("The team bank cannot hold that much.");
    }
    if (!withMoneyReason("team bank deposit", () => takeMoney(player, n))) {
        store.flush();
        return fail("You do not have that much money.");
    }
    b.bal = roundMoney(b.bal + n);
    b.p = roundMoney(b.p + n);
    addLog(b, player.name, "dep", n);
    store.flush(); // the wallet was charged this tick: the deposit is on disk this tick too
    tellMembers(team.id, `${player.name} put ${fmtMoney(n)} in the team bank.`, player.id);
    return { ok: true, amount: n, bal: b.bal };
}

export function withdraw(player, amount) {
    const team = myTeam(player);
    if (!team) return fail("You are not in a team.");
    if (!canWithdraw(player)) return fail("Only the team owner can take money out (the owner can allow members to).");
    const n = roundMoney(amount);
    if (!(n > 0)) return fail("Enter an amount of money above $0 (cents are fine: 12.50).");
    const b = bankOf(team.id, true);
    settle(b);
    if (b.bal < n) {
        store.flush();
        return fail(`The team bank only has ${fmtMoney(b.bal)}.`);
    }
    b.bal = roundMoney(b.bal - n);
    b.p = Math.min(b.p, b.bal); // earned interest goes first, then principal
    addLog(b, player.name, "wd", n);
    store.flush(); // out of the bank ON DISK before the wallet goes up
    withMoneyReason("team bank withdraw", () => addMoney(player, n, false));
    tellMembers(team.id, `${player.name} took ${fmtMoney(n)} out of the team bank.`, player.id);
    return { ok: true, amount: n, bal: b.bal };
}

/** Owner only: let every member withdraw (true) or only the owner (false). */
export function setMembersMayWithdraw(player, open) {
    const team = myTeam(player);
    if (!team) return fail("You are not in a team.");
    if (team.ownerId !== player.id) return fail("Only the team owner can change who may withdraw.");
    const b = bankOf(team.id, true);
    b.open = open === true;
    store.flush();
    tellMembers(team.id, open ? "Every member can now take money out of the team bank." : "Only the owner can take money out of the team bank now.", player.id);
    return { ok: true, open: b.open };
}

// --- disband and owed payouts ------------------------------------------------------------------------

function payOwed(player) {
    const o = store.data.owed[player.id];
    if (!o) return 0;
    const m = roundMoney(o.m) || 0;
    delete store.data.owed[player.id];
    store.flush(); // gone from the Store before the wallet goes up
    if (m > 0) {
        withMoneyReason("team bank payout", () => addMoney(player, m, false));
        info(player, `§a${fmtMoney(m)}§7 from your disbanded team's bank was added to your balance.`);
    }
    return m;
}

function onDisband(team) {
    const b = store.data.banks[team.id];
    if (!b) return;
    const rec = bankOf(team.id, false);
    settle(rec); // interest already due still belongs to the team
    const amount = rec.bal;
    delete store.data.banks[team.id];
    const ownerId = team.ownerId;
    const ownerName = team.members.find((m) => m.id === ownerId)?.name ?? "?";
    if (!(amount > 0)) {
        store.flush();
        return;
    }
    const owner = onlineById(ownerId);
    if (owner) {
        store.flush();
        withMoneyReason("team bank payout", () => addMoney(owner, amount, false));
        info(owner, `The team bank's §a${fmtMoney(amount)}§7 was paid to you (the team was disbanded).`);
    } else {
        const o = (store.data.owed[ownerId] ??= { n: ownerName, m: 0 });
        o.n = ownerName;
        o.m = Math.min(MAX_MONEY, roundMoney((o.m || 0) + amount));
        store.flush();
    }
    for (const m of team.members) {
        if (m.id === ownerId) continue;
        const p = onlineById(m.id);
        if (p) info(p, `The team bank's ${fmtMoney(amount)} went to ${ownerName}, the team owner.`);
    }
}

/** { [playerId]: { n, m } } - disband money waiting for an offline owner (admin view, tests). */
export function owedPayouts() {
    return store.data.owed;
}

/** /reset (social/reset.js): disband money still waiting for this player is dropped with their money. */
export function forgetOwed(playerId) {
    if (!store.data.owed[playerId]) return false;
    delete store.data.owed[playerId];
    store.flush();
    return true;
}

// --- admin view ----------------------------------------------------------------------------------------

/** [{ id, name, tag, bal, principal }] for every team with money in its bank, richest first. */
export function allTeamBanks() {
    const out = [];
    for (const [id, b] of Object.entries(store.data.banks)) {
        const team = getTeamById(id);
        if (!team || !(b.bal > 0)) continue;
        out.push({ id, name: team.name, tag: team.tag, bal: b.bal, principal: b.p });
    }
    return out.sort((a, b) => b.bal - a.bal);
}

// --- start -----------------------------------------------------------------------------------------------

let started = false;

export function initTeamBank() {
    if (started) return;
    started = true;
    onTeamChange((ev) => {
        if (ev.type === "disband") onDisband(ev.team);
    });
    world.afterEvents.playerSpawn.subscribe((ev) => {
        try {
            if (ev.initialSpawn) payOwed(ev.player);
        } catch (e) {
            warnThrottled("social.teambank.join", e);
        }
    });
    settleAll(); // days missed while the world was not running are paid before anyone can act
    every(600, "social.teambank.interest", () => {
        settleAll();
        // An owner who was online through a script reload never gets an initialSpawn.
        const owed = store.data.owed;
        if (Object.keys(owed).length) for (const p of world.getAllPlayers()) if (owed[p.id]) payOwed(p);
    });
}

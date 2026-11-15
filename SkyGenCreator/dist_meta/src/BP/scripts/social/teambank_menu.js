// social/teambank_menu.js - the Team Bank screens: the members' bank (Teams > Team Bank, /team bank)
// and the admin settings (Admin > Teams > Team Bank). The rules live in teambank.js.
import { isAdmin, requireAdmin } from "../core/perm.js";
import { fmtMoney, getMoney, MAX_MONEY } from "../core/money.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { duration, parseAmount } from "../core/util.js";
import { clockText, now } from "../quests/clock.js";
import {
    allTeamBanks,
    canWithdraw,
    deposit,
    setMembersMayWithdraw,
    setTeamBankSettings,
    TEAM_BANK_LIMITS,
    teamBankSettings,
    teamBankView,
    withdraw,
} from "./teambank.js";
import { getTeamById, teamIdOf } from "./teams.js";

const pad2 = (n) => String(n).padStart(2, "0");

function hourText(h) {
    return `${pad2(h)}:00`;
}

function rulesText(s) {
    if (!s.tbOn) return "§7Interest: §coff on this server.";
    return (
        `§7Interest: §f${s.tbRate}%§7 of the money members PUT IN, every day at §f${hourText(s.tbHour)}§7 ` +
        `(server time), while at least §f${fmtMoney(s.tbThreshold)}§7 is deposited. ` +
        "Interest never earns interest, and taking money out uses up the interest first."
    );
}

function nextText(v) {
    const s = v.s;
    if (!s.tbOn) return "";
    const wait = duration(Math.max(0, Math.ceil((v.next - now()) / 1000)));
    if (v.amount > 0) return `§7Next payout in §f${wait}§7: §a+${fmtMoney(v.amount)}`;
    const short = Math.max(0, s.tbThreshold - v.principal);
    return `§7Next payout in §f${wait}§7: §7nothing - deposit ${fmtMoney(short)} more to reach ${fmtMoney(s.tbThreshold)}.`;
}

const KIND = { dep: "put in", wd: "took out", int: "" };

function logText(log) {
    if (!log.length) return "";
    const lines = log
        .slice(-5)
        .reverse()
        .map(([, who, kind, amount]) => (kind === "int" ? `§7- interest §a+${fmtMoney(amount)}` : `§7- ${who} ${KIND[kind] ?? kind} §f${fmtMoney(amount)}`));
    return `\n\n§7Recent:\n${lines.join("\n")}`;
}

/** The members' Team Bank screen. */
export function openTeamBank(player, back) {
    const teamId = teamIdOf(player.id);
    const team = getTeamById(teamId);
    if (!team) {
        err(player, "You are not in a team.");
        return back?.();
    }
    const again = () => openTeamBank(player, back);
    const v = teamBankView(team.id);
    const owner = team.ownerId === player.id;
    const mayTake = canWithdraw(player);
    const body =
        `§7Team bank: §a${fmtMoney(v.bal)}\n` +
        `§7Deposited: §f${fmtMoney(v.principal)}§7   Interest in it: §f${fmtMoney(v.earned)}\n` +
        `§7Your wallet: §f${fmtMoney(getMoney(player))}\n\n` +
        `${rulesText(v.s)}\n${nextText(v)}\n\n` +
        `§7Taking money out: §f${v.open ? "every member" : "the owner only"}` +
        logText(v.log);
    return menu(player, {
        title: "Team Bank",
        body,
        buttons: [
            { text: "§aDeposit...", run: () => openDeposit(player, again) },
            {
                text: "§aDeposit All",
                run: () => {
                    report(player, deposit(player, getMoney(player)), "Deposited");
                    return again();
                },
            },
            mayTake && { text: "Withdraw...", run: () => openWithdraw(player, again) },
            mayTake && {
                text: "Withdraw All",
                run: () => {
                    report(player, withdraw(player, teamBankView(team.id).bal), "Withdrew");
                    return again();
                },
            },
            owner && {
                text: `Members Withdraw: ${v.open ? "§aON" : "§cOFF"}`,
                run: () => {
                    const r = setMembersMayWithdraw(player, !v.open);
                    if (!r.ok) err(player, r.error);
                    else ok(player, r.open ? "Every member can now take money out." : "Only you can take money out now.");
                    return again();
                },
            },
        ],
        back,
    });
}

function report(player, r, verb) {
    if (!r.ok) err(player, r.error);
    else ok(player, `${verb} ${fmtMoney(r.amount)}. The team bank has ${fmtMoney(r.bal)}.`);
}

async function openDeposit(player, back) {
    const res = await modal(player, {
        title: "Team Bank: Deposit",
        fields: [{ key: "amount", type: "text", label: `Amount (wallet: ${fmtMoney(getMoney(player))}; 1.5k and 12.50 work)`, placeholder: "1000" }],
    });
    if (!res) return back();
    const amount = parseAmount(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) err(player, `"${res.amount}" is not an amount (at most 2 decimals, e.g. 12.50).`);
    else report(player, deposit(player, amount), "Deposited");
    return back();
}

async function openWithdraw(player, back) {
    const teamId = teamIdOf(player.id);
    const res = await modal(player, {
        title: "Team Bank: Withdraw",
        fields: [{ key: "amount", type: "text", label: `Amount (team bank: ${fmtMoney(teamBankView(teamId).bal)})`, placeholder: "1000" }],
    });
    if (!res) return back();
    const amount = parseAmount(res.amount);
    if (!Number.isFinite(amount) || amount <= 0) err(player, `"${res.amount}" is not an amount (at most 2 decimals, e.g. 12.50).`);
    else report(player, withdraw(player, amount), "Withdrew");
    return back();
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

async function openSettings(player, back) {
    const s = teamBankSettings();
    const [rLo, rHi] = TEAM_BANK_LIMITS.rate;
    const res = await modal(player, {
        title: "Team Bank Settings",
        fields: [
            { key: "on", type: "toggle", label: "Pay team bank interest", value: s.tbOn },
            { key: "threshold", type: "text", label: "Deposited money needed to earn (at least)", value: String(s.tbThreshold) },
            { key: "rate", type: "text", label: `Interest % per day of the deposited money (${rLo}-${rHi})`, value: String(s.tbRate) },
            { key: "hour", type: "slider", label: `Payout hour, server clock (it is ${clockText(now())} now)`, min: 0, max: 23, value: s.tbHour },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const threshold = parseAmount(res.threshold);
    const rate = Number(String(res.rate).replace("%", "").trim());
    const bad = [
        !(Number.isFinite(threshold) && threshold >= 0 && threshold <= MAX_MONEY) && "the deposit needed",
        !(Number.isFinite(rate) && rate >= rLo && rate <= rHi) && `the interest % (${rLo}-${rHi})`,
    ].filter(Boolean);
    if (bad.length) {
        err(player, `Nothing saved - check ${bad.join(" and ")}.`);
        return back();
    }
    const hour = Math.min(23, Math.max(0, Math.floor(Number(res.hour) || 0)));
    setTeamBankSettings({ tbOn: !!res.on, tbThreshold: threshold, tbRate: Math.round(rate * 100) / 100, tbHour: hour });
    const t = teamBankSettings();
    ok(player, t.tbOn ? `Team banks: ${t.tbRate}% a day at ${hourText(t.tbHour)} from ${fmtMoney(t.tbThreshold)} deposited.` : "Team bank interest is off.");
    return back();
}

function openBankList(player, back) {
    const rows = allTeamBanks();
    const body = rows.length
        ? rows.map((r) => `§f[${r.tag}] ${r.name}§7: §a${fmtMoney(r.bal)}§7 (deposited ${fmtMoney(r.principal)})`).join("\n")
        : "§7No team has money in its bank yet.";
    return menu(player, { title: "Team Banks", body, buttons: [], back });
}

export function openTeamBankAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openTeamBankAdmin(player, back);
    const s = teamBankSettings();
    return menu(player, {
        title: "Team Bank",
        body: `${rulesText(s)}\n\n§7A disbanded team's bank is paid to its owner (on their next join if offline).`,
        buttons: [
            { text: "Interest Settings", run: () => (requireAdmin(player) ? openSettings(player, again) : undefined) },
            { text: "Team Balances", run: () => openBankList(player, again) },
        ],
        back,
    });
}

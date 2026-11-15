import { addMoney, fmtMoney, getMoney, MAX_MONEY, setMoney, takeMoney } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { playerChatRanks } from "../social/chatranks.js";
import { topOf } from "../core/stats.js";
import { command } from "../core/cmd.js";
import { flow, menu, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { settings } from "../core/settings.js";

command(
    { name: "bal", description: "Show your balance, or another player's", params: [{ name: "player", type: "player", optional: true }] },
    (ctx, players) => {
        const target = players?.[0] ?? ctx.player;
        if (!target) return ctx.fail("That player is not online.");
        if (target === ctx.player) ok(ctx.player, `Your balance: ${fmtMoney(getMoney(target))}`);
        else ctx.reply(`${target.name}'s balance: ${fmtMoney(getMoney(target))}`);
    },
);

command(
    {
        name: "pay",
        description: "Send money to another online player",
        params: [
            { name: "player", type: "player" },
            { name: "amount", type: "string" },
        ],
    },
    (ctx, players, amountText) => {
        const target = players[0];
        if (!target) return ctx.fail("That player is not online.");
        if (target === ctx.player) return ctx.fail("You cannot pay yourself.");
        const amount = parseAmount(amountText);
        if (!Number.isFinite(amount) || amount <= 0) return ctx.fail(`"${amountText}" is not a valid amount (e.g. 250, 12.50, 1.5k).`);
        if (amount > MAX_MONEY) return ctx.fail("That is more money than the economy can count.");
        // The selector resolved a tick ago, in the command context; this handler runs now. A player
        // who quit in between would take the payer's money with them, so check before charging and
        // put it straight back if the hand-over throws anyway.
        if (!target.isValid) return ctx.fail("That player just left.");
        if (!takeMoney(ctx.player, amount)) return ctx.fail("You do not have that much money.");
        try {
            addMoney(target, amount, false);
        } catch (e) {
            addMoney(ctx.player, amount, false);
            console.warn(`[SkyGen] /pay refunded: ${e}`);
            return ctx.fail("That player just left - your money was not taken.");
        }
        ok(ctx.player, `You paid ${target.name} ${fmtMoney(amount)}.`);
        ok(target, `${ctx.player.name} paid you ${fmtMoney(amount)}.`);
    },
);

function baltopBody() {
    const rows = topOf("money", 10);
    if (!rows.length) return "§7Nobody has any money yet.";
    return rows.map((r, i) => `§7${i + 1}. §f${r.name} §8- §a${fmtMoney(r.value)}`).join("\n");
}

command({ name: "baltop", description: "Show the richest players" }, (ctx) =>
    flow(ctx.player, (p) => menu(p, { title: "Balance Top 10", body: baltopBody(), buttons: [] })),
);

const BALANCE_PARAMS = [
    { name: "action", type: "enum", values: ["give", "take", "set", "reset"] },
    { name: "player", type: "player" },
    { name: "amount", type: "string", optional: true },
];

// Chat ranks (social/chatranks.js, the rank:<tag> player tags) whose holders may use /money even
// when they are not operators - the owner's request. Matched on the rank's fixed tag, any case.
export const MONEY_RANKS = ["owner", "admin"];

export function canUseMoney(player) {
    return !!player && (isAdmin(player) || playerChatRanks(player).some((r) => MONEY_RANKS.includes(String(r.id).toLowerCase())));
}

// /money is /eco for the Owner and Admin chat ranks. It registers for everyone ("any"), because the
// game only lets operators run an admin-level command, and checks the rank itself; the command log
// (staff/logs.js) records every use with the player's name.
command(
    {
        name: "money",
        description: "Owner / Admin rank: give, take, set or reset a player's balance",
        visible: canUseMoney,
        params: BALANCE_PARAMS,
    },
    (ctx, action, players, amountText) => {
        if (!canUseMoney(ctx.player)) return ctx.fail("Only players with the Owner or Admin rank can use /money.");
        return changeBalance(ctx, action, players, amountText);
    },
);

command(
    {
        name: "eco",
        description: "Give, take, set or reset a player's balance",
        permission: "admin",
        console: true,
        params: BALANCE_PARAMS,
    },
    (ctx, action, players, amountText) => changeBalance(ctx, action, players, amountText),
);

// give / take / set / reset one online player's balance - shared by /eco and /money.
function changeBalance(ctx, action, players, amountText) {
    // A selector that matched several players must not change all their balances at once.
    if (players?.length !== 1) return ctx.fail(players?.length ? "Pick one player." : "Player not found (they must be online).");
    const target = players[0];
    if (action === "reset") {
        setMoney(target, settings().startingBalance);
        return ctx.reply(`Reset ${target.name}'s balance to ${fmtMoney(settings().startingBalance)}.`);
    }
    const amount = parseAmount(amountText);
    if (!Number.isFinite(amount) || amount < 0) return ctx.fail(`"${amountText}" is not a valid amount (e.g. 250, 12.50, 1.5k).`);
    if (amount > MAX_MONEY) return ctx.fail(`The most the economy can count is ${fmtMoney(MAX_MONEY)}.`);
    if (!target.isValid) return ctx.fail("That player just left.");
    if (action === "give") addMoney(target, amount, false);
    else if (action === "set") setMoney(target, amount);
    else if (action === "take" && !takeMoney(target, amount)) setMoney(target, 0);
    ctx.reply(`${target.name}'s balance is now ${fmtMoney(getMoney(target))}.`);
}

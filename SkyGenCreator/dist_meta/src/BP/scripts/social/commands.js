// social/commands.js — every slash command the social module registers: /team, /tpa, /tpahere,
// /tpaccept, /tpdeny, /rules, /daily, /bank, /invitedby, /referrals. GUI equivalents live in each
// feature's own file.
import { command } from "../core/cmd.js";
import { flow, ok } from "../core/ui.js";
import { duration, parseAmount } from "../core/util.js";
import { fmtMoney, getMoney } from "../core/money.js";
import { deposit as teamDeposit, teamBankView, withdraw as teamWithdraw } from "./teambank.js";
import { openTeamBank } from "./teambank_menu.js";

import {
    acceptInvite,
    createTeam,
    denyInvite,
    disbandTeam,
    findTeamByName,
    getTeam,
    inviteToTeam,
    kickMember,
    leaveTeam,
    listTeamsText,
    sendTeamChat,
    teamInfoText,
} from "./teams.js";
import { acceptRequest, denyRequest, sendRequest } from "./tpa.js";
import { openRules } from "./rules.js";
import { claimDaily } from "./daily.js";
import { openBank } from "./bank.js";
import { claimInviter } from "./referrals.js";
import { openInviterPicker, openReferrals } from "./referrals_menu.js";

// ---------------------------------------------------------------------------------------------
// Teams - one command, an action enum first and one optional string after it (a team name, a
// player NAME for invite/kick, a chat message - quote it if it has spaces - or an amount of money
// for the team bank: /team deposit 1500, /team withdraw 12.50, "all" for everything).
// ---------------------------------------------------------------------------------------------

command(
    {
        name: "team",
        description: "Teams: create, invite, chat and more",
        params: [
            {
                name: "action",
                type: "enum",
                values: ["create", "invite", "accept", "deny", "leave", "kick", "disband", "info", "list", "chat", "bank", "deposit", "withdraw"],
            },
            { name: "arg", type: "string", optional: true },
        ],
    },
    (ctx, action, arg) => {
        const p = ctx.player;
        switch (action) {
            case "create": {
                if (!arg) return ctx.fail("Usage: /team create <name>");
                const r = createTeam(p, arg);
                return r.ok ? ok(p, `Team "${r.team.name}" created (tag ${r.team.tag}).`) : ctx.fail(r.error);
            }
            case "invite": {
                if (!arg) return ctx.fail("Usage: /team invite <player>");
                const r = inviteToTeam(p, arg);
                return r.ok ? ok(p, `Invited ${r.target.name}.`) : ctx.fail(r.error);
            }
            case "accept": {
                const r = acceptInvite(p);
                return r.ok ? ok(p, `You joined ${r.team.name}.`) : ctx.fail(r.error);
            }
            case "deny": {
                const r = denyInvite(p);
                return r.ok ? ok(p, "Invite declined.") : ctx.fail(r.error);
            }
            case "leave": {
                const r = leaveTeam(p);
                if (!r.ok) return ctx.fail(r.error);
                return ok(p, r.disbanded ? "You left the (now empty) team; it was disbanded." : "You left the team.");
            }
            case "kick": {
                if (!arg) return ctx.fail("Usage: /team kick <player>");
                const r = kickMember(p, arg);
                return r.ok ? ok(p, `Kicked ${r.target.name}.`) : ctx.fail(r.error);
            }
            case "disband": {
                const r = disbandTeam(p);
                return r.ok ? ok(p, `${r.name} was disbanded.`) : ctx.fail(r.error);
            }
            case "info": {
                const team = arg ? findTeamByName(arg) : getTeam(p);
                if (!team) return ctx.fail(arg ? `No team named "${arg}".` : "You are not in a team.");
                return ctx.reply(teamInfoText(team));
            }
            case "list":
                return ctx.reply(listTeamsText());
            case "chat": {
                if (!arg) return ctx.fail('Usage: /team chat <message> (quote it if it has spaces)');
                const r = sendTeamChat(p, arg);
                return r.ok ? undefined : ctx.fail(r.error);
            }
            case "bank":
                return flow(p, (pl) => openTeamBank(pl));
            case "deposit":
            case "withdraw": {
                if (!arg) return ctx.fail(`Usage: /team ${action} <amount> (1500, 2.5k, 12.50 or all)`);
                const team = getTeam(p);
                if (!team) return ctx.fail("You are not in a team.");
                const all = arg.trim().toLowerCase() === "all";
                const amount = all ? (action === "deposit" ? getMoney(p) : teamBankView(team.id).bal) : parseAmount(arg);
                if (!Number.isFinite(amount) || amount <= 0) return ctx.fail(`"${arg}" is not an amount (at most 2 decimals, e.g. 12.50).`);
                const r = action === "deposit" ? teamDeposit(p, amount) : teamWithdraw(p, amount);
                if (!r.ok) return ctx.fail(r.error);
                return ok(p, `${action === "deposit" ? "Deposited" : "Withdrew"} ${fmtMoney(r.amount)}. The team bank has ${fmtMoney(r.bal)}.`);
            }
            default:
                return ctx.fail("Unknown /team action.");
        }
    },
);

// ---------------------------------------------------------------------------------------------
// Teleport requests
// ---------------------------------------------------------------------------------------------

command(
    { name: "tpa", description: "Ask to teleport to another player", params: [{ name: "player", type: "player" }] },
    async (ctx, players) => {
        const target = players[0];
        if (!target) return ctx.fail("That player is not online.");
        const r = await sendRequest(ctx.player, target.name, "to");
        return r.ok ? ok(ctx.player, `Request sent to ${r.target.name}.`) : ctx.fail(r.error);
    },
);

command(
    { name: "tpahere", description: "Ask another player to teleport to you", params: [{ name: "player", type: "player" }] },
    async (ctx, players) => {
        const target = players[0];
        if (!target) return ctx.fail("That player is not online.");
        const r = await sendRequest(ctx.player, target.name, "here");
        return r.ok ? ok(ctx.player, `Request sent to ${r.target.name}.`) : ctx.fail(r.error);
    },
);

command({ name: "tpaccept", description: "Accept a pending teleport request" }, async (ctx) => {
    const r = await acceptRequest(ctx.player);
    if (!r.ok) return ctx.fail(r.error);
    ok(ctx.player, "Request accepted.");
});

command({ name: "tpdeny", description: "Deny a pending teleport request" }, (ctx) => {
    const r = denyRequest(ctx.player);
    return r.ok ? ok(ctx.player, "Request denied.") : ctx.fail(r.error);
});

// ---------------------------------------------------------------------------------------------
// Rules / Daily / Bank
// ---------------------------------------------------------------------------------------------

command({ name: "rules", description: "Show the server rules" }, (ctx) => flow(ctx.player, (p) => openRules(p)));

command({ name: "daily", description: "Claim your daily reward" }, (ctx) => {
    const r = claimDaily(ctx.player);
    if (r.ok) return ok(ctx.player, `Claimed ${fmtMoney(r.reward)}! Streak: ${r.streak}.`);
    if (r.error === "not_ready") return ctx.fail(`Come back in ${duration(Math.ceil(r.wait / 1000))}.`);
    return ctx.fail(r.error);
});

command({ name: "bank", description: "Open your bank" }, (ctx) => flow(ctx.player, (p) => openBank(p)));

// ---------------------------------------------------------------------------------------------
// Referrals - a player NAME, because the inviter may well be offline (quote a name with spaces).
// With no name the picker opens: online players plus a search of everyone who ever joined.
// ---------------------------------------------------------------------------------------------

command(
    {
        name: "invitedby",
        description: 'New players: say who invited you - /invitedby <name> ("quote" a name with spaces)',
        params: [{ name: "name", type: "string", optional: true }],
    },
    (ctx, name) => {
        if (!name) return flow(ctx.player, (p) => openInviterPicker(p, undefined));
        const r = claimInviter(ctx.player, name);
        return r.ok ? ok(ctx.player, `Thanks! You said ${r.entry.in} invited you - a staff member will check it.`) : ctx.fail(r.error);
    },
);

command({ name: "referrals", description: "Referral rewards: who invited you, your invites (and the staff queue)" }, (ctx) =>
    flow(ctx.player, (p) => openReferrals(p, undefined)),
);

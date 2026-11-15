// social/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in the social module.
//
//   Team (order 10, before plots): the player leaves. A leader with team-mates hands over exactly as
//     when a leader leaves (leaveTeam: the longest-standing member). The last member disbands it
//     exactly like /team disband (disbandTeamById), so the team bank goes where disband sends it:
//     to the owner - this player - online at once, offline as an owed payout (the Bank part drops that
//     together with the bank; the Money part takes a wallet payout). Deposits they made stay in the
//     team bank, as when anyone leaves a team. A pending team invite goes too.
//   Bank: personal bank balance and its interest interval; team-bank money still owed to them.
//   Daily, referrals, rules: the daily streak/claim, their own referral record as an inviter (see
//     referrals.js forgetReferralRecord), the "accepted the rules" mark, and tpa requests/cooldowns.
//   Chat ranks (off by default, so a staff member's Owner/Admin rank never goes by accident): every
//     rank: tag, and chat-rank changes queued for them while offline.
import { addResetPart } from "../core/reset.js";
import { resetBank } from "./bank.js";
import { clearChatRanks, dropQueuedChatRanks } from "./chatranks.js";
import { resetDaily } from "./daily.js";
import { forgetReferralRecord } from "./referrals.js";
import { forgetRulesAccepted } from "./rules.js";
import { forgetOwed } from "./teambank.js";
import { denyInvite, disbandTeamById, getTeamById, leaveTeam, teamIdOf } from "./teams.js";
import { forgetTpa } from "./tpa.js";

addResetPart({
    id: "team",
    label: "Team (leaves it)",
    order: 10,
    world: (t) => {
        // The team functions only read .id and .name, so an offline player stands in as { id, name }.
        const who = { id: t.id, name: t.name };
        denyInvite(who);
        const teamId = teamIdOf(t.id);
        if (!teamId) return;
        const team = getTeamById(teamId);
        if (team && team.members.length <= 1) disbandTeamById(teamId);
        else leaveTeam(who);
    },
});

addResetPart({
    id: "bank",
    label: "Bank balance",
    world: (t) => forgetOwed(t.id),
    player: (p) => resetBank(p),
});

addResetPart({
    id: "social",
    label: "Daily, referrals & rules",
    world: (t) => {
        forgetReferralRecord(t.id);
        forgetTpa(t.id);
    },
    player: (p) => {
        resetDaily(p);
        forgetRulesAccepted(p);
    },
});

addResetPart({
    id: "chatranks",
    label: "Chat ranks (staff tags)",
    on: false,
    world: (t) => dropQueuedChatRanks(t.id),
    player: (p) => clearChatRanks(p),
});

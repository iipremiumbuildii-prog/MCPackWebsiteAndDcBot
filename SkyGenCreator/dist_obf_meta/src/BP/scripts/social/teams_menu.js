// social/teams_menu.js — the "Teams" GUI (player menu, group "social") and its admin section.
import { world } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { isVanished } from "../staff/config.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { fmtMoney } from "../core/money.js";
import { teamBankBalance } from "./teambank.js";
import { openTeamBank, openTeamBankAdmin } from "./teambank_menu.js";
import {
    acceptInvite,
    allTeams,
    createTeam,
    denyInvite,
    disbandTeam,
    disbandTeamById,
    getPendingInvite,
    getTeam,
    inviteToTeam,
    kickMember,
    leaveTeam,
    promoteOwner,
    saveTeamSettings,
    sendTeamChat,
    teamInfoText,
    teamLeaderboardText,
    teamSettings,
} from "./teams.js";

// ---------------------------------------------------------------------------------------------
// Player menu
// ---------------------------------------------------------------------------------------------

export function openTeams(player, back) {
    const team = getTeam(player);
    if (team) return openMyTeam(player, team, back);
    return openNoTeam(player, back);
}

function openNoTeam(player, back) {
    const invite = getPendingInvite(player);
    return menu(player, {
        title: "Teams",
        body: teamSettings().enabled ? "§7You are not in a team." : "§cTeams are disabled on this server.",
        buttons: [
            teamSettings().enabled && { text: "§aCreate a Team", run: () => openCreate(player, back) },
            invite && { text: `§ePending Invite: ${invite.teamName}`, run: () => openInvitePrompt(player, invite, back) },
            { text: "Browse Teams", run: () => openBrowse(player, back) },
            { text: "Leaderboard", run: () => openLeaderboard(player, back) },
        ],
        back,
    });
}

async function openCreate(player, back) {
    const res = await modal(player, {
        title: "Create Team",
        fields: [
            { key: "name", type: "text", label: "Team name", placeholder: "Sky Pirates" },
            { key: "tag", type: "text", label: "Tag (2-5 letters, optional)", placeholder: "SKY" },
        ],
    });
    if (!res) return openNoTeam(player, back);
    const result = createTeam(player, res.name, res.tag);
    if (!result.ok) err(player, result.error);
    else ok(player, `Team "${result.team.name}" created (tag ${result.team.tag}).`);
    return openTeams(player, back);
}

function openInvitePrompt(player, invite, back) {
    return menu(player, {
        title: "Team Invite",
        body: `§f${invite.fromName}§7 invited you to join §f${invite.teamName}§7.`,
        buttons: [
            {
                text: "§aAccept",
                run: () => {
                    const r = acceptInvite(player);
                    if (!r.ok) err(player, r.error);
                    else ok(player, `You joined ${r.team.name}.`);
                    return openTeams(player, back);
                },
            },
            {
                text: "§cDeny",
                run: () => {
                    denyInvite(player);
                    return openTeams(player, back);
                },
            },
        ],
        back: () => openTeams(player, back),
    });
}

function openBrowse(player, back) {
    const teams = allTeams();
    return menu(player, {
        title: "Browse Teams",
        body: teams.length ? "§7Tap a team for details." : "§7No teams exist yet.",
        buttons: teams.map((t) => ({
            text: `[${t.tag}] ${t.name}`,
            run: () => menu(player, { title: t.name, body: teamInfoText(t), buttons: [], back: () => openBrowse(player, back) }),
        })),
        back,
    });
}

function openLeaderboard(player, back) {
    return menu(player, { title: "Team Leaderboard", body: teamLeaderboardText(), buttons: [], back });
}

// The "Team Plot" button opens plots/menu.js. Late-bound (plots/index.js sets it in init) so
// social/ never imports plots/: without the plots module the button simply is not there.
let teamPlotOpener;

export function setTeamPlotOpener(fn) {
    teamPlotOpener = typeof fn === "function" ? fn : undefined;
}

function openMyTeam(player, team, back) {
    const again = () => openTeams(player, back);
    const isOwner = team.ownerId === player.id;
    return menu(player, {
        title: `[${team.tag}] ${team.name}`,
        body: teamInfoText(team),
        buttons: [
            { text: "Members", run: () => openMembers(player, again) },
            { text: `§6Team Bank\n§7${fmtMoney(teamBankBalance(team.id))}`, run: () => openTeamBank(player, again) },
            teamPlotOpener && { text: "§6Team Plot\n§7Your team's shared plot", run: () => teamPlotOpener(player, again) },
            isOwner && { text: "Invite a Player", run: () => openInvite(player, again) },
            { text: "Team Chat", run: () => openChat(player, again) },
            { text: "Leaderboard", run: () => openLeaderboard(player, again) },
            isOwner
                ? { text: "§cDisband Team", run: () => confirmDisband(player, again) }
                : { text: "§cLeave Team", run: () => confirmLeave(player, again) },
        ],
        back,
    });
}

async function confirmLeave(player, back) {
    const team = getTeam(player);
    const bank = team ? teamBankBalance(team.id) : 0;
    const note = bank > 0 ? `\n\nThe ${fmtMoney(bank)} in the team bank stays with the team.` : "";
    const yes = await confirm(player, "Leave Team", `Are you sure you want to leave your team?${note}`);
    if (!yes) return back();
    const r = leaveTeam(player);
    if (!r.ok) err(player, r.error);
    else ok(player, r.disbanded ? "You left the (now empty) team; it was disbanded." : "You left the team.");
    return openTeams(player, undefined);
}

async function confirmDisband(player, back) {
    const team = getTeam(player);
    const bank = team ? teamBankBalance(team.id) : 0;
    const note = bank > 0 ? `\n\nThe ${fmtMoney(bank)} in the team bank is paid to you.` : "";
    const yes = await confirm(player, "Disband Team", `Are you sure? This cannot be undone.${note}`);
    if (!yes) return back();
    const r = disbandTeam(player);
    if (!r.ok) err(player, r.error);
    else ok(player, `${r.name} was disbanded.`);
    return openTeams(player, undefined);
}

function openMembers(player, back) {
    const team = getTeam(player);
    if (!team) return back();
    const isOwner = team.ownerId === player.id;
    return menu(player, {
        title: "Members",
        body: team.members.map((m) => `${m.id === team.ownerId ? "§6* " : "§7- "}§f${m.name}`).join("\n"),
        buttons: isOwner
            ? team.members
                  .filter((m) => m.id !== player.id)
                  .map((m) => ({ text: m.name, run: () => openMemberActions(player, m, () => openMembers(player, back)) }))
            : [],
        back,
    });
}

function openMemberActions(player, member, back) {
    return menu(player, {
        title: member.name,
        buttons: [
            {
                text: "§cKick",
                run: () => {
                    const r = kickMember(player, member.name);
                    if (!r.ok) err(player, r.error);
                    else ok(player, `Kicked ${r.target.name}.`);
                    return openTeams(player, undefined);
                },
            },
            {
                text: "Promote to Owner",
                run: () => {
                    const r = promoteOwner(player, member.name);
                    if (!r.ok) err(player, r.error);
                    else ok(player, `${r.target.name} is now the team owner.`);
                    return openTeams(player, undefined);
                },
            },
        ],
        back,
    });
}

function openInvite(player, back) {
    const team = getTeam(player);
    const online = world.getAllPlayers().filter((p) => p.id !== player.id && !isVanished(p) && !team.members.some((m) => m.id === p.id));
    return menu(player, {
        title: "Invite a Player",
        body: online.length ? "§7Tap a player to invite them." : "§7No other players online.",
        buttons: online.map((p) => ({
            text: p.name,
            run: () => {
                const r = inviteToTeam(player, p.name);
                if (!r.ok) err(player, r.error);
                else ok(player, `Invited ${r.target.name}.`);
                return back();
            },
        })),
        back,
    });
}

async function openChat(player, back) {
    const res = await modal(player, { title: "Team Chat", fields: [{ key: "message", type: "text", label: "Message", placeholder: "Say something..." }] });
    if (!res) return back();
    const r = sendTeamChat(player, res.message);
    if (!r.ok) err(player, r.error);
    return back();
}

export const teamsPlayerMenu = { text: "Teams", icon: "textures/items/name_tag", group: "social", open: openTeams };

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

async function openTeamSettings(player, back) {
    const s = teamSettings();
    const res = await modal(player, {
        title: "Team Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Teams enabled", value: s.enabled },
            { key: "maxMembers", type: "slider", label: "Max members per team", min: 1, max: 30, value: s.maxMembers },
            { key: "createCost", type: "text", label: "Cost to create a team", value: String(s.createCost) },
            { key: "friendlyFire", type: "toggle", label: "Friendly-fire protection (best effort - see report)", value: s.friendlyFire },
        ],
    });
    if (!res) return back();
    const cost = parseAmount(res.createCost);
    if (!Number.isFinite(cost) || cost < 0) return err(player, "Cost must be a number.");
    s.enabled = res.enabled;
    s.maxMembers = res.maxMembers;
    s.createCost = cost;
    s.friendlyFire = res.friendlyFire;
    saveTeamSettings();
    ok(player, "Team settings saved.");
    return back();
}

function openDisbandAny(player, back) {
    const teams = allTeams();
    return menu(player, {
        title: "Disband a Team",
        body: teams.length ? "§7Tap a team to disband it." : "§7No teams exist.",
        buttons: teams.map((t) => ({
            text: `[${t.tag}] ${t.name}`,
            run: () =>
                menu(player, {
                    title: `Disband ${t.name}?`,
                    buttons: [
                        {
                            text: "§cConfirm Disband",
                            run: () => {
                                disbandTeamById(t.id);
                                ok(player, "Disbanded.");
                                return openDisbandAny(player, back);
                            },
                        },
                    ],
                    back: () => openDisbandAny(player, back),
                }),
        })),
        back,
    });
}

function openTeamsAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    return menu(player, {
        title: "Teams",
        buttons: [
            { text: "Settings", run: () => openTeamSettings(player, back) },
            { text: "Disband a Team", run: () => openDisbandAny(player, back) },
            { text: "Team Bank", run: () => openTeamBankAdmin(player, () => openTeamsAdmin(player, back)) },
        ],
        back,
    });
}

export const teamsAdminMenu = { text: "Teams", icon: "textures/items/name_tag", open: openTeamsAdmin };

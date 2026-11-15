// social/teams.js — team data, membership, chat and (best-effort) friendly fire.
// Cross-module contract (relied on by eco/ranks.js for the name tag): getTeam(player), sameTeam(a, b).
// Also exports hud(player) -> { team } for social/index.js to merge into the module hud.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { fmtMoney, takeMoney } from "../core/money.js";
import { getStat, topOf } from "../core/stats.js";
import { confirm, err, flow, info } from "../core/ui.js";
import { inCombat } from "../world/combat.js";
// Import cycle with eco/ranks.js is fine: applyPrefix is a hoisted function export, called only
// from inside our own functions (never at module top level), and ranks.js does the same with
// getTeam - see the matching comment there.
import { applyPrefix } from "../eco/ranks.js";

const store = new Store("social_teams", () => ({ teams: {} }));
const settingsStore = new Store("social_team_settings", () => ({
    enabled: true,
    maxMembers: 6,
    createCost: 0,
    friendlyFire: true,
}));

export function teamSettings() {
    return settingsStore.data;
}
export function saveTeamSettings() {
    settingsStore.save();
}

// playerId -> teamId. Never persisted - always rebuilt from the team list the first time it is
// needed after this process loaded the store, so a stale index can never drift from the data.
let byPlayer;
function index() {
    if (!byPlayer) {
        byPlayer = new Map();
        for (const t of Object.values(store.data.teams)) {
            for (const m of t.members) byPlayer.set(m.id, t.id);
        }
    }
    return byPlayer;
}

function teamById(id) {
    return id ? store.data.teams[id] : undefined;
}

export function findTeamByName(name) {
    const key = String(name ?? "").toLowerCase();
    return Object.values(store.data.teams).find((t) => t.name.toLowerCase() === key);
}

export function allTeams() {
    return Object.values(store.data.teams);
}

function findOnlinePlayer(name) {
    const key = String(name ?? "").toLowerCase();
    return world.getAllPlayers().find((p) => p.name.toLowerCase() === key);
}

// A team name is shown in chat, in every menu and above each member's head (eco/ranks.js builds the
// name tag from it). Raw text there lets a player paint themselves "§4[OWNER]", push the rest of a
// form's body off a phone screen with newlines, or register a name that RENDERS identically to
// another team's. Strip the formatting codes, fold every run of whitespace (newlines and tabs
// included) into one space, and only then measure the length - so "§a§a§a" is an empty name, not a 6-character one.
function cleanText(raw, max) {
    return String(raw ?? "")
        .replace(/§./g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max);
}

// ---------------------------------------------------------------------------------------------
// Name tag: eco/ranks.js's applyPrefix() reads getTeam() itself every time it runs, so all we
// have to do here is call it again whenever membership or the tag text could have changed.
// ---------------------------------------------------------------------------------------------

function refreshTag(playerId) {
    const p = world.getAllPlayers().find((pl) => pl.id === playerId);
    if (p) applyPrefix(p);
}

function refreshTeamTags(team) {
    for (const m of team.members) refreshTag(m.id);
}

function notifyTeam(team, text, excludeId) {
    const online = world.getAllPlayers();
    for (const m of team.members) {
        if (m.id === excludeId) continue;
        const p = online.find((pl) => pl.id === m.id);
        if (p) info(p, text);
    }
}

function broadcastTeamChat(team, formatted) {
    for (const p of world.getAllPlayers()) {
        if (team.members.some((m) => m.id === p.id)) p.sendMessage(formatted);
    }
}

// ---------------------------------------------------------------------------------------------
// Cross-module + hud exports
// ---------------------------------------------------------------------------------------------

export function getTeam(player) {
    const t = teamById(index().get(player.id));
    return t ? { ...t } : undefined;
}

export function sameTeam(a, b) {
    if (!a || !b) return false;
    const ia = index().get(a.id);
    const ib = index().get(b.id);
    return ia !== undefined && ia === ib;
}

export function hud(player) {
    return { team: getTeam(player)?.name ?? "none" };
}

// --- read helpers + change hook (added for plots/: team plots; additive) ------------------------
// Both helpers take ids, so a caller can ask about a player who has already left the game.

export function getTeamById(teamId) {
    const t = teamById(teamId);
    return t ? { ...t, members: t.members.map((m) => ({ ...m })) } : undefined;
}

export function teamIdOf(playerId) {
    return index().get(playerId);
}

const changeListeners = [];

/**
 * fn({ type, team, playerId?, playerName? }) after every membership or ownership change.
 * type: "create" | "join" | "leave" | "kick" | "disband" | "owner". `team` is a snapshot taken
 * AFTER the change, except for "disband", where it is the team as it was just before it went.
 * Listeners run synchronously in the acting code (never in a before event); one that throws is
 * logged and skipped, so it can never undo a team action.
 */
export function onTeamChange(fn) {
    if (typeof fn === "function") changeListeners.push(fn);
}

function fireChange(type, t, player) {
    const ev = { type, team: { ...t, members: t.members.map((m) => ({ ...m })) } };
    if (player) {
        ev.playerId = player.id;
        ev.playerName = player.name;
    }
    for (const fn of changeListeners) {
        try {
            fn(ev);
        } catch (e) {
            console.warn(`[SkyGen] social.teams.onTeamChange(${type}): ${e}\n${e?.stack ?? ""}`);
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------------------------

function autoTag(name) {
    let base = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5);
    if (base.length < 2) base = (base + "XXXXX").slice(0, 2);
    return base;
}

function normalizeTag(raw) {
    const t = String(raw ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5);
    return t.length >= 2 ? t : undefined;
}

function tagTaken(tag) {
    return Object.values(store.data.teams).some((t) => t.tag === tag);
}

function uniqueTag(tag) {
    if (!tagTaken(tag)) return tag;
    for (let i = 1; i <= 9; i++) {
        const candidate = (tag.slice(0, 4) + i).slice(0, 5);
        if (!tagTaken(candidate)) return candidate;
    }
    return tag; // give up de-duplicating rather than fail team creation over a cosmetic clash
}

// ---------------------------------------------------------------------------------------------
// Membership actions - every one returns { ok, error } or { ok, ...details }; it never messages
// the acting player (the caller - a command or a menu - decides what to say to them). Messages to
// OTHER affected players (the invite target, a kicked member, teammates) are sent from here so
// both the command and the GUI paths behave identically.
// ---------------------------------------------------------------------------------------------

export function createTeam(player, name, tagInput) {
    if (!teamSettings().enabled) return { ok: false, error: "Teams are disabled." };
    if (getTeam(player)) return { ok: false, error: "You are already in a team." };
    name = cleanText(name, 24);
    if (name.length < 2) return { ok: false, error: "Team name must be at least 2 plain letters or numbers." };
    if (findTeamByName(name)) return { ok: false, error: "A team with that name already exists." };
    const cost = teamSettings().createCost;
    if (cost > 0 && !takeMoney(player, cost)) return { ok: false, error: `You need ${fmtMoney(cost)} to create a team.` };
    const tag = uniqueTag(normalizeTag(tagInput) ?? autoTag(name));
    const id = `t_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const team = { id, name, tag, ownerId: player.id, members: [{ id: player.id, name: player.name }], created: Date.now() };
    store.data.teams[id] = team;
    store.save();
    index().set(player.id, id);
    refreshTeamTags(team);
    fireChange("create", team, player);
    return { ok: true, team };
}

// targetPlayerId -> { teamId, teamName, fromName, deadline }
const invites = new Map();

function isExpired(entry) {
    return system.currentTick > entry.deadline;
}

function purgeInvite(id) {
    const e = invites.get(id);
    if (e && isExpired(e)) invites.delete(id);
}

export function getPendingInvite(player) {
    purgeInvite(player.id);
    return invites.get(player.id);
}

function promptInvite(target, teamId, teamName, fromName) {
    flow(target, async (p) => {
        const yes = await confirm(p, "Team Invite", `§f${fromName}§7 invited you to join §f${teamName}§7.`);
        const entry = invites.get(p.id);
        if (!entry || entry.teamId !== teamId) return; // expired, withdrawn, or already answered elsewhere
        if (yes) acceptInvite(p);
        else denyInvite(p);
    });
}

export function inviteToTeam(player, targetName) {
    const team = getTeam(player);
    if (!team) return { ok: false, error: "You are not in a team." };
    if (team.ownerId !== player.id) return { ok: false, error: "Only the team owner can invite." };
    const t = teamById(team.id);
    if (t.members.length >= teamSettings().maxMembers) return { ok: false, error: `Your team is full (${teamSettings().maxMembers} max).` };
    const target = findOnlinePlayer(targetName);
    if (!target) return { ok: false, error: "That player is not online." };
    if (target.id === player.id) return { ok: false, error: "You cannot invite yourself." };
    if (getTeam(target)) return { ok: false, error: `${target.name} is already in a team.` };
    purgeInvite(target.id);
    if (invites.has(target.id)) return { ok: false, error: `${target.name} already has a pending invite.` };
    invites.set(target.id, { teamId: t.id, teamName: t.name, fromName: player.name, deadline: system.currentTick + 60 * 20 });
    info(target, `${player.name} invited you to join team ${t.name}. Use /team accept or the Teams menu.`);
    promptInvite(target, t.id, t.name, player.name);
    return { ok: true, target };
}

export function acceptInvite(player) {
    const entry = getPendingInvite(player);
    if (!entry) return { ok: false, error: "You have no pending invite." };
    if (getTeam(player)) {
        invites.delete(player.id);
        return { ok: false, error: "You are already in a team." };
    }
    const t = teamById(entry.teamId);
    if (!t) {
        invites.delete(player.id);
        return { ok: false, error: "That team no longer exists." };
    }
    if (t.members.length >= teamSettings().maxMembers) {
        invites.delete(player.id);
        return { ok: false, error: "That team is now full." };
    }
    t.members.push({ id: player.id, name: player.name });
    store.save();
    index().set(player.id, t.id);
    invites.delete(player.id);
    refreshTeamTags(t);
    notifyTeam(t, `${player.name} joined the team.`, player.id);
    fireChange("join", t, player);
    return { ok: true, team: t };
}

export function denyInvite(player) {
    const entry = invites.get(player.id);
    invites.delete(player.id);
    if (!entry) return { ok: false, error: "You have no pending invite." };
    return { ok: true };
}

// The members array is kept in join order (new joiners are always pushed to the end, kicks only
// splice out - never reorder), so members[0] after removing the owner is "the longest-standing
// member" without needing a separate timestamp per member (the stored shape is exactly {id,name}).
export function leaveTeam(player) {
    const team = getTeam(player);
    if (!team) return { ok: false, error: "You are not in a team." };
    const t = teamById(team.id);
    const before = { ...t, members: [...t.members] };
    t.members = t.members.filter((m) => m.id !== player.id);
    index().delete(player.id);
    refreshTag(player.id);
    if (t.members.length === 0) {
        delete store.data.teams[t.id];
        store.save();
        fireChange("disband", before, player);
        return { ok: true, disbanded: true };
    }
    const ownerLeft = t.ownerId === player.id;
    if (ownerLeft) {
        t.ownerId = t.members[0].id;
        notifyTeam(t, `${t.members[0].name} is now the team owner.`);
    }
    store.save();
    notifyTeam(t, `${player.name} left the team.`);
    fireChange("leave", t, player);
    if (ownerLeft) fireChange("owner", t);
    return { ok: true, disbanded: false };
}

// Members are looked up in the TEAM, not among the online players: an owner whose team filled up
// with people who never came back could not remove any of them, from the command or the GUI - the
// members screen listed them and then refused every kick with "that player is not online".
function memberByName(team, name) {
    const key = String(name ?? "").toLowerCase();
    return team.members.find((m) => m.name.toLowerCase() === key);
}

export function kickMember(player, targetName) {
    const team = getTeam(player);
    if (!team) return { ok: false, error: "You are not in a team." };
    if (team.ownerId !== player.id) return { ok: false, error: "Only the team owner can kick." };
    const t = teamById(team.id);
    const member = memberByName(t, targetName);
    if (!member) return { ok: false, error: `${targetName} is not on your team.` };
    if (member.id === player.id) return { ok: false, error: "You cannot kick yourself - use leave or disband." };
    t.members = t.members.filter((m) => m.id !== member.id);
    index().delete(member.id);
    store.save();
    refreshTag(member.id);
    const online = findOnlinePlayer(member.name);
    if (online) err(online, `You were kicked from ${t.name}.`);
    notifyTeam(t, `${member.name} was kicked from the team.`);
    fireChange("kick", t, member);
    return { ok: true, target: member };
}

export function disbandTeamById(teamId) {
    const t = teamById(teamId);
    if (!t) return { ok: false, error: "That team does not exist." };
    for (const m of t.members) index().delete(m.id);
    delete store.data.teams[teamId];
    store.save();
    notifyTeam(t, `${t.name} has been disbanded.`);
    refreshTeamTags(t);
    fireChange("disband", t);
    return { ok: true, name: t.name };
}

export function disbandTeam(player) {
    const team = getTeam(player);
    if (!team) return { ok: false, error: "You are not in a team." };
    if (team.ownerId !== player.id) return { ok: false, error: "Only the team owner can disband." };
    return disbandTeamById(team.id);
}

export function promoteOwner(player, targetName) {
    const team = getTeam(player);
    if (!team) return { ok: false, error: "You are not in a team." };
    if (team.ownerId !== player.id) return { ok: false, error: "Only the team owner can promote." };
    const t = teamById(team.id);
    const member = memberByName(t, targetName);
    if (!member) return { ok: false, error: "That player is not on your team." };
    t.ownerId = member.id;
    store.save();
    notifyTeam(t, `${member.name} is now the team owner.`);
    fireChange("owner", t);
    return { ok: true, target: member };
}

export function sendTeamChat(player, message) {
    const team = getTeam(player);
    if (!team) return { ok: false, error: "You are not in a team." };
    // Same reason as the team name: a raw message can forge a server line or a second speaker.
    message = cleanText(message, 200);
    if (!message) return { ok: false, error: "Message cannot be empty." };
    broadcastTeamChat(teamById(team.id), `§8[§bTeam§8] §f${player.name}§7: ${message}`);
    return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Text builders shared by commands.js and teams_menu.js
// ---------------------------------------------------------------------------------------------

function killsBoard() {
    return Object.fromEntries(topOf("kills", 100000).map((r) => [r.name, r.value]));
}

function combinedKills(team) {
    const board = killsBoard();
    const online = world.getAllPlayers();
    return team.members.reduce((sum, m) => {
        const p = online.find((pl) => pl.id === m.id);
        return sum + (p ? getStat(p, "kills") : (board[m.name] ?? 0));
    }, 0);
}

export function teamInfoText(team) {
    if (!team) return "§7No such team.";
    const owner = team.members.find((m) => m.id === team.ownerId);
    return (
        `§f[${team.tag}] ${team.name}\n` +
        `§7Owner: §f${owner?.name ?? "?"}\n` +
        `§7Members (${team.members.length}/${teamSettings().maxMembers}): §f${team.members.map((m) => m.name).join(", ")}\n` +
        `§7Combined kills: §f${combinedKills(team)}`
    );
}

export function listTeamsText() {
    const teams = allTeams().sort((a, b) => b.members.length - a.members.length);
    if (!teams.length) return "§7No teams exist yet.";
    return teams.map((t) => `§f[${t.tag}] ${t.name} §8- §7${t.members.length}/${teamSettings().maxMembers} members`).join("\n");
}

export function teamLeaderboardText() {
    const rows = allTeams()
        .map((t) => ({ name: t.name, tag: t.tag, kills: combinedKills(t) }))
        .sort((a, b) => b.kills - a.kills)
        .slice(0, 10);
    if (!rows.length) return "§7No teams yet.";
    return rows.map((r, i) => `§7${i + 1}. §f[${r.tag}] ${r.name} §8- §c${r.kills} kills`).join("\n");
}

// ---------------------------------------------------------------------------------------------
// Friendly fire - BEST EFFORT ONLY. There is no cancellable hurt event in the stable API, so the
// hit still lands: this only refunds the health afterwards. It cannot stop a lethal hit (the
// victim already died before this runs) or the knockback from the attack.
// ---------------------------------------------------------------------------------------------

world.afterEvents.entityHurt.subscribe((ev) => {
    try {
        if (!teamSettings().friendlyFire) return;
        const victim = ev.hurtEntity;
        const attacker = ev.damageSource?.damagingEntity;
        if (victim?.typeId !== "minecraft:player" || attacker?.typeId !== "minecraft:player") return;
        if (victim.id === attacker.id || !sameTeam(victim, attacker)) return;
        if (!victim.isValid) return;
        const health = victim.getComponent("minecraft:health");
        if (!health || health.currentValue <= 0) return; // already dead - nothing left to refund
        health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + ev.damage));
    } catch (e) {
        console.warn(`[SkyGen] social.teams.friendlyFire: ${e}\n${e?.stack ?? ""}`);
    }
});

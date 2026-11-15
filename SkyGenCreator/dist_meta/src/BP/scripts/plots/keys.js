// plots/keys.js — WHO a plot belongs to.
//
// Every plot (its manifest in saves.js, and slot.ownerId while it is loaded) is stored under a
// PLOT KEY:
//   <player id>        a solo player's own plot - exactly what every plot was before teams
//   "team:<team id>"   a team's shared plot: every member has full build rights on it
//   "xtra:<team id>"   a disbanded team's plot kept for its last owner (the "heir") because they
//                      already had a plot of their own - see teamsync.js
// A player uses their team's key while they are in a team and their own id otherwise, so a solo
// player's saved plot is simply put away while they are in a team and is theirs again after.
import { world } from "@minecraft/server";
import { getTeamById, teamIdOf } from "../social/teams.js";
import { cfg, slotOf, syncPvp, syncRegionOwners, touch } from "./plots.js";
import { ensureManifest, flushSaves, manifestOf } from "./saves.js";

export const TEAM_PREFIX = "team:";
export const EXTRA_PREFIX = "xtra:";

export function isTeamKey(key) {
    return typeof key === "string" && key.startsWith(TEAM_PREFIX);
}

export function isExtraKey(key) {
    return typeof key === "string" && key.startsWith(EXTRA_PREFIX);
}

export function teamKey(teamId) {
    return TEAM_PREFIX + teamId;
}

export function teamIdOfKey(key) {
    if (isTeamKey(key)) return key.slice(TEAM_PREFIX.length);
    if (isExtraKey(key)) return key.slice(EXTRA_PREFIX.length);
    return undefined;
}

/** The plot key this player uses right now: their team's plot, else their own. */
export function plotKeyOf(playerId) {
    const tid = teamIdOf(playerId);
    return tid ? teamKey(tid) : playerId;
}

/** The live team behind a "team:" key, or undefined (not a team key, or the team is gone). */
export function teamOfKey(key) {
    return isTeamKey(key) ? getTeamById(teamIdOfKey(key)) : undefined;
}

/** [{ id, name }] of everyone with full rights on the plot with this key. */
export function membersOf(key) {
    if (!key) return [];
    if (isTeamKey(key)) return teamOfKey(key)?.members ?? [];
    if (isExtraKey(key)) {
        const m = manifestOf(key);
        return m?.heir ? [{ id: m.heir, name: m.heirName }] : [];
    }
    return [{ id: key, name: manifestOf(key)?.name }];
}

export function isMember(playerId, key) {
    return membersOf(key).some((m) => m.id === playerId);
}

/** The one player who may do destructive things: the team owner, or the solo holder. */
export function ownerIdOf(key) {
    if (isTeamKey(key)) return teamOfKey(key)?.ownerId;
    if (isExtraKey(key)) return manifestOf(key)?.heir;
    return key;
}

export function isPlotOwner(playerId, key) {
    return !!key && !!playerId && ownerIdOf(key) === playerId;
}

/** "<name>" of whoever may do the owner-only things, for "only X can do that". */
export function ownerNameOf(key) {
    const id = ownerIdOf(key);
    const online = world.getAllPlayers().find((p) => p.id === id);
    return online?.name ?? membersOf(key).find((m) => m.id === id)?.name ?? "the owner";
}

/** What the plot is called: the team's name for a team plot, else its player's name. */
export function displayName(key, fallback) {
    if (isTeamKey(key)) return teamOfKey(key)?.name ?? manifestOf(key)?.name ?? fallback ?? "?";
    if (isExtraKey(key)) return manifestOf(key)?.name ?? fallback ?? "?";
    const online = world.getAllPlayers().find((p) => p.id === key);
    return online?.name ?? manifestOf(key)?.name ?? fallback ?? "?";
}

/** Is somebody who uses this key online (optionally not counting one player who is leaving)? */
export function holderOnline(key, exceptId) {
    if (!key) return false;
    return world.getAllPlayers().some((p) => p.id !== exceptId && plotKeyOf(p.id) === key);
}

/** Keep a team plot's manifest pointing at its team and its current owner (the disband heir). */
export function recordTeam(key) {
    const team = teamOfKey(key);
    const m = manifestOf(key);
    if (!team || !m) return;
    const owner = team.members.find((x) => x.id === team.ownerId);
    const next = { id: team.id, name: team.name, ownerId: team.ownerId, ownerName: owner?.name };
    if (JSON.stringify(m.team) === JSON.stringify(next) && m.name === team.name) return;
    m.team = next;
    m.name = team.name;
    flushSaves();
}

// ---------------------------------------------------------------------------------------------
// Per-plot rules. Stored in the manifest so they travel with the plot; a manifest from before
// rules existed follows the admin's defaults.
// ---------------------------------------------------------------------------------------------

export function rulesOf(key) {
    const r = manifestOf(key)?.rules ?? {};
    return {
        // Plots are always open to visitors now; closing one is paid for (lock.js), so an old
        // stored "visitors: false" is ignored.
        visitors: true,
        // PvP is ON on every open plot and OFF only while it is closed (the owner: "pvp will
        // always be on but you still have to pay to close your plot"). It follows the wall clock,
        // so it is on again the moment a closing runs out. An old stored "noPvp" (the free owner
        // toggle) and the old admin default "defaultNoPvp" are ignored.
        noPvp: closedUntilOf(key) > Date.now(),
        shareGens: r.shareGens ?? true,
    };
}

// What a manifest stores: never the PvP rule, which is worked out from the closing (above).
function storedRules(key, extra) {
    const keep = { ...manifestOf(key)?.rules, ...rulesOf(key), ...extra };
    delete keep.noPvp;
    return keep;
}

/** Only the rules an owner may still switch: "shareGens". Anything else ("noPvp") is refused. */
export const SETTABLE_RULES = ["shareGens"];

export function setRule(key, rule, value) {
    if (!SETTABLE_RULES.includes(rule)) return false;
    const m = ensureManifest(key, displayName(key));
    m.rules = storedRules(key, { [rule]: !!value }); // keeps closedUntil (below)
    flushSaves();
    const slot = slotOf(key);
    if (slot) {
        syncRegionOwners(slot);
        touch();
    }
    return true;
}

/** Wall-clock ms until which the plot is closed to visitors (paid for in lock.js); 0 = open. */
export function closedUntilOf(key) {
    const t = manifestOf(key)?.rules?.closedUntil;
    return typeof t === "number" && Number.isFinite(t) ? t : 0;
}

// Closing (or opening) switches PvP at once: the region's pvp flag is synced right here, and
// plots/runtime.js's sweep turns it back on when the time simply runs out.
export function setClosedUntil(key, ms) {
    const m = ensureManifest(key, displayName(key));
    m.rules = storedRules(key, { closedUntil: Math.max(0, Math.floor(Number(ms) || 0)) });
    flushSaves();
    const slot = slotOf(key);
    if (slot) syncPvp(slot);
}

/** May somebody who is neither a member nor trusted be on this loaded plot? */
export function visitsOpen(slot) {
    return cfg().visitsEnabled !== false && !!slot?.ownerId && rulesOf(slot.ownerId).visitors;
}

/** Full rights (a member), trusted, or neither - for the entry notice and the guards. */
export function roleOn(slot, playerId) {
    if (!slot?.ownerId) return "none";
    if (isMember(playerId, slot.ownerId)) return "member";
    if ((slot.trusted ?? []).some((t) => t.id === playerId)) return "trusted";
    return "visitor";
}

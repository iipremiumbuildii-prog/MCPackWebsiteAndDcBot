// plots/teamsync.js — what team changes do to plots (social/teams.js onTeamChange).
//
//   create / join   the player's OWN plot, if it is placed, is saved and packed away. It is never
//                   deleted: their plot key is the team's now, and their own save waits under
//                   their id until they are solo again.
//   leave / kick    their rights on the team plot end at once (the region's owner list is
//                   rebuilt from the team); their own save is theirs again.
//   owner change    destructive rights follow the team's ownerId (keys.js reads it live); the
//                   team plot's manifest records the new owner as the disband heir.
//   disband         the team's build is never lost and never copied. The team plot is RE-KEYED
//                   (the same manifest and structures, a new key) to the last owner:
//                     - they have no plot of their own  -> it simply becomes their plot;
//                     - they already have one           -> it is kept as an extra saved plot
//                       ("xtra:<team id>"), which they can swap with their own or delete.
//                   A re-key waits while any job runs on either plot, so a job never finishes
//                   under a key that no longer exists; a sweep retries, which also finishes a
//                   disband interrupted by a restart.
//
// "Use my plot as the team plot" (team owner, while the team has no plot) is the same re-key.
import { world } from "@minecraft/server";
import { every } from "../core/events.js";
import { info } from "../core/ui.js";
import { getTeamById, onTeamChange } from "../social/teams.js";
import { busyFor, isBusy, queueUnload, slotLoaded } from "./jobs.js";
import {
    EXTRA_PREFIX,
    displayName,
    holderOnline,
    isExtraKey,
    isPlotOwner,
    isTeamKey,
    plotKeyOf,
    recordTeam,
    teamIdOfKey,
    teamKey,
} from "./keys.js";
import { refreshLabel } from "./labels.js";
import { allManifests, deleteSave, flushSaves, hasSave, manifestOf, moveManifest, swapManifests } from "./saves.js";
import { listPlots, slotOf, syncRegionOwners, touch } from "./plots.js";

function onlinePlayer(id) {
    return world.getAllPlayers().find((p) => p.id === id);
}

function tell(id, text) {
    const p = onlinePlayer(id);
    if (p) info(p, text);
}

function keyBusy(key) {
    const slot = slotOf(key);
    return busyFor(key) || (!!slot && (isBusy(slot.id) || !!slot.reserved));
}

/** Pack a player's own plot away (they joined a team). Saved first; never deleted. */
export function putAway(playerId) {
    const slot = slotOf(playerId);
    if (!slot) return false;
    const mark = () => {
        slot.pending = true;
        touch();
    };
    if (isBusy(slot.id) || !slotLoaded(slot)) {
        mark(); // runtime.js's pending sweep saves and clears it as soon as it can
        return true;
    }
    const res = queueUnload(slot, (out) => {
        if (!out.ok) mark();
    });
    if (!res.ok) mark();
    return true;
}

/**
 * Move a plot from one key to another: its manifest, and its space if it is placed. Refused while
 * anything runs on either key or the target already holds a build.
 * @param {string} fromKey
 * @param {string} toKey
 * @param {{ name?: string, heir?: string, heirName?: string }} [opts]
 */
export function rekey(fromKey, toKey, opts = {}) {
    const { name, heir, heirName } = opts;
    if (keyBusy(fromKey) || keyBusy(toKey)) return { ok: false, error: "A plot is busy — try again in a moment." };
    if (hasSave(toKey) || slotOf(toKey)) return { ok: false, error: "There is already a plot there." };
    const slot = slotOf(fromKey);
    const m = manifestOf(fromKey) ? moveManifest(fromKey, toKey) : undefined;
    if (m) {
        if (name) m.name = name;
        if (heir) {
            m.heir = heir;
            m.heirName = heirName;
        } else {
            delete m.heir;
            delete m.heirName;
        }
        if (!isTeamKey(toKey)) delete m.team;
        flushSaves();
    }
    if (slot) {
        slot.ownerId = toKey;
        slot.ownerName = name ?? displayName(toKey, slot.ownerName);
        delete slot.heirId;
        delete slot.heirName;
        // Nobody uses an "xtra:" key (or the new holder may be offline): the pending sweep packs it.
        slot.pending = !holderOnline(toKey);
        syncRegionOwners(slot);
        touch();
        refreshLabel(slot);
    }
    if (isTeamKey(toKey)) recordTeam(toKey);
    return { ok: true };
}

/** Team keys whose team no longer exists, from the manifests and the placed spaces. */
function orphanTeamKeys() {
    const keys = new Set();
    for (const m of allManifests()) if (isTeamKey(m.id)) keys.add(m.id);
    for (const s of listPlots()) if (isTeamKey(s.ownerId)) keys.add(s.ownerId);
    return [...keys].filter((k) => !getTeamById(teamIdOfKey(k)));
}

/** Hand every disbanded team's plot to its last owner. Returns how many were handed over. */
export function resolveOrphans() {
    let done = 0;
    for (const key of orphanTeamKeys()) {
        const m = manifestOf(key);
        const slot = slotOf(key);
        const heir = m?.team?.ownerId ?? slot?.heirId;
        const heirName = m?.team?.ownerName ?? slot?.heirName;
        const teamName = m?.team?.name ?? m?.name ?? slot?.ownerName ?? "Team";
        if (keyBusy(key) || (heir && keyBusy(heir))) continue; // try again on the next sweep
        if (!slot && !m?.gen) {
            deleteSave(key); // settings only, never built on: there is nothing to keep
            continue;
        }
        const own = heir && !hasSave(heir) && !slotOf(heir);
        const res = own
            ? rekey(key, heir, { name: heirName })
            : rekey(key, EXTRA_PREFIX + teamIdOfKey(key), { name: `${teamName} (old team plot)`, heir, heirName });
        if (!res.ok) continue;
        done++;
        if (heir) {
            tell(
                heir,
                own
                    ? `§f${teamName}§7 was disbanded - its plot is now yours.`
                    : `§f${teamName}§7 was disbanded. You already have a plot, so the team plot is kept for you as an extra saved plot: Plots > Plot Settings > Old team plots.`,
            );
        }
    }
    return done;
}

function onChange(ev) {
    const key = teamKey(ev.team.id);
    if (ev.type === "disband") {
        // The snapshot is the team as it was: make sure the plot knows whom it goes to.
        const owner = ev.team.members.find((x) => x.id === ev.team.ownerId);
        const m = manifestOf(key);
        if (m) {
            m.team = { id: ev.team.id, name: ev.team.name, ownerId: ev.team.ownerId, ownerName: owner?.name };
            flushSaves();
        }
        const slot = slotOf(key);
        if (slot) {
            slot.heirId = ev.team.ownerId;
            slot.heirName = owner?.name;
            touch();
        }
        resolveOrphans();
        return;
    }
    recordTeam(key);
    const slot = slotOf(key);
    if (slot) {
        slot.ownerName = ev.team.name;
        syncRegionOwners(slot); // a kicked or departed member loses build rights right here
        touch();
        refreshLabel(slot);
    }
    if ((ev.type === "create" || ev.type === "join") && ev.playerId && slotOf(ev.playerId)) {
        putAway(ev.playerId);
        tell(
            ev.playerId,
            `Your own plot is saved and put away while you are in §f${ev.team.name}§7. It comes back as yours if you leave the team.`,
        );
    }
    if ((ev.type === "leave" || ev.type === "kick") && ev.playerId) {
        if (hasSave(ev.playerId)) tell(ev.playerId, "Your own plot is yours again - Plots > TP to Plot places it.");
    }
}

// ---------------------------------------------------------------------------------------------
// Owner tools
// ---------------------------------------------------------------------------------------------

/** Can this team owner turn their own plot into the team plot right now? -> reason or undefined */
export function adoptBlocked(player) {
    const key = plotKeyOf(player.id);
    if (!isTeamKey(key)) return "You are not in a team.";
    if (!isPlotOwner(player.id, key)) return "Only the team owner can do that.";
    if (hasSave(key) || slotOf(key)) return "Your team already has a plot.";
    if (!hasSave(player.id) && !slotOf(player.id)) return "You have no plot of your own to use.";
    return undefined;
}

/** "Use my plot as the team plot": the owner's own plot becomes the team's (the same build). */
export function adoptOwnPlot(player) {
    const why = adoptBlocked(player);
    if (why) return { ok: false, error: why };
    const key = plotKeyOf(player.id);
    return rekey(player.id, key, { name: displayName(key) });
}

/** The extra saved plots (from disbanded teams) kept for this player. */
export function extraPlotsOf(playerId) {
    return allManifests().filter((m) => isExtraKey(m.id) && m.heir === playerId);
}

/** Swap an extra saved plot with the player's own plot (both packed away). */
export function swapExtra(player, extraKey) {
    const m = manifestOf(extraKey);
    if (!m || m.heir !== player.id) return { ok: false, error: "That plot is not kept for you." };
    if (slotOf(extraKey) || slotOf(player.id)) return { ok: false, error: "Both plots must be packed away first (Leave Plot)." };
    if (keyBusy(extraKey) || keyBusy(player.id)) return { ok: false, error: "A plot is busy — try again in a moment." };
    const oldName = m.name;
    swapManifests(player.id, extraKey);
    const mine = manifestOf(player.id);
    mine.name = player.name;
    delete mine.heir;
    delete mine.heirName;
    delete mine.team;
    const kept = manifestOf(extraKey);
    if (kept?.gen) {
        kept.heir = player.id;
        kept.heirName = player.name;
        kept.name = `${player.name}'s previous plot`;
    } else if (kept) {
        if (kept.paid) mine.paid = true; // an empty record only ever carries the paid flag
        deleteSave(extraKey);
    }
    flushSaves();
    return { ok: true, name: oldName };
}

export function initTeamSync() {
    onTeamChange(onChange);
    resolveOrphans(); // a disband the last run did not finish
    every(100, "plots.teamsync", resolveOrphans);
}

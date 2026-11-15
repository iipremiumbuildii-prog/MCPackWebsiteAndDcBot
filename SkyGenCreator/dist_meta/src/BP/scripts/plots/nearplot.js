// plots/nearplot.js — the owner: "when you save your plot and you are too far make it teleport you
// to your plot to load it, only if you are not in combat".
//
// The plot actions a PLAYER runs that need the plot's blocks answer { ok: false, far: true } when
// every other check passed and only the chunks are missing: Save Plot (claim.js requestSaveNow),
// Abandon Plot's count and its wipe after the confirm, Delete Plot Forever after both confirms
// (wipe.js), and Upgrade Plot (upgrade_plot.js). goLoad() turns that refusal into a trip:
//   - in combat (ANY tag - not only when the combatTeleportBlock rule is live), in a duel, or in a
//     boss arena fight: no teleport, and a message says why (with the seconds left on the tag);
//   - otherwise "Teleporting you to your plot to load it...", and TP to Plot's own teleport takes
//     them to the plot's home (claim.js goToPlot -> world/warps.js requestTeleport: the warm-up, the
//     anti-cheat exemption, the void rescue, the lift out of a wall built on the landing; a tag
//     picked up during the warm-up cancels it, whatever the rule says, and so does the plot moving
//     or no longer being theirs, or dying - asked again right before the move);
//   - already standing in the plot's cell: no teleport, they wait where they are;
//   - once they are there, the plot is waited for (slotLoaded every POLL ticks, for LOAD_TICKS), then
//     the action runs ONCE - asked again from the start, so ownership, busy jobs, batches, money and
//     the level the player was shown are all checked again. A plot that moved, or is no longer this
//     player's plot (they left the team), is not acted on.
// Scripts only read TICKING chunks (the simulation distance, 4 chunks by default), and from the
// landing on the edge of a big plot the far corners of its 64x64 cell are further than that. So a
// player who stands in the cell HOLD_AFTER ticks and it still cannot be read gets a short-lived
// ticking area over the cell (forceload.js holdLoaded), kept while the action's job runs.
// One trip per player at a time: any of these actions asked for again on the way is told to wait.
// Nobody is moved back afterwards (Abandon and Delete send everyone on the plot to spawn, as always).
// Not here: Leave Plot (a far plot packs itself away as soon as it loads - forceload.js - so nobody
// is moved for it) and every admin action (they act on spaces, not on "your plot").
import { system } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { err, info } from "../core/ui.js";
import { combatSecondsLeft, inCombat } from "../world/combat.js";
import { inDuel } from "../pvp/duels.js";
import { workBox } from "./cells.js";
import { goToPlot } from "./claim.js";
import { holdLoaded } from "./forceload.js";
import { slotLoaded } from "./jobs.js";
import { plotKeyOf } from "./keys.js";
import { slotOf } from "./plots.js";

export const POLL = 5; // ticks between "is it loaded yet" looks
export const LOAD_TICKS = 200; // after the teleport (or the ask, standing on it): 10 s for the chunks to arrive
export const HOLD_AFTER = 40; // standing in the cell and still unreadable after 2 s: a ticking area
const HOLD_TICKS = 600; // that area's life (longer while a job runs on the space)
const TP_TICKS = 35 * 20; // a teleport not over by now (the warm-up is 30 s at most) is given up on
const CHANGED = "Your plot moved or changed on the way, so nothing was done. Try again.";

// player.id -> { player, again, key, slotId, phase: "tp" | "load", until, holdAt (until looked at) }
const trips = new Map();
let ticker;
/** @type {(player: import("@minecraft/server").Player) => boolean} */
let fightCheck = () => false;

/** Wired by bosses/index.js (plots loads long before bosses): is this player in a boss arena fight? */
export function setFightCheck(fn) {
    fightCheck = typeof fn === "function" ? fn : () => false;
}

function inFight(player) {
    try {
        return !!fightCheck(player);
    } catch (e) {
        warnThrottled("plots.nearplot.fight", e);
        return false;
    }
}

function alive(player) {
    try {
        const hp = player.getComponent("minecraft:health");
        return !hp || hp.currentValue > 0;
    } catch {
        return false;
    }
}

/** Standing (in the right dimension) inside this space's cell? */
function inCell(player, slot) {
    try {
        if (player.dimension.id !== slot.dim) return false;
        const b = workBox(slot);
        const l = player.location;
        return l.x >= b.min.x && l.x < b.max.x + 1 && l.z >= b.min.z && l.z < b.max.z + 1;
    } catch {
        return false;
    }
}

/** The trip under way for this player, or undefined (the tests look). */
export function tripOf(playerId) {
    return trips.get(playerId);
}

/** At the start of every action that can make a trip: true (and told) while one is under way. */
export function onTheWay(player) {
    if (!trips.has(player.id)) return false;
    err(player, "You are already being taken to your plot - wait for it.");
    return true;
}

function end(trip) {
    if (trips.get(trip.player.id) === trip) trips.delete(trip.player.id);
}

// Is the plot this trip is for still this player's, in the same space?
function changed(trip) {
    return plotKeyOf(trip.player.id) !== trip.key || slotOf(trip.key)?.id !== trip.slotId;
}

// The waiting half: from now, LOAD_TICKS for the chunks, a hold after HOLD_AFTER.
function waitHere(trip) {
    const now = system.currentTick;
    trip.phase = "load";
    trip.until = now + LOAD_TICKS;
    trip.holdAt = now + HOLD_AFTER;
}

function begin(player, again, key, slot) {
    const trip = { player, again, key, slotId: slot.id, phase: "tp", until: system.currentTick + TP_TICKS, holdAt: undefined };
    trips.set(player.id, trip);
    ticker ??= every(POLL, "plots.nearplot", sweep);
    return trip;
}

/**
 * `res` is a plot request's answer, `what` the action as a verb ("save", "upgrade"), `again()` the
 * same request from the start, run once the plot is loaded. -> true when `res` was a far refusal and
 * this took it over (the trip started, or a message said why not); false: the caller reports `res`.
 */
export function goLoad(player, res, what, again) {
    if (!res?.far) return false;
    const key = plotKeyOf(player.id);
    const slot = slotOf(key);
    if (!slot) return false;
    if (onTheWay(player)) return true;
    if (inCell(player, slot)) {
        waitHere(begin(player, again, key, slot)); // on it already: nobody is moved
        info(player, `Your plot is still loading - waiting for it, to ${what} it...`);
        return true;
    }
    const far = `Your plot is too far away to ${what} from here`;
    if (inCombat(player)) {
        err(player, `${far}, and you are in combat - wait §f${combatSecondsLeft(player)}s§c, then try again.`);
        return true;
    }
    if (inDuel(player)) {
        err(player, `${far}. Leave the duel first.`);
        return true;
    }
    if (inFight(player)) {
        err(player, `${far}. Leave the boss arena first.`);
        return true;
    }
    // In the map BEFORE the teleport: an admin (no warm-up) arrives inside goToPlot.
    const trip = begin(player, again, key, slot);
    info(player, `${far}. Teleporting you to your plot to load it...`);
    try {
        goToPlot(player, slot, undefined, {
            anyCombat: true,
            still: () => trips.get(player.id) === trip && player.isValid && alive(player) && !changed(trip),
            done: (arrived) => teleported(trip, arrived),
        });
    } catch (e) {
        warnThrottled("plots.nearplot.tp", e);
        end(trip);
        err(player, "Could not take you to your plot - TP to Plot, then try again.");
    }
    return true;
}

// warps.js says how the teleport ended (it already told the player why, except for `still`).
function teleported(trip, arrived) {
    if (trips.get(trip.player.id) !== trip) return;
    if (arrived) return waitHere(trip);
    end(trip);
    if (!trip.player.isValid) return;
    err(trip.player, changed(trip) ? CHANGED : "You did not reach your plot, so nothing was done.");
}

function sweep() {
    const now = system.currentTick;
    for (const trip of [...trips.values()]) {
        const player = trip.player;
        if (!player.isValid) {
            end(trip); // left the game: nothing runs for them
            continue;
        }
        if (trip.phase === "tp") {
            if (now > trip.until) {
                end(trip);
                err(player, "You did not reach your plot, so nothing was done.");
            }
            continue;
        }
        if (changed(trip)) {
            end(trip);
            err(player, CHANGED);
            continue;
        }
        const slot = slotOf(trip.key);
        if (slotLoaded(slot)) {
            end(trip); // out of the map first: the action runs exactly once
            safe("plots.nearplot.run", trip.again)();
            continue;
        }
        if (trip.holdAt !== undefined && now >= trip.holdAt) {
            trip.holdAt = undefined; // looked at once
            if (!inCell(player, slot)) {
                end(trip); // pulled back from the void, or walked off: not theirs to wait for
                err(player, "You are not on your plot any more, so nothing was done.");
                continue;
            }
            if (holdLoaded(slot, HOLD_TICKS)) trip.until = Math.max(trip.until, now + LOAD_TICKS);
        }
        if (now > trip.until) {
            end(trip);
            err(player, "Your plot did not load in time, so nothing was done. Try again.");
        }
    }
}

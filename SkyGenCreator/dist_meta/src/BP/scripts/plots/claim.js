// plots/claim.js — what a player does with their PORTABLE plot: place it into a free space, move
// it, pack it away, save it, trust friends, set its home. The build itself is moved by
// plots/jobs.js; this file only decides whether an operation is allowed, charges for it, and
// reports. The runtime (join / leave, autosave, pending unloads) is in plots/runtime.js.
//
// Every operation works on the player's PLOT KEY (keys.js): their team's plot while they are in a
// team, their own otherwise. Members may load, save, move, pack away and teleport; the owner-only
// things (trust, home, rules, reset, delete) say who CAN when anyone else asks.
import { system, world } from "@minecraft/server";
import { acExempt } from "../anticheat/movement_exempt.js";
import { safe, warnThrottled } from "../core/events.js";
import { addMoney, fmtMoney, getMoney, takeMoney } from "../core/money.js";
import { clamp, duration } from "../core/util.js";
import { gensInBox } from "../gens/storage.js";
import { requestTeleport } from "../world/warps.js";
import { busyFor, isBusy, queueLoad, queueMove, queueSave, queueUnload, slotLoaded } from "./jobs.js";
import {
    displayName,
    isMember,
    isPlotOwner,
    isTeamKey,
    membersOf,
    ownerNameOf,
    plotKeyOf,
    recordTeam,
    rulesOf,
    teamOfKey,
} from "./keys.js";
import { lockStatus } from "./lock.js"; // plot-lock: open / closed for 1h 20m
import { ensureManifest, flushSaves, hasSave, isAreaSave, isCellSave, manifestOf } from "./saves.js";
import { cellBox, isCellSlot, topOf, workBox } from "./cells.js";
import { saveMismatch } from "./restore.js";
import { cfg, freePlots, plotAt, plotName, sizeOfSlot, slotOf, syncRegionOwners, touch } from "./plots.js";

function fail(error) {
    return { ok: false, error };
}

export function plotsEnabled() {
    return cfg().enabled !== false;
}

/** A free space is one nobody holds AND nobody is currently loading into. */
export function availablePlots() {
    return freePlots().filter((s) => !s.reserved && !isBusy(s.id));
}

/** The first free space; with a plot key, the first one that plot can go into. */
export function firstFreePlot(key) {
    return key === undefined ? availablePlots()[0] : claimablePlots(key)[0];
}

/** Free spaces this plot can go into (a full-cell save needs a cell space). */
export function claimablePlots(key) {
    const m = manifestOf(key);
    return availablePlots().filter((s) => !saveMismatch(m, s));
}

/** The claimable free space nearest the player (their dimension first), or undefined. */
export function nearestFreePlot(player, key = plotKeyOf(player.id)) {
    const p = player.location;
    let best;
    let bestD = Infinity;
    for (const s of claimablePlots(key)) {
        const cx = (s.min.x + s.max.x) / 2;
        const cz = (s.min.z + s.max.z) / 2;
        const d = (s.dim === player.dimension.id ? 0 : 1e12) + (cx - p.x) ** 2 + (cz - p.z) ** 2;
        if (d < bestD) {
            bestD = d;
            best = s;
        }
    }
    return best;
}

/** Turn a failed job into something a player can act on. */
export function loadError(out) {
    if (out.reason === "unloaded") return "That space is not loaded right now — get closer to it and try again.";
    if (out.reason === "size") return "Your saved plot does not fit that space. Ask an admin for a matching one.";
    if (out.reason === "height") {
        return "Your build is too tall for that space: its ground is higher, so the top of your build would be above the build limit. Pick a space with lower ground.";
    }
    if (out.reason === "cell") return "Your plot needs a space with its own 64x64 cell, and that one is too close to another. Pick another space.";
    if (out.reason === "dimension") return "That space is in a dimension that does not exist any more.";
    return `The plot could not be changed: ${out.error ?? "unknown error"}.`;
}

/** undefined when this player may do the owner-only things on their plot, else why not. */
export function ownerOnly(player, key = plotKeyOf(player.id)) {
    if (isPlotOwner(player.id, key)) return undefined;
    return `Only the team owner (§f${ownerNameOf(key)}§c) can do that.`;
}

// ---------------------------------------------------------------------------------------------
// Load / move / unload / save
// ---------------------------------------------------------------------------------------------

/**
 * Put this player's plot (their team's, if they are in one) into `slot`. Deliberately one
 * synchronous block from the "is it free" check to the reservation: two players tapping the same
 * free space in the same tick both run this, and the second one has to see the first one's.
 */
export function requestLoad(player, slot, done) {
    if (!plotsEnabled()) return fail("Plots are turned off on this server.");
    if (!slot) return fail("That plot space no longer exists.");
    const key = plotKeyOf(player.id);
    const name = displayName(key, player.name);
    const mine = slotOf(key);
    if (mine?.id === slot.id) return fail("Your plot is already here.");
    // One operation per plot at a time, whichever space it is on.
    if (busyFor(key)) return fail("Your plot is busy being moved — try again in a moment.");
    if (slot.ownerId) return fail(`${plotName(slot)} is taken by §f${slot.ownerName}§c.`);
    if (slot.noClaim) return fail(`${plotName(slot)} is not open to claims.`);
    if (slot.reserved || isBusy(slot.id)) return fail(`${plotName(slot)} is busy — try again in a moment.`);
    if (mine && isBusy(mine.id)) return fail("Your plot is busy — try again in a moment.");
    const m = manifestOf(key);
    const mismatch = saveMismatch(m, slot);
    if (mismatch === "cell" || mismatch === "height") return fail(loadError({ reason: mismatch }));
    if (mismatch) {
        return fail(
            `Your saved plot is ${m.size.x}x${m.size.y}x${m.size.z} but that space is ` +
                `${sizeOfSlot(slot).x}x${sizeOfSlot(slot).y}x${sizeOfSlot(slot).z}. Ask an admin for a matching space.`,
        );
    }

    // The price is for owning a plot at all, so it is charged once, the first time ever (for a
    // team plot: to the member who first places it). m.paid remembers that.
    const price = m?.paid ? 0 : Math.max(0, slot.price ?? 0);
    if (price > 0 && !takeMoney(player, price)) {
        return fail(`A plot costs ${fmtMoney(price)} — you have ${fmtMoney(getMoney(player))}.`);
    }

    slot.reserved = player.id;
    touch();
    const finish = (res) => {
        slot.reserved = undefined;
        touch();
        if (res.ok) {
            const paid = ensureManifest(key, name);
            if (!paid.paid) {
                paid.paid = true;
                flushSaves();
            }
        } else if (price > 0 && player.isValid) {
            addMoney(player, price, false);
        }
        done?.(res);
    };
    const queued = mine ? queueMove(mine, slot, key, name, finish) : queueLoad(slot, key, name, finish);
    if (!queued.ok) {
        slot.reserved = undefined;
        touch();
        if (price > 0) addMoney(player, price, false);
        return queued;
    }
    ensureManifest(key, name);
    if (isTeamKey(key)) recordTeam(key); // the team plot knows its team (and whom it goes to on disband)
    return { ok: true, price, moving: !!mine, slot, key };
}

/** Save + clear the space, keep the save. Any member may pack the plot away. */
export function requestUnload(player, done) {
    const slot = slotOf(plotKeyOf(player.id));
    if (!slot) return fail("Your plot is not placed anywhere right now.");
    if (isBusy(slot.id)) return fail(`${plotName(slot)} is busy — try again in a moment.`);
    if (!slotLoaded(slot)) {
        slot.pending = true;
        touch();
        return fail(`${plotName(slot)} is too far away to save right now. It will pack itself away as soon as it loads.`);
    }
    return queueUnload(slot, done);
}

// `far: true`: refused only because the chunks are not loaded (plots/nearplot.js takes the player there).
export function requestSaveNow(player, done) {
    const slot = slotOf(plotKeyOf(player.id));
    if (!slot) return fail("Your plot is not placed anywhere right now.");
    if (isBusy(slot.id)) return fail(`${plotName(slot)} is busy — try again in a moment.`);
    if (!slotLoaded(slot)) return { ...fail("You are too far from your plot for the game to read its blocks."), far: true };
    return queueSave(slot, done);
}

/**
 * TP to Plot: straight there when it is placed, otherwise it is placed in the first free space
 * first and the teleport follows when that finishes. Both go through the warm-up engine.
 * -> { ok, loading?, slot? } | { ok: false, error }
 */
export function tpToPlot(player) {
    const key = plotKeyOf(player.id);
    const slot = slotOf(key);
    if (slot) {
        goToPlot(player, slot);
        return { ok: true, slot };
    }
    const free = claimablePlots(key)[0];
    if (!free) return fail("Every plot space is taken right now — try again later.");
    const res = requestLoad(player, free, (out) => {
        if (!player.isValid) return;
        if (out.ok) goToPlot(player, free);
        else if (out.reason === "unloaded") player.sendMessage("§cThat space is not loaded right now — try again.");
        else player.sendMessage(`§c${out.error ? `The plot could not be placed: ${out.error}.` : loadError(out)}`);
    });
    if (!res.ok) return res;
    return { ok: true, loading: true, slot: free, price: res.price };
}

// ---------------------------------------------------------------------------------------------
// Trust and home (owner-only)
// ---------------------------------------------------------------------------------------------

// The trusted list belongs to the PLOT, not the space, so it is written to the manifest at once
// and travels with the build even if the next save never happens.
function persistTrust(key, list) {
    const m = ensureManifest(key, displayName(key));
    m.trusted = list.map((t) => ({ id: t.id, name: t.name }));
    flushSaves();
}

export function trustedList(key) {
    const slot = slotOf(key);
    if (slot) return slot.trusted ?? [];
    return manifestOf(key)?.trusted ?? [];
}

export function trustPlayer(player, target) {
    const key = plotKeyOf(player.id);
    const denied = ownerOnly(player, key);
    if (denied) return fail(denied);
    if (target.id === player.id) return fail("It is your plot — you do not need to trust yourself.");
    if (isMember(target.id, key)) return fail(`§f${target.name}§c is on your team — they can already build here.`);
    const list = [...trustedList(key)];
    if (list.some((t) => t.id === target.id)) return fail(`§f${target.name}§c is already trusted.`);
    list.push({ id: target.id, name: target.name });
    const slot = slotOf(key);
    if (slot) {
        slot.trusted = list;
        syncRegionOwners(slot);
        touch();
    }
    persistTrust(key, list);
    return { ok: true, name: target.name };
}

/** By name, so a player who has gone offline (or renamed) can still be removed. */
export function untrustPlayer(player, name) {
    const key = plotKeyOf(player.id);
    const denied = ownerOnly(player, key);
    if (denied) return fail(denied);
    const list = [...trustedList(key)];
    const want = String(name ?? "").toLowerCase();
    const i = list.findIndex((t) => t.name.toLowerCase() === want);
    if (i < 0) return fail(`"${name}" is not trusted on your plot.`);
    const [gone] = list.splice(i, 1);
    const slot = slotOf(key);
    if (slot) {
        slot.trusted = list;
        syncRegionOwners(slot);
        touch();
    }
    persistTrust(key, list);
    return { ok: true, name: gone.name };
}

export function setPlotHome(player) {
    const key = plotKeyOf(player.id);
    const denied = ownerOnly(player, key);
    if (denied) return fail(denied);
    const slot = slotOf(key);
    if (!slot) return fail("Place your plot in a space first (TP to Plot).");
    if (slot.dim !== player.dimension.id || plotAt(player.dimension, player.location) !== slot) {
        return fail("Stand on your plot to set its home.");
    }
    const pos = player.location;
    // RELATIVE to the cell's corner (a legacy space: its box), so the home comes with the plot.
    const o = homeOrigin(slot);
    slot.home = { x: pos.x - o.x, y: pos.y - o.y, z: pos.z - o.z };
    touch();
    const m = ensureManifest(key, displayName(key));
    m.home = { ...slot.home };
    // The frame must match the save it is stored with; the next save rewrites both anyway.
    if (isCellSlot(slot) && (isAreaSave(m) || isCellSave(m) || !m.gen)) m.homeAt = "cell";
    else delete m.homeAt;
    flushSaves();
    return { ok: true };
}

// Where TP to Plot lands: the saved home, else the middle of the space on top of the highest
// solid block. An empty column (a space nobody has built on yet) has nothing to stand on, which
// in a void world means falling for ever - so one glass block is left under the arrival point.
export function homeOrigin(slot) {
    return isCellSlot(slot) ? cellBox(slot).min : slot.min;
}

export function homeDest(slot) {
    if (slot.home) {
        const o = homeOrigin(slot);
        return { dim: slot.dim, pos: { x: o.x + slot.home.x, y: o.y + slot.home.y, z: o.z + slot.home.z }, rot: { x: 0, y: 0 } };
    }
    const x = Math.floor((slot.min.x + slot.max.x) / 2);
    if (isCellSlot(slot)) {
        // The owner: "dont tp the player to the bottom of the plot". The middle of a plot can be a pit,
        // so land on the SURFACE: the middle of the north edge, on the ground, facing into the plot
        // (yaw 0 = south). Only when something stands on that spot, on top of it.
        const pos = { x: x + 0.5, y: slot.groundY + 1, z: slot.min.z + 0.5 };
        try {
            const dim = world.getDimension(slot.dim);
            const feet = dim.getBlock({ x, y: pos.y, z: slot.min.z });
            const head = dim.getBlock({ x, y: pos.y + 1, z: slot.min.z });
            if ((feet && !feet.isAir) || (head && !head.isAir)) {
                const top = dim.getTopmostBlock({ x, z: slot.min.z }, slot.groundY);
                if (top) pos.y = clamp(top.location.y + 1, slot.groundY + 1, slot.max.y);
            } else {
                // nothing to stand on yet (a space with no ground): one glass block, as before
                const under = dim.getBlock({ x, y: pos.y - 1, z: slot.min.z });
                if (under?.isAir) under.setType("minecraft:glass");
            }
        } catch (e) {
            warnThrottled("plots.homeDest", e); // unloaded chunk: the surface spot above is still right
        }
        return { dim: slot.dim, pos, rot: { x: 0, y: 0 } };
    }
    const z = Math.floor((slot.min.z + slot.max.z) / 2);
    const floor = slot.min.y;
    let y = clamp(floor + 1, slot.min.y + 1, slot.max.y);
    try {
        const dim = world.getDimension(slot.dim);
        const top = dim.getTopmostBlock({ x, z }, slot.min.y);
        if (top && top.location.y <= slot.max.y) y = clamp(top.location.y + 1, slot.min.y, slot.max.y);
        else if (!top) {
            const under = dim.getBlock({ x, y: y - 1, z });
            if (under?.isAir) under.setType("minecraft:glass");
        }
    } catch (e) {
        warnThrottled("plots.homeDest", e); // unloaded chunk: the fallback above still teleports
    }
    return { dim: slot.dim, pos: { x: x + 0.5, y, z: z + 0.5 }, rot: { x: 0, y: 0 } };
}

/** Teleport through the shared warm-up engine (refused in combat, instant for admins). `opts`: requestTeleport's. */
export function goToPlot(player, slot, label = plotName(slot), opts = undefined) {
    const dest = homeDest(slot);
    const done = (arrived) => {
        if (arrived) unstickLater(player, dest);
        opts?.done?.(arrived);
    };
    requestTeleport(player, dest, label, { ...opts, done });
}

// The landing is worked out BEFORE the teleport - from far away, where the plot's chunk is not loaded,
// homeDest() cannot see what was built on that spot since - so it can be inside a wall. Once the chunk
// is in (looked at every UNSTICK_POLL ticks, UNSTICK_TRIES times), a player still standing where they
// landed with a solid block at their feet or head goes on TOP of that column, as homeDest() puts them
// when it can see: never into the first gap above, which could be a visitor inside a sealed room.
const UNSTICK_POLL = 5;
const UNSTICK_TRIES = 8;

function solid(block) {
    try {
        return block.isSolid === true;
    } catch {
        return false;
    }
}

// -> a location to move to, null (nothing to do: free, or they moved on), undefined (not loaded yet).
function spotOnTop(player, dest) {
    const l = player.location;
    const d = dest.pos;
    if (player.dimension.id !== dest.dim || Math.abs(l.x - d.x) > 1 || Math.abs(l.z - d.z) > 1 || Math.abs(l.y - d.y) > 2) return null;
    const dim = player.dimension;
    const x = Math.floor(l.x);
    const z = Math.floor(l.z);
    const y = Math.floor(l.y);
    let feet;
    let head;
    let top;
    try {
        feet = dim.getBlock({ x, y, z });
        head = dim.getBlock({ x, y: y + 1, z });
        top = feet && head ? dim.getTopmostBlock({ x, z }) : undefined; // the whole column's top
    } catch {
        return undefined; // unloaded (or outside the world)
    }
    if (!feet || !head) return undefined;
    if (!solid(feet) && !solid(head)) return null;
    if (!top || top.location.y + 2 > topOf(dest.dim)) return null; // built to the limit: nowhere better
    return { x: l.x, y: top.location.y + 1, z: l.z };
}

function unstickLater(player, dest, tries = UNSTICK_TRIES) {
    system.runTimeout(
        safe("plots.unstick", () => {
            if (!player.isValid) return;
            const to = spotOnTop(player, dest);
            if (to === undefined && tries > 1) return unstickLater(player, dest, tries - 1);
            if (!to) return;
            acExempt(player, "move", 40); // lifted out of a wall on the plot home they landed on: not a movement cheat
            player.teleport(to, { dimension: player.dimension, rotation: player.getRotation() });
        }),
        UNSTICK_POLL,
    );
}

// ---------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------

export function describeSlot(slot) {
    const size = sizeOfSlot(slot);
    const dims = isCellSlot(slot) ? `${size.x}x${size.z}, 64x64 cell` : `${size.x}x${size.y}x${size.z}`;
    const state = slot.pending
        ? "§epending unload"
        : slot.ownerId
          ? `§f${slot.ownerName}§7's plot`
          : slot.reserved
            ? "§eloading…"
            : "§afree";
    return (
        `§6${plotName(slot)}§7 (${dims})\n` +
        `§7State: ${state}\n` +
        `§7Price: §f${fmtMoney(Math.max(0, slot.price ?? 0))}`
    );
}

/** The plot info card: where it is, how old the save is, what is inside it, its rules. */
export function describeMyPlot(player) {
    const key = plotKeyOf(player.id);
    const slot = slotOf(key);
    const m = manifestOf(key);
    const lines = [];
    const team = teamOfKey(key);
    if (team) lines.push(`§7Team plot of §a${team.name}§7 (§f${team.members.length}§7 members).`);
    if (slot) lines.push(`§7Placed in §e${plotName(slot)}§7.`);
    else if (m?.gen) lines.push("§7It is §asaved§7 and packed away. TP to Plot places it.");
    else lines.push("§7No plot yet. TP to Plot places a brand new one in a free space.");
    lines.push(`§7Last saved: §f${m?.savedAt ? `${duration((Date.now() - m.savedAt) / 1000)} ago` : "never"}`);
    const w = slot ? sizeOfSlot(slot) : m?.area ? { x: m.area.w, z: m.area.d } : m?.size;
    if (w) lines.push(`§7Build area: §f${w.x}x${w.z}${slot?.level || m?.level ? ` §7(${slot?.level ?? m?.level} upgrade(s))` : ""}`);
    if (slot) {
        const box = workBox(slot);
        lines.push(`§7Gens on it: §f${gensInBox(slot.dim, box.min, box.max).length}`);
    }
    // Only while the plot is packed away: gens on a placed plot are standing in the world.
    const parked = slot ? 0 : (m?.gensLive ? 0 : (m?.gens?.length ?? 0));
    if (parked) lines.push(`§7Gens travelling with it: §f${parked}`);
    const trusted = trustedList(key);
    lines.push(`§7Trusted: §f${trusted.length ? trusted.map((t) => t.name).join(", ") : "nobody"}`);
    const r = rulesOf(key);
    lines.push(`§7Visitors: ${lockStatus(key)}§7 · PvP: ${r.noPvp ? "§aoff" : "§con"}`);
    if (team) lines.push(`§7Share gens with the team: ${r.shareGens ? "§aon" : "§coff"}`);
    if (team && hasSave(player.id)) lines.push("§8Your own plot is saved and put away while you are in a team.");
    return lines.join("\n");
}

/** "shared by all N members." / "yours." - the second half of the menu's Plot line. */
export function sharedText(key) {
    if (!isTeamKey(key)) return "yours.";
    const n = membersOf(key).length;
    return `shared by all ${n} member${n === 1 ? "" : "s"}.`;
}

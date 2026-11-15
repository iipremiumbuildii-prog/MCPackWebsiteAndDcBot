// social/tpa.js — /tpa, /tpahere, /tpaccept, /tpdeny and the "Teleport Requests" GUI (group "travel").
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every } from "../core/events.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { isAdmin } from "../core/perm.js";
import { teleportBlocked, teleportBlockedMessage } from "../world/combat.js";
import { isVanished } from "../staff/config.js";
import { acExempt } from "../anticheat/movement_exempt.js";

const store = new Store("social_tpa_settings", () => ({ enabled: true, cooldownSeconds: 10 }));
export function tpaSettings() {
    return store.data;
}
export function saveTpaSettings() {
    store.save();
}

const WARMUP_TICKS = 60; // 3 seconds

const pending = new Map(); // targetId -> { fromId, fromName, mode: "to"|"here", deadline }
const cooldowns = new Map(); // requesterId -> tick after which another request may be sent
const warmup = new Map(); // movingPlayerId -> { start, dim, deadline, toId, toName }

function findOnlinePlayer(name) {
    const key = String(name ?? "").toLowerCase();
    return world.getAllPlayers().find((p) => p.name.toLowerCase() === key && !isVanished(p));
}

function isExpired(entry) {
    return system.currentTick > entry.deadline;
}

function purge(targetId) {
    const e = pending.get(targetId);
    if (e && isExpired(e)) pending.delete(targetId);
}

// pvp/duels.js is being written by another builder against the spec's signature. A dynamic,
// runtime-only import (rather than a static one) means a module that does not exist yet - or
// briefly throws while it is mid-edit - cannot take tpa down with it; either way we just treat it
// as "not in a duel".
async function inDuelSafe(player) {
    try {
        const mod = await import("../pvp/duels.js");
        return !!mod.inDuel?.(player);
    } catch {
        return false;
    }
}

// Checked when a request is sent AND again when it is accepted, for both sides: a fight can start
// in between. teleportBlocked() is 0 unless the combatTeleportBlock rule is live right now.
async function blocked(a, b) {
    const mine = teleportBlocked(a);
    if (mine > 0) return teleportBlockedMessage(mine);
    const theirs = teleportBlocked(b);
    if (theirs > 0) return `${b.name} is in combat — they can teleport in §f${theirs}s§c.`;
    if ((await inDuelSafe(a)) || (await inDuelSafe(b))) return "You cannot use teleport requests during a duel.";
    return undefined;
}

// mode: "to" (player teleports to target) | "here" (target teleports to player)
export async function sendRequest(player, targetName, mode) {
    if (!tpaSettings().enabled) return { ok: false, error: "Teleport requests are disabled." };
    const target = findOnlinePlayer(targetName);
    if (!target) return { ok: false, error: "That player is not online." };
    if (target.id === player.id) return { ok: false, error: "You cannot send a request to yourself." };
    const cd = cooldowns.get(player.id);
    if (cd !== undefined && system.currentTick < cd) {
        return { ok: false, error: `Wait ${Math.ceil((cd - system.currentTick) / 20)}s before sending another request.` };
    }
    purge(target.id);
    if (pending.has(target.id)) return { ok: false, error: `${target.name} already has a pending request.` };
    const reason = await blocked(player, target);
    if (reason) return { ok: false, error: reason };
    pending.set(target.id, { fromId: player.id, fromName: player.name, mode, deadline: system.currentTick + 60 * 20 });
    cooldowns.set(player.id, system.currentTick + tpaSettings().cooldownSeconds * 20);
    info(target, `${player.name} wants to ${mode === "here" ? "bring you to them" : "teleport to you"}. Use /tpaccept or /tpdeny.`);
    return { ok: true, target };
}

function startWarmup(mover, dest) {
    warmup.set(mover.id, {
        start: { ...mover.location },
        dim: mover.dimension.id,
        deadline: system.currentTick + WARMUP_TICKS,
        toId: dest.id,
        toName: dest.name,
    });
    info(mover, `Teleporting to ${dest.name} in 3s. Don't move.`);
}

export async function acceptRequest(player) {
    purge(player.id);
    const entry = pending.get(player.id);
    if (!entry) return { ok: false, error: "You have no pending teleport request." };
    pending.delete(player.id);
    const from = world.getAllPlayers().find((p) => p.id === entry.fromId);
    if (!from) return { ok: false, error: `${entry.fromName} is no longer online.` };
    const reason = await blocked(player, from);
    if (reason) return { ok: false, error: reason };
    const mover = entry.mode === "here" ? player : from;
    const dest = entry.mode === "here" ? from : player;
    startWarmup(mover, dest);
    return { ok: true, from };
}

export function denyRequest(player) {
    purge(player.id);
    const entry = pending.get(player.id);
    pending.delete(player.id);
    if (!entry) return { ok: false, error: "You have no pending teleport request." };
    const from = world.getAllPlayers().find((p) => p.id === entry.fromId);
    if (from) info(from, `${player.name} denied your teleport request.`);
    return { ok: true };
}

export function getPendingFor(player) {
    purge(player.id);
    return pending.get(player.id);
}

/** /reset (social/reset.js): requests to and from the player, their cooldown and any warm-up. */
export function forgetTpa(playerId) {
    pending.delete(playerId);
    for (const [target, e] of pending) if (e.fromId === playerId) pending.delete(target);
    cooldowns.delete(playerId);
    warmup.delete(playerId);
}

function moved(a, b) {
    return Math.abs(a.x - b.x) > 0.3 || Math.abs(a.y - b.y) > 0.3 || Math.abs(a.z - b.z) > 0.3;
}

every(5, "social.tpa.warmup", () => {
    for (const player of world.getAllPlayers()) {
        const w = warmup.get(player.id);
        if (!w) continue;
        if (player.dimension.id !== w.dim || moved(player.location, w.start)) {
            warmup.delete(player.id);
            err(player, "Teleport cancelled - you moved.");
            continue;
        }
        // Same rule as world/warps.js: getting hit mid-count cancels it, or the warm-up is a free
        // escape from the fight.
        const blockedFor = teleportBlocked(player);
        if (blockedFor > 0) {
            warmup.delete(player.id);
            err(player, teleportBlockedMessage(blockedFor));
            continue;
        }
        if (system.currentTick >= w.deadline) {
            warmup.delete(player.id);
            const dest = world.getAllPlayers().find((p) => p.id === w.toId);
            if (!dest) {
                err(player, `${w.toName} is no longer online.`);
                continue;
            }
            acExempt(player, "move", 40); // a tpa to someone a few blocks away: not a movement cheat
            player.teleport(dest.location, { dimension: dest.dimension });
            ok(player, `Teleported to ${dest.name}.`);
        }
    }
});

world.beforeEvents.playerLeave.subscribe((ev) => {
    warmup.delete(ev.player.id);
    pending.delete(ev.player.id);
    cooldowns.delete(ev.player.id);
});

// ---------------------------------------------------------------------------------------------
// GUI
// ---------------------------------------------------------------------------------------------

export function openTpaMenu(player, back) {
    const entry = getPendingFor(player);
    if (entry) return openPendingMenu(player, entry, back);
    return openPickPlayer(player, back);
}

function openPendingMenu(player, entry, back) {
    return menu(player, {
        title: "Teleport Request",
        body: `§f${entry.fromName}§7 wants to ${entry.mode === "here" ? "bring you to them" : "teleport to you"}.`,
        buttons: [
            {
                text: "§aAccept",
                run: async () => {
                    const r = await acceptRequest(player);
                    if (!r.ok) err(player, r.error);
                    return back();
                },
            },
            {
                text: "§cDeny",
                run: () => {
                    denyRequest(player);
                    return back();
                },
            },
        ],
        back,
    });
}

function openPickPlayer(player, back) {
    const online = world.getAllPlayers().filter((p) => p.id !== player.id && !isVanished(p));
    return menu(player, {
        title: "Teleport Requests",
        body: online.length ? "§7Pick a player." : "§7No other players online.",
        buttons: online.map((p) => ({ text: p.name, run: () => openRequestOptions(player, p, back) })),
        back,
    });
}

function openRequestOptions(player, target, back) {
    return menu(player, {
        title: target.name,
        buttons: [
            {
                text: "Teleport to them",
                run: async () => {
                    const r = await sendRequest(player, target.name, "to");
                    if (r.ok) ok(player, `Request sent to ${r.target.name}.`);
                    else err(player, r.error);
                    return back();
                },
            },
            {
                text: "Bring them here",
                run: async () => {
                    const r = await sendRequest(player, target.name, "here");
                    if (r.ok) ok(player, `Request sent to ${r.target.name}.`);
                    else err(player, r.error);
                    return back();
                },
            },
        ],
        back,
    });
}

export const tpaPlayerMenu = { text: "Teleport Requests", icon: "textures/items/ender_pearl", group: "travel", open: openTpaMenu };

async function openTpaAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const s = tpaSettings();
    const res = await modal(player, {
        title: "Teleport Requests",
        fields: [
            { key: "enabled", type: "toggle", label: "Teleport requests enabled", value: s.enabled },
            { key: "cooldownSeconds", type: "slider", label: "Cooldown between requests (seconds)", min: 0, max: 120, value: s.cooldownSeconds },
        ],
    });
    if (!res) return back();
    s.enabled = res.enabled;
    s.cooldownSeconds = res.cooldownSeconds;
    saveTpaSettings();
    ok(player, "Teleport request settings saved.");
    return back();
}
export const tpaAdminMenu = { text: "Teleport Requests", icon: "textures/items/ender_pearl", open: openTpaAdmin };

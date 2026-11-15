// crates/open.js - opening a crate: the key is taken first, the reward is rolled at once and written
// down as "pending", a ~2 s roll plays on the ACTION BAR (the scoreboard owns the title channel),
// and the reward is handed over when the roll ends. A player who leaves (or a script reload) during
// the roll gets the pending reward on their next join, so a used key is never a lost reward.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { describeReward, giveReward, rollReward } from "../core/rewards.js";
import { err, ok, PREFIX, sound } from "../core/ui.js";
import { grantKeys } from "./keys.js";
import {
    addPending, addVirtualKeys, claimPending, countOpened, DEFAULT_SOUND, displayName, getCrate,
    plainName, takeAllPending, takeVirtualKeys,
} from "./store.js";

export const MULTI_MAX = 10;
// Ticks between roll frames: fast at first, slowing down - 45 ticks, about 2.25 s in all.
const ROLL_STEPS = [2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7];
const opening = new Set(); // player ids with a roll on screen

let random = Math.random;

/** Tests pass a seeded generator; the game uses Math.random. */
export function setCrateRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

export function isOpening(player) {
    return opening.has(player.id);
}

function weightOf(r) {
    return Math.max(0, r.weight ?? 1);
}

/** A reward's chance in its crate as a number from 0 to 100. */
export function chancePercent(crate, reward) {
    const total = crate.rewards.reduce((s, r) => s + weightOf(r), 0);
    return total > 0 ? (weightOf(reward) / total) * 100 : 0;
}

function pctText(p) {
    return `${p < 10 ? p.toFixed(1) : Math.round(p)}%`;
}

function actionBar(player, text) {
    try {
        player.onScreenDisplay.setActionBar(text);
    } catch {
        // the player left between frames - finish() handles it
    }
}

function effects(player, crate, at) {
    sound(player, crate.openSound || DEFAULT_SOUND);
    if (!at) return;
    try {
        const p = at.location;
        at.dimension.spawnParticle("minecraft:totem_particle", { x: p.x + 0.5, y: p.y + 1.2, z: p.z + 0.5 });
    } catch (e) {
        warnThrottled("crates.particle", e);
    }
}

function maybeBroadcast(player, crate, reward) {
    const pct = chancePercent(crate, reward);
    if (!(crate.broadcastBelow > 0) || pct >= crate.broadcastBelow) return;
    world.sendMessage(
        `${PREFIX}§e${player.name} §7won ${describeReward(reward)}§r §7from the ${displayName(crate)} §7crate! §8(${pctText(pct)})`,
    );
}

// Give back what was spent when a reward could not be handed over (a broken reward).
function refund(player, crate, source, n) {
    if (source === "virtual") addVirtualKeys(player, crate.id, n);
    else grantKeys(player, crate, n, false);
}

function deliver(player, crate, reward, source) {
    if (giveReward(player, reward)) return true;
    refund(player, crate, source, 1);
    err(player, "That reward could not be given, so your key was returned. Please tell an admin.");
    return false;
}

function finish(player, playerId, crate, reward, token, source, at) {
    opening.delete(playerId);
    if (!player.isValid) return; // stays pending; handed over on the next join
    if (!claimPending(playerId, token)) return; // already delivered (a reload handed it over)
    const live = getCrate(crate.id) ?? crate;
    if (!deliver(player, live, reward, source)) return;
    actionBar(player, `§6» §r${describeReward(reward)} §6«`);
    effects(player, live, at);
    ok(player, `You won ${describeReward(reward)}§r§a from the ${displayName(live)}§a crate!`);
    maybeBroadcast(player, live, reward);
    countOpened(live.id, 1);
}

/** One key already taken: roll, animate, give. */
export function openAnimated(player, crate, source, at) {
    const reward = rollReward(crate.rewards, random);
    if (!reward) {
        refund(player, crate, source, 1);
        err(player, "This crate has no rewards yet - your key was returned.");
        return;
    }
    const playerId = player.id;
    const token = addPending(playerId, crate.id, reward);
    opening.add(playerId);
    const pool = crate.rewards;
    let step = 0;
    const frame = () => {
        try {
            if (!player.isValid || step >= ROLL_STEPS.length) {
                finish(player, playerId, crate, reward, token, source, at);
                return;
            }
            const shown = pool[Math.floor(Math.random() * pool.length)];
            actionBar(player, `§8» §r${describeReward(shown)} §8«`);
            sound(player, "note.pling", 0.6 + step * 0.1);
            system.runTimeout(frame, ROLL_STEPS[step++]);
        } catch (e) {
            // never leave a player locked out of crates because one frame failed
            warnThrottled("crates.roll", e);
            finish(player, playerId, crate, reward, token, source, at);
        }
    };
    frame();
}

/** `n` keys already taken: roll them all, give them all, one summary. */
export function openMany(player, crate, n, source, at) {
    const won = [];
    let failed = 0;
    for (let i = 0; i < n; i++) {
        const reward = rollReward(crate.rewards, random);
        if (reward && giveReward(player, reward)) {
            won.push(reward);
            maybeBroadcast(player, crate, reward);
        } else failed++;
    }
    if (failed) {
        refund(player, crate, source, failed);
        err(player, `${failed} reward${failed === 1 ? "" : "s"} could not be given, so ${failed === 1 ? "that key was" : "those keys were"} returned.`);
    }
    if (!won.length) return;
    const counts = new Map();
    for (const r of won) {
        const text = describeReward(r);
        counts.set(text, (counts.get(text) ?? 0) + 1);
    }
    const lines = [...counts.entries()].map(([text, c]) => `§7- ${c > 1 ? `§f${c}× ` : ""}${text}`);
    player.sendMessage(`${PREFIX}§aYou opened ${won.length} ${displayName(crate)}§a crate${won.length === 1 ? "" : "s"}:\n${lines.join("\n")}`);
    actionBar(player, `§6Opened ${won.length} ${plainName(crate)} crate${won.length === 1 ? "" : "s"}`);
    effects(player, crate, at);
    countOpened(crate.id, won.length);
}

/** Open with virtual keys (from the crate's form). Returns false when refused. */
export function openVirtual(player, crateId, count, at) {
    const crate = getCrate(crateId);
    if (!crate) return false;
    if (!crate.rewards.length) {
        err(player, "This crate has no rewards yet.");
        return false;
    }
    if (isOpening(player)) {
        err(player, "Wait for your crate to finish opening.");
        return false;
    }
    const n = Math.max(1, Math.min(MULTI_MAX, Math.floor(count)));
    if (!takeVirtualKeys(player, crate.id, n)) {
        err(player, "You do not have enough virtual keys for that.");
        return false;
    }
    if (n === 1) openAnimated(player, crate, "virtual", at);
    else openMany(player, crate, n, "virtual", at);
    return true;
}

/** Rewards rolled for this player that never reached them (left mid-roll, or a reload). */
export function deliverPending(player) {
    const list = takeAllPending(player.id);
    for (const e of list) {
        const crate = getCrate(e.crate);
        if (giveReward(player, e.r)) {
            ok(player, `You won ${describeReward(e.r)}§r§a from the ${crate ? displayName(crate) : "crate"}§a while you were away!`);
            if (crate) countOpened(crate.id, 1);
        } else {
            err(player, "A crate reward you won could not be given. Please tell an admin.");
        }
    }
    return list.length;
}

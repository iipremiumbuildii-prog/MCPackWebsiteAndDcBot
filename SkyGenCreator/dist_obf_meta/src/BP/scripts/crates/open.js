// crates/open.js - opening a crate: what paid for it (a key, a virtual key or a code) is taken
// first, the reward is rolled at once and written down as "pending", the roll plays (spin.js: the
// action bar, and the crate's label when opened at its block), and the reward is handed over when
// the roll ends. A player who leaves (or a script reload) during the roll gets the pending reward
// on their next join, so a used key or code is never a lost reward.
import { world } from "@minecraft/server";
import { describeReward, giveReward, rollReward } from "../core/rewards.js";
import { err, ok, PREFIX } from "../core/ui.js";
import { grantKeys } from "./keys.js";
import { actionBar, flashLine, playSpin, winEffects } from "./spin.js";
import {
    acceptsKeys, addPending, addVirtualKeys, claimPending, countOpened, displayName, flushPending, getCrate,
    plainName, takeAllPending, takeVirtualKeys,
} from "./store.js";

export const MULTI_MAX = 10;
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

function maybeBroadcast(player, crate, reward) {
    const pct = chancePercent(crate, reward);
    if (!(crate.broadcastBelow > 0) || pct >= crate.broadcastBelow) return;
    world.sendMessage(
        `${PREFIX}§e${player.name} §7won ${describeReward(reward)}§r §7from the ${displayName(crate)} §7crate! §8(${pctText(pct)})`,
    );
}

// `source` is what paid for the opening: "key" (items), "virtual", or a code
// ({ kind: "code", undo() } from redeem.js). A reward that cannot be handed over gives it back.
function refund(player, crate, source, n) {
    if (source?.kind === "code") source.undo();
    else if (source === "virtual") addVirtualKeys(player, crate.id, n);
    else grantKeys(player, crate, n, false);
}

function returnedText(source) {
    return source?.kind === "code" ? "your code was not used up" : "your key was returned";
}

function deliver(player, crate, reward, source) {
    if (giveReward(player, reward)) return true;
    refund(player, crate, source, 1);
    err(player, `That reward could not be given, so ${returnedText(source)}. Please tell an admin.`);
    return false;
}

// The end of one roll. True when the reward reached the player just now.
function finish(player, playerId, crate, reward, token, source) {
    opening.delete(playerId);
    if (!player.isValid) return false; // stays pending; handed over on the next join
    if (!claimPending(playerId, token)) return false; // already delivered (a reload handed it over)
    const live = getCrate(crate.id) ?? crate;
    if (!deliver(player, live, reward, source)) return false;
    ok(player, `You won ${describeReward(reward)}§r§a from the ${displayName(live)}§a crate!`);
    maybeBroadcast(player, live, reward);
    countOpened(live.id, 1);
    return true;
}

/** One key (or code) already taken: roll, animate, give. `at` = the crate block, if opened at one. */
export function openAnimated(player, crate, source, at) {
    const reward = rollReward(crate.rewards, random);
    if (!reward) {
        refund(player, crate, source, 1);
        err(player, `This crate has no rewards yet - ${returnedText(source)}.`);
        return;
    }
    const playerId = player.id;
    const token = addPending(playerId, crate.id, reward);
    if (source?.kind === "code") flushPending(); // the code's use is on disk already
    opening.add(playerId);
    playSpin({ player, crate, reward, at, done: () => finish(player, playerId, crate, reward, token, source) });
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
    const what = `${won.length} ${plainName(crate)} crate${won.length === 1 ? "" : "s"}`;
    actionBar(player, `§6Opened ${what}`);
    flashLine(at, `§e${player.name} §6opened ${what}!`);
    winEffects(player, crate, at);
    countOpened(crate.id, won.length);
}

/** Why this crate cannot be opened with keys right now, or undefined. */
export function keyOpenProblem(crate) {
    if (crate.comingSoon) return `The ${plainName(crate)} crate is coming soon - keep your keys for it!`;
    if (!acceptsKeys(crate)) return `The ${plainName(crate)} crate opens with a code, not a key. Nothing was used.`;
    if (!crate.rewards.length) return "This crate has no rewards yet.";
    return undefined;
}

/** Open with virtual keys (from the crate's form). Returns false when refused. */
export function openVirtual(player, crateId, count, at) {
    const crate = getCrate(crateId);
    if (!crate) return false;
    const problem = keyOpenProblem(crate);
    if (problem) {
        err(player, problem);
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

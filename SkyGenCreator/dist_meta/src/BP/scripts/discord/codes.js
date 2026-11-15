// discord/codes.js - redeem codes made on Discord with /generate (GENERATE_CODES_SPEC.md). The bot
// sends "code.create" with the code and its rewards; the code is checked (every rank, package, crate
// and item must exist here) and kept in this world, so it keeps working while the link pack is away.
// A player types /claimcode SG-XXXX-XXXX (or Money & Ranks > Redeem Store Code) and gets the rewards
// once; the bot hears "code.redeemed". "code.revoke" (or Discord Link > Codes in game, which tells the
// bot with "code.revoked") cancels one.
//
// redeemCode() runs every check at the moment the player submits, in this order:
//   lockout (5 wrong codes in 10 minutes, like crates/codes.js) -> the code exists and is not revoked
//   -> not expired -> uses left -> it is for this player (forPlayer) -> this player has not used it
//   -> the use is counted AND written to disk -> only then are the rewards handed over.
// Only a code that does not exist counts as a wrong guess (an expired or used-up one is a real code).
//
// Rewards reuse the Discord gives (deliver.js / give.js): money, chat ranks, items (what does not
// fit drops at the player's feet, kept), packages (snapshotted when the code is made, as give.package
// does); crate keys are the crate's own key items (crates/keys.js), dropped the same kept way. A paid
// class is a package (class_<id>, what the bot's /generate sends) or a classunlock reward (paid classes
// only): the "classunlock" reward type (classes/unlock_reward.js), as the class package gives it.
import { classById } from "../classes/data.js";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { giveReward } from "../core/rewards.js";
import { err, sound } from "../core/ui.js";
import { commas, duration } from "../core/util.js";
import { findCrate, getCrate, keyName, own } from "../crates/store.js";
import { addLog } from "../staff/logs.js";
import { now, onCommand, sendEvent } from "./bridge.js";
import { apply, describeData, prepare } from "./deliver.js";
import { giveKeysKept } from "./give.js";
import { plain, redeemKey } from "./protocol.js";

export const CODES_MAX = 1000;
export const WRONG_TRIES = 5;
export const WRONG_WINDOW_MS = 10 * 60 * 1000;
const LOG_MAX = 100; // names kept per code for the admin screen (usedBy keeps every id)

// codes: { <key: "SG7KQ2M9XD">: rec }
// rec = { code: "SG-7KQ2-M9XD", rewards: [stored], forPlayer?: { playerId?, name? }, uses,
//         usedBy: [player id], log: [[name, ms]], expiresAt (0 = never), note?, by, createdAt,
//         revoked?: true, revokedBy?, c: the code.create command id }
// stored reward = { kind, t: give type, d: give data } (deliver.js prepare/apply), or for crate keys
//                 { kind: "key", crate: <crate id>, amount }, or { kind: "classunlock", class: <paid id> }
const store = new Store("discord_codes", () => ({ codes: {} }));
const wrong = new Map(); // player id -> times of wrong codes (memory only: a restart forgives)

function codes() {
    return (store.data.codes ??= {});
}

const done = (detail) => ({ ok: true, status: "done", detail });
const failed = (detail) => ({ ok: false, status: "failed", detail });

/** "revoked" | "expired" | "used up" | "active" */
export function codeStatus(rec, t = now()) {
    if (rec.revoked) return "revoked";
    if (rec.expiresAt && t >= rec.expiresAt) return "expired";
    if ((rec.usedBy?.length ?? 0) >= rec.uses) return "used up";
    return "active";
}

/** A paid class by id, or undefined (a free class needs no unlock). */
function paidClass(id) {
    const c = classById(String(id ?? ""));
    return c?.paid ? c : undefined;
}

/** A stored reward as a short line ("$500", "3x Diamond", "2x Vote Key", "the VIP rank"). */
export function describeCodeReward(r) {
    if (r.kind === "key") {
        const crate = getCrate(r.crate);
        return `${commas(r.amount)}x ${crate ? keyName(crate) : `${r.crate} key (crate deleted)`}`;
    }
    if (r.kind === "classunlock") return `the ${paidClass(r.class)?.name ?? r.class} class unlock`;
    return describeData(r.t, r.d);
}

/** The record for a typed code (an "SG" left off is allowed), or undefined. */
export function findCode(text) {
    const key = redeemKey(text);
    if (!key) return undefined;
    const all = codes();
    if (own(all, key)) return { key, rec: all[key] };
    if (own(all, `SG${key}`)) return { key: `SG${key}`, rec: all[`SG${key}`] };
    return undefined;
}

/** [{ key, status, ...rec }] newest first. */
export function listCodes() {
    const t = now();
    return Object.entries(codes())
        .map(([key, rec]) => ({ ...rec, key, status: codeStatus(rec, t) }))
        .reverse() // made in the same millisecond: the later one (added last) still comes first
        .sort((a, b) => b.createdAt - a.createdAt);
}

export function codeCount() {
    return Object.keys(codes()).length;
}

/** The used-up / expired / revoked codes go first when the store is full. */
function makeRoom() {
    const all = codes();
    const t = now();
    const dead = Object.entries(all)
        .filter(([, rec]) => codeStatus(rec, t) !== "active")
        .sort((a, b) => a[1].createdAt - b[1].createdAt);
    while (Object.keys(all).length >= CODES_MAX && dead.length) delete all[dead.shift()[0]];
    return Object.keys(all).length < CODES_MAX;
}

// --- code.create / code.revoke --------------------------------------------------------------------

/** One reward from the bot -> { reward } (stored form) or { error }. */
function prepareReward(r) {
    if (r.kind === "key") {
        const crate = findCrate(r.crate);
        if (!crate) return { error: `there is no crate called "${r.crate}"` };
        return { reward: { kind: "key", crate: crate.id, amount: r.amount } };
    }
    if (r.kind === "classunlock") {
        const c = paidClass(r.class);
        return c ? { reward: { kind: "classunlock", class: c.id } } : { error: `there is no paid class called "${r.class}"` };
    }
    const type = `give.${r.kind}`;
    const prep = prepare({ type, ...r });
    return prep.error ? { error: prep.error } : { reward: { kind: r.kind, t: type, d: prep.data } };
}

export function handleCreate(cmd) {
    const key = redeemKey(cmd.code);
    const old = codes()[key];
    if (old) return old.c === cmd.id ? done(`${old.code} is already made`) : failed(`the code ${cmd.code} already exists in game`);
    if (cmd.expiresAt && cmd.expiresAt <= now()) return failed("it has already expired");
    const rewards = [];
    for (const r of cmd.rewards) {
        const p = prepareReward(r);
        if (p.error) return failed(p.error);
        rewards.push(p.reward);
    }
    if (!makeRoom()) return failed(`${CODES_MAX} codes are already waiting to be redeemed in game - revoke some first`);
    const rec = {
        code: cmd.code,
        rewards,
        ...(cmd.forPlayer ? { forPlayer: { ...cmd.forPlayer } } : {}),
        uses: cmd.uses,
        usedBy: [],
        log: [],
        expiresAt: cmd.expiresAt || 0,
        ...(cmd.note ? { note: cmd.note } : {}),
        by: cmd.by,
        createdAt: now(),
        c: cmd.id,
    };
    codes()[key] = rec;
    store.flush(); // at once: the bot is about to hear "done" and tells staff the code works
    addLog("mod", `Discord (${cmd.by})`, `made redeem code ${key.slice(0, 6)}****`);
    const forText = rec.forPlayer ? ` for ${rec.forPlayer.name ?? rec.forPlayer.playerId}` : "";
    return done(`code active${forText}: ${rewards.map(describeCodeReward).join(", ")} (${rec.uses} use${rec.uses === 1 ? "" : "s"})`);
}

/** Cancel a code. -> { ok, already?, rec } ; `by` = who did it (shown on the admin screen). */
export function revokeCode(text, by) {
    const found = findCode(text);
    if (!found) return { ok: false };
    const { rec } = found;
    if (rec.revoked) return { ok: true, already: true, rec };
    rec.revoked = true;
    rec.revokedBy = plain(by).slice(0, 40) || "staff";
    store.flush();
    addLog("mod", rec.revokedBy, `revoked redeem code ${found.key.slice(0, 6)}****`);
    return { ok: true, rec };
}

/**
 * An admin revoking a code in game (Discord Link > Codes): the bot hears "code.revoked" (kept in the
 * outbox while the link pack is away). A revoke that came FROM the bot (code.revoke) is not echoed.
 */
export function revokeInGame(text, by) {
    const r = revokeCode(text, by);
    if (r.ok && !r.already) sendEvent("code.revoked", { code: r.rec.code, by: r.rec.revokedBy }, { keep: true });
    return r;
}

export function handleRevoke(cmd) {
    const r = revokeCode(cmd.code, `Discord (${cmd.by})`);
    if (!r.ok) return failed(`there is no code ${cmd.code} in game`);
    if (r.already) return done(`${r.rec.code} was already revoked`);
    return done(`revoked ${r.rec.code} (used ${r.rec.usedBy.length} of ${r.rec.uses})`);
}

onCommand("code.create", handleCreate);
onCommand("code.revoke", handleRevoke);

// --- brute-force brake ----------------------------------------------------------------------------

function recentWrong(player, t) {
    const list = (wrong.get(player.id) ?? []).filter((at) => t - at < WRONG_WINDOW_MS);
    if (list.length) wrong.set(player.id, list);
    else wrong.delete(player.id);
    return list;
}

/** Milliseconds until this player may enter codes again (0 = not locked out). */
export function lockedFor(player, t = now()) {
    const list = recentWrong(player, t);
    if (list.length < WRONG_TRIES) return 0;
    return Math.max(0, list[list.length - WRONG_TRIES] + WRONG_WINDOW_MS - t);
}

function lockText(ms) {
    return `Too many wrong codes. Try again in ${duration(Math.ceil(ms / 1000))}.`;
}

function strike(player, t) {
    const list = recentWrong(player, t);
    list.push(t);
    wrong.set(player.id, list);
    return WRONG_TRIES - list.length;
}

// --- redeeming ------------------------------------------------------------------------------------

function forThisPlayer(fp, player) {
    if (!fp) return true;
    if (fp.playerId) return fp.playerId === player.id;
    return String(fp.name ?? "").toLowerCase() === player.name.toLowerCase();
}

function giveOne(player, r, by) {
    if (r.kind === "classunlock") {
        // already unlocked counts as given (unlock_reward.js says so to the player), like a class package
        const what = describeCodeReward(r);
        return giveReward(player, { type: "classunlock", class: r.class }) ? { ok: true, what } : { ok: false, detail: what };
    }
    if (r.kind !== "key") return apply(r.t, player, r.d, by);
    const crate = getCrate(r.crate);
    if (!crate) return { ok: false, detail: `${r.amount}x key of a deleted crate` };
    const dropped = giveKeysKept(player, crate, r.amount);
    return { ok: true, what: `${commas(r.amount)}x ${keyName(crate)}`, dropped };
}

/** Every reward of a code to an online player -> { got: [text], failed: [text], dropped }. */
function giveAll(player, rec) {
    const out = { got: [], failed: [], dropped: 0 };
    for (const r of rec.rewards) {
        let res;
        try {
            res = giveOne(player, r, rec.by);
        } catch (e) {
            warnThrottled(`discord.code.${r.kind}`, e);
            res = { ok: false, detail: `${describeCodeReward(r)}: ${e?.message ?? e}` };
        }
        if (res.ok) {
            out.got.push(res.what);
            out.dropped += res.dropped ?? 0;
            if (res.note) out.failed.push(res.note);
        } else out.failed.push(plain(res.detail));
    }
    return out;
}

/**
 * Check a typed code for this player and, when it is good, count the use, write it to disk, then
 * hand over the rewards. -> { ok: true, code, got, failed, dropped, usesLeft } | { ok: false, error }
 */
export function redeemCode(player, text) {
    const t = now();
    const wait = lockedFor(player, t);
    if (wait > 0) return { ok: false, error: lockText(wait) };
    if (!String(text ?? "").trim()) return { ok: false, error: "Type a code first." };
    const found = findCode(text);
    if (!found) {
        const left = strike(player, t);
        return {
            ok: false,
            error: left > 0 ? `That code does not exist (${left} ${left === 1 ? "try" : "tries"} left).` : `That code does not exist. ${lockText(lockedFor(player, t))}`,
        };
    }
    const { rec } = found;
    if (rec.revoked) return { ok: false, error: "That code was cancelled by the staff." };
    if (rec.expiresAt && t >= rec.expiresAt) return { ok: false, error: "That code has expired." };
    const usedBy = (rec.usedBy ??= []);
    if (usedBy.length >= rec.uses) return { ok: false, error: rec.uses === 1 ? "That code has already been used." : "That code has been used up." };
    if (!forThisPlayer(rec.forPlayer, player)) return { ok: false, error: "That code was made for another player." };
    if (usedBy.includes(player.id)) return { ok: false, error: "You have already used that code." };
    usedBy.push(player.id);
    const log = (rec.log ??= []);
    log.push([player.name, t]);
    if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
    store.flush(); // the use is on disk before anything is given: a crash now cannot pay twice
    const res = giveAll(player, rec);
    const usesLeft = Math.max(0, rec.uses - usedBy.length);
    addLog("mod", player.name, `redeemed code ${found.key.slice(0, 6)}****: ${res.got.join(", ") || "nothing"}${res.failed.length ? ` (not given: ${res.failed.join(", ")})` : ""}`);
    sendEvent("code.redeemed", { code: rec.code, playerId: player.id, name: player.name, usesLeft }, { keep: true });
    return { ok: true, code: rec.code, ...res, usesLeft };
}

/** Tell the player how it went (chat). */
export function reportRedeem(player, res) {
    if (!res.ok) return err(player, res.error);
    try {
        const got = res.got.length ? `§f${res.got.join("§7, §f")}` : "§fnothing";
        player.sendMessage(`§b[Discord]§r §7Code §f${res.code}§7 redeemed! You got ${got}§7.`);
        if (res.dropped > 0) {
            player.sendMessage(`§e${commas(res.dropped)} item${res.dropped === 1 ? "" : "s"} didn't fit and dropped at your feet (inventory full) - pick them up!`);
        }
        if (res.failed.length) err(player, `Not given: ${res.failed.join(", ")} - tell the staff.`);
        sound(player, "random.levelup");
    } catch (e) {
        warnThrottled("discord.code.tell", e);
    }
    return undefined;
}

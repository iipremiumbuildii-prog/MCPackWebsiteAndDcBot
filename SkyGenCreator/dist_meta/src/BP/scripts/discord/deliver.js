// discord/deliver.js - give.item / give.money / give.rank / give.package from Discord. An online target
// gets it at once; an offline one has it parked here and delivered on their next join, with a chat
// line, and the bot hears "delivered". A banned player's deliveries stay parked until the ban ends.
//
// A parked entry is applied and removed in the same tick, and the Store is written at once, so a
// delivery is never given twice and never dropped.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { sound } from "../core/ui.js";
import { commas, prettyId, template } from "../core/util.js";
import { findChatRank } from "../social/chatranks.js";
import { addLog } from "../staff/logs.js";
import { getKnown, resolveName } from "../staff/players.js";
import { banOf } from "../staff/punish.js";
import { finish, now, onCommand } from "./bridge.js";
import { dset } from "./config.js";
import { giveItemTo, giveMoneyTo, giveRankTo, itemExists } from "./give.js";
import { linkOf } from "./links.js";
import { findPackage, givePackageTo, snapshot } from "./packages.js";
import { plain } from "./protocol.js";

export const PENDING_MAX = 500;
export const JOIN_DELAY_TICKS = 60; // after the join's own messages, kit and any reset

// list: [{ c: command id, t: type, k: key (player id or "name:<lower>"), n: name, d: data, at, by }]
const pending = new Store("discord_pending", () => ({ list: [] }));

function list() {
    return (pending.data.list ??= []);
}

const nameKey = (name) => `name:${String(name ?? "").toLowerCase()}`;

/**
 * { player?, id?, name, known } for a command's target: the online player, else what the world knows.
 * known: false = a typed name that has never been on this server (a typo, or someone yet to join).
 */
export function resolveTarget(t) {
    const players = world.getAllPlayers();
    let player = t.playerId ? players.find((p) => p.id === t.playerId) : undefined;
    if (!player && !t.playerId) player = players.find((p) => p.name.toLowerCase() === String(t.name).toLowerCase());
    if (player) return { player, id: player.id, name: player.name, known: true };
    if (t.playerId) return { id: t.playerId, name: t.name ?? getKnown(t.playerId)?.n ?? linkOf(t.playerId)?.n ?? t.playerId, known: true };
    const r = resolveName(t.name);
    return { id: r.id, name: r.name, known: r.known !== false };
}

export const NEVER_JOINED = "has never joined this server - check the spelling";

/**
 * What a give carries once it is checked: { data } or { error }. Checked when it ARRIVES. Redeem codes
 * (codes.js) use it too: a code's rewards are checked when the code is made.
 */
export function prepare(cmd) {
    switch (cmd.type) {
        case "give.item":
            if (!itemExists(cmd.item)) return { error: `"${cmd.item}" is not an item in this game` };
            return { data: { item: cmd.item, amount: cmd.amount, name: cmd.name, lore: cmd.lore } };
        case "give.money":
            return { data: { amount: cmd.amount } };
        case "give.rank":
            if (!findChatRank(cmd.rank)) return { error: `there is no chat rank called "${cmd.rank}"` };
            return { data: { rank: cmd.rank } };
        case "give.package": {
            const pkg = findPackage(cmd.package);
            if (!pkg) return { error: `there is no package called "${cmd.package}"` };
            return { data: { snap: snapshot(pkg) } };
        }
        default:
            return { error: `"${cmd.type}" is not a give` };
    }
}

/** One checked give to an online player -> { ok, what, dropped?, note? } or { ok: false, detail }. */
export function apply(type, player, d, by) {
    switch (type) {
        case "give.item":
            return giveItemTo(player, d);
        case "give.money":
            return giveMoneyTo(player, d.amount);
        case "give.rank":
            return giveRankTo(player, d.rank, by);
        case "give.package": {
            const r = givePackageTo(player, d.snap, by);
            return r.ok ? { ...r, note: r.failed.length ? `not given: ${r.failed.join(", ")}` : "" } : { ok: false, detail: r.failed.join(", ") };
        }
        default:
            return { ok: false, detail: `"${type}" is not a give` };
    }
}

/** A parked entry as a short line ("64x Diamond", "$500", "the VIP rank", "the Starter package"). */
export function describeData(type, d) {
    if (type === "give.item") return `${commas(d.amount)}x ${d.name ? plain(d.name) : prettyId(d.item)}`;
    if (type === "give.money") return fmtMoney(d.amount);
    if (type === "give.rank") return `the ${d.rank} rank`;
    if (type === "give.package") return `the ${plain(d.snap?.name)} package`;
    return type;
}

function tell(player, what, by, dropped = 0) {
    try {
        player.sendMessage(template(dset().deliveryMsg, { what, by }));
        // the player must know to look down: a full inventory sent part of it to the ground (kept)
        if (dropped > 0) player.sendMessage(`§e${commas(dropped)} item${dropped === 1 ? "" : "s"} didn't fit and dropped at your feet (inventory full) - pick them up!`);
        sound(player, "random.levelup");
    } catch (e) {
        warnThrottled("discord.tell", e);
    }
}

function giveNow(player, type, data, by) {
    let r;
    try {
        r = apply(type, player, data, by);
    } catch (e) {
        warnThrottled(`discord.give.${type}`, e);
        r = { ok: false, detail: `error: ${e?.message ?? e}` };
    }
    if (!r.ok) return r;
    tell(player, r.what, by, r.dropped ?? 0);
    addLog("mod", `Discord (${by})`, `gave ${r.what} to ${player.name}`);
    const extra = [r.dropped ? `${r.dropped} dropped at their feet (inventory full)` : "", r.note ?? ""].filter(Boolean).join("; ");
    return { ...r, detail: `gave ${r.what} to ${player.name}${extra ? ` - ${extra}` : ""}` };
}

/** The bridge handler for every give.* command. */
export function handleGive(cmd) {
    const prep = prepare(cmd);
    if (prep.error) return { ok: false, status: "failed", detail: prep.error };
    const t = resolveTarget(cmd.target);
    if (t.player && !banOf(t.player.id)) {
        const r = giveNow(t.player, cmd.type, prep.data, cmd.by);
        return r.ok ? { ok: true, status: "done", detail: r.detail } : { ok: false, status: "failed", detail: r.detail };
    }
    if (list().length >= PENDING_MAX) return { ok: false, status: "failed", detail: `${PENDING_MAX} deliveries are already waiting in game` };
    list().push({ c: cmd.id, t: cmd.type, k: t.id ?? nameKey(t.name), n: t.name, d: prep.data, at: now(), by: cmd.by });
    pending.flush(); // at once: the bot is about to hear "queued" and stops re-sending
    const what = describeData(cmd.type, prep.data);
    // a name never seen here is most likely a typo: say so, so staff can cancel it (it still waits)
    if (!t.known) return { ok: true, status: "queued", detail: `${t.name} ${NEVER_JOINED}; ${what} waits in case they do join` };
    const why = t.player ? "is banned" : "is offline";
    return { ok: true, status: "queued", detail: `${t.name} ${why} - ${what} waits for their next join` };
}

for (const type of ["give.item", "give.money", "give.rank", "give.package"]) onCommand(type, handleGive);

// --- delivery on join -----------------------------------------------------------------------------

function keysOf(player) {
    return new Set([player.id, nameKey(player.name)]);
}

/** Everything waiting for this online player, applied now. Returns how many were delivered. */
export function deliverTo(player) {
    if (!player?.isValid || banOf(player.id)) return 0;
    const keys = keysOf(player);
    const mine = list().filter((e) => keys.has(e.k));
    if (!mine.length) return 0;
    pending.data.list = list().filter((e) => !keys.has(e.k));
    pending.flush();
    let n = 0;
    for (const e of mine) {
        const r = giveNow(player, e.t, e.d, e.by);
        if (r.ok) n++;
        finish(e.c, r.ok ? { ok: true, status: "delivered", detail: r.detail } : { ok: false, status: "failed", detail: `on join: ${r.detail}` });
    }
    return n;
}

const joinedAt = new Map(); // player id -> tick of their join (the sweep leaves them to deliverSoon)

export function deliverSoon(player) {
    joinedAt.set(player.id, system.currentTick);
    system.runTimeout(() => {
        joinedAt.delete(player.id);
        try {
            deliverTo(player);
        } catch (e) {
            warnThrottled("discord.join", e);
        }
    }, JOIN_DELAY_TICKS);
}

/** Safety net: anything parked for a player who is online right now (and not just joining). */
export function sweepPending() {
    if (!list().length) return;
    const t = system.currentTick;
    for (const p of world.getAllPlayers()) {
        if (t - (joinedAt.get(p.id) ?? -Infinity) <= JOIN_DELAY_TICKS) continue;
        deliverTo(p);
    }
}

// --- screens and resets ---------------------------------------------------------------------------

/** [{ c, type, name, what, at, by }] newest first. */
export function pendingList() {
    return list()
        .map((e) => ({ c: e.c, type: e.t, name: e.n, what: describeData(e.t, e.d), at: e.at, by: e.by, key: e.k }))
        .sort((a, b) => b.at - a.at);
}

export function pendingCount() {
    return list().length;
}

/** Remove one parked delivery and tell the bot it will not happen. */
export function cancelPending(cmdId, why) {
    const e = list().find((x) => x.c === cmdId);
    if (!e) return false;
    pending.data.list = list().filter((x) => x.c !== cmdId);
    pending.flush();
    finish(cmdId, { ok: false, status: "failed", detail: `cancelled in game: ${why}` });
    return true;
}

/** Reset part: everything parked for this player (by id or by name) is cancelled. */
export function cancelPendingFor(id, name, why) {
    const keys = new Set([id, nameKey(name)].filter(Boolean));
    const ids = list()
        .filter((e) => keys.has(e.k))
        .map((e) => e.c);
    for (const c of ids) cancelPending(c, why);
    return ids.length;
}

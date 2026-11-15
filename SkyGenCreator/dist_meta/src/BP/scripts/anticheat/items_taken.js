// anticheat/items_taken.js - everything the ITEMS checks take away is written down (Store
// "ac_items_taken", the newest TAKEN_MAX), so a false positive costs nothing: Anti-Cheat > Items >
// Illegal Items > Taken Items lists who lost what, and Give Back returns it. A player who is offline
// gets it on their next join. Given-back illegal items go on that player's keep list
// (items_permit.js), so the next scan leaves them alone; an over-enchanted item comes back at the
// maximum level (world/kits.js buildItem clamps), the extra of an oversized stack as normal stacks.
import { ItemStack, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { requireAdmin } from "../core/perm.js";
import { clip, confirm, err, menu, ok } from "../core/ui.js";
import { commas, duration, prettyId } from "../core/util.js";
import { addLog } from "../staff/logs.js";
import { buildItem, snapshotItem } from "../world/kits.js";
import { spawnKeptItem } from "../world/vanish_items.js";
import { keepItems } from "./items_permit.js";

export const TAKEN_MAX = 60;
export const PER_PLAYER = 5;
const SHOWN = 30;
const STATUS = { taken: "§c", pending: "§e", returned: "§a" };
const STATUS_WORD = { taken: "taken", pending: "given back on join", returned: "given back" };

// { next, list: [{ id, t, p, n, c, keep, items: [snapshot + d (damage)], s, by? }] } oldest first
const store = new Store("ac_items_taken", () => ({ next: 1, list: [] }));

function data() {
    const d = store.data;
    if (!Array.isArray(d.list)) d.list = [];
    if (!Number.isFinite(d.next)) d.next = 1;
    return d;
}

/**
 * Write down what a scan took: `taken` = [{ stack, amount }] (amount = how many of that stack went).
 * `keep`: give-back puts the ids on the player's keep list (Illegal Items).
 */
export function recordTaken(player, checkId, taken, keep = false) {
    const items = [];
    for (const { stack, amount } of taken) {
        try {
            const snap = /** @type {any} */ ({ ...snapshotItem(stack), amount });
            const damage = stack.getComponent("minecraft:durability")?.damage;
            if (damage > 0) snap.d = damage;
            items.push(snap);
        } catch (e) {
            warnThrottled("ac.items.taken.snap", e);
        }
    }
    if (!items.length) return undefined;
    const d = data();
    const entry = { id: d.next++, t: Date.now(), p: player.id, n: String(player.name), c: checkId, keep, items, s: "taken" };
    d.list.push(entry);
    // One player whose hacked client keeps spawning items must not push everyone else's entries out
    // (nor grow the saved list): a player has at most PER_PLAYER entries - the oldest one goes,
    // never one still waiting to be handed back on their next join.
    const mine = d.list.filter((x) => x.p === entry.p && x.s !== "pending");
    if (mine.length > PER_PLAYER) d.list.splice(d.list.indexOf(mine[0]), 1);
    if (d.list.length > TAKEN_MAX) d.list.splice(0, d.list.length - TAKEN_MAX);
    store.save();
    return entry.id;
}

export function takenList() {
    return data().list;
}

/** A reset player: drop every entry of theirs, a give-back still waiting for their next join too. */
export function forgetTaken(playerId) {
    const d = data();
    const kept = d.list.filter((e) => e.p !== playerId);
    if (kept.length === d.list.length) return;
    d.list = kept;
    store.save();
}

const what = (e) => e.items.map((s) => `${prettyId(s.typeId)} x${commas(s.amount)}`).join(", ");

function maxOf(typeId) {
    try {
        return Math.max(1, new ItemStack(typeId, 1).maxAmount);
    } catch {
        return 1;
    }
}

function handBack(player, e) {
    if (e.keep) keepItems(player, e.items.map((s) => s.typeId)); // first: the next scan must find them kept
    const inv = player.getComponent("minecraft:inventory")?.container;
    for (const snap of e.items) {
        const max = maxOf(snap.typeId);
        let left = snap.amount;
        while (left > 0) {
            const stack = buildItem({ ...snap, amount: Math.min(max, left) });
            if (!stack) break; // an id the game no longer has
            left -= stack.amount;
            if (snap.d) {
                try {
                    const dur = stack.getComponent("minecraft:durability");
                    if (dur) dur.damage = Math.min(snap.d, dur.maxDurability - 1);
                } catch {
                    // a durability the item cannot take: it comes back undamaged
                }
            }
            const rest = inv ? inv.addItem(stack) : stack;
            if (rest) spawnKeptItem(player.dimension, rest, player.location);
        }
    }
    try {
        player.sendMessage(`§a[AC]§r §7Staff gave back: §f${what(e)}`);
    } catch {
        // left in between
    }
}

/** Give entry `id` back (now, or on the owner's next join). Returns { ok, msg }. */
export function giveBack(id, byName) {
    const e = data().list.find((x) => x.id === id);
    if (!e) return { ok: false, msg: "That entry is gone (only the newest are kept)." };
    if (e.s !== "taken") return { ok: false, msg: `Already ${STATUS_WORD[e.s]}.` };
    e.by = String(byName ?? "");
    const owner = world.getAllPlayers().find((p) => p.id === e.p);
    addLog("ac", e.by, `gave back to ${e.n}: ${what(e)}`);
    if (!owner) {
        e.s = "pending";
        store.save();
        return { ok: true, msg: `${e.n} is offline - they get it back when they join.` };
    }
    handBack(owner, e);
    e.s = "returned";
    store.save();
    return { ok: true, msg: `Gave back to ${e.n}: ${what(e)}.` };
}

/** A joining player gets what staff gave back while they were away. */
export function deliverGivenBack(player) {
    let done = false;
    for (const e of data().list) {
        if (e.p !== player.id || e.s !== "pending") continue;
        handBack(player, e);
        e.s = "returned";
        done = true;
    }
    if (done) store.save();
}

// --- the screen ------------------------------------------------------------------------------------

async function openEntry(player, e, back) {
    const ago = duration(Math.max(0, Math.round((Date.now() - e.t) / 1000)));
    const body = [`§f${e.n}§7 lost, ${ago} ago:`, `§f${what(e)}`, "", e.s === "taken" ? "§7Give it back?" : `§7${STATUS_WORD[e.s]} by ${e.by || "staff"}.`].join("\n");
    if (e.s !== "taken") {
        await confirm(player, "Taken Items", body, "OK", "Back");
        return back();
    }
    if (await confirm(player, "Give Back", body, "Give Back")) {
        if (!requireAdmin(player)) return undefined;
        const res = giveBack(e.id, player.name);
        (res.ok ? ok : err)(player, res.msg);
    }
    return back();
}

/** Admin screen: the newest entries, tap one to see it and give it back. */
export function openTaken(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openTaken(player, back);
    const list = data().list.slice(-SHOWN).reverse();
    return menu(player, {
        title: "Taken Items",
        body: list.length ? "§7What the item checks took away, newest first. Tap one to give it back." : "§7Nothing has been taken away.",
        buttons: list.map((e) => ({
            text: `${STATUS[e.s] ?? ""}${clip(e.n, 22)}\n${clip(`§7${prettyId(e.items[0]?.typeId ?? "")}${e.items.length > 1 ? ` +${e.items.length - 1}` : ""}`)}`,
            run: () => (requireAdmin(player) ? openEntry(player, e, again) : undefined),
        })),
        back,
    });
}

// discord/invsee.js - /invsee on Discord: a staff member asks for a player's inventory; the game answers
// with an "inv.data" event (the bot draws the picture from it) and then the usual cmd.result.
//
//   online player   read live: the 36 inventory slots, armour + offhand, and the ender chest (the 2.11
//                   beta's minecraft:ender_inventory component - the one echest/ and world/reset_player.js
//                   read too; without it the answer says so instead).
//   offline player  the last SNAPSHOT: taken when they leave (read in the read-only beforeEvents.playerLeave,
//                   written a tick later), every SNAP_EVERY_TICKS while online when it changed, and on a
//                   clean server stop. One world key per player ("sg:invsnap_<id>", chunked by core/db.js),
//                   at most SNAP_MAX players (the longest-unseen are dropped). The answer says when it was
//                   taken. A player who combat-logged (world/combatlog.js) had those stacks dropped where they
//                   left and loses them on their next join: they are left out of the answer, and its `note`
//                   says so. Nothing here ever changes an inventory: it only reads.
//
// Compact format, on the wire and in the snapshot (DISCORD_CONTRACT.md "inv.data"): one item is
//   { s: slot, t: type id without "minecraft:", n?: amount when > 1, nm?: name tag (plain text),
//     e?: [[enchantment, level]], sg?: [[SG enchant, level]], d?: [damage, max durability], g?: 1 (glint) }
// inventory slots 0-35 (0-8 = hotbar), ender chest 0-26, armour/offhand "head" "chest" "legs" "feet" "offhand".
// The answer may carry `note` (plain text, at most NOTE_CAP characters): something the picture must say.
// A locked ender chest slot (echest/'s sg:locked_slot) is just { s, t: "sg:locked_slot" }.
// A payload over the link pack's 16000 characters is shrunk step by step (shorter names and fewer enchant
// lines; then only the glint flag; then no ender chest and the last stacks cut) and says what it left out:
// it is never refused for its size.
import { EquipmentSlot, system, world } from "@minecraft/server";
import { deleteKey, loadJSON, saveJSON, Store } from "../core/db.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { LOCK_ITEM } from "../echest/ids.js";
import { now, onCommand, sendEvent } from "./bridge.js";
import { NEVER_JOINED, resolveTarget } from "./deliver.js";
import { asciiJson } from "./frames.js";
import { cap, MAX_EVENT, plain } from "./protocol.js";

export const SNAP_MAX = 300;
export const SNAP_EVERY_TICKS = 6000; // 5 minutes
export const STALE_MS = 3 * 60 * 1000; // the bot stops waiting long before this
export const EVENT_BUDGET = MAX_EVENT - 400; // the rest is room for the event's id, type and at
export const NAME_CAP = 40;
export const NOTE_CAP = 120; // the bot takes up to 160
export const ENCH_MAX = 8;
export const INV_SLOTS = 36;
export const EC_NOTE_NONE = "the ender chest can't be read on this server";
export const EC_NOTE_SIZE = "left out: the inventory was too big to send whole";
const EQUIP = [
    ["head", EquipmentSlot.Head],
    ["chest", EquipmentSlot.Chest],
    ["legs", EquipmentSlot.Legs],
    ["feet", EquipmentSlot.Feet],
    ["offhand", EquipmentSlot.Offhand],
];
const EQUIP_KEY = new Map(EQUIP.map(([key, slot]) => [slot, key])); // EquipmentSlot -> "head" ...

// ids: { playerId: [taken at, name] } - which players have a snapshot, for lookups by name and pruning
const index = new Store("discord_invsnaps", () => ({ ids: {} }));
const unsaved = new Map(); // playerId -> snapshot taken in the leave event, written on the next tick
const lastBody = new Map(); // playerId -> the items of the last write (unchanged periodic snapshots are skipped)
let flushQueued = false;
/** sgenchant/item.js readSg (stack) -> { levels: { id: level }, glint? }, once it has loaded (initInvsee). */
/** @type {(stack: import("@minecraft/server").ItemStack) => any} */
let readSg = () => undefined;
/** world/combatlog.js pendingDrop (playerId) -> { slots, equip, ... } | undefined, once loaded. Only read. */
/** @type {(playerId: string) => any} */
let dropOf = () => undefined;

const done = (detail) => ({ ok: true, status: "done", detail });
const failed = (detail) => ({ ok: false, status: "failed", detail });
const short = (id) => String(id ?? "").replace(/^minecraft:/, "");
const snapKey = (id) => `invsnap_${id}`;

// --- reading ------------------------------------------------------------------------------------

function realEnchants(stack) {
    try {
        const list = stack.getComponent("minecraft:enchantable")?.getEnchantments() ?? [];
        return list.map((e) => [short(e.type?.id), e.level]).filter(([id, l]) => id && Number.isInteger(l) && l > 0);
    } catch {
        return [];
    }
}

function sgData(stack) {
    try {
        const d = readSg(stack);
        return d && typeof d === "object" ? d : undefined;
    } catch {
        return undefined;
    }
}

/** One stack -> its compact item (see the top of the file), or undefined for an empty slot. */
export function itemOf(stack, slot) {
    if (!stack) return undefined;
    const it = { s: slot, t: short(stack.typeId) };
    if (stack.typeId === LOCK_ITEM) return it; // a locked ender chest slot (echest/): its name is only a price
    if (stack.amount > 1) it.n = stack.amount;
    const name = cap(plain(stack.nameTag ?? ""), NAME_CAP);
    if (name) it.nm = name;
    const sg = sgData(stack);
    const sgList = Object.entries(sg?.levels ?? {}).filter(([, l]) => Number.isInteger(l) && l > 0);
    // the level-1 enchantment SG enchants borrow for the glint is not a real one
    const real = realEnchants(stack).filter(([id]) => id !== sg?.glint && !sgList.some(([s]) => s === id));
    if (real.length) it.e = real.slice(0, ENCH_MAX);
    if (sgList.length) it.sg = sgList.slice(0, ENCH_MAX);
    try {
        const d = stack.getComponent("minecraft:durability");
        if (d && d.damage > 0 && d.maxDurability > 0) it.d = [d.damage, d.maxDurability];
    } catch {
        // no durability on this item
    }
    return it;
}

function enderOf(player) {
    try {
        const c = player.getComponent("minecraft:ender_inventory")?.container;
        return c && c.isValid !== false ? c : undefined;
    } catch {
        return undefined;
    }
}

function readContainer(c, max) {
    const out = [];
    for (let i = 0; i < Math.min(c.size, max); i++) {
        const it = itemOf(c.getItem(i), i);
        if (it) out.push(it);
    }
    return out;
}

/** Everything a player carries: { inv, eq, ec? , ecNote? }. Only reads (safe in a before-event). */
export function readPlayer(player) {
    const c = player.getComponent("minecraft:inventory")?.container;
    const snap = { inv: c ? readContainer(c, INV_SLOTS) : [], eq: [] };
    const eq = player.getComponent("minecraft:equippable");
    for (const [key, slot] of EQUIP) {
        let stack;
        try {
            stack = eq?.getEquipment(slot);
        } catch {
            stack = undefined;
        }
        const it = itemOf(stack, key);
        if (it) snap.eq.push(it);
    }
    const ender = enderOf(player);
    if (ender) snap.ec = readContainer(ender, 27);
    else snap.ecNote = EC_NOTE_NONE;
    return snap;
}

// --- fitting the 16000 characters -----------------------------------------------------------------

function trimItem(it) {
    const o = { ...it };
    if (o.nm) o.nm = cap(o.nm, 16);
    if (o.e) o.e = o.e.slice(0, 3);
    if (o.sg) o.sg = o.sg.slice(0, 3);
    return o;
}

function bareItem(it) {
    const { nm, e, sg, ...o } = it;
    if (e?.length || sg?.length || it.g) o.g = 1;
    return o;
}

const STEPS = [(it) => it, trimItem, bareItem];

/**
 * { ...base, inv, eq, ec?, ecNote?, trim?, cut? } no bigger than `budget` as ASCII JSON. trim: 1 = names and
 * enchant lists shortened, 2 = only the glint flag kept, 3 = ender chest left out too; cut = stacks left out.
 */
export function fitPayload(snap, base, budget = EVENT_BUDGET) {
    const size = (p) => asciiJson(p).length;
    for (const [level, f] of STEPS.entries()) {
        const p = { ...base, inv: snap.inv.map(f), eq: snap.eq.map(f) };
        if (snap.ec) p.ec = snap.ec.map(f);
        if (snap.ecNote) p.ecNote = snap.ecNote;
        if (level) p.trim = level;
        if (size(p) <= budget) return p;
    }
    const p = { ...base, inv: snap.inv.map(bareItem), eq: snap.eq.map(bareItem), ecNote: snap.ec ? EC_NOTE_SIZE : snap.ecNote, trim: 3 };
    while (size(p) > budget && p.inv.length) {
        p.inv.pop();
        p.cut = (p.cut ?? 0) + 1;
    }
    return p;
}

const stacksIn = (p) => p.inv.length + p.eq.length + (p.ec?.length ?? 0);

// --- snapshots ------------------------------------------------------------------------------------

function prune(ids) {
    const list = Object.entries(ids);
    if (list.length <= SNAP_MAX) return;
    list.sort((a, b) => a[1][0] - b[1][0]);
    for (const [id] of list.slice(0, list.length - SNAP_MAX)) {
        delete ids[id];
        lastBody.delete(id);
        try {
            deleteKey(snapKey(id));
        } catch (e) {
            warnThrottled("discord.invsnap.prune", e);
        }
    }
}

/**
 * Save `snap` (from readPlayer) as the player's last-known inventory. `force` writes even when nothing
 * changed since the last write (a leave moves the "taken" time on). Returns true when it was written.
 */
export function saveSnapshot(id, name, snap, { at = now(), force = false } = {}) {
    const fitted = fitPayload(snap, { name: cap(plain(name), 32), at });
    const body = JSON.stringify([fitted.name, fitted.inv, fitted.eq, fitted.ec ?? null]);
    if (!force && lastBody.get(id) === body && index.data.ids?.[id]) return false;
    try {
        saveJSON(snapKey(id), fitted);
    } catch (e) {
        warnThrottled("discord.invsnap.save", e);
        return false;
    }
    lastBody.set(id, body);
    const ids = (index.data.ids ??= {});
    ids[id] = [at, fitted.name];
    prune(ids);
    index.save();
    return true;
}

/** The last-known inventory of a player id ({ name, at, inv, eq, ec?, ecNote?, trim?, cut? }) or undefined. */
export function loadSnapshot(id) {
    if (!id) return undefined;
    const waiting = unsaved.get(id);
    if (waiting) return { ...fitPayload(waiting.snap, { name: waiting.name, at: waiting.at }) };
    if (!index.data.ids?.[id]) return undefined;
    const snap = loadJSON(snapKey(id), undefined);
    return snap && Array.isArray(snap.inv) && Array.isArray(snap.eq) ? snap : undefined;
}

/** A snapshot's player id by name (any case), for names the known-players register no longer has. */
export function snapshotIdByName(name) {
    const want = String(name ?? "").toLowerCase();
    for (const [id, [, n]] of Object.entries(index.data.ids ?? {})) if (String(n).toLowerCase() === want) return id;
    return undefined;
}

export function snapshotCount() {
    return Object.keys(index.data.ids ?? {}).length + [...unsaved.keys()].filter((id) => !index.data.ids?.[id]).length;
}

/** Write what the leave events captured (the next tick, or the server stop). */
export function flushUnsaved() {
    for (const [id, w] of unsaved) saveSnapshot(id, w.name, w.snap, { at: w.at, force: true });
    unsaved.clear();
}

function flushSoon() {
    if (flushQueued) return;
    flushQueued = true;
    system.run(() => {
        flushQueued = false;
        flushUnsaved();
    });
}

// beforeEvents.playerLeave is the last moment the inventory can be read, and it is read-only: copy now,
// write on the next tick.
function onLeave(ev) {
    const p = ev.player;
    unsaved.set(p.id, { name: p.name, at: now(), snap: readPlayer(p) });
    flushSoon();
}

/** Every SNAP_EVERY_TICKS: the online players' snapshots, written only when something changed. */
export function snapshotOnline() {
    let n = 0;
    for (const p of world.getAllPlayers()) {
        try {
            if (saveSnapshot(p.id, p.name, readPlayer(p))) n++;
        } catch (e) {
            warnThrottled("discord.invsnap.online", e);
        }
    }
    return n;
}

function onShutdown() {
    try {
        flushUnsaved();
        for (const p of world.getAllPlayers()) saveSnapshot(p.id, p.name, readPlayer(p), { force: true });
        index.flush(); // core/db.js flushed its stores before this listener ran
    } catch (e) {
        console.warn(`[SkyGen] inventory snapshots at shutdown: ${e}`);
    }
}

// --- the command ----------------------------------------------------------------------------------

function ago(ms) {
    const m = Math.max(0, Math.round((now() - ms) / 60000));
    if (m < 60) return `${m} min ago`;
    return m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

/**
 * A combat log dropped this offline player's stacks where they left (after the snapshot was read, from the same
 * leave) and their next join clears those slots: take them out of `items` (inv / eq, changed in place) and
 * return the note that says so, or undefined.
 */
export function leaveOutDropped(id, items) {
    let drop;
    try {
        drop = dropOf(id);
    } catch {
        drop = undefined;
    }
    if (!drop) return undefined;
    const slots = new Set(Array.isArray(drop.slots) ? drop.slots : []);
    const worn = new Set((Array.isArray(drop.equip) ? drop.equip : []).map((s) => EQUIP_KEY.get(s) ?? s));
    const before = items.inv.length + items.eq.length;
    items.inv = items.inv.filter((it) => !slots.has(it.s));
    items.eq = items.eq.filter((it) => !worn.has(it.s));
    const n = before - items.inv.length - items.eq.length;
    if (!n) return undefined;
    return cap(`Combat logged: ${n} stack${n === 1 ? " was" : "s were"} dropped where they left (gone from this inventory when they rejoin)`, NOTE_CAP);
}

/** inv.see { target } -> an inv.data event { cmdId, name, pid, live, taken, inv, eq, ec?, note?, ... }, then the result. */
export function handleInvsee(cmd) {
    if (typeof cmd.at === "number" && now() - cmd.at > STALE_MS) {
        return failed("not answered: the request is over 3 minutes old (the server was not connected) - ask again");
    }
    const r = resolveTarget(cmd.target);
    if (r.player) {
        const p = fitPayload(readPlayer(r.player), { cmdId: cmd.id, name: r.player.name, pid: r.player.id, live: true, taken: now() });
        sendEvent("inv.data", p);
        return done(`sent ${r.player.name}'s inventory (online, ${stacksIn(p)} stacks)`);
    }
    const id = r.id ?? snapshotIdByName(r.name);
    const snap = loadSnapshot(id);
    if (!snap) {
        if (!r.known && !id) return failed(`${r.name} ${NEVER_JOINED}`);
        return failed(`${r.name} is offline and no inventory was saved for them yet - it is saved whenever a player leaves the game`);
    }
    const { at, name, trim, cut, ...items } = snap;
    const note = leaveOutDropped(id, items);
    const p = fitPayload(items, { cmdId: cmd.id, name: name || r.name, pid: id, live: false, taken: at, ...(note ? { note } : {}) });
    // what was already left out when the snapshot was stored stays said
    if (trim) p.trim = Math.max(p.trim ?? 0, trim);
    if (cut) p.cut = (p.cut ?? 0) + cut;
    sendEvent("inv.data", p);
    return done(`sent ${p.name}'s last saved inventory (offline, saved ${ago(at)}, ${stacksIn(p)} stacks${note ? ", combat-log drop left out" : ""})`);
}

onCommand("inv.see", handleInvsee);

let started = false;

export function initInvsee() {
    if (started) return;
    started = true;
    // Read-only and loaded lazily: SG enchants belong to another module, and the answer must still go out
    // (without SG lines) when that module is missing or renamed.
    import("../sgenchant/item.js")
        .then((m) => {
            if (typeof m.readSg === "function") readSg = m.readSg;
        })
        .catch(() => undefined);
    // The same for the anti combat-log's record (by then world/ has long been loaded: no import-order change).
    import("../world/combatlog.js")
        .then((m) => {
            if (typeof m.pendingDrop === "function") dropOf = m.pendingDrop;
        })
        .catch(() => undefined);
    world.beforeEvents.playerLeave.subscribe(safe("discord.invsnap.leave", onLeave));
    system.beforeEvents.shutdown.subscribe(onShutdown);
    every(SNAP_EVERY_TICKS, "discord.invsnap", snapshotOnline);
}

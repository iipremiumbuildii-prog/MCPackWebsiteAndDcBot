// sgenchant/zones.js - telling which item entities an event dropped (a block break, a kill, a catch, a
// death), so drops.js can multiply, swap or remove them.
//
// A zone (place, radius, a few ticks) is opened when the event happens; every item entity that
// appears inside it becomes a candidate of that zone. Item spawns of the last few ticks are kept too,
// so it does not matter which of the two events the game reports first. Candidates are judged DEFER
// ticks later, in a normal tick (never inside a read-only before-event), and each item belongs to one
// zone at most. Items spawned through spawnOurs() (the copies) are never candidates.
//
// Dupe guard: an item a player THREW is never a candidate's business - a player's inventory losing
// that kind of item close by and at about the same time marks it (playerInventoryItemChange). That is
// what stops "break a block, then drop a stack of diamonds onto it" from being multiplied.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";

const RECENT_TICKS = 3; // an item may appear this long before its zone opens
export const DEFER = 2; // candidates are judged this many ticks after they appeared
const THROW_TICKS = 8; // an inventory losing the same item this close in time...
const THROW_DIST = 8; // ...and this close by marks the item as thrown
const KEEP_TICKS = 40;

const zones = []; // { dimId, loc, r, until, ignoreThrown?, handle(candidate) }
const recent = []; // candidate records: { entity, stack, tick, dimId, loc }
const pending = []; // { ...record, zone, at }
const claimed = new Map(); // entity id -> tick: already a candidate of some zone
const ours = new Map(); // entity id -> tick: spawned here
const thrown = []; // { typeId, tick, dimId, loc }
let scheduled = false;

export const now = () => system.currentTick;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const inZone = (z, rec) => z.dimId === rec.dimId && dist2(z.loc, rec.loc) <= z.r * z.r;

function prune() {
    const t = now();
    while (recent.length && t - recent[0].tick > RECENT_TICKS) recent.shift();
    while (thrown.length && t - thrown[0].tick > KEEP_TICKS) thrown.shift();
    for (let i = zones.length - 1; i >= 0; i--) if (t > zones[i].until) zones.splice(i, 1);
    for (const map of [claimed, ours]) if (map.size > 128) for (const [id, at] of map) if (t - at > KEEP_TICKS) map.delete(id);
}

/** Spawn an item no zone will ever take as a candidate (a copy this pack made). */
export function spawnOurs(dimension, stack, loc) {
    const e = dimension.spawnItem(stack, loc);
    if (e?.id) ours.set(e.id, now());
    return e;
}

function wasThrown(c) {
    const id = c.stack.typeId;
    const lim = THROW_DIST * THROW_DIST;
    return thrown.some((d) => d.typeId === id && d.dimId === c.dimId && Math.abs(d.tick - c.tick) <= THROW_TICKS && dist2(d.loc, c.loc) <= lim);
}

function flush() {
    scheduled = false;
    const t = now();
    const due = [];
    for (let i = 0; i < pending.length; ) {
        if (pending[i].at <= t) due.push(pending.splice(i, 1)[0]);
        else i++;
    }
    for (const c of due) {
        try {
            if (c.zone.ignoreThrown || !wasThrown(c)) c.zone.handle(c);
        } catch (e) {
            warnThrottled("sgenchant.drops", e);
        }
    }
    if (pending.length) schedule();
}

function schedule() {
    if (scheduled) return;
    scheduled = true;
    system.runTimeout(flush, DEFER);
}

function consider(z, rec) {
    if (claimed.has(rec.entity.id)) return;
    // The stack is read only now: most item spawns are near no zone and never cost this read.
    if (!rec.stack) {
        try {
            rec.stack = rec.entity.getComponent("minecraft:item")?.itemStack;
        } catch {
            rec.stack = undefined; // gone already
        }
        if (!rec.stack) return;
    }
    claimed.set(rec.entity.id, now());
    pending.push({ ...rec, zone: z, at: rec.tick + DEFER });
    schedule();
}

/**
 * Open a zone: { dimId, loc, r, ticks, ignoreThrown?, handle(candidate) }. handle() gets
 * { entity, stack, tick, dimId, loc, zone } - the entity may be gone by then (picked up), the stack is
 * what it held when it appeared. Safe to call from a read-only before-event.
 */
export function openZone(z) {
    prune();
    z.until = now() + z.ticks;
    zones.push(z);
    for (const rec of recent) if (inZone(z, rec)) consider(z, rec);
    return z;
}

/** entitySpawn after-event: an item entity appeared. */
export function onItemSpawn(entity) {
    if (entity?.typeId !== "minecraft:item") return;
    if (ours.has(entity.id)) return;
    prune();
    let rec;
    try {
        rec = { entity, stack: undefined, tick: now(), dimId: entity.dimension.id, loc: { ...entity.location } };
    } catch {
        return; // gone already
    }
    recent.push(rec);
    const z = zones.find((zone) => inZone(zone, rec));
    if (z) consider(z, rec);
}

/** playerInventoryItemChange after-event: remember an inventory LOSING items (a drop, maybe). */
export function onInventoryChange(ev) {
    const before = ev.beforeItemStack;
    if (!before) return;
    const after = ev.itemStack;
    if (after && after.typeId === before.typeId && after.amount >= before.amount) return;
    try {
        thrown.push({ typeId: before.typeId, tick: now(), dimId: ev.player.dimension.id, loc: { ...ev.player.location } });
    } catch {
        // the player left
    }
}

/** A dimension object for a candidate's dimension id. */
export function dimensionOf(c) {
    return world.getDimension(c.dimId);
}

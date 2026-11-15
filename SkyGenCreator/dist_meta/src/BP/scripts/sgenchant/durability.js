// sgenchant/durability.js - SG unbreaking and mending. Both belong to the item they are on (unlike
// the combat enchants, a helmet's Unbreaking does not protect the pickaxe).
//
//   unbreaking  the wear an item took since it was last looked at is undone level/(level+1) of the
//               time (a random part for the remainder); level 100+ undoes all of it: never wears
//   mending     repairs `level` durability every 2 s (scaled to the real gap between two looks)
//
// The stable API reports no "item took damage" event, so the active slots (hand, off-hand, armour)
// are looked at by a light round robin. Writing the held item back while someone mines restarts the
// crack on the next block (perkshop/tools.js found this), so the held item is only rewritten while
// mining once it is close to breaking; a break / hit / hurt event queues that close-to-breaking look
// for the next tick, so a tool can never break in between.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { F } from "./data.js";
import { activeLevels, WORN } from "./active.js";
import { sgLevels } from "./item.js";

const SWEEP_EVERY = 10;
const PER_PASS = 3;
const MIN_GAP = 40; // = the 2 s mending works in
const MINING_TICKS = 40;
const NEAR_LEFT = 12; // durability left that counts as "about to break"

const memory = new Map(); // "playerId|where" -> { typeId, damage }
const lastSweep = new Map(); // player id -> tick
const lastBreak = new Map(); // player id -> tick
const queued = new Map(); // player id -> player (close-to-breaking look next tick)
let cursor = 0;
let random = Math.random;

/** Tests pin the unbreaking roll. */
export function setDurabilityRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

const roundRandom = (x) => Math.floor(x) + (random() < x - Math.floor(x) ? 1 : 0);

function near(dur) {
    const max = dur.maxDurability;
    return max > 0 && max - dur.damage <= Math.max(NEAR_LEFT, Math.floor(max * 0.1));
}

/**
 * Work out the new damage of one stack. Returns true when `stack` was changed (write it back).
 * opts: { nearOnly, mining, elapsed }
 */
export function fixStack(key, stack, opts = {}) {
    let dur;
    try {
        dur = stack?.getComponent("minecraft:durability");
    } catch {
        dur = undefined;
    }
    if (!dur) return false;
    const own = sgLevels(stack);
    const unb = own.unbreaking ?? 0;
    const mend = own.mending ?? 0;
    if (!unb && !mend) {
        memory.delete(key);
        return false;
    }
    if (opts.nearOnly && !near(dur)) return false;
    const d = dur.damage;
    const prev = memory.get(key);
    let undo = 0;
    if (unb && prev && prev.typeId === stack.typeId && d > prev.damage) {
        const delta = d - prev.damage;
        undo += unb >= 100 ? delta : roundRandom((delta * unb) / (unb + 1));
    }
    if (mend) undo += Math.round((F.mending(mend) * Math.max(1, opts.elapsed ?? MIN_GAP)) / MIN_GAP);
    const next = Math.max(0, d - undo);
    if (next === d) {
        memory.set(key, { typeId: stack.typeId, damage: d });
        return false;
    }
    // Mining: leave the tool alone until it is close to breaking (the wear seen so far stays owed).
    if (opts.mining && !opts.nearOnly && !near(dur)) return false;
    dur.damage = next;
    memory.set(key, { typeId: stack.typeId, damage: next });
    return true;
}

/** Look at one player's active slots (exported for tests). Returns how many stacks were rewritten. */
export function fixPlayer(player, nearOnly = false) {
    if (!player?.isValid) return 0;
    const lv = activeLevels(player); // cached: a player with neither costs one lookup
    if (!lv.unbreaking && !lv.mending) {
        forgetSlots(player.id);
        return 0;
    }
    const now = system.currentTick;
    const elapsed = nearOnly ? 0 : now - (lastSweep.get(player.id) ?? now - MIN_GAP);
    if (!nearOnly) lastSweep.set(player.id, now);
    const mining = now - (lastBreak.get(player.id) ?? -Infinity) < MINING_TICKS;
    let n = 0;
    const inv = player.getComponent("minecraft:inventory")?.container;
    const slot = player.selectedSlotIndex;
    const hand = inv?.getItem(slot);
    if (hand && fixStack(`${player.id}|hand`, hand, { nearOnly, mining, elapsed: nearOnly ? 0 : elapsed })) {
        inv.setItem(slot, hand);
        n++;
    }
    const eq = player.getComponent("minecraft:equippable");
    if (eq) {
        for (const where of WORN) {
            const s = eq.getEquipment(where);
            if (s && fixStack(`${player.id}|${where}`, s, { nearOnly, elapsed: nearOnly ? 0 : elapsed })) {
                eq.setEquipment(where, s);
                n++;
            }
        }
    }
    return n;
}

function pass() {
    const players = world.getAllPlayers();
    const now = system.currentTick;
    let done = 0;
    for (let i = 0; i < players.length && done < PER_PASS; i++) {
        cursor = (cursor + 1) % players.length;
        const p = players[cursor];
        if (now - (lastSweep.get(p.id) ?? -Infinity) < MIN_GAP) continue;
        try {
            fixPlayer(p);
        } catch (e) {
            warnThrottled("sgenchant.durability", e);
        }
        done++;
    }
}

function queue(player) {
    if (player?.typeId !== "minecraft:player" || queued.has(player.id)) return;
    queued.set(player.id, player);
    if (queued.size > 1) return;
    system.run(() => {
        for (const p of queued.values()) {
            try {
                fixPlayer(p, true);
            } catch (e) {
                warnThrottled("sgenchant.durability.near", e);
            }
        }
        queued.clear();
    });
}

function forgetSlots(id) {
    for (const k of memory.keys()) if (k.startsWith(`${id}|`)) memory.delete(k);
}

function forget(id) {
    lastSweep.delete(id);
    lastBreak.delete(id);
    forgetSlots(id);
}

let wired = false;

export function wireDurability() {
    if (wired) return;
    wired = true;
    every(SWEEP_EVERY, "sgenchant.durability", pass);
    world.afterEvents.playerBreakBlock.subscribe((ev) => {
        if (!ev.player) return;
        lastBreak.set(ev.player.id, system.currentTick);
        queue(ev.player);
    });
    world.afterEvents.entityHitEntity.subscribe((ev) => queue(ev.damagingEntity));
    world.afterEvents.entityHurt.subscribe((ev) => queue(ev.hurtEntity));
    world.afterEvents.itemReleaseUse.subscribe((ev) => queue(ev.source));
    // Another item in the hand: its wear so far is not this item's wear to undo.
    world.afterEvents.playerHotbarSelectedSlotChange.subscribe((ev) => memory.delete(`${ev.player.id}|hand`));
    world.afterEvents.playerLeave.subscribe((ev) => forget(ev.playerId));
}

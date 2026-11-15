// plots/eggs.js — gens that leave the world because their plot was reset (Abandon Plot) or
// deleted for ever go back to their OWNERS as eggs, with level, storage slot and auto miner kept
// on the egg exactly as picking a gen up does (gens/actions.js pickUpGen). On a team plot every
// member places their own gens, so the owner is often not the player who pressed the button, and
// may be offline: what cannot be handed over now waits in this Store until their next join.
//
// Never twice: the gen record leaves gens storage (flushed) before its egg is owed, and an owed
// egg leaves this Store (flushed) before the item is handed out. A crash in between can at worst
// lose one egg; it can never produce a gen and its egg both.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { err, info } from "../core/ui.js";
import { clearBlock } from "../gens/actions.js";
import { accrue, levelOf, storageLevelOf, storedOf, tierOf } from "../gens/levels.js";
import { giveItem } from "../gens/place.js";
import { getGenType, makeGenEgg } from "../gens/registry.js";
import { deleteGenByKey, flushShards, gensInBox } from "../gens/storage.js";

const store = new Store("ploteggs", () => ({})); // ownerId -> { n: name, eggs: [{ t, l, s, m }] }

// v = the gen's tier (Evolve, V2..V5): it rides on the egg like the level, so a V3 gen comes back V3.
function eggOf(rec) {
    return { t: rec.t, l: levelOf(rec), s: storageLevelOf(rec), m: rec.m ? 1 : 0, v: tierOf(rec) };
}

/** What wiping these gens would cost: how many there are and how many stored items go with them. */
export function gensSummary(records) {
    let owned = 0;
    let publicGens = 0;
    let stored = 0;
    for (const rec of records) {
        if (rec?.o) owned++;
        else publicGens++;
        stored += storedOf(rec);
    }
    return { owned, publicGens, stored, total: owned + publicGens };
}

/** The gen records standing in a loaded space right now, storage brought up to date. */
export function liveGens(slot) {
    const found = gensInBox(slot.dim, slot.min, slot.max);
    for (const g of found) accrue(g.rec, g.key);
    return found;
}

/**
 * Take every gen out of a loaded space: its block goes (only the gen's own block - clearBlock
 * never eats something built over it) and its record goes, flushed at once, so no plain copy of a
 * gen block and no parked copy of the record is left beside the egg. Returns the records.
 */
export function takeLiveGens(slot) {
    const dim = world.getDimension(slot.dim);
    const found = gensInBox(slot.dim, slot.min, slot.max);
    for (const g of found) {
        clearBlock(dim, g.pos, getGenType(g.rec.t));
        deleteGenByKey(g.key);
    }
    flushShards();
    return found.map((g) => g.rec);
}

/**
 * Owe one egg per owned gen record (public gens belong to nobody and are simply removed). Owners
 * who are online get theirs straight away. Returns how many eggs were owed.
 */
export function oweEggs(records) {
    const owners = new Set();
    let n = 0;
    for (const rec of records) {
        if (!rec?.o || typeof rec.t !== "string") continue;
        const box = (store.data[rec.o] ??= { n: rec.n, eggs: [] });
        if (rec.n) box.n = rec.n;
        box.eggs.push(eggOf(rec));
        owners.add(rec.o);
        n++;
    }
    if (!n) return 0;
    store.flush();
    for (const id of owners) deliverEggs(id);
    return n;
}

export function owedEggs(playerId) {
    return store.data[playerId]?.eggs.length ?? 0;
}

/** A reset (plots/reset.js): the eggs still owed to this player are never handed out. */
export function forgetOwedEggs(playerId) {
    const n = owedEggs(playerId);
    if (!store.data[playerId]) return 0;
    delete store.data[playerId];
    store.flush();
    return n;
}

/** Hand an online player every egg they are owed. Returns how many were given. */
export function deliverEggs(playerId) {
    const box = store.data[playerId];
    if (!box?.eggs?.length) return 0;
    const player = world.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return 0;
    const eggs = box.eggs.splice(0);
    delete store.data[playerId];
    store.flush(); // out of the Store before anything is handed over
    const failed = [];
    let given = 0;
    let dropped = false;
    for (const e of eggs) {
        let stack;
        try {
            stack = makeGenEgg(e.t, 1, { l: e.l, s: e.s, m: e.m, v: e.v });
        } catch (x) {
            warnThrottled("plots.eggs.make", x);
            failed.push(e);
            continue;
        }
        if (!giveItem(player, stack)) dropped = true;
        given++;
    }
    if (failed.length) {
        store.data[playerId] = { n: box.n, eggs: failed };
        store.flush();
        err(player, `${failed.length} gen egg(s) from a wiped plot could not be made. They are kept for you - ask an admin.`);
    }
    if (given) {
        info(player, `§f${given}§7 gen egg(s) from a wiped plot were given back to you.${dropped ? " Some did not fit and are at your feet." : ""}`);
    }
    return given;
}

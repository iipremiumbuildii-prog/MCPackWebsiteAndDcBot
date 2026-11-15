// upkeep/itemstacker.js — merges nearby identical ground items into as few entities as possible.
// Default ON. Runs on its own clock (module top level, see the bottom of this file), one dimension
// per tick in rotation so a busy SkyGen server (a lot of gens, a lot of drops) never scans all three
// dimensions in the same tick.
//
// Safety rule from the brief: a replacement stack is always spawned BEFORE its originals are
// removed, and if spawning throws, the originals are left exactly where they were. Nothing is ever
// duplicated (a merge only ever redistributes the SAME total amount across fewer entities) and
// nothing is ever lost (removal only happens after every replacement exists).
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { modal } from "../core/ui.js";
import { DIM_IDS, prettyId } from "../core/util.js";
import { itemStackerSettings, setItemStacker } from "./store.js";

const MAX_ITEMS_PER_DIMENSION = 300; // a hard cap so a flooded dimension cannot make one pass O(n^2)-huge

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// [{ entity, stack }] for every "minecraft:item" entity in `dimension`, capped and with unreadable
// ones (no minecraft:item component, which should not happen but a mob-drop edge case might) left
// out rather than crashing the whole pass.
function itemsIn(dimension) {
    let list;
    try {
        list = dimension.getEntities({ type: "minecraft:item" });
    } catch (e) {
        warnThrottled("upkeep.itemstacker.scan", e);
        return [];
    }
    const out = [];
    for (const entity of list.slice(0, MAX_ITEMS_PER_DIMENSION)) {
        let stack;
        try {
            stack = entity.getComponent("minecraft:item")?.itemStack;
        } catch {
            stack = undefined;
        }
        if (stack) out.push({ entity, stack });
    }
    return out;
}

function labelFor(stack, amount) {
    return `${prettyId(stack.typeId)} §7x${amount}`;
}

// Spawn the merged replacement(s) first, THEN remove every original. `used` is 2+ { entity, stack }
// that are all isStackableWith() each other and within radius.
function mergeGroup(dimension, used, labelCounts) {
    const template = used[0].stack;
    const max = Math.max(1, template.maxAmount || 64);
    let total = used.reduce((sum, u) => sum + u.stack.amount, 0);
    const at = used[0].entity.location;
    const pieces = [];
    while (total > 0) {
        const amount = Math.min(max, total);
        const piece = template.clone();
        piece.amount = amount;
        pieces.push(piece);
        total -= amount;
    }
    if (pieces.length >= used.length) return; // nothing would actually be saved - leave it alone

    const spawned = [];
    try {
        for (const piece of pieces) spawned.push(dimension.spawnItem(piece, at));
    } catch (e) {
        warnThrottled("upkeep.itemstacker.spawn", e);
        // Something landed but not everything: undo the partial spawn and leave the originals be
        // rather than risk losing part of the stack.
        for (const ent of spawned) {
            try {
                ent.remove();
            } catch (e2) {
                warnThrottled("upkeep.itemstacker.rollback", e2);
            }
        }
        return;
    }
    if (labelCounts) {
        spawned.forEach((ent, i) => {
            if (!ent || pieces[i].amount <= 1) return;
            try {
                ent.nameTag = labelFor(pieces[i], pieces[i].amount);
            } catch (e) {
                warnThrottled("upkeep.itemstacker.nametag", e);
            }
        });
    }
    // Only now remove the originals - every replacement above already exists.
    for (const u of used) {
        try {
            u.entity.remove();
        } catch (e) {
            warnThrottled("upkeep.itemstacker.removeOld", e);
        }
    }
}

// Greedy clustering: repeatedly take one item, gather every remaining item that both stacks with it
// (same type/name/lore - ItemStack.isStackableWith is the engine's own rule for this) and is within
// radius, then merge that whole group in one go.
export function sweepDimension(dimension, radius, labelCounts) {
    const remaining = itemsIn(dimension);
    while (remaining.length > 1) {
        const anchor = remaining.shift();
        const used = [anchor];
        for (let i = remaining.length - 1; i >= 0; i--) {
            const cand = remaining[i];
            let stacks;
            try {
                stacks = anchor.stack.isStackableWith(cand.stack);
            } catch {
                stacks = false;
            }
            if (!stacks) continue;
            if (distance(anchor.entity.location, cand.entity.location) > radius) continue;
            used.push(cand);
            remaining.splice(i, 1);
        }
        if (used.length > 1) mergeGroup(dimension, used, labelCounts);
    }
}

let dimCursor = 0;
let nextRun = 0;

every(20, "upkeep.itemstacker.clock", () => {
    const s = itemStackerSettings();
    if (!s.enabled) return;
    if (system.currentTick < nextRun) return;
    nextRun = system.currentTick + Math.max(20, Math.round(s.intervalSeconds * 20));
    const dimId = DIM_IDS[dimCursor % DIM_IDS.length];
    dimCursor++;
    let dimension;
    try {
        dimension = world.getDimension(dimId);
    } catch (e) {
        warnThrottled("upkeep.itemstacker.dimension", e);
        return;
    }
    try {
        sweepDimension(dimension, s.radius, s.labelCounts);
    } catch (e) {
        warnThrottled("upkeep.itemstacker.sweep", e);
    }
});

export async function openItemStackerSettings(player, back) {
    const s = itemStackerSettings();
    const res = await modal(player, {
        title: "Item Stacker",
        fields: [
            { key: "enabled", type: "toggle", label: "Enabled", value: s.enabled },
            { key: "radius", type: "slider", label: "Merge radius (blocks)", min: 1, max: 12, step: 1, value: s.radius },
            { key: "intervalSeconds", type: "slider", label: "Check every (seconds)", min: 1, max: 30, step: 1, value: s.intervalSeconds },
            { key: "labelCounts", type: "toggle", label: "Show a count label on merged stacks", value: s.labelCounts },
        ],
        submit: "Save",
    });
    if (!res) return back?.();
    setItemStacker({
        enabled: !!res.enabled,
        radius: Math.max(1, Math.round(Number(res.radius) || 1)),
        intervalSeconds: Math.max(1, Math.round(Number(res.intervalSeconds) || 1)),
        labelCounts: !!res.labelCounts,
    });
    return back?.();
}

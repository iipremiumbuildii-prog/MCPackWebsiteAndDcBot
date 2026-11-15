import { world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { settings } from "../core/settings.js";
import { captureRegion, deleteCapture, placeCapture, volumeOf } from "./struct.js";

// Undo works by photographing the bounding box of an edit before it runs. That is one native
// structure copy instead of a per-block diff, so it stays cheap even for a million blocks, and it
// restores container contents and block states exactly. Snapshots live in memory only: a reload
// clears them, which is honest - the structures are gone too.

const stacks = new Map(); // playerId -> { undo: [entry], redo: [entry] }

function stackFor(playerId) {
    let s = stacks.get(playerId);
    if (!s) {
        s = { undo: [], redo: [] };
        stacks.set(playerId, s);
    }
    return s;
}

function limit() {
    const n = Number(settings().weHistorySize);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 20;
}

function trim(list) {
    while (list.length > limit()) deleteCapture(list.shift().cap);
}

function dropRedo(stack) {
    for (const e of stack.redo) deleteCapture(e.cap);
    stack.redo.length = 0;
}

/**
 * Photograph a region before an edit. Throws when the game refuses; the caller must then abort
 * without touching the world.
 */
export function snapshot(player, dimension, min, max, label) {
    const cap = captureRegion(dimension, min, max, "undo");
    const stack = stackFor(player.id);
    stack.undo.push({ cap, min, max, dimId: dimension.id, label, blocks: volumeOf(min, max) });
    dropRedo(stack);
    trim(stack.undo);
    return cap;
}

function restore(entry, intoList) {
    const dimension = world.getDimension(entry.dimId);
    // Photograph the current state first, so the move can be taken back again. If that fails we
    // have changed nothing yet and can report it cleanly.
    const counter = captureRegion(dimension, entry.min, entry.max, intoList === "redo" ? "redo" : "undo");
    try {
        placeCapture(entry.cap, dimension, entry.min);
    } catch (e) {
        deleteCapture(counter);
        throw e;
    }
    deleteCapture(entry.cap);
    return { cap: counter, min: entry.min, max: entry.max, dimId: entry.dimId, label: entry.label, blocks: entry.blocks };
}

/** @returns {any} the entry that was undone, or undefined when the stack is empty. */
export function undoOnce(player) {
    const stack = stackFor(player.id);
    const entry = stack.undo.pop();
    if (!entry) return undefined;
    let counter;
    try {
        counter = restore(entry, "redo");
    } catch (e) {
        stack.undo.push(entry);
        throw e;
    }
    stack.redo.push(counter);
    trim(stack.redo);
    return entry;
}

/** @returns {any} the entry that was redone, or undefined when there is nothing to redo. */
export function redoOnce(player) {
    const stack = stackFor(player.id);
    const entry = stack.redo.pop();
    if (!entry) return undefined;
    let counter;
    try {
        counter = restore(entry, "undo");
    } catch (e) {
        stack.redo.push(entry);
        throw e;
    }
    stack.undo.push(counter);
    trim(stack.undo);
    return entry;
}

export function historyCounts(player) {
    const stack = stackFor(player.id);
    return { undo: stack.undo.length, redo: stack.redo.length, limit: limit() };
}

export function clearHistory(playerId) {
    const stack = stacks.get(playerId);
    if (!stack) return 0;
    const n = stack.undo.length + stack.redo.length;
    for (const e of stack.undo) deleteCapture(e.cap);
    for (const e of stack.redo) deleteCapture(e.cap);
    stacks.delete(playerId);
    return n;
}

// A player who leaves can never undo again, so their snapshots are dead weight.
export function initHistory() {
    world.afterEvents.playerLeave.subscribe((ev) => {
        try {
            clearHistory(ev.playerId);
        } catch (e) {
            warnThrottled("we.history.leave", e);
        }
    });
}

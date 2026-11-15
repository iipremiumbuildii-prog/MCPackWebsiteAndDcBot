import { system, world } from "@minecraft/server";

// Several modules care about the same cancellable events (a block break may be a WorldEdit wand
// click, a gen being mined, or a protected region). Independent subscriptions would all fire, so
// they go through one ordered chain instead: lower priority runs first, and a handler returning
// true claims the event and stops the chain. Handlers run in the read-only before-event context:
// set `ev.cancel` directly, but wrap any world change in `system.run`.
export const PRIORITY = { WAND: 10, TOOLS: 20, GENS: 30, PROTECT: 60, LATE: 90 };

const chains = { breakBefore: [], interactBefore: [], itemUseBefore: [] };
const lastWarn = new Map();

// Log an error at most once every five seconds per label, so a fault in a per-tick handler
// cannot flood the content log.
export function warnThrottled(label, e) {
    const now = system.currentTick;
    if (now - (lastWarn.get(label) ?? -1000) < 100) return;
    lastWarn.set(label, now);
    console.warn(`[SkyGen] ${label}: ${e}\n${e?.stack ?? ""}`);
}

function add(chain, priority, fn, label) {
    chain.push({ priority, fn, label });
    chain.sort((a, b) => a.priority - b.priority);
}

function dispatch(chain, ev) {
    for (const h of chain) {
        try {
            if (h.fn(ev) === true) return;
        } catch (e) {
            warnThrottled(h.label, e);
        }
    }
}

// fn(ev: PlayerBreakBlockBeforeEvent) -> true to stop the chain
export function onBreakBefore(priority, fn, label = "breakBefore") {
    add(chains.breakBefore, priority, fn, label);
}

// fn(ev: PlayerInteractWithBlockBeforeEvent) -> true to stop the chain
export function onInteractBefore(priority, fn, label = "interactBefore") {
    add(chains.interactBefore, priority, fn, label);
}

// fn(ev: ItemUseBeforeEvent) -> true to stop the chain
export function onItemUseBefore(priority, fn, label = "itemUseBefore") {
    add(chains.itemUseBefore, priority, fn, label);
}

world.beforeEvents.playerBreakBlock.subscribe((ev) => dispatch(chains.breakBefore, ev));
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => dispatch(chains.interactBefore, ev));
world.beforeEvents.itemUse.subscribe((ev) => dispatch(chains.itemUseBefore, ev));

// Wrap any callback so an exception is logged (throttled) instead of propagating.
export function safe(label, fn) {
    return (...args) => {
        try {
            const out = fn(...args);
            if (out && typeof out.catch === "function") out.catch((e) => warnThrottled(label, e));
            return out;
        } catch (e) {
            warnThrottled(label, e);
            return undefined;
        }
    };
}

// Repeating task that can never throw out of the scheduler.
export function every(ticks, label, fn) {
    return system.runInterval(safe(label, fn), ticks);
}

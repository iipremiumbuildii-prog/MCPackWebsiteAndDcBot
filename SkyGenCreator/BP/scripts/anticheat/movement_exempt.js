// anticheat/movement_exempt.js - the one import a pack feature needs to pause the movement checks
// for a player it is about to launch, push or move a short way (class dashes / leaps / blinks / pulls,
// the border push-back, staff freeze, WorldEdit nav, mine resets).
//
// It has NO imports on purpose: importing anticheat/core.js from an early module (we/nav.js is the
// first feature main.js loads) would evaluate the staff / eco / social chain behind it early and
// reorder their top-level subscriptions. anticheat/movement.js plugs core's exempt() in at import
// time; until then (or without the anti-cheat) a call does nothing.
let hook;

/** Wired by anticheat/movement.js to core.js exempt(). */
export function setExemptHook(fn) {
    hook = typeof fn === "function" ? fn : undefined;
}

/** core.js exempt(player, kind, ticks): ignore this player's `kind` checks for `ticks` ticks. Never throws. */
export function acExempt(player, kind = "move", ticks = 40) {
    try {
        hook?.(player, kind, ticks);
    } catch {
        // the anti-cheat must never break the feature that called it
    }
}

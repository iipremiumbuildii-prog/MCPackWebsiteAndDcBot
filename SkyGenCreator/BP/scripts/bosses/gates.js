// bosses/gates.js - BOSS GATES: one big, unkillable, interactive shrine per boss (the entities in
// BP/entities/boss_gates, family sg_boss_gate). The owner: "build me something like this for each boss, and
// make it an unkillable interactive entity"; tapping one opens its menu (lore, health, class drops, top
// slayers) with a Challenge button: pay the gate's price, get teleported to the boss's arena, fight it there.
//   gates_data.js       the five gates, their default prices and geometry
//   gates_store.js      the registry (which gate stands where), placing / adopting / re-creating entities
//   gates_remove.js     removing gates for good (one, the nearest, all; leftovers removed on sight)
//   gates_arena.js      each boss's set arena (arena spawn, boss spawn, return point, radius)
//   gates_challenge.js  the challenge: price, refusals, Join Fight
//   gates_session.js    the arena fight: teleport, countdown, the boss, the end, the way back
//   gates_menu.js       the player's gate menu and the Top Slayers list (slayers.js)
//   gates_admin.js      Admin > Classes & PvP > Bosses > Boss Gates (gates_arena_admin.js: a boss's Arena)
// This file wires the events:
//   - a tap on a gate (world.beforeEvents.playerInteractWithEntity, which fires for every tap - the after
//     event only for a tap nothing cancelled, and world/protect.js / plots cancel entity taps in their
//     zones): the tap is cancelled (a gate has nothing vanilla to do) and the menu opens next tick. The
//     after event is kept as a fallback, deduplicated;
//   - unkillable in practice: the entity's own damage_sensor cancels all damage; entityHurt's before event
//     (beta, when the runtime has it) cancels any hit on a gate as a backup and the after event heals one
//     that took damage anyway; clear-lag, the mob stacker and world/protect.js skip gates (gate_ids.js);
//   - every WATCH_TICKS: each registered gate with a player within WATCH_RADIUS and its spot loaded is kept
//     standing (gates_store.js ensureGate: re-created after a world edit or a plot put away over it;
//     duplicates on its spot removed); then every gate entity near a player is looked at
//     (gates_remove.js scanGates): a removed gate's leftover is removed, a /summon is adopted; removed gates
//     whose entity was unloaded are swept when their spot loads.
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { err, formBusy } from "../core/ui.js";
import { isBossGate, noteGateTap } from "./gate_ids.js";
import { openGateEdit } from "./gates_admin.js";
import { showGateMenu } from "./gates_menu.js";
import { scanGates, sweepGoneNear } from "./gates_remove.js";
import { initSessions } from "./gates_session.js";
import { allGates, ensureGate, forgetMissing, gateRecordOf, isGoneGate, spotLoaded } from "./gates_store.js";

export const WATCH_TICKS = 40;
export const WATCH_RADIUS = 48; // inside the smallest simulation distance (4 chunks), where entities are loaded
const TAP_DEDUPE_TICKS = 10;

const lastTap = new Map(); // player id -> tick of their last gate tap

/** A player tapped a gate entity: open its menu (not twice for one tap, never over another form). */
export function onGateTapped(player, target) {
    if (!player?.isValid || !isBossGate(target)) return false;
    const now = system.currentTick;
    if (now - (lastTap.get(player.id) ?? -1e9) < TAP_DEDUPE_TICKS) return false;
    lastTap.set(player.id, now);
    if (formBusy(player)) return false;
    let valid = false;
    try {
        valid = target.isValid;
    } catch {
        valid = false;
    }
    if (!valid) return false;
    if (isGoneGate(target)) {
        target.remove(); // an admin removed this gate while it was unloaded
        err(player, "This gate was taken down by an admin.");
        return false;
    }
    const gate = gateRecordOf(target);
    if (!gate) return false;
    showGateMenu(player, gate, openGateEdit);
    return true;
}

function nearAPlayer(players, g) {
    return players.some((p) => {
        try {
            return p.dimension.id === g.dim && Math.hypot(p.location.x - g.x, p.location.z - g.z) <= WATCH_RADIUS;
        } catch {
            return false;
        }
    });
}

/** One watch pass (every WATCH_TICKS; tests call it). Returns { [gateId]: ensureGate's answer }. */
export function watchGates() {
    const out = {};
    const players = world.getAllPlayers();
    for (const g of allGates()) {
        if (!nearAPlayer(players, g)) {
            forgetMissing(g.id);
            continue;
        }
        if (!spotLoaded(g)) continue;
        out[g.id] = ensureGate(g);
    }
    sweepGoneNear((g) => nearAPlayer(players, g));
    scanGates(players, WATCH_RADIUS);
    return out;
}

function heal(entity) {
    try {
        const hp = entity.getComponent("minecraft:health");
        if (hp && hp.currentValue < hp.effectiveMax) hp.resetToMaxValue();
    } catch {
        // no health to reset
    }
}

let started = false;

export function initGates() {
    if (started) return;
    started = true;
    initSessions();
    world.beforeEvents.playerInteractWithEntity.subscribe(
        safe("bosses.gates.tap", (ev) => {
            if (!isBossGate(ev.target)) return;
            ev.cancel = true; // nothing vanilla happens on a gate; the menu is ours
            const { player, target } = ev;
            noteGateTap(player.id, system.currentTick); // a summon item in the hand is not also used (summon.js)
            system.run(safe("bosses.gates.open", () => onGateTapped(player, target)));
        }),
    );
    world.afterEvents.playerInteractWithEntity.subscribe(safe("bosses.gates.tapAfter", (ev) => onGateTapped(ev.player, ev.target)));
    const before = /** @type {any} */ (world.beforeEvents);
    if (before.entityHurt) {
        before.entityHurt.subscribe(
            safe("bosses.gates.hurt", (ev) => {
                if (isBossGate(ev.hurtEntity)) ev.cancel = true;
            }),
        );
    }
    world.afterEvents.entityHurt.subscribe(
        safe("bosses.gates.heal", (ev) => {
            if (isBossGate(ev.hurtEntity)) heal(ev.hurtEntity);
        }),
    );
    every(WATCH_TICKS, "bosses.gates.watch", () => {
        try {
            watchGates();
        } catch (e) {
            warnThrottled("bosses.gates.watch", e);
        }
    });
}

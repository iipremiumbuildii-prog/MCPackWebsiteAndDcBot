// bosses/gates.js - BOSS GATES: one big, unkillable, interactive shrine per boss (the entities in
// BP/entities/boss_gates, family sg_boss_gate). The owner: "build me something like this for each boss, and
// make it an unkillable interactive entity"; tapping one opens its menu (lore, health, class drops, top
// slayers) with a Challenge button that summons the boss out of the gate's portal.
//   gates_data.js       the five gates and their geometry (portal, where the boss comes out)
//   gates_store.js      the registry (which gate stands where), placing / removing / re-creating entities
//   gates_challenge.js  the challenge: cost, refusals, the boss out of the portal
//   gates_menu.js       the player's gate menu and the Top Slayers list (slayers.js)
//   gates_admin.js      Admin > Classes & PvP > Bosses > Boss Gates
// This file wires the events:
//   - a tap on a gate (world.beforeEvents.playerInteractWithEntity, which fires for every tap - the after
//     event only for a tap nothing cancelled, and world/protect.js / plots cancel entity taps in their
//     zones): the tap is cancelled (a gate has nothing vanilla to do) and the menu opens next tick. The
//     after event is kept as a fallback, deduplicated;
//   - unkillable in practice: the entity's own damage_sensor cancels all damage; entityHurt's before event
//     (beta, when the runtime has it) cancels any hit on a gate as a backup and the after event heals one
//     that took damage anyway; clear-lag, the mob stacker and world/protect.js skip gates (gate_ids.js);
//   - every WATCH_TICKS: each registered gate with a player within WATCH_RADIUS and its spot loaded is kept
//     standing (gates_store.js ensureGate: re-created after a /kill, a world edit or a plot put away over
//     it; duplicates on its spot removed), removed gates whose entity was unloaded are swept, and the
//     let-out bosses' positions are refreshed.
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { err, formBusy } from "../core/ui.js";
import { isBossGate, noteGateTap } from "./gate_ids.js";
import { openGateEdit } from "./gates_admin.js";
import { refreshLive } from "./gates_challenge.js";
import { showGateMenu } from "./gates_menu.js";
import { allGates, ensureGate, forgetMissing, gateRecordOf, goneGates, isGoneGate, spotLoaded, sweepGone } from "./gates_store.js";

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
    for (const g of [...goneGates()]) if (nearAPlayer(players, g)) sweepGone(g);
    refreshLive();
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

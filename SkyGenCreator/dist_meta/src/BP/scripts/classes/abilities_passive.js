// classes/abilities_passive.js - the passive primitives, plus the two things an active leaves
// running: a mark (next hit +50%) and a leap's fall grace. Hooked the way perkshop/ does it:
//   on_hit_effect, lifesteal  entityHurt AFTER event, attacker side, melee or a real projectile hit
//                             (ability damage is "magic" and ability projectiles are tagged, so an
//                             ability never procs a passive). Only on what canHarm() allows.
//   low_hp_effect             entityHurt after (at once) + a 1 s sweep; a short effect re-applied
//                             while low, so it lapses by itself (perkshop/effects.js's rule).
//   sneak_invis               a 5-tick sweep: short invisibility while sneaking.
//   fall_immunity, fall grace entityHurt BEFORE event (2.11 beta) cancels fall damage; a runtime
//                             without it refunds the health afterwards.
//   mark                      entityHurt before: ev.damage x1.5 once (fallback: the extra half
//                             applied just after the hit).
//   gen_bonus                 gens' addGenDropHandler, like perkshop/drops.js Double Drops: a
//                             percent chance per mined gen block that every drop is there twice.
// The passive comes from state.js passiveAbility() (only once unlocked, Free Will aware) and is
// cached for a second. A frozen or spectating player's passive does nothing.
import { EntityDamageCause, system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { addGenDropHandler } from "../gens/mine.js";
import { canHarm, castBlocked, effectName, isFriendlyEffect, isHarmfulEffect, isOurProjectile } from "./abilities_safety.js";
import { onClassChange, passiveAbility } from "./state.js";

const CACHE_TICKS = 20;
const SNEAK_TICKS = 5;
const INVIS_TICKS = 15;
const LOW_TICKS = 20;
const LOW_EFFECT_TICKS = 50;
export const MARK_BONUS = 1.5;

const cache = new Map(); // player.id -> { tick, p }
const marks = new Map(); // caster.id -> { targetId, until (tick) }
const grace = new Map(); // player.id -> tick until which a fall does not hurt

let random = Math.random;
export function setPassiveRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

function num(v, lo, hi, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

/** A passive primitive forced into the contract's limits, or undefined when unusable. */
export function clampPassive(p) {
    switch (p?.type) {
        case "on_hit_effect": {
            const effect = effectName(p.effect);
            if (!isHarmfulEffect(effect) && !isFriendlyEffect(effect)) return undefined;
            const raw = Number(p.chance);
            const chance = num(raw > 1 ? raw / 100 : raw, 0, 1, 0.2); // a fraction; 25 also means 25%
            return { type: p.type, effect, seconds: num(p.seconds, 1, 20, 4), amplifier: Math.round(num(p.amplifier, 0, 2, 0)), chance };
        }
        case "lifesteal":
            return { type: p.type, percent: num(p.percent, 0, 15, 5) };
        case "fall_immunity":
        case "sneak_invis":
            return { type: p.type };
        case "low_hp_effect": {
            const effect = effectName(p.effect);
            if (!isFriendlyEffect(effect)) return undefined;
            return { type: p.type, below: num(p.below, 1, 19, 6), effect, amplifier: Math.round(num(p.amplifier, 0, 2, 0)) };
        }
        case "gen_bonus":
            return { type: p.type, percent: num(p.percent, 0, 10, 5) };
        default:
            return undefined;
    }
}

/** The player's working passive primitive (clamped), or undefined. Safe in a before-event. */
export function passiveOf(player) {
    if (player?.typeId !== "minecraft:player" || !player.isValid) return undefined;
    const now = system.currentTick;
    const hit = cache.get(player.id);
    if (hit && now - hit.tick < CACHE_TICKS) return hit.p;
    let p;
    try {
        p = castBlocked(player) ? undefined : clampPassive(passiveAbility(player)?.passive);
    } catch (e) {
        warnThrottled("classes.passive.read", e);
    }
    cache.set(player.id, { tick: now, p });
    return p;
}

export function forgetPassive(playerId) {
    cache.delete(playerId);
}

// --- mark and fall grace (set by abilities_prims.js) ---------------------------------------------

export function setMark(caster, target, seconds) {
    marks.set(caster.id, { targetId: target.id, until: system.currentTick + Math.round(seconds * 20) });
}

export function markOf(casterId) {
    const m = marks.get(casterId);
    if (m && system.currentTick < m.until) return m;
    marks.delete(casterId);
    return undefined;
}

export function fallGrace(player, ticks) {
    grace.set(player.id, system.currentTick + ticks);
}

function inGrace(player) {
    const until = grace.get(player.id);
    if (until === undefined) return false;
    if (system.currentTick < until) return true;
    grace.delete(player.id);
    return false;
}

// --- helpers ---------------------------------------------------------------------------------------

function isPlayer(e) {
    return e?.typeId === "minecraft:player";
}

// A melee hit, or a projectile that is not one of an ability's own.
function isRealHit(source) {
    if (source?.cause === EntityDamageCause.entityAttack) return true;
    return source?.cause === EntityDamageCause.projectile && !isOurProjectile(source.damagingProjectile);
}

function healthOf(e) {
    try {
        return e.getComponent("minecraft:health");
    } catch {
        return undefined;
    }
}

function heal(player, amount) {
    const h = healthOf(player);
    if (!h || h.currentValue <= 0 || !(amount > 0)) return;
    h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + amount));
}

// Never shortens a stronger or longer effect the player already has (a potion, a beacon).
function topUp(entity, effect, amplifier, ticks) {
    const cur = entity.getEffect(effect);
    if (cur && (cur.amplifier > amplifier || (cur.amplifier === amplifier && cur.duration >= ticks))) return;
    entity.addEffect(effect, ticks, { amplifier, showParticles: false });
}

// A leap's grace covers its own landing only: the first fall it saves uses it up.
function fallFree(player) {
    if (passiveOf(player)?.type === "fall_immunity") return true;
    if (!inGrace(player)) return false;
    grace.delete(player.id);
    return true;
}

// --- the hurt hooks ---------------------------------------------------------------------------------

let hasBefore = false;

// Read-only context: only ev.cancel / ev.damage are written; the rest waits a tick.
export function passiveHurtBefore(ev) {
    const victim = ev.hurtEntity;
    const source = ev.damageSource;
    if (source?.cause === EntityDamageCause.fall && isPlayer(victim) && fallFree(victim)) {
        ev.cancel = true;
        return;
    }
    const attacker = source?.damagingEntity;
    if (!isPlayer(attacker) || !isRealHit(source)) return;
    const m = markOf(attacker.id);
    if (!m || m.targetId !== victim?.id || !canHarm(attacker, victim)) return;
    marks.delete(attacker.id);
    ev.damage = ev.damage * MARK_BONUS;
    system.run(() => markBurst(victim));
}

function markBurst(target) {
    try {
        if (!target.isValid) return;
        const l = target.location;
        target.dimension.spawnParticle("minecraft:critical_hit_emitter", { x: l.x, y: l.y + 1, z: l.z });
    } catch {
        // decoration only
    }
}

// Without the beta before event: the same two rules, one step late.
function fallbackAfter(ev, victim, source, attacker) {
    if (source?.cause === EntityDamageCause.fall && isPlayer(victim) && fallFree(victim)) heal(victim, ev.damage);
    if (!isPlayer(attacker) || !isRealHit(source)) return;
    const m = markOf(attacker.id);
    if (!m || m.targetId !== victim?.id || !canHarm(attacker, victim)) return;
    marks.delete(attacker.id);
    const extra = ev.damage * (MARK_BONUS - 1);
    markBurst(victim);
    // Just after the hit's invulnerability window, or the extra damage would be ignored.
    system.runTimeout(() => {
        if (victim.isValid && attacker.isValid) victim.applyDamage(extra, { cause: EntityDamageCause.magic, damagingEntity: attacker });
    }, 10);
}

function onHit(attacker, victim, damage) {
    const p = passiveOf(attacker);
    if (!p || !canHarm(attacker, victim)) return;
    if (p.type === "lifesteal") heal(attacker, (damage * p.percent) / 100);
    else if (p.type === "on_hit_effect" && random() < p.chance) {
        // A negative effect lands on the enemy hit; a positive one would be the attacker's own.
        const on = isHarmfulEffect(p.effect) ? victim : attacker;
        if (on.isValid) on.addEffect(p.effect, Math.round(p.seconds * 20), { amplifier: p.amplifier, showParticles: true });
    }
}

function lowHp(player) {
    const p = passiveOf(player);
    if (p?.type !== "low_hp_effect") return;
    const h = healthOf(player);
    if (!h || h.currentValue <= 0 || h.currentValue >= p.below) return;
    topUp(player, p.effect, p.amplifier, LOW_EFFECT_TICKS);
}

export function passiveHurtAfter(ev) {
    const victim = ev.hurtEntity;
    const source = ev.damageSource;
    const attacker = source?.damagingEntity;
    if (!hasBefore) fallbackAfter(ev, victim, source, attacker);
    if (isPlayer(attacker) && attacker.id !== victim?.id && isRealHit(source)) {
        try {
            onHit(attacker, victim, ev.damage);
        } catch (e) {
            warnThrottled("classes.passive.hit", e);
        }
    }
    if (isPlayer(victim)) lowHp(victim);
}

// --- sweeps ------------------------------------------------------------------------------------------

function sneakSweep() {
    for (const player of world.getAllPlayers()) {
        if (!player.isSneaking || passiveOf(player)?.type !== "sneak_invis") continue;
        try {
            topUp(player, "invisibility", 0, INVIS_TICKS);
        } catch (e) {
            warnThrottled("classes.passive.invis", e);
        }
    }
}

function lowSweep() {
    for (const player of world.getAllPlayers()) {
        try {
            lowHp(player);
        } catch (e) {
            warnThrottled("classes.passive.lowhp", e);
        }
    }
}

// --- gen_bonus (gens/drops_give.js hook) --------------------------------------------------------------

export function genBonus(player, stacks) {
    const p = passiveOf(player);
    if (p?.type !== "gen_bonus" || !(random() < p.percent / 100)) return stacks;
    return [...stacks, ...stacks.map((s) => s.clone())];
}

// Registered on import (a list push, no world access). Handlers run in the order they were added and
// main.js imports classes/ after perkshop/, so Perk Shop's Double Drops / Auto-Smelt / Auto-Sell run
// first: with Auto-Sell on, the bonus copies what Auto-Sell kept (importing classes/ before perkshop/
// would give the copies to Auto-Sell too).
addGenDropHandler(genBonus, (player) => passiveOf(player)?.type === "gen_bonus");

// --- start -------------------------------------------------------------------------------------------

export function initPassives() {
    const before = /** @type {any} */ (world.beforeEvents);
    hasBefore = !!before.entityHurt;
    if (hasBefore) before.entityHurt.subscribe(safe("classes.passive.before", passiveHurtBefore));
    world.afterEvents.entityHurt.subscribe(safe("classes.passive.after", passiveHurtAfter));
    world.afterEvents.playerLeave.subscribe((ev) => {
        cache.delete(ev.playerId);
        marks.delete(ev.playerId);
        grace.delete(ev.playerId);
    });
    onClassChange((player) => cache.delete(player.id));
    every(SNEAK_TICKS, "classes.passive.sneak", sneakSweep);
    every(LOW_TICKS, "classes.passive.lowhp", lowSweep);
}

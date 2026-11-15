// sgenchant/combat.js - SG enchant effects on hits, through world.beforeEvents.entityHurt (beta).
//
// The before-event's `damage` is writable, so extra damage and damage reduction are applied to the
// hit itself: no second applyDamage, no invulnerability-frame loss, no recursion. Everything that
// changes the world (fire, knockback, lightning, thorns, piercing) happens in the AFTER event, which
// only fires for a hit nothing cancelled (a PvP-off zone, the anti-cheat, a later handler).
//
//   attacker (player)  sharpness, smite, bane_of_arthropods, impaling, breach, density, power ->
//                      extra damage, capped at DAMAGE_CAP per hit; fire_aspect / flame -> burning;
//                      knockback / punch -> knockback; lunge, wind_burst -> launch the attacker;
//                      channeling -> lightning; piercing -> the hit also lands on mobs behind
//   target (player)    protection family + feather_falling -> damage reduction (capped at 100% =
//                      the hit is cancelled); thorns -> damage back; frost_walker -> no magma damage
// Damage this file deals itself (thorns, piercing) is never boosted or reduced again: `scripted`
// while it is being dealt, and the causes it uses (thorns, override) never trigger it.
// Anti-cheat: a player knocked back or launched here gets a "move" exemption (movement_exempt.js).
import { EntityDamageCause, system, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";
import { acExempt } from "../anticheat/movement_exempt.js";
import { DAMAGE_CAP, F } from "./data.js";
import { activeLevels } from "./active.js";

const UNDEAD = new Set(
    "zombie zombie_villager zombie_villager_v2 husk drowned skeleton stray wither_skeleton bogged parched zombie_pigman zoglin phantom wither skeleton_horse zombie_horse zombie_nautilus camel_husk"
        .split(" ")
        .map((s) => `minecraft:${s}`),
);
const ARTHROPOD = new Set(["spider", "cave_spider", "silverfish", "endermite", "bee"].map((s) => `minecraft:${s}`));
const AQUATIC = new Set(
    "guardian elder_guardian dolphin squid glow_squid cod salmon pufferfish tropicalfish turtle axolotl drowned nautilus tadpole".split(" ").map((s) => `minecraft:${s}`),
);
const NOT_A_MOB = new Set(
    "item xp_orb arrow thrown_trident snowball egg ender_pearl fishing_hook lightning_bolt armor_stand painting leash_knot boat chest_boat minecart tnt falling_block wind_charge_projectile"
        .split(" ")
        .map((s) => `minecraft:${s}`),
);

const SKIP = new Set(["override", "selfDestruct", "none", "void"]);
const FIRE = new Set(["fire", "fireTick", "lava", "magma", "campfire", "soulCampfire"]);
const BLAST = new Set(["blockExplosion", "entityExplosion"]);
const MELEE = new Set(["entityAttack", "maceSmash"]);

let random = Math.random;
/** Tests pin the channeling roll. */
export function setCombatRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

let scripted = 0;

/** applyDamage that this file's own hurt handler leaves alone. */
export function scriptedDamage(target, amount, options) {
    scripted++;
    try {
        return target.applyDamage(Math.min(DAMAGE_CAP, Math.max(0, amount)), options);
    } catch (e) {
        warnThrottled("sgenchant.damage", e);
        return false;
    } finally {
        scripted--;
    }
}

const isPlayer = (e) => e?.typeId === "minecraft:player";
const any = (lv) => {
    for (const _ in lv) return true;
    return false;
};

/** 0..1 of a hit of this cause that the wearer's SG levels take away. */
export function reductionFor(lv, cause) {
    let r = F.protection(lv.protection ?? 0);
    if (FIRE.has(cause)) r += F.specific(lv.fire_protection ?? 0);
    if (BLAST.has(cause)) r += F.specific(lv.blast_protection ?? 0);
    if (cause === "projectile") r += F.specific(lv.projectile_protection ?? 0);
    if (cause === "fall") r += F.featherFalling(lv.feather_falling ?? 0);
    return Math.max(0, Math.min(1, r));
}

/** Extra damage the attacker's SG levels add to a hit of `damage` (capped). */
export function extraDamage(lv, cause, damage, target) {
    const melee = MELEE.has(cause);
    const proj = cause === "projectile";
    if (!melee && !proj) return 0;
    const id = target?.typeId;
    let extra = 0;
    if (melee) {
        extra += F.sharpness(lv.sharpness ?? 0);
        if (UNDEAD.has(id)) extra += F.vsType(lv.smite ?? 0);
        if (ARTHROPOD.has(id)) extra += F.vsType(lv.bane_of_arthropods ?? 0);
        extra += F.breach(damage, lv.breach ?? 0);
        if (cause === "maceSmash") extra += F.density(lv.density ?? 0);
    }
    if (proj) extra += F.power(damage, lv.power ?? 0);
    let wet = false;
    try {
        wet = AQUATIC.has(id) || target?.isInWater === true;
    } catch {
        wet = false;
    }
    if (wet) extra += F.vsType(lv.impaling ?? 0);
    return Math.max(0, Math.min(DAMAGE_CAP, extra));
}

// --- the effects after the hit ------------------------------------------------------------------------

function knock(from, target, force) {
    if (!target.isValid || !(force.h > 0 || force.v > 0)) return;
    let dx = target.location.x - from.x;
    let dz = target.location.z - from.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) {
        dx = 0;
        dz = 0;
    } else {
        dx /= len;
        dz /= len;
    }
    if (isPlayer(target)) acExempt(target, "move", 60);
    target.applyKnockback({ x: dx * force.h, z: dz * force.h }, force.v);
}

function pierce(attacker, target, dir, count, damage) {
    if (!(count > 0) || !target.isValid) return 0;
    const t = target.location;
    const hits = [];
    for (const e of target.dimension.getEntities({ location: t, maxDistance: 8 })) {
        // Mobs only: scripted damage would skip the PvP rules (zones, teams) a real hit goes through.
        if (e.id === target.id || e.id === attacker.id || isPlayer(e) || NOT_A_MOB.has(e.typeId)) continue;
        const v = { x: e.location.x - t.x, y: e.location.y - t.y, z: e.location.z - t.z };
        const along = v.x * dir.x + v.y * dir.y + v.z * dir.z;
        if (along <= 0) continue; // in front of the target, not behind it
        const off = Math.hypot(v.x - dir.x * along, v.y - dir.y * along, v.z - dir.z * along);
        if (off <= 1.5) hits.push({ e, along });
    }
    hits.sort((a, b) => a.along - b.along);
    let n = 0;
    for (const { e } of hits.slice(0, count)) {
        if (scriptedDamage(e, damage, { cause: EntityDamageCause.override, damagingEntity: attacker })) n++;
    }
    return n;
}

function unit(v) {
    const len = Math.hypot(v?.x ?? 0, v?.y ?? 0, v?.z ?? 0);
    return len > 1e-6 ? { x: v.x / len, y: v.y / len, z: v.z / len } : undefined;
}

// The side effects of a landed hit, as functions (run straight away by onHurtAfter).
function offenseEffects(lv, cause, attacker, target, projectile, damage) {
    const out = [];
    const melee = MELEE.has(cause);
    const proj = cause === "projectile";
    if (melee) {
        if (lv.fire_aspect) out.push(() => target.isValid && target.setOnFire(F.fireSeconds(4, lv.fire_aspect), true));
        if (lv.knockback) out.push(() => knock(attacker.location, target, F.knock(lv.knockback)));
        if (lv.bane_of_arthropods && ARTHROPOD.has(target.typeId)) {
            const ticks = Math.min(1200, Math.round(20 * (1 + 0.5 * lv.bane_of_arthropods)));
            out.push(() => target.isValid && target.addEffect("slowness", ticks, { amplifier: 3 }));
        }
        if (lv.lunge) {
            out.push(() => {
                if (!attacker.isValid) return;
                acExempt(attacker, "move", 60);
                const from = { x: 2 * attacker.location.x - target.location.x, z: 2 * attacker.location.z - target.location.z };
                knock(from, attacker, { h: F.lunge(lv.lunge), v: 0.1 });
            });
        }
        if (lv.wind_burst && cause === "maceSmash") {
            out.push(() => {
                if (!attacker.isValid) return;
                acExempt(attacker, "move", 80);
                attacker.applyKnockback({ x: 0, z: 0 }, F.windBurst(lv.wind_burst));
            });
        }
    }
    if (proj) {
        if (lv.flame) out.push(() => target.isValid && target.setOnFire(F.fireSeconds(5, lv.flame), true));
        if (lv.punch) {
            const from = projectile?.isValid ? { ...projectile.location } : attacker.location;
            out.push(() => knock(from, target, F.knock(lv.punch)));
        }
        if (lv.channeling && random() < F.channelChance(lv.channeling)) {
            out.push(() => target.isValid && target.dimension.spawnEntity("minecraft:lightning_bolt", target.location));
        }
        if (lv.piercing) {
            let dir;
            try {
                dir = unit(projectile?.getVelocity?.());
            } catch {
                dir = undefined;
            }
            dir ??= unit({ x: target.location.x - attacker.location.x, y: 0, z: target.location.z - attacker.location.z });
            if (dir) out.push(() => pierce(attacker, target, dir, F.pierceCount(lv.piercing), damage));
        }
    }
    return out;
}

function runAll(list) {
    for (const fn of list) {
        try {
            fn();
        } catch (e) {
            warnThrottled("sgenchant.hit", e);
        }
    }
}

function thornsBack(lv, cause, attacker, target) {
    if (!lv.thorns || cause !== "entityAttack" || !attacker?.isValid || attacker.id === target.id) return undefined;
    const back = F.thorns(lv.thorns);
    return () => attacker.isValid && scriptedDamage(attacker, back, { cause: EntityDamageCause.thorns, damagingEntity: target });
}

/**
 * The entityHurt before-event (exported for tests): the damage itself - extra damage for the attacker,
 * reduction (or a cancel) for the wearer. Read-only: nothing here changes the world.
 */
export function onHurtBefore(ev) {
    if (ev.cancel || scripted > 0) return;
    const src = ev.damageSource;
    const cause = String(src?.cause ?? "");
    if (SKIP.has(cause)) return;
    const target = ev.hurtEntity;
    const attacker = src?.damagingEntity;
    const byPlayer = isPlayer(attacker) && attacker.id !== target?.id;
    if (!target || (!byPlayer && !isPlayer(target))) return;
    if (byPlayer) {
        const lv = activeLevels(attacker);
        if (any(lv)) {
            const extra = extraDamage(lv, cause, ev.damage, target);
            if (extra > 0) ev.damage += extra;
        }
    }
    if (!isPlayer(target)) return;
    const lv = activeLevels(target);
    if (!any(lv)) return;
    let mine = false;
    if (cause === "magma" && lv.frost_walker) mine = true;
    const r = reductionFor(lv, cause);
    if (r >= 1) mine = true;
    else if (r > 0) ev.damage *= 1 - r;
    if (!mine) return;
    ev.cancel = true;
    // No after-event follows a cancelled hit: a fully protected wearer's thorns still answer it.
    const back = thornsBack(lv, cause, attacker, target);
    if (back) system.run(() => runAll([back]));
}

/**
 * The entityHurt after-event (exported for tests): the hit landed (nothing cancelled it), so its side
 * effects happen now - fire, knockback, lightning, piercing, launches, thorns.
 */
export function onHurtAfter(ev) {
    if (scripted > 0) return;
    const src = ev.damageSource;
    const cause = String(src?.cause ?? "");
    if (SKIP.has(cause)) return;
    const target = ev.hurtEntity;
    const attacker = src?.damagingEntity;
    const byPlayer = isPlayer(attacker) && attacker.id !== target?.id;
    if (!target || (!byPlayer && !isPlayer(target))) return;
    const list = [];
    if (byPlayer) {
        const lv = activeLevels(attacker);
        if (any(lv)) list.push(...offenseEffects(lv, cause, attacker, target, src.damagingProjectile, ev.damage));
    }
    if (isPlayer(target)) {
        const back = thornsBack(activeLevels(target), cause, attacker, target);
        if (back) list.push(back);
    }
    runAll(list);
}

let wired = false;

export function wireCombat() {
    if (wired) return;
    wired = true;
    world.beforeEvents.entityHurt?.subscribe(safe("sgenchant.hurt", onHurtBefore));
    world.afterEvents.entityHurt.subscribe(safe("sgenchant.hit", onHurtAfter));
}

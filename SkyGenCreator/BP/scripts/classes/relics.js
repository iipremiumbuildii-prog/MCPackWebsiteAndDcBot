// classes/relics.js - the relic powers of the five sorcery weapons (numbers + budget: relics_data.js).
// A power fires on a hit while a member of the weapon's class, or a tester (the Owner and Admin ranks,
// testers.js), holds it (the class lock in items.js already cancels anyone else's hits):
//   Backstab, Reap, Starlight Mend, Tempest   entityHurt AFTER event, a melee hit (cause entityAttack)
//   Skyburst                                   projectileHitEntity AFTER event, an arrow from the bow
// Every target goes through abilities_safety.js: canHarm() for anything harmful (hostile mobs; players
// only where PvP is on for both; never the wielder, a team-mate, a creative, spectating, vanished or
// frozen player, or a class wolf), isAlly() for Starlight Mend (self, team, trusted on the plot).
// No chains: relic damage is "magic" (credited to the wielder), and only melee hits count here and
// for the passives (abilities_passive.js takes melee and real projectile hits only).
// Extra damage on the entity just struck waits HURT_GAP ticks, past its hurt cooldown, or the game
// would swallow it (abilities_passive.js's mark fallback does the same).
import { EntityDamageCause, system, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";
import { suspendHud } from "../hud/hud.js";
import { canHarm, castBlocked, isAlly, isOurProjectile } from "./abilities_safety.js";
import { RELICS } from "./relics_data.js";
import { getClassId } from "./state.js";
import { isTester } from "./testers.js";

export const BOW_ID = "sg:sorc_bow";
export const HURT_GAP = 10;
const BAR_TICKS = 30;
const PRUNE_AT = 256;
const ARROW_LIFE_TICKS = 600; // an arrow not heard of for 30 s is forgotten

const until = new Map(); // cooldown key -> tick it ends ("<player id>|<what>[|<target id>]")
const tempestHits = new Map(); // player id -> ticks of the hits counted toward the next shockwave
const bowArrows = new Map(); // arrow entity id -> spawn tick, for arrows shot from the relic bow

function ready(key) {
    const t = until.get(key);
    return t === undefined || system.currentTick >= t;
}

function start(key, seconds) {
    const now = system.currentTick;
    if (until.size >= PRUNE_AT) for (const [k, t] of until) if (t <= now) until.delete(k);
    until.set(key, now + Math.round(seconds * 20));
}

/** Tests / a player leaving: every relic cooldown and counter of this player (or everyone). */
export function forgetRelics(playerId) {
    if (playerId === undefined) {
        until.clear();
        tempestHits.clear();
        bowArrows.clear();
        return;
    }
    for (const k of until.keys()) if (k.startsWith(`${playerId}|`)) until.delete(k);
    tempestHits.delete(playerId);
}

// --- reading the world ------------------------------------------------------------------------------

function heldId(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
    } catch {
        return undefined; // a player mid-leave
    }
}

/** Does the power of relic `r` work for `player` (a member of its class, or a tester)? */
function wields(player, r) {
    return r.cls === getClassId(player) || isTester(player);
}

/** The relic `player` wields right now (their own class's sorcery weapon in hand), or undefined. */
export function relicOf(player) {
    if (player?.typeId !== "minecraft:player" || !player.isValid) return undefined;
    const r = RELICS[heldId(player)];
    return r && wields(player, r) && !castBlocked(player) ? r : undefined;
}

function healthOf(e) {
    try {
        return e.getComponent("minecraft:health");
    } catch {
        return undefined;
    }
}

function isDead(e) {
    const h = healthOf(e);
    return !!h && h.currentValue <= 0;
}

function idOf(e) {
    try {
        return e?.id;
    } catch {
        return undefined;
    }
}

function typeOf(e) {
    try {
        return e?.typeId;
    } catch {
        return undefined;
    }
}

// Flat direction the entity faces (its yaw when it looks straight up or down).
function facing(e) {
    try {
        const v = e.getViewDirection();
        const len = Math.hypot(v.x, v.z);
        if (len > 1e-6) return { x: v.x / len, z: v.z / len };
        const yaw = (e.getRotation().y * Math.PI) / 180;
        return { x: -Math.sin(yaw), z: Math.cos(yaw) };
    } catch {
        return undefined;
    }
}

/** Is `attacker` within `cone` degrees of `victim`'s back (seen from above)? */
export function isBehind(attacker, victim, cone) {
    const f = facing(victim);
    const dx = attacker.location.x - victim.location.x;
    const dz = attacker.location.z - victim.location.z;
    const len = Math.hypot(dx, dz);
    if (!f || len < 1e-6) return false;
    return -(f.x * dx + f.z * dz) / len >= Math.cos((cone * Math.PI) / 180);
}

// --- doing things -----------------------------------------------------------------------------------

function cue(player, text) {
    try {
        suspendHud(player, BAR_TICKS);
        player.onScreenDisplay.setActionBar(text);
    } catch (e) {
        warnThrottled("classes.relic.bar", e);
    }
}

function puff(dimension, particle, at, dy = 1) {
    try {
        dimension.spawnParticle(particle, { x: at.x, y: at.y + dy, z: at.z });
    } catch {
        // decoration only
    }
}

function effect(target, id, seconds, amplifier = 0) {
    try {
        target.addEffect(id, Math.round(seconds * 20), { amplifier, showParticles: true });
    } catch (e) {
        warnThrottled("classes.relic.effect", e);
    }
}

function heal(player, amount) {
    const h = healthOf(player);
    if (!h || h.currentValue <= 0) return false;
    try {
        h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + amount));
        return true;
    } catch (e) {
        warnThrottled("classes.relic.heal", e);
        return false;
    }
}

// Relic damage: magic (never a "hit" for a relic or a passive), credited to the wielder, and asked
// canHarm() again when it lands (a delayed share may find the target somewhere safe by then).
function hurt(attacker, target, amount, delay = 0) {
    const land = () => {
        try {
            if (attacker.isValid && canHarm(attacker, target)) target.applyDamage(amount, { cause: EntityDamageCause.magic, damagingEntity: attacker });
        } catch (e) {
            warnThrottled("classes.relic.damage", e);
        }
    };
    if (delay > 0) system.runTimeout(land, delay);
    else land();
}

// --- the powers -------------------------------------------------------------------------------------

function backstab(attacker, victim, r, damage) {
    const key = `${attacker.id}|backstab|${victim.id}`;
    if (!isBehind(attacker, victim, r.cone) || !ready(key)) return false;
    start(key, r.targetCooldown);
    effect(victim, "blindness", r.blindSeconds);
    const extra = Math.max(0, Number(damage) || 0) * r.extra;
    if (extra > 0) hurt(attacker, victim, extra, HURT_GAP);
    puff(victim.dimension, "minecraft:critical_hit_emitter", victim.location);
    cue(attacker, `§7${r.name}! §f+${Math.round(r.extra * 100)}%`);
    return true;
}

function reap(attacker, victim, r) {
    let fired = false;
    const key = `${attacker.id}|reap|${victim.id}`;
    if (ready(key)) {
        start(key, r.targetCooldown);
        effect(victim, "wither", r.witherSeconds, r.witherAmplifier);
        puff(victim.dimension, "minecraft:basic_smoke_particle", victim.location);
        fired = true;
    }
    const self = `${attacker.id}|reapheal`;
    if (isDead(victim) && ready(self) && heal(attacker, r.killHeal)) {
        start(self, r.healCooldown);
        puff(attacker.dimension, "minecraft:heart_particle", attacker.location, 2);
        cue(attacker, `§d${r.name}§7: §c+${r.killHeal / 2} hearts`);
        fired = true;
    }
    return fired;
}

function mend(attacker, victim, r) {
    const key = `${attacker.id}|mend`;
    if (!ready(key)) return false;
    start(key, r.cooldown);
    let healed = 0;
    for (const p of attacker.dimension.getPlayers({ location: attacker.location, maxDistance: r.radius })) {
        if (!isAlly(attacker, p) || !heal(p, r.heal)) continue;
        healed++;
        puff(p.dimension, "minecraft:endrod", p.location, 1.2);
    }
    cue(attacker, `§e${r.name}§7: ${healed} healed`);
    return true;
}

function tempest(attacker, victim, r) {
    const key = `${attacker.id}|tempest`;
    if (!ready(key)) return false; // resting after a shockwave: these hits do not count
    const now = system.currentTick;
    const hits = (tempestHits.get(attacker.id) ?? []).filter((t) => now - t < r.window * 20);
    hits.push(now);
    if (hits.length < r.hits) {
        tempestHits.set(attacker.id, hits);
        return false;
    }
    tempestHits.delete(attacker.id);
    start(key, r.cooldown);
    const at = victim.location;
    for (const e of victim.dimension.getEntities({ location: at, maxDistance: r.radius })) {
        if (!canHarm(attacker, e)) continue;
        effect(e, "levitation", r.levitateSeconds);
        hurt(attacker, e, r.damage, e.id === victim.id ? HURT_GAP : 0);
    }
    puff(victim.dimension, "minecraft:knockback_roar_particle", at, 0.2);
    cue(attacker, `§b${r.name}!`);
    return true;
}

const MELEE = { backstab, reap, mend, tempest };

function skyburst(shooter, hit, at, dimension, r) {
    const key = `${shooter.id}|skyburst`;
    if (!ready(key)) return false;
    start(key, r.cooldown);
    for (const e of dimension.getEntities({ location: at, maxDistance: r.radius })) {
        if (e.id !== hit.id && canHarm(shooter, e)) hurt(shooter, e, r.damage);
    }
    puff(dimension, "minecraft:large_explosion", at, 0);
    cue(shooter, `§a${r.name}!`);
    return true;
}

// --- the hooks --------------------------------------------------------------------------------------

/** entityHurt after: a melee hit by a relic's wielder. Returns whether a power fired (tests). */
export function relicHurtAfter(ev) {
    const source = ev.damageSource;
    if (source?.cause !== EntityDamageCause.entityAttack) return false; // relic/ability damage is magic
    const attacker = source.damagingEntity;
    const victim = ev.hurtEntity;
    if (!victim || !attacker || attacker.id === victim.id) return false;
    const r = relicOf(attacker);
    const run = r && MELEE[r.kind];
    if (!run || !canHarm(attacker, victim)) return false;
    return run(attacker, victim, r, ev.damage);
}

/** entitySpawn after: remember arrows shot from the relic bow (it is still in hand as they spawn). */
export function relicArrowSpawn(ev) {
    const arrow = ev.entity;
    if (typeOf(arrow) !== "minecraft:arrow") return;
    let owner;
    try {
        owner = arrow.getComponent("minecraft:projectile")?.owner;
    } catch {
        return;
    }
    if (relicOf(owner)?.kind !== "skyburst") return;
    const now = system.currentTick;
    if (bowArrows.size >= PRUNE_AT) for (const [id, t] of bowArrows) if (now - t > ARROW_LIFE_TICKS) bowArrows.delete(id);
    bowArrows.set(arrow.id, now);
}

/**
 * projectileHitEntity after: an arrow from the relic bow bursts. An arrow is "from the bow" when it
 * was seen leaving it, or (should the game not report the owner) when the bow is in hand as it lands.
 */
export function relicShotHit(ev) {
    const shooter = ev.source;
    if (shooter?.typeId !== "minecraft:player") return false;
    const arrow = ev.projectile;
    // An ability's own arrow (Skyshot): known by its shot record (abilities_safety.js isAbilityShot,
    // by id) - its PROJ_TAG can no longer be read once the arrow is gone - or else by that tag.
    if (isOurProjectile(arrow)) return false;
    const type = typeOf(arrow);
    if (type !== undefined && type !== "minecraft:arrow") return false;
    const id = idOf(arrow);
    const seen = id !== undefined && bowArrows.delete(id);
    const r = RELICS[BOW_ID];
    if (!wields(shooter, r) || castBlocked(shooter)) return false;
    if (!seen && heldId(shooter) !== BOW_ID) return false;
    const hit = ev.getEntityHit?.()?.entity;
    if (!hit || !canHarm(shooter, hit)) return false;
    return skyburst(shooter, hit, ev.location ?? hit.location, ev.dimension ?? hit.dimension, r);
}

let started = false;

export function initRelics() {
    if (started) return;
    started = true;
    world.afterEvents.entityHurt.subscribe(safe("classes.relic.hurt", relicHurtAfter));
    world.afterEvents.entitySpawn.subscribe(safe("classes.relic.spawn", relicArrowSpawn));
    world.afterEvents.projectileHitEntity.subscribe(safe("classes.relic.shot", relicShotHit));
    world.afterEvents.playerLeave.subscribe((ev) => forgetRelics(ev.playerId));
}

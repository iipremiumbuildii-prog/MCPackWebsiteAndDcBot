// classes/abilities_summons.js - what an ability leaves in the world: summoned wolves and shot
// projectiles. Both carry SUMMON_TAG / PROJ_TAG and the caster's id (OWNER_PROP), so every rule below
// also holds after a server restart, when nothing in memory remembers them.
//
// Wolves: tamed to the caster, at most MAX_WOLVES per caster (a new summon replaces the oldest), and
// removed - never killed - when their time is up (a real-time deadline on the wolf itself), when the
// caster leaves, dies or changes dimension. A hit that would kill one is cancelled and the wolf is
// removed instead, so a summon never dies and never drops anything (not even XP).
// Their bites, and the projectiles' hits, only land on what the caster may harm
// (abilities_safety.js canHarm): anything else is cancelled in the 2.11 beta's entityHurt before
// event, or (a runtime without it) refunded afterwards like team friendly fire.
// Projectiles: removed after PROJ_LIFE_TICKS and as soon as they hit something, so an ability arrow
// can never be picked up. An ember bolt (the spell fireball) lights no fire at all - its definition
// has none (BP/entities/ember_bolt.json) - and, as a safety net, fire next to where one landed is
// still put out where the caster may not build (a plot, a protected zone). An ember bolt is already
// gone when its hits arrive (remove_on_hit; only .id and .typeId still answer), so the hit handlers
// know a shot, and its caster, by its id (abilities_safety.js shotOf) first.
// An entity that refuses a dynamic property keeps its owner (abilities_safety.js rememberOwner) and a
// wolf its deadline (memUntil) in memory; one that cannot be tagged, or a wolf that cannot be tamed,
// is removed again - never left in the world outside these rules.
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { DIM_IDS, floorVec } from "../core/util.js";
import { canBuild } from "../world/regions.js";
import {
    canHarm,
    forgetOwner,
    forgetShot,
    isAbilityShot,
    isOurProjectile,
    isOurSummon,
    OWNER_PROP,
    ownerIdOf,
    PROJ_TAG,
    recordShot,
    rememberOwner,
    shotEntries,
    shotOf,
    SUMMON_TAG,
    withReason,
} from "./abilities_safety.js";

const UNTIL_PROP = "sg:cls_until"; // on a wolf: Date.now() ms when it goes
export const MAX_WOLVES = 2;
export const PROJ_LIFE_TICKS = 200;
const SWEEP_TICKS = 20;
// A shot's record outlives its hit (or its going) this long, so that every hit handler of that tick -
// the block hit, the entity hit, relics.js - still finds it.
const HIT_GRACE_TICKS = 2;

// Tests replace the clock (real time, so a restart cannot make a wolf permanent).
let clock = () => Date.now();
export function setSummonClock(fn) {
    clock = typeof fn === "function" ? fn : () => Date.now();
}

const memUntil = new Map(); // wolf id -> { entity, until } when UNTIL_PROP could not be written

function onlinePlayer(id) {
    return id ? world.getAllPlayers().find((p) => p.id === id) : undefined;
}

function puff(entity) {
    try {
        const l = entity.location;
        entity.dimension.spawnParticle("minecraft:basic_smoke_particle", { x: l.x, y: l.y + 0.5, z: l.z });
    } catch {
        // decoration only
    }
}

export function removeSummon(entity) {
    try {
        if (!entity) return;
        forgetOwner(entity);
        memUntil.delete(entity.id);
        if (!entity.isValid) return;
        puff(entity);
        entity.remove();
    } catch (e) {
        warnThrottled("classes.summon.remove", e);
    }
}

// A wolf's deadline (Date.now() ms): its property, or memory when the property was refused.
function untilOf(wolf) {
    let v;
    try {
        v = Number(wolf.getDynamicProperty(UNTIL_PROP));
    } catch {
        v = NaN;
    }
    return Number.isFinite(v) ? v : memUntil.get(wolf.id)?.until;
}

function wolvesIn(dimension) {
    try {
        return dimension.getEntities({ type: "minecraft:wolf", tags: [SUMMON_TAG] });
    } catch (e) {
        warnThrottled("classes.summon.find", e);
        return [];
    }
}

/** The caster's summoned wolves in their dimension, oldest first. */
export function wolvesOf(player) {
    return wolvesIn(player.dimension)
        .filter((w) => ownerIdOf(w) === player.id)
        .sort((a, b) => (untilOf(a) ?? 0) - (untilOf(b) ?? 0));
}

// Everything a summoned wolf needs, each in its own guard so one refusal does not cost a wolf that
// exists. Two are required: SUMMON_TAG (every rule and the sweep find the wolves by it) and the taming
// (an untamed wolf would be a wild one left in the world). The owner and the deadline fall back to
// memory. -> undefined, or the error that makes this wolf unusable (the caller removes it).
function dressWolf(wolf, player, until) {
    try {
        wolf.addTag(SUMMON_TAG);
    } catch (e) {
        return e;
    }
    try {
        wolf.setDynamicProperty(OWNER_PROP, player.id);
    } catch (e) {
        warnThrottled("classes.summon.owner", e);
        rememberOwner(wolf, player.id);
    }
    try {
        wolf.setDynamicProperty(UNTIL_PROP, until);
    } catch (e) {
        warnThrottled("classes.summon.until", e);
        memUntil.set(wolf.id, { entity: wolf, until });
    }
    try {
        wolf.triggerEvent("minecraft:ageable_grow_up"); // a spawn can roll a puppy
    } catch {
        // no such event on this wolf: it is already grown
    }
    try {
        if (!wolf.getComponent("minecraft:tameable")?.tame(player)) return new Error("the wolf could not be tamed");
    } catch (e) {
        return e;
    }
    return undefined;
}

/** step: { count 1..2, seconds } (already clamped). true, or a reason for the action bar. */
export function summonWolves(player, step) {
    const mine = wolvesOf(player);
    while (mine.length && mine.length + step.count > MAX_WOLVES) removeSummon(mine.shift());
    const until = clock() + step.seconds * 1000;
    const at = player.location;
    let made = 0;
    let why;
    for (let i = 0; i < step.count; i++) {
        let wolf;
        try {
            wolf = player.dimension.spawnEntity("minecraft:wolf", { x: at.x + (i ? 0.3 : -0.3), y: at.y, z: at.z });
        } catch (e) {
            warnThrottled("classes.summon.wolf", e);
            why ??= e;
            continue;
        }
        const err = dressWolf(wolf, player, until);
        if (!err) {
            made++;
            continue;
        }
        warnThrottled("classes.summon.wolf", err);
        why ??= err;
        removeSummon(wolf);
    }
    return made > 0 ? true : withReason(player, "Your wolves could not come.", why);
}

// --- projectiles ---------------------------------------------------------------------------------

/** Track one projectile `ownerId`'s ability just shot (prims.js tags and owns it too). */
export function trackShot(entity, ownerId) {
    recordShot(entity, ownerId, system.currentTick + PROJ_LIFE_TICKS);
}

export function liveShots() {
    return shotEntries()
        .map(([, s]) => s.entity)
        .filter((e) => e.isValid);
}

/** Stop tracking a shot and remove it (a shot prims.js could not finish). */
export function dropShot(entity) {
    forgetShot(entity);
    removeSummon(entity);
}

// A shot is done (it hit something, or its time is up): it goes now, its record HIT_GRACE_TICKS
// later - the other hit handlers of this tick still have to find it.
function finishShot(shot) {
    const s = shotOf(shot);
    if (s && s.doneAt === undefined) {
        s.doneAt = system.currentTick;
        system.runTimeout(() => forgetShot(shot), HIT_GRACE_TICKS); // .id: readable on a removed entity
    }
    removeSummon(shot);
}

// The spell fireball (abilities_prims.js PROJECTILES).
const EMBER_BOLT = "sg:ember_bolt";

// The safety net: an ember bolt lights nothing, but should the engine ever put fire where one landed,
// it goes out again wherever its caster may not build (a plot, a protected zone).
function clearFire(ownerId, dimension, at) {
    const owner = onlinePlayer(ownerId);
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            for (let dz = -1; dz <= 1; dz++) {
                const pos = { x: at.x + dx, y: at.y + dy, z: at.z + dz };
                try {
                    if (dimension.getBlock(pos)?.typeId !== "minecraft:fire") continue;
                    if (owner && canBuild(owner, dimension, pos)) continue;
                    dimension.setBlockType(pos, "minecraft:air");
                } catch {
                    // out of the world or unloaded: nothing to put out there
                }
            }
        }
    }
}

// Both hit handlers read only the shot's .id and .typeId (an ember bolt has removed itself by now):
// isOurProjectile and ownerIdOf look for its record first, its PROJ_TAG / OWNER_PROP after that.
function onShotHitBlock(ev) {
    const shot = ev.projectile;
    if (!isOurProjectile(shot)) return;
    const ownerId = ownerIdOf(shot);
    if (shot.typeId === EMBER_BOLT) {
        const at = floorVec(ev.location);
        const dimension = ev.dimension;
        system.run(() => clearFire(ownerId, dimension, at));
        system.runTimeout(() => clearFire(ownerId, dimension, at), 5);
    }
    finishShot(shot); // an arrow stuck in a block would be free to pick up
}

function onShotHitEntity(ev) {
    const shot = ev.projectile;
    if (!isOurProjectile(shot)) return;
    const target = ev.getEntityHit()?.entity;
    const owner = onlinePlayer(ownerIdOf(shot));
    if (target?.isValid && (!owner || !canHarm(owner, target))) {
        system.run(() => {
            try {
                if (target.isValid) target.extinguishFire(false);
            } catch {
                // not burning, or gone
            }
        });
    }
    finishShot(shot);
}

// --- hits by an ability's wolf or projectile ---------------------------------------------------------

/** The caster behind a hit (their wolf or their projectile), or undefined when it is not ours. */
function abilityOwner(source) {
    const shot = source?.damagingProjectile;
    if (isOurProjectile(shot)) return { id: ownerIdOf(shot) };
    const biter = source?.damagingEntity;
    if (biter?.typeId === "minecraft:wolf" && isOurSummon(biter)) return { id: ownerIdOf(biter) };
    return undefined;
}

function forbiddenHit(ev) {
    const ours = abilityOwner(ev.damageSource);
    if (!ours) return false;
    const owner = onlinePlayer(ours.id);
    return !owner || !canHarm(owner, ev.hurtEntity);
}

function wouldDie(ev) {
    const wolf = ev.hurtEntity;
    if (!isOurSummon(wolf)) return false;
    try {
        const hp = wolf.getComponent("minecraft:health")?.currentValue;
        return hp !== undefined && ev.damage >= hp;
    } catch {
        return false;
    }
}

// Read-only: only ev.cancel is set here; the removal waits a tick.
export function guardHurtBefore(ev) {
    if (forbiddenHit(ev)) {
        ev.cancel = true;
        return;
    }
    if (wouldDie(ev)) {
        ev.cancel = true;
        const wolf = ev.hurtEntity;
        system.run(() => removeSummon(wolf));
    }
}

// Without the beta before event: give a player back what a forbidden hit took.
function refundAfter(ev) {
    const victim = ev.hurtEntity;
    if (victim?.typeId !== "minecraft:player" || !forbiddenHit(ev) || !victim.isValid) return;
    const health = victim.getComponent("minecraft:health");
    if (!health || health.currentValue <= 0) return;
    health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + ev.damage));
}

// Belt and braces: a summon that died anyway (/kill, the void) leaves no XP behind.
function onDie(ev) {
    const dead = ev.deadEntity;
    if (!isOurSummon(dead)) return;
    let where;
    try {
        where = { dimension: dead.dimension, location: { ...dead.location } };
    } catch {
        return;
    }
    const sweep = () => {
        try {
            for (const orb of where.dimension.getEntities({ type: "minecraft:xp_orb", location: where.location, maxDistance: 3 })) orb.remove();
        } catch (e) {
            warnThrottled("classes.summon.xp", e);
        }
    };
    system.run(sweep);
    system.runTimeout(sweep, 25);
}

// --- the sweep ---------------------------------------------------------------------------------------

export function summonSweep() {
    const now = clock();
    const online = new Map(world.getAllPlayers().map((p) => [p.id, p]));
    for (const id of DIM_IDS) {
        let dimension;
        try {
            dimension = world.getDimension(id);
        } catch {
            continue;
        }
        for (const wolf of wolvesIn(dimension)) {
            const owner = online.get(ownerIdOf(wolf));
            const until = untilOf(wolf);
            let dead = false;
            try {
                dead = !!owner && (owner.getComponent("minecraft:health")?.currentValue ?? 1) <= 0;
            } catch {
                dead = false;
            }
            if (!owner || dead || owner.dimension.id !== id || !(until > now)) removeSummon(wolf);
        }
        // Projectiles from before a restart have no record: they go too.
        try {
            for (const shot of dimension.getEntities({ tags: [PROJ_TAG] })) if (!isAbilityShot(shot)) removeSummon(shot);
        } catch (e) {
            warnThrottled("classes.summon.shots", e);
        }
    }
    // A record stays HIT_GRACE_TICKS past its shot's going (a hit, its time, the void): hit events
    // for a shot that removed itself may still be on their way when the sweep sees it gone.
    const tick = system.currentTick;
    for (const [id, s] of shotEntries()) {
        if (s.doneAt !== undefined) {
            if (tick - s.doneAt >= HIT_GRACE_TICKS) forgetShot(id);
        } else if (!s.entity.isValid) s.doneAt = tick;
        else if (tick >= s.until) finishShot(s.entity);
    }
    // Memory kept for entities that went some other way (/kill, the void, an unloaded chunk).
    forgetOwner();
    for (const [id, m] of memUntil) if (!m.entity.isValid) memUntil.delete(id);
}

function removeWolvesOf(playerId) {
    for (const id of DIM_IDS) {
        try {
            for (const wolf of wolvesIn(world.getDimension(id))) if (ownerIdOf(wolf) === playerId) removeSummon(wolf);
        } catch (e) {
            warnThrottled("classes.summon.leave", e);
        }
    }
}

export function initSummons() {
    const before = /** @type {any} */ (world.beforeEvents);
    if (before.entityHurt) before.entityHurt.subscribe(safe("classes.summon.hurt", guardHurtBefore));
    else world.afterEvents.entityHurt.subscribe(safe("classes.summon.refund", refundAfter));
    world.afterEvents.entityDie.subscribe(safe("classes.summon.die", onDie));
    world.afterEvents.projectileHitBlock.subscribe(safe("classes.shot.block", onShotHitBlock));
    world.afterEvents.projectileHitEntity.subscribe(safe("classes.shot.entity", onShotHitEntity));
    // The leave event's player is gone: the removal happens on the next tick, by id.
    world.afterEvents.playerLeave.subscribe((ev) => system.run(() => removeWolvesOf(ev.playerId)));
    every(SWEEP_TICKS, "classes.summon.sweep", summonSweep);
}

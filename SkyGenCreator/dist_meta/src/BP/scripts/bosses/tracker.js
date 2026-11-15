// bosses/tracker.js - who damaged which boss FIGHT, and when that fight is over (bosses/data.js has the
// form chains and why a fight spans several entities).
//   - Damage: world.afterEvents.entityHurt on a boss's fight form. The player credited is the damaging
//     entity when it is a player; else the owner of the projectile (an ability's shot through
//     classes/abilities_safety.js shotOwnerOf, else the projectile component's owner); else the owner
//     of an ability wolf (ownerIdOf) or of a tamed pet. A killing blow counts only the health that was
//     left (no overkill credit). Damage by nothing a player owns (lava, other mobs) counts for nobody,
//     but is summed as the fight's `other`, and a fight form dying in the void marks the fight `voided`:
//     payout.js pays nothing for either (data.js unpaidReason - no one-hit-then-void or lava kills).
//   - A fight starts at the first player hit on a fight form. Every form that entity TRANSFORMS into
//     (entitySpawn, cause Transformed, the same boss within LINK_RADIUS) joins the same fight, so damage
//     on any form carries over. A chain's FIRST fight form is always a new boss, whatever the cause: it
//     comes out of a sealed form, the Ender rift (pedra_6), /summon or an egg, never out of a running
//     fight - so a boss summoned or woken next to a running fight is a fight of its own.
//   - A Transformed form picks the nearest fight of its boss, paid ones included (within a block, the
//     one active last): the death prop after the last form's death finds the fight that just paid and
//     not a neighbour's open one. A form of a paid fight is only remembered and pays nothing (a fight
//     form there becomes a boss of its own). A boss that dies unhit gets an empty fight at its death,
//     so its next forms follow it and not a neighbour's fight.
//   - The end, which pays exactly once: the last fight form dies, a death prop of the boss appears, or a
//     fight form dies and no next form follows within DEATH_GRACE_TICKS. A paid fight is kept for
//     CLOSED_KEEP_TICKS so its later death events find it and pay nothing; a fight nobody hit for
//     FIGHT_TTL_TICKS (despawned, unloaded) is dropped unpaid.
// In memory only: a script reload in the middle of a fight forgets that fight's damage.
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { ownerIdOf, shotOwnerOf } from "../classes/abilities_safety.js";
import { CLOSED_KEEP_TICKS, DEATH_GRACE_TICKS, FIGHT_TTL_TICKS, formOf, LINK_RADIUS } from "./data.js";

/** @type {any[]} every fight: open ones and recently paid ones (closedAt set) */
const fights = [];
/** entity id -> its fight */
const byEntity = new Map();
/** entity id -> entity: a fight form that did not come out of a running fight (summoned, woken, loaded) */
const fresh = new Map();
let nextFight = 1;
/** @type {(fight: any, why: string) => void} */
let onEnd = () => {};

const PLAYER = "minecraft:player";
const TRANSFORMED = "Transformed"; // EntityInitializationCause.Transformed (the enum's string value)
const VOID = "void"; // EntityDamageCause.void

/** The fights on record (tests, and a future status screen): open and recently paid. */
export function allFights() {
    return fights;
}

/** The fight an entity (or entity id) belongs to, or undefined. */
export function fightOfEntity(entityOrId) {
    return byEntity.get(typeof entityOrId === "string" ? entityOrId : entityOrId?.id);
}

function dimIdOf(entity) {
    try {
        return entity.dimension.id;
    } catch {
        return undefined; // a removed entity only still answers id and typeId
    }
}

function locOf(entity) {
    try {
        const l = entity.location;
        return { x: l.x, y: l.y, z: l.z };
    } catch {
        return undefined;
    }
}

function dist2(a, b) {
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

/** Fights this close (blocks) to the nearest one count as a tie, which the one active last wins. */
const TIE_BLOCKS = 1;

/** The tick a fight last had something happen: a hit, a death, a next form, its payout. */
function activeAt(f) {
    return Math.max(f.last, f.advanced, f.closedAt ?? -Infinity);
}

/**
 * The nearest fight of boss `bossId` in dimension `dimId` within LINK_RADIUS of `loc`: open ones only,
 * or (`withPaid`) paid ones too. Within TIE_BLOCKS of the nearest, the one active last wins.
 */
function nearestFight(bossId, dimId, loc, withPaid = false) {
    const near = [];
    for (const f of fights) {
        if (f.boss !== bossId || f.dimId !== dimId || (!withPaid && f.closedAt !== undefined)) continue;
        const d = Math.sqrt(dist2(f.pos, loc));
        if (d <= LINK_RADIUS) near.push({ f, d });
    }
    if (!near.length) return undefined;
    const min = Math.min(...near.map((n) => n.d));
    let best;
    for (const n of near) {
        if (n.d > min + TIE_BLOCKS) continue;
        const a = activeAt(n.f);
        const b = best ? activeAt(best.f) : -Infinity;
        if (!best || a > b || (a === b && n.d < best.d)) best = n;
    }
    return best.f;
}

/** A chain's first fight form: only a sealed form, the rift, /summon or an egg makes one (a new boss). */
function isStart(typeId, info) {
    return info.kind === "fight" && info.boss.fight[0] === typeId;
}

function link(fight, entity) {
    byEntity.set(entity.id, fight);
    fight.entities.add(entity.id);
}

function newFight(bossId, dimId, pos) {
    const now = system.currentTick;
    const f = {
        id: nextFight++,
        boss: bossId,
        dimId,
        pos,
        entities: new Set(),
        dmg: new Map(), // player id -> damage
        other: 0, // damage by nothing a player owns (lava, golems, the void): data.js unpaidReason
        voided: false, // a fight form of it died in the void: it pays nothing
        names: new Map(), // player id -> name when last seen hitting
        lastHp: new Map(), // entity id -> health after its last survived hit
        started: now,
        last: now,
        advanced: -Infinity, // tick a next form last appeared
        closedAt: undefined,
        why: undefined,
    };
    fights.push(f);
    return f;
}

function isPlayer(entity) {
    try {
        return entity?.typeId === PLAYER;
    } catch {
        return false;
    }
}

function nameOf(id) {
    try {
        return world.getAllPlayers().find((p) => p.id === id)?.name;
    } catch {
        return undefined;
    }
}

function projectileOwner(projectile) {
    try {
        const owner = projectile.getComponent("minecraft:projectile")?.owner;
        return isPlayer(owner) ? owner.id : undefined;
    } catch {
        return undefined;
    }
}

function petOwner(entity) {
    try {
        return entity.getComponent("minecraft:tameable")?.tamedToPlayerId;
    } catch {
        return undefined;
    }
}

/**
 * The player credited for a hit: { id, name? } or undefined (see the header). `source` is an
 * EntityDamageSource.
 */
export function attackerOf(source) {
    const de = source?.damagingEntity;
    if (isPlayer(de)) {
        try {
            return { id: de.id, name: de.name };
        } catch {
            return undefined;
        }
    }
    const proj = source?.damagingProjectile;
    let id = proj ? (shotOwnerOf(proj) ?? projectileOwner(proj)) : undefined;
    if (id === undefined && de) id = ownerIdOf(de) ?? petOwner(de);
    return typeof id === "string" && id ? { id, name: nameOf(id) } : undefined;
}

/** The fight `entity` belongs to; with `create`, a new one when none is known or near. */
function fightFor(entity, info, create) {
    const known = byEntity.get(entity.id);
    if (known) return known;
    const dimId = dimIdOf(entity);
    const loc = locOf(entity);
    if (!dimId || !loc) return undefined;
    if (fresh.has(entity.id)) {
        // a boss of its own: never merged into another fight of the same boss nearby
        if (!create) return undefined;
        fresh.delete(entity.id);
        const own = newFight(info.boss.id, dimId, loc);
        link(own, entity);
        return own;
    }
    // unknown and not announced (it was there before the scripts started): the fight around it, or a new one
    const f = nearestFight(info.boss.id, dimId, loc) ?? (create ? newFight(info.boss.id, dimId, loc) : undefined);
    if (f) link(f, entity);
    return f;
}

/** The damage a hit counts for: all of it, except a killing blow counts only the health that was left. */
function creditOf(fight, entity, damage) {
    let health;
    try {
        health = entity.getComponent("minecraft:health");
    } catch {
        health = undefined;
    }
    const now = typeof health?.currentValue === "number" ? health.currentValue : undefined;
    if (now === undefined) return damage;
    if (now > 0) {
        fight.lastHp.set(entity.id, now);
        return damage;
    }
    const before = fight.lastHp.get(entity.id) ?? (typeof health.effectiveMax === "number" ? health.effectiveMax : damage);
    return Math.max(0, Math.min(damage, before));
}

/** entityHurt after: credit a hit on a boss's fight form. Returns the fight it counted for (tests). */
export function onBossHurt(ev) {
    const entity = ev.hurtEntity;
    const info = formOf(entity?.typeId);
    if (!info || info.kind !== "fight") return undefined;
    const damage = Number(ev.damage);
    if (!(damage > 0)) return undefined;
    const who = attackerOf(ev.damageSource);
    const fight = fightFor(entity, info, !!who);
    if (!fight || fight.closedAt !== undefined) return undefined;
    fight.last = system.currentTick;
    fight.pos = locOf(entity) ?? fight.pos;
    const credit = creditOf(fight, entity, damage);
    if (!(credit > 0)) return fight;
    if (!who) {
        fight.other += credit; // nobody's: counts against the fight's payout (data.js MIN_PLAYER_DAMAGE)
        return fight;
    }
    fight.dmg.set(who.id, (fight.dmg.get(who.id) ?? 0) + credit);
    if (who.name) fight.names.set(who.id, who.name);
    return fight;
}

function finish(fight, why) {
    if (fight.closedAt !== undefined) return;
    fight.closedAt = system.currentTick;
    fight.why = why;
    try {
        onEnd(fight, why);
    } catch (e) {
        warnThrottled("bosses.payout", e);
    }
}

/**
 * A next form of the fight's boss standing near the fight that no spawn event announced (belt and
 * braces before a mid-fight death is called the end): links it and returns true.
 */
function findNextForm(fight, deadId) {
    let list;
    try {
        list = world.getDimension(fight.dimId).getEntities({ location: fight.pos, maxDistance: LINK_RADIUS });
    } catch {
        return false; // unloaded: nothing to find
    }
    for (const e of list) {
        const info = formOf(e.typeId);
        if (!info || info.boss.id !== fight.boss || info.kind === "sealed" || e.id === deadId) continue;
        // another boss of the same kind (summoned, woken, unhit) is never this one's next form
        if (fresh.has(e.id) || isStart(e.typeId, info)) continue;
        const other = byEntity.get(e.id);
        if (other && other !== fight) continue;
        if (!e.isValid) continue;
        link(fight, e);
        if (info.kind === "prop") finish(fight, "slain");
        return true;
    }
    return false;
}

/** entityDie after: the last form ends the fight; another form ends it only if no next form follows. */
export function onBossDie(ev) {
    const entity = ev.deadEntity;
    const info = formOf(entity?.typeId);
    if (!info || info.kind !== "fight") return;
    // a boss that dies unhit (lava, /kill) gets an empty fight here, so its next forms follow it
    const fight = fightFor(entity, info, fresh.has(entity.id));
    if (!fight || fight.closedAt !== undefined) return;
    fight.last = system.currentTick;
    fight.pos = locOf(entity) ?? fight.pos; // where its next form or death prop appears
    if (ev.damageSource?.cause === VOID) fight.voided = true; // fell off an island: pays nothing (payout.js)
    if (info.final) return finish(fight, "slain");
    const at = system.currentTick;
    const deadId = entity.id;
    system.runTimeout(
        safe("bosses.grace", () => {
            if (fight.closedAt !== undefined || fight.advanced >= at) return;
            if (!findNextForm(fight, deadId)) finish(fight, "slain (no next form)");
        }),
        DEATH_GRACE_TICKS,
    );
}

/**
 * entitySpawn after: a boss form an entity of a fight transformed into joins that fight (a paid one:
 * remembered, pays nothing). A fight form that did not come out of a running fight (a chain's first
 * form, summoned, woken from its seal, loaded) is a fight of its own at its first hit.
 */
export function onBossSpawn(ev) {
    const entity = ev.entity;
    const info = formOf(entity?.typeId);
    if (!info || info.kind === "sealed" || byEntity.has(entity.id)) return;
    const transformed = ev.cause === undefined || ev.cause === TRANSFORMED;
    const dimId = dimIdOf(entity);
    const loc = locOf(entity);
    if (!dimId || !loc) return;
    const fight = transformed && !isStart(entity.typeId, info) ? nearestFight(info.boss.id, dimId, loc, true) : undefined;
    if (!fight || (fight.closedAt !== undefined && info.kind === "fight")) {
        if (info.kind === "fight") fresh.set(entity.id, entity);
        return;
    }
    link(fight, entity);
    // the death prop (or the swap before it) of a fight that already paid: remember it, pay nothing
    if (fight.closedAt !== undefined) return;
    fight.advanced = system.currentTick;
    fight.last = system.currentTick;
    fight.pos = loc;
    if (info.kind === "prop") finish(fight, "slain");
}

/** Drop paid fights after CLOSED_KEEP_TICKS and idle open ones after FIGHT_TTL_TICKS. */
export function sweepFights(now = system.currentTick) {
    for (let i = fights.length - 1; i >= 0; i--) {
        const f = fights[i];
        const gone = f.closedAt !== undefined ? now - f.closedAt > CLOSED_KEEP_TICKS : now - f.last > FIGHT_TTL_TICKS;
        if (!gone) continue;
        fights.splice(i, 1);
        for (const id of f.entities) if (byEntity.get(id) === f) byEntity.delete(id);
    }
    for (const [id, e] of fresh) {
        let valid = false;
        try {
            valid = e.isValid;
        } catch {
            valid = false;
        }
        if (!valid) fresh.delete(id);
    }
}

let started = false;

/** Subscribe the events (module init, after worldLoad). `end(fight, why)` pays a finished fight. */
export function initTracker(end) {
    if (typeof end === "function") onEnd = end;
    if (started) return;
    started = true;
    world.afterEvents.entityHurt.subscribe(safe("bosses.hurt", onBossHurt));
    world.afterEvents.entityDie.subscribe(safe("bosses.die", onBossDie));
    world.afterEvents.entitySpawn.subscribe(safe("bosses.spawn", onBossSpawn));
    every(200, "bosses.sweep", () => sweepFights());
}

// What the ENGINE does when a projectile lands, read from the pack's own entity definition: the mock
// models neither flight nor minecraft:projectile's on_hit. A test calls these where the game would
// act, then fires the matching after event (projectileHitBlock / projectileHitEntity).
//   on_hit.catch_fire         a block hit lights fire in the air block the shot came from; an entity
//                             hit sets the struck entity burning
//   on_hit.impact_damage      its damage, credited to the shot's owner (the entityHurt before event
//                             may cancel it, as abilities_summons.js does); with its own catch_fire
//                             the struck entity burns (5 s, as vanilla)
// Only BP/entities is read (the game uses a pack's definition over vanilla's): an id the pack does
// not define (vanilla's arrow) has no on_hit here.
import { readdirSync, readFileSync } from "node:fs";

const DIR = new URL("../../BP/entities/", import.meta.url);

/** The pack's "minecraft:entity" definition of `id` (any BP/entities file), or undefined. */
export function packEntityDef(id) {
    for (const name of readdirSync(DIR)) {
        if (!name.endsWith(".json")) continue;
        const def = JSON.parse(readFileSync(new URL(name, DIR), "utf8"))["minecraft:entity"];
        if (def?.description?.identifier === id) return def;
    }
    return undefined;
}

/** Every BP/entities file that defines `id`. */
export function packEntityFiles(id) {
    return readdirSync(DIR).filter((name) => name.endsWith(".json") && JSON.parse(readFileSync(new URL(name, DIR), "utf8"))["minecraft:entity"]?.description?.identifier === id);
}

export function onHitOf(id) {
    return packEntityDef(id)?.components?.["minecraft:projectile"]?.on_hit;
}

const amount = (d) => (typeof d === "number" ? d : Array.isArray(d) ? d[0] : (d?.min ?? 0));

/**
 * A shot of `typeId` hits the block at `at`, moving along `dir`: the engine's fire, in the air block
 * on the side it came from (the main axis of `dir`). -> the positions it lit.
 */
export function engineHitBlock(dim, typeId, at, dir) {
    if (!onHitOf(typeId)?.catch_fire) return [];
    const axis = ["x", "y", "z"].reduce((a, b) => (Math.abs(dir[b]) > Math.abs(dir[a]) ? b : a));
    const pos = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
    pos[axis] -= Math.sign(dir[axis]);
    if (dim.getBlock(pos)?.typeId !== "minecraft:air") return [];
    dim.setBlockType(pos, "minecraft:fire");
    return [pos];
}

/**
 * A shot of `shot.typeId` (it may already be gone: only .typeId is read) strikes `target`, thrown by
 * `owner`. -> { damage (0 when cancelled or none), cancelled, burns }
 */
export function engineHitEntity(H, shot, target, owner) {
    const hit = onHitOf(shot.typeId) ?? {};
    const impact = hit.impact_damage;
    const damage = impact ? amount(impact.damage) : 0;
    let cancelled = false;
    if (damage > 0) {
        const damageSource = { cause: "projectile", damagingEntity: owner, damagingProjectile: shot };
        cancelled = !!H.fireBefore("entityHurt", { hurtEntity: target, damage, damageSource }).cancel;
        if (!cancelled) target.applyDamage(damage, { cause: "projectile", damagingEntity: owner });
    }
    const burns = !cancelled && (!!hit.catch_fire || impact?.catch_fire === true);
    if (burns) target.setOnFire(5, true);
    return { damage: cancelled ? 0 : damage, cancelled, burns };
}

// bosses/colossus_shots.js - the Seedstone Colossus's fireballs come out of its CHEST (the furnace maw).
// Its throw window (sg:throw in BP/entities/bosses_new/colossus.json) keeps the game's own
// minecraft:behavior.ranged_attack + minecraft:shooter: the aim, line of sight, 1.0-1.3 s interval and the shard's
// damage (colossus_shard.json) are all the engine's and unchanged. The moment a sg:colossus_shard appears whose
// projectile owner is a Colossus (entitySpawn), this moves it to the maw in world space and launches it again from
// there at the boss's target:
//   muzzle   = the boss's feet + MUZZLE.up, + MUZZLE.forward along its body facing (getRotation().y), + MUZZLE.right
//   velocity = SHOT.speed blocks/tick (the shard's "power"), pitched so the shard's own gravity and inertia carry it
//              to the target's chest (aimVelocity simulates the flight tick by tick), with the vanilla spread
//              (uncertainty_base - difficulty * uncertainty_multiplier, as the engine's own shot had)
// spits a cone of fire along the shot (CONE, aimed through a Molang variable) and bumps the boss's sg:shot property,
// which plays the client's `blast` (maw snaps open, flare, recoil) through controller.animation.sg_colossus.blast.
// Nothing solid may stand between the boss's centre line and the muzzle (muzzleClear: block rays at the bottom and top
// of the shard's box): a wall, trunk or pillar right in front of the chest, or a pane / fence / bars between the body
// and the muzzle, would swallow the shot or let it through the barrier - then it stays where the game spawned it. MUZZLE is the `maw` locator in the throw animation's hold pose at the client
// scale (tools/bosses_new/colossus_muzzle.mjs); harness/tests/scenario.bosses_new_shots.test.mjs recomputes it from the
// model and fails when they drift apart. Should a step fail, the shard flies on from where the game spawned it.
import { GameMode, MolangVariableMap, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";

export const BOSS = "sg:boss_colossus";
export const SHARD = "sg:colossus_shard";
export const SHOT_PROP = "sg:shot";
export const SHOT_WRAP = 8; // sg:shot is an int 0..7 (BP entity property); the client only looks for a change

/** Blocks from the boss's feet, in its own frame (the `maw` locator, throw hold pose, x1.2 client scale). */
export const MUZZLE = { right: 0, up: 2.719, forward: 1.295 };
/** The shard's collision box (colossus_shard.json minecraft:collision_box, width = height), in blocks. */
export const SHARD_BOX = 0.45;
/** The cone of fire the maw spits along each shot (RP/particles/bosses_new/colossus_blast_cone.json reads v.aim.x/y/z). */
export const CONE = "sg:colossus_blast_cone";
const CLEARANCE = 0.1; // how far past the front face of a shard at the muzzle the way must be open
/** The shard's flight (colossus_shard.json minecraft:projectile: power, gravity, inertia, uncertainty_*). */
export const SHOT = { speed: 1.4, gravity: 0.025, inertia: 0.99, uncertaintyBase: 6, uncertaintyMultiplier: 1 };
const DIFFICULTY = { Peaceful: 0, Easy: 1, Normal: 2, Hard: 3 };
const ADOPT_RADIUS = 5; // an ownerless shard this close to a throwing Colossus is its shot
const TARGET_RADIUS = 32; // the boss's follow range, for when the engine names no target
const FARTHEST_PITCH = 35; // degrees; with 0.99 inertia the longest throws are a little under 45

const rad = (deg) => (deg * Math.PI) / 180;
const typeOf = (e) => {
    try {
        return e?.typeId;
    } catch {
        return undefined;
    }
};

/** World position of the muzzle of a Colossus standing at `feet` with body yaw `yawDeg`. */
export function muzzleAt(feet, yawDeg, m = MUZZLE) {
    const f = { x: -Math.sin(rad(yawDeg)), z: Math.cos(rad(yawDeg)) }; // yaw 0 faces +Z (south)
    const r = { x: -Math.cos(rad(yawDeg)), z: -Math.sin(rad(yawDeg)) }; // its right hand side
    return { x: feet.x + f.x * m.forward + r.x * m.right, y: feet.y + m.up, z: feet.z + f.z * m.forward + r.z * m.right };
}

/**
 * Whether the way out of the chest is open: two block rays from the boss's own centre line (in open air: the boss
 * stands there) along its body facing, at the bottom and the top of the shard's box, as far as the front face of a
 * shard at the muzzle. Liquids and passable blocks (grass, flowers, torches) do not stop it; anything solid does.
 */
export function muzzleClear(dimension, feet, yawDeg, m = MUZZLE) {
    const start = muzzleAt(feet, yawDeg, { ...m, forward: 0 });
    const dir = { x: -Math.sin(rad(yawDeg)), y: 0, z: Math.cos(rad(yawDeg)) };
    const maxDistance = m.forward + SHARD_BOX / 2 + CLEARANCE;
    for (const h of [0.05, SHARD_BOX - 0.05]) {
        const from = { x: start.x, y: start.y + h, z: start.z };
        if (dimension.getBlockFromRay(from, dir, { maxDistance, includeLiquidBlocks: false, includePassableBlocks: false })) return false;
    }
    return true;
}

/** Height (relative to the start) at which a shot of `speed` at `pitch` degrees crosses horizontal distance `dist`. */
export function heightAt(dist, pitch, speed = SHOT.speed, gravity = SHOT.gravity, inertia = SHOT.inertia) {
    let vh = speed * Math.cos(rad(pitch));
    let vy = speed * Math.sin(rad(pitch));
    let x = 0;
    let y = 0;
    for (let tick = 0; tick < 200; tick++) {
        const nx = x + vh;
        const ny = y + vy;
        if (nx >= dist) return y + ((ny - y) * (dist - x)) / (nx - x);
        x = nx;
        y = ny;
        vh *= inertia; // the projectile tick: move, then inertia, then gravity
        vy = vy * inertia - gravity;
        if (vh < 1e-4) break;
    }
    return -Infinity;
}

/** Launch velocity (blocks/tick, magnitude `speed`) from `from` that lands on `to` - the low arc, or the farthest one. */
export function aimVelocity(from, to, speed = SHOT.speed, gravity = SHOT.gravity, inertia = SHOT.inertia) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) {
        const len = Math.hypot(dx, dy, dz) || 1;
        return { x: (dx / len) * speed, y: (dy / len) * speed, z: (dz / len) * speed };
    }
    let best = FARTHEST_PITCH; // beyond every arc's horizontal reach (inertia): a long lob
    let bestH = -Infinity;
    for (let p = -85; p <= 70; p += 1) {
        const h = heightAt(dist, p, speed, gravity, inertia);
        if (h > bestH) [best, bestH] = [p, h];
    }
    let pitch = best; // out of reach: the arc that gets highest there
    if (bestH >= dy) {
        let [lo, hi] = [-85, best];
        for (let i = 0; i < 40; i++) {
            const mid = (lo + hi) / 2;
            if (heightAt(dist, mid, speed, gravity, inertia) < dy) lo = mid;
            else hi = mid;
        }
        pitch = (lo + hi) / 2;
    }
    const h = speed * Math.cos(rad(pitch));
    return { x: (dx / dist) * h, y: speed * Math.sin(rad(pitch)), z: (dz / dist) * h };
}

/** Where to aim at `target`: its chest (a bit over half its eye height; 1 block up when that cannot be read). */
export function aimPoint(target) {
    const l = target.location;
    let up = 1;
    try {
        up = Math.min(1.1, Math.max(0.3, (target.getHeadLocation().y - l.y) * 0.62));
    } catch {
        // no head location: a player-sized guess
    }
    return { x: l.x, y: l.y + up, z: l.z };
}

/** The spread the engine gave its own shot: uncertainty_base - difficulty * uncertainty_multiplier. */
export function shotUncertainty() {
    let d = DIFFICULTY.Normal;
    try {
        d = DIFFICULTY[world.getDifficulty()] ?? d;
    } catch {
        // keep Normal
    }
    return Math.max(0, SHOT.uncertaintyBase - d * SHOT.uncertaintyMultiplier);
}

function targetOf(boss) {
    try {
        const t = boss.target;
        if (t?.isValid) return t;
    } catch {
        // beta property missing or the boss is gone: look for the nearest player instead
    }
    try {
        const near = boss.dimension.getPlayers({ location: boss.location, maxDistance: TARGET_RADIUS, closest: 1, excludeGameModes: [GameMode.Creative, GameMode.Spectator] });
        return near[0];
    } catch {
        return undefined;
    }
}

// The Colossus this shard belongs to: its projectile owner, or (should the game not report one) a Colossus in its
// throw state right next to it, which then becomes the owner so the hit counts as the boss's.
function bossOf(shard, proj) {
    let owner;
    try {
        owner = proj.owner;
    } catch {
        owner = undefined;
    }
    if (owner) return typeOf(owner) === BOSS ? owner : undefined;
    try {
        const near = shard.dimension.getEntities({ type: BOSS, location: shard.location, maxDistance: ADOPT_RADIUS });
        const boss = near.find((b) => b.getProperty("sg:state") === "throw");
        if (boss) proj.owner = boss;
        return boss;
    } catch {
        return undefined;
    }
}

/** sg:shot + 1 (wrapping): the client plays the blast once per change. */
export function bumpShot(boss) {
    try {
        const n = Number(boss.getProperty(SHOT_PROP) ?? 0);
        boss.setProperty(SHOT_PROP, (n + 1) % SHOT_WRAP);
    } catch (err) {
        warnThrottled("bosses.colossus.shot_prop", err);
    }
}

function fallbackDirection(shard, yawDeg) {
    try {
        const v = shard.getVelocity();
        const len = Math.hypot(v.x, v.y, v.z);
        if (len > 1e-3) return { x: v.x / len, y: v.y / len, z: v.z / len };
    } catch {
        // no velocity to read: straight ahead
    }
    return { x: -Math.sin(rad(yawDeg)), y: 0, z: Math.cos(rad(yawDeg)) };
}

// The cone of fire out of the maw along the shot: CONE at the shard's centre, v.aim = the unit launch direction.
function spitFire(dimension, from, velocity) {
    try {
        const len = Math.hypot(velocity.x, velocity.y, velocity.z) || 1;
        const vars = new MolangVariableMap();
        vars.setVector3("variable.aim", { x: velocity.x / len, y: velocity.y / len, z: velocity.z / len });
        dimension.spawnParticle(CONE, { x: from.x, y: from.y + SHARD_BOX / 2, z: from.z }, vars);
    } catch (err) {
        warnThrottled("bosses.colossus.cone", err);
    }
}

/**
 * Moves one shot of `boss` to its chest maw and launches it at the boss's target, with a cone of fire.
 * -> { from, velocity, uncertainty } once it flies from the maw, or undefined (left where the game put it: the way out
 * of the chest is blocked, or a step failed).
 */
export function launchFromChest(boss, shard, proj) {
    let from;
    let yaw;
    try {
        yaw = boss.getRotation().y;
        from = muzzleAt(boss.location, yaw);
    } catch (err) {
        warnThrottled("bosses.colossus.muzzle", err);
        return undefined;
    }
    let clear = false;
    try {
        clear = muzzleClear(boss.dimension, boss.location, yaw);
    } catch (err) {
        warnThrottled("bosses.colossus.muzzle_ray", err);
    }
    if (!clear) return undefined; // a block in the way (or no answer): the game's own spot inside the boss, its own aim
    const target = targetOf(boss);
    let velocity;
    if (target) {
        const { gravity, inertia } = flightOf(proj);
        velocity = aimVelocity(from, aimPoint(target), SHOT.speed, gravity, inertia);
    } else {
        const d = fallbackDirection(shard, yaw);
        velocity = { x: d.x * SHOT.speed, y: d.y * SHOT.speed, z: d.z * SHOT.speed };
    }
    try {
        shard.teleport(from);
    } catch (err) {
        warnThrottled("bosses.colossus.teleport", err);
        return undefined; // still flying from the game's spot, on the game's own aim
    }
    const uncertainty = shotUncertainty();
    try {
        proj.shoot(velocity, { uncertainty });
    } catch (err) {
        warnThrottled("bosses.colossus.shoot", err);
        try {
            shard.clearVelocity();
            shard.applyImpulse(velocity);
        } catch (err2) {
            warnThrottled("bosses.colossus.impulse", err2);
        }
    }
    spitFire(boss.dimension, from, velocity);
    return { from, velocity, uncertainty };
}

const num = (v, fallback) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

// The shard's own gravity and air inertia as the game reports them (the file's numbers when it cannot).
function flightOf(proj) {
    try {
        return { gravity: num(proj.gravity, SHOT.gravity), inertia: num(proj.airInertia, SHOT.inertia) };
    } catch {
        return { gravity: SHOT.gravity, inertia: SHOT.inertia };
    }
}

/** entitySpawn after: a Colossus's shard leaves its chest, and the chest plays the blast. */
export function onShardSpawn(ev) {
    const shard = ev.entity;
    if (typeOf(shard) !== SHARD) return;
    let proj;
    try {
        proj = shard.getComponent("minecraft:projectile");
    } catch {
        return;
    }
    if (!proj) return;
    const boss = bossOf(shard, proj);
    if (!boss) return;
    launchFromChest(boss, shard, proj);
    bumpShot(boss);
}

let started = false;

export function initColossusShots() {
    if (started) return;
    started = true;
    world.afterEvents.entitySpawn.subscribe(safe("bosses.colossus.shot", onShardSpawn));
}

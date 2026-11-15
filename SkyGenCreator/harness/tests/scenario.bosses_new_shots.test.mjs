// Bosses, the Seedstone Colossus's fireballs leave its CHEST (the owner: "when the boss throws the fireballs make it
// come out of his chest"). BP/scripts/bosses/colossus_shots.js moves each sg:colossus_shard the engine's ranged_attack
// spawns to the furnace maw and launches it again from there. Checked here: MUZZLE is the real `maw` locator in the
// throw animation's hold pose at the client scale (recomputed from the model, animation and client entity files by
// tools/bosses_new/colossus_muzzle.mjs); SHOT is the shard file's flight; the throw window's shooter, interval and
// damage are unchanged; the muzzle turns with the body; the aim lands on the target under the shard's own gravity and
// inertia; the spawn handler (moves only a Colossus's shard, adopts an ownerless one next to a throwing Colossus,
// flies straight ahead without a target, leaves a shard it could not move on the game's aim) and the sg:shot pulse the
// client's blast animation plays on; the cone of fire spat along each shot (CONE, v.aim); the way out of the chest
// (muzzleClear: a wall, trunk, bars or pane in front of the chest keep the shot where the game spawned it, while a
// flower, water, the floor or a wall past the shard's front do not). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses_new_shots.test.mjs
// NOT covered: the engine's own spawn point and timing, how the blast looks in game, the real body-yaw lag.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness as H } from "../mock/server.js";
import * as L from "./bosses_new_lib.mjs";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const shots = await import(`${S}bosses/colossus_shots.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { measureMuzzle } = await import("../../tools/bosses_new/colossus_muzzle.mjs");

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const OW = "minecraft:overworld";
const dim = H.dimension(OW);
const BP = L.defs("BP/entities", "minecraft:entity");
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b} (+-${eps})`);
const nearV = (a, b, eps, what) => ["x", "y", "z"].forEach((k) => near(a[k], b[k], eps, `${what}.${k}`));
const len = (v) => Math.hypot(v.x, v.y, v.z);

// The flight as the game runs it (move, then inertia, then gravity) - written independently of heightAt().
function missOf(from, v0, to, { gravity = shots.SHOT.gravity, inertia = shots.SHOT.inertia } = {}) {
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    let p = { ...from };
    let v = { ...v0 };
    for (let tick = 0; tick < 300; tick++) {
        const n = { x: p.x + v.x, y: p.y + v.y, z: p.z + v.z };
        const d0 = Math.hypot(p.x - from.x, p.z - from.z);
        const d1 = Math.hypot(n.x - from.x, n.z - from.z);
        if (d1 >= dist) {
            const k = (dist - d0) / (d1 - d0);
            const at = { x: p.x + (n.x - p.x) * k, y: p.y + (n.y - p.y) * k, z: p.z + (n.z - p.z) * k };
            return Math.hypot(at.x - to.x, at.y - to.y, at.z - to.z);
        }
        p = n;
        v = { x: v.x * inertia, y: v.y * inertia - gravity, z: v.z * inertia };
    }
    return Infinity;
}

// A Colossus as the mock can hold one: its entity properties, body yaw and AI target.
let spot = 0;
function colossus({ yaw = 0, state = "throw", shot = 0, target, dx = 0, dz = 0 } = {}) {
    const at = { x: 1000 + (spot += 100) + dx, y: 70, z: dz };
    const b = H.spawnEntity(shots.BOSS, OW, at);
    const props = { "sg:state": state, "sg:intro": false, "sg:shot": shot };
    b.getProperty = (k) => props[k];
    b.setProperty = (k, v) => {
        props[k] = v;
    };
    b._rotation = { x: 0, y: yaw };
    b.target = target;
    b.__props = props;
    return b;
}
// The engine's own shot: spawned where the shooter's anchor puts it (inside the boss), owner set (null: none), then
// entitySpawn.
function engineShot(boss, owner = boss) {
    const shard = dim.spawnEntity(shots.SHARD, { x: boss.location.x, y: boss.location.y + 2.6, z: boss.location.z });
    const proj = shard.getComponent("minecraft:projectile");
    proj.owner = owner ?? undefined;
    H.fireAfter("entitySpawn", { entity: shard, cause: "Spawned" });
    return { shard, proj };
}
function player(name, at) {
    return H.addPlayer({ name, location: at });
}

// -------------------------------------------------------------------------------------------- data
test("MUZZLE is the maw locator in the throw hold pose at the client scale (recomputed from the files)", () => {
    const m = measureMuzzle();
    near(shots.MUZZLE.right, m.right, 0.01, "right");
    near(shots.MUZZLE.up, m.up, 0.01, "up");
    near(shots.MUZZLE.forward, m.forward, 0.01, "forward");
    const box = BP.get(shots.BOSS).def.components["minecraft:collision_box"];
    assert.ok(m.forward > box.width / 2, `the maw (${m.forward}) is in front of the collision box (half width ${box.width / 2})`);
    assert.ok(m.up > box.height * 0.6 && m.up < box.height, `the maw (${m.up}) is at chest height, under the ${box.height}-block box top`);
    const throwAnim = L.readJson("RP/animations/bosses_new/colossus.animation.json").animations["animation.sg_colossus.throw"];
    const timer = BP.get(shots.BOSS).def.component_groups["sg:throw"]["minecraft:timer"].time;
    assert.equal(throwAnim.loop, "hold_on_last_frame", "the throw pose holds (the muzzle stays put between shots)");
    assert.ok(throwAnim.animation_length >= timer, `the hold lasts the throw window (${throwAnim.animation_length} >= ${timer})`);
});

test("SHOT is the shard file's flight; the throw window's shooter, interval and damage are unchanged", () => {
    const p = BP.get(shots.SHARD).def.components["minecraft:projectile"];
    assert.equal(shots.SHOT.speed, p.power);
    assert.equal(shots.SHOT.gravity, p.gravity);
    assert.equal(shots.SHOT.inertia, p.inertia);
    assert.equal(shots.SHOT.uncertaintyBase, p.uncertainty_base);
    assert.equal(shots.SHOT.uncertaintyMultiplier, p.uncertainty_multiplier);
    assert.equal(p.on_hit.impact_damage.damage, 9);
    assert.equal(p.on_hit.mob_effect.effect, "slowness");
    const boss = BP.get(shots.BOSS).def;
    const g = boss.component_groups["sg:throw"];
    assert.equal(g["minecraft:shooter"].def, shots.SHARD);
    const ra = g["minecraft:behavior.ranged_attack"];
    assert.deepEqual([ra.attack_interval_min, ra.attack_interval_max, ra.burst_shots, ra.attack_radius], [1.0, 1.3, 1, 28]);
    assert.equal(g["minecraft:timer"].time, 3.6);
    assert.deepEqual(boss.description.properties[shots.SHOT_PROP], { type: "int", range: [0, shots.SHOT_WRAP - 1], default: 0, client_sync: true });
});

test("the blast is wired: the client animates blast_ctrl, which plays blast (muzzle at the maw) on each sg:shot change", () => {
    const client = L.readJson("RP/entity/bosses_new/colossus.entity.json")["minecraft:client_entity"].description;
    assert.ok(client.scripts.animate.includes("blast_ctrl"));
    assert.equal(client.animations.blast_ctrl, "controller.animation.sg_colossus.blast");
    const ctrl = L.readJson("RP/animation_controllers/bosses_new/colossus.animation_controllers.json").animation_controllers["controller.animation.sg_colossus.blast"];
    assert.match(JSON.stringify(ctrl.states.ready.transitions), /q\.property\('sg:shot'\) != v\.shots_seen/);
    assert.deepEqual(ctrl.states.fire.animations, ["blast"]);
    assert.ok(ctrl.states.init.on_entry.join(" ").includes("v.shots_seen = q.property('sg:shot')"), "a boss that loads in does not blast");
    const anims = L.readJson("RP/animations/bosses_new/colossus.animation.json").animations;
    const at0 = anims["animation.sg_colossus.blast"].particle_effects["0.0"];
    assert.ok(at0.some((e) => e.effect === "muzzle" && e.locator === "maw"), "sparks at the maw as the shot leaves");
    assert.equal(client.particle_effects.muzzle, "sg:colossus_muzzle");
    const thrown = JSON.stringify(anims["animation.sg_colossus.throw"]);
    assert.ok(!thrown.includes("fist_r") && !thrown.includes("arm_r\":{\"rotation\":{\"0.35"), "no hand throw left in the throw animation");
});

// -------------------------------------------------------------------------------------------- maths
test("muzzleAt: MUZZLE.forward along the body facing (yaw 0 = +Z), MUZZLE.up over the feet", () => {
    const f = { x: 10, y: 64, z: -5 };
    const { up, forward: fw } = shots.MUZZLE;
    nearV(shots.muzzleAt(f, 0), { x: 10, y: 64 + up, z: -5 + fw }, 1e-9, "yaw 0 (south)");
    nearV(shots.muzzleAt(f, 90), { x: 10 - fw, y: 64 + up, z: -5 }, 1e-9, "yaw 90 (west)");
    nearV(shots.muzzleAt(f, 180), { x: 10, y: 64 + up, z: -5 - fw }, 1e-9, "yaw 180 (north)");
    nearV(shots.muzzleAt(f, -90), { x: 10 + fw, y: 64 + up, z: -5 }, 1e-9, "yaw -90 (east)");
    // an off-centre muzzle goes to the body's right: facing south, right is west (-X)
    nearV(shots.muzzleAt(f, 0, { right: 1, up: 0, forward: 0 }), { x: 9, y: 64, z: -5 }, 1e-9, "right, yaw 0");
});

test("aimVelocity: 1.4 blocks/tick that land on the target under the shard's gravity and inertia", () => {
    const from = { x: 0, y: 72.7, z: 0 };
    for (const dist of [3, 7, 12, 18, 24, 28]) {
        for (const dy of [-3.5, -1.7, 0, 2.5]) {
            for (const ang of [0, 135]) {
                const to = { x: Math.cos(ang) * dist, y: from.y + dy, z: Math.sin(ang) * dist };
                const v = shots.aimVelocity(from, to);
                near(len(v), shots.SHOT.speed, 1e-9, `speed at ${dist}/${dy}`);
                const miss = missOf(from, v, to);
                assert.ok(miss < 0.1, `${dist} blocks away, ${dy} up: misses by ${miss.toFixed(3)}`);
                if (dist >= 12 && dy === 0) assert.ok(v.y > 0, "a far level shot is lobbed a little against the drop");
            }
        }
    }
    const far = shots.aimVelocity(from, { x: 0, y: from.y, z: 400 });
    near(len(far), shots.SHOT.speed, 1e-9, "out of reach: still full speed");
    assert.ok(far.y > 0 && far.z > 0, "out of reach: the farthest arc, towards the target");
});

// -------------------------------------------------------------------------------------------- the handler
test("a Colossus's shard is moved to its maw and launched at its target from there; sg:shot bumps", () => {
    const boss = colossus({ yaw: 30 });
    const p = player("Target1", { x: boss.location.x - 6, y: 70, z: boss.location.z + 12 });
    boss.target = p;
    const { shard, proj } = engineShot(boss);
    const from = shots.muzzleAt(boss.location, 30);
    nearV(shard.location, from, 1e-9, "shard at the maw");
    assert.equal(proj.__shots.length, 1, "launched once from the maw");
    const { velocity, options } = proj.__shots[0];
    near(len(velocity), shots.SHOT.speed, 1e-9, "speed");
    assert.equal(options.uncertainty, shots.SHOT.uncertaintyBase - 2 * shots.SHOT.uncertaintyMultiplier, "the engine's spread on Normal");
    const aim = { x: p.location.x, y: p.location.y + 1.62 * 0.62, z: p.location.z };
    assert.ok(missOf(from, velocity, aim) < 0.1, "flies onto the target's chest");
    assert.equal(boss.__props["sg:shot"], 1, "the blast plays");
    engineShot(boss);
    assert.equal(boss.__props["sg:shot"], 2);
    boss.__props["sg:shot"] = shots.SHOT_WRAP - 1;
    engineShot(boss);
    assert.equal(boss.__props["sg:shot"], 0, "wraps inside the property's range");
});

test("without a named target it aims at the nearest player; with none it flies straight out of the chest", () => {
    const boss = colossus({ yaw: 0 });
    const p = player("Near1", { x: boss.location.x, y: 70, z: boss.location.z + 9 });
    const a = engineShot(boss);
    assert.ok(missOf(shots.muzzleAt(boss.location, 0), a.proj.__shots[0].velocity, { x: p.location.x, y: 70 + 1.62 * 0.62, z: p.location.z }) < 0.1);
    H.removePlayer(p);
    const lone = colossus({ yaw: 90 });
    const b = engineShot(lone);
    const v = b.proj.__shots[0].velocity;
    nearV(b.shard.location, shots.muzzleAt(lone.location, 90), 1e-9, "still from the maw");
    nearV(v, { x: -shots.SHOT.speed, y: 0, z: 0 }, 1e-9, "straight ahead (west at yaw 90)");
    assert.equal(lone.__props["sg:shot"], 1);
});

test("only a Colossus's shots: someone else's shard, or another projectile, is left alone", () => {
    const boss = colossus();
    const other = player("Thrower", { x: boss.location.x + 3, y: 70, z: boss.location.z });
    const { shard, proj } = engineShot(boss, other);
    nearV(shard.location, { x: boss.location.x, y: 72.6, z: boss.location.z }, 1e-9, "not moved");
    assert.equal(proj.__shots.length, 0);
    assert.equal(boss.__props["sg:shot"], 0);
    const snow = dim.spawnEntity("minecraft:snowball", { x: boss.location.x, y: 72, z: boss.location.z });
    snow.getComponent("minecraft:projectile").owner = boss;
    H.fireAfter("entitySpawn", { entity: snow, cause: "Spawned" });
    assert.equal(snow.getComponent("minecraft:projectile").__shots.length, 0);
    assert.equal(boss.__props["sg:shot"], 0);
});

test("an ownerless shard next to a THROWING Colossus is its shot (and gets it as owner); next to an idle one it is not", () => {
    const boss = colossus({ yaw: 180 });
    const { shard, proj } = engineShot(boss, null);
    assert.equal(proj.owner, boss, "owner adopted, so the hit counts as the boss's");
    nearV(shard.location, shots.muzzleAt(boss.location, 180), 1e-9, "moved to the maw");
    assert.equal(boss.__props["sg:shot"], 1);
    const idle = colossus({ state: "idle" });
    const b = engineShot(idle, null);
    assert.equal(b.proj.owner, undefined);
    assert.equal(b.proj.__shots.length, 0);
    assert.equal(idle.__props["sg:shot"], 0);
});

// Every fire cone the script spits (Dimension.spawnParticle), with the Molang variables it was handed.
function watchCones(run) {
    const cones = [];
    const real = dim.spawnParticle;
    dim.spawnParticle = (id, loc, vars) => {
        cones.push({ id, loc, vars: vars?.__vars });
        return real(id, loc, vars);
    };
    try {
        run();
    } finally {
        dim.spawnParticle = real;
    }
    return cones;
}

test("each shot spits a cone of fire from the maw along its launch direction (v.aim, a unit vector)", () => {
    const boss = colossus({ yaw: -60 });
    boss.target = player("ConeTarget", { x: boss.location.x + 14, y: 70, z: boss.location.z + 7 });
    let shot;
    const cones = watchCones(() => (shot = engineShot(boss)));
    assert.equal(cones.length, 1);
    const [c] = cones;
    assert.equal(c.id, shots.CONE);
    const from = shots.muzzleAt(boss.location, -60);
    nearV(c.loc, { x: from.x, y: from.y + shots.SHARD_BOX / 2, z: from.z }, 1e-9, "at the shard's centre in the maw");
    const v = shot.proj.__shots[0].velocity;
    const aim = { x: c.vars["variable.aim.x"], y: c.vars["variable.aim.y"], z: c.vars["variable.aim.z"] };
    nearV(aim, { x: v.x / len(v), y: v.y / len(v), z: v.z / len(v) }, 1e-9, "v.aim");
    const fx = L.readJson("RP/particles/bosses_new/colossus_blast_cone.json").particle_effect;
    assert.equal(fx.description.identifier, shots.CONE);
    const cone = JSON.stringify(fx.components);
    for (const k of ["x", "y", "z"]) assert.ok(cone.includes(`v.aim.${k}`), `the cone reads v.aim.${k}`);
    const client = L.readJson("RP/entity/bosses_new/colossus.entity.json")["minecraft:client_entity"].description;
    assert.ok(Object.values(client.particle_effects).includes(shots.CONE), "the boss's client entity lists the cone");
});

test("a block in front of the chest (wall, trunk, bars, an overhang at the shard's top) keeps the shot where the game spawned it; the chest still blasts", () => {
    // yaw 0 faces +Z; the boss stands mid-block, so its muzzle (z + 1.295) is in the next block row
    for (const [block, dy] of [["minecraft:stone", 0], ["minecraft:oak_log", 0], ["minecraft:iron_bars", 0], ["minecraft:glass_pane", 0], ["minecraft:stone", 1]]) {
        const boss = colossus({ dx: 0.5, dz: 0.5 });
        const cell = { x: Math.floor(boss.location.x), y: Math.floor(boss.location.y + shots.MUZZLE.up) + dy, z: 1 };
        dim.setBlockType(cell, block);
        assert.equal(shots.muzzleClear(dim, boss.location, 0), false, `${block} at +${dy} blocks the way out`);
        let shot;
        const cones = watchCones(() => (shot = engineShot(boss)));
        nearV(shot.shard.location, { x: boss.location.x, y: boss.location.y + 2.6, z: boss.location.z }, 1e-9, `${block}: not moved`);
        assert.equal(shot.proj.__shots.length, 0, `${block}: keeps the game's own aim`);
        assert.equal(cones.length, 0, `${block}: no cone out of a blocked maw`);
        assert.equal(boss.__props["sg:shot"], 1, `${block}: the chest still blasts`);
        dim.setBlockType(cell, "minecraft:air");
    }
});

test("what does not block the maw: a flower or water there, the floor under it, a wall past the shard's front", () => {
    const layer = (boss, dy = 0) => Math.floor(boss.location.y + shots.MUZZLE.up) + dy;
    for (const [block, dy, dz] of [["minecraft:poppy", 0, 1], ["minecraft:short_grass", 0, 1], ["minecraft:water", 0, 1], ["minecraft:stone", -1, 1], ["minecraft:stone", 0, 2], ["minecraft:stone", 2, 1]]) {
        // standing at z 0.2 its muzzle is at z 1.495 (row 1) and the shard's front face (+ clearance) at z 1.82
        const boss = colossus({ dx: 0.5, dz: 0.2 });
        const cell = { x: Math.floor(boss.location.x), y: layer(boss, dy), z: dz };
        dim.setBlockType(cell, block);
        assert.equal(shots.muzzleClear(dim, boss.location, 0), true, `${block} at +${dy}, row ${dz} leaves the way open`);
        const { shard, proj } = engineShot(boss);
        nearV(shard.location, shots.muzzleAt(boss.location, 0), 1e-9, `${block}: moved to the maw`);
        assert.equal(proj.__shots.length, 1);
        dim.setBlockType(cell, "minecraft:air");
    }
    // the ray turns with the body: a wall to the boss's west blocks it facing west (yaw 90), not facing south
    const boss = colossus({ dx: 0.5, dz: 0.2 });
    const west ={ x: Math.floor(boss.location.x) - 1, y: layer(boss), z: 0 };
    dim.setBlockType(west, "minecraft:stone");
    assert.equal(shots.muzzleClear(dim, boss.location, 90), false, "facing the wall");
    assert.equal(shots.muzzleClear(dim, boss.location, 0), true, "facing away from it");
    dim.setBlockType(west, "minecraft:air");
});

test("a way out it cannot check (the ray throws) counts as blocked: the game's own spot and aim", () => {
    const boss = colossus();
    const real = dim.getBlockFromRay;
    dim.getBlockFromRay = () => {
        throw new Error("ray refused");
    };
    try {
        const { shard, proj } = engineShot(boss);
        nearV(shard.location, { x: boss.location.x, y: 72.6, z: boss.location.z }, 1e-9, "not moved");
        assert.equal(proj.__shots.length, 0);
        assert.equal(boss.__props["sg:shot"], 1);
    } finally {
        dim.getBlockFromRay = real;
    }
});

test("a shard that cannot be moved keeps the game's own aim, and the chest still blasts", () => {
    const boss = colossus();
    const shard = dim.spawnEntity(shots.SHARD, { x: boss.location.x, y: 72.6, z: boss.location.z });
    const proj = shard.getComponent("minecraft:projectile");
    proj.owner = boss;
    shard.teleport = () => {
        throw new Error("teleport refused");
    };
    H.fireAfter("entitySpawn", { entity: shard, cause: "Spawned" });
    assert.equal(proj.__shots.length, 0, "not re-aimed from a maw it never reached");
    assert.equal(boss.__props["sg:shot"], 1);
});

await run();

// scenario.anticheat_movement_c - the MOVEMENT checks against honest play the first version flagged
// (review round 1): a lag stall in the air, standing on a boss gate or a happy ghast, the Shadow
// Golem's damage-free punch, short teleports and split lag bursts against Step, a block that regrew
// in a lagging player's way, a setback spot that filled in, and explosions in protected areas.
// Bypasses that were closed are scenario.anticheat_movement_d.
import { addPlayer, assert, fresh, H, ItemStack, setBlock, setupAntiCheat, ticks, vl } from "./anticheat_lib.mjs";
import { ALL_IDS, at, drift, floor, grounded, ID, lastDetail, near, stand, totalVl, walk } from "./anticheat_movement_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat();
const core = A.core;
const HOME = { x: 0.5, y: 65, z: 0.5 };

function silent(p, label) {
    const vls = Object.fromEntries(ALL_IDS.map((id) => [id, vl(p, id)]).filter(([, v]) => v));
    assert.equal(totalVl(p), 0, `${label}: ${JSON.stringify(vls)}`);
}

function spawnAt(typeId, loc) {
    return H.spawnEntity(typeId, "minecraft:overworld", loc);
}

// --- lag -------------------------------------------------------------------------------------------

test("lag: a 1.4 s stall mid-jump (the server holds the player in the air) is not air time", () => {
    fresh();
    const p = grounded("Stall");
    at(p, { x: 0.5, y: 65.42, z: 0.5 }, { onGround: false });
    at(p, { x: 0.5, y: 65.75, z: 0.5 }, { onGround: false });
    for (let i = 0; i < 28; i++) at(p, { x: 0.5, y: 65.75, z: 0.5 }, { onGround: false });
    // the burst arrives: the rest of the jump
    for (const y of [65.6, 65.3, 65]) at(p, { x: 0.5, y, z: 0.5 }, { onGround: y === 65 });
    stand(p, 5);
    silent(p, "1.4 s stall");
    // A 3 s stall at a jump's peak, too (a mobile player on bad Wi-Fi).
    const q = grounded("Mobile");
    at(q, { x: 0.5, y: 66.2, z: 0.5 }, { onGround: false });
    for (let i = 0; i < 60; i++) at(q, { x: 0.5, y: 66.2, z: 0.5 }, { onGround: false });
    silent(q, "3 s stall");
});

test("lag: frozen 5 s in the air over the void alerts (fly) but never sets back", () => {
    fresh();
    const p = grounded("Statue");
    at(p, { x: 30.5, y: 90, z: 0.5 }, { onGround: false }); // a teleport: the tracker starts over
    const spot = { ...p.location };
    for (let i = 0; i < 99; i++) at(p, spot, { onGround: false });
    assert.equal(vl(p, ID.fly), 0, "4.95 s");
    for (let i = 0; i < 3; i++) at(p, spot, { onGround: false });
    assert.equal(vl(p, ID.fly), 1, "5 s");
    assert.match(lastDetail(ID.fly, p), /frozen 5s in the air/);
    ticks(2);
    assert.ok(near(p.location, spot), "alert only, even with the fly check on block");
    // The same 5 s right above a floor (standing on it, as far as the blocks go) is nothing.
    const q = grounded("Hover");
    at(q, { x: 0.5, y: 65.3, z: 0.5 }, { onGround: false });
    for (let i = 0; i < 110; i++) at(q, { x: 0.5, y: 65.3, z: 0.5 }, { onGround: false });
    assert.equal(vl(q, ID.fly), 0, "over a floor");
});

// --- standing on entities --------------------------------------------------------------------------

test("standing on a boss gate or a happy ghast is not standing on air; the same spot without one is", () => {
    fresh();
    const gate = spawnAt("sg:gate_colossus", { x: 20.5, y: 65, z: 0.5 }); // 5.9 wide, 4.8 high
    const p = grounded("GateTop");
    at(p, { x: 20.5, y: 69.8, z: 0.5 }, { onGround: true }); // climbed up there (> 8 blocks: a rebase)
    for (let i = 0; i < 80; i++) at(p, { x: 20.5 + (i % 2) * 0.01, y: 69.8, z: 0.5 }, { onGround: true });
    silent(p, "the middle of a gate");
    const c = grounded("GateCorner");
    at(c, { x: 23.2, y: 69.8, z: 3.2 }, { onGround: true }); // near a corner of its 5.9 x 5.9 top
    for (let i = 0; i < 80; i++) at(c, { x: 23.2, y: 69.8, z: 3.2 - (i % 2) * 0.01 }, { onGround: true });
    silent(c, "the corner of a gate");
    // jumping on top of it: every landing is on the gate
    const j = grounded("GateHopper");
    at(j, { x: 20.5, y: 69.8, z: 0.5 }, { onGround: true });
    for (let n = 0; n < 4; n++) {
        let y = 69.8;
        let vy = 0.42;
        for (let t = 0; t < 30 && !(y <= 69.8 && vy < 0); t++) {
            y += vy;
            vy = (vy - 0.08) * 0.98;
            at(j, { x: 20.5, y: Math.max(69.8, y), z: 0.5 }, { onGround: y <= 69.8 });
        }
        stand(j, 3);
    }
    silent(j, "jumping on a gate");
    gate.remove();

    const ghast = spawnAt("minecraft:happy_ghast", { x: 30.5, y: 80, z: 0.5 });
    const g = grounded("GhastRider");
    at(g, { x: 31.5, y: 84, z: 0.5 }, { onGround: true }); // on its 4-high top, off its middle
    for (let i = 0; i < 80; i++) at(g, { x: 31.5 + (i % 2) * 0.01, y: 84, z: 0.5 }, { onGround: true });
    silent(g, "the top of a happy ghast");
    ghast.remove();

    const none = grounded("Nothing");
    at(none, { x: 20.5, y: 69.8, z: 0.5 }, { onGround: true });
    for (let i = 0; i < 80 && !vl(none, ID.fly); i++) at(none, { x: 20.5, y: 69.8, z: 0.5 }, { onGround: true });
    assert.equal(vl(none, ID.fly), 1, "no gate: standing on air");
    // a gate far below (more than its height) explains nothing
    const low = spawnAt("sg:gate_colossus", { x: 40.5, y: 60, z: 0.5 });
    const f = grounded("Floater");
    at(f, { x: 40.5, y: 69.8, z: 0.5 }, { onGround: true });
    for (let i = 0; i < 80 && !vl(f, ID.fly); i++) at(f, { x: 40.5, y: 69.8, z: 0.5 }, { onGround: true });
    assert.equal(vl(f, ID.fly), 1, "a gate 9.8 below");
    low.remove();
});

// --- boss knockback with no damage -----------------------------------------------------------------

// A jump with the Shadow Golem's punch roar landing on top (vy capped at 0.4 - the engine's default
// knockback_height_cap - and ~1.2 blocks a tick of push).
function golemPunch(p, spawnRoar) {
    let y = 65;
    let x = 0.5;
    let vy = 0.42;
    for (let t = 0; t < 3; t++) {
        y += vy;
        vy = (vy - 0.08) * 0.98;
        at(p, { x, y, z: 0.5 }, { onGround: false });
    }
    if (spawnRoar) {
        const roar = spawnAt("tnt:impulso_golem_shadow_soco", { x: 2.5, y: 65, z: 0.5 });
        H.fireAfter("entitySpawn", { entity: roar, cause: "Spawned" });
    }
    vy = 0.4;
    let vx = 1.2;
    for (let t = 0; t < 40 && !(y <= 65 && vy < 0); t++) {
        y += vy;
        x += vx;
        vy = (vy - 0.08) * 0.98;
        vx *= 0.91;
        at(p, { x, y: Math.max(65, y), z: 0.5 }, { onGround: y <= 65 });
    }
    stand(p, 5);
}

test("boss roars that deal no damage (Shadow Golem punch, Demon King lava boost / shield) exempt the players in range", () => {
    fresh();
    floor(-3, 30, -3, 3);
    const p = grounded("Punched");
    golemPunch(p, true);
    silent(p, "golem punch");
    const q = grounded("Control");
    golemPunch(q, false);
    assert.ok(vl(q, ID.highjump) >= 1, "the same throw with no roar is a high jump");

    for (const id of ["tnt:impulso_golem_shadow", "tnt:boost_lava", "tnt:escudo"]) {
        const near6 = grounded("Near");
        const far = addPlayer("Far", { location: { x: 0.5, y: 65, z: 12.5 } });
        const roar = spawnAt(id, { x: 2.5, y: 65, z: 0.5 });
        H.fireAfter("entitySpawn", { entity: roar, cause: "Spawned" });
        assert.equal(core.isExempt(near6, "move"), true, `${id}: in range`);
        assert.equal(core.isExempt(far, "move"), false, `${id}: 12 blocks away`);
        roar.remove();
    }
    const zombie = spawnAt("minecraft:zombie", { x: 2.5, y: 65, z: 0.5 });
    const z = grounded("Zombie");
    H.fireAfter("entitySpawn", { entity: zombie, cause: "Spawned" });
    assert.equal(core.isExempt(z, "move"), false, "any other spawn");
    zombie.remove();
});

// --- step ------------------------------------------------------------------------------------------

test("step: a short teleport while walking and a lag burst split over two ticks are not steps", () => {
    fresh();
    floor(-3, 12, -3, 3);
    setBlock({ x: 6, y: 65, z: 0 }, "minecraft:stone");
    setBlock({ x: 6, y: 66, z: 0 }, "minecraft:stone");
    const p = grounded("Brought");
    walk(p, HOME, 5, { dz: 0.2 });
    at(p, { x: 6.5, y: 67, z: 0.5 }, { onGround: true }); // an unexempted 6-block teleport up a ledge
    stand(p, 10);
    silent(p, "short teleport onto a ledge");

    fresh();
    floor(-3, 12, -3, 3);
    setBlock({ x: 3, y: 65, z: 0 }, "minecraft:stone");
    const q = grounded("Split");
    const s = walk(q, HOME, 4, { dx: 0.2 }); // x 1.3
    for (let i = 0; i < 6; i++) at(q, s, { onGround: true }); // stalled
    at(q, { ...s, x: s.x + 0.2 }, { onGround: true }); // the first input of the burst
    at(q, { x: 3.3, y: 66, z: 0.5 }, { onGround: true }); // the other 6: a jump onto the ledge
    stand(q, 5);
    silent(q, "a burst onto a ledge");
    // the same burst, but straight up against the ledge (hardly any sideways move)
    fresh();
    floor(-3, 12, -3, 3);
    setBlock({ x: 2, y: 65, z: 0 }, "minecraft:stone");
    const r = grounded("Straight");
    const t = walk(r, HOME, 4, { dx: 0.25 }); // x 1.5, against the block
    for (let i = 0; i < 6; i++) at(r, t, { onGround: true });
    at(r, { ...t, x: 1.6 }, { onGround: true });
    at(r, { x: 2.0, y: 66, z: 0.5 }, { onGround: true });
    stand(r, 5);
    silent(r, "a burst straight up onto a ledge");
});

// --- phase -----------------------------------------------------------------------------------------

test("phase: a lagging player who walks into a block that just regrew and is pushed out is not flagged", () => {
    fresh();
    const p = grounded("Lagger");
    walk(p, HOME, 4, { dx: 0.25 }); // x 1.5
    setBlock({ x: 2, y: 65, z: 0 }, "sg:genblock_cobblestone"); // the gen regrows in their way
    at(p, { x: 2.1, y: 65, z: 0.5 }, { onGround: true }); // their client did not have it yet
    at(p, { x: 1.68, y: 65, z: 0.5 }, { onGround: true }); // pushed straight back out
    stand(p, 5);
    silent(p, "regrown block");
    // ...but one who stays inside it is
    const q = grounded("Inside");
    walk(q, HOME, 4, { dx: 0.25 });
    setBlock({ x: 2, y: 65, z: 0 }, "sg:genblock_cobblestone");
    walk(q, q.location, 8, { dx: 0.2, until: () => vl(q, ID.phase) > 0 });
    ticks(1);
    assert.equal(vl(q, ID.phase), 1, "still inside on the next moved tick");
});

test("setback: never into a block - a filled-in safe spot means alert only", () => {
    fresh();
    const p = grounded("Filled");
    setBlock({ x: 0, y: 65, z: 0 }, "minecraft:stone"); // a fill lands on their safe spot (feet)
    const top = drift(p, HOME, 3, { dy: 0.4 });
    const end = drift(p, top, 80, { dx: 0.15, until: () => vl(p, ID.fly) > 0 });
    assert.equal(vl(p, ID.fly), 1);
    ticks(2);
    assert.ok(near(p.location, end), `left where they were, at ${JSON.stringify(p.location)}`);
    // a clear safe spot is used as before
    setBlock({ x: 0, y: 65, z: 0 }, "minecraft:air");
    const q = grounded("Clear");
    const t2 = drift(q, HOME, 3, { dy: 0.4 });
    drift(q, t2, 80, { dx: 0.15, until: () => vl(q, ID.fly) > 0 });
    ticks(2);
    assert.ok(near(q.location, HOME), "set back home");
});

// --- events that come late ---------------------------------------------------------------------------

test("an ender pearl or chorus fruit whose event reaches the script after the tick's pass is still excused", () => {
    fresh();
    floor(-3, 12, -2, 2);
    for (const y of [65, 66]) setBlock({ x: 3, y, z: 0 }, "minecraft:stone");
    const p = grounded("Pearler");
    const s = walk(p, HOME, 5, { dx: 0.25 }); // x 1.75
    at(p, { x: 6.5, y: 65, z: 0.5 }, { onGround: true }); // the pearl lands beyond the wall: through it
    H.fireAfter("projectileHitBlock", { dimension: p.dimension, location: { x: 6.5, y: 65, z: 0.5 }, projectile: { typeId: "minecraft:ender_pearl" }, source: p });
    stand(p, 5);
    silent(p, "pearl through a wall, event late");
    // ...the same move with no pearl is a pass through the wall
    const q = grounded("Clipper");
    walk(q, HOME, 5, { dx: 0.25 });
    at(q, { x: 6.5, y: 65, z: 0.5 }, { onGround: true });
    ticks(3);
    assert.equal(vl(q, ID.phase), 1, "no pearl");
    // a chorus fruit up onto a ledge (almost straight up: step-like), its event late too
    setBlock({ x: 0, y: 65, z: 1 }, "minecraft:stone");
    const c = grounded("Chorus");
    walk(c, HOME, 5, { dz: 0.05 }); // z 0.75
    at(c, { x: 0.5, y: 66, z: 1.2 }, { onGround: true });
    H.fireAfter("itemCompleteUse", { source: c, itemStack: new ItemStack("minecraft:chorus_fruit"), useDuration: 0 });
    stand(c, 5);
    silent(c, "chorus fruit, event late");
    const d = grounded("Stepper");
    walk(d, HOME, 5, { dz: 0.05 });
    at(d, { x: 0.5, y: 66, z: 1.2 }, { onGround: true });
    stand(d, 5);
    assert.equal(vl(d, ID.step), 1, "no chorus fruit: a step");
    assert.equal(s.x, 1.75);
});

// --- explosions in protected areas -----------------------------------------------------------------

test("explosions: the before event exempts the players around even when the after event has no position", () => {
    fresh();
    const launch = (p) => {
        let s = drift(p, HOME, 10, { dx: 0.6, dy: 0.3 });
        s = drift(p, s, 25, { dx: 0.5 });
        drift(p, s, 6, { dy: -0.5 });
    };
    const gone = {
        get location() {
            throw new Error("the creeper is gone");
        },
    };
    const p = grounded("Blasted");
    H.fireBefore("explosion", { dimension: p.dimension, source: { location: { x: 3, y: 65, z: 0 } }, getImpactedBlocks: () => [] });
    H.fireAfter("explosion", { dimension: p.dimension, source: gone, getImpactedBlocks: () => [] }); // a zone stripped the blocks
    launch(p);
    silent(p, "explosion in a protected zone");
    const q = grounded("NoBefore");
    H.fireAfter("explosion", { dimension: q.dimension, source: gone, getImpactedBlocks: () => [] });
    launch(q);
    assert.ok(totalVl(q) > 0, "with only the position-less after event there is nothing to go on");
    assert.equal(H.getExceptions().length, 0);
});

await run();

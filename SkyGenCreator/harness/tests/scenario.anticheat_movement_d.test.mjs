// scenario.anticheat_movement_d - bypasses of the MOVEMENT checks closed in review round 1: Jump
// Boost no longer switches the vertical checks off, speed is a 1 s average (bursts add up), a hop up
// or a ground tap no longer restarts the air time, a slow glide is a hover, phase traces the whole
// move, gen blocks are full cubes, fast fliers are set back to their takeoff, 8+ block hops are
// counted, fireworks / mace / melee only excuse what they really do. False positives fixed in the
// same round are scenario.anticheat_movement_c.
import { addPlayer, assert, effect, fresh, H, hurtAfter, ItemStack, S, setBlock, setCfg, setupAntiCheat, ticks, vl } from "./anticheat_lib.mjs";
import { at, drift, fall, floor, grounded, ID, jump, lastDetail, near, stand, totalVl, walk } from "./anticheat_movement_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat();
const core = A.core;
const mv = await import(`${S}anticheat/movement.js`);
const checks = await import(`${S}anticheat/movement_checks.js`);
const HOME = { x: 0.5, y: 65, z: 0.5 };

// --- Jump Boost --------------------------------------------------------------------------------------

test("jump boost: the jump heights the lines are built on", () => {
    const tops = [-1, 0, 1, 2].map((a) => checks.jumpOf(a).top.toFixed(3));
    assert.deepEqual(tops, ["1.252", "1.836", "2.517", "3.291"]);
    assert.ok(checks.jumpOf(-1).air <= 13 && checks.jumpOf(1).air > checks.jumpOf(-1).air);
});

test("jump boost: hovering is still a hover; a boosted jump is fine; rising past 130% of it is a high jump", () => {
    fresh();
    const p = grounded("Hoverer");
    effect(p, "jump_boost", 0, 100000);
    const top = drift(p, HOME, 4, { dy: 0.5 });
    drift(p, top, 200, { dx: 0.3, until: () => vl(p, ID.fly) > 0 });
    assert.equal(vl(p, ID.fly), 1, "hover with Jump Boost I");

    const q = grounded("Gapwalker");
    effect(q, "jump_boost", 1, 100000); // the class's permanent Jump Boost II
    let s = HOME;
    for (let i = 0; i < 6; i++) s = jump(q, { ...s, x: 0.5 }, { boost: 0.62, dx: 0.02 });
    stand(q, 3);
    assert.equal(totalVl(q), 0, "Jump Boost II jumps");

    const r = grounded("Under");
    effect(r, "jump_boost", 0, 100000); // line 1.836 x 1.3 = 2.39
    drift(r, HOME, 6, { dy: 0.39 }); // 2.34
    ticks(1);
    assert.equal(vl(r, ID.highjump), 0, "2.34 with Jump Boost I");
    const o = grounded("Over");
    effect(o, "jump_boost", 0, 100000);
    drift(o, HOME, 6, { dy: 0.42 }); // 2.52
    ticks(1);
    assert.equal(vl(o, ID.highjump), 1, "2.52 with Jump Boost I");
    assert.match(lastDetail(ID.highjump, o), /max 2\.39/);
});

function tower(p, height) {
    floor(-1, 1, -1, 1, 64 + height);
    at(p, { x: 0.5, y: 65 + height, z: 0.5 }, { onGround: true });
    stand(p, 3);
    setBlock({ x: 0, y: 64 + height, z: 0 }, "minecraft:air");
}

test("jump boost: NoFall's line rises a block per level (each level takes 1 off fall damage)", () => {
    fresh();
    setCfg(ID.nofall, { action: "block" });
    const a = grounded("Short");
    effect(a, "jump_boost", 1, 100000); // line 12 + 2 = 14
    tower(a, 13);
    fall(a, 65, { hurt: false });
    ticks(6);
    assert.equal(vl(a, ID.nofall), 0, "13 blocks with Jump Boost II");
    const b = grounded("Long");
    effect(b, "jump_boost", 1, 100000);
    const dealt = [];
    b.applyDamage = (n, opts) => (dealt.push({ n, cause: opts?.cause }), true);
    tower(b, 15);
    fall(b, 65, { hurt: false });
    ticks(6);
    assert.equal(vl(b, ID.nofall), 1, "15 blocks with Jump Boost II");
    assert.deepEqual(dealt, [{ n: 10, cause: "fall" }], "15 - 3 - 2");
});

// --- speed -------------------------------------------------------------------------------------------

test("speed: bursts of fast and slow ticks add up (the 1 s average); honest uneven running does not", () => {
    fresh();
    floor(-3, 200, -3, 3);
    const p = grounded("Burster");
    let x = 0.5;
    for (let i = 0; i < 80 && !vl(p, ID.speed); i++) {
        x += i % 2 === 0 ? 2.4 : 0.05; // 24.5 b/s on average, never two fast ticks in a row
        at(p, { x, y: 65, z: 0.5 }, { onGround: true });
    }
    ticks(1);
    assert.equal(vl(p, ID.speed), 1, "fast / slow bursts");
    const q = grounded("Stutter");
    x = 0.5;
    for (let i = 0; i < 6; i++) {
        stand(q, 4, { x, y: 65, z: 0.5 }); // stand 4 ticks, then a 2.4-block leap: 9.6 b/s on average
        x += 2.4;
        at(q, { x, y: 65, z: 0.5 }, { onGround: true });
    }
    assert.equal(vl(q, ID.speed), 0, "standing still between leaps is time too");
    const r = grounded("Uneven");
    x = 0.5;
    for (let i = 0; i < 100; i++) {
        x += i % 2 === 0 ? 0.5 : 0.2; // 7 b/s: sprint-jumping's uneven ticks
        at(r, { x, y: 65, z: 0.5 }, { onGround: true });
    }
    assert.equal(vl(r, ID.speed), 0, "uneven honest running");
});

test("speed: hops of more than 8 blocks a few ticks apart are counted (alert only, never a setback)", () => {
    fresh();
    floor(-3, 400, -3, 3);
    setCfg(ID.speed, { action: "block" });
    const p = grounded("Hopper");
    let x = 0.5;
    for (let i = 0; i < 12; i++) {
        x += i % 2 === 0 ? 8.5 : 0.1;
        at(p, { x, y: 65, z: 0.5 }, { onGround: true });
    }
    ticks(1);
    assert.ok(vl(p, ID.speed) >= 1, "8.5-block hops");
    assert.match(lastDetail(ID.speed, p), /short teleports/);
    ticks(2);
    assert.ok(near(p.location, { x, y: 65, z: 0.5 }), "never set back for it");
    // an ender pearl spam: each pearl exempts (its event may even come a tick late)
    const q = grounded("Pearler");
    x = 0.5;
    for (let i = 0; i < 6; i++) {
        x += 9;
        at(q, { x, y: 65, z: 0.5 }, { onGround: true });
        H.fireAfter("projectileHitBlock", { dimension: q.dimension, location: { x, y: 65, z: 0 }, projectile: { typeId: "minecraft:ender_pearl" }, source: q });
        stand(q, 2, { x, y: 65, z: 0.5 });
    }
    assert.equal(totalVl(q), 0, "pearls, the event a tick after the move");
});

// --- fly ---------------------------------------------------------------------------------------------

test("fly: a 1-block hop up while hovering, or tapping the ground once a second, does not restart the air time", () => {
    fresh();
    const p = grounded("Hopper");
    let x = 4.5;
    let y = 66;
    for (let i = 0; i < 120 && !vl(p, ID.fly); i++) {
        x += 0.3;
        y += i % 25 === 0 ? 1.05 : -1.05 / 24;
        at(p, { x, y, z: 0.5 }, { onGround: false });
    }
    ticks(1);
    assert.equal(vl(p, ID.fly), 1, "hops up");
    const q = grounded("Tapper");
    x = 4.5;
    for (let i = 0; i < 120 && !vl(q, ID.fly); i++) {
        x += 0.3;
        at(q, { x, y: 66, z: 0.5 }, { onGround: i % 20 === 0 });
    }
    ticks(1);
    assert.equal(vl(q, ID.fly), 1, "ground taps over the void");
    const r = grounded("Glider");
    drift(r, { x: 4.5, y: 65, z: 0.5 }, 100, { dx: 0.5, dy: -0.11, until: () => vl(r, ID.fly) > 0 });
    ticks(1);
    assert.equal(vl(r, ID.fly), 1, "a slow glide over the void (2.2 b/s down)");
});

test("setback: a fast flier more than 48 blocks from the last safe spot goes back to the takeoff spot", () => {
    fresh();
    floor(-3, 70, -2, 2);
    const p = grounded("Rocket");
    const edge = walk(p, HOME, 70, { dx: 1 }); // a speed run to the end of the floor (x 70.5)
    stand(p, 2, edge);
    drift(p, edge, 40, { dx: 2, until: () => vl(p, ID.fly) > 0 }); // then 40 b/s off into the void
    ticks(2);
    assert.equal(vl(p, ID.fly), 1);
    assert.ok(near(p.location, edge), `back at the takeoff, at ${JSON.stringify(p.location)}`);
});

// --- phase -------------------------------------------------------------------------------------------

test("phase: a clip through a 1-thick wall or a floor in one tick is flagged and set back", () => {
    fresh();
    floor(-3, 12, -2, 2);
    for (const y of [65, 66]) setBlock({ x: 3, y, z: 0 }, "minecraft:stone");
    const p = grounded("Clipper");
    walk(p, HOME, 9, { dx: 0.25 }); // walking up to the wall (x 2.75)
    at(p, { x: 4.15, y: 65, z: 0.5 }, { onGround: true }); // 1.4 through it in one tick
    ticks(3);
    assert.equal(vl(p, ID.phase), 1, "through a wall");
    assert.match(lastDetail(ID.phase, p), /moved through stone/);
    assert.ok(p.location.x < 3, `set back in front of it, at x=${p.location.x}`);
    // one still tick before the clip changes nothing
    const q = grounded("Paused");
    walk(q, HOME, 9, { dx: 0.25 });
    stand(q, 1, q.location);
    at(q, { x: 4.15, y: 65, z: 0.5 }, { onGround: true });
    ticks(3);
    assert.equal(vl(q, ID.phase), 1, "after one still tick");
    // down through the floor into a cave
    floor(-3, 3, -2, 2, 60);
    const r = grounded("Digger");
    walk(r, HOME, 4, { dz: 0.1 });
    at(r, { ...r.location, y: 61 }, { onGround: true });
    ticks(3);
    assert.equal(vl(r, ID.phase), 1, "through the floor");
    assert.ok(r.location.y > 64, "set back up on the floor");
});

test("phase: cutting a pillar's corner at Speed II sprint-jump speed is not a pass through it", () => {
    fresh();
    floor(-3, 12, -3, 3);
    for (const y of [65, 66]) setBlock({ x: 2, y, z: 1 }, "minecraft:stone");
    const p = grounded("Runner");
    effect(p, "speed", 1, 100000);
    walk(p, HOME, 5, { dx: 0.24, dz: 0.2 }); // to (1.7, 65, 1.5): beside the pillar's west face
    at(p, { x: 1.69, y: 65, z: 1.5 }, { onGround: true });
    at(p, { x: 2.5, y: 65, z: 0.69 }, { onGround: true }); // around its south-west corner in one tick
    walk(p, p.location, 5, { dx: 0.3 });
    assert.equal(vl(p, ID.phase), 0);
});

test("phase: gen blocks are full cubes whatever they are named after; a real wall is not", () => {
    fresh();
    floor(-3, 12, -2, 2);
    for (const y of [65, 66]) setBlock({ x: 2, y, z: 0 }, "sg:genblock_cobblestone_wall");
    const p = grounded("GenGhost");
    walk(p, HOME, 14, { dx: 0.25, until: () => vl(p, ID.phase) > 0 });
    assert.equal(vl(p, ID.phase), 1, "into a gen block named like a wall");
    fresh();
    floor(-3, 12, -2, 2);
    for (const y of [65, 66]) setBlock({ x: 2, y, z: 0 }, "minecraft:cobblestone_wall");
    const q = grounded("Hopper");
    walk(q, HOME, 14, { dx: 0.25 });
    assert.equal(vl(q, ID.phase), 0, "a real cobblestone wall is a partial block");
});

// --- what excuses a move -----------------------------------------------------------------------------

test("knockback: a player's hit excuses 20 ticks, a mob's 40, a blast 80; a potion none, evoker fangs 20", () => {
    assert.equal(mv.knockbackTicks("entityAttack", "minecraft:player"), 20);
    assert.equal(mv.knockbackTicks("thorns", "minecraft:player"), 20);
    assert.equal(mv.knockbackTicks("entityAttack", "minecraft:iron_golem"), 40);
    assert.equal(mv.knockbackTicks("entityExplosion", undefined), 80);
    assert.equal(mv.knockbackTicks("magic", "minecraft:player"), 0);
    assert.equal(mv.knockbackTicks("magic", "minecraft:evocation_fang"), 20);
    assert.equal(mv.knockbackTicks("fall", undefined), 0);
    fresh();
    const p = grounded("PvP");
    hurtAfter(addPlayer("Hitter"), p, 2, "entityAttack");
    ticks(19);
    assert.equal(core.isExempt(p, "move"), true, "19 ticks after a player's hit");
    ticks(2);
    assert.equal(core.isExempt(p, "move"), false, "21 ticks after");
    const golem = H.spawnEntity("minecraft:iron_golem", "minecraft:overworld", { x: 2, y: 65, z: 0 });
    hurtAfter(golem, p, 7, "entityAttack");
    ticks(21);
    assert.equal(core.isExempt(p, "move"), true, "21 ticks after an iron golem's toss");
    golem.remove();
});

test("fireworks only excuse a glide; a mace only a smash; a fishing rod reel excuses the hooked player", () => {
    fresh();
    const p = grounded("Rocketeer");
    let x = 4.5;
    for (let i = 0; i < 120 && !vl(p, ID.fly); i++) {
        if (i % 50 === 0) H.fireAfter("itemUse", { source: p, itemStack: new ItemStack("minecraft:firework_rocket", 1) });
        x += 0.3;
        at(p, { x, y: 66, z: 0.5 }, { onGround: false });
    }
    ticks(1);
    assert.equal(vl(p, ID.fly), 1, "rockets used while hovering, not gliding");

    const m = grounded("Swinger");
    m._equipment.set("Mainhand", new ItemStack("minecraft:mace"));
    drift(m, HOME, 3, { dy: 0.35 }); // a small hop: 1.05 up, not falling yet
    H.fireAfter("entityHitEntity", { damagingEntity: m, hitEntity: addPlayer("Target") });
    assert.equal(core.isExempt(m, "move"), false, "a mace hit on the way up");

    const angler = grounded("Angler");
    const hooked = addPlayer("Fish", { location: { x: 6.5, y: 65, z: 0.5 } });
    const bystander = addPlayer("Bystander", { location: { x: 0.5, y: 65, z: 6.5 } });
    const hook = H.spawnEntity("minecraft:fishing_hook", "minecraft:overworld", { x: 6.5, y: 65.6, z: 0.5 });
    H.fireAfter("itemUse", { source: angler, itemStack: new ItemStack("minecraft:fishing_rod", 1) });
    assert.equal(core.isExempt(hooked, "move"), true, "the hooked player is pulled in");
    assert.equal(core.isExempt(bystander, "move"), false, "a player nowhere near the hook");
    assert.equal(core.isExempt(angler, "move"), false, "the angler");
    hook.remove();
});

test("settings: the speed and NoFall sliders cannot go below honest movement; the hover line is 6", () => {
    const set = (id, key) => core.getCheck(id).settings.find((s) => s.key === key);
    assert.equal(set(ID.speed, "maxBps").min, 12);
    assert.equal(set(ID.nofall, "minFall").min, 8);
    assert.equal(set(ID.fly, "minDrop").max, 15);
    assert.equal(core.getCheck(ID.fly).defaults.minDrop, 6);
    assert.equal(H.getExceptions().length, 0);
});

await run();

// scenario.anticheat_movement_b - the MOVEMENT checks, part 2: speed, water walking (Jesus) and
// NoFall, each on both sides of its threshold and under off / alert / block.
// Part 1 (fly, high jump, step, phase, exemptions) is scenario.anticheat_movement.
import { advanceMs, assert, effect, fresh, H, hurtAfter, setBlock, setCfg, setupAntiCheat, ticks, vl } from "./anticheat_lib.mjs";
import { at, fall, floor, grounded, ID, jump, near, stand, totalVl, walk } from "./anticheat_movement_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat();
const core = A.core;
const HOME = { x: 0.5, y: 65, z: 0.5 };

// A long floor along +x (speed runs leave the small one fast).
function road(type = "minecraft:stone", len = 120) {
    floor(-3, len, -2, 2, 64, type);
}

// --- speed -----------------------------------------------------------------------------------------

test("speed: 1 block a tick (20 b/s) for a second is flagged; alert by default (no setback)", () => {
    fresh();
    road();
    const p = grounded("Racer");
    const end = walk(p, HOME, 30, { dx: 1, until: () => vl(p, ID.speed) > 0 });
    assert.equal(vl(p, ID.speed), 1);
    assert.match(core.recentFlags(5).find((f) => f.c === ID.speed)?.d ?? "", /20\.0 b\/s \(max 14\.0\)/);
    ticks(2);
    assert.ok(near(p.location, end), "alert: no setback");
    setCfg(ID.speed, { action: "block" });
    const q = grounded("Racer2");
    walk(q, HOME, 30, { dx: 1, until: () => vl(q, ID.speed) > 0 });
    ticks(2);
    assert.ok(near(q.location, HOME), `block: set back to where the run began (x=${q.location.x})`);
});

test("speed: honest sprinting, sprint-jumping and ceiling sprint-jumps stay under the line", () => {
    fresh();
    road("minecraft:stone", 200);
    const p = grounded("Sprinter");
    let s = walk(p, HOME, 100, { dx: 0.2806 }); // sprinting 5.6 b/s
    // sprint-jumping: the jump tick adds 0.2, air keeps 91% (+0.026)
    for (let i = 0; i < 10; i++) {
        let v = 0.49;
        let y = 65;
        let vy = 0.42;
        for (let t = 0; t < 12; t++) {
            s = { x: s.x + v, y: Math.max(65, y), z: s.z };
            y += vy;
            vy = (vy - 0.08) * 0.98;
            v = v * 0.91 + 0.026;
            at(p, s, { onGround: s.y === 65 && t > 0 });
        }
    }
    assert.equal(vl(p, ID.speed), 0, "sprint-jumping");
    const q = grounded("Ceiling");
    walk(q, HOME, 100, { dx: 0.63 }); // 12.6 b/s, the head-hitter top speed
    assert.equal(vl(q, ID.speed), 0, "ceiling sprint-jumps");
});

test("speed: both sides of the line, Speed effects, ice and a lag burst", () => {
    fresh();
    road("minecraft:stone", 300);
    const a = grounded("Under");
    walk(a, HOME, 100, { dx: 0.68 }); // 13.6 b/s
    assert.equal(vl(a, ID.speed), 0, "13.6 b/s");
    const b = grounded("Over");
    walk(b, HOME, 40, { dx: 0.75, until: () => vl(b, ID.speed) > 0 }); // 15 b/s
    assert.equal(vl(b, ID.speed), 1, "15 b/s");
    const c = grounded("Potion");
    effect(c, "speed", 1); // Speed II: +40%
    walk(c, HOME, 60, { dx: 0.75 });
    assert.equal(vl(c, ID.speed), 0, "Speed II allows 19.6 b/s");
    const d = grounded("Iced");
    floor(-3, 120, -2, 2, 64, "minecraft:blue_ice");
    walk(d, HOME, 60, { dx: 1.2 });
    assert.equal(vl(d, ID.speed), 0, "blue ice");
    // a lagging client: 10 ticks frozen, then 10 ticks of sprinting in one go - over and over
    fresh();
    road("minecraft:stone", 300);
    const e = grounded("Lagger");
    let x = 0.5;
    for (let i = 0; i < 12; i++) {
        stand(e, 10, { x, y: 65, z: 0.5 });
        x += 3.1;
        at(e, { x, y: 65, z: 0.5 }, { onGround: true });
    }
    assert.equal(totalVl(e), 0, "lag bursts");
});

test("speed: a lagging server (10 TPS: two client ticks per server tick) is not a speed hack", () => {
    fresh();
    road("minecraft:stone", 300);
    const p = grounded("Busy");
    let x = 0.5;
    for (let i = 0; i < 60; i++) {
        advanceMs(50); // this server tick took 100 ms
        x += 1.2; // two client ticks of fast sprint-jumping (0.6 each)
        at(p, { x, y: 65, z: 0.5 }, { onGround: true });
    }
    assert.equal(totalVl(p), 0, "10 TPS");
    const q = grounded("Fast");
    walk(q, HOME, 30, { dx: 1.2, until: () => vl(q, ID.speed) > 0 }); // the same distance at 20 TPS
    assert.equal(vl(q, ID.speed), 1, "20 TPS");
});

test("speed: short teleports (a blink hack) three times in two seconds; one is fine", () => {
    fresh();
    road("minecraft:stone", 200);
    const p = grounded("Blinker");
    let s = walk(p, HOME, 4, { dx: 0.2 });
    s = walk(p, s, 1, { dx: 5 });
    s = walk(p, s, 30, { dx: 0.2 });
    assert.equal(vl(p, ID.speed), 0, "one 5-block hop (a pack teleport)");
    for (let i = 0; i < 3; i++) s = walk(p, walk(p, s, 3, { dx: 0.2 }), 1, { dx: 5 });
    assert.equal(vl(p, ID.speed), 1);
    assert.match(core.recentFlags(5).find((f) => f.c === ID.speed)?.d ?? "", /short teleports/);
});

// --- jesus -----------------------------------------------------------------------------------------

function lake() {
    floor(4, 40, -2, 2, 64, "minecraft:water");
}

test("jesus: walking on water for a second is flagged (alert); 0.8 s and swimming are not", () => {
    fresh();
    const p = grounded("Walker");
    lake();
    walk(p, HOME, 70, { dx: 0.2, until: () => vl(p, ID.jesus) > 0 });
    assert.equal(vl(p, ID.jesus), 1);
    assert.match(core.recentFlags(5).find((f) => f.c === ID.jesus)?.d ?? "", /walking on water/);
    assert.equal(vl(p, ID.fly), 0, "not also a fly flag");

    const q = grounded("Short");
    walk(q, HOME, 18, { dx: 0.4 }); // over the water from x 4.5 to 7.7: ~16 ticks
    walk(q, q.location, 30, { dx: 0.2, state: { isInWater: true } }); // then in it
    assert.equal(vl(q, ID.jesus), 0, "under a second, then swimming");

    const r = grounded("Swimmer");
    walk(r, HOME, 60, { dx: 0.2, y: 64.6, state: { isInWater: true, onGround: false } });
    assert.equal(vl(r, ID.jesus), 0, "in the water");
});

test("jesus: lily pads, a dock edge, frosted ice and a boat under the feet are fine; lava counts", () => {
    fresh();
    const p = grounded("Lily");
    lake();
    floor(4, 40, 0, 0, 65, "minecraft:waterlily");
    walk(p, HOME, 60, { dx: 0.2, y: 65.02 });
    assert.equal(vl(p, ID.jesus), 0, "lily pads");
    const q = grounded("Frost");
    floor(4, 40, 0, 0, 64, "minecraft:frosted_ice");
    walk(q, HOME, 60, { dx: 0.2 });
    assert.equal(vl(q, ID.jesus), 0, "frost walker ice");
    const d = grounded("Dock");
    floor(4, 40, -2, -2, 64, "minecraft:oak_planks"); // a dock along the water
    walk(d, { x: 0.5, y: 65, z: -0.95 }, 60, { dx: 0.2 }); // the centre over water, one side on the planks
    assert.equal(vl(d, ID.jesus), 0, "the edge of a dock");
    fresh();
    const b = grounded("Boat");
    lake();
    const boat = H.spawnEntity("minecraft:boat", "minecraft:overworld", { x: 10.5, y: 64.4, z: 0.5 });
    at(b, { x: 10.5, y: 65, z: 0.5 }, { onGround: true });
    for (let i = 0; i < 40; i++) at(b, { x: 10.5, y: 65, z: 0.5 }, { onGround: true });
    assert.equal(vl(b, ID.jesus), 0, "standing on a boat");
    boat.remove();
    const l = grounded("Lava");
    floor(4, 40, -2, 2, 64, "minecraft:lava");
    walk(l, HOME, 70, { dx: 0.2, until: () => vl(l, ID.jesus) > 0 });
    assert.equal(vl(l, ID.jesus), 1, "on lava");
    assert.match(core.recentFlags(5).find((f) => f.c === ID.jesus)?.d ?? "", /lava/);
});

// --- nofall ----------------------------------------------------------------------------------------

function tower(p, height) {
    floor(-1, 1, -1, 1, 64 + height);
    at(p, { x: 0.5, y: 65 + height, z: 0.5 }, { onGround: true });
    stand(p, 3);
    setBlock({ x: 0, y: 64 + height, z: 0 }, "minecraft:air");
}

test("nofall: a 20-block fall with no damage is flagged (alert); with the damage event it is not", () => {
    fresh();
    const p = grounded("Feather");
    tower(p, 20);
    fall(p, 65, { hurt: false });
    ticks(5);
    assert.equal(vl(p, ID.nofall), 1);
    assert.match(core.recentFlags(5).find((f) => f.c === ID.nofall)?.d ?? "", /fell 20\.0 blocks/);
    for (const hurt of ["after", "before"]) {
        const q = grounded(`Hurt${hurt}`);
        tower(q, 20);
        fall(q, 65, { hurt });
        ticks(5);
        assert.equal(vl(q, ID.nofall), 0, `fall damage (${hurt} event, even cancelled)`);
    }
});

test("nofall: both sides of 12 blocks, soft landings, Resistance, and block deals the damage", () => {
    fresh();
    const a = grounded("Short");
    tower(a, 11);
    fall(a, 65, { hurt: false });
    ticks(5);
    assert.equal(vl(a, ID.nofall), 0, "11 blocks");
    const b = grounded("Long");
    tower(b, 13);
    fall(b, 65, { hurt: false });
    ticks(5);
    assert.equal(vl(b, ID.nofall), 1, "13 blocks");
    for (const soft of ["minecraft:hay_block", "minecraft:water", "minecraft:slime", "minecraft:powder_snow"]) {
        fresh();
        const s = grounded("Soft");
        setBlock({ x: 0, y: soft === "minecraft:water" || soft === "minecraft:powder_snow" ? 65 : 64, z: 0 }, soft);
        tower(s, 20);
        fall(s, 65, { hurt: false });
        ticks(5);
        assert.equal(vl(s, ID.nofall), 0, soft);
    }
    fresh(); // the last soft block is gone
    const r = grounded("Tank");
    effect(r, "resistance", 4);
    tower(r, 20);
    fall(r, 65, { hurt: false });
    ticks(5);
    assert.equal(vl(r, ID.nofall), 0, "Resistance V");

    setCfg(ID.nofall, { action: "block" });
    const c = grounded("Cheater");
    const dealt = [];
    c.applyDamage = (n, opts) => (dealt.push({ n, cause: opts?.cause }), true);
    tower(c, 20);
    fall(c, 65, { hurt: false });
    ticks(6); // due 4 ticks after landing, decided the tick after, dealt the tick after that
    assert.equal(vl(c, ID.nofall), 1);
    assert.deepEqual(dealt, [{ n: 17, cause: "fall" }], "block deals the skipped fall damage");
    setCfg(ID.nofall, { on: false });
    const o = grounded("Off");
    tower(o, 20);
    fall(o, 65, { hurt: false });
    ticks(5);
    assert.equal(vl(o, ID.nofall), 0, "off");
});

test("nofall: other damage just before landing (no fresh fall damage due) is not a flag", () => {
    fresh();
    const p = grounded("Hit");
    tower(p, 20);
    let { x, y, z } = p.location;
    let vy = 0;
    for (let t = 0; t < 60 && y > 66; t++) {
        vy = (vy - 0.08) * 0.98;
        y = Math.max(66, y + vy);
        at(p, { x, y, z }, { onGround: false });
    }
    hurtAfter(undefined, p, 3, "magic"); // a potion of harming a tick before the ground
    at(p, { x, y: 65, z }, { onGround: true });
    ticks(5);
    assert.equal(vl(p, ID.nofall), 0);
    assert.equal(H.getExceptions().length, 0);
});

await run();

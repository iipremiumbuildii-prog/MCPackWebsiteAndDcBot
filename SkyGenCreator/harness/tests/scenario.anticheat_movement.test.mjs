// scenario.anticheat_movement - the MOVEMENT checks, part 1: fly / hover, high jump, step, phase,
// plus off / alert / block and who is never checked (creative, admins, ac:bypass, exempt()).
// Part 2 (speed, water walking, NoFall) is scenario.anticheat_movement_b; vanilla mechanics and pack
// features that move players are scenario.anticheat_movement_pack.
// Not covered: real collision (the mock has none - a test puts the player where a client would).
import { addPlayer, assert, effect, fresh, H, M, setBlock, setCfg, setupAntiCheat, ticks, vl } from "./anticheat_lib.mjs";
import { at, drift, floor, grounded, ID, jump, near, stand, totalVl, walk } from "./anticheat_movement_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat();
const core = A.core;
const HOME = { x: 0.5, y: 65, z: 0.5 };

// Hover 1.2 above the floor (under the high-jump line) until flagged or 80 ticks.
function hover(p) {
    const top = drift(p, HOME, 3, { dy: 0.4 });
    return drift(p, top, 80, { dx: 0.15, until: () => vl(p, ID.fly) > 0 });
}

test("registration: seven movement checks with safe defaults and their own sliders", () => {
    fresh();
    const list = core.listChecks("movement").map((c) => c.id);
    for (const id of Object.values(ID)) assert.ok(list.includes(id), `${id} registered`);
    const want = { fly: "block", speed: "alert", highjump: "block", step: "alert", phase: "block", jesus: "alert", nofall: "alert" };
    for (const [k, action] of Object.entries(want)) {
        const def = core.getCheck(ID[k]);
        assert.equal(def.defaults.on, true, `${k} on`);
        assert.equal(def.defaults.action, action, `${k} default action`);
        assert.equal(def.defaults.punish, "none", `${k} never punishes by default`);
        assert.ok(def.name.length <= 18 && def.about.length > 10, `${k} name/about`);
        for (const s of def.settings) assert.ok(s.key in def.defaults, `${k}.${s.key} has a default`);
    }
});

// --- fly / hover ---------------------------------------------------------------------------------

test("fly: hovering in the air is flagged once and set back to the last safe ground spot", () => {
    fresh();
    const p = grounded("Flyer");
    hover(p);
    assert.equal(vl(p, ID.fly), 1);
    ticks(2); // the setback lands on the next tick
    assert.ok(near(p.location, HOME), `set back home, at ${JSON.stringify(p.location)}`);
    assert.equal(vl(p, ID.highjump), 0, "1.2 above the floor is not a high jump");
});

test("fly: honest jumping, a long fall and slow descent above the line stay silent", () => {
    fresh();
    const p = grounded("Jumper");
    let spot = HOME;
    for (let i = 0; i < 15; i++) spot = jump(p, { ...spot, x: 0.5 }, { dx: 0.02 });
    assert.equal(totalVl(p), 0, "15 vanilla jumps");
    // off a tower: 35 blocks of free fall onto stone (the fall damage event comes)
    floor(-1, 1, -1, 1, 99);
    at(p, { x: 0.5, y: 100, z: 0.5 }, { onGround: true });
    stand(p, 6);
    at(p, { x: 2.5, y: 100, z: 0.5 }, { onGround: false }); // stepped off the edge
    let { x, y, z } = p.location;
    let vy = 0;
    while (y > 66) {
        vy = (vy - 0.08) * 0.98;
        y = Math.max(66, y + vy);
        at(p, { x, y, z }, { onGround: false });
    }
    assert.equal(vl(p, ID.fly), 0, "a free fall");
    // sinking 6.6 blocks a second (the line is 6) for 3 seconds
    at(p, { x: 20.5, y: 120, z: 0.5 }, { onGround: false });
    drift(p, { x: 20.5, y: 120, z: 0.5 }, 60, { dy: -0.33 });
    ticks(1);
    assert.equal(vl(p, ID.fly), 0, "6.6 b/s down is above the 6 b/s line");
    // 5 a second is under it
    at(p, { x: 40.5, y: 120, z: 0.5 }, { onGround: false });
    drift(p, { x: 40.5, y: 120, z: 0.5 }, 60, { dy: -0.25, until: () => vl(p, ID.fly) > 0 });
    assert.equal(vl(p, ID.fly), 1, "5 b/s down for 1.5 s is a glide hack");
});

test("fly: flying in survival and standing on air (a fake ground claim)", () => {
    fresh();
    const p = grounded("Mayfly");
    for (let i = 0; i < 12; i++) at(p, { x: 0.5 + i * 0.2, y: 67, z: 0.5 }, { onGround: false, isFlying: true });
    assert.equal(vl(p, ID.fly), 1);
    assert.match(core.recentFlags(5).find((f) => f.c === ID.fly)?.d ?? "", /flying in survival/);

    const q = grounded("Floater");
    at(q, { x: 30.5, y: 90, z: 0.5 }, { onGround: true }); // a teleport onto "ground" with nothing under it
    for (let i = 0; i < 60 && !vl(q, ID.fly); i++) at(q, { x: 30.5, y: 90, z: 0.5 }, { onGround: true });
    assert.equal(vl(q, ID.fly), 1, "50 ticks on ground over air");

    const r = grounded("Stander");
    stand(r, 80);
    assert.equal(vl(r, ID.fly), 0, "really standing on the floor");
    setCfg(ID.fly, { fakeGround: false, survivalFlight: false });
    const s = grounded("Floater2");
    at(s, { x: 30.5, y: 90, z: 0.5 }, { onGround: true });
    stand(s, 70);
    for (let i = 0; i < 12; i++) at(s, { x: 0.5, y: 120, z: 0.5 + i * 0.2 }, { onGround: false, isFlying: true });
    assert.equal(vl(s, ID.fly), 0, "both toggles off");
});

// --- high jump -------------------------------------------------------------------------------------

test("high jump: rising 2 blocks is flagged and set back; 1.6 is not; Jump Boost raises the line", () => {
    fresh();
    const p = grounded("Hopper");
    drift(p, HOME, 6, { dy: 0.36, until: () => vl(p, ID.highjump) > 0 });
    assert.equal(vl(p, ID.highjump), 1);
    ticks(2);
    assert.ok(near(p.location, HOME), "set back");

    const q = grounded("Honest");
    const top = drift(q, HOME, 4, { dy: 0.4 }); // 1.6 up (the line is 1.63)
    drift(q, top, 20, { dy: -0.08 });
    assert.equal(vl(q, ID.highjump), 0, "1.6 is under the line");
    const r = grounded("Over");
    drift(r, HOME, 5, { dy: 0.34 }); // 1.7
    ticks(1); // flags are decided a tick later (an exemption event may still be on its way)
    assert.equal(vl(r, ID.highjump), 1, "1.7 is over it");

    const b = grounded("Booster");
    effect(b, "jump_boost", 2);
    drift(b, HOME, 7, { dy: 0.4 }); // 2.8: under 130% of a Jump Boost III jump (3.29)
    ticks(1);
    assert.equal(vl(b, ID.highjump), 0, "Jump Boost III");
});

test("high jump: a bounce off slime or a bed is not a jump", () => {
    fresh();
    const p = grounded("Bouncer");
    floor(10, 12, -1, 1, 64, "minecraft:slime");
    at(p, { x: 11.5, y: 80, z: 0.5 }, { onGround: false });
    let { x, y, z } = p.location;
    let vy = 0;
    while (y > 65) {
        vy = (vy - 0.08) * 0.98;
        y = Math.max(65, y + vy);
        at(p, { x, y, z }, { onGround: y === 65 });
    }
    // the bounce: back up most of the way
    vy = -vy * 0.9;
    for (let i = 0; i < 40 && vy > 0; i++) {
        y += vy;
        vy = (vy - 0.08) * 0.98;
        at(p, { x, y, z }, { onGround: false });
    }
    assert.equal(vl(p, ID.highjump) + vl(p, ID.fly) + vl(p, ID.nofall), 0);
});

// --- step ------------------------------------------------------------------------------------------

test("step: a full block up in one tick is flagged (alert: no setback); a slab and 0.85 are not", () => {
    fresh();
    const p = grounded("Stepper");
    setBlock({ x: 2, y: 65, z: 0 }, "minecraft:stone");
    walk(p, HOME, 4, { dx: 0.25 }); // walking up to the block (x 1.5)
    at(p, { x: 1.75, y: 66, z: 0.5 }, { onGround: true }); // and a whole block up at walking pace
    ticks(1);
    assert.equal(vl(p, ID.step), 1);
    ticks(2);
    assert.ok(near(p.location, { x: 1.75, y: 66, z: 0.5 }), "alert only");

    const q = grounded("Slab");
    setBlock({ x: 2, y: 65, z: 0 }, "minecraft:smooth_stone_slab");
    walk(q, HOME, 4, { dx: 0.25 });
    at(q, { x: 2.0, y: 65.5, z: 0.5 }, { onGround: true });
    at(q, { x: 2.85, y: 66.35, z: 0.5 }, { onGround: true }); // 0.85: under the 0.9 line
    assert.equal(vl(q, ID.step), 0);
    at(q, { x: 2.88, y: 66.35, z: 0.5 }, { onGround: true }); // still walking (no idle tick to spread it over)
    at(q, { x: 2.95, y: 67.3, z: 0.5 }, { onGround: true }); // 0.95: over it
    ticks(1);
    assert.equal(vl(q, ID.step), 1);
    // The same rise right after standing still is spread over the still ticks (a lag burst).
    const r = grounded("Lagger");
    setBlock({ x: 1, y: 65, z: 0 }, "minecraft:stone");
    at(r, { x: 0.5, y: 65, z: 0.5 }, { onGround: true });
    at(r, { x: 1.5, y: 66, z: 0.5 }, { onGround: true });
    assert.equal(vl(r, ID.step), 0);
});

test("step: a block appearing where the feet were (a gen regrowing) lifts the player - not a step", () => {
    fresh();
    const p = grounded("Miner");
    setBlock({ x: 0, y: 65, z: 0 }, "minecraft:cobblestone");
    at(p, { x: 0.5, y: 66, z: 0.5 }, { onGround: true });
    assert.equal(totalVl(p), 0);
});

// --- phase -----------------------------------------------------------------------------------------

test("phase: walking into a wall is flagged and set back outside", () => {
    fresh();
    const p = grounded("Ghost");
    for (const y of [65, 66]) setBlock({ x: 2, y, z: 0 }, "minecraft:stone");
    walk(p, HOME, 14, { dx: 0.25, until: () => vl(p, ID.phase) > 0 });
    assert.equal(vl(p, ID.phase), 1);
    assert.match(core.recentFlags(5).find((f) => f.c === ID.phase)?.d ?? "", /inside stone/);
    ticks(2);
    assert.ok(p.location.x < 2, `back out of the wall, at x=${p.location.x}`);
});

test("phase: slabs, fences, doors, carpet, panes, ladders, chests and a block appearing around you are fine", () => {
    fresh();
    const p = grounded("Walker");
    floor(-3, 20, -1, 1);
    const partial = ["minecraft:smooth_stone_slab", "minecraft:oak_fence", "minecraft:oak_door", "minecraft:white_carpet", "minecraft:glass_pane", "minecraft:ladder", "minecraft:chest", "minecraft:oak_trapdoor"];
    partial.forEach((id, i) => setBlock({ x: 2 + i * 2, y: 65, z: 0 }, id));
    walk(p, HOME, 70, { dx: 0.25 });
    assert.equal(vl(p, ID.phase), 0, "partial blocks");

    const q = grounded("Trapped");
    setBlock({ x: 0, y: 65, z: 0 }, "minecraft:sand"); // sand lands on them
    walk(q, HOME, 6, { dx: 0.25 });
    assert.equal(vl(q, ID.phase), 0, "walking out of a block that appeared around them");
});

// --- off / alert / block, and who is never checked ---------------------------------------------------

test("actions: off never flags, alert flags without a setback, block sets back", () => {
    fresh();
    setCfg(ID.fly, { on: false });
    const off = grounded("Off");
    hover(off);
    assert.equal(vl(off, ID.fly), 0);
    setCfg(ID.fly, { on: true, action: "alert" });
    const al = grounded("Alert");
    const end = hover(al);
    assert.equal(vl(al, ID.fly), 1);
    ticks(2);
    assert.ok(near(al.location, end), "alert: left where they were");
    setCfg(ID.phase, { action: "alert" });
    const ph = grounded("PhaseAlert");
    for (const y of [65, 66]) setBlock({ x: 2, y, z: 0 }, "minecraft:stone");
    const last = walk(ph, HOME, 14, { dx: 0.25, until: () => vl(ph, ID.phase) > 0 });
    ticks(2);
    assert.equal(vl(ph, ID.phase), 1);
    assert.ok(near(ph.location, last), "phase alert: no setback");
    core.setAcCfg({ enabled: false });
    const g = grounded("GlobalOff");
    hover(g);
    assert.equal(vl(g, ID.fly), 0, "anti-cheat off");
});

test("never checked: creative, spectator, admins (unless Test me), ac:bypass, exempt()", () => {
    fresh();
    // The ITEMS group's creative lock would put a non-admin creative player back in survival (and
    // then they ARE checked): off here, so this is about the movement checks alone.
    if (core.getCheck("items.creative")) setCfg("items.creative", { on: false });
    for (const opts of [{ gameMode: "Creative" }, { gameMode: "Spectator" }, { admin: true }, { tags: ["ac:bypass"] }]) {
        const p = grounded("Free", opts);
        hover(p);
        assert.equal(totalVl(p), 0, JSON.stringify(opts));
    }
    const t = grounded("Owner", { admin: true });
    core.setTesterMode(t, true);
    hover(t);
    assert.equal(vl(t, ID.fly), 1, "an admin in Test me is checked");
    core.setTesterMode(t, false);

    const e = grounded("Launched");
    core.exempt(e, "move", 200);
    hover(e);
    drift(e, e.location, 6, { dy: 0.5 });
    assert.equal(totalVl(e), 0, "exempt(player, move)");
    ticks(200);
    stand(e, 8, HOME);
    hover(e);
    assert.equal(vl(e, ID.fly), 1, "checked again once the exemption ran out");
});

test("adventure players are checked like survival; a teleport (> 8 blocks) is never a flag", () => {
    fresh();
    const p = grounded("Adv", { gameMode: "Adventure" });
    hover(p);
    assert.equal(vl(p, ID.fly), 1);
    const q = grounded("Warped");
    for (let i = 1; i <= 5; i++) {
        at(q, { x: 0.5 + i * 40, y: 65 + i * 9, z: 0.5 }, { onGround: true }); // /warp, /spawn, tpa
        stand(q, 40); // a warp at most every couple of seconds (each has a warm-up)
    }
    assert.equal(totalVl(q), 0);
    assert.equal(H.getExceptions().length, 0);
});

await run();

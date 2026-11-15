// Scenario tests for anticheat/combat.js, part 2: where a melee hit came from - reach, killaura (aim),
// multi-aura, hit through walls - and the fast bow. Part 1 (clicks): scenario.anticheat_combat.test.mjs.
// The attacker stands at 0.5 65 0.5 (eyes at y 66.62) looking +z unless a test says otherwise.
// Run:  node --import ./harness/register.mjs harness/tests/scenario.anticheat_combat_hits.test.mjs   (from ROOT)
import { test, run } from "./lib.mjs";
import { addPlayer, assert, fresh, H, hurtBefore, ItemStack, M, S, setBlock, setCfg, setupAntiCheat, ticks, useRelease, useStart, vl } from "./anticheat_lib.mjs";

await setupAntiCheat();
const C = await import(`${S}anticheat/combat.js`);
const core = M.core;
/** The player's VL of the combat checks only. */
const combatVl = (p) => Object.fromEntries(Object.entries(core.vlOf(p)).filter(([id]) => id.startsWith("combat.")));
const EYE_Y = 66.62;

// Only the combat checks run here: the other groups (movement, items, ...) have their own suites, and a
// player standing in the mock's empty air or in creative must not trip them in the middle of a combat test.
function reset() {
    fresh();
    C.resetCombat();
    for (const c of core.listChecks()) if (c.group !== "combat") setCfg(c.id, { on: false });
}
const attacker = (name = "Fighter", opts = {}) => addPlayer(name, { view: { x: 0, y: 0, z: 1 }, ...opts });
const mob = (loc, type = "minecraft:zombie") => H.spawnEntity(type, "minecraft:overworld", loc);
/** A zombie whose box (0.6 x 1.8) starts `gap` blocks in front of the attacker's eyes. */
const ahead = (gap, x = 0.5) => mob({ x, y: 65, z: 0.5 + gap + 0.3 });
/** A zombie `dist` from the eyes, `deg` degrees off the view (horizontal), its box centred at eye height. */
function aside(deg, dist) {
    const a = (deg * Math.PI) / 180;
    return mob({ x: 0.5 + Math.sin(a) * dist, y: EYE_Y - 0.9, z: 0.5 + Math.cos(a) * dist });
}
/** A 5 x 6 wall of `typeId` across the line of sight at z = 2 (cells x -2..2, y 63..68). */
function wall(typeId, ys = [63, 64, 65, 66, 67, 68]) {
    for (let x = -2; x <= 2; x++) for (const y of ys) setBlock({ x, y, z: 2 }, typeId);
}
const others = (p, id) => Object.keys(combatVl(p)).filter((k) => k !== id);
/** A hit 11 ticks after the last one, so hitting several different mobs never adds up to multi-aura. */
function lone(p, target) {
    ticks(11);
    return hurtBefore(p, target);
}

test("reach: 5.7 blocks is flagged and cancelled; 4.4 is fine, 4.6 is not (limit 4.5); the slider moves it", () => {
    reset();
    const p = attacker();
    assert.equal(lone(p, ahead(4.4)).cancel, false);
    assert.equal(vl(p, C.REACH), 0);
    assert.equal(lone(p, ahead(4.6)).cancel, true);
    assert.equal(lone(p, ahead(5.7)).cancel, true);
    assert.equal(vl(p, C.REACH), 2);
    assert.deepEqual(others(p, C.REACH), [], "nothing else fires on a straight-ahead hit");
    setCfg(C.REACH, { maxReach: 6 });
    assert.equal(lone(p, ahead(5.7)).cancel, false);
    setCfg(C.REACH, { maxReach: 4.5, pvpOnly: true });
    assert.equal(lone(p, ahead(6)).cancel, false, "Only hits on players: a mob is left alone");
    const victim = addPlayer("Victim", { location: { x: 0.5, y: 65, z: 6.8 } });
    assert.equal(lone(p, victim).cancel, true, "... a player 6 blocks away is not");
});

test("reach: a moving target or attacker earns lag room; a spear reaches 1.5 further", () => {
    reset();
    const p = attacker();
    const runner = ahead(5.5);
    runner._velocity = { x: 0, y: 0, z: 0.3 }; // sprinting away: 4 ticks of it = 1.2 blocks
    assert.equal(lone(p, runner).cancel, false, "5.5 vs 4.5 + 1.2");
    const far = ahead(5.9);
    far._velocity = { x: 0, y: 0, z: 0.3 };
    assert.equal(lone(p, far).cancel, true, "5.9 vs 5.7");
    p._velocity = { x: 0, y: 0, z: 0.25 }; // the attacker running in: the server has their position, 1 tick = 0.25
    assert.equal(lone(p, ahead(4.7)).cancel, false);
    assert.equal(lone(p, ahead(4.85)).cancel, true, "4.85 vs 4.75");
    p._velocity = { x: 0, y: 0, z: 0 };
    // A player in a boat sailing away at 0.4 a tick: their last positions were closer.
    const sailor = addPlayer("Sailor", { location: { x: 0.5, y: 65, z: 4.3 } });
    const boat = mob({ x: 0.5, y: 64.6, z: 4.3 }, "minecraft:boat");
    boat._velocity = { x: 0, y: 0, z: 0.4 };
    sailor.getComponent = ((own) => (id) => (id === "minecraft:riding" ? { entityRidingOn: boat } : own(id)))(sailor.getComponent);
    ticks(11);
    for (let i = 0; i < 5; i++) {
        sailor.location = { ...sailor.location, z: sailor.location.z + 0.4 };
        boat.location = { ...boat.location, z: boat.location.z + 0.4 };
        ticks(1);
    }
    assert.equal(hurtBefore(p, sailor).cancel, false, "a rider 5.5 away now was 4.3 away 4 ticks ago");
    p._equipment.set("Mainhand", new ItemStack("minecraft:iron_spear"));
    assert.equal(lone(p, ahead(5.8)).cancel, false, "spear: 4.5 + 1.5");
    assert.equal(lone(p, ahead(6.3)).cancel, true);
});

test("killaura: a target behind is flagged; 85 deg off aim is fine, 95 is not (limit 90); riptide and spear charges skip", () => {
    reset();
    const p = attacker();
    // 3 blocks away the box covers 19.4 deg itself, so 105 deg off the view is 85.6 off the box edge.
    assert.equal(lone(p, aside(105, 3)).cancel, false);
    assert.equal(vl(p, C.AURA), 0);
    assert.equal(lone(p, aside(115, 3)).cancel, true);
    assert.equal(lone(p, aside(180, 2.5)).cancel, true, "straight behind");
    assert.equal(vl(p, C.AURA), 2);
    assert.equal(lone(p, mob({ x: 0.5, y: 65, z: 0.2 })).cancel, false, "a mob you stand in is never off aim");
    const touch = attacker("Touch");
    assert.equal(hurtBefore(touch, aside(70, 3)).cancel, false, "a tap at the edge of a wide touch screen");
    const spin = attacker("Riptide");
    spin._equipment.set("Mainhand", new ItemStack("minecraft:trident"));
    spin._velocity = { x: 0, y: 1.2, z: 1.2 };
    assert.equal(hurtBefore(spin, aside(150, 2)).cancel, false);
    const spear = attacker("SpearCharge");
    spear._equipment.set("Mainhand", new ItemStack("minecraft:iron_spear"));
    spear._velocity = { x: 0, y: 0, z: 0.3 }; // charging: faster than walking
    assert.equal(hurtBefore(spear, aside(150, 2)).cancel, false);
    assert.equal(vl(spin, C.AURA) + vl(spear, C.AURA) + vl(touch, C.AURA), 0);
});

test("multi-aura: a 4th different target inside 4 ticks is cancelled; 3, spread-out hits and one target are fine", () => {
    reset();
    const p = attacker("Aura");
    const z = [-1, -0.3, 0.3, 1].map((x) => ahead(1.5, 0.5 + x));
    for (let i = 0; i < 3; i++) {
        assert.equal(hurtBefore(p, z[i]).cancel, false);
        ticks(1);
    }
    assert.equal(hurtBefore(p, z[3]).cancel, true, "4 targets on 4 ticks in a row");
    assert.equal(vl(p, C.MULTI), 1);
    const quick = attacker("TenCps");
    for (const t of z) {
        assert.equal(hurtBefore(quick, t).cancel, false, "a new mob every 2 ticks (10 CPS) is a hand");
        ticks(2);
    }
    const burst = attacker("Burst");
    const eight = [-1.2, -0.9, -0.6, -0.3, 0.3, 0.6, 0.9, 1.2].map((x) => ahead(1.5, 0.5 + x));
    const cancelled = eight.map((t) => hurtBefore(burst, t).cancel);
    assert.deepEqual(cancelled, [false, false, false, true, true, true, true, true], "every hit past the 3rd is cancelled");
    assert.equal(vl(burst, C.MULTI), 1, "... and the burst is one flag");
    const crowd = attacker("Crowd");
    for (const t of z) {
        assert.equal(hurtBefore(crowd, t).cancel, false, "one new mob every 4 ticks");
        ticks(4);
    }
    assert.equal(vl(quick, C.MULTI), 0);
    const one = attacker("OneTarget");
    for (let i = 0; i < 20; i++) {
        assert.equal(hurtBefore(one, z[0]).cancel, false);
        ticks(1);
    }
    const spin = attacker("Riptide");
    spin._equipment.set("Mainhand", new ItemStack("minecraft:trident"));
    spin._velocity = { x: 0, y: 0, z: 1.5 };
    for (const t of z) assert.equal(hurtBefore(spin, t).cancel, false, "a riptide spin through a crowd");
    assert.equal(vl(crowd, C.MULTI) + vl(one, C.MULTI) + vl(spin, C.MULTI), 0);
    setCfg(C.MULTI, { maxTargets: 4 });
    const five = attacker("Five");
    for (const t of z) assert.equal(hurtBefore(five, t).cancel, false);
});

test("walls: a stone wall between the eyes and every part of the target is flagged and cancelled", () => {
    reset();
    const p = attacker();
    const z = ahead(3.2);
    assert.equal(hurtBefore(p, z).cancel, false, "no wall");
    wall("minecraft:stone");
    assert.equal(hurtBefore(p, z).cancel, true);
    assert.equal(vl(p, C.WALLS), 1);
    assert.deepEqual(others(p, C.WALLS), []);
    for (const t of ["minecraft:glass", "minecraft:obsidian"]) {
        wall(t);
        assert.equal(hurtBefore(p, z).cancel, true, t);
    }
});

test("walls: fences, slabs, panes, leaves, pack blocks, a half wall, eyes in a block, a mob in a wall - never", () => {
    reset();
    const p = attacker();
    const z = ahead(3.2);
    for (const t of ["minecraft:oak_fence", "minecraft:stone_slab", "minecraft:glass_pane", "minecraft:oak_leaves", "minecraft:iron_bars", "sg:gen_block"]) {
        wall(t);
        assert.equal(hurtBefore(p, z).cancel, false, t);
    }
    H.dimension().__blocks.clear();
    wall("minecraft:stone", [63, 64, 65]); // waist high: the head and shoulders show over it
    assert.equal(hurtBefore(p, z).cancel, false, "half wall");
    H.dimension().__blocks.clear();
    wall("minecraft:stone");
    setBlock({ x: 0, y: 66, z: 0 }, "minecraft:stone"); // the attacker's eyes are inside a block
    const crawler = attacker("Crawler");
    setBlock({ x: 0, y: 66, z: 1 }, "minecraft:air");
    for (let y = 63; y <= 68; y++) setBlock({ x: 0, y, z: 2 }, "minecraft:air"); // a gap, so only the eye block matters
    assert.equal(hurtBefore(crawler, z).cancel, false, "eyes in a block");
    H.dimension().__blocks.clear();
    const inWall = ahead(1.2); // box z 1.7..2.3 - half inside the wall at z 2
    for (let x = -2; x <= 2; x++) for (let y = 63; y <= 68; y++) setBlock({ x, y, z: 2 }, "minecraft:stone");
    assert.equal(hurtBefore(p, inWall).cancel, false, "a mob half inside a wall shows its front half");
    assert.equal(vl(p, C.WALLS) + vl(crawler, C.WALLS), 0);
});

test("reach / aim / walls / multi: off does nothing, alert flags without cancelling, block cancels", () => {
    const cases = {
        [C.REACH]: (p) => hurtBefore(p, ahead(6)),
        [C.AURA]: (p) => hurtBefore(p, aside(180, 2)),
        [C.WALLS]: (p) => {
            wall("minecraft:stone");
            return hurtBefore(p, ahead(3.2));
        },
        [C.MULTI]: (p) => {
            let ev;
            for (const x of [-1, -0.3, 0.3, 1]) ev = hurtBefore(p, ahead(1.5, 0.5 + x));
            return ev;
        },
    };
    for (const [id, cheat] of Object.entries(cases)) {
        reset();
        setCfg(id, { on: false });
        const off = attacker("Off");
        assert.equal(cheat(off).cancel, false, `${id} off`);
        assert.equal(vl(off, id), 0, `${id} off`);
        setCfg(id, { on: true, action: "alert" });
        const alert = attacker("Alert");
        assert.equal(cheat(alert).cancel, false, `${id} alert`);
        assert.equal(vl(alert, id), 1, `${id} alert`);
        setCfg(id, { action: "block" });
        const block = attacker("Block");
        assert.equal(cheat(block).cancel, true, `${id} block`);
    }
});

test("exempt: creative, ac:bypass, admins, a just-teleported attacker or victim, Test me", () => {
    reset();
    const quiet = [attacker("Creative", { gameMode: "Creative" }), attacker("Tagged", { tags: ["ac:bypass"] }), attacker("Admin", { admin: true })];
    for (const p of quiet) {
        assert.equal(hurtBefore(p, ahead(7)).cancel, false, p.name);
        assert.equal(hurtBefore(p, aside(180, 2)).cancel, false, p.name);
    }
    // A class blink: a jump in one tick no movement explains - the screens are out of step for a second.
    const blinked = attacker("Blink", { location: { x: 0.5, y: 65, z: -7.5 } });
    ticks(3);
    blinked.location = { x: 0.5, y: 65, z: 0.5 };
    core.exempt(blinked, "move", 20);
    ticks(1);
    assert.equal(hurtBefore(blinked, ahead(7)).cancel, false);
    assert.equal(hurtBefore(blinked, aside(180, 2)).cancel, false);
    // The victim is warped away; the hit lands where the attacker still sees them.
    const victim = addPlayer("Warped", { location: { x: 0.5, y: 65, z: 2.3 } });
    const hitter = attacker("Hitter");
    ticks(3);
    victim.location = { x: 0.5, y: 65, z: 7.8 };
    assert.equal(hurtBefore(hitter, victim).cancel, false, "the warp in this very tick counts");
    ticks(15);
    assert.equal(hurtBefore(hitter, victim).cancel, false);
    ticks(6);
    assert.equal(hurtBefore(hitter, victim).cancel, true, "a second later, 7 blocks is reach");
    const owner = attacker("Owner", { admin: true });
    core.setTesterMode(owner, true);
    assert.equal(hurtBefore(owner, ahead(7)).cancel, true);
    assert.equal(vl(blinked, C.REACH) + vl(blinked, C.AURA), 0);
    for (const p of quiet) assert.deepEqual(combatVl(p), {}, p.name);
});

test("pack bosses (custom hit boxes) are never judged for reach / aim / walls; the dragon neither", () => {
    reset();
    const p = attacker();
    wall("minecraft:stone");
    for (const type of ["sg:boss_colossus", "sg:boss_wraith", "sg:gate_demon_king", "minecraft:ender_dragon"]) {
        const boss = mob({ x: 0.5, y: 65, z: 8.5 }, type);
        boss._size = { w: 3, h: 6 };
        assert.equal(lone(p, boss).cancel, false, type);
        const behind = mob({ x: 0.5, y: 65, z: -6 }, type);
        assert.equal(lone(p, behind).cancel, false, `${type} behind`);
    }
    assert.deepEqual(combatVl(p), {});
    const golem = mob({ x: 0.5, y: 65, z: 5.6 }, "minecraft:iron_golem");
    golem._size = { w: 1.4, h: 2.9 }; // its box reaches 0.7 towards the attacker: 4.4 from the eyes
    H.dimension().__blocks.clear();
    assert.equal(lone(p, golem).cancel, false, "a big vanilla mob is judged by its own box");
});

test("fast bow: a full draw in 3 ticks is flagged (alert); 22, 12 ticks and a quick weak shot are fine; 11 is not", () => {
    reset();
    const p = attacker("Archer");
    const shoot = (realTicks, drawn, item = "minecraft:bow") => {
        useStart(p, item, 72000);
        ticks(realTicks);
        useRelease(p, item, 72000 - drawn);
        ticks(1);
    };
    shoot(3, 25);
    assert.equal(vl(p, C.FASTBOW), 1);
    shoot(22, 22);
    shoot(12, 20);
    shoot(3, 3); // tapping the bow: a weak arrow, not a cheat
    assert.equal(vl(p, C.FASTBOW), 1);
    shoot(11, 20);
    assert.equal(vl(p, C.FASTBOW), 2);
    shoot(2, 30, "minecraft:crossbow");
    shoot(2, 30, "sg:sorc_bow");
    assert.equal(vl(p, C.FASTBOW), 2, "only the vanilla bow is judged (class bows draw differently)");
    useRelease(p, "minecraft:bow", 0); // a release with no start seen
    assert.equal(vl(p, C.FASTBOW), 2);
    setCfg(C.FASTBOW, { minTicks: 5 });
    shoot(6, 20);
    assert.equal(vl(p, C.FASTBOW), 2, "the slider moves the limit");
});

test("fast bow: alert leaves the arrows alone; block makes the next 2 s of arrows harmless; off", () => {
    reset();
    const target = ahead(20);
    const arrowHit = (p) => {
        const arrow = mob({ x: 0.5, y: 66, z: 19 }, "minecraft:arrow");
        return H.fireBefore("entityHurt", { hurtEntity: target, damage: 9, damageSource: { cause: "projectile", damagingEntity: p, damagingProjectile: arrow } });
    };
    const quick = (p) => {
        useStart(p, "minecraft:bow", 72000);
        ticks(2);
        useRelease(p, "minecraft:bow", 72000 - 20);
    };
    const a = attacker("AlertArcher");
    quick(a);
    assert.equal(vl(a, C.FASTBOW), 1);
    assert.equal(arrowHit(a).cancel, false);
    setCfg(C.FASTBOW, { action: "block" });
    const b = attacker("BlockArcher");
    quick(b);
    assert.equal(arrowHit(b).cancel, true);
    ticks(41);
    assert.equal(arrowHit(b).cancel, false, "after 2 s arrows hurt again");
    setCfg(C.FASTBOW, { on: false });
    const o = attacker("OffArcher");
    quick(o);
    assert.equal(vl(o, C.FASTBOW), 0);
    const creative = attacker("CreativeArcher", { gameMode: "Creative" });
    setCfg(C.FASTBOW, { on: true });
    quick(creative);
    assert.equal(vl(creative, C.FASTBOW), 0);
});

await run();

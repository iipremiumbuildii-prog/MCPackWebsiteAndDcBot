// Scenario tests for anticheat/combat.js, part 3: lag, motion and the pack (the combat review round).
// Clicks per REAL second (a stalled server hands over a backlog of clicks in one tick), fast bow on real
// time, class-ability arrows, mace smash hits, spear charges / riptide (no click, no swing), the No Swing
// share slider and the autoclicker slider floor, multi-aura on farm mobs, reach / aim judged through
// knockback (recent positions), jumping, walls with lag, touch aim, speed bursts, teleporting mobs.
// Parts 1 and 2: scenario.anticheat_combat.test.mjs, scenario.anticheat_combat_hits.test.mjs.
// Run:  node --import ./harness/register.mjs harness/tests/scenario.anticheat_combat_lag.test.mjs   (from ROOT)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { addPlayer, advanceMs, assert, cfg, fresh, H, hit, hurtAfter, hurtBefore, ItemStack, M, S, setBlock, setCfg, setupAntiCheat, swing, ticks, useRelease, useStart, vl } from "./anticheat_lib.mjs";

await setupAntiCheat();
const C = await import(`${S}anticheat/combat.js`);
const core = M.core;
const EYE_Y = 66.62;

function reset() {
    fresh();
    C.resetCombat();
    for (const c of core.listChecks()) if (c.group !== "combat") setCfg(c.id, { on: false });
}
const attacker = (name = "Fighter", opts = {}) => addPlayer(name, { view: { x: 0, y: 0, z: 1 }, ...opts });
const mob = (loc, type = "minecraft:zombie") => H.spawnEntity(type, "minecraft:overworld", loc);
/** A zombie whose box starts `gap` blocks in front of the attacker's eyes. */
const ahead = (gap, x = 0.5) => mob({ x, y: 65, z: 0.5 + gap + 0.3 });
/** A zombie `dist` from the eyes, `deg` degrees off the view (horizontal), centred at eye height. */
function aside(deg, dist) {
    const a = (deg * Math.PI) / 180;
    return mob({ x: 0.5 + Math.sin(a) * dist, y: EYE_Y - 0.9, z: 0.5 + Math.cos(a) * dist });
}
const hold = (p, id) => p._equipment.set("Mainhand", new ItemStack(id));
/** A farm mob with `hp` health left (the mock's mobs have no health component of their own). */
function farmMob(hp, x = 0.5) {
    const m = ahead(1.5, x);
    m.getComponent = (id) => (id === "minecraft:health" ? { currentValue: hp } : undefined);
    return m;
}
const even = (n, cps) => Array.from({ length: n }, (_, i) => Math.floor((i * 20) / cps));
function clicks(p, at, how = "swing", target) {
    let t = 0;
    for (const when of at) {
        if (when > t) {
            ticks(when - t);
            t = when;
        }
        if (how !== "hit") swing(p);
        if (how !== "swing") hit(p, target);
    }
}

test("CPS: a lag spike's backlog of clicks counts per real second; while the server lags hits are flagged, not cancelled", () => {
    reset();
    const z = ahead(1.5);
    const p = attacker("Laggy");
    clicks(p, even(14, 14)); // an honest 14 CPS
    advanceMs(700); // the server stalls for 0.7 s ...
    ticks(1);
    for (let i = 0; i < 10; i++) swing(p); // ... and hands over the 10 clicks of that time in one tick
    assert.equal(Math.round(C.cpsOf(p)), 14, "24 clicks in 20 ticks that took 1.7 s");
    assert.equal(hurtBefore(p, z).cancel, false);
    assert.equal(vl(p, C.CPS), 0);
    ticks(25); // that stall is out of the window now
    const macro = attacker("LagMacro");
    advanceMs(500);
    clicks(macro, even(36, 36)); // 36 clicks in 20 ticks that took 1.5 s: still 24 a second
    assert.equal(vl(macro, C.CPS), 1, "over the cap per real second: flagged");
    assert.equal(hurtBefore(macro, z).cancel, false, "but the server is lagging: nothing cancelled");
    const steady = attacker("Macro");
    clicks(steady, even(36, 36));
    assert.equal(hurtBefore(steady, z).cancel, true, "the same clicks without lag are cancelled");
});

test("fast bow: a server stall during the draw is not a fast bow; the real clock alone is not either", () => {
    reset();
    const p = attacker("Archer");
    useStart(p, "minecraft:bow", 72000);
    ticks(3);
    advanceMs(900); // 3 ticks, but 1.05 s of real time
    useRelease(p, "minecraft:bow", 72000 - 20);
    assert.equal(vl(p, C.FASTBOW), 0);
    useStart(p, "minecraft:bow", 72000);
    ticks(3);
    useRelease(p, "minecraft:bow", 72000 - 20);
    assert.equal(vl(p, C.FASTBOW), 1, "3 ticks and 0.15 s");
});

test("fast bow on block: a class ability's arrows (PROJ_TAG) still hurt; the tag is the classes' own string", () => {
    reset();
    setCfg(C.FASTBOW, { action: "block" });
    const p = attacker("BlockArcher");
    const target = ahead(20);
    useStart(p, "minecraft:bow", 72000);
    ticks(2);
    useRelease(p, "minecraft:bow", 72000 - 20);
    const shot = (tag) => {
        const arrow = mob({ x: 0.5, y: 66, z: 19 }, "minecraft:arrow");
        if (tag) arrow.addTag(tag);
        return H.fireBefore("entityHurt", { hurtEntity: target, damage: 9, damageSource: { cause: "projectile", damagingEntity: p, damagingProjectile: arrow } });
    };
    assert.equal(shot().cancel, true, "a bow arrow right after the flag");
    assert.equal(shot(C.CLASS_SHOT_TAG).cancel, false, "Skyshot's arrows are not the bow's");
    const safety = readFileSync(fileURLToPath(new URL("../../BP/scripts/classes/abilities_safety.js", import.meta.url)), "utf8");
    assert.match(safety, new RegExp(`export const PROJ_TAG = "${C.CLASS_SHOT_TAG}"`));
});

test("mace smash hits are melee: reach and the CPS cap judge them", () => {
    reset();
    const p = attacker("Smasher");
    hold(p, "minecraft:mace");
    ticks(11);
    assert.equal(hurtBefore(p, ahead(6), 12, "maceSmash").cancel, true, "a smash from 6 blocks");
    assert.equal(vl(p, C.REACH), 1);
    const q = attacker("SmashClicker");
    hold(q, "minecraft:mace");
    clicks(q, even(30, 30));
    assert.equal(hurtBefore(q, ahead(1.5), 12, "maceSmash").cancel, true, "over the cap");
    assert.equal(hurtBefore(q, ahead(1.5), 6, "fall").cancel, false, "other causes are never melee");
});

test("spear charges and riptide passes hit without a click or a swing: no clicks, no No Swing; a jab is judged", () => {
    reset();
    const z = ahead(1.5);
    const lancer = attacker("Lancer");
    hold(lancer, "minecraft:iron_spear");
    lancer._velocity = { x: 0, y: 0, z: 0.3 }; // charging
    clicks(lancer, [0, 3, 6, 9, 12, 15], "hit", z);
    const diver = attacker("Riptide");
    hold(diver, "minecraft:trident");
    diver._velocity = { x: 0, y: 0.6, z: 1.4 };
    clicks(diver, [0, 1, 2, 3, 4, 5], "hit", z);
    for (const p of [lancer, diver]) {
        assert.equal(vl(p, C.NOSWING), 0, p.name);
        assert.equal(C.cpsOf(p), 0, p.name);
        assert.equal(hurtBefore(p, z).cancel, false, p.name);
    }
    const jabber = attacker("Jabber");
    hold(jabber, "minecraft:iron_spear"); // standing still: a jab, which swings the arm
    clicks(jabber, [0, 5, 10, 15], "hit", z);
    assert.equal(vl(jabber, C.NOSWING), 1, "a no-swing aura holding a spear is still caught");
});

test("No Swing: 'Min swings per hit' flags too few swings; at 0 only no swing at all is flagged", () => {
    reset();
    const z = ahead(1.5);
    const one = attacker("OneSwing");
    swing(one);
    clicks(one, [0, 4, 8, 12, 16, 20], "hit", z);
    assert.equal(vl(one, C.NOSWING), 0, "default: one swing is enough");
    setCfg(C.NOSWING, { swingPct: 50 });
    const half = attacker("OneSwingAt50");
    swing(half);
    clicks(half, [0, 4, 8, 12, 16, 20], "hit", z);
    assert.equal(vl(half, C.NOSWING), 1, "1 swing for 6 hits is under 50%");
    const honest = attacker("Honest");
    clicks(honest, [0, 4, 8, 12, 16, 20], "both", z);
    assert.equal(vl(honest, C.NOSWING), 0);
    assert.equal(core.getCheck(C.NOSWING).settings.find((s) => s.key === "swingPct").min, 0);
});

test("autoclicker: the 'Only judge from CPS' slider stops at 9 (the game's own even swing repeat)", () => {
    reset();
    assert.equal(core.getCheck(C.AUTOCLICK).settings.find((s) => s.key === "minCps").min, 9);
    setCfg(C.AUTOCLICK, { minCps: 5 });
    assert.equal(cfg(C.AUTOCLICK).minCps, 9);
    const miner = attacker("HasteThree");
    clicks(miner, Array.from({ length: 120 }, (_, i) => i * 3)); // a swing every 3 ticks, perfectly even
    assert.equal(vl(miner, C.AUTOCLICK), 0);
});

test("multi-aura: blows that kill a mob never count (farm mobs, the mob stacker's new entity); kills leave the list; Players only", () => {
    reset();
    const grinder = attacker("Grinder");
    for (let i = 0; i < 8; i++) assert.equal(hurtBefore(grinder, farmMob(4, 0.5 + (i % 3) * 0.3), 6).cancel, false, "one-hit mobs");
    const stacker = attacker("Stack");
    for (let i = 0; i < 6; i++) {
        const m = farmMob(20); // the stacker's next entity: a new id after every kill
        assert.equal(hurtBefore(stacker, m, 6).cancel, false);
        H.fireAfter("entityDie", { deadEntity: m, damageSource: { cause: "entityAttack", damagingEntity: stacker } });
        ticks(1);
    }
    assert.equal(vl(grinder, C.MULTI) + vl(stacker, C.MULTI), 0);
    const aura = attacker("Aura");
    const live = [0, 1, 2, 3].map(() => farmMob(20));
    assert.deepEqual(live.map((m) => hurtBefore(aura, m, 6).cancel), [false, false, false, true], "4 living mobs in one tick");
    setCfg(C.MULTI, { pvpOnly: true });
    const pvp = attacker("PvpOnly");
    assert.deepEqual(live.map((m) => hurtBefore(pvp, m, 6).cancel), [false, false, false, false], "Players only: mobs are left alone");
    const foes = [0, 1, 2, 3].map((i) => addPlayer("Foe", { location: { x: i - 1, y: 65, z: 2 } }));
    assert.equal(foes.map((f) => hurtBefore(pvp, f).cancel).pop(), true, "4 players in one tick");
});

test("reach in a combo: a move exemption (knockback) no longer stops reach; a knocked-back victim is judged where they were", () => {
    reset();
    const p = attacker("Combo");
    const v = addPlayer("Victim", { location: { x: 0.5, y: 65, z: 7.3 } }); // 6.5 away, standing
    ticks(11);
    hurtAfter(p, v);
    core.exempt(v, "move", 40); // what anticheat/movement.js does for every melee hit
    ticks(11);
    assert.equal(hurtBefore(p, v).cancel, true, "6.5 blocks mid-combo");
    core.exempt(p, "move", 40); // the attacker was hit by a zombie
    assert.equal(hurtBefore(p, ahead(6)).cancel, true);
    // A victim really knocked back 3 blocks in the last 4 ticks: the attacker saw them 3 blocks away.
    const q = attacker("Knocker", { location: { x: 6.5, y: 65, z: 0.5 } });
    const kb = addPlayer("Knocked", { location: { x: 6.5, y: 65, z: 3.8 } });
    ticks(11);
    core.exempt(kb, "move", 40);
    for (let i = 0; i < 4; i++) {
        kb.location = { ...kb.location, z: kb.location.z + 0.75 };
        ticks(1);
    }
    assert.equal(hurtBefore(q, kb).cancel, false, "6 away now, 3 away 4 ticks ago");
    assert.equal(vl(q, C.REACH), 0);
});

test("reach: jumping does not stretch it (horizontal speed; vertical only beyond a jump)", () => {
    reset();
    const p = attacker("Crit");
    ticks(11);
    const hopper = ahead(4.9);
    hopper._velocity = { x: 0, y: 0.42, z: 0 };
    assert.equal(hurtBefore(p, hopper).cancel, true, "a jumping target 4.9 away");
    const faller = ahead(5);
    faller._velocity = { x: 0, y: -1.5, z: 0 }; // falling fast: 1.0 beyond a jump x 4 ticks
    assert.equal(hurtBefore(p, faller).cancel, false);
    const jumper = attacker("Jumper");
    jumper._velocity = { x: 0, y: 0.42, z: 0 };
    ticks(11);
    assert.equal(hurtBefore(jumper, ahead(4.7)).cancel, true, "the attacker's own jump adds nothing");
});

test("walls: a target that ran behind cover is judged where the attacker still saw it; elytra / launched attackers skip", () => {
    reset();
    for (let x = -2; x <= 1; x++) for (let y = 63; y <= 68; y++) setBlock({ x, y, z: 2 }, "minecraft:stone"); // covers x -2..2
    const p = attacker("Pillar");
    ticks(11);
    const still = mob({ x: 2.2, y: 65, z: 4 });
    assert.equal(hurtBefore(p, still).cancel, true, "standing behind the wall");
    const runner = mob({ x: 2.2, y: 65, z: 4 });
    runner._velocity = { x: -0.3, y: 0, z: 0 }; // sprinted in from the open side
    assert.equal(hurtBefore(p, runner).cancel, false, "4 ticks ago it was past the edge");
    const glider = attacker("Glider");
    glider.isGliding = true;
    glider._velocity = { x: 0, y: -0.2, z: 1.2 };
    assert.equal(hurtBefore(glider, still).cancel, false);
    const launched = attacker("Launched");
    core.exempt(launched, "move", 40);
    assert.equal(hurtBefore(launched, still).cancel, false);
    assert.equal(vl(glider, C.WALLS) + vl(launched, C.WALLS), 0);
});

test("killaura: touch / motion controllers get 150 degrees; a bare speed burst excuses nothing; elytra does; spear jabs are judged", () => {
    reset();
    const keys = attacker("Keys");
    assert.equal(hurtBefore(keys, aside(130, 2.5)).cancel, true, "106 deg off the box");
    for (const mode of ["Touch", "MotionController"]) {
        const t = attacker(mode);
        t.inputInfo.lastInputModeUsed = mode;
        assert.equal(hurtBefore(t, aside(130, 2.5)).cancel, false, `${mode}: beside, slightly behind`);
        assert.equal(hurtBefore(t, aside(180, 2.5)).cancel, true, `${mode}: straight behind`);
    }
    const burst = attacker("Burst");
    burst._velocity = { x: 1, y: 0, z: 0 };
    assert.equal(hurtBefore(burst, aside(180, 2.5)).cancel, true, "speed with no reason");
    const glider = attacker("Glider");
    glider.isGliding = true;
    glider._velocity = { x: 0, y: 0, z: 1.2 };
    assert.equal(hurtBefore(glider, aside(180, 2.5)).cancel, false);
    const jab = attacker("Jab");
    hold(jab, "minecraft:wooden_spear");
    assert.equal(hurtBefore(jab, aside(180, 2.5)).cancel, true, "a spear held still jabs where you look");
});

test("teleports: a dimension change is one too; a second later hits are judged again", () => {
    reset();
    const p = attacker("Portal");
    ticks(11);
    p.dimension = H.dimension("minecraft:nether");
    const far = H.spawnEntity("minecraft:zombified_piglin", "minecraft:nether", { x: 0.5, y: 65, z: 8.5 });
    ticks(1);
    assert.equal(hurtBefore(p, far).cancel, false, "just through the portal");
    ticks(20);
    assert.equal(hurtBefore(p, far).cancel, true, "7.7 blocks a second later");
});

test("endermen and shulkers (they teleport themselves) are never judged for reach / aim / walls", () => {
    reset();
    const p = attacker("EndFarm");
    ticks(11);
    for (const type of ["minecraft:enderman", "minecraft:shulker"]) {
        assert.equal(hurtBefore(p, mob({ x: 0.5, y: 65, z: 8.5 }, type)).cancel, false, type);
        ticks(5);
        assert.equal(hurtBefore(p, mob({ x: 0.5, y: 65, z: -3 }, type)).cancel, false, `${type} behind`);
        ticks(5);
    }
    assert.equal(vl(p, C.REACH) + vl(p, C.AURA), 0);
});

await run();

// Classes, ability PROJECTILES (and summoned wolves) the way the real game treats them. The mock
// refuses to spawn what vanilla refuses (harness/data/vanilla_entities.json; vanilla's small_fireball
// is not summonable - the owner's first Emberline threw nothing) unless BP/entities defines it, and
// gives projectiles a real-shaped minecraft:projectile component and wolves a minecraft:tameable one.
// Spell fireballs damage but never set anything alight (owner): they are the pack's sg:ember_bolt.
// Covers: every projectile the class data can throw spawns; a tester's Emberline throws three
// launched, tagged, owned ember bolts; a shot whose owner property, owner or shoot() is refused still
// flies, attributed and filtered; one that cannot be tagged is removed; a refused spawn tells a tester
// the engine's reason, a player the plain line; a refused bolt falls back to an arrow NOT on fire; a
// shot never starts inside its caster or under its feet; wolves survive a refused property but not a
// refused taming; a later step's failure is shown to a tester (short, §7). Where a bolt lands (the
// engine's on_hit from its definition: onhit_lib.mjs) no fire appears, and what it strikes takes 5
// damage without burning. A shot already GONE when its hit events arrive (remove_on_hit: only .id and
// .typeId answer) is known by its id: fire is put out where the caster may not build, a player it may
// not hurt is put out, it stays attributed, it is no relic bow arrow, and is forgotten after.
// Runs the real classes module (QUESTS stubbed). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_projectiles.test.mjs
// NOT covered: real flight, fire spread, the engine's own hit detection.
import assert from "node:assert/strict";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { engineHitBlock, engineHitEntity } from "./onhit_lib.mjs";
import { EntitySpawnError, ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const HOOK = `
let stub = "";
export function initialize(d) { stub = (d && d.stub) || ""; }
export async function resolve(spec, ctx, next) {
    if (spec === "./quests.js" && ctx.parentURL && ctx.parentURL.includes("/BP/scripts/classes/")) {
        return { url: "data:text/javascript," + encodeURIComponent(stub), shortCircuit: true };
    }
    return next(spec, ctx);
}`;
const QUESTS_STUB = `
export function initClassQuests() {}
export function openClassQuests(player, back) { return back?.(); }
export function openClassBounties(player, back) { return back?.(); }`;
register(`data:text/javascript,${encodeURIComponent(HOOK)}`, import.meta.url, { data: { stub: QUESTS_STUB } });

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
await import("../../BP/scripts/classes/index.js");
const S = "../../BP/scripts/";
const ab = await import(`${S}classes/abilities.js`);
const { PROJECTILES, clampStep } = await import(`${S}classes/abilities_prims.js`);
const safety = await import(`${S}classes/abilities_safety.js`);
const { PROJ_TAG, SUMMON_TAG, ownerIdOf } = safety;
const { liveShots, wolvesOf, setSummonClock, PROJ_LIFE_TICKS } = await import(`${S}classes/abilities_summons.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { createRegion, setFlag } = await import(`${S}world/regions.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const dim = H.dimension();
const STAFF = "sg:km_staff"; // Cinderscribe's Ember Staff: Emberline for a tester
const BOLT = "sg:ember_bolt"; // Emberline's and Cinderstorm's shot (BP/entities/ember_bolt.json)
const FIREBALL = "minecraft:small_fireball"; // vanilla's: not summonable, and the pack no longer overrides it
// No building at x 1000..1100 (a protected zone, as a plot is to a visitor).
createRegion("proj_nobuild", "minecraft:overworld", { x: 1000, y: -64, z: -100 }, { x: 1100, y: 319, z: 100 });
setFlag("proj_nobuild", "build", false);

// --- helpers ------------------------------------------------------------------------------------------
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    ui.clear();
}
let n = 0;
function join(name, { tags = [], loc = { x: 0, y: 65, z: 0 } } = {}) {
    const p = H.addPlayer({ name: `${name}${++n}`, location: loc });
    for (const t of tags) p.addTag(t);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    p._viewDirection = { x: 0, y: 0, z: 1 };
    return p;
}
const admin = (name, loc) => join(name, { tags: ["rank:Admin"], loc });
function mob(loc) {
    const e = dim.spawnEntity("minecraft:zombie", loc);
    const comps = { "minecraft:type_family": { hasTypeFamily: (f) => f === "monster" }, "minecraft:health": { currentValue: 20, effectiveMax: 20 } };
    e.getComponent = (id) => comps[id];
    return e;
}
function useItem(p, typeId) {
    H.runTicks(11); // past abilities.js USE_GAP_TICKS and the notice gap
    H.fireAfter("itemUse", { source: p, itemStack: { typeId } });
}
function cast(p, steps, name = "Probe") {
    H.runTicks(11);
    ab.clearCooldowns(p.id);
    return ab.useAbility(p, 0, [{ id: `t_${name.toLowerCase()}`, name, kind: "active", cooldown: 5, steps }]);
}
// Every Dimension.spawnEntity during fn() goes through patch(entity, typeId) (or `refuse` throws).
function spawning({ patch, refuse } = {}, fn) {
    const spawn = dim.spawnEntity;
    dim.spawnEntity = function (typeId, loc, options) {
        const id = typeId.includes(":") ? typeId : `minecraft:${typeId}`;
        if (refuse?.(id)) throw new EntitySpawnError(`Entity type '${id}' could not be spawned`);
        const e = spawn.call(this, typeId, loc, options);
        patch?.(e, id);
        return e;
    };
    try {
        return fn();
    } finally {
        dim.spawnEntity = spawn;
    }
}
const shotsOf = (p) => dim.getEntities({ tags: [PROJ_TAG] }).filter((e) => ownerIdOf(e) === p.id);
const speed = (v) => Math.hypot(v.x, v.y, v.z);
const hurtBy = (shot, target) =>
    H.fireBefore("entityHurt", { hurtEntity: target, damage: 4, damageSource: { cause: "projectile", damagingProjectile: shot } }).cancel;
const EMBERLINE = [{ type: "projectile", entity: BOLT, speed: 1.5, count: 3, spread: 8 }];
// A shot as the hit events see it after an ember bolt's remove_on_hit: only .id, .typeId and
// .isValid still answer (index.d.ts); every other read or call throws, as InvalidEntityError does.
function gone(e) {
    e.remove();
    for (const k of Object.keys(e)) {
        if (["id", "typeId", "isValid"].includes(k) || k.startsWith("_")) continue;
        const boom = () => {
            throw new Error(`InvalidEntityError: ${k} of a removed ${e.typeId}`);
        };
        if (typeof e[k] === "function") e[k] = boom;
        else Object.defineProperty(e, k, { get: boom, configurable: true });
    }
    return e;
}
const onBlock = (shot, at, source) =>
    H.fireAfter("projectileHitBlock", { projectile: shot, source, dimension: dim, location: at, hitVector: { x: 0, y: -1, z: 0 }, getBlockHit: () => ({ block: dim.getBlock(at) }) });
const onEntity = (shot, target, source) =>
    H.fireAfter("projectileHitEntity", { projectile: shot, source, dimension: dim, location: { ...target.location }, hitVector: { x: 0, y: 0, z: 1 }, getEntityHit: () => ({ entity: target }) });
const blockAt = (at) => dim.getBlock(at)?.typeId;
const visible = (s) => (s ?? "").replace(/§./g, "");
function hold(p, id) {
    p.getComponent("minecraft:inventory").container.setItem(0, new ItemStack(id, 1));
    p.selectedSlotIndex = 0;
}

// --- the mock is as strict as the game ---------------------------------------------------------------
test("mock: spawnEntity refuses what vanilla will not summon (small_fireball too: no override); our sg:ember_bolt spawns", () => {
    const at = { x: 50, y: 70, z: 0 };
    for (const id of ["minecraft:fireball", "minecraft:thrown_trident", "minecraft:ender_pearl", FIREBALL]) {
        assert.throws(() => dim.spawnEntity(id, at), (e) => e.name === "EntitySpawnError", `${id} is refused`);
    }
    const bolt = dim.spawnEntity(BOLT, at); // summonable: BP/entities/ember_bolt.json says so
    assert.ok(bolt.getComponent("minecraft:projectile"), "a projectile has its component (the pack's definition has one)");
    bolt.remove();
    const wolf = dim.spawnEntity("minecraft:wolf", at);
    assert.ok(wolf.getComponent("minecraft:tameable"), "a spawned wolf is tameable (a wild one)");
    wolf.remove();
    clean();
});

test("every projectile the class data can throw really spawns (PROJECTILES and each projectile step)", () => {
    const at = { x: 60, y: 70, z: 0 };
    const ids = new Set(PROJECTILES);
    for (const c of CLASSES) {
        for (const a of c.abilities ?? []) {
            for (const step of a.steps ?? []) {
                if (step?.type !== "projectile") continue;
                const s = clampStep(step);
                assert.ok(s, `${c.id}/${a.id}: ${step.entity} is not an allowed projectile`);
                ids.add(s.entity);
            }
        }
    }
    for (const id of ids) {
        let e;
        assert.doesNotThrow(() => (e = dim.spawnEntity(id, at)), `${id} spawns`);
        e.remove();
    }
    clean();
});

// --- the owner's case -------------------------------------------------------------------------------
test("a tester's Emberline (Ember Staff) throws three launched, tagged, owned ember bolts", () => {
    const a = admin("EmberAdmin", { x: 100, y: 65, z: 0 });
    useItem(a, STAFF);
    assert.doesNotMatch(a.hud.actionBar ?? "", /Nothing could be thrown/);
    assert.match(a.hud.actionBar ?? "", /Emberline/);
    const shots = shotsOf(a);
    assert.equal(shots.length, 3, "three ember bolts");
    for (const e of shots) {
        assert.equal(e.typeId, BOLT);
        assert.ok(!(e.__onFire > 0), "not burning");
        assert.equal(e.__proj.owner, a, "the game credits the caster");
        assert.equal(e.__proj.__shots.length, 1, "shot once");
        assert.ok(Math.abs(speed(e.__proj.__shots[0].velocity) - 1.5) < 1e-9);
        assert.ok(liveShots().includes(e), "tracked (removed on hit or after its lifetime)");
    }
    assert.equal(hurtBy(shots[0], a), true, "never the caster");
    assert.equal(hurtBy(shots[0], mob({ x: 100, y: 65, z: 6 })), false, "a monster is fair game");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    assert.ok(shots.every((e) => !e.isValid), "gone after their lifetime");
    clean();
});

// --- one refused decoration never loses a shot ------------------------------------------------------
test("a shot whose owner property, owner and shoot() are refused still flies, attributed and filtered", () => {
    const a = admin("Stubborn", { x: 200, y: 65, z: 0 });
    const impulses = [];
    const patch = (e) => {
        e.setDynamicProperty = () => {
            throw new Error("dynamic properties refused");
        };
        const proj = e.__proj;
        if (proj) {
            Object.defineProperty(proj, "owner", { get: () => undefined, set: () => { throw new Error("owner refused"); } });
            proj.shoot = () => {
                throw new Error("shoot refused");
            };
        }
        e.applyImpulse = (v) => impulses.push({ e, v });
    };
    const res = spawning({ patch }, () => cast(a, EMBERLINE, "Stubborn"));
    assert.equal(res.ok, true, `cast: ${res.reason}`);
    const shots = shotsOf(a);
    assert.equal(shots.length, 3, "all three fly, owned from memory");
    assert.ok(shots.every((e) => e.hasTag(PROJ_TAG) && e.isValid));
    assert.equal(impulses.length, 3, "launched by impulse when shoot() is refused");
    assert.ok(impulses.every((i) => Math.abs(speed(i.v) - 1.5) < 1e-9));
    assert.equal(hurtBy(shots[0], a), true, "still never the caster");
    assert.equal(hurtBy(shots[0], join("Bystander", { loc: { x: 2050, y: 65, z: 0 } })), false, "PvP-on player: the owner is known");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    assert.ok(shots.every((e) => !e.isValid), "and still tidied away");
    assert.equal(ownerIdOf(shots[0]), undefined, "memory let go of them");
    clean();
});

test("a shot that cannot be tagged is removed at once, never left flying unowned; a tester sees why", () => {
    const a = admin("Tagless", { x: 300, y: 65, z: 0 });
    const made = [];
    const patch = (e) => {
        made.push(e);
        e.addTag = () => {
            throw new Error("tag refused");
        };
    };
    const res = spawning({ patch }, () => cast(a, EMBERLINE, "Tagless"));
    assert.equal(res.ok, false);
    assert.equal(made.length, 3);
    assert.ok(made.every((e) => !e.isValid), "removed again");
    assert.match(a.hud.actionBar, /Nothing could be thrown here\./);
    assert.match(a.hud.actionBar, /tag refused/, "the tester sees the engine's reason");
    clean();
});

test("a refused spawn tells a tester the engine's reason; a player only gets the friendly line", () => {
    const a = admin("Reporter", { x: 400, y: 65, z: 0 });
    const plain = join("Plain", { loc: { x: 404, y: 65, z: 0 } });
    const refuse = () => true;
    const steps = [{ type: "projectile", entity: "minecraft:snowball", count: 2, speed: 1 }];
    assert.equal(spawning({ refuse }, () => cast(a, steps, "Report")).ok, false);
    assert.match(a.hud.actionBar, /Report: .*Nothing could be thrown here\./);
    assert.match(a.hud.actionBar, /EntitySpawnError: Entity type 'minecraft:snowball'/); // the rest may be cut (60)
    assert.equal(spawning({ refuse }, () => cast(plain, steps, "Report")).ok, false);
    assert.match(plain.hud.actionBar, /Nothing could be thrown here\./);
    assert.doesNotMatch(plain.hud.actionBar, /EntitySpawnError|could not be spawned/, "no engine text for players");
    clean();
});

test("a refused ember bolt falls back to an arrow that is NOT on fire, and a tester is told", () => {
    const a = admin("Fallback", { x: 500, y: 65, z: 0 });
    const lit = [];
    const patch = (e) => void (e.setOnFire = (...args) => lit.push(args)); // never called, burning or not
    spawning({ refuse: (id) => id === BOLT, patch }, () => useItem(a, STAFF));
    assert.doesNotMatch(a.hud.actionBar ?? "", /Nothing could be thrown/);
    const shots = shotsOf(a);
    assert.equal(shots.length, 3);
    for (const e of shots) {
        assert.equal(e.typeId, "minecraft:arrow");
        assert.ok(!(e.__onFire > 0), "not burning: a spell shot sets nothing alight");
        assert.equal(e.__proj.owner, a);
        assert.equal(e.__proj.__shots.length, 1);
    }
    assert.deepEqual(lit, [], "never set on fire");
    assert.ok(a.messages.some((m) => m.includes(BOLT) && m.includes("minecraft:arrow")), "the tester learns the ember bolt was refused");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    clean();
});

test("aiming steeply down, a shot starts in front at chest height: never under the feet, never inside the caster", () => {
    const a = admin("Downward", { x: 600, y: 65, z: 0 });
    const feet = { ...a.location };
    const seen = new Set();
    const shoot = (dir, label) => {
        a._viewDirection = dir;
        assert.equal(cast(a, [{ type: "projectile", entity: "minecraft:snowball", count: 1, speed: 1 }], "Down").ok, true, label);
        const e = shotsOf(a).find((s) => !seen.has(s));
        seen.add(e);
        return { dx: e.location.x - feet.x, dy: e.location.y - feet.y, dz: e.location.z - feet.z };
    };
    const unit = (x, y, z) => ({ x: x / Math.hypot(x, y, z), y: y / Math.hypot(x, y, z), z: z / Math.hypot(x, y, z) });
    const steep = [[{ x: 0, y: -1, z: 0 }, "straight down"], [unit(0, -0.985, 0.174), "80 degrees down"], [unit(0, -0.94, 0.342), "70 degrees down"], [unit(0.25, -0.95, 0.2), "down and aside"]];
    for (const [dir, label] of steep) {
        const p = shoot(dir, label);
        assert.ok(p.dy >= 0.3, `${label}: starts ${p.dy.toFixed(2)} above the feet, never in the block under them`);
        assert.ok(Math.max(Math.abs(p.dx), Math.abs(p.dz)) >= 0.5, `${label}: outside the caster's box (${p.dx.toFixed(2)}, ${p.dz.toFixed(2)})`);
        assert.ok(p.dz > 0 && p.dy < 1.62, `${label}: in front, below the eyes`);
    }
    const half = shoot(unit(0, -1, 1), "45 degrees down");
    assert.ok(Math.abs(half.dz - Math.SQRT1_2) < 1e-9 && Math.abs(half.dy - (1.62 - Math.SQRT1_2)) < 1e-9, "45 degrees down: one block along the aim, as before");
    const ahead = shoot({ x: 0, y: 0, z: 1 }, "ahead");
    assert.ok(Math.abs(ahead.dz - 1) < 1e-9, "straight ahead: one block out, as before");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    clean();
});

// --- the same all-or-nothing pattern: summoned wolves -------------------------------------------------
test("a wolf whose properties are refused still comes, stays attributed and goes on time", () => {
    let now = 5_000_000;
    setSummonClock(() => now);
    try {
        const a = admin("Wolfish", { x: 700, y: 65, z: 0 });
        const patch = (e, id) => {
            if (id !== "minecraft:wolf") return;
            e.setDynamicProperty = () => {
                throw new Error("dynamic properties refused");
            };
        };
        const res = spawning({ patch }, () => cast(a, [{ type: "summon_wolf", count: 2, seconds: 10 }], "Pack"));
        assert.equal(res.ok, true, `cast: ${res.reason}`);
        const wolves = wolvesOf(a);
        assert.equal(wolves.length, 2, "both wolves, owned from memory");
        assert.ok(wolves.every((w) => w.hasTag(SUMMON_TAG) && w.getComponent("minecraft:tameable").tamedToPlayerId === a.id));
        H.runTicks(21);
        assert.ok(wolves.every((w) => w.isValid), "the sweep keeps them: owner and deadline known");
        now += 11_000;
        H.runTicks(21);
        assert.ok(wolves.every((w) => !w.isValid), "gone after their seconds");
        clean();
    } finally {
        setSummonClock();
    }
});

test("a wolf that cannot be tamed is removed, and a tester is told why", () => {
    const a = admin("Untamed", { x: 800, y: 65, z: 0 });
    const made = [];
    const patch = (e, id) => {
        if (id !== "minecraft:wolf") return;
        made.push(e);
        e.getComponent("minecraft:tameable").tame = () => false;
    };
    const res = spawning({ patch }, () => cast(a, [{ type: "summon_wolf", count: 2, seconds: 10 }], "Wild"));
    assert.equal(res.ok, false);
    assert.equal(made.length, 2);
    assert.ok(made.every((w) => !w.isValid), "no wild wolves left behind");
    assert.match(a.hud.actionBar, /Your wolves could not come\..*could not be tamed/);
    clean();
});

// --- a failure after a step that worked (Gapwalker's Skyshot: leap, then arrows) ------------------------
test("a later step's failure keeps the cast, and a tester still sees it on the action bar", () => {
    const a = admin("Skyshot", { x: 900, y: 65, z: 0 });
    const plain = join("Skyplain", { loc: { x: 904, y: 65, z: 0 } });
    const steps = [{ type: "leap", power: 1 }, { type: "projectile", entity: "minecraft:arrow", count: 2, speed: 2 }];
    const refuse = (id) => id === "minecraft:arrow";
    assert.equal(spawning({ refuse }, () => cast(a, steps, "Leapshot")).ok, true);
    assert.match(a.hud.actionBar, /Leapshot/);
    assert.match(a.hud.actionBar, /Nothing could be thrown here\..*EntitySpawnError/);
    assert.equal(spawning({ refuse }, () => cast(plain, steps, "Leapshot")).ok, true);
    assert.doesNotMatch(plain.hud.actionBar, /Nothing could be thrown|EntitySpawnError/, "a player sees the cast only");
    clean();
});

test("a tester's failure line fits a phone: the engine's part is at most 60 characters, and never dark grey", () => {
    const a = admin("Wordy", { x: 950, y: 65, z: 0 });
    const snow = [{ type: "projectile", entity: "minecraft:snowball", count: 1, speed: 1 }];
    const wordy = (e) => {
        e.addTag = () => {
            throw new Error(`the engine says no, ${"and says it at great length ".repeat(8)}`);
        };
    };
    const lines = [];
    assert.equal(spawning({ refuse: () => true }, () => cast(a, snow, "Wordy")).ok, false);
    lines.push(a.hud.actionBar);
    assert.equal(spawning({ patch: wordy }, () => cast(a, snow, "Wordy")).ok, false);
    lines.push(a.hud.actionBar);
    assert.equal(spawning({ patch: wordy }, () => cast(a, [{ type: "leap", power: 1 }, ...snow], "Wordy")).ok, true);
    lines.push(a.hud.actionBar); // the note after a cast that worked
    const reasons = lines.map((l) => /\(([^()]*)\)$/.exec(visible(l))?.[1] ?? "");
    for (const [i, why] of reasons.entries()) {
        assert.ok(why.length > 20 && why.length <= 60, `line ${i}: the engine's part is ${why.length} characters: ${why}`);
        assert.doesNotMatch(lines[i], /§8/, `line ${i}: no dark grey: ${lines[i]}`);
    }
    assert.match(reasons[0], /^EntitySpawnError: Entity type 'minecraft:snowball'/);
    assert.match(reasons[1], /^the engine says no, .*\.\.\.$/);
    clean();
});

// --- where an ember bolt lands: the engine's on_hit, from the bolt's own definition ----------------------
test("an Emberline bolt lights no fire where it lands - open land or a protected zone - and only damages what it hits", () => {
    const a = admin("Emberless", { x: 1100, y: 65, z: -40 });
    useItem(a, STAFF);
    const [s1, s2, s3, ...more] = shotsOf(a);
    assert.deepEqual([s1, s2, s3, ...more].map((s) => s.typeId), [BOLT, BOLT, BOLT], "Emberline throws three ember bolts");
    const zone = { x: 1060, y: 70, z: -40 }; // no building here (proj_nobuild), as a plot is to a visitor
    const open = { x: 1260, y: 70, z: -40 }; // outside every region: the caster may build here
    for (const [s, at] of [[s1, zone], [s2, open]]) {
        assert.deepEqual(engineHitBlock(dim, s.typeId, at, { x: 0, y: -1, z: 0 }), [], "the engine lights nothing: the bolt has no on_hit fire");
        onBlock(gone(s), at, a);
    }
    const zombie = mob({ x: 1100, y: 65, z: -34 });
    // A monster is fair game: the bolt's 5 impact damage (from the caster, its owner), and no burning.
    assert.deepEqual(engineHitEntity(H, s3, zombie, a), { damage: 5, cancelled: false, burns: false });
    onEntity(gone(s3), zombie, a);
    H.runTicks(6);
    const near = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dz) => ({ dx, dy, dz }))));
    for (const at of [zone, open]) assert.ok(near.every((d) => blockAt({ x: at.x + d.dx, y: at.y + d.dy, z: at.z + d.dz }) !== "minecraft:fire"), `no fire at ${at.x}`);
    assert.ok(!(zombie.__onFire > 0), "the zombie is not on fire");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    clean();
});

// --- a shot that is already gone when its hit arrives (an ember bolt removes itself on impact) --------
test("a gone bolt's block hit still puts out fire where its caster may not build (the safety net) - and only there", () => {
    const a = admin("Firestarter", { x: 1050, y: 65, z: 0 });
    assert.equal(cast(a, EMBERLINE, "Firestarter").ok, true);
    const [s1, s2] = shotsOf(a);
    const zone = { x: 1050, y: 70, z: 5 };
    const open = { x: 1200, y: 70, z: 5 }; // outside every region: the caster may build here
    for (const at of [zone, open]) dim.setBlockType({ x: at.x + 1, y: at.y, z: at.z }, "minecraft:fire");
    onBlock(gone(s1), zone, a);
    onBlock(gone(s2), open, a);
    H.runTicks(6);
    assert.equal(blockAt({ x: 1051, y: 70, z: 5 }), "minecraft:air", "put out where the caster may not build");
    assert.equal(blockAt({ x: 1201, y: 70, z: 5 }), "minecraft:fire", "left where they may: the caster is known by the shot's id");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    clean();
});

test("a gone bolt that hits someone it may not hurt: the hit is cancelled and they are put out", () => {
    const a = admin("Hothead", { x: 1300, y: 65, z: 0 });
    assert.equal(cast(a, EMBERLINE, "Hothead").ok, true);
    const [s1, s2] = shotsOf(a).map(gone);
    const zombie = mob({ x: 1300, y: 65, z: 6 });
    a.__onFire = 8;
    zombie.__onFire = 8;
    assert.equal(hurtBy(s1, a), true, "never the caster: the shot is known by its id");
    assert.equal(hurtBy(s2, zombie), false, "a monster is fair game");
    onEntity(s1, a, a);
    onEntity(s2, zombie, a);
    H.runTicks(2);
    assert.equal(a.__onFire, 0, "the caster is put out");
    assert.equal(zombie.__onFire, 8, "the monster burns on: its caster is known and may hurt it");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    clean();
});

test("a gone ability arrow is still no relic bow arrow: it never sets off Skyburst", () => {
    const a = admin("Bowman", { x: 1400, y: 65, z: 0 });
    hold(a, "sg:sorc_bow"); // a tester wields every relic
    assert.equal(cast(a, [{ type: "projectile", entity: "minecraft:arrow", count: 1, speed: 2 }], "Skyshot").ok, true);
    const [arrow] = shotsOf(a);
    const target = mob({ x: 1400, y: 65, z: 8 });
    const near = mob({ x: 1401, y: 65, z: 9 });
    const hits = [];
    near.applyDamage = (amount) => (hits.push(amount), true);
    onEntity(gone(arrow), target, a);
    assert.deepEqual(hits, [], "an ability's own arrow never bursts");
    onEntity(gone(dim.spawnEntity("minecraft:arrow", { x: 1400, y: 67, z: 1 })), target, a);
    assert.equal(hits.length, 1, "the control: a bow arrow the game removed the same way does burst");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    clean();
});

test("both hit events of one gone shot in one tick find it; it is forgotten a few ticks later", () => {
    const a = admin("Twohit", { x: 1070, y: 65, z: 30 });
    assert.equal(cast(a, EMBERLINE, "Twohit").ok, true);
    const [s] = shotsOf(a);
    const id = s.id;
    assert.equal(safety.isAbilityShot?.(id), true, "known by its id while it flies");
    assert.equal(safety.shotOwnerOf?.(id), a.id, "and so is its caster");
    const zombie = mob({ x: 1070, y: 65, z: 36 });
    dim.setBlockType({ x: 1070, y: 67, z: 36 }, "minecraft:fire");
    gone(s);
    onEntity(s, zombie, a); // handled first...
    onBlock(s, { x: 1070, y: 66, z: 36 }, a); // ...and the block hit of the same tick still knows it
    assert.equal(ownerIdOf(s), a.id, "still attributed after both");
    H.runTicks(6);
    assert.equal(blockAt({ x: 1070, y: 67, z: 36 }), "minecraft:air", "the block hit, after the entity hit, put the fire out");
    assert.equal(safety.isAbilityShot(id), false, "forgotten once both had their chance");
    H.runTicks(PROJ_LIFE_TICKS + 25);
    clean();
});

await run();

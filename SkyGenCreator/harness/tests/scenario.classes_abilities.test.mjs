// Scenario tests for classes/abilities*.js (agent ABILITIES). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_abilities.test.mjs
// classes/state.js and classes/data.js are STUBBED here (a module hook below redirects the abilities
// files' "./state.js" / "./data.js" to in-memory stand-ins), so this file tests the casting code alone,
// against a stub class, whatever CORE and LORE have finished. Everything else is the real pack:
// world/regions.js (no-PvP), social/teams.js (team-mates), staff/control.js (freeze), gens.
// Covers: every active primitive and its clamp, every passive, the triggers (sigil, weapon, sneak,
// double-fire guard), cooldowns + action bar, the ability2 lock, PvP safety (no-PvP region, team-mate,
// creative, the caster), blink safety (wall, void, bottom of the world, never inside a block), wolves
// (tamed, max 2, despawn, owner leaves, a lethal hit removes instead), fx + paid cosmetic trail, the
// "ability" event. NOT covered: duels (no arena here), plot trust as allies, real engine physics of
// applyKnockback / projectile flight, fire put out by a small fireball's hit.
import assert from "node:assert/strict";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { GameMode, system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

// --- the state.js / data.js stand-ins -----------------------------------------------------------------
const stateSrc = `
const S = () => globalThis.__clsStub;
export function getClassId(p) { return S().classOf.get(p.id); }
export function getClassState(p) { return undefined; }
export function activeAbilities(p) { return S().actives.get(p.id) ?? []; }
export function passiveAbility(p) { return S().passives.get(p.id); }
export function emitClassEvent(p, type, data) { S().events.push({ id: p.id, type, data }); }
export function onClassEvent(fn) {}
export function onClassChange(fn) { S().changeFns.push(fn); }
`;
const dataSrc = `export const CLASSES = []; export function classById(id) { return globalThis.__clsStub.classes[id]; }`;
const url = (src) => "data:text/javascript," + encodeURIComponent(src);
const hookSrc = `
const STATE = ${JSON.stringify(url(stateSrc))};
const DATA = ${JSON.stringify(url(dataSrc))};
export async function resolve(specifier, context, next) {
    const parent = context.parentURL ?? "";
    if (parent.includes("/classes/abilities")) {
        if (specifier === "./state.js") return { url: STATE, shortCircuit: true };
        if (specifier === "./data.js") return { url: DATA, shortCircuit: true };
    }
    return next(specifier, context);
}`;
register(url(hookSrc));

const S = (globalThis.__clsStub = {
    classOf: new Map(),
    actives: new Map(),
    passives: new Map(),
    events: [],
    changeFns: [],
    classes: {
        tester: { id: "tester", name: "Tester", paid: false, weapon: { id: "sg:class_tester_weapon", base: "minecraft:iron_sword" } },
        archer: { id: "archer", name: "Archer", paid: false, weapon: { id: "sg:class_archer_weapon", base: "minecraft:bow" } },
        patron: { id: "patron", name: "Patron", paid: true, freeWill: true, cosmetic: { particle: "minecraft:heart_particle", trail: true }, weapon: { id: "sg:class_patron_weapon" } },
    },
});

const ab = await import("../../BP/scripts/classes/abilities.js");
const { clampStep } = await import("../../BP/scripts/classes/abilities_prims.js");
const passive = await import("../../BP/scripts/classes/abilities_passive.js");
const { setSummonClock, wolvesOf, liveShots, PROJ_LIFE_TICKS } = await import("../../BP/scripts/classes/abilities_summons.js");
const { PROJ_TAG, OWNER_PROP } = await import("../../BP/scripts/classes/abilities_safety.js");
const { createRegion, setFlag } = await import("../../BP/scripts/world/regions.js");
const teams = await import("../../BP/scripts/social/teams.js");
const { freezePlayer, unfreezePlayer } = await import("../../BP/scripts/staff/control.js");

__harness.fireStartup();
__harness.fireWorldLoad();
ab.initAbilities();
const dim = __harness.dimension();
const OW = "minecraft:overworld";

// --- helpers ------------------------------------------------------------------------------------------
async function flush() {
    for (let i = 0; i < 60; i++) await Promise.resolve();
}
function watch(e) {
    e.__calls = [];
    for (const name of ["applyDamage", "applyKnockback", "applyImpulse", "addEffect", "tryTeleport"]) {
        const orig = e[name];
        e[name] = function (...args) {
            e.__calls.push({ name, args });
            return orig.apply(this, args);
        };
    }
    return e;
}
const calls = (e, name) => e.__calls.filter((c) => c.name === name);
function mob(typeId, loc, { hostile = true, hp = 20 } = {}) {
    const e = watch(dim.spawnEntity(typeId, loc));
    const comps = {
        "minecraft:type_family": { hasTypeFamily: (f) => hostile && f === "monster" },
        "minecraft:health": { currentValue: hp, effectiveMax: hp, setCurrentValue(v) { this.currentValue = v; return true; } },
    };
    e.getComponent = (id) => comps[id];
    return e;
}
let n = 0;
function player(name, loc, cls = "tester") {
    const p = watch(__harness.addPlayer({ name: `${name}${++n}`, location: loc }));
    if (cls) S.classOf.set(p.id, cls);
    p._viewDirection = { x: 0, y: 0, z: 1 };
    return p;
}
const def = (id, steps, extra = {}) => ({ id, name: id[0].toUpperCase() + id.slice(1), kind: "active", cooldown: 20, steps, fx: { particle: "minecraft:critical_hit_emitter", sound: "mob.blaze.shoot" }, ...extra });
function give(p, ...defs) {
    S.actives.set(p.id, defs);
}
function givePassive(p, prim) {
    S.passives.set(p.id, { id: `pas_${prim.type}`, kind: "passive", passive: prim });
    passive.forgetPassive(p.id);
}
const use = (p, typeId = ab.SIGIL_ID) => __harness.fireAfter("itemUse", { source: p, itemStack: { typeId } });
function cast(p, slot = 0) {
    ab.clearCooldowns(p.id);
    return ab.useAbility(p, slot);
}
function floor(x0, x1, z0, z1, y = 64) {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) dim.setBlockType({ x, y, z }, "minecraft:stone");
}
async function makeTeam(owner, mate) {
    assert.ok(teams.createTeam(owner, `Team${n}`).ok);
    __uiHarness.respond(mate, { selection: 1 });
    assert.ok(teams.inviteToTeam(owner, mate.name).ok);
    await flush();
    assert.ok(teams.sameTeam(owner, mate), "sanity: team made");
}
function hurtBefore(ev) {
    return __harness.fireBefore("entityHurt", ev);
}
// A no-PvP zone at x 2000..2100 (the region flag plots use for "No PvP on this plot").
createRegion("cls_nopvp", OW, { x: 2000, y: -64, z: -100 }, { x: 2100, y: 319, z: 100 });
setFlag("cls_nopvp", "pvp", false);

// --- clamps -------------------------------------------------------------------------------------------
test("every step is clamped to the contract's limits; bad ones are dropped", () => {
    assert.equal(clampStep({ type: "dash", power: 9 }).power, 2.5);
    assert.equal(clampStep({ type: "dash", power: 0 }).power, 0.5);
    assert.equal(clampStep({ type: "leap", power: 5 }).power, 2);
    const aoe = clampStep({ type: "aoe_damage", radius: 50, damage: 100, knockback: 9 });
    assert.deepEqual([aoe.radius, aoe.damage, aoe.knockback], [6, 8, 2]);
    const proj = clampStep({ type: "projectile", entity: "arrow", speed: 9, count: 20, spread: 90 });
    assert.deepEqual([proj.entity, proj.speed, proj.count, proj.spread], ["minecraft:arrow", 3, 5, 30]);
    assert.equal(clampStep({ type: "projectile", entity: "minecraft:tnt", count: 1 }), undefined, "only the four projectile types");
    const self = clampStep({ type: "effect_self", effect: "speed", seconds: 99, amplifier: 9 });
    assert.deepEqual([self.seconds, self.amplifier], [20, 2]);
    assert.equal(clampStep({ type: "effect_self", effect: "poison", seconds: 5 }), undefined, "no negative effect on the caster");
    assert.equal(clampStep({ type: "effect_area", effect: "speed", target: "enemies" }), undefined, "no buff for enemies");
    assert.equal(clampStep({ type: "effect_area", effect: "wither", target: "allies" }), undefined, "no debuff for allies");
    assert.equal(clampStep({ type: "effect_area", effect: "slowness", target: "enemies", radius: 30 }).radius, 6);
    assert.equal(clampStep({ type: "heal", amount: 50 }).amount, 10);
    assert.equal(clampStep({ type: "blink", distance: 40 }).distance, 12);
    assert.equal(clampStep({ type: "pull", radius: 40, power: 9 }).radius, 6);
    assert.equal(clampStep({ type: "summon_wolf", count: 7, seconds: 999 }).count, 2);
    assert.equal(clampStep({ type: "nuke" }), undefined);
    assert.equal(passive.clampPassive({ type: "lifesteal", percent: 80 }).percent, 15);
    assert.equal(passive.clampPassive({ type: "gen_bonus", percent: 80 }).percent, 10);
    assert.equal(passive.clampPassive({ type: "on_hit_effect", effect: "slowness", chance: 25 }).chance, 0.25);
    assert.equal(passive.clampPassive({ type: "low_hp_effect", effect: "poison", below: 8 }), undefined);
});

// --- triggers, cooldowns, the lock, the event ---------------------------------------------------------
test("sigil and class weapon cast #1, sneak casts #2 only once unlocked; one press = one cast", () => {
    const p = player("Caster", { x: 0, y: 65, z: 0 });
    give(p, def("bulwark", [{ type: "effect_self", effect: "resistance", seconds: 5 }]));
    use(p, "minecraft:stick");
    assert.equal(S.events.length, 0, "any other item does nothing");
    use(p);
    assert.equal(calls(p, "addEffect").length, 1, "the sigil cast active #1");
    assert.deepEqual(S.events.at(-1), { id: p.id, type: "ability", data: { id: "bulwark" } });
    assert.match(p.hud.actionBar, /Bulwark .*20s/);
    ab.clearCooldowns(p.id);
    use(p, "sg:class_tester_weapon");
    assert.equal(calls(p, "addEffect").length, 1, "a second use inside the double-fire window is ignored");
    __harness.runTicks(11);
    __harness.fireAfter("playerInteractWithBlock", { player: p, isFirstEvent: true, beforeItemStack: { typeId: "sg:class_tester_weapon" }, block: dim.getBlock({ x: 0, y: 64, z: 1 }) });
    assert.equal(calls(p, "addEffect").length, 2, "the class weapon on a block casts too");
    __harness.runTicks(11);
    p.isSneaking = true;
    use(p);
    assert.match(p.hud.actionBar, /Ability 2 unlocks after/, "the ability2 lock");
    assert.equal(S.events.length, 2);
    give(p, def("bulwark", [{ type: "effect_self", effect: "resistance", seconds: 5 }]), def("roar", [{ type: "heal", amount: 2 }]));
    __harness.runTicks(11);
    use(p);
    assert.equal(S.events.at(-1).data.id, "roar", "sneak + use = active #2 once unlocked");
    p.isSneaking = false;
    const outsider = player("Classless", { x: 5, y: 65, z: 0 }, null);
    give(outsider, def("bulwark", [{ type: "heal", amount: 2 }]));
    use(outsider);
    assert.equal(S.events.filter((e) => e.id === outsider.id).length, 0, "no class, no casting");
    const archer = player("Archer", { x: 10, y: 65, z: 0 }, "archer");
    give(archer, def("volley", [{ type: "heal", amount: 2 }]));
    use(archer, "sg:class_archer_weapon");
    assert.equal(S.events.filter((e) => e.id === archer.id).length, 0, "a bow weapon shoots, it does not cast");
    use(p, "sg:class_archer_weapon");
    __harness.runTicks(11);
    use(archer);
    assert.equal(S.events.filter((e) => e.id === archer.id).length, 1, "...the sigil does");
    assert.equal(__harness.getExceptions().length, 0, String(__harness.getExceptions()[0]));
});

test("cooldowns: refused with 'Name Ns', a 'ready' line when it is back, and no event on refusal", () => {
    const p = player("Cooler", { x: 100, y: 65, z: 0 });
    give(p, def("bulwark", [{ type: "heal", amount: 2 }], { cooldown: 3 }));
    assert.equal(ab.useAbility(p, 0).ok, true);
    const events = S.events.length;
    __harness.runTicks(11);
    const again = ab.useAbility(p, 0);
    assert.equal(again.reason, "cooldown");
    assert.match(p.hud.actionBar, /Bulwark §f\d+s/);
    assert.ok(ab.cooldownLeft(p, "bulwark") > 0 && ab.cooldownLeft(p, "bulwark") <= 3);
    assert.equal(S.events.length, events, "a refused cast is not an 'ability' event");
    __harness.runTicks(60);
    assert.match(p.hud.actionBar, /Bulwark ready/);
    assert.equal(ab.useAbility(p, 0).ok, true);
});

test("spectators and frozen players cannot cast", () => {
    const p = player("Frozen", { x: 200, y: 65, z: 0 });
    const staff = player("Staffer", { x: 205, y: 65, z: 0 });
    give(p, def("bulwark", [{ type: "heal", amount: 2 }]));
    freezePlayer(p, staff);
    assert.equal(cast(p).ok, false);
    assert.match(p.hud.actionBar, /frozen/);
    unfreezePlayer(p.id, staff.name);
    p.setGameMode(GameMode.Spectator);
    __harness.runTicks(11);
    assert.equal(cast(p).ok, false);
    p.setGameMode(GameMode.Survival);
    assert.equal(cast(p).ok, true);
});

test("fx: the particle and sound play; a paid class leaves its cosmetic trail", () => {
    const seen = [];
    const [part, snd] = [dim.spawnParticle, dim.playSound];
    dim.spawnParticle = (id) => seen.push(id);
    dim.playSound = (id) => seen.push(id);
    try {
        const p = player("Patron", { x: 300, y: 65, z: 0 }, "patron");
        give(p, def("bulwark", [{ type: "heal", amount: 2 }]));
        cast(p);
        __harness.runTicks(20);
        assert.ok(seen.includes("minecraft:critical_hit_emitter") && seen.includes("mob.blaze.shoot"));
        assert.ok(seen.filter((id) => id === "minecraft:heart_particle").length >= 5, "the trail follows for a second");
        const free = player("Free", { x: 310, y: 65, z: 0 });
        give(free, def("bulwark", [{ type: "heal", amount: 2 }]));
        const before = seen.filter((id) => id === "minecraft:heart_particle").length;
        cast(free);
        __harness.runTicks(20);
        assert.equal(seen.filter((id) => id === "minecraft:heart_particle").length, before, "free classes have no trail");
    } finally {
        dim.spawnParticle = part;
        dim.playSound = snd;
    }
});

// --- movement -----------------------------------------------------------------------------------------
test("dash and leap push the caster where they look", () => {
    const p = player("Mover", { x: 400, y: 65, z: 0 });
    p._viewDirection = { x: 1, y: -0.3, z: 0 };
    give(p, def("dash", [{ type: "dash", power: 2 }]), def("leap", [{ type: "leap", power: 1 }]));
    cast(p, 0);
    const [h, v] = calls(p, "applyKnockback")[0].args;
    assert.ok(Math.abs(h.x - 2) < 1e-9 && Math.abs(h.z) < 1e-9 && v < 0.3, "flat, forward, full power");
    cast(p, 1);
    const [h2, v2] = calls(p, "applyKnockback")[1].args;
    assert.ok(h2.x > 0 && v2 > 0.5, "up and forward");
    const fall = hurtBefore({ hurtEntity: p, damage: 6, damageSource: { cause: "fall" } });
    assert.equal(fall.cancel, true, "a leap's landing does not hurt");
    assert.equal(hurtBefore({ hurtEntity: p, damage: 6, damageSource: { cause: "fall" } }).cancel, false, "only that landing");
});

test("blink: lands on the floor ahead, stops before a wall, never over the void or inside a block", () => {
    floor(499, 501, 99, 125);
    const p = player("Blinker", { x: 500.5, y: 65, z: 100.5 });
    give(p, def("blink", [{ type: "blink", distance: 8 }]));
    assert.equal(cast(p).ok, true);
    assert.deepEqual(p.location, { x: 500.5, y: 65, z: 108.5 });
    for (let y = 65; y <= 67; y++) dim.setBlockType({ x: 500, y, z: 112 }, "minecraft:stone");
    assert.equal(cast(p).ok, true);
    assert.equal(p.location.z, 111.5, "stopped in front of the wall");
    dim.setBlockType({ x: 500, y: 65, z: 115 }, "minecraft:stone"); // a one-high step
    p.teleport({ x: 500.5, y: 65, z: 113.5 });
    assert.equal(cast(p).ok, true);
    const at = p.location;
    assert.ok(dim.getBlock({ x: 500, y: at.y, z: Math.floor(at.z) }).isAir && dim.getBlock({ x: 500, y: at.y + 1, z: Math.floor(at.z) }).isAir, "never inside a block");
    assert.ok(!dim.getBlock({ x: 500, y: at.y - 1, z: Math.floor(at.z) }).isAir, "always on ground");
    // The void: nothing under the aimed spot.
    const v = player("Voider", { x: 560.5, y: 65, z: 100.5 });
    dim.setBlockType({ x: 560, y: 64, z: 100 }, "minecraft:stone");
    give(v, def("blink", [{ type: "blink", distance: 12 }]));
    const res = cast(v);
    assert.equal(res.ok, false);
    assert.match(res.reason, /No safe spot/);
    assert.deepEqual(v.location, { x: 560.5, y: 65, z: 100.5 });
    assert.equal(ab.cooldownLeft(v, "blink"), 0, "a failed blink costs no cooldown");
    // The bottom of the world.
    const b = player("Bottom", { x: 580.5, y: -63, z: 100.5 });
    give(b, def("blink", [{ type: "blink", distance: 12 }]));
    assert.equal(cast(b).ok, false);
});

// --- damage and safety --------------------------------------------------------------------------------
test("aoe_damage: hostile mobs and PvP-fair players only - never a cow, the caster, a team-mate or a creative player", async () => {
    const p = player("Smasher", { x: 600, y: 65, z: 0 });
    const zombie = mob("minecraft:zombie", { x: 603, y: 65, z: 0 });
    const far = mob("minecraft:zombie", { x: 620, y: 65, z: 0 });
    const cow = mob("minecraft:cow", { x: 601, y: 65, z: 2 }, { hostile: false });
    const foe = player("Foe", { x: 598, y: 65, z: 0 });
    const mate = player("Mate", { x: 600, y: 65, z: 3 });
    const builder = player("Builder", { x: 599, y: 65, z: -2 });
    builder.setGameMode(GameMode.Creative);
    await makeTeam(p, mate);
    give(p, def("smash", [{ type: "aoe_damage", radius: 5, damage: 20, knockback: 1 }]));
    assert.equal(cast(p).ok, true);
    const [amount, opts] = calls(zombie, "applyDamage")[0].args;
    assert.equal(amount, 8, "damage clamped to 8");
    assert.equal(opts.damagingEntity, p);
    assert.equal(calls(zombie, "applyKnockback").length, 1);
    assert.equal(calls(foe, "applyDamage").length, 1, "PvP is on out here");
    for (const safe of [far, cow, mate, builder, p]) assert.equal(calls(safe, "applyDamage").length, 0, safe.typeId);
});

test("no-PvP region: no damage, pull or debuff on players; mobs still fair game", () => {
    const p = player("Brawler", { x: 2050, y: 65, z: 0 });
    const victim = player("Visitor", { x: 2052, y: 65, z: 0 });
    const zombie = mob("minecraft:zombie", { x: 2048, y: 65, z: 0 });
    give(p, def("smash", [{ type: "aoe_damage", radius: 5, damage: 4 }, { type: "pull", radius: 5, power: 1 }, { type: "effect_area", effect: "slowness", target: "enemies", seconds: 5, radius: 5 }]));
    assert.equal(cast(p).ok, true);
    assert.equal(victim.__calls.length, 0, "the player in the no-PvP zone was not touched at all");
    assert.equal(calls(zombie, "applyDamage").length, 1);
    assert.equal(calls(zombie, "addEffect")[0].args[0], "slowness");
    // Standing just outside, hitting in: the attacker's spot counts too (world/combat.js pvpOff).
    const outside = player("Outsider", { x: 1998, y: 65, z: 0 });
    const inside = player("Insider", { x: 2001, y: 65, z: 0 });
    give(outside, def("smash", [{ type: "aoe_damage", radius: 5, damage: 4 }]));
    cast(outside);
    assert.equal(calls(inside, "applyDamage").length, 0);
});

test("pull draws enemies in; projectiles are tagged, owned, shot and tidied away", () => {
    const p = player("Puller", { x: 700, y: 65, z: 0 });
    const zombie = mob("minecraft:zombie", { x: 705, y: 65, z: 0 });
    give(p, def("pull", [{ type: "pull", radius: 6, power: 1 }]), def("volley", [{ type: "projectile", entity: "minecraft:arrow", count: 3, speed: 2, spread: 10 }]));
    cast(p, 0);
    const [h] = calls(zombie, "applyKnockback")[0].args;
    assert.ok(h.x < 0, "towards the caster");
    const shot = [];
    const spawn = dim.spawnEntity;
    dim.spawnEntity = function (typeId, loc) {
        const e = spawn.call(this, typeId, loc);
        const comp = { owner: undefined, shoot: (v, o) => shot.push({ e, v, o }) };
        e.getComponent = (id) => (id === "minecraft:projectile" ? comp : undefined);
        e.__proj = comp;
        return e;
    };
    try {
        cast(p, 1);
    } finally {
        dim.spawnEntity = spawn;
    }
    assert.equal(shot.length, 3);
    for (const s of shot) {
        assert.equal(s.e.typeId, "minecraft:arrow");
        assert.ok(s.e.hasTag(PROJ_TAG) && s.e.getDynamicProperty(OWNER_PROP) === p.id && s.e.__proj.owner === p);
        assert.ok(Math.abs(Math.hypot(s.v.x, s.v.y, s.v.z) - 2) < 1e-9);
    }
    assert.notDeepEqual(shot[0].v, shot[2].v, "spread fans them out");
    // An ability arrow only lands where the caster's sword could.
    const arrowAt = (target) => hurtBefore({ hurtEntity: target, damage: 4, damageSource: { cause: "projectile", damagingEntity: p, damagingProjectile: shot[0].e } }).cancel;
    assert.equal(arrowAt(p), true, "never the caster");
    assert.equal(arrowAt(player("Target", { x: 702, y: 65, z: 5 })), false, "a player where PvP is on");
    assert.equal(arrowAt(player("Sheltered", { x: 2060, y: 65, z: 0 })), true, "a player in the no-PvP zone");
    assert.equal(arrowAt(mob("minecraft:pig", { x: 703, y: 65, z: 5 }, { hostile: false })), true, "a pig");
    assert.equal(arrowAt(zombie), false, "a zombie");
    __harness.runTicks(PROJ_LIFE_TICKS + 25);
    assert.equal(liveShots().length, 0, "gone after their lifetime (no free arrows)");
});

test("effect_self, effect_area (allies / enemies) and heal", async () => {
    const p = player("Chanter", { x: 800, y: 65, z: 0 });
    const mate = player("Choir", { x: 802, y: 65, z: 0 });
    const foe = player("Heckler", { x: 798, y: 65, z: 0 });
    const zombie = mob("minecraft:zombie", { x: 800, y: 65, z: 3 });
    await makeTeam(p, mate);
    give(p, def("hymn", [{ type: "effect_self", effect: "strength", seconds: 30, amplifier: 5 }, { type: "effect_area", effect: "speed", target: "allies", seconds: 10, radius: 5 }]), def("hex", [{ type: "effect_area", effect: "weakness", target: "enemies", seconds: 4, radius: 5 }, { type: "heal", amount: 40 }]));
    cast(p, 0);
    const self = calls(p, "addEffect").map((c) => [c.args[0], c.args[1], c.args[2].amplifier]);
    assert.deepEqual(self[0], ["strength", 400, 2], "20 s, amplifier 2 at most");
    assert.ok(self.some(([e]) => e === "speed"), "the caster is an ally too");
    assert.equal(calls(mate, "addEffect")[0].args[0], "speed");
    assert.equal(calls(foe, "addEffect").length + calls(zombie, "addEffect").length, 0, "no buffs for enemies");
    p._health.current = 6;
    cast(p, 1);
    assert.equal(p._health.current, 16, "heal clamped to 10");
    assert.equal(calls(foe, "addEffect")[0].args[0], "weakness");
    assert.equal(calls(zombie, "addEffect")[0].args[0], "weakness");
    assert.equal(calls(mate, "addEffect").length, 1, "no debuff for a team-mate");
});

test("mark: the looked-at enemy's next hit deals +50%, once; a team-mate cannot be marked", async () => {
    const p = player("Hunter", { x: 900, y: 65, z: 0 });
    const zombie = mob("minecraft:zombie", { x: 900, y: 65, z: 8 });
    const mate = player("Spotter", { x: 900, y: 65, z: 4 });
    await makeTeam(p, mate);
    give(p, def("mark", [{ type: "mark", seconds: 8 }]));
    p.getEntitiesFromViewDirection = () => [{ entity: mate, distance: 4 }, { entity: zombie, distance: 8 }];
    assert.equal(cast(p).ok, true);
    const hit = (target) => hurtBefore({ hurtEntity: target, damage: 4, damageSource: { cause: "entityAttack", damagingEntity: p } });
    assert.equal(hit(mate).damage, 4, "the team-mate in front was skipped");
    assert.equal(hit(zombie).damage, 6);
    assert.equal(hit(zombie).damage, 4, "only the next hit");
    p.getEntitiesFromViewDirection = () => [{ entity: mate, distance: 4 }];
    const res = cast(p);
    assert.equal(res.ok, false);
    assert.match(res.reason, /No enemy/);
});

test("summon_wolf: tamed, at most two, gone on time or when the owner leaves; never dies, never bites a friend", async () => {
    const spawn = dim.spawnEntity;
    dim.spawnEntity = function (typeId, loc) {
        const e = spawn.call(this, typeId, loc);
        if (typeId !== "minecraft:wolf") return e;
        const comps = {
            "minecraft:tameable": { tame(pl) { this.tamedToPlayerId = pl.id; return true; } },
            "minecraft:health": { currentValue: 8, effectiveMax: 8 },
        };
        e.getComponent = (id) => comps[id];
        return e;
    };
    let now = 1_000_000;
    setSummonClock(() => now);
    try {
        const p = player("Packleader", { x: 1100, y: 65, z: 0 });
        const mate = player("Packmate", { x: 1102, y: 65, z: 0 });
        const zombie = mob("minecraft:zombie", { x: 1104, y: 65, z: 0 });
        await makeTeam(p, mate);
        give(p, def("pack", [{ type: "summon_wolf", count: 5, seconds: 10 }]));
        assert.equal(cast(p).ok, true);
        let wolves = wolvesOf(p);
        assert.equal(wolves.length, 2, "count clamped to 2");
        assert.ok(wolves.every((w) => w.getComponent("minecraft:tameable").tamedToPlayerId === p.id));
        cast(p);
        assert.equal(wolvesOf(p).length, 2, "a new summon replaces, never adds past two");
        wolves = wolvesOf(p);
        const bite = (target) => hurtBefore({ hurtEntity: target, damage: 3, damageSource: { cause: "entityAttack", damagingEntity: wolves[0] } });
        assert.equal(bite(mate).cancel, true, "never a team-mate");
        assert.equal(bite(zombie).cancel, false, "monsters are fair game");
        const lethal = hurtBefore({ hurtEntity: wolves[1], damage: 20, damageSource: { cause: "entityAttack", damagingEntity: zombie } });
        assert.equal(lethal.cancel, true, "a hit that would kill is cancelled...");
        __harness.runTicks(1);
        assert.equal(wolves[1].isValid, false, "...and the wolf removed instead (no death, no loot)");
        now += 11_000;
        __harness.runTicks(21);
        assert.equal(wolves[0].isValid, false, "despawned after its seconds");
        now = 2_000_000;
        cast(p);
        const more = wolvesOf(p);
        assert.equal(more.length, 2);
        __harness.removePlayer(p);
        __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
        __harness.runTicks(2);
        assert.ok(more.every((w) => !w.isValid), "the owner left: the wolves go");
    } finally {
        dim.spawnEntity = spawn;
        setSummonClock();
    }
});

// --- passives -----------------------------------------------------------------------------------------
test("passives: on-hit effect, lifesteal, fall immunity, low-HP effect, sneak invisibility, gen bonus", () => {
    passive.setPassiveRandom(() => 0);
    try {
        const p = player("Passive", { x: 1300, y: 65, z: 0 });
        const zombie = mob("minecraft:zombie", { x: 1302, y: 65, z: 0 });
        const melee = (damage, cause = "entityAttack") => __harness.fireAfter("entityHurt", { hurtEntity: zombie, damage, damageSource: { cause, damagingEntity: p } });

        givePassive(p, { type: "on_hit_effect", effect: "slowness", seconds: 4, amplifier: 1, chance: 0.25 });
        melee(3, "magic");
        assert.equal(calls(zombie, "addEffect").length, 0, "ability damage never procs a passive");
        melee(3);
        assert.deepEqual(calls(zombie, "addEffect")[0].args.slice(0, 2), ["slowness", 80]);

        givePassive(p, { type: "lifesteal", percent: 40 });
        p._health.current = 10;
        melee(10);
        assert.equal(p._health.current, 11.5, "15% at most");

        const fallHit = () => hurtBefore({ hurtEntity: p, damage: 5, damageSource: { cause: "fall" } });
        assert.equal(fallHit().cancel, false);
        givePassive(p, { type: "fall_immunity" });
        assert.equal(fallHit().cancel, true);

        givePassive(p, { type: "low_hp_effect", below: 8, effect: "regeneration", amplifier: 1 });
        p._health.current = 12;
        __harness.runTicks(20);
        assert.ok(!calls(p, "addEffect").some((c) => c.args[0] === "regeneration"), "not while healthy");
        p._health.current = 5;
        __harness.fireAfter("entityHurt", { hurtEntity: p, damage: 2, damageSource: { cause: "entityAttack", damagingEntity: zombie } });
        assert.ok(calls(p, "addEffect").some((c) => c.args[0] === "regeneration" && c.args[2].amplifier === 1));

        givePassive(p, { type: "sneak_invis" });
        p.isSneaking = true;
        __harness.runTicks(6);
        assert.ok(calls(p, "addEffect").some((c) => c.args[0] === "invisibility"));
        p.isSneaking = false;

        givePassive(p, { type: "gen_bonus", percent: 50 });
        const stack = { typeId: "minecraft:iron_ingot", clone() { return { ...this }; } };
        assert.equal(passive.genBonus(p, [stack]).length, 2, "a hit copies every drop");
        passive.setPassiveRandom(() => 0.2);
        assert.equal(passive.genBonus(p, [stack]).length, 1, "10% at most");

        const frozenBy = player("Warden", { x: 1310, y: 65, z: 0 });
        givePassive(p, { type: "fall_immunity" });
        freezePlayer(p, frozenBy);
        passive.forgetPassive(p.id);
        assert.equal(passive.passiveOf(p), undefined, "no passive while frozen by staff");
        unfreezePlayer(p.id, frozenBy.name);
    } finally {
        passive.setPassiveRandom();
    }
    assert.equal(__harness.getExceptions().length, 0, String(__harness.getExceptions()[0]));
});

await run();

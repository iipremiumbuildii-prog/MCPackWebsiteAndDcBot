// Classes, RUNEFLAME CIRCLE (the Runeflame Staff's spell, Cinderscribe, data_free.js): 4 damage within
// 4 blocks, 7 s of fire and 3 s of slowness on the enemies hit, and a `linger` (CLASSES_CONTRACT.md
// "Gear", abilities_prims.js startLinger): the ring stays where it was cast and hurts the enemies
// canHarm allows inside it twice more, 2 damage every 2 s - damage only (no fire, slowness, knockback,
// event or cooldown, nothing casts again), ending early when the caster leaves or changes dimension.
// Its particle (RP/particles/km_rune_circle.json) shows for 6 s, past the last pulse. The staff's other
// rules (rungs, cooldowns, testers, pages): scenario.classes_staffspells. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_runeflame.test.mjs
// NOT covered: how the engine draws the particle, how long it really keeps an entity burning.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { EntityDamageCause, GameMode, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

// QUESTS' files are stubbed (they have their own tests), as in scenario.classes_staffspells.
const HOOK = `
const STUB = "export function initClassQuests() {} export function openClassQuests(p, back) { return back?.(); } export function openClassBounties(p, back) { return back?.(); }";
export async function resolve(spec, ctx, next) {
    if (spec === "./quests.js" && ctx.parentURL && ctx.parentURL.includes("/BP/scripts/classes/")) {
        return { url: "data:text/javascript," + encodeURIComponent(STUB), shortCircuit: true };
    }
    return next(spec, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(HOOK)}`, import.meta.url);

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
await import("../../BP/scripts/classes/index.js");
const S = "../../BP/scripts/";
const state = await import(`${S}classes/state.js`);
const { cooldownLeft } = await import(`${S}classes/abilities.js`);
const { clampLinger } = await import(`${S}classes/abilities_prims.js`);
const { gearSpellOf } = await import(`${S}classes/gear_pieces.js`);
const { classById } = await import(`${S}classes/data.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const dim = H.dimension();
const STAFF2 = "sg:km_staff2"; // the Runeflame Staff
const CIRCLE = "cinderscribe_runeflame_circle";
const UPDRAFT = "cinderscribe_updraft";
const circle = gearSpellOf(classById("cinderscribe"), STAFF2);
const events = [];
state.onClassEvent((player, type, data) => events.push({ name: player.name, type, data }));

// --- helpers ------------------------------------------------------------------------------------------
function clean() {
    assert.equal(ui.takeUnansweredFailure(), null, "every form must be answered");
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], "exceptions");
    ui.clear();
}
function watch(e) {
    e.__calls = [];
    for (const name of ["applyDamage", "addEffect", "setOnFire", "applyKnockback"]) {
        const orig = e[name];
        e[name] = function (...args) {
            e.__calls.push({ name, args });
            return orig.apply(this, args);
        };
    }
    return e;
}
const calls = (e, name) => e.__calls.filter((c) => c.name === name);
const hits = (e) => calls(e, "applyDamage").map((c) => c.args[0]);
let n = 0;
function join(name, { classId, tags = [], loc }) {
    const p = watch(H.addPlayer({ name: `${name}${++n}`, location: loc }));
    for (const t of tags) p.addTag(t);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    p._viewDirection = { x: 0, y: 0, z: 1 };
    return p;
}
/** A Cinderscribe at class level 30 with Act I done: the Runeflame Staff casts, sneak casts Updraft Rune. */
function scribe(name, loc) {
    const p = join(name, { classId: "cinderscribe", loc });
    state.unlock(p, "ability2");
    state.addClassXp(p, state.xpForLevel(30) - state.getClassState(p).xp);
    return p;
}
function mob(loc, { hostile = true } = {}) {
    const e = watch(dim.spawnEntity(hostile ? "minecraft:zombie" : "minecraft:cow", loc));
    const health = { currentValue: 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = v; return true; } };
    const comps = { "minecraft:type_family": { hasTypeFamily: (f) => hostile && f === "monster" }, "minecraft:health": health };
    e.getComponent = (id) => comps[id];
    return e;
}
/** Use `typeId` (after the 11-tick use gap); the ids of the "ability" class events it caused. */
function use(p, typeId, { sneak = false } = {}) {
    H.runTicks(11);
    p.isSneaking = sneak;
    const before = events.length;
    H.fireAfter("itemUse", { source: p, itemStack: { typeId } });
    p.isSneaking = false;
    return events.slice(before).filter((e) => e.name === p.name && e.type === "ability").map((e) => e.data?.id);
}

// --- data -----------------------------------------------------------------------------------------------
test("data: 7 s of fire, and a ring that lingers - 2 pulses of 2 damage, 2 s apart, radius 4 - and the text says so", () => {
    const [hit, slow] = circle.steps;
    assert.deepEqual(hit, { type: "aoe_damage", radius: 4, damage: 4, knockback: 0.6, fire: 7 });
    assert.deepEqual(slow, { type: "effect_area", effect: "slowness", seconds: 3, amplifier: 0, radius: 4, target: "enemies" });
    assert.deepEqual(circle.linger, { pulses: 2, every: 2, damage: 2, radius: 4 });
    assert.deepEqual(clampLinger(circle.linger), circle.linger, "inside the contract's limits, unchanged");
    assert.ok(circle.linger.damage < hit.damage, "the pulses are weaker than the cast");
    assert.equal(circle.linger.radius, hit.radius, "the same ring");
    assert.equal(circle.cooldown, 25, "the same cooldown");
    const times = { 1: "once more", 2: "twice more", 3: "three times more" }[circle.linger.pulses];
    for (const part of [`${hit.damage} damage within ${hit.radius} blocks`, `catch fire for ${hit.fire}s`, `slowed for ${slow.seconds}s`, times, `${circle.linger.damage} damage every ${circle.linger.every}s`]) {
        assert.ok(circle.desc.includes(part), `the text says "${part}": ${circle.desc}`);
    }
});

test("clampLinger: the contract's limits; none without damage", () => {
    for (const bad of [undefined, null, "yes", {}, { pulses: 2, every: 2, damage: 0 }, { pulses: 2, damage: "hot" }]) assert.equal(clampLinger(bad), undefined, JSON.stringify(bad));
    assert.deepEqual(clampLinger({ pulses: 9, every: 0.1, damage: 20, radius: 40 }), { pulses: 3, every: 1, damage: 4, radius: 6 });
    assert.deepEqual(clampLinger({ pulses: 1.6, every: 9, damage: 1 }), { pulses: 2, every: 3, damage: 1, radius: 4 });
});

test("the ring particle shows for 6 s: faded in within half a second, still solid a second after the last pulse", () => {
    const eff = JSON.parse(readFileSync(new URL("../../RP/particles/km_rune_circle.json", import.meta.url), "utf8")).particle_effect;
    assert.equal(eff.description.identifier, circle.fx.particle);
    const c = eff.components;
    const life = c["minecraft:particle_lifetime_expression"].max_lifetime;
    assert.equal(life, 6);
    assert.ok(c["minecraft:emitter_lifetime_once"] && !c["minecraft:emitter_lifetime_looping"], "spawned once from script");
    const tint = c["minecraft:particle_appearance_tinting"].color;
    assert.equal(tint.interpolant, "v.particle_age / v.particle_lifetime", "gradient keys are fractions of its life");
    const solid = Object.entries(tint.gradient).filter(([, col]) => /^#FF/i.test(col)).map(([t]) => Number(t) * life);
    const last = circle.linger.pulses * circle.linger.every;
    assert.ok(Math.min(...solid) <= 0.5, `solid from ${Math.min(...solid)} s`);
    assert.ok(Math.max(...solid) >= last + 1, `solid until ${Math.max(...solid)} s; the last pulse is at ${last} s`);
});

// --- the linger in play ---------------------------------------------------------------------------------
test("the ring stays where it was cast and hurts the enemies inside it twice more, 2 s apart - damage only", () => {
    const p = scribe("Ringer", { x: 1000, y: 65, z: 0 });
    const zombie = mob({ x: 1002, y: 65, z: 0 });
    const cow = mob({ x: 1000, y: 65, z: 2 }, { hostile: false });
    // a builder (tag): the Anti-Cheat Creative Lock puts a plain player in creative back in survival
    const builder = join("Builder", { loc: { x: 998, y: 65, z: 0 }, tags: ["sgbuilder"] });
    builder.setGameMode(GameMode.Creative);
    const far = mob({ x: 1010, y: 65, z: 0 });
    assert.deepEqual(use(p, STAFF2), [CIRCLE]);
    assert.deepEqual(hits(zombie), [4], "the cast: 4 damage");
    assert.equal(zombie.__onFire, 7, "burning for 7 s");
    const late = mob({ x: 1000, y: 65, z: -3 }); // walks into the ring after the cast
    p.teleport({ x: 1100, y: 65, z: 0 }); // the caster walks away: the ring stays
    const nearNow = mob({ x: 1101, y: 65, z: 0 });
    const before = events.length;
    assert.deepEqual(use(p, STAFF2), [], "cooling down: no second ring");
    H.runTicks(28); // 39 ticks after the cast
    assert.deepEqual(hits(zombie), [4], "nothing before 2 s");
    H.runTicks(1);
    assert.deepEqual(hits(zombie), [4, 2], "2 s: the first pulse, 2 damage");
    const pulse = calls(zombie, "applyDamage")[1].args[1];
    assert.equal(pulse.cause, EntityDamageCause.magic, "magic, as the cast: no on-hit passive fires");
    assert.equal(pulse.damagingEntity, p, "credited to the caster");
    assert.deepEqual(hits(late), [2], "an enemy that walked into the ring is hurt too");
    H.runTicks(39);
    assert.deepEqual(hits(zombie), [4, 2], "nothing between the pulses");
    H.runTicks(1);
    assert.deepEqual(hits(zombie), [4, 2, 2], "4 s: the second pulse");
    H.runTicks(200);
    assert.deepEqual(hits(zombie), [4, 2, 2], "and no more");
    assert.deepEqual(hits(late), [2, 2]);
    assert.equal(calls(zombie, "setOnFire").length, 1, "a pulse sets nothing on fire again");
    assert.equal(calls(zombie, "addEffect").length, 1, "nor slows");
    assert.equal(calls(zombie, "applyKnockback").length, 1, "nor pushes");
    for (const [e, what] of [[cow, "a cow"], [builder, "a creative player"], [p, "the caster"], [far, "a zombie outside the ring"], [nearNow, "a zombie by the caster, away from the ring"]]) {
        assert.deepEqual(hits(e), [], `${what}: never hurt`);
    }
    assert.equal(events.length, before, "no pulse is a cast: no quest credit");
    assert.equal(cooldownLeft(p, CIRCLE), 25 - 14, "the same cooldown, counting from the cast (14 s ago)");
    clean();
});

test("the ring ends when its caster leaves or goes to another dimension", () => {
    const gone = scribe("Leaver", { x: 1200, y: 65, z: 0 });
    const z1 = mob({ x: 1202, y: 65, z: 0 });
    assert.deepEqual(use(gone, STAFF2), [CIRCLE]);
    H.removePlayer(gone);
    const away = scribe("Traveller", { x: 1300, y: 65, z: 0 });
    const z2 = mob({ x: 1302, y: 65, z: 0 });
    assert.deepEqual(use(away, STAFF2), [CIRCLE]);
    away.teleport({ x: 0, y: 70, z: 0 }, { dimension: H.dimension("minecraft:nether") });
    H.runTicks(120);
    assert.deepEqual(hits(z1), [4], "the caster left: no pulses");
    assert.deepEqual(hits(z2), [4], "the caster is in the Nether: no pulses");
    clean();
});

test("only the staff's spell lingers: sneak + use (Updraft Rune) does not; a tester's Runeflame Circle does", () => {
    const p = scribe("Sneaker", { x: 1400, y: 65, z: 0 });
    const z = mob({ x: 1402, y: 65, z: 0 });
    assert.deepEqual(use(p, STAFF2, { sneak: true }), [UPDRAFT]);
    const once = hits(z).length;
    assert.equal(once, 1, "the Updraft hits");
    H.runTicks(120);
    assert.equal(hits(z).length, once, "and nothing after it");
    const admin = join("RingAdmin", { tags: ["rank:Admin"], loc: { x: 1500, y: 65, z: 0 } });
    const z2 = mob({ x: 1502, y: 65, z: 0 });
    assert.deepEqual(use(admin, STAFF2), [], "a tester: no quest credit");
    assert.ok(cooldownLeft(admin, CIRCLE) > 0, "but Runeflame Circle was cast");
    H.runTicks(120);
    assert.deepEqual(hits(z2), [4, 2, 2], "with its ring");
    clean();
});

await run();

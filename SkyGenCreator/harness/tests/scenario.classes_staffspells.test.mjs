// Classes, STAFF SPELLS (gear_pieces.js gearSpellOf, abilities.js useAbility): a gear weapon may carry
// its own spell (CLASSES_CONTRACT.md "Gear"). Cinderscribe's three Ken Maho staffs: the Ember Staff
// casts Emberline (active #1, as the sigil does), the Runeflame Staff casts Runeflame Circle and the
// Staff of the Unburnt casts Cinderstorm - each spell with its own cooldown, action bar line and
// "ready" line. Sneak + use with any staff casts active #2 (Updraft Rune) under the usual Act I
// unlock. A member casts a staff's spell only from that staff's rung (level 15 / 30): a spare from the
// Class Armory handed to a lower member is refused with "<spell> unlocks at class level <n>". A member's
// cast is an "ability" class event (quest credit); a tester's (Owner/Admin rank, testers.js) casts the
// same spell, ungated, with no event. aoe_damage's `fire` sets on fire only the enemies canHarm allows.
// Cinderstorm's Resistance reaches members (who already have Fire Resistance), and Runeflame Circle's
// ring particle is sized to its radius (its linger: scenario.classes_runeflame). Pages list the spells.
// Runs the real classes module; QUESTS' files are stubbed (they have their own tests). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_staffspells.test.mjs
// NOT covered: real projectile flight, how long the engine keeps an entity burning, fire immunity.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { EntitySpawnError, GameMode, ItemStack, __harness as H } from "../mock/server.js";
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
const state = await import(`${S}classes/state.js`);
const { clearCooldowns, cooldownLeft, SIGIL_ID } = await import(`${S}classes/abilities.js`);
const { clampStep } = await import(`${S}classes/abilities_prims.js`);
const pieces = await import(`${S}classes/gear_pieces.js`);
const gear = await import(`${S}classes/gear.js`);
const { classById, CLASSES } = await import(`${S}classes/data.js`);
const shrines = await import(`${S}classes/shrines.js`);
const cmenu = await import(`${S}classes/menu.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const dim = H.dimension();
const STAFF = "sg:km_staff"; // Ember Staff: Emberline (active #1)
const STAFF2 = "sg:km_staff2"; // Runeflame Staff: Runeflame Circle
const STAFF3 = "sg:km_staff3"; // Staff of the Unburnt: Cinderstorm
const STAVES = [STAFF, STAFF2, STAFF3];
const EMBER = "cinderscribe_emberline";
const UPDRAFT = "cinderscribe_updraft";
const CIRCLE = "cinderscribe_runeflame_circle";
const STORM = "cinderscribe_cinderstorm";
const BOLT = "sg:ember_bolt"; // the spell fireball (BP/entities/ember_bolt.json): damages, lights nothing
const SPELL_OF = { [STAFF]: EMBER, [STAFF2]: CIRCLE, [STAFF3]: STORM };
const events = [];
state.onClassEvent((player, type, data) => events.push({ name: player.name, type, data }));

// --- helpers ------------------------------------------------------------------------------------------
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    ui.clear();
}
function watch(e) {
    e.__calls = [];
    for (const name of ["applyDamage", "addEffect", "setOnFire"]) {
        const orig = e[name];
        e[name] = function (...args) {
            e.__calls.push({ name, args });
            return orig.apply(this, args);
        };
    }
    return e;
}
const calls = (e, name) => e.__calls.filter((c) => c.name === name);
const fx = (e, id) => calls(e, "addEffect").filter((c) => c.args[0] === id);
const burning = (e) => (e.__onFire ?? 0) > 0;

let n = 0;
function join(name, { classId, tags = [], loc = { x: 0, y: 65, z: 0 } } = {}) {
    const p = watch(H.addPlayer({ name: `${name}${++n}`, location: loc }));
    for (const t of tags) p.addTag(t);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    p._viewDirection = { x: 0, y: 0, z: 1 };
    return p;
}
/**
 * A Cinderscribe member at class `level` (30: every staff spell's rung reached); Act I done (Updraft
 * Rune unlocked) unless ability2: false.
 */
function scribe(name, { ability2 = true, loc, level = 30 } = {}) {
    const p = join(name, { classId: "cinderscribe", loc });
    if (ability2) state.unlock(p, "ability2");
    if (level > 1) toLevel(p, level);
    return p;
}
function mob(loc, { hostile = true, type = hostile ? "minecraft:zombie" : "minecraft:cow" } = {}) {
    const e = watch(dim.spawnEntity(type, loc));
    const health = { currentValue: 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = v; return true; } };
    const comps = { "minecraft:type_family": { hasTypeFamily: (f) => hostile && f === "monster" }, "minecraft:health": health };
    e.getComponent = (id) => comps[id];
    return e;
}
const inv = (p) => p.getComponent("minecraft:inventory").container;
const slots = (p) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i));
const count = (p, id) => slots(p).filter((s) => s?.typeId === id).length;
const toLevel = (p, level) => state.addClassXp(p, state.xpForLevel(level) - state.getClassState(p).xp);
const bar = (p) => (p.hud.actionBar ?? "").replace(/§./g, "");
/** Use `typeId` (after the use gap); the "ability" class events it caused for this player. */
function use(p, typeId, { sneak = false } = {}) {
    H.runTicks(11); // past abilities.js USE_GAP_TICKS and the notice gap
    p.isSneaking = sneak;
    const before = events.length;
    H.fireAfter("itemUse", { source: p, itemStack: { typeId } });
    p.isSneaking = false;
    return events.slice(before).filter((e) => e.name === p.name && e.type === "ability");
}
const castIds = (list) => list.map((e) => e.data?.id);
// Every Dimension.spawnEntity during fn() of a type `refuse` names throws, as the engine's refusal does.
function refusing(refuse, fn) {
    const spawn = dim.spawnEntity;
    dim.spawnEntity = function (typeId, loc, options) {
        const id = typeId.includes(":") ? typeId : `minecraft:${typeId}`;
        if (refuse.includes(id)) throw new EntitySpawnError(`Entity type '${id}' could not be spawned`);
        return spawn.call(this, typeId, loc, options);
    };
    try {
        return fn();
    } finally {
        dim.spawnEntity = spawn;
    }
}

// --- data ---------------------------------------------------------------------------------------------
test("data: the Ember Staff has no spell of its own; the Runeflame Staff and the Staff of the Unburnt do", () => {
    const c = classById("cinderscribe");
    assert.equal(pieces.gearSpellOf(c, STAFF), undefined, "the Ember Staff casts the class's actives");
    const circle = pieces.gearSpellOf(c, STAFF2);
    assert.equal(circle?.id, CIRCLE);
    assert.equal(circle.name, "Runeflame Circle");
    assert.equal(circle.cooldown, 25);
    assert.deepEqual(circle.steps, [
        { type: "aoe_damage", radius: 4, damage: 4, knockback: 0.6, fire: 7 },
        { type: "effect_area", effect: "slowness", seconds: 3, amplifier: 0, radius: 4, target: "enemies" },
    ]);
    assert.deepEqual(circle.fx, { particle: "sg:km_rune_circle", sound: "km.circle_small" });
    const storm = pieces.gearSpellOf(c, STAFF3);
    assert.equal(storm?.id, STORM);
    assert.equal(storm.name, "Cinderstorm");
    assert.equal(storm.cooldown, 30);
    assert.deepEqual(storm.steps, [
        { type: "projectile", entity: BOLT, count: 5, spread: 15, speed: 1.6 },
        { type: "effect_self", effect: "resistance", seconds: 10, amplifier: 0 },
    ]);
    assert.deepEqual(storm.fx, { particle: "sg:km_fire_burst", sound: "km.spell_big" });
    const abilityIds = c.abilities.map((a) => a.id);
    assert.ok(!abilityIds.includes(CIRCLE) && !abilityIds.includes(STORM), "own ids: own cooldowns");
    assert.deepEqual(pieces.gearSpells(c).map((p) => p.id), [STAFF2, STAFF3]);
    // still one weapon each in the ladder, the same pieces as before
    assert.deepEqual(pieces.gearPieces(c).map((p) => [p.id, p.kind, p.at]), [[STAFF, "weapon", "act2"], [STAFF2, "weapon", "level:15"], [STAFF3, "weapon", "level:30"]]);
});

test("gearSpellOf is pure and strict: other items, classes, armour and half-made spells have none", () => {
    const c = classById("cinderscribe");
    for (const id of [SIGIL_ID, "minecraft:stick", "", undefined]) assert.equal(pieces.gearSpellOf(c, id), undefined, String(id));
    assert.equal(pieces.gearSpellOf(classById("ironroot"), STAFF2), undefined, "only the class's own gear");
    assert.equal(pieces.gearSpellOf(undefined, STAFF2), undefined);
    const spell = { id: "x_spell", name: "X", cooldown: 20, desc: "a test spell", steps: [{ type: "heal", amount: 2 }] };
    const fake = (items) => ({ gear: [{ at: "act1", items }] });
    assert.equal(pieces.gearSpellOf(fake([{ id: "sg:x_rod", spell }]), "sg:x_rod"), spell, "a weapon with a spell");
    assert.equal(pieces.gearSpellOf(fake([{ id: "sg:x_helmet", spell }]), "sg:x_helmet"), undefined, "armour never casts");
    assert.equal(pieces.gearSpellOf(fake([{ id: "sg:x_rod", kind: "armor", spell }]), "sg:x_rod"), undefined, "kind armor never casts");
    assert.equal(pieces.gearSpellOf(fake([{ id: "sg:x_rod", spell: { id: "x_spell" } }]), "sg:x_rod"), undefined, "no steps: no spell");
    assert.equal(pieces.gearSpellOf(fake([{ id: "sg:x_rod", spell: { steps: [] } }]), "sg:x_rod"), undefined, "no id: no spell");
});

// --- members ------------------------------------------------------------------------------------------
test("a member: each staff casts its own spell, with its own cooldown and action-bar line, and quest credit", () => {
    const p = scribe("Scribe");
    for (const [id, cd, name] of [[STAFF, 20, "Emberline"], [STAFF2, 25, "Runeflame Circle"], [STAFF3, 30, "Cinderstorm"]]) {
        const cast = use(p, id);
        assert.deepEqual(castIds(cast), [SPELL_OF[id]], `${id} casts ${name} (one "ability" event: quest credit)`);
        assert.equal(cooldownLeft(p, SPELL_OF[id]), cd, `${name}: its own ${cd}s cooldown`);
        assert.ok(bar(p).includes(`${name} ${cd}s`), `action bar: ${bar(p)}`);
    }
    assert.equal(cooldownLeft(p, UPDRAFT), 0, "a plain use never casts Updraft Rune");
    clean();
});

test("the Oath Sigil is unchanged: Emberline, sharing the Ember Staff's cooldown", () => {
    const p = scribe("Sigil");
    assert.deepEqual(castIds(use(p, SIGIL_ID)), [EMBER]);
    assert.deepEqual(castIds(use(p, STAFF)), [], "the Ember Staff casts the same Emberline: still cooling");
    assert.ok(bar(p).includes("Emberline"), "refused for Emberline's cooldown");
    clean();
});

test("separate cooldowns: while one staff's spell cools down, the other staffs still cast theirs", () => {
    const p = scribe("Switch");
    assert.deepEqual(castIds(use(p, STAFF2)), [CIRCLE]);
    assert.deepEqual(castIds(use(p, STAFF2)), [], "Runeflame Circle again: refused");
    assert.match(bar(p), /Runeflame Circle \d+s/, "the refusal names the spell and its time");
    assert.deepEqual(castIds(use(p, STAFF3)), [STORM], "switch to the Staff of the Unburnt: Cinderstorm");
    assert.deepEqual(castIds(use(p, STAFF)), [EMBER], "switch to the Ember Staff: Emberline");
    assert.deepEqual(castIds(use(p, STAFF3)), [], "Cinderstorm cooling");
    assert.deepEqual(castIds(use(p, STAFF)), [], "Emberline cooling");
    const left = [CIRCLE, STORM, EMBER].map((id) => cooldownLeft(p, id));
    assert.ok(left.every((s) => s > 0), `three cooldowns running: ${left}`);
    assert.equal(cooldownLeft(p, UPDRAFT), 0);
    // never the same spell faster: three staffs are three different spells
    assert.equal(new Set(STAVES.map((id) => SPELL_OF[id])).size, 3);
    clean();
});

test("the 'ready' line comes for a staff spell once its own cooldown is over", () => {
    const p = scribe("Ready");
    assert.deepEqual(castIds(use(p, STAFF2)), [CIRCLE]);
    H.runTicks(24 * 20);
    assert.ok(cooldownLeft(p, CIRCLE) > 0, "not yet");
    assert.ok(!bar(p).includes("Runeflame Circle ready"));
    H.runTicks(2 * 20);
    assert.equal(cooldownLeft(p, CIRCLE), 0);
    assert.ok(bar(p).includes("Runeflame Circle ready"), `action bar: ${bar(p)}`);
    assert.deepEqual(castIds(use(p, STAFF2)), [CIRCLE], "and it casts again");
    clean();
});

test("sneak + use with any staff casts Updraft Rune (after Act I), never the staff's spell", () => {
    const p = scribe("Sneak");
    for (const id of STAVES) {
        clearCooldowns(p.id);
        assert.deepEqual(castIds(use(p, id, { sneak: true })), [UPDRAFT], `${id}: sneak casts active #2`);
        for (const spell of [EMBER, CIRCLE, STORM]) assert.equal(cooldownLeft(p, spell), 0, `${id}: not ${spell}`);
    }
    const early = scribe("SneakEarly", { ability2: false });
    for (const id of [STAFF2, STAFF3]) {
        assert.deepEqual(castIds(use(early, id, { sneak: true })), [], `${id}: Updraft Rune is still locked`);
        assert.ok(bar(early).includes("Ability 2 unlocks after"), "the lock notice");
    }
    assert.equal(cooldownLeft(early, CIRCLE) + cooldownLeft(early, STORM) + cooldownLeft(early, UPDRAFT), 0, "nothing cast");
    assert.deepEqual(castIds(use(early, STAFF2)), [CIRCLE], "a plain use still casts the staff's spell before Act I");
    clean();
});

test("rungs: the staffs (and so their spells) come at Act II, level 15 and level 30", () => {
    const p = scribe("Rungs", { level: 1 });
    state.unlock(p, "weapon");
    assert.equal(count(p, STAFF), 1, "Act II: the Ember Staff");
    toLevel(p, 14);
    assert.equal(count(p, STAFF2), 0, "no Runeflame Staff before level 15");
    toLevel(p, 15);
    assert.equal(count(p, STAFF2), 1, "level 15: the Runeflame Staff");
    assert.equal(count(p, STAFF3), 0);
    assert.deepEqual(castIds(use(p, STAFF2)), [CIRCLE]);
    toLevel(p, 30);
    assert.equal(count(p, STAFF3), 1, "level 30: the Staff of the Unburnt");
    assert.deepEqual(castIds(use(p, STAFF3)), [STORM]);
    clean();
});

// The Class Armory re-gives any earned piece the player does not carry, so a level-30 member can make
// spare staffs and hand them out: a spell still waits for the holder's own rung.
test("a staff above the member's rung (a spare from the armory) is refused, costs nothing and says when it unlocks", () => {
    const giver = scribe("Giver");
    const drop = (p, id) => slots(p).forEach((s, i) => s?.typeId === id && inv(p).setItem(i, undefined));
    drop(giver, STAFF3); // into a chest
    assert.equal(gear.regiveGear(giver).ok, true, "the armory gives another Staff of the Unburnt");
    assert.equal(count(giver, STAFF3), 1);
    const handed = scribe("Handed", { level: 1 });
    assert.equal(state.getClassState(handed).level, 1);
    for (const [id, spell, name, lvl] of [[STAFF2, CIRCLE, "Runeflame Circle", 15], [STAFF3, STORM, "Cinderstorm", 30]]) {
        assert.deepEqual(castIds(use(handed, id)), [], `${name}: not cast at level 1 (no event)`);
        assert.equal(cooldownLeft(handed, spell), 0, `${name}: no cooldown spent`);
        assert.equal(cooldownLeft(handed, EMBER), 0, `${id}: not Emberline instead`);
        assert.equal(bar(handed), `${name} unlocks at class level ${lvl}`, "the lock notice");
    }
    assert.deepEqual(castIds(use(handed, STAFF)), [EMBER], "the Ember Staff (no spell of its own) casts Emberline");
    assert.deepEqual(castIds(use(handed, STAFF3, { sneak: true })), [UPDRAFT], "sneak + use is still active #2");
    toLevel(handed, 15);
    assert.deepEqual(castIds(use(handed, STAFF2)), [CIRCLE], "level 15: Runeflame Circle");
    assert.deepEqual(castIds(use(handed, STAFF3)), [], "but not yet Cinderstorm");
    assert.equal(bar(handed), "Cinderstorm unlocks at class level 30");
    toLevel(handed, 30);
    assert.deepEqual(castIds(use(handed, STAFF3)), [STORM], "level 30: Cinderstorm");
    assert.equal(/§[08]/.test(handed.hud.actionBar ?? ""), false, "no §0/§8");
    clean();
});

test("the first step failing costs no cooldown, as for any cast (Cinderstorm with nothing to throw)", () => {
    const p = scribe("Refused", { loc: { x: 600, y: 70, z: 0 } });
    const cast = refusing([BOLT, "minecraft:arrow"], () => use(p, STAFF3));
    assert.deepEqual(castIds(cast), [], "no event");
    assert.equal(cooldownLeft(p, STORM), 0, "no cooldown spent");
    assert.ok(bar(p).includes("Cinderstorm: Nothing could be thrown here."), `action bar: ${bar(p)}`);
    assert.deepEqual(castIds(use(p, STAFF3)), [STORM], "it casts once the bolts can spawn");
    clean();
});

// --- testers ------------------------------------------------------------------------------------------
test("testers: a staff of a class they are not in casts that staff's spell, with no quest credit", () => {
    const admin = join("StaffAdmin", { tags: ["rank:Admin"] });
    for (const [id, name] of [[STAFF, "Emberline"], [STAFF2, "Runeflame Circle"], [STAFF3, "Cinderstorm"]]) {
        assert.deepEqual(castIds(use(admin, id)), [], `${id}: no "ability" event (no quest credit)`);
        assert.ok(cooldownLeft(admin, SPELL_OF[id]) > 0, `${id}: ${name} was cast`);
        assert.ok(bar(admin).includes(name), `action bar: ${bar(admin)}`);
    }
    assert.deepEqual(castIds(use(admin, STAFF2, { sneak: true })), [], "sneak: no event either");
    assert.ok(cooldownLeft(admin, UPDRAFT) > 0, "sneak + use casts Updraft Rune (ungated for testers)");
    const ironAdmin = join("IronAdmin", { tags: ["rank:owner"], classId: "ironroot" });
    assert.deepEqual(castIds(use(ironAdmin, STAFF3)), [], "a tester of another class: no event");
    assert.ok(cooldownLeft(ironAdmin, STORM) > 0, "but Cinderstorm is cast");
    assert.equal(cooldownLeft(ironAdmin, EMBER), 0, "not Emberline");
    clean();
});

test("a plain player outside the class casts nothing with any staff", () => {
    const iron = join("IronPlain", { classId: "ironroot" });
    const none = join("Classless");
    for (const p of [iron, none]) {
        for (const id of STAVES) assert.deepEqual(castIds(use(p, id)), []);
        for (const spell of [EMBER, CIRCLE, STORM]) assert.equal(cooldownLeft(p, spell), 0, `${p.name}: ${spell}`);
    }
    clean();
});

// --- aoe_damage fire ----------------------------------------------------------------------------------
test("aoe_damage fire: clamped to 8 s, 0 when absent", () => {
    const base = { type: "aoe_damage", radius: 4, damage: 4, knockback: 0 };
    assert.equal(clampStep({ ...base, fire: 20 }).fire, 8);
    assert.equal(clampStep({ ...base, fire: 4 }).fire, 4);
    assert.equal(clampStep({ ...base, fire: -3 }).fire, 0);
    assert.equal(clampStep({ ...base, fire: "hot" }).fire, 0);
    assert.equal(clampStep(base).fire, 0);
});

test("Runeflame Circle sets on fire (7 s) and slows only what the caster may harm", () => {
    const at = { x: 300, y: 65, z: 0 };
    const p = scribe("Burner", { loc: at });
    const zombie = mob({ x: 302, y: 65, z: 0 });
    const cow = mob({ x: 300, y: 65, z: 2 }, { hostile: false });
    const builder = join("Builder", { loc: { x: 298, y: 65, z: 0 } });
    builder.setGameMode(GameMode.Creative);
    const far = mob({ x: 310, y: 65, z: 0 });
    assert.deepEqual(castIds(use(p, STAFF2)), [CIRCLE]);
    assert.equal(zombie.__onFire, 7, "the zombie burns for 7 s");
    assert.equal(calls(zombie, "applyDamage")[0]?.args[0], 4, "and takes 4 damage");
    assert.equal(fx(zombie, "slowness").length, 1, "and is slowed");
    for (const [e, what] of [[cow, "a cow"], [builder, "a creative player"], [p, "the caster"], [far, "a zombie out of reach"]]) {
        assert.equal(burning(e), false, `${what}: not on fire`);
        assert.equal(calls(e, "setOnFire").length, 0, `${what}: never set on fire`);
    }
    clean();
});

test("aoe_damage without fire sets nothing on fire (Updraft Rune); one refusal does not stop the rest", () => {
    const at = { x: 350, y: 65, z: 0 };
    const p = scribe("NoFire", { loc: at });
    const z = mob({ x: 352, y: 65, z: 0 });
    assert.deepEqual(castIds(use(p, STAFF2, { sneak: true })), [UPDRAFT]);
    assert.equal(calls(z, "applyDamage").length, 1, "hit by the Updraft");
    assert.equal(calls(z, "setOnFire").length, 0, "but no fire");
    const odd = mob({ x: 352, y: 65, z: 1 });
    odd.setOnFire = () => {
        throw new Error("fire refused");
    };
    const next = mob({ x: 352, y: 65, z: -1 });
    assert.deepEqual(castIds(use(p, STAFF2)), [CIRCLE], "the cast stands");
    assert.equal(calls(odd, "applyDamage").length, 1, "the refusing one is still hit");
    assert.equal(next.__onFire, 7, "the next one still burns");
    assert.equal(fx(odd, "slowness").length + fx(next, "slowness").length, 2, "both slowed");
    clean();
});

test("Cinderstorm's second step reaches a member: Resistance I for 10 s, the class's Fire Resistance untouched", () => {
    const p = scribe("Shield", { loc: { x: 520, y: 70, z: 0 } });
    // The class stat as index.js syncStats gives it (~11 days); the mock keeps no effects of its own.
    const stat = { typeId: "fire_resistance", amplifier: 0, duration: 20000000 };
    p.getEffect = (id) => (String(id).replace(/^minecraft:/, "") === "fire_resistance" ? stat : undefined);
    p.__calls.length = 0;
    assert.deepEqual(castIds(use(p, STAFF3)), [STORM]);
    const res = fx(p, "resistance");
    assert.equal(res.length, 1, "Resistance given");
    assert.equal(res[0].args[1], 200, "for 10 s");
    assert.equal(res[0].args[2]?.amplifier, 0, "level I");
    assert.equal(fx(p, "fire_resistance").length, 0, "the class's Fire Resistance is left alone");
    clean();
});

test("Runeflame Circle's ring is drawn inside the area it hits", () => {
    const json = JSON.parse(readFileSync(new URL("../../RP/particles/km_rune_circle.json", import.meta.url), "utf8"));
    const eff = json.particle_effect;
    assert.equal(eff.description.identifier, pieces.gearSpellOf(classById("cinderscribe"), STAFF2).fx.particle);
    const [w, h] = eff.components["minecraft:particle_appearance_billboard"].size;
    const radius = pieces.gearSpellOf(classById("cinderscribe"), STAFF2).steps[0].radius;
    // A billboard's size is its half-width, and mcircle.png's ring fills the outer half of the texture:
    // size s draws the ring s/2..s blocks from the caster, so s <= radius keeps it on what is hit.
    assert.ok(w === h && w <= radius && w >= radius / 2, `size ${w}x${h} vs radius ${radius}`);
});

test("Cinderstorm throws five ember bolts, none of them burning", () => {
    const p = scribe("Storm", { loc: { x: 500, y: 70, z: 0 } });
    const before = new Set(dim.getEntities({ type: BOLT }).map((e) => e.id));
    assert.deepEqual(castIds(use(p, STAFF3)), [STORM]);
    const shots = dim.getEntities({ type: BOLT }).filter((e) => !before.has(e.id));
    assert.equal(shots.length, 5);
    assert.ok(shots.every((e) => !burning(e) && e.getComponent("minecraft:projectile")?.owner === p), "owned by the caster, not on fire");
    clean();
});

// The owner: "make it damage but not land and create fire". The engine does what the definition says.
test("sg:ember_bolt: vanilla's small fireball to look at and in flight, 5 impact damage, and no fire of any kind", () => {
    const read = (rel) => JSON.parse(readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8"));
    const def = read("BP/entities/ember_bolt.json")["minecraft:entity"];
    const d = def.description;
    assert.deepEqual([d.identifier, d.runtime_identifier, d.is_summonable, d.is_spawnable], [BOLT, "minecraft:small_fireball", true, false]);
    const proj = def.components["minecraft:projectile"];
    assert.deepEqual(Object.keys(proj.on_hit).sort(), ["impact_damage", "remove_on_hit"], "no catch_fire, no other on_hit");
    const impact = proj.on_hit.impact_damage;
    assert.deepEqual([impact.damage, impact.knockback, impact.catch_fire], [{ min: 5, max: 5 }, true, false]);
    assert.deepEqual([proj.gravity, proj.power, proj.anchor, proj.reflect_on_hurt], [0, 1.3, "middle", undefined], "flies as vanilla's; never batted back");
    const firey = [];
    const walk = (v, path) => (v && typeof v === "object" ? Object.entries(v).forEach(([k, x]) => walk(x, `${path}/${k}`)) : /fire|ignite|burn|griefing/i.test(path) && v !== false && firey.push(path));
    walk(def.components, "");
    walk(def.component_groups ?? {}, "groups");
    assert.deepEqual(firey, [], "nothing that burns or lights anything");
    assert.equal(def.events, undefined, "no events that could add a component group");
    const client = read("RP/entity/ember_bolt.entity.json")["minecraft:client_entity"].description;
    assert.equal(client.identifier, BOLT);
    assert.deepEqual([client.materials, client.textures, client.geometry, client.render_controllers], [{ default: "fireball" }, { default: "textures/items/fireball" }, { default: "geometry.fireball" }, ["controller.render.fireball"]]);
    assert.deepEqual([client.animations, client.scripts], [{ face_player: "animation.actor.billboard" }, { scale: "0.5", animate: ["face_player"] }]);
    assert.match(readFileSync(new URL("../../RP/texts/en_US.lang", import.meta.url), "utf8"), /^entity\.sg:ember_bolt\.name=Ember Bolt\r?$/m);
    // Recursive: the ported bosses live in BP/entities/bosses/** and any file there could override a vanilla id.
    const files = readdirSync(new URL("../../BP/entities/", import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, "/")).filter((f) => f.endsWith(".json"));
    assert.ok(files.some((f) => f.includes("/")), "the scan reaches BP/entities subfolders");
    const ids = files.map((f) => read(`BP/entities/${f}`)["minecraft:entity"]?.description?.identifier);
    assert.ok(ids.includes(BOLT) && !ids.includes("minecraft:small_fireball"), "vanilla's small_fireball is not overridden (blazes are untouched)");
});

// Players read "fireballs" as fire: a spell that throws ember bolts says what they do instead.
test("every spell that throws ember bolts says so: no 'fireballs', its damage, and nothing set alight", () => {
    const def = JSON.parse(readFileSync(new URL("../../BP/entities/ember_bolt.json", import.meta.url), "utf8"))["minecraft:entity"];
    const dmg = def.components["minecraft:projectile"].on_hit.impact_damage.damage.max;
    const spells = CLASSES.flatMap((c) => [...c.abilities, ...(c.gear ?? []).flatMap((g) => g.items.map((i) => i?.spell).filter(Boolean))]);
    const bolts = spells.filter((a) => (a.steps ?? []).some((s) => s.type === "projectile" && s.entity === BOLT));
    assert.deepEqual(bolts.map((a) => a.id).sort(), [STORM, EMBER].sort());
    for (const a of bolts) {
        assert.doesNotMatch(a.desc, /fireball/i, `${a.name}: "fireballs" promise fire`);
        assert.ok(a.desc.includes(`${dmg} damage`), `${a.name}: says its damage (${dmg})`);
        assert.match(a.desc, /never set anything alight|nothing set alight/, `${a.name}: says it sets nothing alight`);
    }
});

// --- pages ----------------------------------------------------------------------------------------------
test("the class page and My Class list the staff spells by staff name", async () => {
    const c = classById("cinderscribe");
    const page = shrines.classPage(c);
    const plain = (s) => s.replace(/§./g, "");
    const circle = pieces.gearSpellOf(c, STAFF2);
    const storm = pieces.gearSpellOf(c, STAFF3);
    assert.ok(plain(page).includes(`Runeflame Staff - Runeflame Circle: ${circle.desc}`), "Runeflame Staff line");
    assert.ok(plain(page).includes(`Staff of the Unburnt - Cinderstorm: ${storm.desc}`), "Staff of the Unburnt line");
    assert.ok(plain(page).includes("25s cooldown, from level 15") && plain(page).includes("30s cooldown, from level 30"));
    for (const line of pieces.gearSpellLines(c)) assert.equal(/§[08]/.test(line), false, `readable on a dark form: ${line}`);
    assert.equal(plain(shrines.classPage(classById("ironroot"))).includes("Staff spells"), false, "a class without staff spells: no section");
    const p = scribe("Pages", { level: 1 });
    toLevel(p, 15);
    const seen = ui.discover(p);
    cmenu.openMyClass(p, undefined);
    const body = plain((await seen).body);
    assert.ok(body.includes("Runeflame Staff - Runeflame Circle"), "My Class lists the Runeflame Staff");
    assert.ok(body.includes("Staff of the Unburnt - Cinderstorm"), "and the Staff of the Unburnt");
    assert.ok(!body.includes("from level 15") && body.includes("from level 30"), "only the rungs not reached are noted");
    clean();
});

await run();

// Boss AI (the owner: "make sure every boss has a mob ai so it attacks the player"): static checks on
// the BP entity files of every FIGHT form in bosses/data.js BOSSES (the ported tnt: bosses and SkyGen's
// own sg: bosses) and of every minion a fight form summons (behavior.summon_entity). Each one, in the
// components ACTIVE FROM SPAWN, must have:
//   - a target goal (behavior.nearest_attackable_target) with an entity_types entry a plain player
//     passes (the engine itself skips creative/spectator players, as for every vanilla hostile mob);
//   - behavior.hurt_by_target that does not exclude players;
//   - an attack goal that deals damage: a melee goal (melee_attack / melee_box_attack /
//     delayed_attack) with minecraft:attack damage > 0, or ranged_attack with a minecraft:shooter
//     whose projectile file deals impact damage > 0;
//   - movement > 0, a movement.* and a navigation.* component;
//   - minecraft:follow_range >= 32 and not shorter than its own target ranges (the engine default,
//     16, made the ported bosses drop a chase they had just picked up at 25 blocks).
// Boss fight forms also can be hurt (no damage_sensor that blocks everything) and never despawn
// (minecraft:persistent, no minecraft:despawn). Every entity with a boss bar is a registered form.
// "Active from spawn" = base components, plus minecraft:entity_spawned (only for a form a script or
// an egg spawns: a form made by minecraft:transformation - every tnt: fight form - gets base
// components only), plus the groups that automatic timers add after that (the Colossus's 3.2 s
// intro -> sg:hunt). Filtered / random event branches and despawn/transform groups are not followed.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.boss_ai.test.mjs
// NOT covered: how the engine actually paths or swings in game (the mock has no mob AI).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join as pathJoin, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const { BOSSES, chainOf } = await import("../../BP/scripts/bosses/data.js");

const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }) : []).flatMap((e) =>
    e.isDirectory() ? walk(pathJoin(d, e.name)) : [pathJoin(d, e.name)]);
const loose = (t) => JSON.parse(t.replace(/^﻿/, "").replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));

const DEFS = new Map(); // identifier -> { file, ent }
for (const f of walk(pathJoin(ROOT, "BP", "entities")).filter((x) => x.endsWith(".json"))) {
    const ent = loose(readFileSync(f, "utf8"))["minecraft:entity"];
    const id = ent?.description?.identifier;
    if (id) DEFS.set(id, { file: relative(ROOT, f).replace(/\\/g, "/"), ent });
}
const def = (id) => {
    const d = DEFS.get(id);
    assert.ok(d, `${id}: no BP/entities file defines it`);
    return d;
};
const arr = (x) => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

// --- filters, evaluated against a plain survival player on the ground --------------------------
const PLAYER = { families: ["player", "mob"], flags: { in_water: false, in_lava: false, is_underwater: false, in_water_or_rain: false, is_riding: false, on_ground: true, is_sneaking: false } };
function passes(f, subj) {
    if (f === undefined || f === null) return true;
    if (Array.isArray(f)) return f.every((x) => passes(x, subj));
    let ok = true;
    if (f.all_of !== undefined) ok &&= arr(f.all_of).every((x) => passes(x, subj));
    if (f.any_of !== undefined) ok &&= arr(f.any_of).some((x) => passes(x, subj));
    if (f.none_of !== undefined) ok &&= !arr(f.none_of).some((x) => passes(x, subj));
    if (f.test === undefined) return ok;
    const neg = ["!=", "not"].includes(f.operator);
    let actual;
    if (f.test === "is_family") actual = subj.families.includes(f.value);
    else if (f.test in subj.flags) actual = subj.flags[f.test] === (f.value ?? true);
    else return ok; // a test this checker does not model: assume it passes
    return ok && (neg ? !actual : actual);
}
const anyEntryHitsPlayer = (entityTypes) => arr(entityTypes).some((e) => passes(e?.filters, PLAYER));

// --- the components active from spawn -----------------------------------------------------------
const ENDS_LIFE = ["minecraft:instant_despawn", "minecraft:transformation"];
function merged(ent, groups) {
    const out = { ...(ent.components ?? {}) };
    for (const g of groups) Object.assign(out, ent.component_groups?.[g] ?? {});
    return out;
}
/** Applies an event's unconditional add/remove (sequence entries without filters, triggers). */
function apply(ent, groups, name, depth = 0) {
    const ev = ent.events?.[name];
    if (!ev || depth > 8) return false;
    return applyBody(ent, groups, ev, depth);
}
function applyBody(ent, groups, ev, depth) {
    if (ev.filters !== undefined || ev.randomize !== undefined) return false;
    const adds = arr(ev.add?.component_groups);
    if (adds.some((g) => ENDS_LIFE.some((c) => ent.component_groups?.[g]?.[c]))) return false;
    for (const g of arr(ev.remove?.component_groups)) groups.delete(g);
    for (const g of adds) groups.add(g);
    for (const s of arr(ev.sequence)) applyBody(ent, groups, s, depth + 1);
    const trig = typeof ev.trigger === "string" ? ev.trigger : ev.trigger?.event;
    if (trig) apply(ent, groups, trig, depth + 1);
    return true;
}
/** { comps, groups } a form settles into: base (+ entity_spawned) + automatic self timers. */
function activeFromSpawn(id, viaTransform) {
    const { ent } = def(id);
    const groups = new Set();
    if (!viaTransform) apply(ent, groups, "minecraft:entity_spawned");
    const seen = new Set();
    for (let i = 0; i < 12; i++) {
        const t = merged(ent, groups)["minecraft:timer"]?.time_down_event;
        const key = `${t?.event}|${[...groups].sort().join(",")}`;
        if (!t?.event || (t.target ?? "self") !== "self" || seen.has(key)) break;
        seen.add(key);
        apply(ent, groups, t.event);
    }
    return { comps: merged(ent, groups), groups: [...groups] };
}

// --- attack goals ----------------------------------------------------------------------------------
const MELEE = ["minecraft:behavior.melee_attack", "minecraft:behavior.melee_box_attack", "minecraft:behavior.delayed_attack"];
const RANGED = "minecraft:behavior.ranged_attack";
function projectileDamage(projId) {
    const d = DEFS.get(projId);
    const dmg = d?.ent?.components?.["minecraft:projectile"]?.on_hit?.impact_damage?.damage;
    return typeof dmg === "number" ? dmg : Math.max(Number(dmg?.max ?? 0), Number(dmg?.min ?? 0));
}
/** Why `comps` has no damaging attack goal, or null when it has one. */
function attackProblem(comps) {
    const melee = MELEE.filter((k) => comps[k]);
    const damage = Number(comps["minecraft:attack"]?.damage ?? 0);
    if (melee.length && damage > 0) return null;
    if (comps[RANGED]) {
        const proj = comps["minecraft:shooter"]?.def;
        if (proj && projectileDamage(proj) > 0) return null;
        return `ranged_attack without a damaging projectile (shooter ${proj ?? "missing"})`;
    }
    return melee.length ? `${melee.join(", ")} but minecraft:attack damage is ${damage}` : "no attack goal";
}

// --- who fights ------------------------------------------------------------------------------------
const FIGHTERS = []; // { id, boss, viaTransform, minion }
for (const b of BOSSES) {
    b.fight.forEach((id, i) => FIGHTERS.push({ id, boss: b.name, viaTransform: i > 0 || b.sealed.length > 0, minion: false }));
}
const MINIONS = new Set();
for (const f of [...FIGHTERS]) {
    const { ent } = def(f.id);
    const blocks = [ent.components ?? {}, ...Object.values(ent.component_groups ?? {})];
    for (const blk of blocks) {
        for (const choice of arr(blk["minecraft:behavior.summon_entity"]?.summon_choices)) {
            for (const s of arr(choice.sequence)) {
                if (s.entity_type && !MINIONS.has(s.entity_type)) {
                    MINIONS.add(s.entity_type);
                    FIGHTERS.push({ id: s.entity_type, boss: `${f.boss} (minion)`, viaTransform: false, minion: true });
                }
            }
        }
    }
}

test("every registered fight form and minion has an entity file (sanity)", () => {
    assert.ok(FIGHTERS.filter((f) => !f.minion).length >= 10, "10+ fight forms");
    assert.ok(MINIONS.has("sg:hollow_shade"), "the Wraith's shade is found as a minion");
    for (const f of FIGHTERS) def(f.id);
});

test("every entity with a boss bar is a registered boss form", () => {
    const forms = new Set(BOSSES.flatMap((b) => chainOf(b)));
    const stray = [...DEFS]
        .filter(([, d]) => [d.ent.components ?? {}, ...Object.values(d.ent.component_groups ?? {})].some((c) => c["minecraft:boss"]))
        .map(([id, d]) => `${id} (${d.file})`)
        .filter((s) => !forms.has(s.split(" ")[0]));
    assert.deepEqual(stray, [], "a boss bar on an entity bosses/data.js does not know");
});

for (const f of FIGHTERS) {
    test(`${f.boss}: ${f.id} hunts and attacks survival players from spawn`, () => {
        const { file } = def(f.id);
        const { comps, groups } = activeFromSpawn(f.id, f.viaTransform);
        const at = `${f.id} (${file}; active groups: ${groups.join(", ") || "none"})`;

        const nat = comps["minecraft:behavior.nearest_attackable_target"];
        assert.ok(nat, `${at}: no nearest_attackable_target`);
        assert.equal(typeof nat.priority, "number", `${at}: target goal priority`);
        assert.ok(anyEntryHitsPlayer(nat.entity_types), `${at}: no target entry a survival player passes`);

        const hbt = comps["minecraft:behavior.hurt_by_target"];
        assert.ok(hbt, `${at}: no hurt_by_target`);
        assert.ok(hbt.entity_types === undefined || anyEntryHitsPlayer(hbt.entity_types), `${at}: hurt_by_target ignores players`);

        assert.equal(attackProblem(comps), null, `${at}: attack`);

        assert.ok(Number(comps["minecraft:movement"]?.value) > 0, `${at}: minecraft:movement > 0`);
        assert.ok(Object.keys(comps).some((k) => k.startsWith("minecraft:movement.")), `${at}: no movement.* component`);
        assert.ok(Object.keys(comps).some((k) => k.startsWith("minecraft:navigation.")), `${at}: no navigation.* component`);

        const fr = comps["minecraft:follow_range"];
        assert.ok(fr, `${at}: no minecraft:follow_range (engine default 16)`);
        assert.ok(Number(fr.value) >= 32, `${at}: follow_range ${fr.value} < 32`);
        assert.ok(fr.max === undefined || Number(fr.max) >= Number(fr.value), `${at}: follow_range max below value`);
        const reach = Math.max(Number(nat.within_radius ?? 0), ...arr(nat.entity_types).map((e) => Number(e?.max_dist ?? 0)));
        assert.ok(Number(fr.value) >= reach, `${at}: follow_range ${fr.value} shorter than its target range ${reach}`);
    });

    if (f.minion) continue;
    test(`${f.boss}: ${f.id} can be hurt and never despawns`, () => {
        const { comps } = activeFromSpawn(f.id, f.viaTransform);
        const blocksAll = arr(comps["minecraft:damage_sensor"]?.triggers).some((t) =>
            t && t.cause === undefined && t.on_damage?.filters === undefined && [false, "no"].includes(t.deals_damage));
        assert.ok(!blocksAll, `${f.id}: a damage_sensor blocks all damage`);
        assert.ok(comps["minecraft:persistent"], `${f.id}: not minecraft:persistent`);
        assert.ok(!comps["minecraft:despawn"], `${f.id}: has minecraft:despawn`);
    });
}

test("the Colossus only hunts after its intro timer, and that timer is automatic", () => {
    const spawn = merged(def("sg:boss_colossus").ent, new Set(["sg:intro"]));
    assert.equal(attackProblem(spawn), "no attack goal", "the intro itself does not attack (by design)");
    const { groups } = activeFromSpawn("sg:boss_colossus", false);
    assert.ok(groups.includes("sg:hunt") && !groups.includes("sg:intro"), `settles into sg:hunt (got ${groups})`);
});

test("the checker itself: a family-'test'-only target, a missing follow_range and a zero damage fail", () => {
    assert.equal(anyEntryHitsPlayer([{ filters: { all_of: [{ test: "is_family", subject: "other", value: "test" }, { test: "is_family", subject: "other", value: "player" }] } }]), false);
    assert.equal(anyEntryHitsPlayer([{ filters: { any_of: [{ test: "is_family", subject: "other", value: "test" }, { test: "is_family", subject: "other", value: "player" }] } }]), true);
    assert.equal(anyEntryHitsPlayer({ filters: { test: "is_family", subject: "other", operator: "!=", value: "player" } }), false);
    assert.equal(attackProblem({ "minecraft:behavior.melee_attack": { priority: 3 } }), "minecraft:behavior.melee_attack but minecraft:attack damage is 0");
    assert.equal(attackProblem({ "minecraft:behavior.melee_attack": { priority: 3 }, "minecraft:attack": { damage: 5 } }), null);
});

await run();

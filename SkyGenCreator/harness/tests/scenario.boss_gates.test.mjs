// Boss gates, part 1 (bosses/gates*.js, gate_ids.js; part 2 is scenario.boss_gates_challenge): the five gate
// entities against the boss data (ids, names, particles, summon items, health, where the boss comes out),
// the geometry, an admin placing a gate from Admin > Bosses > Boss Gates (in front of them, block-centred,
// facing them; one per boss unless More Gates; never in a plot space or on another gate), unkillable in
// practice (damage cancelled, clear-lag and the mob stacker skip it, zone protection lets a tap through), a
// tap opening the gate menu (price, arena, admin buttons), and a gate that goes missing being put back when
// a player is near (never while nobody is, or its chunk is unloaded). Removing: scenario.boss_gates_remove.
// From ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.boss_gates.test.mjs
// NOT covered: the entities' own JSON behaviour in game (damage_sensor, is_collidable, the interact button),
// the engine's real order of entity loading vs chunk loading (handled by MISSING_CHECKS and the duplicate
// sweep), rotation of the model itself, and the entityHurt BEFORE-event backup (beta: the mock is built from
// the 2.1.0 typings, so that part only runs when the signal exists).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { world } from "../mock/server.js";
import * as L from "./bosses_new_lib.mjs";
import { admin, arena, capture, clean, data, dim, ga, gates, gd, H, ids, join, near, OW, place, plain, rm, settle, store, summon, tap, ui } from "./boss_gates_lib.mjs";

const { buttonText } = await import("../../BP/scripts/core/ui.js");
const { removable } = await import("../../BP/scripts/upkeep/clearlag.js");
const { clearlagSettings } = await import("../../BP/scripts/upkeep/store.js");
const { sweepDimension } = await import("../../BP/scripts/upkeep/mobstacker.js");
const { createRegion, deleteRegion, setFlag } = await import("../../BP/scripts/world/regions.js");

const ENT = L.defs("BP/entities", "minecraft:entity");
const LANG = L.lang();
const PARTICLES = new Set(L.walk("RP/particles").map((f) => L.readJson(f)?.particle_effect?.description?.identifier).filter(Boolean));
const triggersOf = (c) => [c?.["minecraft:damage_sensor"]?.triggers ?? []].flat();

// ------------------------------------------------------------------------------------------------ data
test("the five gates: entity files, names, particles, summon items, health and room match the bosses", () => {
    assert.deepEqual([...gd.GATES.map((g) => g.type)].sort(), [...ids.GATE_TYPES].sort(), "gate_ids.js lists exactly the gates");
    assert.deepEqual(gd.GATES.map((g) => g.boss).sort(), data.BOSSES.map((b) => b.id).sort(), "one gate per boss");
    for (const g of gd.GATES) {
        const def = ENT.get(g.type)?.def;
        assert.ok(def, `${g.type} has a BP entity file`);
        const c = def.components;
        assert.ok(c["minecraft:type_family"].family.includes(ids.GATE_FAMILY), `${g.type}: family`);
        assert.equal(def.description.is_summonable, true, `${g.type}: summonable (the script spawns it)`);
        assert.equal(def.description.is_spawnable, false, `${g.type}: no spawn egg`);
        assert.ok(triggersOf(c).some((t) => t.cause === "all" && t.deals_damage === "no"), `${g.type}: all damage cancelled`);
        assert.ok(c["minecraft:persistent"] && c["minecraft:physics"]?.has_gravity === false, `${g.type}: persistent, no gravity`);
        assert.equal(c["minecraft:pushable"]?.is_pushable, false, `${g.type}: not pushable`);
        assert.ok(c["minecraft:interact"], `${g.type}: a tap button`);
        assert.equal(g.half, c["minecraft:collision_box"].width / 2, `${g.type}: half = its collision box`);
        assert.equal(LANG.get(`entity.${g.type}.name`), g.name, `${g.type}: lang name`);
        for (const p of g.bursts) assert.ok(p.startsWith("minecraft:") || PARTICLES.has(p), `${g.type}: particle ${p} exists`);
        const boss = gd.bossOf(g);
        const s = summon.SUMMONS[g.item];
        assert.ok(s && [boss.sealed[0], boss.fight[0]].includes(s.entity), `${g.item} is ${boss.name}'s summon item`);
        assert.ok(L.plain(L.readJson(L.walk("BP/items").find((f) => L.readJson(f)?.["minecraft:item"]?.description?.identifier === g.item))["minecraft:item"].components["minecraft:display_name"].value) === g.itemName, `${g.item} display name`);
        assert.equal(gd.fightFormOf(g), boss.fight[0], "a challenge spawns the first FIGHT form");
        assert.deepEqual(g.hp, boss.fight.map((id) => ENT.get(id).def.components["minecraft:health"].max), `${boss.name}: health of every fight form`);
        const bossW = ENT.get(boss.fight[0]).def.components["minecraft:collision_box"].width;
        assert.ok(g.spawnFwd - bossW / 2 > g.half, `${boss.name} comes out clear of the gate's box`);
    }
    assert.equal(LANG.get("action.interact.sg_gate"), "Open Gate", "the Colossus gate's interact_text key");
    clean();
});

test("geometry: forward vectors, the portal / burst / boss spots, placement snapped and facing the admin", () => {
    assert.deepEqual(gd.forwardOf(0), { x: 0, z: 1 });
    assert.deepEqual(gd.forwardOf(180), { x: 0, z: -1 });
    assert.deepEqual(gd.forwardOf(90), { x: -1, z: 0 });
    assert.deepEqual(gd.forwardOf(-90), { x: 1, z: 0 });
    const demon = gd.gateOfBoss("demon_lord");
    assert.deepEqual(gd.portalCentre(demon, { x: 10.5, y: 64, z: 20.5 }, 180), { x: 10.5, y: 66.19, z: 20.375 });
    assert.deepEqual(gd.bossSpot(demon, { x: 10.5, y: 64, z: 20.5 }, 180), { x: 10.5, y: 64, z: 17.5 });
    // looking +Z: the gate goes `ahead` blocks south, block-centred, turned to face north (back at the admin)
    const a = gd.placementFor(demon, { x: 10.3, y: 64.99999, z: 20.9 }, { x: 0.1, y: -0.4, z: 0.9 });
    assert.deepEqual(a, { pos: { x: 10.5, y: 65, z: 20 + demon.ahead + 0.5 }, rot: 180 });
    const f = gd.forwardOf(a.rot);
    assert.ok(f.z < 0, "its front points back at the admin");
    // looking mostly east: east of the admin, facing west
    const b = gd.placementFor(demon, { x: -3.5, y: 70, z: 2.5 }, { x: 0.8, y: 0, z: -0.3 });
    assert.deepEqual(b, { pos: { x: -4 + demon.ahead + 0.5, y: 70, z: 2.5 }, rot: 90 });
    assert.equal(gd.snapYaw(-140), 180);
    assert.equal(gd.snapYaw(44), 0);
    clean();
});

// ------------------------------------------------------------------------------------------ placement
test("an admin places a gate from Admin > Bosses > Boss Gates: in front of them, facing them, one per boss", async () => {
    const op = join("GateOp", { op: true });
    arena(op);
    ui.pick(op, buttonText("Boss Gates\n§7place, costs, remove"));
    ui.pick(op, buttonText("Demon King\n§7not placed yet"));
    ui.pick(op, buttonText("Place Here\n§7in front of you"));
    await admin.openBossesAdmin(op, undefined);
    await settle();
    const spec = gd.gateOfBoss("demon_lord");
    const want = { x: Math.floor(op.location.x) + 0.5, y: 65, z: Math.floor(op.location.z) + spec.ahead + 0.5 };
    const [e] = near(spec.type, want, 0.01);
    assert.ok(e, `a gate at ${JSON.stringify(want)}`);
    assert.equal(e.getRotation().y, 180, "turned to face the admin");
    const [g] = store.gatesOfBoss("demon_lord");
    assert.ok(g && e.getDynamicProperty(store.GATE_PROP) === g.id, "registered, and the entity carries its id");
    assert.deepEqual(store.costOf(g), { price: 500, cooldown: 60, bring: false }, "defaults: the boss's price, 60 s, nobody brought");
    // records from before money-only gates: an "item" one gets the default price, a "money" one keeps its amount
    assert.equal(store.costOf({ boss: "demon_lord", mode: "item", money: 0 }).price, 500);
    assert.equal(store.costOf({ boss: "demon_lord", mode: "money", money: 75 }).price, 75);
    assert.deepEqual(gd.GATES.map((x) => [x.boss, x.price]), [["demon_lord", 500], ["ender_warlord", 1750], ["shadow_golem", 1000], ["hollow_wraith", 2000], ["seedstone_colossus", 2500]], "default prices rise with the dust pool");
    assert.ok(op.messages.some((m) => /stands at .* facing you/.test(plain(m))), op.messages.join("|"));
    // one per boss
    op.location = { x: op.location.x + 40, y: 65, z: op.location.z };
    arena(op);
    let res = store.placeGate(op, "demon_lord");
    assert.equal(res.ok, false);
    assert.match(res.msg, /already stands .*More Gates/);
    // More Gates on: a second one; right next to it: too close
    store.setAllowMore(true);
    res = place(op, "demon_lord");
    assert.equal(store.gatesOfBoss("demon_lord").length, 2);
    op.location = { x: op.location.x + 2, y: 65, z: op.location.z };
    const close = store.placeGate(op, "shadow_golem");
    assert.equal(close.ok, false);
    assert.match(close.msg, /Too close/);
    store.setAllowMore(false);
    // a non-admin gets nowhere
    const pleb = join("GatePleb");
    ui.pick(pleb, buttonText("Boss Gates\n§7place, costs, remove"));
    await admin.openBossesAdmin(pleb, undefined);
    await settle();
    assert.ok(pleb.messages.some((m) => /admin action/.test(plain(m))), "refused");
    store.clearGates();
    clean();
});

test("placing: never in a plot space (plots are saved and cleared with what is in them); no floor needed (the fight is in the arena)", async () => {
    const op = join("GateOp2", { op: true });
    const res = place(op, "seedstone_colossus");
    assert.equal(res.note, undefined, "no floor in front: fine, the boss comes out in its arena");
    store.clearGates();
    res.entity.remove();
    // a plot space under the corner of the gate's box
    const plots = await import("../../BP/scripts/plots/plots.js");
    const spec = gd.gateOfBoss("hollow_wraith");
    const at = gd.placementFor(spec, op.location, op.getViewDirection()).pos;
    const corner = { x: Math.floor(at.x + spec.half), z: Math.floor(at.z + spec.half) };
    const made = plots.createPlot(OW, { x: corner.x, y: 0, z: corner.z }, { x: corner.x + 8, y: 120, z: corner.z + 8 }, 0);
    assert.ok(made.ok, made.error);
    const refused = store.placeGate(op, "hollow_wraith");
    assert.equal(refused.ok, false);
    assert.match(refused.msg, /plot space/);
    assert.equal(store.gatesOfBoss("hollow_wraith").length, 0);
    plots.deletePlot(made.plot);
    const ok2 = place(op, "hollow_wraith");
    store.clearGates();
    ok2.entity.remove();
    clean();
});

// ------------------------------------------------------------------------------------------ unkillable
test("unkillable: hits cancelled, clear-lag and the mob stacker never touch a gate", () => {
    const op = join("GateHp", { op: true });
    arena(op);
    const { entity } = place(op, "ender_warlord");
    if (world.beforeEvents.entityHurt) {
        const ev = H.fireBefore("entityHurt", { hurtEntity: entity, damage: 50, damageSource: { cause: "entityAttack", damagingEntity: op } });
        assert.equal(ev.cancel, true, "a hit on a gate is cancelled");
    }
    const s = clearlagSettings();
    assert.equal(removable(entity, dim, { ...s, keepAgeSeconds: 0, respectZones: false }), false, "clear-lag keeps it");
    const zombie = H.spawnEntity("minecraft:zombie", OW, { x: op.location.x, y: 65, z: op.location.z - 3 });
    assert.equal(removable(zombie, dim, { ...s, keepAgeSeconds: 0, respectZones: false }), true, "(a zombie is swept)");
    zombie.remove();
    // the mob stacker, even told to stack gates: two side by side stay two
    const twin = H.spawnEntity("sg:gate_ender_warlord", OW, { x: entity.location.x + 1, y: 65, z: entity.location.z });
    sweepDimension(dim, { allowTypes: ["sg:gate_ender_warlord"], denyTypes: [], radius: 16, maxStack: 64 });
    assert.ok(entity.isValid && twin.isValid, "never merged");
    twin.remove();
    store.clearGates();
    entity.remove();
    clean();
});

// -------------------------------------------------------------------------------------------- the menu
test("a tap opens the gate menu (the tap itself is cancelled): lore, health, drops for the player's class, cost, slayers", async () => {
    const op = join("GateTapOp", { op: true });
    arena(op);
    const { entity } = place(op, "demon_lord");
    const p = join("GateTapper", { at: { x: op.location.x - 0.5, z: op.location.z - 2.5 }, classId: "ironroot" });
    let ev;
    let used;
    const form = await capture(p, () => {
        ev = tap(p, entity);
        used = summon.trySummon(p, "tnt:invocar_boss"); // the same click as an item use, a summon item in hand
    });
    assert.equal(ev.cancel, true, "the vanilla interaction is cancelled");
    assert.equal(used, "gate", "a summon item in the hand is not used by a tap on a gate");
    assert.equal(plain(form.title), "Gate of the Demon King");
    const body = plain(form.body);
    assert.match(body, /tyrant of the Hollow/);
    assert.match(body, /Health: 800 over 2 forms \(400 \+ 400\)/);
    assert.match(body, /Drops: Ironroot Dust \(your share of 12 a fight\) and Ironroot beginner items/);
    assert.match(body, /Challenge price: \$500 \(you have \$[\d,]+\)/);
    assert.match(body, /The fight: no arena set yet/);
    assert.match(body, /Top slayers:\nNobody yet/);
    const texts = form.buttons.map((b) => plain(b.text));
    assert.deepEqual(texts, ["Challenge: $500\nno arena set yet", "Top Slayers\nthe top 10", "Close"], "no admin button for a player");
    // classless: money; an admin also gets Gate Settings
    H.runTicks(12);
    const opForm = await capture(op, () => tap(op, entity));
    assert.match(plain(opForm.body), /Drops: \$1,200 shared by damage/);
    assert.ok(opForm.buttons.some((b) => plain(b.text).startsWith("Gate Settings")), "admins: Gate Settings");
    assert.ok(opForm.buttons.some((b) => plain(b.text).startsWith("Remove Gate")), "admins: Remove Gate on the gate itself");
    // a tap inside a protected zone that blocks interaction still opens it, with no "cannot use" line
    const bx = Math.floor(entity.location.x);
    const bz = Math.floor(entity.location.z);
    createRegion("sggate_zone", dim, { x: bx - 12, y: 0, z: bz - 12 }, { x: bx + 12, y: 200, z: bz + 12 });
    setFlag("sggate_zone", "interact", false);
    H.runTicks(12);
    p.messages.length = 0;
    const zoned = await capture(p, () => tap(p, entity));
    assert.equal(plain(zoned.title), "Gate of the Demon King");
    assert.ok(!p.messages.some((m) => /cannot use/.test(plain(m))), p.messages.join("|"));
    deleteRegion("sggate_zone");
    // the after event (a runtime where nothing cancelled the tap) opens it too, once
    H.runTicks(12);
    const after = await capture(p, () => H.fireAfter("playerInteractWithEntity", { player: p, target: entity }));
    assert.equal(plain(after.title), "Gate of the Demon King");
    store.clearGates();
    entity.remove();
    clean();
});

// ------------------------------------------------------------------------------------------- re-create
test("a gate that goes missing is put back when a player is near and its spot is loaded; duplicates go", () => {
    const op = join("GateBack", { op: true });
    arena(op);
    const { gate, entity } = place(op, "hollow_wraith");
    const pos = store.posOf(gate);
    entity.kill(); // a /kill that got through, a world edit, a plot put away over it
    assert.deepEqual(gates.watchGates(), { [gate.id]: "waiting" }, "not on the first look (its entity may load late)");
    assert.deepEqual(gates.watchGates(), { [gate.id]: "respawned" });
    const [again] = near("sg:gate_wraith", pos, 0.01);
    assert.ok(again && again !== entity, "a new gate on the spot");
    assert.equal(again.getDynamicProperty(store.GATE_PROP), gate.id);
    assert.equal(again.getRotation().y, gate.rot, "facing the same way");
    // nobody near: left alone
    again.remove();
    const home = { ...op.location };
    op.location = { x: op.location.x + 500, y: 65, z: op.location.z };
    gates.watchGates();
    gates.watchGates();
    assert.equal(near("sg:gate_wraith", pos, 0.01).length, 0, `nobody within ${gates.WATCH_RADIUS} blocks`);
    // unloaded: left alone
    op.location = home;
    H.markUnloaded(OW, Math.floor(pos.x / 16), Math.floor(pos.z / 16));
    gates.watchGates();
    gates.watchGates();
    assert.equal(near("sg:gate_wraith", pos, 0.01).length, 0, "its chunk is not loaded");
    H.markLoaded(OW, Math.floor(pos.x / 16), Math.floor(pos.z / 16));
    gates.watchGates();
    gates.watchGates();
    const [third] = near("sg:gate_wraith", pos, 0.01);
    assert.ok(third, "loaded again: back");
    // a copy on the spot (a structure placed back, the old entity loading late): one stays
    H.spawnEntity("sg:gate_wraith", OW, pos);
    gates.watchGates();
    assert.equal(near("sg:gate_wraith", pos, 0.5).length, 1, "the duplicate is removed");
    // the every-2-seconds watch runs it by itself
    third.remove();
    H.runTicks(gates.WATCH_TICKS * 3);
    assert.equal(near("sg:gate_wraith", pos, 0.01).length, 1, "the interval puts it back too");
    store.clearGates();
    for (const e of near("sg:gate_wraith", pos, 1)) e.remove();
    clean();
});

test("a gate removed while unloaded is swept when it loads; a tap on its leftover entity removes it", () => {
    const op = join("GateGone", { op: true });
    arena(op);
    const { gate, entity } = place(op, "shadow_golem");
    const pos = store.posOf(gate);
    const cx = Math.floor(pos.x / 16);
    const cz = Math.floor(pos.z / 16);
    H.markUnloaded(OW, cx, cz);
    const valid = entity.isValid;
    entity.isValid = false; // unloaded entities are not valid
    assert.equal(rm.removeGate(gate.id), true);
    assert.equal(store.goneGates().length, 1, "remembered as gone");
    entity.isValid = valid;
    H.markLoaded(OW, cx, cz);
    gates.watchGates();
    assert.equal(entity.isValid, false, "removed once loaded");
    assert.equal(store.goneGates().length, 0);
    // an orphan (a removed gate's id, not registered any more): a tap removes it
    const orphan = H.spawnEntity("sg:gate_shadow_golem", OW, pos);
    orphan.setDynamicProperty(store.GATE_PROP, gate.id);
    assert.equal(gates.onGateTapped(op, orphan), false);
    assert.equal(orphan.isValid, false);
    assert.ok(op.messages.some((m) => /taken down by an admin/.test(plain(m))));
    clean();
});

await run();

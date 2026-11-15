// scenario.sgenchant_effects - SG enchant levels DO something (BP/scripts/sgenchant/), part 1: extra
// damage (scaled, capped), damage reduction, thorns, fire / knockback / lightning / piercing / lunge /
// wind burst, a cancelled hit getting no side effects, never losing durability + mending, the held /
// worn effects (haste, speed, water breathing...), frost walker and binding. Drops, fishing and shots:
// scenario.sgenchant_drops. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.sgenchant_effects.test.mjs
// NOT covered: whether the real engine applies a changed EntityHurtBeforeEvent.damage before or after
// armour; how high a haste amplifier Bedrock really honours (capped at 127, see data.js); visuals.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { active, addPlayer, data, dim, enchant, H, held, inv, item, mob, place, record, wear } from "./sgenchant_lib.mjs";

const combat = await import("../../BP/scripts/sgenchant/combat.js");
const dur = await import("../../BP/scripts/sgenchant/durability.js");
const ticker = await import("../../BP/scripts/sgenchant/ticker.js");
const { EquipmentSlot } = await import("../mock/server.js");
const { F, DAMAGE_CAP } = data;

const hurt = (target, attacker, damage, cause = "entityAttack", extra = {}) =>
    H.fireBefore("entityHurt", { damage, damageSource: { cause, damagingEntity: attacker, ...extra }, hurtEntity: target });
// A whole hit as the game runs it: the before-event, then - unless something cancelled it - the after-event.
function hit(target, attacker, damage, cause = "entityAttack", extra = {}, cancel = false) {
    const damageSource = { cause, damagingEntity: attacker, ...extra };
    const ev = H.fireBefore("entityHurt", { damage, damageSource, hurtEntity: target, ...(cancel ? { cancel } : {}) });
    if (!ev.cancel) H.fireAfter("entityHurt", { damage: ev.damage, damageSource, hurtEntity: target });
    return ev;
}

// --- damage ----------------------------------------------------------------------------------------

test("sharpness adds 1.25 per level; smite and bane only against their mobs", () => {
    const p = addPlayer("Atk", true);
    p.location = place();
    enchant(p, "minecraft:diamond_sword", { sharpness: 100, smite: 40, bane_of_arthropods: 40 });
    assert.equal(hurt(mob("cow"), p, 5).damage, 5 + 125);
    assert.equal(hurt(mob("zombie"), p, 5).damage, 5 + 125 + 100);
    assert.equal(hurt(mob("spider"), p, 5).damage, 5 + 125 + 100);
});

test("the extra damage per hit is capped at 100000 however high the levels", () => {
    const p = addPlayer("Atk", true);
    enchant(p, "minecraft:netherite_sword", { sharpness: 32767, smite: 32767, breach: 32767 });
    assert.equal(hurt(mob("zombie"), p, 7).damage, 7 + DAMAGE_CAP);
});

test("power scales projectile damage; impaling hits sea mobs and anything in water", () => {
    const p = addPlayer("Atk", true);
    enchant(p, "minecraft:bow", { power: 10, impaling: 8 });
    assert.equal(hurt(mob("cow"), p, 6, "projectile").damage, 6 + 6 * 0.25 * 11);
    assert.equal(hurt(mob("cow"), p, 6, "entityAttack").damage, 6, "power is projectiles only");
    assert.equal(hurt(mob("squid"), p, 6, "entityAttack").damage, 6 + 20);
    const wet = mob("cow");
    wet.isInWater = true;
    assert.equal(hurt(wet, p, 6, "entityAttack").damage, 6 + 20);
});

test("density adds damage to mace smashes only; real-level items are left to the game", () => {
    const p = addPlayer("Atk", true);
    enchant(p, "minecraft:mace", { density: 20 });
    assert.equal(hurt(mob("cow"), p, 4, "maceSmash").damage, 4 + 30);
    assert.equal(hurt(mob("cow"), p, 4, "entityAttack").damage, 4);
    const q = addPlayer("Atk", true);
    enchant(q, "minecraft:diamond_sword", { sharpness: 3 }); // a real enchantment: no SG bonus
    assert.equal(hurt(mob("cow"), q, 4).damage, 4);
});

// --- defence ---------------------------------------------------------------------------------------

test("protection takes 4% per level, fire / feather falling their own share, capped at 100% (cancelled)", () => {
    const p = addPlayer("Def", true);
    wear(p, EquipmentSlot.Head, "minecraft:diamond_helmet", { protection: 10 });
    const z = mob("zombie");
    assert.ok(Math.abs(hurt(p, z, 10).damage - 6) < 1e-9);
    wear(p, EquipmentSlot.Feet, "minecraft:diamond_boots", { feather_falling: 5, fire_protection: 5 });
    assert.equal(hurt(p, undefined, 10, "fall").cancel, true, "40% + 60% = all of it");
    assert.ok(Math.abs(hurt(p, undefined, 10, "lava").damage - 10 * (1 - 0.4 - 0.4)) < 1e-9);
    wear(p, EquipmentSlot.Chest, "minecraft:diamond_chestplate", { protection: 32767 });
    const ev = hurt(p, z, 1000);
    assert.equal(ev.cancel, true);
    const q = addPlayer("Def", true);
    wear(q, EquipmentSlot.Feet, "minecraft:diamond_boots", { feather_falling: 5 });
    assert.ok(Math.abs(hurt(q, undefined, 10, "fall").damage - 4) < 1e-9, "60% off");
    wear(q, EquipmentSlot.Feet, "minecraft:diamond_boots", { feather_falling: 9 });
    assert.equal(hurt(q, undefined, 50, "fall").cancel, true);
    assert.equal(hurt(q, undefined, 5, "entityAttack").cancel, false);
});

test("thorns hurts the attacker back by its level (thorns damage is not boosted or reflected again)", () => {
    const p = addPlayer("Def", true);
    wear(p, EquipmentSlot.Chest, "minecraft:diamond_chestplate", { thorns: 50 });
    const z = mob("zombie");
    const calls = record(z, "applyDamage");
    hit(p, z, 3);
    H.runTicks(1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 50);
    assert.equal(calls[0][1].cause, "thorns");
    assert.equal(calls[0][1].damagingEntity, p);
    hit(p, z, 3, "thorns");
    H.runTicks(1);
    assert.equal(calls.length, 1);
});

test("frost walker: no magma damage", () => {
    const p = addPlayer("Def", true);
    wear(p, EquipmentSlot.Feet, "minecraft:diamond_boots", { frost_walker: 3 });
    assert.equal(hurt(p, undefined, 1, "magma").cancel, true);
});

// --- hit effects -------------------------------------------------------------------------------------

test("fire aspect burns 4 s per level, knockback pushes away from the attacker, lunge pulls the attacker in", () => {
    const p = addPlayer("Atk", true);
    p.location = place();
    enchant(p, "minecraft:diamond_sword", { fire_aspect: 10, knockback: 4, lunge: 5 });
    const cow = mob("cow", { x: p.location.x + 2, y: p.location.y, z: p.location.z });
    const kb = record(cow, "applyKnockback");
    const self = record(p, "applyKnockback");
    hit(cow, p, 2);
    assert.equal(cow.__onFire, 40);
    assert.deepEqual(kb[0], [{ x: 2, z: 0 }, 0.4]);
    assert.ok(Math.abs(self[0][0].x - F.lunge(5)) < 1e-9 && self[0][0].z === 0, "towards the target");
});

test("flame, punch, channeling (pinned roll) and piercing on projectile hits", () => {
    const p = addPlayer("Atk", true);
    p.location = place();
    enchant(p, "minecraft:bow", { flame: 2, punch: 3, channeling: 10, piercing: 6 });
    const at = { x: p.location.x + 5, y: p.location.y, z: p.location.z };
    const target = mob("cow", at);
    const behind1 = mob("cow", { x: at.x + 1, y: at.y, z: at.z });
    const behind2 = mob("cow", { x: at.x + 3, y: at.y, z: at.z + 0.5 });
    const behind3 = mob("cow", { x: at.x + 4, y: at.y, z: at.z + 2 });
    const aside = mob("cow", { x: at.x + 1, y: at.y, z: at.z + 4 });
    const hits = [behind1, behind2, behind3, aside].map((e) => record(e, "applyDamage"));
    record(target, "applyKnockback");
    combat.setCombatRandom(() => 0);
    const arrow = { isValid: true, location: { ...p.location }, getVelocity: () => ({ x: 3, y: 0, z: 0 }), typeId: "minecraft:arrow" };
    hit(target, p, 4, "projectile", { damagingProjectile: arrow });
    combat.setCombatRandom(Math.random);
    assert.equal(target.__onFire, 10);
    assert.equal(dim.getEntities({ type: "minecraft:lightning_bolt", location: at, maxDistance: 1 }).length, 1);
    assert.deepEqual(hits.map((h) => h.length), [1, 1, 0, 0], "only the ones behind the target, in line");
    assert.equal(hits[0][0][1].cause, "override");
});

test("a hit something else cancelled (PvP off, anti-cheat) gets no fire, knockback or thorns", () => {
    const p = addPlayer("Atk", true);
    enchant(p, "minecraft:diamond_sword", { fire_aspect: 10, knockback: 6 });
    const cow = mob("cow");
    const kb = record(cow, "applyKnockback");
    const ev = hit(cow, p, 2, "entityAttack", {}, true);
    assert.equal(ev.damage, 2, "no extra damage on a cancelled hit");
    assert.equal(cow.__onFire, undefined);
    assert.equal(kb.length, 0);
    const d = addPlayer("Def", true);
    wear(d, EquipmentSlot.Chest, "minecraft:diamond_chestplate", { thorns: 9 });
    const z = mob("zombie");
    const calls = record(z, "applyDamage");
    hit(d, z, 3, "entityAttack", {}, true);
    H.runTicks(1);
    assert.equal(calls.length, 0);
});

test("a fully protected wearer's thorns still answer the (cancelled) hit", () => {
    const d = addPlayer("Def", true);
    wear(d, EquipmentSlot.Chest, "minecraft:diamond_chestplate", { thorns: 9, protection: 100 });
    const z = mob("zombie");
    const calls = record(z, "applyDamage");
    assert.equal(hit(d, z, 3).cancel, true);
    H.runTicks(1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 9);
});

test("wind burst launches the attacker on a mace smash", () => {
    const p = addPlayer("Atk", true);
    enchant(p, "minecraft:mace", { wind_burst: 4 });
    const self = record(p, "applyKnockback");
    hit(mob("cow"), p, 2, "maceSmash");
    assert.deepEqual(self[0], [{ x: 0, z: 0 }, F.windBurst(4)]);
});

// --- durability ----------------------------------------------------------------------------------------

function setDamage(p, n) {
    const s = held(p);
    s.getComponent("minecraft:durability").damage = n;
    inv(p).setItem(p.selectedSlotIndex, s);
}
const damageOf = (p) => held(p).getComponent("minecraft:durability").damage;

test("unbreaking 100+ undoes all wear; a lower level undoes level/(level+1) of it", () => {
    const p = addPlayer("Miner", true);
    enchant(p, "minecraft:diamond_pickaxe", { unbreaking: 1000 });
    dur.fixPlayer(p);
    setDamage(p, 30);
    dur.fixPlayer(p);
    assert.equal(damageOf(p), 0);
    const q = addPlayer("Miner", true);
    enchant(q, "minecraft:diamond_pickaxe", { unbreaking: 4 });
    dur.setDurabilityRandom(() => 0.99);
    dur.fixPlayer(q);
    setDamage(q, 10);
    dur.fixPlayer(q);
    dur.setDurabilityRandom(Math.random);
    assert.equal(damageOf(q), 2, "8 of the 10 wear undone");
});

test("mending repairs its level every 2 s, on worn armour too", () => {
    const p = addPlayer("Miner", true);
    enchant(p, "minecraft:diamond_pickaxe", { mending: 5 });
    setDamage(p, 50);
    dur.fixPlayer(p);
    assert.equal(damageOf(p), 45);
    const helm = wear(p, EquipmentSlot.Head, "minecraft:diamond_helmet", { mending: 32767 });
    helm.getComponent("minecraft:durability").damage = 100;
    p.getComponent("minecraft:equippable").setEquipment(EquipmentSlot.Head, helm);
    dur.fixPlayer(p);
    assert.equal(p.getComponent("minecraft:equippable").getEquipment(EquipmentSlot.Head).getComponent("minecraft:durability").damage, 0);
});

// --- worn / held effects -----------------------------------------------------------------------------------

test("efficiency gives haste scaled to level, capped at 127; water / sneak effects only when they apply", () => {
    const p = addPlayer("Fx", true);
    assert.deepEqual(ticker.wantedEffects(p, { efficiency: 100 }), { haste: 50 });
    assert.deepEqual(ticker.wantedEffects(p, { efficiency: 32767 }), { haste: 127 });
    assert.deepEqual(ticker.wantedEffects(p, { respiration: 10, depth_strider: 9 }), {});
    p.isInWater = true;
    assert.deepEqual(ticker.wantedEffects(p, { respiration: 10, depth_strider: 9, aqua_affinity: 3 }), {
        water_breathing: 0,
        night_vision: 0,
        speed: 3,
        conduit_power: 0,
        haste: 2,
    });
    p.isInWater = false;
    p.isSneaking = true;
    assert.deepEqual(ticker.wantedEffects(p, { swift_sneak: 32767 }), { speed: 9 });
});

test("the round robin adds the effect while held and takes it off once the item is gone", () => {
    const p = addPlayer("Fx", true);
    enchant(p, "minecraft:diamond_pickaxe", { efficiency: 20 });
    const added = record(p, "addEffect");
    const removed = record(p, "removeEffect");
    ticker.visit(p);
    assert.equal(added[0][0], "haste");
    assert.equal(added[0][2].amplifier, 10);
    H.setEffect(p, "haste", 10);
    inv(p).setItem(p.selectedSlotIndex, undefined);
    active.forgetActive(p);
    ticker.visit(p);
    assert.deepEqual(removed.map((r) => r[0]), ["haste"]);
});

test("frost walker freezes still water around the feet", () => {
    const p = addPlayer("Fx", true);
    p.location = { x: 9000.5, y: 64, z: 0.5 };
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) H.setBlock("minecraft:overworld", { x: 9000 + dx, y: 63, z: dz }, "minecraft:water");
    const n = ticker.frostWalk(p, 1);
    assert.ok(n >= 9, `froze ${n}`);
    assert.equal(dim.getBlock({ x: 9000, y: 63, z: 0 }).typeId, "minecraft:frosted_ice");
    assert.equal(dim.getBlock({ x: 9004, y: 63, z: 0 }).typeId, "minecraft:water", "outside radius 3");
});

test("binding: worn armour taken off goes straight back on", () => {
    const p = addPlayer("Fx", false);
    const helm = wear(p, EquipmentSlot.Head, "minecraft:diamond_helmet", { binding: 2 });
    ticker.keepBound(p);
    const eq = p.getComponent("minecraft:equippable");
    eq.setEquipment(EquipmentSlot.Head, undefined);
    inv(p).setItem(7, helm);
    assert.equal(ticker.keepBound(p), 1);
    assert.equal(eq.getEquipment(EquipmentSlot.Head)?.typeId, "minecraft:diamond_helmet");
    assert.equal(inv(p).getItem(7), undefined);
});

// --- every effect id the pack adds exists in the game ------------------------------------------------------

test("every effect id SG enchants add is a real Bedrock effect (vanilla-data), so addEffect cannot throw", () => {
    const known = new Set(
        [...readFileSync(new URL("../../check/node_modules/@minecraft/vanilla-data/lib/mojang-effect.d.ts", import.meta.url), "utf8").matchAll(/"minecraft:([a-z_]+)"/g)].map((m) => m[1]),
    );
    const p = addPlayer("Fx", true);
    const all = { efficiency: 9, aqua_affinity: 9, respiration: 20, depth_strider: 9, soul_speed: 9, swift_sneak: 9 };
    p.isInWater = true;
    p.isSneaking = true;
    const used = new Set(Object.keys(ticker.wantedEffects(p, all)));
    used.add("slowness"); // combat.js: bane of arthropods
    for (const id of used) assert.ok(known.has(id), `${id} is not a Bedrock effect`);
    assert.ok(!known.has("dolphins_grace"), "Bedrock has no Dolphin's Grace (why depth strider gives Speed only)");
});

test("every enchantment has an effect at SG levels (none is lore only)", () => {
    assert.deepEqual(data.LORE_ONLY, []);
    assert.equal(data.WORKING.length, data.ENCHANTS.length);
    assert.equal(data.ENCHANTS.length, 42);
});

test("no SG enchant handler logged a warning during this file (a swallowed throw would show here)", () => {
    const bad = H.getWarnings().filter((w) => ["[SkyGen] sgenchant", "/sgenchant failed", 'module "sgenchant"'].some((s) => w.includes(s)));
    assert.deepEqual(bad, []);
});

await run();

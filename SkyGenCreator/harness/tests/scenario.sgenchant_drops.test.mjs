// scenario.sgenchant_drops - SG enchant levels DO something (BP/scripts/sgenchant/), part 2: fortune,
// silk touch, looting and luck of the sea on the item entities an event drops (both event orders, judged
// a couple of ticks later), the dupe guards (thrown items, named items, containers, mobs that carry
// items, picked-up loot), the gens drop hook, vanishing, SG Lure's own bite, and the shots: multishot,
// infinity (both orders), quick charge, loyalty and riptide. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.sgenchant_drops.test.mjs
// NOT covered: the real engine's drop / event timing (both orders and the delay are tested, not the
// real gap), whether Entity.remove() of a fishing hook fires entityRemove in game (drops.js opens the
// Luck zone from that event; a real catch removes the hook the same way), the real arrow physics.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { addPlayer, data, dim, enchant, H, held, inv, item, ItemStack, itemsAt, mob, place, record, spawnDrop, total } from "./sgenchant_lib.mjs";

const drops = await import("../../BP/scripts/sgenchant/drops.js");
const zones = await import("../../BP/scripts/sgenchant/zones.js");
const fishing = await import("../../BP/scripts/sgenchant/fishing.js");
const shots = await import("../../BP/scripts/sgenchant/shots.js");
const { F } = data;
const WAIT = zones.DEFER + 2;

const breakEv = (p, pos, id, itemId = id) => ({
    player: p,
    block: { ...pos, dimension: dim },
    brokenBlockPermutation: { type: { id }, getItemStack: () => new ItemStack(itemId, 1) },
});
const centre = (pos) => ({ x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
const dropAt = (typeId, amount, loc) => H.fireAfter("entitySpawn", { entity: spawnDrop(typeId, amount, loc), cause: "Spawned" });
function countInv(p, id) {
    let n = 0;
    for (let i = 0; i < inv(p).size; i++) if (inv(p).getItem(i)?.typeId === id) n += inv(p).getItem(i).amount;
    return n;
}

// --- fortune / silk touch ------------------------------------------------------------------------------------

test("fortune multiplies a broken block's drop by level + 1, whichever event comes first", () => {
    const p = addPlayer("Miner", true);
    enchant(p, "minecraft:diamond_pickaxe", { fortune: 9 });
    const a = place();
    drops.onBreakAfter(breakEv(p, a, "minecraft:diamond_ore"));
    dropAt("minecraft:diamond", 1, centre(a));
    assert.equal(total(itemsAt(centre(a)), "minecraft:diamond"), 1, "judged a moment later, never in the event");
    H.runTicks(WAIT);
    assert.equal(total(itemsAt(centre(a)), "minecraft:diamond"), 10);
    const b = place();
    dropAt("minecraft:diamond", 2, centre(b));
    drops.onBreakAfter(breakEv(p, b, "minecraft:diamond_ore"));
    H.runTicks(WAIT);
    assert.equal(total(itemsAt(centre(b)), "minecraft:diamond"), 20);
});

test("fortune is capped at x64 and never copies a container's contents", () => {
    const p = addPlayer("Miner", true);
    enchant(p, "minecraft:diamond_pickaxe", { fortune: 32767 });
    const a = place();
    drops.onBreakAfter(breakEv(p, a, "minecraft:stone", "minecraft:stone"));
    dropAt("minecraft:cobblestone", 1, centre(a));
    H.runTicks(WAIT);
    assert.equal(total(itemsAt(centre(a)), "minecraft:cobblestone"), 64);
    for (const block of ["minecraft:chest", "minecraft:barrel", "minecraft:frame", "minecraft:flower_pot", "minecraft:campfire"]) {
        const c = place();
        drops.onBreakAfter(breakEv(p, c, block));
        dropAt("minecraft:diamond_block", 64, centre(c));
        H.runTicks(WAIT);
        assert.equal(total(itemsAt(centre(c)), "minecraft:diamond_block"), 64, block);
    }
});

test("dupe guard: an item a player threw onto the block, and a named item, are never copied", () => {
    const p = addPlayer("Miner", true);
    p.location = place();
    enchant(p, "minecraft:diamond_pickaxe", { fortune: 63 });
    const a = { x: Math.floor(p.location.x) + 1, y: Math.floor(p.location.y), z: Math.floor(p.location.z) };
    drops.onBreakAfter(breakEv(p, a, "minecraft:stone"));
    // the inventory loses a stack of diamonds and a stack of diamonds appears on the block
    H.fireAfter("playerInventoryItemChange", { player: p, slot: 4, beforeItemStack: new ItemStack("minecraft:diamond", 64), itemStack: undefined });
    dropAt("minecraft:diamond", 64, centre(a));
    const named = new ItemStack("minecraft:cobblestone", 1);
    named.nameTag = "Prize";
    H.fireAfter("entitySpawn", { entity: dim.spawnItem(named, centre(a)) });
    H.runTicks(WAIT);
    assert.equal(total(itemsAt(centre(a)), "minecraft:diamond"), 64);
    assert.equal(total(itemsAt(centre(a)), "minecraft:cobblestone"), 1);
});

test("the gens drop hook multiplies gen drops and keeps their lore (Auto-Sell sees the copies)", () => {
    const p = addPlayer("Miner", true);
    enchant(p, "minecraft:diamond_pickaxe", { fortune: 5 });
    const s = new ItemStack("minecraft:coal", 40);
    s.setLore(["§r§7§oFrom: §f§oCoal Generator"]);
    const out = drops.multiplyGenDrops(p, [s]);
    assert.equal(out.reduce((n, x) => n + x.amount, 0), 240);
    assert.ok(out.every((x) => x.amount <= 64 && x.getLore()[0].includes("Coal Generator")));
});

test("a gen mined through the real chain: the Fortune copies arrive tagged, and Auto-Sell sells every one", async () => {
    const { getGenType } = await import("../../BP/scripts/gens/registry.js");
    const { setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
    const { genLore } = await import("../../BP/scripts/core/genitem.js");
    const { setOwnedLevel } = await import("../../BP/scripts/perkshop/perks.js");
    const { getMoney, floorMoney, roundMoney } = await import("../../BP/scripts/core/money.js");
    const { getPrice } = await import("../../BP/scripts/eco/prices.js");
    const { sellMultiplier } = await import("../../BP/scripts/eco/sell.js");
    const p = addPlayer("GenMiner", true);
    p.location = { x: 7000, y: 65, z: 0 };
    enchant(p, "minecraft:diamond_pickaxe", { fortune: 4 }); // x5
    let n = 0;
    const mine = () => {
        const pos = { x: 7000 + 10 * n++, y: 64, z: 0 };
        deleteGen(dim, pos);
        dim.setBlockType(pos, getGenType("coal").block);
        setGen(dim, pos, { t: "coal", o: p.id, n: p.name });
        H.fireBefore("playerBreakBlock", { player: p, block: dim.getBlock(pos), dimension: dim });
        dim.setBlockType(pos, "minecraft:air");
        H.fireAfter("playerBreakBlock", { player: p, block: dim.getBlock(pos), dimension: dim });
        dim.spawnItem(new ItemStack("minecraft:coal", 2), centre(pos));
        H.runTicks(WAIT + 2);
    };
    mine();
    assert.equal(countInv(p, "minecraft:coal"), 10);
    for (let i = 0; i < inv(p).size; i++) if (inv(p).getItem(i)?.typeId === "minecraft:coal") assert.deepEqual(inv(p).getItem(i).getLore(), [genLore("Coal Ore")]);
    setOwnedLevel(p, "autosell", 1);
    const before = getMoney(p);
    mine();
    const cents = (exact) => floorMoney(Math.round(exact * 1e6) / 1e6);
    assert.equal(roundMoney(getMoney(p) - before), cents(getPrice("minecraft:coal") * 10 * sellMultiplier(p)));
    setOwnedLevel(p, "autosell", 0);
});

test("silk touch: the block drops itself, also one that drops nothing; a drop already picked up gets nothing extra", () => {
    const p = addPlayer("Miner", true);
    enchant(p, "minecraft:diamond_pickaxe", { silk_touch: 2 });
    const a = place();
    drops.onBreakAfter(breakEv(p, a, "minecraft:stone"));
    dropAt("minecraft:cobblestone", 1, centre(a));
    H.runTicks(8);
    assert.equal(total(itemsAt(centre(a)), "minecraft:cobblestone"), 0);
    assert.equal(total(itemsAt(centre(a)), "minecraft:stone"), 1);
    const g = place();
    drops.onBreakAfter(breakEv(p, g, "minecraft:glass"));
    H.runTicks(8);
    assert.equal(total(itemsAt(centre(g)), "minecraft:glass"), 1);
    const c = place();
    drops.onBreakAfter(breakEv(p, c, "minecraft:stone"));
    const e = spawnDrop("minecraft:cobblestone", 1, centre(c));
    H.fireAfter("entitySpawn", { entity: e });
    e.remove(); // picked up straight away
    H.runTicks(8);
    assert.equal(total(itemsAt(centre(c)), "minecraft:stone"), 0);
});

// --- looting / luck / vanishing -----------------------------------------------------------------------------

test("looting multiplies a mob's ordinary drops only - never loot it picked up, never a carrier mob", () => {
    const p = addPlayer("Hunter", true);
    enchant(p, "minecraft:diamond_sword", { looting: 4 });
    const kill = (m) => drops.onDie({ deadEntity: m, damageSource: { cause: "entityAttack", damagingEntity: p } });
    const z = mob("zombie");
    const at = { ...z.location };
    dropAt("minecraft:rotten_flesh", 2, at);
    dropAt("minecraft:diamond", 3, at); // something it had picked up
    kill(z);
    H.runTicks(WAIT);
    assert.equal(total(itemsAt(at), "minecraft:rotten_flesh"), 10);
    assert.equal(total(itemsAt(at), "minecraft:diamond"), 3);
    const g = mob("iron_golem");
    kill(g);
    dropAt("minecraft:iron_ingot", 3, g.location);
    H.runTicks(WAIT);
    assert.equal(total(itemsAt(g.location), "minecraft:iron_ingot"), 15);
    const al = mob("allay");
    kill(al);
    dropAt("minecraft:string", 1, al.location);
    H.runTicks(WAIT);
    assert.equal(total(itemsAt(al.location), "minecraft:string"), 1, "an allay carries what players give it");
});

test("luck of the sea multiplies a catch; the zone opens safely inside the read-only before-event", () => {
    const f = addPlayer("Fisher", true);
    f.location = place();
    enchant(f, "minecraft:fishing_rod", { luck_of_the_sea: 5 });
    const hook = H.spawnEntity("minecraft:fishing_hook", "minecraft:overworld", { x: f.location.x + 6, y: 64, z: f.location.z });
    dropAt("minecraft:salmon", 1, hook.location); // the catch reported before the hook went
    H.fireBefore("entityRemove", { removedEntity: hook });
    dropAt("minecraft:cod", 1, hook.location);
    const errors = H.runTicks(WAIT);
    assert.deepEqual(errors, []);
    assert.equal(total(itemsAt(hook.location), "minecraft:cod"), 6);
    assert.equal(total(itemsAt(hook.location), "minecraft:salmon"), 6);
});

test("vanishing: on death the item's drop disappears, other drops stay", () => {
    const p = addPlayer("Ghost", true);
    p.location = place();
    const s = new ItemStack("minecraft:diamond_sword", 1);
    item.applyEnchant(s, "vanishing", 5);
    drops.onDie({ deadEntity: p, damageSource: { cause: "fall" } });
    // the death empties the inventory - that must not count as throwing the items
    H.fireAfter("playerInventoryItemChange", { player: p, slot: 0, beforeItemStack: s.clone(), itemStack: undefined });
    const drop = dim.spawnItem(s, { ...p.location });
    H.fireAfter("entitySpawn", { entity: drop });
    const other = dim.spawnItem(new ItemStack("minecraft:iron_sword", 1), { ...p.location });
    H.fireAfter("entitySpawn", { entity: other });
    H.runTicks(WAIT);
    assert.equal(drop.isValid, false);
    assert.equal(other.isValid, true);
});

// --- lure ----------------------------------------------------------------------------------------------------

test("lure: a hook in water bites by itself after 5 s - 0.5 s per level and reels in a fish", () => {
    const p = addPlayer("Fisher", true);
    p.location = place();
    enchant(p, "minecraft:fishing_rod", { lure: 6 });
    const hook = H.spawnEntity("minecraft:fishing_hook", "minecraft:overworld", { x: p.location.x + 1, y: p.location.y, z: p.location.z });
    assert.equal(fishing.onHookSpawn(hook), true);
    fishing.setFishRandom(() => 0.7); // 70 -> salmon (cod 0-60, salmon 60-85)
    for (let i = 0; i < 4; i++) fishing.checkHooks(5); // in the air: no bite
    assert.equal(hook.isValid, true);
    hook.location = { x: p.location.x + 6, y: 62, z: p.location.z };
    hook.isInWater = true;
    for (let i = 0; i < F.lureTicks(6) / 5 - 1; i++) fishing.checkHooks(5);
    assert.equal(hook.isValid, true, "not yet");
    fishing.checkHooks(5);
    fishing.setFishRandom(Math.random);
    assert.equal(hook.isValid, false, "the cast ended");
    assert.equal(total(itemsAt(hook.location), "minecraft:salmon"), 1);
    const q = addPlayer("Plain", true);
    q.location = place();
    const h2 = H.spawnEntity("minecraft:fishing_hook", "minecraft:overworld", { ...q.location });
    assert.equal(fishing.onHookSpawn(h2), false, "no SG lure: vanilla fishing");
});

// --- shots ---------------------------------------------------------------------------------------------------

test("multishot fans out 2 extra arrows per level, which cannot be picked up", () => {
    const p = addPlayer("Archer", true);
    const loc = place();
    const before = dim.getEntities({ type: "minecraft:arrow" }).length;
    assert.equal(shots.fan(dim, loc, { x: 0, y: 0, z: 2 }, p, F.multishot(3)), 6);
    const arrows = dim.getEntities({ type: "minecraft:arrow" });
    assert.equal(arrows.length, before + 6);
    const extra = arrows[arrows.length - 1];
    shots.onProjectileHit(extra);
    H.runTicks(1);
    assert.equal(extra.isValid, false);
});

test("infinity gives the arrow back (release before or after the arrow appears); the shot arrow cannot be picked up", () => {
    const p = addPlayer("Archer", false);
    enchant(p, "minecraft:bow", { infinity: 3 });
    const shoot = () => {
        const arrow = dim.spawnEntity("minecraft:arrow", place());
        arrow.getComponent("minecraft:projectile").owner = p;
        return arrow;
    };
    shots.onRelease({ source: p, itemStack: held(p), useDuration: 0 });
    const a1 = shoot();
    shots.onProjectileSpawn(a1);
    assert.equal(countInv(p, "minecraft:arrow"), 1);
    H.runTicks(5);
    const a2 = shoot();
    shots.onProjectileSpawn(a2);
    shots.onRelease({ source: p, itemStack: held(p), useDuration: 0 });
    assert.equal(countInv(p, "minecraft:arrow"), 2);
    shots.onProjectileHit(a1);
    H.runTicks(1);
    assert.equal(a1.isValid, false);
});

test("quick charge: a crossbow let go after the shortened charge fires a bolt and uses one arrow", () => {
    const p = addPlayer("Xbow", false);
    p.location = place();
    p._viewDirection = { x: 0, y: 0, z: 1 };
    enchant(p, "minecraft:crossbow", { quick_charge: 4 }); // 25 - 20 = 5 ticks
    inv(p).setItem(9, new ItemStack("minecraft:arrow", 3));
    const bolts = () => dim.getEntities({ type: "minecraft:arrow", location: p.location, maxDistance: 3 }).length;
    const charge = (ticks) => {
        shots.onStartUse({ source: p, itemStack: held(p), useDuration: 72000 });
        H.runTicks(ticks);
        shots.onRelease({ source: p, itemStack: held(p), useDuration: 72000 - ticks });
    };
    charge(2);
    assert.equal(bolts(), 0, "too short");
    charge(6);
    assert.equal(bolts(), 1);
    assert.equal(countInv(p, "minecraft:arrow"), 2);
    charge(30);
    assert.equal(bolts(), 1, "a full charge loads the crossbow the normal way");
    inv(p).setItem(9, undefined);
    charge(6);
    assert.equal(bolts(), 1, "no arrows, no bolt");
});

test("loyalty brings a thrown trident back into the inventory; riptide launches the thrower", () => {
    const p = addPlayer("Diver", true);
    enchant(p, "minecraft:trident", { loyalty: 10, riptide: 5 });
    const kb = record(p, "applyKnockback");
    p._viewDirection = { x: 1, y: 0, z: 0 };
    const thrown = held(p).clone();
    const t = H.spawnEntity("minecraft:thrown_trident", "minecraft:overworld", place());
    t.getComponent = (id) => (id === "minecraft:projectile" ? { owner: p } : undefined);
    shots.onProjectileSpawn(t); // the trident is reported first this time
    shots.onRelease({ source: p, itemStack: thrown, useDuration: 0 });
    assert.ok(Math.abs(kb[0][0].x - F.riptide(5)) < 1e-9);
    inv(p).setItem(p.selectedSlotIndex, undefined); // the trident left the hand
    shots.onProjectileHit(t);
    H.runTicks(2);
    assert.equal(t.isValid, false);
    let back;
    for (let i = 0; i < inv(p).size; i++) if (inv(p).getItem(i)?.typeId === "minecraft:trident") back = inv(p).getItem(i);
    assert.ok(back, "returned");
    assert.equal(item.sgLevels(back).loyalty, 10);
});

test("no SG enchant handler logged a warning during this file (a swallowed throw would show here)", () => {
    const bad = H.getWarnings().filter((w) => ["[SkyGen] sgenchant", "/sgenchant failed", 'module "sgenchant"'].some((s) => w.includes(s)));
    assert.deepEqual(bad, []);
});

await run();

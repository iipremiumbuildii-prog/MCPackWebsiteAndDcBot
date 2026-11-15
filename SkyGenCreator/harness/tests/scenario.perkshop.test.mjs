// Scenario tests for perkshop/ (the Perk Shop). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.perkshop.test.mjs
// Covers: the buy flow through the real forms (+ refusal when poor, + a stale confirm), Unbreakable
// (hand, swapped-in item, level 2 armour), Auto-Sell / Double Drops / Auto-Smelt through the real gens
// drop hook, Sell Boost, effect perks (apply / switch off / pass expiry), Magnet (canBuild, duel),
// Keep Inventory (exactly once, bystander items left alone, not in a duel), timed pass expiry on an
// injected clock, and a perk granted through core/rewards.js giveReward.
// NOT covered: the admin forms beyond the price table, real in-game timing of death drops vs
// entityDie (see keepinv.js), whether the real engine accepts ItemDurabilityComponent.damage writes.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, ItemStack, system, __harness } from "../mock/server.js";
import { MessageFormData, __uiHarness } from "../mock/server-ui.js";

const INDEX = fileURLToPath(new URL("../../BP/scripts/perkshop/index.js", import.meta.url));
if (!existsSync(INDEX)) {
    test("SKIP perkshop (no BP/scripts/perkshop/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { genLore, isGenItem } = await import("../../BP/scripts/core/genitem.js");
    const { giveReward, describeReward } = await import("../../BP/scripts/core/rewards.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/pvp/index.js");
    await import("../../BP/scripts/gens/index.js");
    await import("../../BP/scripts/eco/index.js");
    await import("../../BP/scripts/perkshop/index.js");
    const { getGenType } = await import("../../BP/scripts/gens/registry.js");
    const { setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
    const { sellMultiplier } = await import("../../BP/scripts/eco/sell.js");
    const { getPrice, setPrice } = await import("../../BP/scripts/eco/prices.js");
    const { floorMoney, roundMoney } = await import("../../BP/scripts/core/money.js");
    const cents = (exact) => floorMoney(Math.round(exact * 1e6) / 1e6); // what one sale pays (eco/sell.js payExact)
    const { canBuild, createRegion, setFlag } = await import("../../BP/scripts/world/regions.js");
    const { inDuel } = await import("../../BP/scripts/pvp/duels.js");
    const { setPvp } = await import("../../BP/scripts/pvp/config.js");
    const { perkCfg, perkDef, resetPerkCfg, setPerkCfg } = await import("../../BP/scripts/perkshop/catalog.js");
    const perks = await import("../../BP/scripts/perkshop/perks.js");
    const { buyLevel, buyPass } = await import("../../BP/scripts/perkshop/buy.js");
    const { cardButton, PERK_SHOP_BUTTONS: B } = await import("../../BP/scripts/perkshop/shop.js");
    const { perkSweep } = await import("../../BP/scripts/perkshop/effects.js");
    const { setDropRandom } = await import("../../BP/scripts/perkshop/drops.js");
    const { magnetSweep } = await import("../../BP/scripts/perkshop/magnet.js");
    const { heldKeepCount } = await import("../../BP/scripts/perkshop/keepinv.js");
    const { NOT_POSSIBLE, priceTableText } = await import("../../BP/scripts/perkshop/admin.js");
    const { keepsInventory, ownedLevel, setOwnedLevel, setSwitchedOn, addPass, activePass, setPerkClock, perkSummary } = perks;

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    for (const id of ["world", "pvp", "gens", "eco", "perkshop"]) getModule(id).init();

    const dim = __harness.dimension();
    const inv = (p) => p.getComponent("minecraft:inventory").container;
    const centre = (pos) => ({ x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
    const itemsNear = (loc, r = 1.5) => dim.getEntities({ type: "minecraft:item", location: loc, maxDistance: r });
    async function flush() {
        for (let i = 0; i < 60; i++) await Promise.resolve();
    }
    function count(container, typeId) {
        let n = 0;
        for (let i = 0; i < container.size; i++) if (container.getItem(i)?.typeId === typeId) n += container.getItem(i).amount;
        return n;
    }
    function find(container, typeId) {
        for (let i = 0; i < container.size; i++) if (container.getItem(i)?.typeId === typeId) return container.getItem(i);
        return undefined;
    }
    let spotN = 0;
    function gen(typeId, owner) {
        const pos = { x: 5000 + spotN++ * 10, y: 64, z: 0 };
        deleteGen(dim, pos);
        dim.setBlockType(pos, getGenType(typeId).block);
        setGen(dim, pos, { t: typeId, o: owner.id, n: owner.name });
        return pos;
    }
    // Break a gen the way a player does; the mock has no vanilla drops, so the test spawns them.
    function mineGen(player, pos, drops) {
        __harness.fireBefore("playerBreakBlock", { player, block: dim.getBlock(pos), dimension: dim });
        dim.setBlockType(pos, "minecraft:air");
        __harness.fireAfter("playerBreakBlock", { player, block: dim.getBlock(pos) });
        for (const d of drops) dim.spawnItem(d, centre(pos));
        __harness.runTicks(1);
    }
    function damaged(id, damage) {
        const s = new ItemStack(id, 1);
        s.getComponent("minecraft:durability").damage = damage;
        return s;
    }
    const damageOf = (s) => s.getComponent("minecraft:durability").damage;

    // --- shop ------------------------------------------------------------------------------------

    test("/perks -> card -> buy -> confirm charges the exact price and saves the level at once", async () => {
        const p = __harness.addPlayer({ name: "PerkBuyer" });
        setMoney(p, 100000);
        const def = perkDef("haste");
        const price = perkCfg("haste").prices[0];
        __uiHarness.pick(p, cardButton(p, "haste"));
        __uiHarness.pick(p, B.buyLevel(def, 1, price));
        __uiHarness.respond(p, { selection: 1 }); // confirm: Buy
        __uiHarness.respond(p, { canceled: true }); // the card again, closed
        assert.equal(__harness.runCommand(p, "perks").status, 0);
        __harness.runTicks(1);
        await flush();
        assert.equal(__uiHarness.takeUnansweredFailure(), null);
        assert.equal(getMoney(p), 100000 - price);
        assert.equal(ownedLevel(p, "haste"), 1);
        assert.equal(JSON.parse(p.getDynamicProperty("sg:perks")).l.haste, 1, "written to the player at once");
        assert.ok(p.messages.some((m) => /You bought/.test(m)));
    });

    test("buying without the money is refused: nothing charged, nothing granted", async () => {
        const p = __harness.addPlayer({ name: "PerkPoor" });
        setMoney(p, 1000);
        const def = perkDef("speed");
        __uiHarness.pick(p, cardButton(p, "speed"));
        __uiHarness.pick(p, B.buyLevel(def, 1, perkCfg("speed").prices[0]));
        __uiHarness.respond(p, { selection: 1 });
        __uiHarness.respond(p, { canceled: true });
        __harness.runCommand(p, "perks");
        __harness.runTicks(1);
        await flush();
        assert.equal(__uiHarness.takeUnansweredFailure(), null);
        assert.equal(getMoney(p), 1000);
        assert.equal(ownedLevel(p, "speed"), 0);
        assert.ok(p.messages.some((m) => /You need/.test(m)), p.messages.join(" | "));
    });

    test("a stale confirm is refused: the price changed while the dialog was open", async () => {
        const p = __harness.addPlayer({ name: "PerkStale" });
        setMoney(p, 100000);
        const def = perkDef("jump");
        const shown = perkCfg("jump").prices[0];
        __uiHarness.pick(p, cardButton(p, "jump"));
        __uiHarness.pick(p, B.buyLevel(def, 1, shown));
        __uiHarness.respond(p, { selection: 1 });
        __uiHarness.respond(p, { canceled: true });
        const original = MessageFormData.prototype.show;
        MessageFormData.prototype.show = function (player) {
            MessageFormData.prototype.show = original;
            setPerkCfg("jump", { prices: [shown * 3, 25000] }); // an admin edits the price meanwhile
            return original.call(this, player);
        };
        try {
            __harness.runCommand(p, "perks");
            __harness.runTicks(1);
            await flush();
        } finally {
            MessageFormData.prototype.show = original;
            resetPerkCfg("jump");
        }
        assert.equal(__uiHarness.takeUnansweredFailure(), null);
        assert.equal(getMoney(p), 100000, "nothing charged");
        assert.equal(ownedLevel(p, "jump"), 0);
        assert.ok(p.messages.some((m) => /price changed/.test(m)));
        // and a level that changed underneath is refused the same way
        setOwnedLevel(p, "jump", 1);
        assert.equal(buyLevel(p, "jump", 1, shown).ok, false);
        assert.equal(getMoney(p), 100000);
    });

    // --- unbreakable ------------------------------------------------------------------------------

    test("Unbreakable resets the used tool, never a swapped-in item; level 2 repairs armour", () => {
        const p = __harness.addPlayer({ name: "PerkTool", location: { x: 4000, y: 65, z: 0 } });
        setOwnedLevel(p, "unbreakable", 1);
        const c = inv(p);
        p.selectedSlotIndex = 0;
        const block = dim.getBlock({ x: 4000, y: 64, z: 0 });
        // Mock max durability is 250, so "worn" (repaired on the break itself) starts at 50 damage.
        c.setItem(0, damaged("minecraft:diamond_pickaxe", 60));
        __harness.fireAfter("playerBreakBlock", { player: p, block, itemStackAfterBreak: c.getItem(0) });
        __harness.runTicks(1);
        assert.equal(damageOf(c.getItem(0)), 0, "a worn pickaxe is as new right after the break");

        c.setItem(0, damaged("minecraft:diamond_pickaxe", 10));
        __harness.fireAfter("playerBreakBlock", { player: p, block, itemStackAfterBreak: c.getItem(0) });
        __harness.runTicks(1);
        assert.equal(damageOf(c.getItem(0)), 10, "light wear is not rewritten mid-mining (it would restart the crack)");
        __harness.runTicks(140); // stopped mining; the five-second sweep clears the rest
        assert.equal(damageOf(c.getItem(0)), 0, "light wear is cleared once mining stops");

        c.setItem(0, damaged("minecraft:diamond_pickaxe", 60));
        __harness.fireAfter("playerBreakBlock", { player: p, block, itemStackAfterBreak: c.getItem(0) });
        c.setItem(0, damaged("minecraft:iron_sword", 60)); // swapped before the repair ran
        __harness.runTicks(1);
        assert.equal(c.getItem(0).typeId, "minecraft:iron_sword", "the swapped-in item is still there");
        assert.equal(damageOf(c.getItem(0)), 60, "and it was not touched");

        c.setItem(0, new ItemStack("minecraft:dirt", 5)); // no durability: nothing happens, nothing breaks
        __harness.fireAfter("playerBreakBlock", { player: p, block, itemStackAfterBreak: c.getItem(0) });
        assert.deepEqual(__harness.runTicks(1), []);
        assert.equal(c.getItem(0).amount, 5);

        const equip = p.getComponent("minecraft:equippable");
        equip.setEquipment(EquipmentSlot.Chest, damaged("minecraft:diamond_chestplate", 50));
        __harness.fireAfter("entityHurt", { hurtEntity: p, damage: 2, damageSource: { cause: "fall" } });
        __harness.runTicks(1);
        assert.equal(damageOf(equip.getEquipment(EquipmentSlot.Chest)), 50, "level 1 leaves armour alone");
        setOwnedLevel(p, "unbreakable", 2);
        __harness.fireAfter("entityHurt", { hurtEntity: p, damage: 2, damageSource: { cause: "fall" } });
        __harness.runTicks(1);
        assert.equal(damageOf(equip.getEquipment(EquipmentSlot.Chest)), 0, "level 2 repairs worn armour");
    });

    // --- gen drop perks -----------------------------------------------------------------------------

    test("Auto-Sell pays exactly price x multiplier once, each drop at its GEN's price; an unpriced product stays in the inventory", () => {
        const p = __harness.addPlayer({ name: "PerkSeller", location: { x: 5000, y: 65, z: 0 } });
        setOwnedLevel(p, "autosell", 1);
        const pos = gen("diamond", p);
        const before = getMoney(p);
        const UNPRICED = ["minecraft:stick", "minecraft:rotten_flesh", "minecraft:string"].find((id) => !(getPrice(id) > 0)); // (dirt sells now)
        // The tag decides the price, not the item: a stick tagged by the Diamond Ore gen sells as a diamond.
        const expected = cents(getPrice("minecraft:diamond") * 5 * sellMultiplier(p)); // a fresh player: no carried fraction
        mineGen(p, pos, [new ItemStack("minecraft:diamond", 3), new ItemStack(UNPRICED, 2)]);
        assert.equal(roundMoney(getMoney(p) - before), expected, "paid once, at the gen's price x amount x multiplier");
        assert.equal(count(inv(p), "minecraft:diamond"), 0, "the sold diamonds did not also reach the inventory");
        assert.equal(count(inv(p), UNPRICED), 0, "the stick sold too - it came from the diamond gen");
        assert.equal(itemsNear(centre(pos)).length, 0, "nothing left on the ground");
        __harness.runTicks(100);
        assert.equal(roundMoney(getMoney(p) - before), expected, "never paid twice");
        assert.match(String(p.hud.actionBar), /Auto-sold §f5§a items for/);

        // a gen whose product has no price: its drops are not sold, they reach the inventory, tagged
        const price = getPrice("minecraft:diamond");
        setPrice("minecraft:diamond", 0);
        const paid = getMoney(p);
        mineGen(p, gen("diamond", p), [new ItemStack("minecraft:diamond", 2)]);
        assert.equal(getMoney(p), paid, "nothing sold");
        assert.equal(find(inv(p), "minecraft:diamond")?.amount, 2, "the unpriced drop still reaches the inventory");
        assert.equal(isGenItem(find(inv(p), "minecraft:diamond")), true, "tagged like any gen drop");
        setPrice("minecraft:diamond", price);
        inv(p).clearAll();
    });

    test("Auto-Sell carries the fraction of a cent: ten blocks sold one by one at 1.1x pay what one sale of ten would", () => {
        const p = __harness.addPlayer({ name: "PerkCents", location: { x: 5000, y: 65, z: 0 } });
        setOwnedLevel(p, "autosell", 1);
        setOwnedLevel(p, "sellboost", 1);
        assert.ok(Math.abs(sellMultiplier(p) - 1.1) < 1e-9);
        const each = getPrice("minecraft:cobblestone") * 1.1; // the live price has cents: $0.14 x 1.1 = $0.154
        assert.notEqual(cents(each) * 10, cents(each * 10), "sanity: rounding each sale would lose money here");
        const before = getMoney(p);
        for (let i = 0; i < 10; i++) mineGen(p, gen("cobblestone", p), [new ItemStack("minecraft:cobblestone", 1)]);
        assert.equal(roundMoney(getMoney(p) - before), cents(each * 10));
    });

    test("Sell Boost multiplies into sellMultiplier() and switches off", () => {
        const p = __harness.addPlayer({ name: "PerkBoost" });
        const base = sellMultiplier(p);
        setOwnedLevel(p, "sellboost", 3);
        assert.ok(Math.abs(sellMultiplier(p) - base * 1.5) < 1e-9);
        setSwitchedOn(p, "sellboost", false);
        assert.ok(Math.abs(sellMultiplier(p) - base) < 1e-9);
    });

    test("Double Drops (seeded) adds a tagged copy of every drop; a miss adds nothing", () => {
        const p = __harness.addPlayer({ name: "PerkDouble", location: { x: 5000, y: 65, z: 0 } });
        setOwnedLevel(p, "doubledrops", 1);
        try {
            setDropRandom(() => 0.05); // under 10%
            mineGen(p, gen("coal", p), [new ItemStack("minecraft:coal", 2)]);
            assert.equal(count(inv(p), "minecraft:coal"), 4);
            assert.deepEqual(find(inv(p), "minecraft:coal").getLore(), [genLore("Coal Ore")]);
            inv(p).clearAll();
            setDropRandom(() => 0.5);
            mineGen(p, gen("coal", p), [new ItemStack("minecraft:coal", 2)]);
            assert.equal(count(inv(p), "minecraft:coal"), 2);
        } finally {
            setDropRandom(undefined);
        }
    });

    test("Auto-Smelt keeps the gen tag, never lowers the value, and runs before Auto-Sell", () => {
        const p = __harness.addPlayer({ name: "PerkSmelt", location: { x: 5000, y: 65, z: 0 } });
        setOwnedLevel(p, "autosmelt", 1);
        mineGen(p, gen("iron", p), [new ItemStack("minecraft:raw_iron", 2)]);
        const ingot = find(inv(p), "minecraft:iron_ingot");
        assert.equal(ingot?.amount, 2);
        assert.deepEqual(ingot.getLore(), [genLore("Iron Ore")], "still sellable");
        assert.equal(count(inv(p), "minecraft:raw_iron"), 0);
        mineGen(p, gen("oak_log", p), [new ItemStack("minecraft:oak_log", 1)]);
        assert.equal(count(inv(p), "minecraft:oak_log"), 1, "a log is not turned into charcoal worth less (or nothing)");
        setOwnedLevel(p, "autosell", 1);
        const before = getMoney(p);
        mineGen(p, gen("iron", p), [new ItemStack("minecraft:raw_iron", 2)]);
        assert.equal(roundMoney(getMoney(p) - before), cents(getPrice("minecraft:iron_ingot") * 2 * sellMultiplier(p)), "sold as ingots");
    });

    test("the gens hook leaves a player without drop perks on the original path", () => {
        const p = __harness.addPlayer({ name: "PerkNone", location: { x: 5000, y: 65, z: 0 } });
        const before = getMoney(p);
        mineGen(p, gen("coal", p), [new ItemStack("minecraft:coal", 1)]);
        assert.equal(count(inv(p), "minecraft:coal"), 1);
        assert.equal(getMoney(p), before);
    });

    // --- effects and passes -------------------------------------------------------------------------

    function spyEffects(p) {
        const store = new Map();
        const log = [];
        p.getEffect = (t) => store.get(t);
        p.addEffect = (t, duration, opts) => {
            log.push({ t, duration, opts });
            store.set(t, { typeId: t, amplifier: opts?.amplifier ?? 0, duration });
            return store.get(t);
        };
        p.removeEffect = (t) => store.delete(t);
        return { store, log };
    }

    test("effect perks are applied (no particles), stripped on switch-off, and a potion survives", () => {
        const p = __harness.addPlayer({ name: "PerkEffects" });
        const { store, log } = spyEffects(p);
        setOwnedLevel(p, "haste", 2);
        perkSweep();
        assert.equal(store.get("haste")?.amplifier, 1);
        assert.equal(log.at(-1).opts.showParticles, false);
        setSwitchedOn(p, "haste", false);
        perkSweep();
        assert.equal(store.has("haste"), false, "switched off = gone");

        store.set("speed", { typeId: "speed", amplifier: 1, duration: 3000 }); // a Speed II potion
        setOwnedLevel(p, "speed", 1);
        perkSweep();
        assert.deepEqual(store.get("speed"), { typeId: "speed", amplifier: 1, duration: 3000 }, "not cut short");
        setSwitchedOn(p, "speed", false);
        perkSweep();
        assert.ok(store.has("speed"), "switching the perk off leaves the potion alone");
    });

    test("a timed pass runs on the (injected) real-time clock and its effect goes when it expires", () => {
        const p = __harness.addPlayer({ name: "PerkPass" });
        const { store } = spyEffects(p);
        let t = 1_000_000_000_000;
        setPerkClock(() => t);
        try {
            assert.equal(addPass(p, "nightvision", 1, 1).ok, true);
            perkSweep();
            assert.equal(store.get("night_vision")?.duration, 600);
            t += 3600 * 1000 - 1000;
            perkSweep();
            assert.ok(store.has("night_vision"), "still running a second before the hour");
            t += 2000;
            perkSweep();
            assert.equal(store.has("night_vision"), false, "stripped on expiry");
            assert.deepEqual(perkSummary(p).p, {}, "the record is tidied");
            assert.ok(p.messages.some((m) => /pass has run out/.test(m)));

            setMoney(p, 1_000_000);
            const pass = perkCfg("keepinv").passes[0];
            assert.equal(buyPass(p, "keepinv", 0, pass).ok, true);
            assert.equal(buyPass(p, "keepinv", 0, pass).ok, true, "the same pass again stacks");
            assert.equal(getMoney(p), 1_000_000 - 2 * pass.price);
            assert.equal(activePass(p, "keepinv").u, t + 2 * pass.hours * 3600 * 1000);
            assert.equal(keepsInventory(p), true);
            t += 2 * pass.hours * 3600 * 1000;
            assert.equal(keepsInventory(p), false, "ran out, also while nobody looked");
        } finally {
            setPerkClock(undefined);
        }
    });

    test("a perk granted through giveReward (crates, quests, codes, dailies)", () => {
        const p = __harness.addPlayer({ name: "PerkReward" });
        assert.equal(giveReward(p, { type: "perk", perk: "magnet", level: 2 }), true);
        assert.equal(ownedLevel(p, "magnet"), 2);
        assert.equal(giveReward(p, { type: "perk", perk: "keepinv", level: 1, hours: 24 }), true);
        assert.ok(activePass(p, "keepinv"));
        assert.equal(giveReward(p, { type: "perk", perk: "nope" }), false);
        assert.match(describeReward({ type: "perk", perk: "magnet", level: 2 }), /Magnet II perk/);
        assert.match(describeReward({ type: "perk", perk: "keepinv", level: 1, hours: 24 }), /Keep Inventory 24h pass/);
    });

    // --- magnet ---------------------------------------------------------------------------------------

    test("Magnet pulls only items a second old lying where the owner can build", () => {
        const p = __harness.addPlayer({ name: "PerkMagnet", location: { x: 1000, y: 65, z: 0 } });
        createRegion("perkmagnetzone", dim, { x: 1003, y: 60, z: -2 }, { x: 1006, y: 70, z: 2 });
        setFlag("perkmagnetzone", "build", false);
        setOwnedLevel(p, "magnet", 1);
        const free = dim.spawnItem(new ItemStack("minecraft:stone", 1), { x: 1002, y: 65, z: 0 });
        const guarded = dim.spawnItem(new ItemStack("minecraft:stone", 1), { x: 1004, y: 65, z: 0 });
        const t = system.currentTick;
        magnetSweep(t);
        assert.deepEqual(free.location, { x: 1002, y: 65, z: 0 }, "too young on first sight");
        magnetSweep(t + 20);
        assert.deepEqual(free.location, p.location, "pulled to the owner");
        assert.deepEqual(guarded.location, { x: 1004, y: 65, z: 0 }, "never out of a no-build zone");
    });

    test("Keep Inventory returns exactly the dropped items once and leaves older items alone", () => {
        const p = __harness.addPlayer({ name: "PerkKeeper", location: { x: 2000, y: 65, z: 0 } });
        const other = __harness.addPlayer({ name: "PerkNoKeep" });
        setOwnedLevel(p, "keepinv", 1);
        assert.equal(keepsInventory(p), true);
        assert.equal(keepsInventory(other), false);
        const old = dim.spawnItem(new ItemStack("minecraft:cobblestone", 7), { x: 2001, y: 65, z: 0 });
        __harness.runTicks(12); // the background scan has seen the old item
        dim.spawnItem(new ItemStack("minecraft:diamond_sword", 1), p.location);
        dim.spawnItem(new ItemStack("minecraft:dirt", 10), p.location);
        dim.spawnItem(new ItemStack("minecraft:diamond_helmet", 1), p.location);
        __harness.fireAfter("entityDie", { deadEntity: p, damageSource: { cause: "fall" } });
        __harness.runTicks(10);
        assert.equal(heldKeepCount(p.id), 3);
        assert.equal(old.isValid, true, "an item lying there before the death is not taken");
        assert.equal(itemsNear(p.location, 0.5).length, 0, "the death drops are off the ground");
        assert.ok(p.getDynamicProperty("sg:perkkeep"), "crash fallback written");
        inv(p).clearAll();
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: false });
        assert.equal(count(inv(p), "minecraft:diamond_sword"), 1);
        assert.equal(count(inv(p), "minecraft:dirt"), 10);
        assert.equal(p.getComponent("minecraft:equippable").getEquipment(EquipmentSlot.Head)?.typeId, "minecraft:diamond_helmet", "armour goes back on");
        assert.equal(p.getDynamicProperty("sg:perkkeep"), undefined, "fallback cleared once the real items are back");
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: false });
        __harness.runTicks(10);
        assert.equal(count(inv(p), "minecraft:dirt"), 10, "given once, not twice");
    });

    // --- duels (last: a duel leaves timers running) ----------------------------------------------------

    test("in a duel: no Keep Inventory and no Magnet", async () => {
        setPvp("duelCountdownSeconds", 1);
        const admin = __harness.addPlayer({ name: "PerkArenaAdmin", op: true, location: { x: 3000, y: 65, z: 3000 } });
        __harness.runCommand(admin, "duelarena create perkring");
        __harness.runTicks(1);
        __harness.runCommand(admin, "duelarena pos1 perkring");
        __harness.runTicks(1);
        admin.location = { x: 3010, y: 65, z: 3000 };
        __harness.runCommand(admin, "duelarena pos2 perkring");
        __harness.runTicks(1);
        const a = __harness.addPlayer({ name: "PerkDuelA", location: { x: 3100, y: 65, z: 3100 } });
        const b = __harness.addPlayer({ name: "PerkDuelB", location: { x: 3120, y: 65, z: 3100 } });
        setOwnedLevel(a, "magnet", 2);
        setOwnedLevel(b, "keepinv", 1);
        __uiHarness.pick(b, "§aAccept");
        __harness.runCommand(a, "duel PerkDuelB");
        __harness.runTicks(1);
        await flush();
        assert.ok(inDuel(a) && inDuel(b), "the duel started");
        __harness.runTicks(40);

        const at = { x: a.location.x + 2, y: a.location.y, z: a.location.z };
        assert.equal(canBuild(a, dim, { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) }), true, "only the duel can stop it");
        const loot = dim.spawnItem(new ItemStack("minecraft:stone", 1), at);
        magnetSweep(system.currentTick);
        magnetSweep(system.currentTick + 40);
        assert.deepEqual(loot.location, at, "no pulling during a duel");

        assert.equal(keepsInventory(b), false, "no Keep Inventory in a duel");
        dim.spawnItem(new ItemStack("minecraft:iron_sword", 1), b.location);
        __harness.fireAfter("entityDie", { deadEntity: b, damageSource: { damagingEntity: a } });
        __harness.runTicks(10);
        assert.equal(heldKeepCount(b.id), 0, "the duel returns the gear, not the perk");
    });

    test("Admin > Perk Shop: edit a perk's prices/levels, then give a player a level and a pass", async () => {
        const { PERKS } = await import("../../BP/scripts/perkshop/catalog.js");
        const { world } = await import("../mock/server.js");
        const admin = __harness.addPlayer({ name: "PerkAdmin", op: true });
        const target = __harness.addPlayer({ name: "PerkTarget" });
        const open = () => getModule("perkshop").adminMenu.open(admin, undefined);

        __uiHarness.respond(admin, { selection: PERKS.findIndex((d) => d.id === "haste") });
        __uiHarness.pick(admin, "On/off, levels, prices");
        __uiHarness.respond(admin, { formValues: [true, 2, "12000", "80k", "400000"] });
        __uiHarness.respond(admin, { canceled: true });
        await open();
        await flush();
        assert.equal(__uiHarness.takeUnansweredFailure(), null);
        assert.equal(perkCfg("haste").maxLevel, 2);
        assert.equal(perkCfg("haste").prices[1], 80000);
        resetPerkCfg("haste");

        __uiHarness.pick(admin, "§2Give / remove perks\n§8for an online player");
        __uiHarness.respond(admin, { formValues: [world.getAllPlayers().findIndex((p) => p.id === target.id)] });
        __uiHarness.respond(admin, { selection: PERKS.findIndex((d) => d.id === "magnet") });
        __uiHarness.respond(admin, { formValues: [1, "2", 2] });
        __uiHarness.respond(admin, { canceled: true });
        await open();
        await flush();
        assert.equal(__uiHarness.takeUnansweredFailure(), null);
        assert.equal(ownedLevel(target, "magnet"), 1);
        assert.equal(activePass(target, "magnet")?.l, 2);

        setPerkCfg("magnet", { enabled: false });
        assert.equal(perks.perkLevel(target, "magnet"), 0, "switched off by the admin = off for everyone");
        resetPerkCfg("magnet");
    });

    test("admin screen says plainly what cannot be a perk; menu entry and /perks exist", () => {
        assert.match(NOT_POSSIBLE, /Flight/);
        assert.match(NOT_POSSIBLE, /chat ranks/);
        assert.doesNotMatch(NOT_POSSIBLE, /stable|no chat event/);
        assert.match(priceTableText(), /Keep Inventory/);
        const mod = getModule("perkshop");
        assert.equal(mod.playerMenu.group, "economy");
        assert.equal(mod.playerMenu.text, "Perk Shop");
        assert.ok(__harness.listCommands().some((c) => c.name === "sg:perks"));
    });

    await run();
}

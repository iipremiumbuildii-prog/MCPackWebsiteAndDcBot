// Scenario tests for upkeep/ (Clear Lag, Item Stacker, Mob Stacker, resetting Mines). SKIPs
// cleanly if the module has not been written yet. Run:
//   node --import ../register.mjs harness/tests/scenario.upkeep.test.mjs
// NOT covered here (time-boxed out of this pass): the admin settings modals themselves (only the
// setters they call are exercised - see other scenario files for the modal-answering pattern);
// Mob Stacker's "ridden" exclusion only checks the mock's own getComponent stub, since the mock
// does not model minecraft:riding/rideable generically.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const UPKEEP_INDEX = fileURLToPath(new URL("../../BP/scripts/upkeep/index.js", import.meta.url));
if (!existsSync(UPKEEP_INDEX)) {
    test("SKIP upkeep (no BP/scripts/upkeep/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");
    const regions = await import("../../BP/scripts/world/regions.js");
    const { getSelection, setPos1, setPos2 } = await import("../../BP/scripts/we/selection.js");
    await import("../../BP/scripts/upkeep/index.js");
    const clearlag = await import("../../BP/scripts/upkeep/clearlag.js");
    const store = await import("../../BP/scripts/upkeep/store.js");
    const util = await import("../../BP/scripts/upkeep/util.js");
    const itemstacker = await import("../../BP/scripts/upkeep/itemstacker.js");
    const mobstacker = await import("../../BP/scripts/upkeep/mobstacker.js");
    const minesStore = await import("../../BP/scripts/upkeep/mines_store.js");
    const minesReset = await import("../../BP/scripts/upkeep/mines_reset.js");
    const minesHologram = await import("../../BP/scripts/upkeep/mines_hologram.js");
    const minesMenu = await import("../../BP/scripts/upkeep/mines_menu.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("upkeep").init();

    const dim = __harness.dimension();

    // A controllable wall clock (see upkeep/util.js setClock, the same pattern quests/clock.js
    // uses) - Clear Lag's schedule and a mine's "every N minutes" both use real time so they
    // survive a restart, which a test cannot wait out for real.
    let T = 1_700_000_000_000;
    util.setClock(() => T);

    // Advance both the fake wall clock and real ticks together, one second (20 ticks) at a time -
    // the countdown clocks read real time, so a test has to move both in step to see it move at
    // all (see the mine tests below, which jump T by more but never rely on sub-second timing).
    function advance(seconds) {
        for (let i = 0; i < seconds; i++) {
            T += 1000;
            __harness.runTicks(20);
        }
    }

    // Nothing here should run on its own until a test turns it on.
    store.setClearlag({ enabled: false, intervalMinutes: 0 });
    store.setItemStacker({ enabled: false });
    store.setMobStacker({ enabled: false });

    // -------------------------------------------------------------------------------------
    // Clear Lag
    // -------------------------------------------------------------------------------------
    test("clear lag: countdown warnings, removal, and every protection", () => {
        store.setClearlag({
            enabled: true,
            intervalMinutes: 0,
            keepAgeSeconds: 30,
            keepGenItems: true,
            clearXp: true,
            clearArrows: true,
            clearHostileMobs: true,
            respectZones: true,
        });

        const track = (e) => __harness.fireAfter("entitySpawn", { entity: e, cause: "Spawned" });

        const oldItem = dim.spawnItem(new ItemStack("minecraft:cobblestone", 5), { x: 0, y: 5, z: 0 });
        track(oldItem);

        const namedItem = dim.spawnItem(new ItemStack("minecraft:diamond", 1), { x: 1, y: 5, z: 0 });
        namedItem.nameTag = "Precious";
        track(namedItem);

        const genItem = dim.spawnItem(tagGenItem(new ItemStack("minecraft:coal", 1), "Coal"), { x: 2, y: 5, z: 0 });
        track(genItem);

        regions.createRegion("clearlagZone", dim, { x: 10, y: 0, z: 10 }, { x: 15, y: 10, z: 15 });
        const zonedItem = dim.spawnItem(new ItemStack("minecraft:cobblestone", 5), { x: 12, y: 5, z: 12 });
        track(zonedItem);

        const orb = __harness.spawnEntity("minecraft:xp_orb", "minecraft:overworld", { x: 3, y: 5, z: 0 });
        track(orb);
        const arrow = __harness.spawnEntity("minecraft:arrow", "minecraft:overworld", { x: 4, y: 5, z: 0 });
        track(arrow);
        const zombie = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 5, y: 5, z: 0 });
        const namedZombie = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 6, y: 5, z: 0 });
        namedZombie.nameTag = "Bob";

        // Age everything spawned so far past the 30 second keep-age window.
        __harness.runTicks(700);

        // Spawned AFTER ageing: must be protected by keepAgeSeconds.
        const freshItem = dim.spawnItem(new ItemStack("minecraft:cobblestone", 3), { x: 7, y: 5, z: 0 });
        track(freshItem);

        clearlag.triggerNow();
        advance(9); // 9 of the 10 countdown seconds
        let msgs = __harness.worldMessages();
        assert.ok(msgs.some((m) => /Clear Lag in.*10.*seconds/i.test(m)), "the 10 second warning should have gone out");
        assert.equal(oldItem.isValid, true, "nothing is removed before the countdown reaches zero");

        advance(2); // past zero; the sweep job runs and reports in the same batch
        msgs = __harness.worldMessages();
        assert.ok(msgs.some((m) => /Removed.*\d+.*items/.test(m)), "the sweep should report how many items it removed");

        assert.equal(oldItem.isValid, false, "an old, unprotected item should be removed");
        assert.equal(namedItem.isValid, true, "a custom-named item must be kept");
        assert.equal(genItem.isValid, true, "a generator item must be kept when keepGenItems is on");
        assert.equal(zonedItem.isValid, true, "an item inside a protected zone must be kept when respectZones is on");
        assert.equal(freshItem.isValid, true, "an item younger than keepAgeSeconds must be kept");
        assert.equal(orb.isValid, false, "an XP orb should be cleared when its toggle is on");
        assert.equal(arrow.isValid, false, "a stuck arrow should be cleared when its toggle is on");
        assert.equal(zombie.isValid, false, "an unnamed hostile mob should be cleared when its toggle is on");
        assert.equal(namedZombie.isValid, true, "a named hostile mob must be kept");

        store.setClearlag({ enabled: false, intervalMinutes: 0 });
    });

    test("clear lag: keepAgeSeconds and the toggle-off types are left alone by default", () => {
        store.setClearlag({ enabled: true, intervalMinutes: 0, clearXp: false, clearArrows: false, clearHostileMobs: false });
        const orb = __harness.spawnEntity("minecraft:xp_orb", "minecraft:overworld", { x: 3, y: 5, z: 50 });
        __harness.fireAfter("entitySpawn", { entity: orb, cause: "Spawned" });
        __harness.runTicks(700);
        clearlag.triggerNow();
        advance(11);
        assert.equal(orb.isValid, true, "an XP orb must be left alone while its toggle is off");
        store.setClearlag({ enabled: false, intervalMinutes: 0 });
    });

    // -------------------------------------------------------------------------------------
    // Item Stacker
    // -------------------------------------------------------------------------------------
    test("item stacker: merges without losing or duplicating a single item, and respects max stack size", () => {
        store.setItemStacker({ enabled: true, radius: 5, intervalSeconds: 1, labelCounts: true });
        const amounts = [40, 40, 40]; // total 120, cobblestone maxAmount 64 -> should become two stacks (64 + 56)
        const originals = amounts.map((n, i) => dim.spawnItem(new ItemStack("minecraft:cobblestone", n), { x: 500 + i * 0.2, y: 65, z: 500 }));
        const totalBefore = amounts.reduce((a, b) => a + b, 0);

        __harness.runTicks(20);

        assert.ok(originals.every((e) => !e.isValid), "every original entity should have been replaced");
        const survivors = dim.getEntities({ type: "minecraft:item" }).filter((e) => Math.abs(e.location.x - 500) < 3 && e.location.z === 500);
        assert.ok(survivors.length >= 1 && survivors.length < originals.length, "the merge should leave fewer entities than it started with");
        const totalAfter = survivors.reduce((a, e) => a + e.getComponent("minecraft:item").itemStack.amount, 0);
        assert.equal(totalAfter, totalBefore, "no item should ever be lost or duplicated by a merge");
        assert.ok(survivors.every((e) => e.getComponent("minecraft:item").itemStack.amount <= 64), "no merged stack may exceed its real max stack size");
        assert.ok(survivors.some((e) => /x\d+/.test(e.nameTag ?? "")), "a merged stack should carry a count label");

        store.setItemStacker({ enabled: false });
    });

    test("item stacker: leaves items that cannot actually stack together alone", () => {
        store.setItemStacker({ enabled: true, radius: 5, intervalSeconds: 1 });
        const a = dim.spawnItem(new ItemStack("minecraft:iron_ingot", 5), { x: 520, y: 65, z: 520 });
        const named = new ItemStack("minecraft:iron_ingot", 5);
        named.nameTag = "Special Ingot";
        const b = dim.spawnItem(named, { x: 520.2, y: 65, z: 520 });

        __harness.runTicks(20);

        assert.equal(a.isValid, true, "a differently-named item must not be folded into another stack");
        assert.equal(b.isValid, true);
        store.setItemStacker({ enabled: false });
    });

    // -------------------------------------------------------------------------------------
    // Mob Stacker
    // -------------------------------------------------------------------------------------
    test("mob stacker: builds a count and respects the max stack size", () => {
        store.setMobStacker({ enabled: true, radius: 6, intervalSeconds: 1, maxStack: 3, allowTypes: [], denyTypes: [] });
        const mobs = [0, 1, 2, 3, 4].map((i) => __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 600 + i * 0.5, y: 65, z: 600 }));

        __harness.runTicks(20);

        const alive = mobs.filter((m) => m.isValid);
        assert.ok(alive.length >= 2, "5 mobs capped at a max stack of 3 must end up as at least two entities");
        const total = alive.reduce((a, m) => a + mobstacker.countOf(m), 0);
        assert.equal(total, 5, "the total count across every surviving entity must equal the number of mobs that went in");
        assert.ok(alive.every((m) => mobstacker.countOf(m) <= 3), "no single entity may claim more than the configured max stack");
        assert.ok(alive.some((m) => /§eZombie §fx\d+/.test(m.nameTag ?? "")), "a stacked mob should show its count in its name tag");

        store.setMobStacker({ enabled: false });
    });

    test("mob stacker: every exclusion keeps a mob out of the merge", () => {
        store.setMobStacker({ enabled: true, radius: 8, intervalSeconds: 1, maxStack: 64, allowTypes: [], denyTypes: [] });

        const anchor = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 650, y: 65, z: 650 });

        const named = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 650.2, y: 65, z: 650 });
        named.nameTag = "Boss Zombie";

        const tamed = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 650.4, y: 65, z: 650 });
        tamed.getComponent = (id) => (id === "minecraft:is_tamed" ? {} : undefined);
        tamed.hasComponent = (id) => tamed.getComponent(id) !== undefined;

        const leashed = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 650.6, y: 65, z: 650 });
        leashed.getComponent = (id) => (id === "minecraft:leashable" ? { isLeashed: true } : undefined);

        const ridden = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 650.8, y: 65, z: 650 });
        const rider = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 650.8, y: 65, z: 650 });
        rider.getComponent = (id) => (id === "minecraft:riding" ? { entityRidingOn: ridden } : undefined);
        rider.nameTag = "Rider"; // keep the rider itself out of the merge so it does not confuse the count

        const villager = __harness.spawnEntity("minecraft:villager", "minecraft:overworld", { x: 651, y: 65, z: 650 });
        const denied = __harness.spawnEntity("minecraft:skeleton", "minecraft:overworld", { x: 651.2, y: 65, z: 650 });
        store.setMobStacker({ enabled: true, radius: 8, intervalSeconds: 1, maxStack: 64, allowTypes: [], denyTypes: ["minecraft:skeleton"] });
        const item = dim.spawnItem(new ItemStack("minecraft:stone", 1), { x: 650.1, y: 65, z: 650.1 });

        __harness.runTicks(20);

        assert.equal(named.isValid, true, "a custom-named mob must never be stacked");
        assert.equal(tamed.isValid, true, "a tamed mob must never be stacked");
        assert.equal(leashed.isValid, true, "a leashed mob must never be stacked");
        assert.equal(ridden.isValid, true, "a ridden mob must never be stacked");
        assert.equal(rider.isValid, true, "the rider itself is named and untouched here");
        assert.equal(villager.isValid, true, "villagers are never stacked, allow/deny list or not");
        assert.equal(denied.isValid, true, "a type on the deny list must never be stacked");
        assert.equal(item.isValid, true, "a dropped item must never be treated as a mob");
        assert.equal(anchor.isValid, true, "the one ordinary zombie had nothing left to merge with");
        assert.equal(mobstacker.countOf(anchor), 1, "an unmerged mob keeps a count of one");

        store.setMobStacker({ enabled: false });
    });

    test("mob stacker: a stacked mob's death spawns a replacement with count - 1", () => {
        store.setMobStacker({ enabled: false });
        const stacked = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 700, y: 65, z: 700 });
        stacked.setDynamicProperty(mobstacker.COUNT_KEY, 4);
        const before = new Set(dim.getEntities({ type: "minecraft:zombie" }).map((e) => e.id));

        __harness.fireAfter("entityDie", { deadEntity: stacked, damageSource: {} });

        const spawned = dim.getEntities({ type: "minecraft:zombie" }).filter((e) => !before.has(e.id));
        assert.equal(spawned.length, 1, "exactly one replacement should appear");
        assert.equal(mobstacker.countOf(spawned[0]), 3, "the replacement should carry count - 1");

        const lone = __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 701, y: 65, z: 700 });
        const before2 = new Set(dim.getEntities({ type: "minecraft:zombie" }).map((e) => e.id));
        __harness.fireAfter("entityDie", { deadEntity: lone, damageSource: {} });
        const spawned2 = dim.getEntities({ type: "minecraft:zombie" }).filter((e) => !before2.has(e.id));
        assert.equal(spawned2.length, 0, "a lone mob's death (count of one) must not spawn anything");
    });

    // -------------------------------------------------------------------------------------
    // Mines
    // -------------------------------------------------------------------------------------
    test("mine pattern: the weighted mix follows the given percentages (seeded)", () => {
        const pattern = minesStore.fromStoredPattern([
            { id: "minecraft:stone", states: {}, weight: 70 },
            { id: "minecraft:coal_ore", states: {}, weight: 30 },
        ]);
        let seed = 42;
        const originalRandom = Math.random;
        Math.random = () => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed / 0x7fffffff;
        };
        const counts = { "minecraft:stone": 0, "minecraft:coal_ore": 0 };
        for (let i = 0; i < 3000; i++) counts[pattern.pick().type.id]++;
        Math.random = originalRandom;
        const stoneShare = counts["minecraft:stone"] / 3000;
        assert.ok(stoneShare > 0.6 && stoneShare < 0.8, `expected roughly 70% stone, got ${(stoneShare * 100).toFixed(1)}%`);
    });

    test("mine: create from a WorldEdit selection fills the box with the chosen mix", async () => {
        const admin = __harness.addPlayer({ name: "MineAdmin", op: true, location: { x: 100, y: 65, z: 100 } });
        setPos1(admin, { x: 100, y: 64, z: 100 });
        setPos2(admin, { x: 104, y: 68, z: 104 });
        assert.ok(getSelection(admin), "sanity: the selection exists before the mine is created");

        __uiHarness.pick(admin, "§aCreate Mine");
        __uiHarness.pick(admin, "From WorldEdit selection");
        __uiHarness.respond(admin, { formValues: ["shaft1", "70%stone,30%coal_ore", 1, 0] });
        __uiHarness.respond(admin, { selection: 1 }); // "yes" to setting the safe spot
        __uiHarness.respond(admin, { canceled: true }); // the re-shown Mines list

        await minesMenu.openMinesMenu(admin, undefined);

        const mine = minesStore.getMine("shaft1");
        assert.ok(mine, "the mine should have been created");
        assert.equal(mine.dim, "minecraft:overworld");
        assert.deepEqual(mine.min, { x: 100, y: 64, z: 100 });
        assert.deepEqual(mine.max, { x: 104, y: 68, z: 104 });
        assert.deepEqual(mine.safe, { x: 100, y: 65, z: 100 });

        __harness.runTicks(2); // let the automatic fill-on-create job run
        for (const pos of [{ x: 100, y: 64, z: 100 }, { x: 102, y: 66, z: 102 }, { x: 104, y: 68, z: 104 }]) {
            const id = dim.getBlock(pos).typeId;
            assert.ok(id === "minecraft:stone" || id === "minecraft:coal_ore", `expected the mix at ${JSON.stringify(pos)}, got ${id}`);
        }
        assert.ok(__harness.worldMessages().some((m) => /"shaft1" is ready/.test(m)));

        mine.paused = true; // stop its own timer from interfering with later tests
        minesStore.saveMines();
    });

    test("mine: resets on its timer, warns the area, and teleports players out first", () => {
        const safeSpot = { x: 300, y: 70, z: 300 };
        const mine = minesStore.addMine({
            name: "timedmine",
            dim: "minecraft:overworld",
            min: { x: 200, y: 60, z: 200 },
            max: { x: 202, y: 62, z: 202 },
            pattern: [{ id: "minecraft:stone", states: {}, weight: 1 }],
            resetMinutes: 1,
            resetPercent: 0,
            safe: safeSpot,
            paused: false,
            nextResetAt: undefined,
        });
        dim.setBlockType({ x: 201, y: 61, z: 201 }, "minecraft:dirt");
        const miner = __harness.addPlayer({ name: "Miner", op: false, location: { x: 201, y: 61, z: 201 } });

        __harness.runTicks(20); // arms the schedule: nextResetAt = T + 60000
        assert.ok(mine.nextResetAt !== undefined);

        T += 45000; // 15s left - outside the 10s warning window
        __harness.runTicks(20);
        assert.deepEqual(miner.location, { x: 201, y: 61, z: 201 }, "not moved before the warning window");

        T += 6000; // 9s left - inside the warning window
        __harness.runTicks(20);
        assert.ok(
            __harness.worldMessages().some((m) => /"timedmine" resets in/.test(m)),
            "the area should have been warned",
        );
        assert.deepEqual(miner.location, { x: 201, y: 61, z: 201 }, "still not moved - the warning is not the reset");

        T += 10000; // past zero
        __harness.runTicks(20);
        assert.deepEqual(miner.location, safeSpot, "a player still inside must be moved to the safe spot");
        assert.equal(dim.getBlock({ x: 201, y: 61, z: 201 }).typeId, "minecraft:stone", "the mine should have been refilled");
        assert.ok(__harness.worldMessages().some((m) => /"timedmine" has been reset/.test(m)));
        assert.ok(mine.nextResetAt > T - 1000, "the timer should have been rearmed for the next cycle");

        mine.paused = true;
        minesStore.saveMines();
    });

    test("mine: also resets when the sampled percent-mined trigger is exceeded", () => {
        const mine = minesStore.addMine({
            name: "pctmine",
            dim: "minecraft:overworld",
            min: { x: 220, y: 60, z: 220 },
            max: { x: 223, y: 63, z: 223 }, // 4x4x4 = 64 blocks
            pattern: [{ id: "minecraft:stone", states: {}, weight: 1 }],
            resetMinutes: 0,
            resetPercent: 50,
            safe: undefined,
            paused: false,
            nextResetAt: undefined,
        });
        let stoneLeft = 0;
        for (let x = 220; x <= 223; x++) {
            for (let y = 60; y <= 63; y++) {
                for (let z = 220; z <= 223; z++) {
                    // Leave one in four blocks as stone (16 of 64, 75% air) - well past the 50% trigger.
                    const keep = (x + y + z) % 4 === 0;
                    dim.setBlockType({ x, y, z }, keep ? "minecraft:stone" : "minecraft:air");
                    if (keep) stoneLeft++;
                }
            }
        }
        assert.ok(stoneLeft > 0 && stoneLeft < 64);

        __harness.runTicks(20); // samples the box, sees >=50% mined, arms a 10s forced reset
        T += 10000;
        __harness.runTicks(20); // the forced reset runs

        let stoneNow = 0;
        for (let x = 220; x <= 223; x++) {
            for (let y = 60; y <= 63; y++) {
                for (let z = 220; z <= 223; z++) {
                    if (dim.getBlock({ x, y, z }).typeId === "minecraft:stone") stoneNow++;
                }
            }
        }
        assert.equal(stoneNow, 64, "every block should be back to the pattern after the percent-mined reset");

        mine.paused = true;
        minesStore.saveMines();
    });

    test("mine: the countdown label spawns once, dedupes, and is respawned after being removed", () => {
        const mine = { name: "holotest", min: { x: 400, y: 64, z: 400 }, max: { x: 404, y: 68, z: 404 } };

        minesHologram.ensureHologram(mine, dim, "Hello");
        let ents = dim.getEntities({ type: "sg:hologram", tags: ["sgmine:holotest"] });
        assert.equal(ents.length, 1);
        assert.equal(ents[0].nameTag, "Hello");

        const dupe = dim.spawnEntity("sg:hologram", { x: 401, y: 65, z: 401 });
        dupe.addTag("sgmine:holotest");
        minesHologram.ensureHologram(mine, dim, "Hello2");
        ents = dim.getEntities({ type: "sg:hologram", tags: ["sgmine:holotest"] });
        assert.equal(ents.length, 1, "a duplicate label must be pruned back down to one");
        assert.equal(ents[0].nameTag, "Hello2");

        minesHologram.removeHologram(mine, dim);
        assert.equal(dim.getEntities({ type: "sg:hologram", tags: ["sgmine:holotest"] }).length, 0);

        minesHologram.ensureHologram(mine, dim, "Back again");
        ents = dim.getEntities({ type: "sg:hologram", tags: ["sgmine:holotest"] });
        assert.equal(ents.length, 1, "the label should be respawned once its entity is gone");
        assert.equal(ents[0].nameTag, "Back again");
    });

    test("mine: the reset job respects its per-tick block budget", () => {
        const min = { x: 1000, y: -60, z: 1000 };
        const max = { x: 1013, y: -49, z: 1013 }; // 14 x 12 x 14 = 2352 blocks, over the mock's 2000-step tick cap
        const mine = {
            name: "budgetmine",
            pattern: [
                { id: "minecraft:stone", states: {}, weight: 1 },
                { id: "minecraft:dirt", states: {}, weight: 1 },
            ],
            min,
            max,
        };
        const total = (max.x - min.x + 1) * (max.y - min.y + 1) * (max.z - min.z + 1);

        const started = minesReset.startReset(mine, dim, { budget: 1 });
        assert.ok(started);
        __harness.runTicks(1);
        const midway = minesReset.jobProgress("budgetmine");
        assert.ok(midway, "the job should still be running after only one tick");
        assert.ok(midway.changed > 0 && midway.changed < total, "one tick at budget 1 must not finish a 2352-block job");

        __harness.runTicks(5);
        assert.equal(minesReset.isResetting("budgetmine"), false, "the job should finish within a few more ticks");
        assert.equal(dim.getBlock(min).typeId === "minecraft:stone" || dim.getBlock(min).typeId === "minecraft:dirt", true);
    });

    await run();
}

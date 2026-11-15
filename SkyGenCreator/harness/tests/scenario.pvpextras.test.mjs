// Scenario tests for the PvP extras (world/combat.js: money steal, XP transfer, pearl / golden
// apple cooldowns, no gliding while tagged) and for what the owner had REMOVED on 2026-09-22:
// backpacks, graves, launchpads, the warp details, /feed /repair /smelt /near /back /rtp and
// homes ("there are plots, nothing to explore"). world/retired.js hands back whatever backpacks
// and graves were still holding. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.pvpextras.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, world, __harness } from "../mock/server.js";

{
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { settings } = await import("../../BP/scripts/core/settings.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/pvp/index.js");

    const { getWarp, listWarps } = await import("../../BP/scripts/world/warps.js");
    const { pvpExtras, setPvpExtra } = await import("../../BP/scripts/world/combat.js");
    const { dropOldGraves, oldGraveList } = await import("../../BP/scripts/world/retired.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();
    getModule("pvp").init();

    const dim = __harness.dimension();

    function spawn(name, location) {
        return __harness.addPlayer({ name, op: false, location });
    }
    function container(p) {
        return p.getComponent("minecraft:inventory").container;
    }
    function hit(victim, attacker) {
        __harness.fireAfter("entityHurt", { hurtEntity: victim, damageSource: { damagingEntity: attacker } });
    }
    // world/warps.js rescues a teleport that lands over open air 10 ticks later (see its
    // "void landing guard"). Every destination a test actually teleports TO needs solid ground
    // right under it, or that rescue - not the behaviour under test - decides where the player ends up.
    function ground(pos) {
        dim.setBlockType({ x: pos.x, y: pos.y - 1, z: pos.z }, "minecraft:stone");
    }

    // ---------------------------------------------------------------------------------------------
    // Removed on the owner's request. world/retired.js hands back what backpacks and graves held.
    // ---------------------------------------------------------------------------------------------

    test("an old backpack's items come back on join, exactly once, and its storage is cleared", () => {
        const p = spawn("OldPacker", { x: 0, y: 65, z: 0 });
        // The removed feature's storage: "sg:bp" = chunk count, "sg:bp#<i>" = the JSON text in pieces.
        const text = JSON.stringify({ items: [{ typeId: "minecraft:diamond", amount: 7 }, { typeId: "minecraft:iron_ingot", amount: 3, nameTag: "Keepsake" }] });
        p.setDynamicProperty("sg:bp#0", text.slice(0, 25));
        p.setDynamicProperty("sg:bp#1", text.slice(25));
        p.setDynamicProperty("sg:bp", 2);

        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        const count = (id) => {
            let n = 0;
            for (let i = 0; i < container(p).size; i++) {
                const s = container(p).getItem(i);
                if (s?.typeId === id) n += s.amount;
            }
            return n;
        };
        assert.equal(count("minecraft:diamond"), 7);
        assert.equal(count("minecraft:iron_ingot"), 3);
        let named = false;
        for (let i = 0; i < container(p).size; i++) if (container(p).getItem(i)?.nameTag === "Keepsake") named = true;
        assert.ok(named, "names survive");
        for (const key of ["sg:bp", "sg:bp#0", "sg:bp#1"]) assert.equal(p.getDynamicProperty(key), undefined, `${key} cleared`);
        assert.ok(p.messages.some((m) => /Backpacks were removed/.test(m)), "the player is told why");

        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        assert.equal(count("minecraft:diamond"), 7, "a second join gives nothing more");
    });

    test("an unreadable old backpack is left untouched rather than wiped", () => {
        const p = spawn("BrokenPack", { x: 0, y: 65, z: 0 });
        p.setDynamicProperty("sg:bp#0", "{not json");
        p.setDynamicProperty("sg:bp", 1);
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        assert.equal(p.getDynamicProperty("sg:bp"), 1);
        assert.equal(p.getDynamicProperty("sg:bp#0"), "{not json");
    });

    test("an old grave drops its items where it stood once loaded, and its label goes", () => {
        const pos = { x: 1200, y: 65, z: 1200 };
        const cx = Math.floor(pos.x / 16);
        const cz = Math.floor(pos.z / 16);
        const label = dim.spawnEntity("sg:hologram", pos);
        label.addTag("sggrave:gold1");
        oldGraveList().push({ id: "gold1", ownerId: "x", ownerName: "Someone", dim: "minecraft:overworld", pos, items: [{ typeId: "minecraft:golden_apple", amount: 2 }] });
        const apples = () => dim.getEntities({ type: "minecraft:item" }).filter((e) => e.getComponent("minecraft:item").itemStack.typeId === "minecraft:golden_apple");

        __harness.markUnloaded("minecraft:overworld", cx, cz);
        assert.equal(dropOldGraves(), 0, "not while its chunk is unloaded");
        assert.equal(oldGraveList().length, 1, "kept for later");
        assert.equal(apples().length, 0);

        __harness.markLoaded("minecraft:overworld", cx, cz);
        assert.equal(dropOldGraves(), 1);
        assert.equal(oldGraveList().length, 0, "the record is gone");
        assert.equal(apples().length, 1, "its items are on the ground where it stood");
        assert.equal(apples()[0].getComponent("minecraft:item").itemStack.amount, 2);
        assert.equal(label.isValid, false, "its floating label was removed");
        assert.equal(dropOldGraves(), 0, "nothing is dropped twice");
    });

    test("a warp saved with the removed details still works: listed, and never locked", () => {
        ground({ x: 900, y: 65, z: 900 });
        const admin = __harness.addPlayer({ name: "WarpAdmin", op: true, location: { x: 900, y: 65, z: 900 } });
        __harness.runCommand(admin, "setwarp legacy");
        __harness.runTicks(1);
        // what the removed "Edit Details" screen used to store on the record
        Object.assign(getWarp("legacy"), { hidden: true, warmupSeconds: 30, lock: { mode: "ranks", ranks: ["legend"], tag: "" } });
        assert.ok(listWarps().includes("legacy"));

        const p = spawn("WarpUser", { x: 0, y: 65, z: 0 });
        __harness.runCommand(p, "warp legacy");
        __harness.runTicks(70); // the server-wide warm-up (3 s), not the stored 30 s
        assert.deepEqual(p.location, { x: 900, y: 65, z: 900 }, "a leftover lock or warm-up is ignored");
    });

    // ---------------------------------------------------------------------------------------------
    // PvP extras - each on and off
    // ---------------------------------------------------------------------------------------------

    test("PvP extras: money steal is off by default, additive on top of deathLossPercent when on", () => {
        const killer1 = spawn("StealKiller1", { x: 0, y: 65, z: 0 });
        const victim1 = spawn("StealVictim1", { x: 1, y: 65, z: 0 });
        setMoney(victim1, 1000);
        __harness.fireAfter("entityDie", { deadEntity: victim1, damageSource: { damagingEntity: killer1 } });
        assert.equal(getMoney(victim1), 1000, "off by default");
        assert.equal(pvpExtras().killMoneyStealPercent, 0);

        setPvpExtra("killMoneyStealPercent", 10);
        const killer2 = spawn("StealKiller2", { x: 2, y: 65, z: 0 });
        const victim2 = spawn("StealVictim2", { x: 3, y: 65, z: 0 });
        setMoney(victim2, 1000);
        const killerBefore = getMoney(killer2);
        __harness.fireAfter("entityDie", { deadEntity: victim2, damageSource: { damagingEntity: killer2 } });
        assert.equal(getMoney(victim2), 900, "10% of the victim's balance stolen");
        assert.equal(getMoney(killer2), killerBefore + 100 + settings().killReward, "stacks with the ordinary kill reward");
        setPvpExtra("killMoneyStealPercent", 0);
    });

    test("PvP extras: XP levels transfer on a kill only when enabled", () => {
        const killer1 = spawn("XpKiller1", { x: 10, y: 65, z: 0 });
        const victim1 = spawn("XpVictim1", { x: 11, y: 65, z: 0 });
        victim1.addLevels(20);
        __harness.fireAfter("entityDie", { deadEntity: victim1, damageSource: { damagingEntity: killer1 } });
        assert.equal(victim1.level, 20, "off by default: nothing moves");
        assert.equal(killer1.level, 0);

        setPvpExtra("killXpTransferEnabled", true);
        const killer2 = spawn("XpKiller2", { x: 12, y: 65, z: 0 });
        const victim2 = spawn("XpVictim2", { x: 13, y: 65, z: 0 });
        victim2.addLevels(15);
        __harness.fireAfter("entityDie", { deadEntity: victim2, damageSource: { damagingEntity: killer2 } });
        assert.equal(victim2.level, 0, "the victim's levels are gone");
        assert.equal(killer2.level, 15, "and now belong to the killer");
        setPvpExtra("killXpTransferEnabled", false);
    });

    test("PvP extras: ender pearl / golden apple cooldowns cancel the use and report time left", () => {
        const p = spawn("CooldownUser", { x: 20, y: 65, z: 0 });
        const pearl = new ItemStack("minecraft:ender_pearl", 1);
        let ev = __harness.fireBefore("itemUse", { itemStack: pearl, source: p });
        assert.equal(ev.cancel, false, "off by default");

        setPvpExtra("pearlCooldownSeconds", 10);
        ev = __harness.fireBefore("itemUse", { itemStack: pearl, source: p });
        assert.equal(ev.cancel, false, "the first throw is free");
        ev = __harness.fireBefore("itemUse", { itemStack: pearl, source: p });
        assert.equal(ev.cancel, true, "a second throw inside the cooldown is cancelled");
        __harness.runTicks(1);
        assert.ok(p.messages.some((m) => /cooldown/i.test(m)));
        setPvpExtra("pearlCooldownSeconds", 0);
    });

    test("PvP extras: no elytra gliding while combat-tagged, off by default", () => {
        const p = spawn("GlideUser", { x: 30, y: 65, z: 0 });
        const hunter = spawn("GlideHunter", { x: 31, y: 65, z: 0 });
        hit(p, hunter);
        p.isGliding = true;
        let calls = 0;
        const orig = p.applyKnockback;
        p.applyKnockback = (...args) => {
            calls++;
            return orig.apply(p, args);
        };
        __harness.runTicks(10);
        assert.equal(calls, 0, "off by default");

        setPvpExtra("noGlideInCombat", true);
        __harness.runTicks(10);
        assert.ok(calls > 0, "a knockback nudge should interrupt gliding while tagged");
        setPvpExtra("noGlideInCombat", false);
    });

    await run();
}

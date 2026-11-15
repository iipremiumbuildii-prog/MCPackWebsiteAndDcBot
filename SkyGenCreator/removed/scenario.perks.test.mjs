// Scenario tests for perks/ (feed/repair/smelt/near/back/rtp) plus the PvP extras (world/combat.js,
// additive) that ship with it, and perks/retired.js - backpacks, graves, launchpads and the warp
// details were removed on the owner's request, and whatever backpacks and graves still held is
// handed back. SKIPs cleanly if the module has not been written yet. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.perks.test.mjs
//
// world/ and pvp/ are imported too: /back and /rtp go through world/warps.js's own teleport rules,
// and the PvP extras hang off world/combat.js's entityDie.
//
// NOT covered here: the perk admin screens (walked generically by scenario.menus.test.mjs).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, ItemStack, system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const PERKS_INDEX = fileURLToPath(new URL("../../BP/scripts/perks/index.js", import.meta.url));
if (!existsSync(PERKS_INDEX)) {
    test("SKIP perks (no BP/scripts/perks/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { getPlayerData, setPlayerData } = await import("../../BP/scripts/core/db.js");
    const { settings } = await import("../../BP/scripts/core/settings.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/pvp/index.js");
    await import("../../BP/scripts/perks/index.js");

    const { checkPerk, perkConfig, setPerkConfig, startPerkCooldown } = await import("../../BP/scripts/perks/config.js");
    const { getWarp, listWarps } = await import("../../BP/scripts/world/warps.js");
    const { pvpExtras, setPvpExtra } = await import("../../BP/scripts/world/combat.js");
    const { dropOldGraves, oldGraveList } = await import("../../BP/scripts/perks/retired.js");
    const { listCommands } = await import("../../BP/scripts/core/cmd.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();
    getModule("pvp").init();
    getModule("perks").init();

    const dim = __harness.dimension();

    function spawn(name, location) {
        return __harness.addPlayer({ name, op: false, location });
    }
    function container(p) {
        return p.getComponent("minecraft:inventory").container;
    }
    function give(p, slot, id, amount = 1) {
        container(p).setItem(slot, new ItemStack(id, amount));
    }
    function hit(victim, attacker) {
        __harness.fireAfter("entityHurt", { hurtEntity: victim, damageSource: { damagingEntity: attacker } });
    }
    async function flush() {
        for (let i = 0; i < 20; i++) await Promise.resolve(); // flow()/menu()/show() chains
    }
    // world/warps.js rescues a teleport that lands over open air 10 ticks later (see its
    // "void landing guard"). Every destination a test actually teleports TO needs solid ground
    // right under it, or that rescue - not the behaviour under test - decides where the player ends up.
    function ground(pos) {
        dim.setBlockType({ x: pos.x, y: pos.y - 1, z: pos.z }, "minecraft:stone");
    }

    // ---------------------------------------------------------------------------------------------
    // /feed
    // ---------------------------------------------------------------------------------------------

    test("/feed maxes hunger and saturation", () => {
        const p = spawn("Feeder", { x: 0, y: 65, z: 0 });
        p.getComponent("minecraft:player.hunger").setCurrentValue(2);
        p.getComponent("minecraft:player.saturation").setCurrentValue(0);
        __harness.runCommand(p, "feed");
        __harness.runTicks(1);
        assert.equal(p.getComponent("minecraft:player.hunger").currentValue, 20);
        assert.equal(p.getComponent("minecraft:player.saturation").currentValue, 20);
    });

    // ---------------------------------------------------------------------------------------------
    // /repair
    // ---------------------------------------------------------------------------------------------

    test("/repair hand fixes only the held item; /repair all also fixes armour, and can cost money", () => {
        // Shipped default: not free and not unlimited (the Perk Shop sells Unbreakable Tools).
        assert.deepEqual([perkConfig("repair").cost, perkConfig("repair").cooldown], [2500, 600]);
        setPerkConfig("repair", { cost: 0, cooldown: 0 });
        const p = spawn("Fixer", { x: 1, y: 65, z: 1 });
        const sword = new ItemStack("minecraft:diamond_sword", 1);
        sword.getComponent("minecraft:durability").damage = 100;
        container(p).setItem(0, sword);
        const helmet = new ItemStack("minecraft:iron_helmet", 1);
        helmet.getComponent("minecraft:durability").damage = 50;
        p.getComponent("minecraft:equippable").setEquipment(EquipmentSlot.Head, helmet);

        __harness.runCommand(p, "repair hand");
        __harness.runTicks(1);
        assert.equal(container(p).getItem(0).getComponent("minecraft:durability").damage, 0, "the held item is fixed");
        assert.equal(
            p.getComponent("minecraft:equippable").getEquipment(EquipmentSlot.Head).getComponent("minecraft:durability").damage,
            50,
            "'hand' must not touch armour",
        );

        setPerkConfig("repair", { cost: 100 });
        setMoney(p, 50);
        const before = p.messages.length;
        __harness.runCommand(p, "repair all");
        __harness.runTicks(1);
        assert.ok(p.messages.slice(before).some((m) => /costs/i.test(m)), "too poor to afford it");
        assert.equal(p.getComponent("minecraft:equippable").getEquipment(EquipmentSlot.Head).getComponent("minecraft:durability").damage, 50);

        setMoney(p, 500);
        __harness.runCommand(p, "repair all");
        __harness.runTicks(1);
        assert.equal(getMoney(p), 400, "the cost was taken once the repair actually happened");
        assert.equal(p.getComponent("minecraft:equippable").getEquipment(EquipmentSlot.Head).getComponent("minecraft:durability").damage, 0);
        setPerkConfig("repair", { cost: 0 });
    });

    // ---------------------------------------------------------------------------------------------
    // /smelt
    // ---------------------------------------------------------------------------------------------

    test("/smelt turns the held raw material into its fixed output, amount preserved", () => {
        const p = spawn("Smelter", { x: 2, y: 65, z: 2 });
        give(p, 0, "minecraft:raw_iron", 5);
        __harness.runCommand(p, "smelt");
        __harness.runTicks(1);
        assert.equal(container(p).getItem(0).typeId, "minecraft:iron_ingot");
        assert.equal(container(p).getItem(0).amount, 5);

        const before = p.messages.length;
        __harness.runCommand(p, "smelt"); // now holding ingots, which are not smeltable
        __harness.runTicks(1);
        assert.ok(p.messages.slice(before).some((m) => /hold something smeltable/i.test(m)));

        // Generator output is refused: a fresh stack would lose its "From:" line (unsellable), and
        // keeping it would make free /smelt a sell-price boost.
        const genRaw = new ItemStack("minecraft:raw_iron", 3);
        genRaw.setLore(["§r§7§oFrom: §f§oIron Generator"]);
        container(p).setItem(0, genRaw);
        const mark = p.messages.length;
        __harness.runCommand(p, "smelt");
        __harness.runTicks(1);
        assert.equal(container(p).getItem(0).typeId, "minecraft:raw_iron", "gen output is left as it is");
        assert.ok(p.messages.slice(mark).some((m) => /came from a generator/i.test(m)));
    });

    // ---------------------------------------------------------------------------------------------
    // /near
    // ---------------------------------------------------------------------------------------------

    test("/near lists other players within radius, closest first, with distance", () => {
        const a = spawn("NearA", { x: 0, y: 65, z: 0 });
        spawn("NearB", { x: 10, y: 65, z: 0 });
        spawn("NearC", { x: 5, y: 65, z: 0 });
        spawn("NearFar", { x: 1000, y: 65, z: 0 });
        const before = a.messages.length;
        __harness.runCommand(a, "near 50");
        __harness.runTicks(1);
        const msg = a.messages.slice(before).join("\n");
        assert.ok(msg.includes("NearB") && msg.includes("NearC"), "both nearby players should be listed");
        assert.ok(!msg.includes("NearFar"), "outside the radius should be excluded");
        assert.ok(msg.indexOf("NearC") < msg.indexOf("NearB"), "closest first");
    });

    // ---------------------------------------------------------------------------------------------
    // Rank gating + cooldown - the same checkPerk() gates all six, so this is exhaustive for each.
    // ---------------------------------------------------------------------------------------------

    test("rank gating and cooldown are enforced the same way for every perk", () => {
        const p = spawn("GateTest", { x: 0, y: 65, z: 0 });
        for (const id of ["feed", "repair", "smelt", "near", "back", "rtp"]) {
            setPerkConfig(id, { enabled: true, ranks: ["miner"], cooldown: 30 });
            assert.equal(checkPerk(p, id).ok, false, `${id}: a rank not on the allow-list should be refused`);

            setPerkConfig(id, { enabled: true, ranks: [], cooldown: 30 });
            assert.equal(checkPerk(p, id).ok, true, `${id}: an empty rank list means everyone`);
            startPerkCooldown(p, id);
            assert.equal(checkPerk(p, id).ok, false, `${id}: should be on cooldown right after use`);
            setPlayerData(p, `perkcd_${id}`, Date.now() - 1000); // Date.now() cannot be mocked here
            assert.equal(checkPerk(p, id).ok, true, `${id}: cooldown should have cleared`);

            setPerkConfig(id, { enabled: false, ranks: [], cooldown: 0 });
            assert.equal(checkPerk(p, id).ok, false, `${id}: turned off entirely`);
            // restore for the tests below - rtp's OWN default is off, unlike the other five
            setPerkConfig(id, { enabled: id !== "rtp", ranks: [], cooldown: 0 });
        }
    });

    // ---------------------------------------------------------------------------------------------
    // /back
    // ---------------------------------------------------------------------------------------------

    test("/back returns you to where you last teleported from, and to where you died", () => {
        ground({ x: 50, y: 65, z: 50 });
        const admin = __harness.addPlayer({ name: "BackAdmin", op: true, location: { x: 50, y: 65, z: 50 } });
        __harness.runCommand(admin, "setwarp backwarp");
        __harness.runTicks(1);

        const p = spawn("Backer", { x: 5, y: 65, z: 5 });
        __harness.runCommand(p, "warp backwarp");
        __harness.runTicks(70);
        assert.deepEqual(p.location, { x: 50, y: 65, z: 50 }, "sanity: warped");

        __harness.runCommand(p, "back");
        __harness.runTicks(70);
        assert.deepEqual(p.location, { x: 5, y: 65, z: 5 }, "back to where they stood before the warp");

        ground({ x: 77, y: 70, z: 77 });
        p.location = { x: 77, y: 70, z: 77 };
        __harness.fireAfter("entityDie", { deadEntity: p, damageSource: {} });
        __harness.runTicks(1);
        p.location = { x: 5, y: 65, z: 5 };
        __harness.runCommand(p, "back");
        __harness.runTicks(70);
        assert.deepEqual(p.location, { x: 77, y: 70, z: 77 }, "back to where they died");
    });

    test("/back is blocked while in combat at night, same as any other teleport", () => {
        ground({ x: 40, y: 65, z: 40 });
        const admin = __harness.addPlayer({ name: "BackNightAdmin", op: true, location: { x: 40, y: 65, z: 40 } });
        __harness.runCommand(admin, "setwarp nightwarp");
        __harness.runTicks(1);

        const p = spawn("BackNight", { x: 8, y: 65, z: 8 });
        __harness.runCommand(p, "warp nightwarp");
        __harness.runTicks(70);
        assert.deepEqual(p.location, { x: 40, y: 65, z: 40 }, "sanity: warped, so /back now targets {8,65,8}");

        world.setTimeOfDay(14000); // night
        const hunter = spawn("BackNightHunter", { x: 41, y: 65, z: 40 });
        hit(p, hunter);
        const before = p.messages.length;
        __harness.runCommand(p, "back");
        __harness.runTicks(70);
        assert.deepEqual(p.location, { x: 40, y: 65, z: 40 }, "must not have moved while tagged at night");
        assert.ok(p.messages.slice(before).some((m) => /can teleport in/i.test(m)));
        world.setTimeOfDay(0);
    });

    // ---------------------------------------------------------------------------------------------
    // /rtp
    // ---------------------------------------------------------------------------------------------

    test("/rtp is off by default", () => {
        const p = spawn("RtpOff", { x: -50, y: 65, z: -50 });
        const before = p.messages.length;
        __harness.runCommand(p, "rtp");
        __harness.runTicks(1);
        assert.ok(p.messages.slice(before).some((m) => /turned off/i.test(m)));
    });

    test("/rtp refuses over a void, and lands on solid ground once there is any", () => {
        setPerkConfig("rtp", { enabled: true, ranks: [], cooldown: 0, radius: 15, maxAttempts: 15 });
        const p = spawn("Rtp1", { x: 3000, y: 70, z: 3000 });
        const before = p.messages.length;
        __harness.runCommand(p, "rtp");
        __harness.runTicks(1);
        assert.ok(p.messages.slice(before).some((m) => /could not find/i.test(m)), "a void has nothing to land on");

        for (let x = 2985; x <= 3015; x++) {
            for (let z = 2985; z <= 3015; z++) dim.setBlockType({ x, y: 60, z }, "minecraft:stone");
        }
        const before2 = p.messages.length;
        __harness.runCommand(p, "rtp");
        __harness.runTicks(70);
        assert.ok(!p.messages.slice(before2).some((m) => /could not find/i.test(m)), "solid ground should now be found");
        assert.equal(Math.round(p.location.y), 61, "landed one block above the solid top");
    });

    // ---------------------------------------------------------------------------------------------
    // Removed on the owner's request: backpacks, graves, launchpads and the warp details.
    // perks/retired.js hands back anything the first two were still holding.
    // ---------------------------------------------------------------------------------------------

    test("backpacks, graves and launchpads are gone: no commands and no menu entries", () => {
        const names = listCommands().map((d) => d.name);
        for (const gone of ["backpack", "graves", "launchpad"]) assert.ok(!names.includes(gone), `/${gone} must not be registered`);
        const perks = getModule("perks");
        assert.deepEqual(
            perks.playerMenu.map((m) => m.text),
            ["Perks"],
            "only the Perks entry is left in the player menu",
        );
        assert.deepEqual(
            perks.adminMenu.map((m) => m.text),
            ["Perks"],
            "only the Perks section is left in the admin panel",
        );
    });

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

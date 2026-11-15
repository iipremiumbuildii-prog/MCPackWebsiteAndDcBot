// Scenario tests for world/protect.js — the holes a player actually goes looking for inside a
// protected zone or someone else's plot. Every test here failed before this pass. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.protect.test.mjs   (from ROOT)
//
// NOT covered here (the stable API cannot express it, see the report): pistons and flowing liquids
// crossing the border, hitting/killing an entity (entityHitEntity is after-only), and a projectile
// that lands inside a zone.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { GameMode, ItemStack, system, __harness } from "../mock/server.js";

const PROTECT = fileURLToPath(new URL("../../BP/scripts/world/protect.js", import.meta.url));
if (!existsSync(PROTECT)) {
    test("SKIP protect (no BP/scripts/world/protect.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    await import("../../BP/scripts/world/index.js");
    const regions = await import("../../BP/scripts/world/regions.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();

    const dim = __harness.dimension();
    const DIM_ID = "minecraft:overworld";

    // One region per rule being tested, far apart, so no test can be affected by another's flags.
    function zone(name, corner, flags) {
        regions.createRegion(name, dim, corner, { x: corner.x + 9, y: corner.y + 9, z: corner.z + 9 });
        for (const [flag, value] of Object.entries(flags)) regions.setFlag(name, flag, value);
        return regions.getRegion(name);
    }

    function blockAt(pos, typeId) {
        dim.setBlockType(pos, typeId);
        return dim.getBlock(pos);
    }

    function clickBlock(player, pos, typeId, itemId) {
        return __harness.fireBefore("playerInteractWithBlock", {
            player,
            block: blockAt(pos, typeId),
            blockFace: "Up",
            itemStack: itemId ? new ItemStack(itemId, 1) : undefined,
            isFirstEvent: true,
        });
    }

    function clickEntity(player, entity, itemId) {
        return __harness.fireBefore("playerInteractWithEntity", {
            player,
            target: entity,
            itemStack: itemId ? new ItemStack(itemId, 1) : undefined,
        });
    }

    const player = __harness.addPlayer({ name: "Nosy", op: false });

    // ---------------------------------------------------------------------------------------------
    // Blocks
    // ---------------------------------------------------------------------------------------------

    test("holding an item is not a way past a zone that has interaction turned off", () => {
        zone("nointeract", { x: 3000, y: 60, z: 3000 }, { interact: false });
        const chest = { x: 3001, y: 61, z: 3001 };

        assert.equal(clickBlock(player, chest, "minecraft:chest").cancel, true, "an empty hand was already refused");
        // The old order only looked at the interact rule when nothing was held: any item at all -
        // a stick, a sword, a torch - and the chest opened.
        assert.equal(clickBlock(player, chest, "minecraft:chest", "minecraft:stick").cancel, true, "holding a stick must not open it either");
        assert.equal(clickBlock(player, chest, "minecraft:chest", "minecraft:diamond_sword").cancel, true, "nor a sword");
    });

    test("a zone can shut its chests while its doors and buttons still work", () => {
        zone("nochests", { x: 3100, y: 60, z: 3100 }, { containers: false });
        const chest = { x: 3101, y: 61, z: 3101 };
        const door = { x: 3102, y: 61, z: 3101 };

        assert.equal(clickBlock(player, chest, "minecraft:chest").cancel, true, "storage is shut");
        assert.equal(clickBlock(player, chest, "minecraft:barrel").cancel, true, "and so is a barrel");
        assert.equal(clickBlock(player, door, "minecraft:oak_door").cancel, false, "the door still opens");
        assert.equal(clickBlock(player, door, "minecraft:lever").cancel, false, "and so does a lever");
    });

    test("the region's own owners and an admin in creative are still let through", () => {
        const owner = __harness.addPlayer({ name: "ZoneOwner", op: false });
        const admin = __harness.addPlayer({ name: "CreativeAdmin", op: true });
        admin.setGameMode(GameMode.Creative);
        zone("ownedchest", { x: 3200, y: 60, z: 3200 }, { interact: false, build: false });
        regions.addOwner("ownedchest", owner.id, owner.name);
        const chest = { x: 3201, y: 61, z: 3201 };

        assert.equal(clickBlock(owner, chest, "minecraft:chest").cancel, false, "an owner may use their own zone");
        assert.equal(clickBlock(admin, chest, "minecraft:chest").cancel, false, "an admin in creative bypasses everything");
        assert.equal(clickBlock(player, chest, "minecraft:chest").cancel, true, "a stranger still cannot");
    });

    test("a bucket, flint and steel or a hoe is refused where the neighbouring cell cannot be built in", () => {
        zone("nobuild", { x: 3300, y: 60, z: 3300 }, { build: false });
        const ground = { x: 3301, y: 61, z: 3301 };
        for (const item of ["minecraft:water_bucket", "minecraft:lava_bucket", "minecraft:flint_and_steel", "minecraft:bone_meal", "minecraft:iron_hoe", "minecraft:cow_spawn_egg", "minecraft:boat"]) {
            assert.equal(clickBlock(player, ground, "minecraft:dirt", item).cancel, true, `${item} must be refused`);
        }
    });

    // ---------------------------------------------------------------------------------------------
    // Entities — playerInteractWithEntity, the one before event that sees them
    // ---------------------------------------------------------------------------------------------

    test("an armour stand cannot be stripped, and a chest minecart cannot be emptied, inside a no-build zone", () => {
        zone("nostands", { x: 3400, y: 60, z: 3400 }, { build: false });
        const stand = __harness.spawnEntity("minecraft:armor_stand", DIM_ID, { x: 3401, y: 61, z: 3401 });
        const cart = __harness.spawnEntity("minecraft:chest_minecart", DIM_ID, { x: 3402, y: 61, z: 3401 });

        assert.equal(clickEntity(player, stand).cancel, true, "an armour stand is part of the build");
        assert.equal(clickEntity(player, stand, "minecraft:diamond_helmet").cancel, true, "and dressing it is still building");
        assert.equal(clickEntity(player, cart).cancel, true, "a chest minecart is storage");
    });

    test("leads, name tags and shears are refused on another player's animals, while trading is not", () => {
        zone("noleads", { x: 3500, y: 60, z: 3500 }, { build: false });
        const cow = __harness.spawnEntity("minecraft:cow", DIM_ID, { x: 3501, y: 61, z: 3501 });
        const villager = __harness.spawnEntity("minecraft:villager_v2", DIM_ID, { x: 3502, y: 61, z: 3501 });

        for (const item of ["minecraft:lead", "minecraft:name_tag", "minecraft:shears", "minecraft:bucket", "minecraft:saddle"]) {
            assert.equal(clickEntity(player, cow, item).cancel, true, `${item} changes someone else's animal`);
        }
        assert.equal(clickEntity(player, cow).cancel, false, "an empty hand on a cow is nothing");
        assert.equal(clickEntity(player, villager).cancel, false, "a shop villager at spawn must still trade");
    });

    test("turning interaction off stops every entity, trading included", () => {
        zone("noentity", { x: 3600, y: 60, z: 3600 }, { interact: false });
        const villager = __harness.spawnEntity("minecraft:villager_v2", DIM_ID, { x: 3601, y: 61, z: 3601 });
        assert.equal(clickEntity(player, villager).cancel, true, '"doors, buttons and levers work = off" covers entities too');
    });

    // ---------------------------------------------------------------------------------------------
    // The after-event safety nets
    // ---------------------------------------------------------------------------------------------

    test("the after-place safety net removes the block but does not mint an item in creative", () => {
        zone("noplace", { x: 3700, y: 60, z: 3700 }, { build: false });
        const spot = { x: 3701, y: 61, z: 3701 };

        const survival = __harness.addPlayer({ name: "SurvivalSneak", op: false });
        const container = survival.getComponent("minecraft:inventory").container;
        __harness.fireAfter("playerPlaceBlock", { player: survival, block: blockAt(spot, "minecraft:stone"), dimension: dim });
        assert.equal(dim.getBlock(spot).typeId, "minecraft:air", "the block that should never have landed is gone");
        assert.equal(container.getItem(0)?.typeId, "minecraft:stone", "a survival placement paid for the block, so it comes back");

        // Creative never took the block out of the inventory: handing one back creates one.
        const creative = __harness.addPlayer({ name: "CreativeSneak", op: false });
        creative.setGameMode(GameMode.Creative);
        const theirs = creative.getComponent("minecraft:inventory").container;
        __harness.fireAfter("playerPlaceBlock", { player: creative, block: blockAt(spot, "minecraft:stone"), dimension: dim });
        assert.equal(dim.getBlock(spot).typeId, "minecraft:air", "still removed");
        assert.equal(theirs.getItem(0), undefined, "nothing may be minted into a creative inventory");
    });

    test("an explosion that starts outside a zone still spares every block inside it", () => {
        zone("noboom", { x: 3800, y: 60, z: 3800 }, { explosions: false });
        const inside = [blockAt({ x: 3801, y: 61, z: 3801 }, "minecraft:stone"), blockAt({ x: 3802, y: 61, z: 3801 }, "minecraft:stone")];
        const outside = [blockAt({ x: 3790, y: 61, z: 3801 }, "minecraft:stone")];

        let impacted = [...outside, ...inside];
        __harness.fireBefore("explosion", {
            dimension: dim,
            getImpactedBlocks: () => impacted,
            setImpactedBlocks: (list) => {
                impacted = list;
            },
        });
        assert.deepEqual(
            impacted.map((b) => b.location.x),
            [3790],
            "every block inside the zone is filtered out, whatever the TNT was standing on",
        );
    });

    await run();
}

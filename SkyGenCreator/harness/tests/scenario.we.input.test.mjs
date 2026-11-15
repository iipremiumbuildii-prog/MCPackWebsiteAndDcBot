// Everything a builder types or clicks at WorldEdit: patterns, masks, the wand and selection, the
// schematic store, and the menu flows. The rule being tested throughout is the SPEC's: malformed
// input gets a message a builder can act on, never an exception and never a silent no-op.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run, assertThrows } from "./lib.mjs";
import { __harness, system, world, ItemStack } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";
import { bootWorldEdit, cmd, lastError, clearMessages, messages } from "./we_lib.mjs";

const WE_INDEX = fileURLToPath(new URL("../../BP/scripts/we/index.js", import.meta.url));
if (!existsSync(WE_INDEX)) {
    test("SKIP we input (no BP/scripts/we/index.js yet)", () => {});
    await run();
} else {
    await bootWorldEdit();
    const { parsePattern, parseMask } = await import("../../BP/scripts/we/pattern.js");
    const { getSelection, outlinePoints, expandSelection, shiftSelection, WAND_ID } = await import(
        "../../BP/scripts/we/selection.js"
    );
    const { listSchems, schemInfo, getClip } = await import("../../BP/scripts/we/clipboard.js");
    const { openWorldEdit } = await import("../../BP/scripts/we/menu.js");
    const { settings } = await import("../../BP/scripts/core/settings.js");

    const dim = __harness.dimension();
    const nether = world.getDimension("minecraft:nether");
    const builder = __harness.addPlayer({ name: "Builder", op: true, location: { x: 0, y: 70, z: 0 } });

    function inventory(player) {
        return player.getComponent("minecraft:inventory").container;
    }

    // ---------------------------------------------------------------------------------------
    // patterns
    // ---------------------------------------------------------------------------------------

    test("a pattern that is only a percentage says so instead of throwing something raw", () => {
        const e = assertThrows(() => parsePattern("50%", builder), "not a block name");
        assert.match(e.message, /pattern is one word/i, "the error should carry the pattern help");
    });

    test("an empty pattern, a bare comma list and a stray bracket are all refused with help", () => {
        assertThrows(() => parsePattern("", builder), "Give me something to place");
        assertThrows(() => parsePattern(",,", builder), "did not name any block");
        assertThrows(() => parsePattern("   ", builder), "Give me something to place");
        assertThrows(() => parsePattern("stone[", builder), "not a block name");
        assertThrows(() => parsePattern("stone]", builder), "not a block name");
        assertThrows(() => parsePattern("stone[pillar_axis]", builder), "needs a value");
    });

    test("an unknown block names what was wrong, and a state is parsed into the right shape", () => {
        assertThrows(() => parsePattern("nonsuch_block", builder), 'does not know a block called "minecraft:nonsuch_block"');
        // NOT covered here: an unknown block STATE. The mock's BlockPermutation.resolve accepts any
        // states object without checking it (harness/mock/server.js), so only the real game can
        // prove that path. resolveBlock() does wrap the call and reports the states it tried.
        const p = parsePattern("oak_log[pillar_axis=x]", builder);
        assert.equal(p.single.type.id, "minecraft:oak_log");
        assert.equal(p.single.getAllStates().pillar_axis, "x");
        assert.equal(parsePattern("oak_slab[top_slot_bit=true]", builder).single.getAllStates().top_slot_bit, true);
        assert.equal(parsePattern("oak_log[foo=7]", builder).single.getAllStates().foo, 7, "numeric states parse as numbers");
    });

    test("capitals and surrounding space are accepted; an inner space is not", () => {
        assert.equal(parsePattern("  STONE ", builder).single.type.id, "minecraft:stone");
        assert.equal(parsePattern("Minecraft:Oak_Planks", builder).single.type.id, "minecraft:oak_planks");
        assertThrows(() => parsePattern("stone block", builder), "not a block name");
    });

    test("mask syntax typed into a pattern is refused rather than silently placing something", () => {
        assertThrows(() => parsePattern("#solid", builder), "not a block name");
        assertThrows(() => parsePattern("!stone", builder), "not a block name");
        assertThrows(() => parsePattern("*", builder), "not a block name");
    });

    test("weights do not have to add up to 100 - they are treated as relative", () => {
        const p = parsePattern("70%stone,10%dirt", builder);
        assert.equal(p.total, 80);
        assert.equal(p.single, undefined, "a two-block pattern must not take the single-block fill path");
        const counts = { "minecraft:stone": 0, "minecraft:dirt": 0 };
        for (let i = 0; i < 4000; i++) counts[p.pick().type.id]++;
        assert.ok(counts["minecraft:stone"] > counts["minecraft:dirt"] * 3, `expected ~7:1, got ${JSON.stringify(counts)}`);
        assert.ok(counts["minecraft:dirt"] > 0, "the minority block must still come up");
    });

    test("a zero or negative weight drops that entry instead of skewing the mix", () => {
        const p = parsePattern("0%stone,100%dirt", builder);
        assert.equal(p.single.type.id, "minecraft:dirt");
    });

    test("hand: empty hand, a non-block item, and a real block", () => {
        const container = inventory(builder);
        builder.selectedSlotIndex = 0;
        container.setItem(0, undefined);
        assertThrows(() => parsePattern("hand", builder), "not holding anything");
        container.setItem(0, new ItemStack("minecraft:diamond_sword", 1));
        assertThrows(() => parsePattern("hand", builder), "not a block you can place");
        container.setItem(0, new ItemStack("minecraft:stone", 8));
        assert.equal(parsePattern("hand", builder).single.type.id, "minecraft:stone");
    });

    test("hotbar: nothing placeable, then a real mix", () => {
        const container = inventory(builder);
        for (let i = 0; i < 9; i++) container.setItem(i, undefined);
        container.setItem(3, new ItemStack("minecraft:diamond_sword", 1));
        assertThrows(() => parsePattern("hotbar", builder), "no placeable blocks in your hotbar");
        container.setItem(0, new ItemStack("minecraft:stone", 1));
        container.setItem(1, new ItemStack("minecraft:dirt", 1));
        const p = parsePattern("hotbar", builder);
        assert.equal(p.entries.length, 2);
        assert.equal(Math.round(p.total * 1000) / 1000, 1, "hotbar entries should share one unit of weight");
    });

    test("/set with a bad pattern reports it and changes nothing", () => {
        dim.setBlockType({ x: 50, y: 64, z: 50 }, "minecraft:grass_block");
        cmd(builder, "pos1 50 64 50", 1);
        cmd(builder, "pos2 50 64 50", 1);
        clearMessages(builder);
        __harness.clearExceptions();
        cmd(builder, 'set "50%"', 3);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.match(lastError(builder) ?? "", /not a block name/);
        assert.equal(dim.getBlock({ x: 50, y: 64, z: 50 }).typeId, "minecraft:grass_block", "nothing may be placed");
    });

    // ---------------------------------------------------------------------------------------
    // masks
    // ---------------------------------------------------------------------------------------

    test("#solid, #existing, #liquid, air and * sort blocks the way a builder expects", () => {
        const at = { x: 60, y: 64, z: 60 };
        const set = (id) => {
            dim.setBlockType(at, id);
            return dim.getBlock(at);
        };
        const stone = set("minecraft:stone");
        const water = set("minecraft:water");
        const air = set("minecraft:air");

        assert.equal(parseMask("*").isAll, true);
        assert.equal(parseMask("#solid").matches(stone), true);
        assert.equal(parseMask("#solid").matches(water), false, "liquids are not solid");
        assert.equal(parseMask("#solid").matches(air), false);
        assert.equal(parseMask("#existing").matches(water), true, "water exists even though it is not solid");
        assert.equal(parseMask("#existing").matches(air), false);
        assert.equal(parseMask("#liquid").matches(water), true);
        assert.equal(parseMask("#liquid").matches(stone), false);
        assert.equal(parseMask("air").matches(air), true);
        assert.equal(parseMask("air").matches(stone), false);
    });

    test("! negates, and a mask of nothing but ! is refused with a readable message", () => {
        const at = { x: 61, y: 64, z: 61 };
        dim.setBlockType(at, "minecraft:stone");
        const stone = dim.getBlock(at);
        dim.setBlockType(at, "minecraft:dirt");
        const dirt = dim.getBlock(at);
        assert.equal(parseMask("!stone").matches(stone), false);
        assert.equal(parseMask("!stone").matches(dirt), true);
        const e = assertThrows(() => parseMask("!"), undefined, "a lone ! should be refused");
        assert.ok(!/^"" /.test(e.message), `a lone ! should not report an empty block name: ${e.message}`);
        assert.match(e.message, /!/, "the message should mention what to write instead");
    });

    test("only plain id lists become a native BlockFilter; anything cleverer falls back to the per-block path", () => {
        assert.deepEqual(parseMask("stone,dirt").filter, { includeTypes: ["minecraft:stone", "minecraft:dirt"] });
        assert.deepEqual(parseMask("!stone,!dirt").filter, { excludeTypes: ["minecraft:stone", "minecraft:dirt"] });
        assert.equal(parseMask("!stone,dirt").filter, undefined, "mixed signs cannot be expressed as one filter");
        assert.equal(parseMask("#solid").filter, undefined);
        assert.equal(parseMask("oak_log[pillar_axis=x]").filter, undefined, "block states cannot be expressed as one filter");
    });

    test("a mask with a typo is refused before any block is touched", () => {
        dim.setBlockType({ x: 70, y: 64, z: 70 }, "minecraft:grass_block");
        cmd(builder, "pos1 70 64 70", 1);
        cmd(builder, "pos2 70 64 70", 1);
        clearMessages(builder);
        __harness.clearExceptions();
        cmd(builder, "replace #nonsuch stone", 3);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.ok(lastError(builder), "the builder should have been told");
        assert.equal(dim.getBlock({ x: 70, y: 64, z: 70 }).typeId, "minecraft:grass_block");
    });

    // ---------------------------------------------------------------------------------------
    // wand and selection
    // ---------------------------------------------------------------------------------------

    test("a creative left click (entityHitBlock) sets corner 1, and the duplicate break event does not double-fire", () => {
        const container = inventory(builder);
        container.setItem(builder.selectedSlotIndex, new ItemStack(WAND_ID, 1));
        const at = { x: 120, y: 64, z: 120 };
        dim.setBlockType(at, "minecraft:stone");
        clearMessages(builder);
        __harness.fireAfter("entityHitBlock", {
            damagingEntity: builder,
            hitBlock: dim.getBlock(at),
            blockFace: "Up",
        });
        __harness.runTicks(1);
        const firstCount = messages(builder).filter((m) => /Position 1/.test(m)).length;
        assert.equal(firstCount, 1, "the creative left-click path must set corner 1 exactly once");

        // the same physical click also arriving as playerBreakBlock must be swallowed
        __harness.fireBefore("playerBreakBlock", {
            player: builder,
            block: dim.getBlock(at),
            dimension: dim,
            itemStack: { typeId: WAND_ID },
        });
        __harness.runTicks(1);
        assert.equal(
            messages(builder).filter((m) => /Position 1/.test(m)).length,
            1,
            "the duplicate event within the dedupe window must not announce a second time",
        );
    });

    test("the wand refuses to work for someone who is not a builder, and does not cancel their block break", () => {
        const guest = __harness.addPlayer({ name: "Guest", op: false, location: { x: 130, y: 64, z: 130 } });
        const at = { x: 130, y: 64, z: 130 };
        dim.setBlockType(at, "minecraft:stone");
        const ev = __harness.fireBefore("playerBreakBlock", {
            player: guest,
            block: dim.getBlock(at),
            dimension: dim,
            itemStack: { typeId: WAND_ID },
        });
        __harness.runTicks(1);
        assert.equal(ev.cancel, false, "a non-builder's break must not be cancelled by the wand");
        assert.equal(getSelection(guest), undefined, "a non-builder must not get a selection");
        __harness.removePlayer(guest);
        __harness.fireAfter("playerLeave", { playerId: guest.id, playerName: guest.name });
    });

    test("a builder who loses the builder tag mid-session loses the wand with it", () => {
        const temp = __harness.addPlayer({ name: "Temp", op: false, location: { x: 140, y: 64, z: 140 } });
        temp.addTag(settings().builderTag);
        const at = { x: 140, y: 64, z: 140 };
        dim.setBlockType(at, "minecraft:stone");
        const withTag = __harness.fireBefore("playerBreakBlock", {
            player: temp,
            block: dim.getBlock(at),
            dimension: dim,
            itemStack: { typeId: WAND_ID },
        });
        __harness.runTicks(1);
        assert.equal(withTag.cancel, true, "a tagged builder's wand click is claimed by WorldEdit");

        temp.removeTag(settings().builderTag);
        const without = __harness.fireBefore("playerBreakBlock", {
            player: temp,
            block: dim.getBlock({ x: 141, y: 64, z: 141 }),
            dimension: dim,
            itemStack: { typeId: WAND_ID },
        });
        __harness.runTicks(1);
        assert.equal(without.cancel, false, "once the tag is gone the wand must stop claiming clicks");
        __harness.removePlayer(temp);
        __harness.fireAfter("playerLeave", { playerId: temp.id, playerName: temp.name });
    });

    test("KNOWN LIMITATION: a tagged builder who is not a Minecraft operator cannot use the slash commands at all", () => {
        // core/cmd.js maps every non-"any" permission onto CommandPermissionLevel.GameDirectors, so
        // the ENGINE rejects /set for a tagged non-op before SkyGen's own isBuilder() is consulted.
        // The wand and the GUI work for them; the commands do not. Recorded here so the next person
        // to look at it knows it is the engine gate, not a SkyGen permission bug.
        const tagged = __harness.addPlayer({ name: "Tagged", op: false, location: { x: 150, y: 64, z: 150 } });
        tagged.addTag(settings().builderTag);
        const res = __harness.runCommand(tagged, "pos1 150 64 150");
        assert.notEqual(res.status, 0, "if this ever starts passing, core/cmd.js has been fixed - delete this test");
        __harness.removePlayer(tagged);
        __harness.fireAfter("playerLeave", { playerId: tagged.id, playerName: tagged.name });
    });

    test("picking a corner in another dimension starts a fresh selection instead of a cuboid spanning two", () => {
        cmd(builder, "pos1 200 64 200", 1);
        cmd(builder, "pos2 210 70 210", 1);
        assert.ok(getSelection(builder));
        builder.dimension = nether;
        cmd(builder, "pos1 200 64 200", 1);
        assert.equal(getSelection(builder), undefined, "corner 2 from the other dimension must have been dropped");
        cmd(builder, "pos2 205 66 205", 1);
        assert.equal(getSelection(builder).dimension.id, "minecraft:nether");
        builder.dimension = dim;
    });

    test("expand does not drag a selection into whatever dimension the builder is standing in", () => {
        builder.dimension = nether;
        cmd(builder, "pos1 300 64 300", 1);
        cmd(builder, "pos2 310 70 310", 1);
        builder.dimension = dim; // walk back to the overworld
        expandSelection(builder, 5, "up");
        assert.equal(
            getSelection(builder).dimension.id,
            "minecraft:nether",
            "the selection must stay in the dimension it was made in",
        );
    });

    test("expand vert fills the world height; contract vert is refused instead of quietly expanding", () => {
        builder.dimension = dim;
        cmd(builder, "pos1 400 64 400", 1);
        cmd(builder, "pos2 404 70 404", 1);
        expandSelection(builder, 1, "vert");
        const range = dim.heightRange;
        const sel = getSelection(builder);
        assert.equal(sel.min.y, range.min);
        assert.equal(sel.max.y, range.max - 1);

        cmd(builder, "pos1 400 64 400", 1);
        cmd(builder, "pos2 404 70 404", 1);
        const before = getSelection(builder);
        assertThrows(() => expandSelection(builder, -1, "vert"), "only works with", "contract vert should be refused");
        const after = getSelection(builder);
        assert.deepEqual({ min: after.min, max: after.max }, { min: before.min, max: before.max }, "and must change nothing");
    });

    test("shifting a selection against the world ceiling moves it as far as it can WITHOUT squashing it", () => {
        const range = dim.heightRange;
        const top = range.max - 1;
        cmd(builder, `pos1 500 ${top - 20} 500`, 1);
        cmd(builder, `pos2 504 ${top - 10} 504`, 1);
        const height = 11;
        shiftSelection(builder, 100, "up");
        const sel = getSelection(builder);
        assert.equal(sel.max.y - sel.min.y + 1, height, "shift must not resize the selection");
        assert.equal(sel.max.y, top, "it should end up flush with the world ceiling");
    });

    test("expanding past the world ceiling stops at the ceiling instead of inventing blocks nobody can place", () => {
        const range = dim.heightRange;
        cmd(builder, "pos1 520 200 520", 1);
        cmd(builder, "pos2 524 210 524", 1);
        expandSelection(builder, 500, "up");
        assert.equal(getSelection(builder).max.y, range.max - 1, "the top of the selection must stop at the world ceiling");
        expandSelection(builder, 500, "down");
        assert.equal(getSelection(builder).min.y, range.min, "and the bottom at the world floor");
    });

    test("an unknown direction word is refused by name, and lists the ones that work", () => {
        cmd(builder, "pos1 600 64 600", 1);
        cmd(builder, "pos2 604 70 604", 1);
        const e = assertThrows(() => expandSelection(builder, 1, "sideways"), "sideways");
        assert.match(e.message, /up/, "the message should list the directions that do work");
    });

    test("the selection outline stays inside the particle budget even for a gigantic selection", () => {
        const small = outlinePoints({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
        assert.ok(small.length > 0 && small.length < 40, `a 1x1x1 outline should be a handful of points, got ${small.length}`);
        const huge = outlinePoints({ x: -5000, y: -64, z: -5000 }, { x: 5000, y: 319, z: 5000 });
        assert.ok(huge.length <= 200, `a 10000-block selection drew ${huge.length} particles a pass`);
    });

    // ---------------------------------------------------------------------------------------
    // schematics
    // ---------------------------------------------------------------------------------------

    test("schematic names with odd characters are sanitised, and empty / over-long names are refused", () => {
        for (let x = 700; x <= 702; x++) dim.setBlockType({ x, y: 64, z: 700 }, "minecraft:gold_block");
        cmd(builder, "pos1 700 64 700", 1);
        cmd(builder, "pos2 702 64 700", 1);
        builder.location = { x: 700, y: 64, z: 700 };
        cmd(builder, "copy", 3);

        cmd(builder, 'schem save "My Island!"', 3);
        assert.ok(listSchems().includes("my_island_"), `expected a sanitised name, got ${JSON.stringify(listSchems())}`);

        clearMessages(builder);
        cmd(builder, 'schem save "!!!"', 3);
        assert.ok(listSchems().includes("___"), "a name of pure punctuation still has to land somewhere predictable");

        clearMessages(builder);
        cmd(builder, `schem save ${"a".repeat(40)}`, 3);
        assert.match(lastError(builder) ?? "", /too long/);
    });

    test("saving over an existing schematic replaces it and leaves no orphan structures behind", () => {
        for (let x = 710; x <= 712; x++) dim.setBlockType({ x, y: 64, z: 710 }, "minecraft:iron_block");
        cmd(builder, "pos1 710 64 710", 1);
        cmd(builder, "pos2 712 64 710", 1);
        builder.location = { x: 710, y: 64, z: 710 };
        cmd(builder, "copy", 3);
        cmd(builder, "schem save twice", 3);
        const afterFirst = __harness.structureIds().filter((id) => id.startsWith("sgwe:schem_twice")).length;
        cmd(builder, "schem save twice", 3);
        const afterSecond = __harness.structureIds().filter((id) => id.startsWith("sgwe:schem_twice")).length;
        assert.equal(afterSecond, afterFirst, "overwriting must not leave the old tiles behind");
        assert.equal(listSchems().filter((n) => n === "twice").length, 1);
    });

    test("deleting a schematic another builder has loaded fails their paste with a message, not an exception", () => {
        const other = __harness.addPlayer({ name: "Other", op: true, location: { x: 800, y: 64, z: 800 } });
        for (let x = 720; x <= 722; x++) dim.setBlockType({ x, y: 64, z: 720 }, "minecraft:diamond_block");
        cmd(builder, "pos1 720 64 720", 1);
        cmd(builder, "pos2 722 64 720", 1);
        builder.location = { x: 720, y: 64, z: 720 };
        cmd(builder, "copy", 3);
        cmd(builder, "schem save shared_one", 3);

        __harness.runCommand(other, "schem load shared_one");
        __harness.runTicks(2);
        assert.ok(getClip(other), "the other builder should be holding the schematic");
        cmd(builder, "schem delete shared_one", 3);

        __harness.clearExceptions();
        __harness.runCommand(other, "paste");
        __harness.runTicks(6);
        assert.deepEqual(__harness.getExceptions(), [], "a paste of a deleted schematic must not throw out of the job");
        assert.ok(
            messages(other).some((m) => /failed|missing|no schematic/i.test(m)),
            `the other builder should have been told: ${messages(other).slice(-3).join(" | ")}`,
        );
        __harness.removePlayer(other);
        __harness.fireAfter("playerLeave", { playerId: other.id, playerName: other.name });
    });

    test("schematics and their blocks survive a script reload; memory-only leftovers are cleaned up", async () => {
        for (let x = 730; x <= 732; x++) dim.setBlockType({ x, y: 64, z: 730 }, "minecraft:emerald_block");
        cmd(builder, "pos1 730 64 730", 1);
        cmd(builder, "pos2 732 64 730", 1);
        builder.location = { x: 730, y: 64, z: 730 };
        cmd(builder, "copy", 3);
        cmd(builder, "schem save survivor", 3);
        assert.ok(schemInfo("survivor"), "the schematic should be in the store");

        // reload the scripts over the same world, exactly as harness/README.txt describes
        __harness.reloadScripts();
        const reloaded = await import("../../BP/scripts/we/index.js?sgreload=1");
        const { registerAll } = await import("../../BP/scripts/core/cmd.js?sgreload=1");
        const { getModule } = await import("../../BP/scripts/core/modules.js?sgreload=1");
        system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
        __harness.fireStartup();
        __harness.fireWorldLoad();
        getModule("we").init();
        assert.ok(reloaded, "the module should import again");

        const { listSchems: listAfter } = await import("../../BP/scripts/we/clipboard.js?sgreload=1");
        assert.ok(listAfter().includes("survivor"), "a saved schematic must survive a reload");
        assert.ok(
            __harness.structureIds().some((id) => id.startsWith("sgwe:schem_survivor")),
            "its blocks must still be in the world save",
        );
    });

    // ---------------------------------------------------------------------------------------
    // forms
    // ---------------------------------------------------------------------------------------

    test("closing the WorldEdit menu at the top level does nothing and leaves no unanswered form", async () => {
        __uiHarness.clear();
        __harness.clearExceptions();
        __uiHarness.respond(builder, { canceled: true });
        await openWorldEdit(builder);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
    });

    test("cancelling the pattern picker inside Fill & Replace takes you back rather than filling anything", async () => {
        dim.setBlockType({ x: 900, y: 64, z: 900 }, "minecraft:grass_block");
        cmd(builder, "pos1 900 64 900", 1);
        cmd(builder, "pos2 900 64 900", 1);
        __uiHarness.clear();
        __harness.clearExceptions();
        __uiHarness.pick(builder, "Fill & Replace");
        __uiHarness.pick(builder, "§lFill the selection");
        __uiHarness.respond(builder, { canceled: true }); // close the pattern picker
        __uiHarness.respond(builder, { canceled: true }); // it re-opens Fill & Replace: close that too
        await openWorldEdit(builder);
        __harness.runTicks(3);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
        assert.equal(dim.getBlock({ x: 900, y: 64, z: 900 }).typeId, "minecraft:grass_block", "nothing may have been filled");
    });

    test("the pattern picker's hand / hotbar buttons work on a phone, with no typing at all", async () => {
        const container = inventory(builder);
        for (let i = 0; i < 9; i++) container.setItem(i, undefined);
        builder.selectedSlotIndex = 0;
        container.setItem(0, new ItemStack("minecraft:gold_block", 4));
        dim.setBlockType({ x: 910, y: 64, z: 910 }, "minecraft:grass_block");
        cmd(builder, "pos1 910 64 910", 1);
        cmd(builder, "pos2 910 64 910", 1);
        __uiHarness.clear();
        __harness.clearExceptions();
        __uiHarness.pick(builder, "Fill & Replace");
        __uiHarness.pick(builder, "§lFill the selection");
        __uiHarness.pick(builder, "§lBlock in my hand");
        await openWorldEdit(builder);
        __harness.runTicks(5);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
        assert.equal(dim.getBlock({ x: 910, y: 64, z: 910 }).typeId, "minecraft:gold_block");
    });

    test("cancelling the island generator's form builds nothing", async () => {
        __uiHarness.clear();
        __harness.clearExceptions();
        builder.location = { x: 1000, y: 100, z: 1000 };
        __uiHarness.pick(builder, "§lIsland Generator");
        __uiHarness.respond(builder, { canceled: true });
        __uiHarness.respond(builder, { canceled: true }); // back at the WorldEdit menu
        await openWorldEdit(builder);
        __harness.runTicks(5);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
        assert.equal(dim.getBlock({ x: 1000, y: 99, z: 1000 }).typeId, "minecraft:air", "no island may have been grown");
    });

    await run();
}

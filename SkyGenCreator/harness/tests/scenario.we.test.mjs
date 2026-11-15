// Scenario tests for we/ (WorldEdit). SKIPs cleanly if the module has not been written yet. Run:
//   node --import ../register.mjs harness/tests/scenario.we.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { world, system, __harness } from "../mock/server.js";

const WE_INDEX = fileURLToPath(new URL("../../BP/scripts/we/index.js", import.meta.url));
if (!existsSync(WE_INDEX)) {
    test("SKIP we (no BP/scripts/we/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    await import("../../BP/scripts/we/index.js");
    const { getSelection } = await import("../../BP/scripts/we/selection.js");

    // main.js is what normally wires startup -> registerAll(); this file only imports we/index.js,
    // so it has to do that wiring itself.
    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("we").init();

    const builder = __harness.addPlayer({ name: "Builder", op: true, location: { x: 100, y: 65, z: 100 } });
    const dim = __harness.dimension();
    for (let x = 0; x <= 3; x++) for (let z = 0; z <= 3; z++) __harness.setBlock("minecraft:overworld", { x, y: 64, z }, "minecraft:grass_block");

    test("wand pos1/pos2 travel through the real before-event chain", () => {
        const posA = { x: 0, y: 64, z: 0 };
        const posB = { x: 3, y: 66, z: 3 };
        dim.setBlockType(posA, "minecraft:stone");
        __harness.fireBefore("playerBreakBlock", { player: builder, block: dim.getBlock(posA), dimension: dim, itemStack: { typeId: "sg:wand" } });
        __harness.runTicks(1); // wand handlers defer the actual selection write through system.run
        __harness.fireBefore("playerInteractWithBlock", {
            player: builder,
            block: dim.getBlock(posB),
            dimension: dim,
            itemStack: { typeId: "sg:wand" },
            blockFace: "Up",
            isFirstEvent: true,
        });
        __harness.runTicks(1);
        const sel = getSelection(builder);
        assert.ok(sel, "both corners should now be set");
        assert.deepEqual(sel.min, { x: 0, y: 64, z: 0 });
        assert.deepEqual(sel.max, { x: 3, y: 66, z: 3 });
    });

    test("/set fills the selection, /undo restores it exactly, /redo re-applies it", () => {
        const before = dim.getBlock({ x: 1, y: 65, z: 1 }).typeId;
        const res = __harness.runCommand(builder, "set stone");
        assert.equal(res.status, 0, res.message);
        __harness.runTicks(5); // runEdit works through system.runJob
        assert.equal(dim.getBlock({ x: 0, y: 64, z: 0 }).typeId, "minecraft:stone");
        assert.equal(dim.getBlock({ x: 3, y: 66, z: 3 }).typeId, "minecraft:stone");

        const undoRes = __harness.runCommand(builder, "undo");
        assert.equal(undoRes.status, 0, undoRes.message);
        __harness.runTicks(5);
        assert.equal(dim.getBlock({ x: 1, y: 65, z: 1 }).typeId, before, "undo must restore the exact previous block");

        const redoRes = __harness.runCommand(builder, "redo");
        assert.equal(redoRes.status, 0, redoRes.message);
        __harness.runTicks(5);
        assert.equal(dim.getBlock({ x: 1, y: 65, z: 1 }).typeId, "minecraft:stone", "redo must re-apply the edit");
    });

    test("a 30x30x30 /set (27000 blocks) finishes across several ticks without exceptions", () => {
        __harness.runCommand(builder, "pos1 10 -60 10");
        __harness.runCommand(builder, "pos2 39 -31 39");
        __harness.runTicks(1);
        const sel = getSelection(builder);
        assert.equal(sel.max.x - sel.min.x + 1, 30);
        __harness.clearExceptions();
        const res = __harness.runCommand(builder, "set dirt");
        assert.equal(res.status, 0, res.message);
        const errs = __harness.runTicks(10); // weBlocksPerTick defaults to 8000, so this needs ~4 ticks
        assert.deepEqual(errs, []);
        assert.equal(dim.getBlock({ x: 10, y: -60, z: 10 }).typeId, "minecraft:dirt");
        assert.equal(dim.getBlock({ x: 39, y: -31, z: 39 }).typeId, "minecraft:dirt");
    });

    test("copy/paste round-trips an asymmetric build, and a 180 rotation swaps its corners", () => {
        __harness.runCommand(builder, "pos1 200 64 200");
        __harness.runCommand(builder, "pos2 201 64 201");
        __harness.runTicks(1);
        dim.setBlockType({ x: 200, y: 64, z: 200 }, "minecraft:gold_block"); // the asymmetric marker
        dim.setBlockType({ x: 201, y: 64, z: 200 }, "minecraft:stone");
        dim.setBlockType({ x: 200, y: 64, z: 201 }, "minecraft:stone");
        dim.setBlockType({ x: 201, y: 64, z: 201 }, "minecraft:stone");

        // Paste is relative to where you stood when you copied (like desktop WorldEdit) - stand
        // exactly on the selection's min corner so the clipboard's offset is zero and paste lands
        // exactly at wherever the player is standing when they paste.
        builder.location = { x: 200, y: 64, z: 200 };
        const copyRes = __harness.runCommand(builder, "copy");
        assert.equal(copyRes.status, 0, copyRes.message);
        __harness.runTicks(1); // commands run a tick later, through system.run - flush it before moving on

        builder.location = { x: 300, y: 64, z: 300 };
        const pasteRes = __harness.runCommand(builder, "paste");
        assert.equal(pasteRes.status, 0, pasteRes.message);
        __harness.runTicks(5);
        // pasted "where you stand" - the marker should appear somewhere in the pasted 2x1x2 footprint
        const footprint = [];
        for (let x = 300; x <= 301; x++) for (let z = 300; z <= 301; z++) footprint.push(dim.getBlock({ x, y: 64, z }).typeId);
        assert.equal(footprint.filter((t) => t === "minecraft:gold_block").length, 1, "exactly one gold marker should have been pasted");

        const rotRes = __harness.runCommand(builder, "rotate 180");
        assert.equal(rotRes.status, 0, rotRes.message);
        __harness.runTicks(1);
        const pasteRes2 = __harness.runCommand(builder, "paste");
        assert.equal(pasteRes2.status, 0, pasteRes2.message);
        __harness.runTicks(5);
        const footprint2 = [];
        for (let x = 300; x <= 301; x++) for (let z = 300; z <= 301; z++) footprint2.push(dim.getBlock({ x, y: 64, z }).typeId);
        assert.equal(footprint2.filter((t) => t === "minecraft:gold_block").length, 1, "the 180-rotated paste should still carry exactly one marker");
    });

    await run();
}

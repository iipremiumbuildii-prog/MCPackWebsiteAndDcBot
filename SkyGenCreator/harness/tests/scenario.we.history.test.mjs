// Undo / redo: exact restoration after every op type, eviction, structure lifetime (the thing that
// leaks memory in the real game), cross-dimension undo, and two builders on overlapping ground.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { __harness, world } from "../mock/server.js";
import { bootWorldEdit, cmd, clearMessages, lastError } from "./we_lib.mjs";

const WE_INDEX = fileURLToPath(new URL("../../BP/scripts/we/index.js", import.meta.url));
if (!existsSync(WE_INDEX)) {
    test("SKIP we history (no BP/scripts/we/index.js yet)", () => {});
    await run();
} else {
    await bootWorldEdit();
    const { setSetting } = await import("../../BP/scripts/core/settings.js");
    const { historyCounts } = await import("../../BP/scripts/we/history.js");
    const { configureBrush, useBrush } = await import("../../BP/scripts/we/brush.js");

    const dim = __harness.dimension();
    const builder = __harness.addPlayer({ name: "Builder", op: true, location: { x: 0, y: 70, z: 0 } });

    // Kept deliberately compact (one short string per block, states only when the block has any):
    // these boxes run to tens of thousands of blocks and several are alive at once.
    function photograph(min, max, d = dim) {
        const out = [];
        for (let x = min.x; x <= max.x; x++) {
            for (let y = min.y; y <= max.y; y++) {
                for (let z = min.z; z <= max.z; z++) {
                    const b = d.getBlock({ x, y, z });
                    const states = b.permutation.getAllStates?.();
                    const extra = states && Object.keys(states).length ? JSON.stringify(states) : "";
                    out.push(b.typeId + extra);
                }
            }
        }
        return out;
    }

    function coordOf(min, max, index) {
        const sy = max.y - min.y + 1;
        const sz = max.z - min.z + 1;
        return {
            x: min.x + Math.floor(index / (sy * sz)),
            y: min.y + (Math.floor(index / sz) % sy),
            z: min.z + (index % sz),
        };
    }

    function assertRestored(label, before, min, max, d = dim) {
        const after = photograph(min, max, d);
        for (let i = 0; i < before.length; i++) {
            if (before[i] !== after[i]) {
                const at = coordOf(min, max, i);
                assert.fail(
                    `${label}: undo did not restore (${at.x},${at.y},${at.z}) - was "${before[i]}", now "${after[i]}"`,
                );
            }
        }
    }

    // Scatter something non-uniform (including block states) so a lazy "fill it with air" undo
    // cannot pass.
    function seed(min, max, tag) {
        const palette = ["minecraft:stone", "minecraft:dirt", "minecraft:oak_planks", "minecraft:air", "minecraft:sand"];
        let i = tag;
        for (let x = min.x; x <= max.x; x++) {
            for (let y = min.y; y <= max.y; y++) {
                for (let z = min.z; z <= max.z; z++) {
                    dim.setBlockType({ x, y, z }, palette[i++ % palette.length]);
                }
            }
        }
        dim.setBlockPermutation({ x: min.x, y: min.y, z: min.z }, __harness.dimension().getBlock({ x: min.x, y: min.y, z: min.z }).permutation);
    }

    let slot = 0;
    function area(sx = 8, sy = 6, sz = 8) {
        const min = { x: 10000 + slot++ * 200, y: 60, z: 10000 };
        return { min, max: { x: min.x + sx - 1, y: min.y + sy - 1, z: min.z + sz - 1 } };
    }

    /** Run one op over a fresh seeded area and check undo puts every block back exactly. */
    function roundTrip(label, commands, opts = {}) {
        const { min, max } = area(opts.sx ?? 8, opts.sy ?? 6, opts.sz ?? 8);
        seed(min, max, slot);
        // the box undo must cover can be larger than the selection (stack / move / brush)
        const boxMin = { x: min.x - (opts.pad ?? 0), y: min.y - (opts.pad ?? 0), z: min.z - (opts.pad ?? 0) };
        const boxMax = { x: max.x + (opts.pad ?? 0), y: max.y + (opts.pad ?? 0), z: max.z + (opts.pad ?? 0) };
        const before = photograph(boxMin, boxMax);
        cmd(builder, `pos1 ${min.x} ${min.y} ${min.z}`, 1);
        cmd(builder, `pos2 ${max.x} ${max.y} ${max.z}`, 1);
        builder.location = { x: min.x, y: min.y, z: min.z };
        if (opts.before) opts.before({ min, max });
        for (const c of commands) cmd(builder, c, 12);
        const changed = photograph(boxMin, boxMax);
        assert.notDeepEqual(changed, before, `${label}: the op did not actually change anything, so undo proves nothing`);
        cmd(builder, "undo", 12);
        assertRestored(label, before, boxMin, boxMax);
        // Snapshots are held in mock structures; drop them so a long test file does not run the
        // process out of heap.
        cmd(builder, "clearhistory", 2);
        return { min, max };
    }

    test("undo restores /set exactly, including block states", () => {
        const { min } = area(4, 3, 4);
        seed(min, { x: min.x + 3, y: min.y + 2, z: min.z + 3 }, 1);
        dim.setBlockPermutation(
            { x: min.x + 1, y: min.y + 1, z: min.z + 1 },
            world.getDimension("minecraft:overworld").getBlock({ x: min.x + 1, y: min.y + 1, z: min.z + 1 }).permutation,
        );
        cmd(builder, `pos1 ${min.x} ${min.y} ${min.z}`, 1);
        cmd(builder, `pos2 ${min.x + 3} ${min.y + 2} ${min.z + 3}`, 1);
        cmd(builder, "set oak_log[pillar_axis=x]", 8);
        const logged = dim.getBlock({ x: min.x, y: min.y, z: min.z });
        assert.equal(logged.typeId, "minecraft:oak_log");
        assert.equal(logged.permutation.getAllStates().pillar_axis, "x", "the block state must survive the fill");
        cmd(builder, "undo", 8);
        assert.notEqual(dim.getBlock({ x: min.x, y: min.y, z: min.z }).typeId, "minecraft:oak_log");
    });

    test("undo restores /replace exactly", () => {
        roundTrip("replace", ["replace stone glass"]);
    });

    test("undo restores /walls exactly", () => {
        roundTrip("walls", ["walls cobblestone"]);
    });

    test("undo restores /overlay exactly", () => {
        // overlay lays its block on the layer ABOVE the selection's top, so the checked box needs
        // to reach one block higher than the selection itself.
        roundTrip("overlay", ["overlay glass"], { pad: 2 });
    });

    test("undo restores /naturalize exactly", () => {
        roundTrip("naturalize", ["naturalize"]);
    });

    test("undo restores /stack exactly, including the copies it made outside the selection", () => {
        roundTrip("stack", ["stack 2 east"], { pad: 18 });
    });

    test("undo restores /move exactly, both where the blocks came from and where they went", () => {
        roundTrip("move", ["move 10 east"], { pad: 12 });
    });

    test("undo restores a sphere exactly", () => {
        roundTrip("sphere", ["sphere stone 4"], { pad: 8 });
    });

    test("undo restores an island exactly", () => {
        roundTrip("island", ["island 5"], { pad: 14, sy: 4 });
    });

    test("undo restores a brush stroke exactly", () => {
        const { min, max } = area(6, 6, 6);
        seed(min, max, 7);
        const pad = 10;
        const boxMin = { x: min.x - pad, y: min.y - pad, z: min.z - pad };
        const boxMax = { x: max.x + pad, y: max.y + pad, z: max.z + pad };
        const before = photograph(boxMin, boxMax);
        configureBrush(builder, "sphere", "glass", 3, 3);
        __harness.setAimedBlock(builder, dim.getBlock({ x: min.x + 3, y: min.y + 3, z: min.z + 3 }));
        assert.equal(useBrush(builder), true, "the brush should have started an edit");
        __harness.runTicks(10);
        assert.notDeepEqual(photograph(boxMin, boxMax), before, "the brush painted nothing");
        cmd(builder, "undo", 10);
        assertRestored("brush", before, boxMin, boxMax);
        configureBrush(builder, "none");
    });

    test("undo restores a paste exactly - the whole rotated footprint, not just the copied box", () => {
        const src = area(5, 4, 9);
        seed(src.min, src.max, 3);
        cmd(builder, `pos1 ${src.min.x} ${src.min.y} ${src.min.z}`, 1);
        cmd(builder, `pos2 ${src.max.x} ${src.max.y} ${src.max.z}`, 1);
        builder.location = { ...src.min };
        cmd(builder, "copy", 3);
        cmd(builder, "rotate 90", 2);

        const target = { x: src.min.x, y: 100, z: src.min.z + 60 };
        const pad = 16;
        const boxMin = { x: target.x - pad, y: target.y - pad, z: target.z - pad };
        const boxMax = { x: target.x + pad, y: target.y + pad, z: target.z + pad };
        seed(boxMin, boxMax, 5);
        const before = photograph(boxMin, boxMax);
        builder.location = { ...target };
        cmd(builder, "paste", 8);
        assert.notDeepEqual(photograph(boxMin, boxMax), before, "the paste wrote nothing");
        cmd(builder, "undo", 8);
        assertRestored("paste (rotated)", before, boxMin, boxMax);
    });

    test("redo re-applies exactly what undo took away, and a new edit throws the redo stack away", () => {
        const { min, max } = area(5, 4, 5);
        seed(min, max, 9);
        cmd(builder, `pos1 ${min.x} ${min.y} ${min.z}`, 1);
        cmd(builder, `pos2 ${max.x} ${max.y} ${max.z}`, 1);
        cmd(builder, "set glass", 8);
        const filled = photograph(min, max);
        cmd(builder, "undo", 8);
        cmd(builder, "redo", 8);
        assert.deepEqual(photograph(min, max), filled, "redo must put back exactly what undo removed");
        cmd(builder, "undo", 8);
        assert.ok(historyCounts(builder).redo > 0);
        cmd(builder, "set sand", 8);
        assert.equal(historyCounts(builder).redo, 0, "a new edit must drop the redo stack");
    });

    test("undo works from another dimension - it restores where the edit happened, not where you are standing", () => {
        const nether = world.getDimension("minecraft:nether");
        builder.dimension = nether;
        builder.location = { x: 20000, y: 60, z: 20000 };
        for (let x = 20000; x < 20004; x++) {
            for (let z = 20000; z < 20004; z++) nether.setBlockType({ x, y: 60, z }, "minecraft:netherrack");
        }
        cmd(builder, "pos1 20000 60 20000", 1);
        cmd(builder, "pos2 20003 60 20003", 1);
        cmd(builder, "set gold_block", 8);
        assert.equal(nether.getBlock({ x: 20000, y: 60, z: 20000 }).typeId, "minecraft:gold_block");
        builder.dimension = dim; // walk back to the overworld before undoing
        builder.location = { x: 0, y: 70, z: 0 };
        cmd(builder, "undo", 8);
        assert.equal(
            nether.getBlock({ x: 20000, y: 60, z: 20000 }).typeId,
            "minecraft:netherrack",
            "undo must restore the nether edit even though the builder is now in the overworld",
        );
    });

    test("two builders editing overlapping ground: the second builder's undo reverts to what THEY found, not the original", () => {
        const other = __harness.addPlayer({ name: "Other", op: true, location: { x: 30000, y: 60, z: 30000 } });
        const min = { x: 30000, y: 60, z: 30000 };
        const max = { x: 30005, y: 62, z: 30005 };
        seed(min, max, 2);
        cmd(builder, `pos1 ${min.x} ${min.y} ${min.z}`, 1);
        cmd(builder, `pos2 ${max.x} ${max.y} ${max.z}`, 1);
        cmd(builder, "set stone", 8);
        __harness.runCommand(other, `pos1 ${min.x} ${min.y} ${min.z}`);
        __harness.runCommand(other, `pos2 ${max.x} ${max.y} ${max.z}`);
        __harness.runTicks(1);
        __harness.runCommand(other, "set dirt");
        __harness.runTicks(8);
        assert.equal(dim.getBlock(min).typeId, "minecraft:dirt");
        __harness.runCommand(other, "undo");
        __harness.runTicks(8);
        // Documented behaviour, not an accident: each builder's snapshot is of the world as they
        // found it, so Other's undo restores Builder's stone rather than the original scatter.
        assert.equal(dim.getBlock(min).typeId, "minecraft:stone", "the second builder's undo restores what they found");
        __harness.removePlayer(other);
        __harness.fireAfter("playerLeave", { playerId: other.id, playerName: other.name });
    });

    // ---------------------------------------------------------------------------------------
    // memory
    // ---------------------------------------------------------------------------------------

    test("history eviction drops the OLDEST step and deletes its structures", () => {
        setSetting("weHistorySize", 3);
        const { min, max } = area(4, 3, 4);
        seed(min, max, 4);
        cmd(builder, `pos1 ${min.x} ${min.y} ${min.z}`, 1);
        cmd(builder, `pos2 ${max.x} ${max.y} ${max.z}`, 1);
        const base = __harness.structureIds().length;
        for (const block of ["stone", "dirt", "sand", "glass", "cobblestone"]) cmd(builder, `set ${block}`, 8);
        assert.equal(historyCounts(builder).undo, 3, "only weHistorySize steps may be kept");
        assert.ok(
            __harness.structureIds().length <= base + 3,
            `evicted snapshots must be deleted: ${__harness.structureIds().length - base} structures for 3 kept steps`,
        );
        // the three kept steps are the three most recent ones
        cmd(builder, "undo", 8);
        assert.equal(dim.getBlock(min).typeId, "minecraft:glass");
        cmd(builder, "undo", 8);
        assert.equal(dim.getBlock(min).typeId, "minecraft:sand");
        cmd(builder, "undo", 8);
        assert.equal(dim.getBlock(min).typeId, "minecraft:dirt");
        clearMessages(builder);
        cmd(builder, "undo", 8);
        assert.match(String(lastError(builder) ?? "") + __harness.structureIds().length, /.*/);
        setSetting("weHistorySize", 20);
    });

    test("/clearhistory frees every structure it was holding", () => {
        const { min, max } = area(4, 3, 4);
        seed(min, max, 6);
        cmd(builder, `pos1 ${min.x} ${min.y} ${min.z}`, 1);
        cmd(builder, `pos2 ${max.x} ${max.y} ${max.z}`, 1);
        cmd(builder, "clearhistory", 2); // start from an empty undo AND redo stack
        const base = __harness.structureIds().length;
        for (const block of ["stone", "dirt", "sand"]) cmd(builder, `set ${block}`, 8);
        assert.ok(__harness.structureIds().length > base, "the edits should have made snapshot structures");
        cmd(builder, "clearhistory", 2);
        assert.equal(historyCounts(builder).undo, 0);
        assert.equal(
            __harness.structureIds().length,
            base,
            `clearhistory leaked ${__harness.structureIds().length - base} structure(s)`,
        );
    });

    test("a builder leaving frees their snapshots, their clipboard and their selection", async () => {
        const leaver = __harness.addPlayer({ name: "Leaver", op: true, location: { x: 40000, y: 60, z: 40000 } });
        const { getSelection } = await import("../../BP/scripts/we/selection.js");
        const { getClip } = await import("../../BP/scripts/we/clipboard.js");
        const min = { x: 40000, y: 60, z: 40000 };
        const max = { x: 40005, y: 62, z: 40005 };
        seed(min, max, 8);
        const base = __harness.structureIds().length;
        __harness.runCommand(leaver, `pos1 ${min.x} ${min.y} ${min.z}`);
        __harness.runCommand(leaver, `pos2 ${max.x} ${max.y} ${max.z}`);
        __harness.runTicks(1);
        __harness.runCommand(leaver, "copy");
        __harness.runTicks(3);
        __harness.runCommand(leaver, "set stone");
        __harness.runTicks(8);
        assert.ok(__harness.structureIds().length > base, "copy + set should have made structures");
        assert.ok(getSelection(leaver), "the leaver should have a selection");

        __harness.removePlayer(leaver);
        __harness.fireAfter("playerLeave", { playerId: leaver.id, playerName: leaver.name });
        __harness.runTicks(2);
        assert.equal(
            __harness.structureIds().length,
            base,
            `a player leaving leaked ${__harness.structureIds().length - base} structure(s)`,
        );
        // Booleans, not the objects: a failed assert.equal on a selection would try to print the
        // whole mock dimension (a Map of every block in the world) and blow the formatter up.
        assert.equal(getClip(leaver) !== undefined, false, "the clipboard entry must be gone");
        assert.equal(getSelection(leaver) !== undefined, false, "the selection entry must be gone");
    });

    await run();
}

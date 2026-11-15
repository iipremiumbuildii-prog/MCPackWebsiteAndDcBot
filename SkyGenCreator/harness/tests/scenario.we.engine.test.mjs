// The WorldEdit edit engine: per-tick budget, fillBlocks tiling, the block limit vs what undo
// actually has to photograph, world-height clamping, cancel, two jobs, unloaded chunks.
//
// Several tests borrow system.runJob so they can step the edit generator one yield at a time. That
// is the granularity the real scheduler gets to stop at, and the mock's own job loop (2000 steps a
// tick) is explicitly not a timing model - see harness/README.txt.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { __harness, system } from "../mock/server.js";
import { bootWorldEdit, cmd, lastError, clearMessages, messages } from "./we_lib.mjs";

const WE_INDEX = fileURLToPath(new URL("../../BP/scripts/we/index.js", import.meta.url));
if (!existsSync(WE_INDEX)) {
    test("SKIP we engine (no BP/scripts/we/index.js yet)", () => {});
    await run();
} else {
    await bootWorldEdit();
    const { setSetting, settings } = await import("../../BP/scripts/core/settings.js");
    const { volumeOf } = await import("../../BP/scripts/we/struct.js");
    const { jobOf } = await import("../../BP/scripts/we/ops.js");
    const shapes = await import("../../BP/scripts/we/shapes.js");

    const dim = __harness.dimension();
    const builder = __harness.addPlayer({ name: "Builder", op: true, location: { x: 0, y: 70, z: 0 } });

    // Run a command but keep its edit generator instead of handing it to the mock's job loop.
    function startAndCapture(text) {
        const real = system.runJob;
        let gen;
        system.runJob = (g) => {
            gen = g;
            return 1;
        };
        try {
            const res = __harness.runCommand(builder, text);
            assert.equal(res.status, 0, res.message);
            __harness.runTicks(1); // core/cmd.js defers the handler by one tick
        } finally {
            system.runJob = real;
        }
        return gen;
    }

    // ---------------------------------------------------------------------------------------
    // fillBlocks tiling
    // ---------------------------------------------------------------------------------------

    test("no fillBlocks call ever exceeds the engine's 32768-block volume limit, including at a region's ragged edges", () => {
        const seen = [];
        const real = dim.fillBlocks;
        dim.fillBlocks = (volume, perm, options) => {
            seen.push(volume.getCapacity());
            return real(volume, perm, options);
        };
        try {
            // 100 x 70 x 100: not a multiple of the 32-block step on any axis, so the last tile on
            // every axis is a ragged remainder.
            cmd(builder, "pos1 500 0 500", 1);
            cmd(builder, "pos2 599 69 599", 1);
            cmd(builder, "set stone", 40);
        } finally {
            dim.fillBlocks = real;
        }
        assert.ok(seen.length > 0, "a single-block pattern should use native fillBlocks");
        const worst = Math.max(...seen);
        assert.ok(worst <= 32768, `largest fillBlocks volume was ${worst}, the engine limit is 32768`);
        assert.equal(dim.getBlock({ x: 599, y: 69, z: 599 }).typeId, "minecraft:stone", "the ragged far corner must still be filled");
        assert.equal(dim.getBlock({ x: 500, y: 0, z: 500 }).typeId, "minecraft:stone");
    });

    // ---------------------------------------------------------------------------------------
    // per-tick budget
    // ---------------------------------------------------------------------------------------

    test("a mixed-pattern /set hands control back every weBlocksPerTick blocks", () => {
        setSetting("weBlocksPerTick", 1000);
        cmd(builder, "pos1 900 0 900", 1);
        cmd(builder, "pos2 939 19 939", 1); // 40 x 20 x 40 = 32000, the per-block paint path
        const gen = startAndCapture('set "50%stone,50%dirt"');
        assert.ok(gen, "the edit should have started a job");
        const session = jobOf(builder);
        assert.ok(session, "the session should be registered while the job runs");

        const perResume = [];
        let last = 0;
        for (let i = 0; i < 500; i++) {
            const r = gen.next();
            perResume.push(session.visited - last);
            last = session.visited;
            if (r.done) break;
        }
        setSetting("weBlocksPerTick", 8000);
        const worst = Math.max(...perResume);
        assert.ok(worst <= 1001, `one resume covered ${worst} blocks; the budget is 1000`);
        assert.ok(perResume.length >= 30, `32000 blocks at 1000 a resume should need ~32 resumes, got ${perResume.length}`);
    });

    test("every shape is a streaming generator - no shape materialises its positions up front", () => {
        const gens = [
            ["spherePoints", shapes.spherePoints({ x: 0, y: 0, z: 0 }, 64, 64, 64, false)],
            ["cylPoints", shapes.cylPoints({ x: 0, y: 0, z: 0 }, 64, 64, false)],
            ["discPoints", shapes.discPoints({ x: 0, y: 0, z: 0 }, 64)],
            ["pyramidPoints", shapes.pyramidPoints({ x: 0, y: 0, z: 0 }, 64, false)],
            ["cuboidPoints", shapes.cuboidPoints({ x: 0, y: 0, z: 0 }, { x: 99, y: 99, z: 99 })],
            ["shellPoints", shapes.shellPoints({ x: 0, y: 0, z: 0 }, { x: 99, y: 99, z: 99 }, true)],
            ["linePoints", shapes.linePoints({ x: 0, y: 0, z: 0 }, { x: 999, y: 0, z: 0 })],
        ];
        for (const [name, g] of gens) {
            assert.equal(Object.prototype.toString.call(g), "[object Generator]", `${name} must stream, not build an array`);
            const first = g.next();
            assert.equal(first.done, false, `${name} should yield at least one position`);
            assert.equal(typeof first.value.x, "number", `${name} should yield block positions`);
        }
    });

    // ---------------------------------------------------------------------------------------
    // limits
    // ---------------------------------------------------------------------------------------

    test("weMaxBlocks is checked BEFORE the snapshot, and nothing is touched when it trips", () => {
        setSetting("weMaxBlocks", 1000);
        cmd(builder, "pos1 1200 0 1200", 1);
        cmd(builder, "pos2 1219 19 1219", 1); // 8000 blocks
        const before = __harness.structureIds().length;
        clearMessages(builder);
        cmd(builder, "set stone", 3);
        setSetting("weMaxBlocks", 2000000);
        assert.match(lastError(builder) ?? "", /limit/, "the refusal should name the limit");
        assert.equal(__harness.structureIds().length, before, "no snapshot structure may be created when the edit is refused");
        assert.equal(dim.getBlock({ x: 1200, y: 0, z: 1200 }).typeId, "minecraft:air", "nothing may be changed");
    });

    test("an op whose undo box dwarfs the blocks it writes is refused too - /walls must not photograph a box past the limit", () => {
        setSetting("weMaxBlocks", 10000);
        // 40^3 = 64000 blocks in the box; walls only writes 2*40*(40+40) = 6400 of them.
        cmd(builder, "pos1 1400 0 1400", 1);
        cmd(builder, "pos2 1439 39 1439", 1);
        assert.ok(volumeOf({ x: 1400, y: 0, z: 1400 }, { x: 1439, y: 39, z: 1439 }) > settings().weMaxBlocks);
        const before = __harness.structureIds().length;
        clearMessages(builder);
        cmd(builder, "walls stone", 5);
        setSetting("weMaxBlocks", 2000000);
        assert.match(lastError(builder) ?? "", /undo/i, "the refusal should say it is undo that cannot afford the box");
        assert.equal(__harness.structureIds().length, before, "no snapshot may be taken");
        assert.equal(dim.getBlock({ x: 1400, y: 0, z: 1400 }).typeId, "minecraft:air");
    });

    // ---------------------------------------------------------------------------------------
    // world height
    // ---------------------------------------------------------------------------------------

    test("a shape that pokes out of the top of the world still runs; the part inside the world is built", () => {
        const range = dim.heightRange;
        builder.location = { x: 1700, y: range.max - 6, z: 1700 };
        __harness.clearExceptions();
        clearMessages(builder);
        cmd(builder, "sphere stone 12", 30);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.ok(
            !/snapshot failed/i.test(messages(builder).join("\n")),
            `an edit that merely reaches past the world top must not be refused: ${messages(builder).join(" | ")}`,
        );
        assert.equal(dim.getBlock({ x: 1700, y: range.max - 6, z: 1700 }).typeId, "minecraft:stone", "the sphere centre should be stone");
    });

    test("an island near bedrock is built down to the world floor instead of being refused outright", () => {
        // standing at y=-20, a radius-40 island tapers ~60 blocks down: straight past y=-64
        builder.location = { x: 2200, y: -20, z: 2200 };
        __harness.clearExceptions();
        clearMessages(builder);
        cmd(builder, "island 40", 60);
        assert.deepEqual(__harness.getExceptions(), []);
        assert.ok(
            !/snapshot failed/i.test(messages(builder).join("\n")),
            `/island 40 at y=-20 was refused: ${messages(builder).join(" | ")}`,
        );
        assert.notEqual(dim.getBlock({ x: 2200, y: -21, z: 2200 }).typeId, "minecraft:air", "the island top should exist");
        // the part of the taper that runs off the bottom of the world is reported as skipped,
        // which is what proves the box was trimmed rather than the whole edit refused
        assert.match(
            messages(builder).join("\n"),
            /skipped/,
            "the blocks below bedrock should be reported as skipped, not silently dropped",
        );
    });

    // ---------------------------------------------------------------------------------------
    // unloaded chunks / snapshot failure
    // ---------------------------------------------------------------------------------------

    test("a snapshot that cannot be taken aborts BEFORE anything changes", () => {
        cmd(builder, "pos1 2600 60 2600", 1);
        cmd(builder, "pos2 2615 70 2615", 1);
        __harness.markUnloaded("minecraft:overworld", Math.floor(2608 / 16), Math.floor(2608 / 16));
        clearMessages(builder);
        const before = __harness.structureIds().length;
        cmd(builder, "set stone", 5);
        __harness.markLoaded("minecraft:overworld", Math.floor(2608 / 16), Math.floor(2608 / 16));
        assert.match(lastError(builder) ?? "", /Nothing was changed/i);
        assert.equal(dim.getBlock({ x: 2600, y: 60, z: 2600 }).typeId, "minecraft:air", "no block may have been written");
        assert.equal(__harness.structureIds().length, before, "half-made snapshot tiles must be cleaned up");
    });

    test("blocks in an unloaded chunk are counted as skipped, not thrown", () => {
        cmd(builder, "pos1 3000 60 3000", 1);
        cmd(builder, "pos2 3007 62 3007", 1);
        cmd(builder, "set stone", 5); // snapshot taken while everything is loaded
        __harness.markUnloaded("minecraft:overworld", Math.floor(3000 / 16), Math.floor(3000 / 16));
        __harness.clearExceptions();
        cmd(builder, "replace stone dirt", 5); // per-block path, so it really calls getBlock
        __harness.markLoaded("minecraft:overworld", Math.floor(3000 / 16), Math.floor(3000 / 16));
        assert.deepEqual(__harness.getExceptions(), [], "an unloaded chunk must not throw out of the job");
    });

    // ---------------------------------------------------------------------------------------
    // cancel / two jobs
    // ---------------------------------------------------------------------------------------

    test("/wecancel stops a running edit, and undo still puts the whole box back", () => {
        setSetting("weBlocksPerTick", 1); // one block per resume, so the job cannot finish in a tick
        cmd(builder, "pos1 3400 0 3400", 1);
        cmd(builder, "pos2 3419 19 3419", 1); // 8000 blocks
        __harness.runCommand(builder, 'set "50%stone,50%dirt"');
        __harness.runTicks(1);
        assert.ok(jobOf(builder), "the edit should still be running after one tick");
        assert.equal(__harness.runCommand(builder, "wecancel").status, 0);
        __harness.runTicks(3);
        setSetting("weBlocksPerTick", 8000);
        assert.ok(!jobOf(builder), "the cancelled job should be gone");
        cmd(builder, "undo", 10);
        for (const p of [
            { x: 3400, y: 0, z: 3400 },
            { x: 3410, y: 10, z: 3410 },
            { x: 3419, y: 19, z: 3419 },
        ]) {
            assert.equal(dim.getBlock(p).typeId, "minecraft:air", `undo of a cancelled edit must restore ${JSON.stringify(p)}`);
        }
    });

    test("a second edit while one is running is refused, and the first finishes undisturbed", () => {
        setSetting("weBlocksPerTick", 1);
        cmd(builder, "pos1 3800 0 3800", 1);
        cmd(builder, "pos2 3819 19 3819", 1);
        __harness.runCommand(builder, 'set "50%stone,50%dirt"');
        __harness.runTicks(1);
        clearMessages(builder);
        __harness.runCommand(builder, "set glass");
        __harness.runTicks(1);
        assert.match(lastError(builder) ?? "", /still running/i);
        clearMessages(builder);
        __harness.runCommand(builder, "undo");
        __harness.runTicks(1);
        assert.match(lastError(builder) ?? "", /still running/i, "undo must be refused while the edit is painting");
        __harness.runTicks(20);
        setSetting("weBlocksPerTick", 8000);
        const got = dim.getBlock({ x: 3810, y: 5, z: 3810 }).typeId;
        assert.ok(got === "minecraft:stone" || got === "minecraft:dirt", `the first edit should have finished, got ${got}`);
    });

    // ---------------------------------------------------------------------------------------
    // paste skip-air budget
    // ---------------------------------------------------------------------------------------

    test("paste skipair gives time back to the server even when the clipboard is nearly all air", () => {
        setSetting("weBlocksPerTick", 500);
        cmd(builder, "pos1 4600 60 4600", 1);
        cmd(builder, "pos2 4629 79 4629", 1); // 30 x 20 x 30 = 18000 positions, one of them a block
        dim.setBlockType({ x: 4600, y: 60, z: 4600 }, "minecraft:gold_block");
        builder.location = { x: 4600, y: 60, z: 4600 };
        cmd(builder, "copy", 3);
        builder.location = { x: 5000, y: 60, z: 5000 };
        const gen = startAndCapture("paste true");
        assert.ok(gen, "the skip-air paste should have started a job");
        let resumes = 0;
        for (; resumes < 4000; resumes++) {
            if (gen.next().done) break;
        }
        setSetting("weBlocksPerTick", 8000);
        assert.ok(
            resumes >= 10,
            `an 18000-position skip-air paste yielded only ${resumes} time(s): air positions never charge the per-tick budget`,
        );
        assert.equal(dim.getBlock({ x: 5000, y: 60, z: 5000 }).typeId, "minecraft:gold_block");
    });

    await run();
}

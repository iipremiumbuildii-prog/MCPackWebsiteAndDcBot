// Copy / rotate / flip / paste, checked BLOCK BY BLOCK against an expectation written from first
// principles (harness/tests/we_lib.mjs TRANSFORMS) rather than from we/struct.js's own maths.
//
// The test structure is 70 x 10 x 90, deliberately LARGER than one 64x64 structure tile on both
// horizontal axes, so every paste exercises the multi-tile offset maths (2 x 1 x 2 = 4 tiles) that
// the module's author flagged as derived-but-never-tested. It also straddles x=0 and z=0 so the
// negative-coordinate paths are covered.
//
// WHAT THIS CAN AND CANNOT PROVE
//   Verified independently: that the four tiles land in the right places relative to each other,
//   that the whole clipboard behaves as one rigid body rotated about the player's feet, that the
//   paste offset is measured from where the player stood at COPY time, and that pasteBounds() (what
//   undo snapshots) is exactly the footprint that gets written.
//   NOT verified here: whether the real engine's StructureRotation.Rotate90 turns clockwise as
//   harness/mock/server.js assumes. The mock's place() is a reimplementation, not the game. If the
//   real engine turns the other way, every result below stays self-consistent but comes out
//   mirrored in game. See the final report.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";
import { bootWorldEdit, cmd, composeOps, transformedBounds } from "./we_lib.mjs";

const WE_INDEX = fileURLToPath(new URL("../../BP/scripts/we/index.js", import.meta.url));
if (!existsSync(WE_INDEX)) {
    test("SKIP we transforms (no BP/scripts/we/index.js yet)", () => {});
    await run();
} else {
    await bootWorldEdit();
    const { getClip, pasteBounds } = await import("../../BP/scripts/we/clipboard.js");

    const dim = __harness.dimension();
    const builder = __harness.addPlayer({ name: "Builder", op: true, location: { x: 0, y: 60, z: 0 } });

    // ---- the source build -------------------------------------------------------------------
    const SIZE = { x: 70, y: 10, z: 90 };
    const SRC = { x: -30, y: 60, z: -40 }; // straddles x=0 and z=0
    const COPY_FROM = { x: -25, y: 60, z: -35 }; // where the builder stands when copying

    const PALETTE = [
        "minecraft:stone",
        "minecraft:dirt",
        "minecraft:cobblestone",
        "minecraft:oak_planks",
        "minecraft:sand",
        "minecraft:air",
    ];
    // Distinct markers so a mirrored-but-otherwise-plausible result cannot pass by luck.
    const MARKERS = new Map([
        ["0,0,0", "minecraft:gold_block"],
        ["69,0,0", "minecraft:iron_block"],
        ["0,0,89", "minecraft:diamond_block"],
        ["69,0,89", "minecraft:emerald_block"],
        ["0,9,0", "minecraft:lapis_block"],
        ["69,9,89", "minecraft:redstone_block"],
    ]);

    function sourceBlock(rx, ry, rz) {
        const marker = MARKERS.get(`${rx},${ry},${rz}`);
        if (marker) return marker;
        // A run of bricks along one bottom edge: an edge, not just corners, so a 180 that swapped
        // only the corners would still be caught.
        if (ry === 0 && rz === 0 && rx >= 5 && rx <= 14) return "minecraft:brick_block";
        const h = (rx * 7919 + ry * 104729 + rz * 1299709) % PALETTE.length;
        return PALETTE[h];
    }

    for (let rx = 0; rx < SIZE.x; rx++) {
        for (let ry = 0; ry < SIZE.y; ry++) {
            for (let rz = 0; rz < SIZE.z; rz++) {
                dim.setBlockType({ x: SRC.x + rx, y: SRC.y + ry, z: SRC.z + rz }, sourceBlock(rx, ry, rz));
            }
        }
    }

    cmd(builder, `pos1 ${SRC.x} ${SRC.y} ${SRC.z}`, 1);
    cmd(builder, `pos2 ${SRC.x + SIZE.x - 1} ${SRC.y + SIZE.y - 1} ${SRC.z + SIZE.z - 1}`, 1);

    // where the region's own min corner sits relative to the builder's feet at copy time
    const ANCHOR = { x: SRC.x - COPY_FROM.x, y: SRC.y - COPY_FROM.y, z: SRC.z - COPY_FROM.z };

    let pasteSlot = 0;
    function nextPastePosition() {
        // Far apart so no two pastes can overlap, and high enough that nothing clips the world top.
        return { x: 3000 + pasteSlot++ * 400, y: 100, z: 3000 };
    }

    /**
     * Copy fresh, apply the listed builder-visible operations, paste at a clean spot, then check
     * every one of the 63000 source blocks against the independent expectation.
     */
    function checkTransform(label, ops, commands) {
        const expect = composeOps(ops);
        builder.location = { ...COPY_FROM };
        cmd(builder, "copy", 2);
        for (const c of commands) cmd(builder, c, 2);

        const at = nextPastePosition();
        builder.location = { ...at };

        // pasteBounds() is what runEdit snapshots for undo: it must be exactly the footprint.
        const clip = getClip(builder);
        const predicted = pasteBounds(builder, clip);
        const wanted = transformedBounds(expect, ANCHOR, SIZE);
        assert.deepEqual(
            predicted.min,
            { x: at.x + wanted.min.x, y: at.y + wanted.min.y, z: at.z + wanted.min.z },
            `${label}: pasteBounds min (undo would miss part of the paste)`,
        );
        assert.deepEqual(
            predicted.max,
            { x: at.x + wanted.max.x, y: at.y + wanted.max.y, z: at.z + wanted.max.z },
            `${label}: pasteBounds max (undo would miss part of the paste)`,
        );

        __harness.clearExceptions();
        cmd(builder, "paste", 6);
        assert.deepEqual(__harness.getExceptions(), [], `${label}: paste threw`);

        let checked = 0;
        for (let rx = 0; rx < SIZE.x; rx++) {
            for (let ry = 0; ry < SIZE.y; ry++) {
                for (let rz = 0; rz < SIZE.z; rz++) {
                    const rel = { x: ANCHOR.x + rx, y: ANCHOR.y + ry, z: ANCHOR.z + rz };
                    const t = expect(rel);
                    const world = { x: at.x + t.x, y: at.y + t.y, z: at.z + t.z };
                    const got = dim.getBlock(world).typeId;
                    const want = sourceBlock(rx, ry, rz);
                    if (got !== want) {
                        assert.fail(
                            `${label}: source (${rx},${ry},${rz}) should be ${want} at ` +
                                `(${world.x},${world.y},${world.z}) but found ${got}`,
                        );
                    }
                    checked++;
                }
            }
        }
        assert.equal(checked, SIZE.x * SIZE.y * SIZE.z);
    }

    test("copy -> paste puts a 70x10x90 build down block for block, offset from where you copied", () => {
        checkTransform("paste", ["none"], []);
    });

    test("rotate 90 -> paste is one rigid quarter turn about the builder's feet, across all 4 tiles", () => {
        checkTransform("rotate 90", ["rot90"], ["rotate 90"]);
    });

    test("rotate 180 -> paste", () => {
        checkTransform("rotate 180", ["rot180"], ["rotate 180"]);
    });

    test("rotate 270 -> paste", () => {
        checkTransform("rotate 270", ["rot270"], ["rotate 270"]);
    });

    test("flip x -> paste mirrors along world X only", () => {
        checkTransform("flip x", ["flipx"], ["flip x"]);
    });

    test("flip z -> paste mirrors along world Z only", () => {
        checkTransform("flip z", ["flipz"], ["flip z"]);
    });

    test("rotate 90 THEN flip x - the flip must be in world axes, not clipboard axes", () => {
        checkTransform("rotate 90 + flip x", ["rot90", "flipx"], ["rotate 90", "flip x"]);
    });

    test("rotate 270 THEN flip z", () => {
        checkTransform("rotate 270 + flip z", ["rot270", "flipz"], ["rotate 270", "flip z"]);
    });

    test("flip x THEN rotate 180", () => {
        checkTransform("flip x + rotate 180", ["flipx", "rot180"], ["flip x", "rotate 180"]);
    });

    test("two 90 rotations equal one 180", () => {
        checkTransform("90 + 90", ["rot90", "rot90"], ["rotate 90", "rotate 90"]);
    });

    test("flipping the same axis twice is the identity", () => {
        checkTransform("flip x twice", ["flipx", "flipx"], ["flip x", "flip x"]);
    });

    await run();
}

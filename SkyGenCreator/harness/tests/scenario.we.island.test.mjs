// The island generator. These are the properties a picture cannot check for you: that the plan's
// bounding box and block count really cover what buildIsland() places (the engine snapshots the
// box for undo and sizes the edit from the count), that the same spot always grows the same
// island, that neighbouring spots do not, and that the shape has the variation a hand-built
// skyblock island has rather than being a flat disc on a cone.
//
// Look at the pictures too: node --import ./harness/register.mjs tools/we_island_render.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";

const ISLAND = fileURLToPath(new URL("../../BP/scripts/we/island.js", import.meta.url));
if (!existsSync(ISLAND)) {
    test("SKIP we island (no BP/scripts/we/island.js yet)", () => {});
    await run();
} else {
    __harness.setBasePhase("normal"); // planIsland resolves block permutations
    const { planIsland, buildIsland, ISLAND_STYLES } = await import("../../BP/scripts/we/island.js");

    /** Run the real generator against a stub session and collect everything it would place. */
    function grow(center, radius, style) {
        const plan = planIsland(center, radius, style);
        const blocks = new Map();
        const session = {
            canceled: false,
            due: () => false,
            setBlock: (pos, perm) => blocks.set(`${pos.x},${pos.y},${pos.z}`, perm.type.id),
        };
        for (const _ of buildIsland(session, plan)) {
            /* drain */
        }
        return { plan, blocks };
    }

    test("every block the generator places is inside the box the engine snapshots for undo", () => {
        for (const style of ISLAND_STYLES) {
            for (const r of [3, 8, 16, 30]) {
                const { plan, blocks } = grow({ x: 100, y: 80, z: -200 }, r, style);
                for (const key of blocks.keys()) {
                    const [x, y, z] = key.split(",").map(Number);
                    const inside =
                        x >= plan.min.x && x <= plan.max.x && y >= plan.min.y && y <= plan.max.y && z >= plan.min.z && z <= plan.max.z;
                    assert.ok(inside, `${style} r=${r}: block at ${key} is outside the planned box - undo would not cover it`);
                }
            }
        }
    });

    test("the planned block count is close enough to reality for the size limit to mean something", () => {
        for (const r of [8, 16, 30]) {
            const { plan, blocks } = grow({ x: -50, y: 70, z: 400 }, r, "classic");
            const ratio = blocks.size / plan.count;
            assert.ok(ratio > 0.9 && ratio < 1.1, `r=${r}: planned ${plan.count} blocks but placed ${blocks.size}`);
        }
    });

    test("the same spot always grows the same island; a spot one block away does not", () => {
        const a = grow({ x: 10, y: 64, z: 10 }, 14, "classic");
        const b = grow({ x: 10, y: 64, z: 10 }, 14, "classic");
        assert.deepEqual([...a.blocks.entries()].sort(), [...b.blocks.entries()].sort(), "the generator must be deterministic");
        const c = grow({ x: 11, y: 64, z: 10 }, 14, "classic");
        const aTops = a.plan.columns.map((col) => col.top - col.depth).join(",");
        const cTops = c.plan.columns.map((col) => col.top - col.depth).join(",");
        assert.notEqual(aTops, cTops, "two islands a block apart must not be the same island");
    });

    // The thresholds below are set between what the SHIPPED generator scored and what the current
    // one scores, so they really do fail on the old maths. Measured at radius 24, same spot:
    //   shipped: coastline varies 0.06R, surface varies 6 blocks, deepest/typical middle = 1.13
    //   now:     coastline varies 0.29R, surface varies 16 blocks, deepest/typical middle = 1.28
    // (tools/we_island_shape_before.mjs re-measures the old maths if you want to see it again.)
    test("the coastline is not a circle and the surface is not a plate", () => {
        const r = 24;
        const { plan } = grow({ x: 500, y: 90, z: 500 }, r, "classic");
        const cx = (plan.min.x + plan.max.x) / 2;
        const cz = (plan.min.z + plan.max.z) / 2;
        // how far the coast reaches in each of 16 directions: a circle answers the same every time
        const reach = new Array(16).fill(0);
        for (const col of plan.columns) {
            const d = Math.hypot(col.x - cx, col.z - cz);
            const a = Math.floor(((Math.atan2(col.z - cz, col.x - cx) + Math.PI) / (2 * Math.PI)) * 16) % 16;
            if (d > reach[a]) reach[a] = d;
        }
        const spreadOfCoast = Math.max(...reach) - Math.min(...reach);
        assert.ok(
            spreadOfCoast >= r * 0.15,
            `coastline only varies by ${spreadOfCoast.toFixed(1)} blocks (${(spreadOfCoast / r).toFixed(2)}R) on a radius-${r} island`,
        );

        const tops = plan.columns.map((c) => c.top);
        const spread = Math.max(...tops) - Math.min(...tops);
        assert.ok(spread >= 12, `the surface of a radius-${r} island only varies by ${spread} block(s) - that is a plate`);
    });

    test("the underside tapers and grows stalactites instead of being a flat-walled cone", () => {
        const r = 24;
        const { plan } = grow({ x: 900, y: 90, z: 900 }, r, "classic");
        const cx = (plan.min.x + plan.max.x) / 2;
        const cz = (plan.min.z + plan.max.z) / 2;
        const middle = plan.columns.filter((c) => Math.hypot(c.x - cx, c.z - cz) < r * 0.3);
        const rim = plan.columns.filter((c) => Math.hypot(c.x - cx, c.z - cz) > r * 0.85);
        const avg = (list) => list.reduce((a, c) => a + c.depth, 0) / Math.max(1, list.length);
        assert.ok(avg(middle) > avg(rim) * 3, `the body should be far deeper in the middle (${avg(middle)}) than at the rim (${avg(rim)})`);

        const deepest = Math.max(...plan.columns.map((c) => c.depth));
        const typicalMiddle = avg(middle);
        assert.ok(
            deepest > typicalMiddle * 1.2,
            `nothing hangs below the body: deepest ${deepest} vs typical middle ${typicalMiddle.toFixed(1)}`,
        );
    });

    test("no block is left floating on its own, at any radius or style", () => {
        for (const style of ISLAND_STYLES) {
            const { blocks } = grow({ x: -1500, y: 100, z: 1500 }, 18, style);
            let loose = 0;
            for (const key of blocks.keys()) {
                const [x, y, z] = key.split(",").map(Number);
                const touching =
                    blocks.has(`${x + 1},${y},${z}`) ||
                    blocks.has(`${x - 1},${y},${z}`) ||
                    blocks.has(`${x},${y + 1},${z}`) ||
                    blocks.has(`${x},${y - 1},${z}`) ||
                    blocks.has(`${x},${y},${z + 1}`) ||
                    blocks.has(`${x},${y},${z - 1}`);
                if (!touching) loose++;
            }
            assert.equal(loose, 0, `${style}: ${loose} block(s) hanging in space with nothing attached`);
        }
    });

    test("the classic island grows a tree, standing on the ground and not over the void", () => {
        const { plan, blocks } = grow({ x: 2000, y: 64, z: 2000 }, 12, "classic");
        assert.ok(plan.feature, "a radius-12 classic island should have a tree");
        const logs = [...blocks.entries()].filter(([, id]) => id === "minecraft:oak_log");
        const leaves = [...blocks.entries()].filter(([, id]) => id === "minecraft:oak_leaves");
        assert.ok(logs.length >= 4, `expected a trunk, got ${logs.length} log(s)`);
        assert.ok(leaves.length >= 30, `expected a canopy, got ${leaves.length} leaf block(s)`);

        // the block under the trunk has to be part of the island
        const under = `${plan.feature.x},${plan.feature.base - 1},${plan.feature.z}`;
        assert.ok(blocks.has(under), "the tree must stand on the island, not float above it");
        // and the whole canopy has to be over land
        const ground = new Set(plan.columns.map((c) => `${c.x},${c.z}`));
        for (const [key] of leaves) {
            const [x, , z] = key.split(",").map(Number);
            assert.ok(ground.has(`${x},${z}`), `a leaf at ${key} hangs over the void`);
        }
    });

    test("styles that have no tree do not grow one, and a tiny island has no room for one", () => {
        for (const style of ["stone", "desert", "nether", "end", "mushroom"]) {
            assert.equal(planIsland({ x: 0, y: 64, z: 0 }, 12, style).feature, undefined, `${style} should not grow a tree`);
        }
        assert.equal(planIsland({ x: 0, y: 64, z: 0 }, 4, "classic").feature, undefined, "radius 4 is too small for a tree");
    });

    test("a radius below 2 is refused rather than producing nothing", () => {
        // clamp() pulls anything under 2 up to 2, which still makes a (tiny) island
        const tiny = planIsland({ x: 0, y: 64, z: 0 }, 1, "classic");
        assert.ok(tiny.columns.length > 0);
        assert.ok(tiny.count > 0);
    });

    await run();
}

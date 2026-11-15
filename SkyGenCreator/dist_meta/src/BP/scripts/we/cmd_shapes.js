import { command } from "../core/cmd.js";
import { ISLAND_STYLES } from "./island.js";
import { doCyl, doIsland, doPlatform, doPyramid, doSphere } from "./shapeops.js";

// Shapes are built where you stand, so they work in an empty sky with no selection at all.
const PATTERN = { name: "pattern", type: "string" };
const HOLLOW = { name: "hollow", type: "bool", optional: true };

function builder(name, description, params, handler) {
    command({ name, description, permission: "builder", params }, handler);
}

builder(
    "sphere",
    "Build a sphere where you stand",
    [PATTERN, { name: "radius", type: "int" }, HOLLOW],
    (ctx, pattern, radius, hollow) => {
        doSphere(ctx.player, pattern, radius, !!hollow);
    },
);

builder(
    "cyl",
    "Build a cylinder where you stand",
    [PATTERN, { name: "radius", type: "int" }, { name: "height", type: "int", optional: true }, HOLLOW],
    (ctx, pattern, radius, height, hollow) => {
        doCyl(ctx.player, pattern, radius, height ?? 1, !!hollow);
    },
);

builder(
    "pyramid",
    "Build a pyramid where you stand",
    [PATTERN, { name: "size", type: "int" }, HOLLOW],
    (ctx, pattern, size, hollow) => {
        doPyramid(ctx.player, pattern, size, !!hollow);
    },
);

builder(
    "platform",
    "Drop a flat disc under your feet - how you start in the void",
    [PATTERN, { name: "radius", type: "int" }],
    (ctx, pattern, radius) => {
        doPlatform(ctx.player, pattern, radius);
    },
);

builder(
    "island",
    "Grow a floating sky island under your feet",
    [{ name: "radius", type: "int" }, { name: "style", type: "enum", values: ISLAND_STYLES, optional: true }],
    (ctx, radius, style) => {
        doIsland(ctx.player, radius, style ?? "classic");
    },
);

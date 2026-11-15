import { command } from "../core/cmd.js";
import {
    doCenter,
    doDrain,
    doHollow,
    doLine,
    doMove,
    doNaturalize,
    doOverlay,
    doReplace,
    doSet,
    doShell,
    doStack,
} from "./region.js";

// Region commands. Everything that takes a pattern takes ONE word: a pattern with a % or a space
// has to be quoted, and the error messages say so.
const PATTERN = { name: "pattern", type: "string" };
const DIR = { name: "direction", type: "string", optional: true };

function builder(name, description, params, handler) {
    command({ name, description, permission: "builder", params }, handler);
}

builder("set", 'Fill the selection - /set stone or /set "70%stone,30%dirt"', [PATTERN], (ctx, pattern) => {
    doSet(ctx.player, pattern);
});

builder(
    "replace",
    "Swap one block for another inside the selection",
    [{ name: "mask", type: "string" }, PATTERN],
    (ctx, mask, pattern) => {
        doReplace(ctx.player, mask, pattern);
    },
);

builder("walls", "Fill the four sides of the selection", [PATTERN], (ctx, pattern) => {
    doShell(ctx.player, pattern, false);
});

builder("faces", "Fill all six sides of the selection", [PATTERN], (ctx, pattern) => {
    doShell(ctx.player, pattern, true);
});

builder("hollow", "Empty the inside of the selection", [{ name: "thickness", type: "int", optional: true }], (ctx, thickness) => {
    doHollow(ctx.player, thickness);
});

builder("overlay", "Lay a block on top of the surface in the selection", [PATTERN], (ctx, pattern) => {
    doOverlay(ctx.player, pattern);
});

builder("center", "Set the middle block(s) of the selection", [PATTERN], (ctx, pattern) => {
    doCenter(ctx.player, pattern);
});

builder("drain", "Remove water and lava (selection, or a radius around you)", [{ name: "radius", type: "int", optional: true }], (ctx, radius) => {
    doDrain(ctx.player, radius);
});

builder("naturalize", "Re-layer the selection into grass, dirt and stone", [], (ctx) => {
    doNaturalize(ctx.player);
});

builder("stack", "Repeat the selection in a direction", [{ name: "count", type: "int" }, DIR], (ctx, count, dir) => {
    doStack(ctx.player, count, dir);
});

builder("move", "Move the selection contents", [{ name: "distance", type: "int" }, DIR], (ctx, distance, dir) => {
    doMove(ctx.player, distance, dir);
});

builder("line", "Draw a line from corner 1 to corner 2", [PATTERN], (ctx, pattern) => {
    doLine(ctx.player, pattern);
});

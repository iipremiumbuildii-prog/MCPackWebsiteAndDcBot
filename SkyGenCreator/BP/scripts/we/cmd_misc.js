import { ItemStack } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { flow, info, ok } from "../core/ui.js";
import { BRUSH_ID, BRUSH_SHAPES, configureBrush, describeBrush, getBrush } from "./brush.js";
import { clearHistory } from "./history.js";
import { openWorldEdit } from "./menu.js";
import { doAscend, doDescend, doThru, doUnstuck, doUp } from "./nav.js";
import { applyHistory, cancelJob } from "./ops.js";

function builder(name, description, params, handler) {
    command({ name, description, permission: "builder", params }, handler);
}

builder("undo", "Take back your last edit", [{ name: "count", type: "int", optional: true }], (ctx, count) => {
    applyHistory(ctx.player, count, "undo");
});

builder("redo", "Put back what you undid", [{ name: "count", type: "int", optional: true }], (ctx, count) => {
    applyHistory(ctx.player, count, "redo");
});

builder("clearhistory", "Forget your undo history", [], (ctx) => {
    const n = clearHistory(ctx.player.id);
    ok(ctx.player, `Cleared ${n} saved step(s).`);
});

builder("wecancel", "Stop the edit you have running", [], (ctx) => {
    if (cancelJob(ctx.player)) info(ctx.player, "Stopping...");
    else info(ctx.player, "You have nothing running.");
});

builder("we", "Open the WorldEdit menu", [], (ctx) => {
    flow(ctx.player, openWorldEdit);
});

// ---------------------------------------------------------------------------------------------
// Brush
// ---------------------------------------------------------------------------------------------

builder(
    "brush",
    "Set your brush - hold the WorldEdit Brush and aim",
    [
        { name: "shape", type: "enum", values: BRUSH_SHAPES },
        { name: "pattern", type: "string", optional: true },
        { name: "radius", type: "int", optional: true },
        { name: "height", type: "int", optional: true },
    ],
    (ctx, shape, pattern, radius, height) => {
        const ok2 = configureBrush(ctx.player, shape, pattern, radius, height);
        if (!ok2 || shape === "none") return;
        const container = ctx.player.getComponent("minecraft:inventory")?.container;
        if (container && !container.contains(new ItemStack(BRUSH_ID, 1))) {
            const left = container.addItem(new ItemStack(BRUSH_ID, 1));
            if (left) ctx.player.dimension.spawnItem(left, ctx.player.location);
            info(ctx.player, `§7Brush tool added to your inventory. ${describeBrush(getBrush(ctx.player))}`);
        }
    },
);

// ---------------------------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------------------------

builder("up", "Teleport up and put a block under your feet", [{ name: "amount", type: "int" }], (ctx, amount) => {
    doUp(ctx.player, amount);
});

builder("thru", "Step through the wall in front of you", [], (ctx) => {
    doThru(ctx.player);
});

builder("ascend", "Go up to the next floor", [], (ctx) => {
    doAscend(ctx.player);
});

builder("descend", "Go down to the floor below", [], (ctx) => {
    doDescend(ctx.player);
});

builder("unstuck", "Get out of a block you are inside", [], (ctx) => {
    doUnstuck(ctx.player);
});

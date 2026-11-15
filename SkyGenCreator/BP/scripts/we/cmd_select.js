import { ItemStack } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { err, info, ok } from "../core/ui.js";
import { floorVec } from "../core/util.js";
import { doCount, doDistr } from "./reports.js";
import {
    clearSelection,
    describeSelection,
    DIRECTIONS,
    expandSelection,
    outsetSelection,
    setPos1,
    setPos2,
    shiftSelection,
    WAND_ID,
} from "./selection.js";

// Selection commands. `direction` is a plain string rather than a command enum so the same eight
// words can be used by expand, contract, shift, stack and move - one enum value may only belong to
// one enum, and a rejected registration would silently drop the command.
const DIR_PARAM = { name: "direction", type: "string", optional: true };
const DIR_HELP = `Directions: §f${DIRECTIONS.join(" ")}§7 (§fme§7 = the way you are facing, §fvert§7 = full world height).`;

function builder(name, description, params, handler) {
    command({ name, description, permission: "builder", params }, handler);
}

function guard(ctx, fn) {
    try {
        fn();
    } catch (e) {
        ctx.fail(String(e?.message ?? e));
    }
}

function lookedAtBlock(player) {
    try {
        return player.getBlockFromViewDirection({ maxDistance: 300, includeLiquidBlocks: true })?.block;
    } catch {
        return undefined;
    }
}

builder("wand", "Get the WorldEdit selection wand", [], (ctx) => {
    const container = ctx.player.getComponent("minecraft:inventory")?.container;
    const left = container?.addItem(new ItemStack(WAND_ID, 1));
    if (left) ctx.player.dimension.spawnItem(left, ctx.player.location);
    ok(ctx.player, "Here is your wand.");
    info(ctx.player, "§7Break a block = corner 1 · tap a block = corner 2 · sneak + use in the air = menu.");
});

builder("pos1", "Set selection corner 1 (your feet, or a position)", [{ name: "position", type: "location", optional: true }], (ctx, pos) => {
    setPos1(ctx.player, floorVec(pos ?? ctx.player.location));
});

builder("pos2", "Set selection corner 2 (your feet, or a position)", [{ name: "position", type: "location", optional: true }], (ctx, pos) => {
    setPos2(ctx.player, floorVec(pos ?? ctx.player.location));
});

builder("hpos1", "Set corner 1 to the block you are looking at", [], (ctx) => {
    const block = lookedAtBlock(ctx.player);
    if (!block) return err(ctx.player, "You are not looking at a block within 300 blocks.");
    setPos1(ctx.player, floorVec(block.location));
});

builder("hpos2", "Set corner 2 to the block you are looking at", [], (ctx) => {
    const block = lookedAtBlock(ctx.player);
    if (!block) return err(ctx.player, "You are not looking at a block within 300 blocks.");
    setPos2(ctx.player, floorVec(block.location));
});

builder("desel", "Clear your selection", [], (ctx) => {
    clearSelection(ctx.player);
    info(ctx.player, "Selection cleared.");
});

builder(
    "expand",
    "Grow the selection on one side",
    [{ name: "amount", type: "int" }, DIR_PARAM],
    (ctx, amount, dir) =>
        guard(ctx, () => {
            expandSelection(ctx.player, amount, dir);
            info(ctx.player, `Expanded.\n${describeSelection(ctx.player)}`);
        }),
);

builder(
    "contract",
    "Shrink the selection on one side",
    [{ name: "amount", type: "int" }, DIR_PARAM],
    (ctx, amount, dir) =>
        guard(ctx, () => {
            expandSelection(ctx.player, -amount, dir);
            info(ctx.player, `Contracted.\n${describeSelection(ctx.player)}`);
        }),
);

builder(
    "shift",
    "Slide the whole selection",
    [{ name: "amount", type: "int" }, DIR_PARAM],
    (ctx, amount, dir) =>
        guard(ctx, () => {
            shiftSelection(ctx.player, amount, dir);
            info(ctx.player, `Shifted.\n${describeSelection(ctx.player)}`);
        }),
);

builder("outset", "Grow the selection on all six sides", [{ name: "amount", type: "int" }], (ctx, amount) =>
    guard(ctx, () => {
        outsetSelection(ctx.player, amount);
        info(ctx.player, `Outset.\n${describeSelection(ctx.player)}`);
    }),
);

builder("inset", "Shrink the selection on all six sides", [{ name: "amount", type: "int" }], (ctx, amount) =>
    guard(ctx, () => {
        outsetSelection(ctx.player, -amount);
        info(ctx.player, `Inset.\n${describeSelection(ctx.player)}`);
    }),
);

builder("size", "Show the size of your selection", [], (ctx) => {
    ctx.player.sendMessage(`§8--- §bSelection §8---\n${describeSelection(ctx.player)}\n§8${DIR_HELP}`);
});

builder("count", "Count blocks matching a mask in the selection", [{ name: "mask", type: "string" }], (ctx, mask) => {
    doCount(ctx.player, mask);
});

builder("distr", "List which blocks fill the selection", [], (ctx) => {
    doDistr(ctx.player);
});

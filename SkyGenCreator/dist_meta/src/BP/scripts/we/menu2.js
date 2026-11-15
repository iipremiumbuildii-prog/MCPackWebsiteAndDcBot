import { ItemStack } from "@minecraft/server";
import { confirm, info, menu, modal, ok } from "../core/ui.js";
import { BRUSH_ID, BRUSH_SHAPES, configureBrush, describeBrush, getBrush } from "./brush.js";
import { describeClip, getClip, listSchems, schemInfo } from "./clipboard.js";
import { doCopy, doCut, doFlip, doPaste, doRotate, doSchem } from "./clipops.js";
import { clearHistory, historyCounts } from "./history.js";
// menu.js imports this file too; the cycle is safe because both sides only call each other's
// hoisted function declarations at click time, never while the modules are being evaluated.
import { pickPattern } from "./menu.js";
import { doAscend, doDescend, doThru, doUnstuck, doUp } from "./nav.js";
import { applyHistory, cancelJob, jobOf } from "./ops.js";

// The second half of the WorldEdit menu tree. Split from menu.js purely to keep both files well
// under the 500 line rule.

const ICON = {
    clip: "textures/ui/copy",
    trash: "textures/ui/trash",
    brush: "textures/ui/creative_icon",
    undo: "textures/ui/refresh",
    nav: "textures/ui/arrow_left",
    help: "textures/ui/chat_send",
    save: "textures/ui/icon_recipe_item",
};

// ---------------------------------------------------------------------------------------------
// Clipboard & schematics
// ---------------------------------------------------------------------------------------------

export function openClipMenu(player, back) {
    const here = () => openClipMenu(player, back);
    const clip = getClip(player);
    return menu(player, {
        title: "Clipboard",
        body: `${describeClip(clip)}\n\n§7Paste puts the blocks back in the same place relative to you as when you copied them.`,
        buttons: [
            { text: "§lCopy selection", icon: ICON.clip, run: () => (doCopy(player), here()) },
            { text: "Cut selection", icon: ICON.trash, run: () => (doCut(player), undefined) },
            clip && { text: "§lPaste here", run: () => (doPaste(player, false), undefined) },
            clip && { text: "Paste, skipping air", run: () => (doPaste(player, true), undefined) },
            clip && { text: "Rotate 90°", run: () => (doRotate(player, 90), here()) },
            clip && { text: "Rotate 180°", run: () => (doRotate(player, 180), here()) },
            clip && { text: "Flip along X", run: () => (doFlip(player, "x"), here()) },
            clip && { text: "Flip along Z", run: () => (doFlip(player, "z"), here()) },
            { text: "§lSchematics", icon: ICON.save, run: () => openSchemMenu(player, here) },
        ],
        back,
    });
}

function openSchemMenu(player, back) {
    const here = () => openSchemMenu(player, back);
    const names = listSchems();
    return menu(player, {
        title: "Schematics",
        body: names.length
            ? `§7Saved builds you can stamp again and again:\n§f${names.join("§7, §f")}`
            : "§7Nothing saved yet. Copy a build, then save it here.",
        buttons: [
            { text: "§lSave clipboard as...", icon: ICON.save, run: () => saveFlow(player, here) },
            ...names.map((name) => {
                const info2 = schemInfo(name) ?? { size: { x: 0, y: 0, z: 0 } };
                return {
                    text: `${name}\n§8${info2.size.x}x${info2.size.y}x${info2.size.z}`,
                    run: () => openSchemEntry(player, name, here),
                };
            }),
        ],
        back,
    });
}

async function saveFlow(player, back) {
    const res = await modal(player, {
        title: "Save schematic",
        fields: [{ key: "name", type: "text", label: "Name (letters, numbers, _ and -)", placeholder: "starter_island" }],
    });
    if (!res?.name) return back();
    doSchem(player, "save", res.name);
    return back();
}

function openSchemEntry(player, name, back) {
    return menu(player, {
        title: name,
        buttons: [
            { text: "§lLoad into clipboard", run: () => (doSchem(player, "load", name), back()) },
            {
                text: "Load and paste here",
                run: () => {
                    if (doSchem(player, "load", name)) doPaste(player, false);
                },
            },
            {
                text: "§cDelete",
                icon: ICON.trash,
                run: async () => {
                    const yes = await confirm(player, "Delete schematic", `Delete "${name}" for good?`);
                    if (yes) doSchem(player, "delete", name);
                    return back();
                },
            },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Brushes
// ---------------------------------------------------------------------------------------------

export function openBrushMenu(player, back) {
    const here = () => openBrushMenu(player, back);
    const brush = getBrush(player);
    return menu(player, {
        title: "Brushes",
        body: `${describeBrush(brush)}\n\n§7Hold the §fWorldEdit Brush§7 and aim at a block up to 120 away. Every stroke can be undone.`,
        buttons: [
            { text: "§lSet a sphere brush", icon: ICON.brush, run: () => brushFlow(player, here, "sphere") },
            { text: "Set a cylinder brush", run: () => brushFlow(player, here, "cyl") },
            {
                text: "Get the brush item",
                run: () => {
                    const container = player.getComponent("minecraft:inventory")?.container;
                    const left = container?.addItem(new ItemStack(BRUSH_ID, 1));
                    if (left) player.dimension.spawnItem(left, player.location);
                    ok(player, "Brush tool added.");
                    return here();
                },
            },
            brush.shape !== "none" && {
                text: "§cTurn the brush off",
                run: () => (configureBrush(player, "none"), here()),
            },
        ],
        back,
    });
}

async function brushFlow(player, back, shape) {
    if (!BRUSH_SHAPES.includes(shape)) return back();
    const current = getBrush(player);
    const pattern = await pickPattern(player, `${shape === "cyl" ? "Cylinder" : "Sphere"} brush of`);
    if (!pattern) return back();
    const fields = [{ key: "radius", type: "slider", label: "Radius", min: 1, max: 24, value: current.radius }];
    if (shape === "cyl") fields.push({ key: "height", type: "slider", label: "Height", min: 1, max: 64, value: current.height });
    const res = await modal(player, { title: "Brush size", fields });
    if (!res) return back();
    configureBrush(player, shape, pattern, res.radius, res.height ?? current.height);
    return back();
}

// ---------------------------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------------------------

export function openHistoryMenu(player, back) {
    const here = () => openHistoryMenu(player, back);
    const counts = historyCounts(player);
    const job = jobOf(player);
    return menu(player, {
        title: "Undo / Redo",
        body: `§7Undo steps kept: §f${counts.undo}§7 of ${counts.limit}\n§7Redo available: §f${counts.redo}\n${job ? `\n§e"${job.label}" is running right now.` : ""}`,
        buttons: [
            { text: "§lUndo", icon: ICON.undo, run: () => (applyHistory(player, 1, "undo"), here()) },
            { text: "Undo x5", run: () => (applyHistory(player, 5, "undo"), here()) },
            { text: "Redo", run: () => (applyHistory(player, 1, "redo"), here()) },
            { text: "Redo x5", run: () => (applyHistory(player, 5, "redo"), here()) },
            job && {
                text: "§cStop the running edit",
                run: () => {
                    cancelJob(player);
                    info(player, "Stopping...");
                },
            },
            {
                text: "§cForget my history",
                icon: ICON.trash,
                run: async () => {
                    const yes = await confirm(player, "Clear history", "Throw away every undo step you have?");
                    if (yes) ok(player, `Cleared ${clearHistory(player.id)} step(s).`);
                    return here();
                },
            },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------------------------

export function openNavMenu(player, back) {
    const here = () => openNavMenu(player, back);
    return menu(player, {
        title: "Navigation",
        body: "§7Move around a build site without flying into things.",
        buttons: [
            { text: "Up 10", icon: ICON.nav, run: () => (doUp(player, 10), here()) },
            { text: "Up 25", run: () => (doUp(player, 25), here()) },
            { text: "Up...", run: () => upFlow(player, here) },
            { text: "Through the wall ahead", run: () => (doThru(player), here()) },
            { text: "Ascend (next floor up)", run: () => (doAscend(player), here()) },
            { text: "Descend (floor below)", run: () => (doDescend(player), here()) },
            { text: "Unstuck me", run: () => (doUnstuck(player), here()) },
        ],
        back,
    });
}

async function upFlow(player, back) {
    const res = await modal(player, {
        title: "Go up",
        fields: [{ key: "amount", type: "slider", label: "Blocks", min: 1, max: 256, value: 10 }],
    });
    if (!res) return back();
    doUp(player, res.amount);
    return back();
}

// ---------------------------------------------------------------------------------------------
// Help
// ---------------------------------------------------------------------------------------------

const HELP = [
    "§l§bGetting started§r",
    "§f/wand§7 gives the selection wand. §7Break a block for corner 1, tap a block for corner 2, sneak + use in the air for this menu.",
    "§7In an empty sky: §f/platform stone 3§7 then §f/island 14§7.",
    "",
    "§l§bPatterns§r",
    "§7One word. §fstone§7 · §fstone,dirt§7 · §f\"70%stone,30%cobblestone\"§7 (quote anything with a §f%§7) · §foak_log[pillar_axis=x]§7.",
    "§fhand§7 uses the block you are holding, §fhotbar§7 mixes every block in your hotbar - both are far easier on a phone.",
    "",
    "§l§bMasks§r",
    "§fair§7 · §f#solid§7 · §f#existing§7 · §f*§7 · §fstone,dirt§7 · §f!stone§7 (everything except stone).",
    "",
    "§l§bCommands§r",
    "§7Selection: §fpos1 pos2 hpos1 hpos2 desel expand contract shift outset inset size count distr",
    "§7Region: §fset replace walls faces hollow overlay center drain naturalize stack move line",
    "§7Shapes: §fsphere cyl pyramid platform island",
    "§7Clipboard: §fcopy cut paste rotate flip schem",
    "§7History: §fundo redo clearhistory wecancel",
    "§7Moving: §fup thru ascend descend unstuck",
    "",
    "§8Big edits run in the background - the action bar shows progress and §f/wecancel§8 stops them.",
].join("\n");

export function openHelpMenu(player, back) {
    return menu(player, { title: "WorldEdit Help", body: HELP, buttons: [], back });
}

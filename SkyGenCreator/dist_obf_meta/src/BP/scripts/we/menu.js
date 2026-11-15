import { ItemStack } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { openLimits } from "./limits.js";
import { floorVec, prettyId } from "../core/util.js";
import { describeClip, getClip } from "./clipboard.js";
import { historyCounts } from "./history.js";
import { ISLAND_STYLES } from "./island.js";
import { openBrushMenu, openClipMenu, openHelpMenu, openHistoryMenu, openNavMenu } from "./menu2.js";
import { PATTERN_HELP } from "./pattern.js";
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
import { doCyl, doIsland, doPlatform, doPyramid, doSphere } from "./shapeops.js";

// The whole of WorldEdit without typing a command - which matters because most SkyGen owners are
// building from a phone. Every button here maps onto exactly the same function the slash command
// calls, so the two can never drift apart.

const ICON = {
    we: "textures/ui/icon_recipe_construction",
    select: "textures/ui/magnifyingGlass",
    fill: "textures/ui/icon_recipe_item",
    shapes: "textures/ui/icon_recipe_equipment",
    island: "textures/ui/icon_recipe_nature",
    clip: "textures/ui/copy",
    brush: "textures/ui/creative_icon",
    undo: "textures/ui/refresh",
    nav: "textures/ui/arrow_left",
    help: "textures/ui/chat_send",
    trash: "textures/ui/trash",
    timer: "textures/ui/timer",
};

const PRESETS = [
    "stone",
    "grass_block",
    "dirt",
    "sand",
    "cobblestone",
    "oak_planks",
    "glass",
    "water",
    "air",
];

export function openWorldEdit(player, back) {
    const home = () => openWorldEdit(player, back);
    const clip = getClip(player);
    const counts = historyCounts(player);
    const body =
        `§l§bSelection§r\n${describeSelection(player)}\n\n` +
        `§l§bClipboard§r\n${describeClip(clip)}\n\n` +
        `§7Undo steps: §f${counts.undo}§7  Redo: §f${counts.redo}`;
    return menu(player, {
        title: "§lWorldEdit",
        body,
        buttons: [
            { text: "Selection", icon: ICON.select, run: () => openSelectionMenu(player, home) },
            { text: "Fill & Replace", icon: ICON.fill, run: () => openFillMenu(player, home) },
            { text: "Shapes", icon: ICON.shapes, run: () => openShapesMenu(player, home) },
            { text: "§lIsland Generator", icon: ICON.island, run: () => openIslandMenu(player, home) },
            { text: "Clipboard & Schematics", icon: ICON.clip, run: () => openClipMenu(player, home) },
            { text: "Brushes", icon: ICON.brush, run: () => openBrushMenu(player, home) },
            { text: `Undo / Redo §8(${counts.undo}/${counts.redo})`, icon: ICON.undo, run: () => openHistoryMenu(player, home) },
            { text: "Navigation", icon: ICON.nav, run: () => openNavMenu(player, home) },
            { text: "Help", icon: ICON.help, run: () => openHelpMenu(player, home) },
            isAdmin(player) && { text: "Limits §8(admins)", icon: "textures/ui/timer", run: () => openLimits(player, home) },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Pattern picker - the phone-friendly way to say "these blocks"
// ---------------------------------------------------------------------------------------------

/** @returns {Promise<string | undefined>} a pattern string, or undefined when cancelled. */
export async function pickPattern(player, title, body) {
    let chosen;
    await menu(player, {
        title,
        body: `${body ? `${body}\n\n` : ""}${PATTERN_HELP}`,
        buttons: [
            { text: "§lBlock in my hand", run: () => (chosen = "hand") },
            { text: "§lMix of my whole hotbar", run: () => (chosen = "hotbar") },
            {
                text: "Type a pattern...",
                run: async () => {
                    const res = await modal(player, {
                        title,
                        fields: [
                            {
                                key: "pattern",
                                type: "text",
                                label: "Pattern",
                                placeholder: "70%stone,30%cobblestone",
                            },
                        ],
                    });
                    if (res?.pattern) chosen = res.pattern;
                },
            },
            ...PRESETS.map((id) => ({ text: prettyId(id), run: () => (chosen = id) })),
        ],
    });
    return chosen;
}

async function askMask(player, title) {
    const res = await modal(player, {
        title,
        fields: [{ key: "mask", type: "text", label: "Mask (air, #solid, #existing, stone,dirt, !stone)", placeholder: "#existing" }],
    });
    return res?.mask;
}

// ---------------------------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------------------------

function openSelectionMenu(player, back) {
    const here = () => openSelectionMenu(player, back);
    return menu(player, {
        title: "Selection",
        body: describeSelection(player),
        buttons: [
            {
                text: "Get the wand",
                icon: ICON.we,
                run: () => {
                    const container = player.getComponent("minecraft:inventory")?.container;
                    const left = container?.addItem(new ItemStack(WAND_ID, 1));
                    if (left) player.dimension.spawnItem(left, player.location);
                    ok(player, "Wand added. Break a block = corner 1, tap a block = corner 2.");
                    return here();
                },
            },
            { text: "Corner 1 = where I stand", run: () => (setPos1(player, floorVec(player.location)), here()) },
            { text: "Corner 2 = where I stand", run: () => (setPos2(player, floorVec(player.location)), here()) },
            { text: "Corner 1 = target block", run: () => (lookCorner(player, 1), here()) },
            { text: "Corner 2 = target block", run: () => (lookCorner(player, 2), here()) },
            { text: "Expand, Contract, Shift", icon: ICON.select, run: () => openResizeMenu(player, here) },
            { text: "Grow or shrink all sides", run: () => openOutsetMenu(player, here) },
            { text: "Count blocks by mask", run: () => countFlow(player, here) },
            { text: "What is it made of?", run: () => (doDistr(player), undefined) },
            { text: "§cClear selection", icon: ICON.trash, run: () => (clearSelection(player), info(player, "Selection cleared."), here()) },
        ],
        back,
    });
}

function lookCorner(player, which) {
    let block;
    try {
        block = player.getBlockFromViewDirection({ maxDistance: 300, includeLiquidBlocks: true })?.block;
    } catch {
        block = undefined;
    }
    if (!block) return err(player, "You are not looking at a block within 300 blocks.");
    return which === 1 ? setPos1(player, floorVec(block.location)) : setPos2(player, floorVec(block.location));
}

async function countFlow(player, back) {
    const mask = await askMask(player, "Count blocks");
    if (!mask) return back();
    doCount(player, mask);
    return undefined;
}

async function openResizeMenu(player, back) {
    const res = await modal(player, {
        title: "Expand, Contract, Shift",
        fields: [
            { key: "action", type: "dropdown", label: "What to do", options: ["Expand", "Contract", "Shift"], value: 0 },
            { key: "amount", type: "slider", label: "Blocks", min: 1, max: 64, value: 1 },
            { key: "dir", type: "dropdown", label: "Direction", options: DIRECTIONS, value: 0 },
        ],
    });
    if (!res) return back();
    const dir = DIRECTIONS[res.dir] ?? "me";
    try {
        if (res.action === 0) expandSelection(player, res.amount, dir);
        else if (res.action === 1) expandSelection(player, -res.amount, dir);
        else shiftSelection(player, res.amount, dir);
        info(player, describeSelection(player));
    } catch (e) {
        err(player, String(e?.message ?? e));
    }
    return back();
}

async function openOutsetMenu(player, back) {
    const res = await modal(player, {
        title: "Grow / shrink all sides",
        fields: [
            { key: "action", type: "dropdown", label: "What to do", options: ["Grow (outset)", "Shrink (inset)"], value: 0 },
            { key: "amount", type: "slider", label: "Blocks", min: 1, max: 32, value: 1 },
        ],
    });
    if (!res) return back();
    try {
        outsetSelection(player, res.action === 0 ? res.amount : -res.amount);
        info(player, describeSelection(player));
    } catch (e) {
        err(player, String(e?.message ?? e));
    }
    return back();
}

// ---------------------------------------------------------------------------------------------
// Fill & replace
// ---------------------------------------------------------------------------------------------

function openFillMenu(player, back) {
    const here = () => openFillMenu(player, back);
    const run = (title, fn) => async () => {
        const pattern = await pickPattern(player, title);
        if (!pattern) return here();
        fn(pattern);
        return undefined;
    };
    return menu(player, {
        title: "Fill & Replace",
        body: describeSelection(player),
        buttons: [
            { text: "§lFill the selection", icon: ICON.fill, run: run("Fill with", (p) => doSet(player, p)) },
            { text: "Replace block A with B", run: () => replaceFlow(player, here) },
            { text: "Walls (four sides)", run: run("Walls of", (p) => doShell(player, p, false)) },
            { text: "Faces (all six sides)", run: run("Faces of", (p) => doShell(player, p, true)) },
            { text: "Hollow it out", run: () => hollowFlow(player, here) },
            { text: "Overlay on the surface", run: run("Lay on top", (p) => doOverlay(player, p)) },
            { text: "Set the middle block", run: run("Middle block", (p) => doCenter(player, p)) },
            { text: "Line from corner 1 to 2", run: run("Line of", (p) => doLine(player, p)) },
            { text: "Naturalize (grass/dirt)", icon: ICON.island, run: () => (doNaturalize(player), undefined) },
            { text: "Drain water and lava", run: () => (doDrain(player, 0), undefined) },
            { text: "Stack copies", icon: ICON.timer, run: () => stackFlow(player, here, "stack") },
            { text: "Move the blocks", run: () => stackFlow(player, here, "move") },
        ],
        back,
    });
}

async function replaceFlow(player, back) {
    const mask = await askMask(player, "Replace which blocks?");
    if (!mask) return back();
    const pattern = await pickPattern(player, "Replace with", `§7Replacing §f${mask}§7.`);
    if (!pattern) return back();
    doReplace(player, mask, pattern);
    return undefined;
}

async function hollowFlow(player, back) {
    const res = await modal(player, {
        title: "Hollow",
        fields: [{ key: "thickness", type: "slider", label: "Wall thickness", min: 1, max: 8, value: 1 }],
    });
    if (!res) return back();
    doHollow(player, res.thickness);
    return undefined;
}

async function stackFlow(player, back, mode) {
    const res = await modal(player, {
        title: mode === "stack" ? "Stack copies" : "Move blocks",
        fields: [
            {
                key: "amount",
                type: "slider",
                label: mode === "stack" ? "How many copies" : "How far (blocks)",
                min: 1,
                max: mode === "stack" ? 32 : 128,
                value: 1,
            },
            { key: "dir", type: "dropdown", label: "Direction", options: DIRECTIONS.filter((d) => d !== "vert"), value: 0 },
        ],
    });
    if (!res) return back();
    const dir = DIRECTIONS.filter((d) => d !== "vert")[res.dir] ?? "me";
    if (mode === "stack") doStack(player, res.amount, dir);
    else doMove(player, res.amount, dir);
    return undefined;
}

// ---------------------------------------------------------------------------------------------
// Shapes and the island generator
// ---------------------------------------------------------------------------------------------

function openShapesMenu(player, back) {
    const here = () => openShapesMenu(player, back);
    return menu(player, {
        title: "Shapes",
        body: "§7Shapes are built where you are standing - no selection needed.",
        buttons: [
            { text: "§lPlatform§r\n§8a floor in the void", icon: ICON.shapes, run: () => shapeFlow(player, here, "platform") },
            { text: "Sphere", run: () => shapeFlow(player, here, "sphere") },
            { text: "Cylinder", run: () => shapeFlow(player, here, "cyl") },
            { text: "Pyramid", run: () => shapeFlow(player, here, "pyramid") },
        ],
        back,
    });
}

async function shapeFlow(player, back, kind) {
    const pattern = await pickPattern(player, `${prettyId(kind)} made of`);
    if (!pattern) return back();
    /** @type {any[]} */
    const fields = [{ key: "size", type: "slider", label: kind === "pyramid" ? "Size" : "Radius", min: 1, max: 64, value: 5 }];
    if (kind === "cyl") fields.push({ key: "height", type: "slider", label: "Height", min: 1, max: 128, value: 8 });
    if (kind !== "platform") fields.push({ key: "hollow", type: "toggle", label: "Hollow", value: false });
    const res = await modal(player, { title: prettyId(kind), fields });
    if (!res) return back();
    if (kind === "platform") doPlatform(player, pattern, res.size);
    else if (kind === "sphere") doSphere(player, pattern, res.size, !!res.hollow);
    else if (kind === "cyl") doCyl(player, pattern, res.size, res.height, !!res.hollow);
    else doPyramid(player, pattern, res.size, !!res.hollow);
    return undefined;
}

async function openIslandMenu(player, back) {
    const res = await modal(player, {
        title: "Island Generator",
        fields: [
            { key: "radius", type: "slider", label: "Radius (blocks)", min: 3, max: 64, value: 14 },
            { key: "style", type: "dropdown", label: "Style", options: ISLAND_STYLES.map(prettyId), value: 0 },
        ],
    });
    if (!res) return back();
    doIsland(player, res.radius, ISLAND_STYLES[res.style] ?? "classic");
    return undefined;
}

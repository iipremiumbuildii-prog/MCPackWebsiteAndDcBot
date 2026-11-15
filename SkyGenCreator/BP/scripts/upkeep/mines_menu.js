// upkeep/mines_menu.js — Admin > Mines: create a mine from a WorldEdit selection, a Zone Wand
// selection, or "around me"; list, edit, pause/resume, reset now and delete. Also /mine.
//
// The Zone Wand's getZoneSelection() is imported as a namespace (not a named import): another
// builder is actively working on world/zonewand.js, so this checks for the function at call time
// and simply leaves that option off the list when it is not there yet, rather than failing to load.
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { warnThrottled } from "../core/events.js";
import { confirm, flow, info, menu, modal, ok, err } from "../core/ui.js";
import { clamp } from "../core/util.js";
import { getSelection } from "../we/selection.js";
import { parsePattern } from "../we/pattern.js";
import { regionFlag } from "../world/regions.js";
import { createZone, FRESH_RULES } from "../world/zones.js";
import * as zonewand from "../world/zonewand.js";
import { cancelReset, forgetRuntime, isResetting, requestReset, startReset } from "./mines_reset.js";
import { removeHologram } from "./mines_hologram.js";
import {
    addMine,
    boxAroundPoint,
    cleanMineName,
    deleteMine,
    describeStoredPattern,
    getMine,
    listMines,
    nameTaken,
    saveMines,
    toStoredPattern,
} from "./mines_store.js";
import { broadcast, now } from "./util.js";

// ---------------------------------------------------------------------------------------------
// Area picker
// ---------------------------------------------------------------------------------------------

function zoneWandSelection(player) {
    try {
        return typeof zonewand.getZoneSelection === "function" ? zonewand.getZoneSelection(player) : undefined;
    } catch (e) {
        warnThrottled("upkeep.mines.zonewand", e);
        return undefined;
    }
}

async function aroundMeBox(player) {
    const res = await modal(player, {
        title: "Around Me",
        fields: [{ key: "radius", type: "slider", label: "Radius (blocks)", min: 1, max: 64, step: 1, value: 8 }],
        submit: "Use this area",
    });
    if (!res) return undefined;
    return { dimension: player.dimension, ...boxAroundPoint(player.dimension, player.location, Number(res.radius)) };
}

async function pickBox(player) {
    let picked;
    const we = getSelection(player);
    const zw = zoneWandSelection(player);
    await menu(player, {
        title: "Create Mine",
        body: "§7Where should this mine be?",
        buttons: [
            we && { text: "From WorldEdit selection", icon: "textures/ui/icon_recipe_construction", run: () => (picked = we) },
            zw && { text: "From Zone Wand selection", icon: "textures/ui/icon_recipe_construction", run: () => (picked = zw) },
            { text: "Around me", icon: "textures/ui/free_download", run: async () => (picked = await aroundMeBox(player)) },
        ],
    });
    return picked;
}

// ---------------------------------------------------------------------------------------------
// Create / edit
// ---------------------------------------------------------------------------------------------

async function configureMine(player, existing) {
    const fields = [];
    if (!existing) fields.push({ key: "name", type: "text", label: "Name", value: "", placeholder: "spawn_mine" });
    fields.push({
        key: "pattern",
        type: "text",
        label: "Blocks (a WorldEdit pattern - e.g. 70%stone,30%coal_ore, or \"hand\"/\"hotbar\")",
        value: existing ? describeStoredPattern(existing.pattern) : "stone",
        placeholder: "70%stone,30%coal_ore",
    });
    fields.push({ key: "resetMinutes", type: "slider", label: "Reset every (minutes, 0 = off)", min: 0, max: 180, step: 5, value: existing?.resetMinutes ?? 30 });
    fields.push({ key: "resetPercent", type: "slider", label: "Also reset at % mined (0 = off)", min: 0, max: 100, step: 5, value: existing?.resetPercent ?? 0 });
    const res = await modal(player, { title: existing ? `Edit "${existing.name}"` : "Create Mine - Settings", fields, submit: existing ? "Save" : "Create" });
    if (!res) return undefined;

    const name = existing ? existing.name : cleanMineName(res.name);
    if (!existing) {
        if (!name) {
            err(player, "Give the mine a name first.");
            return undefined;
        }
        if (nameTaken(name)) {
            err(player, `A mine called "${name}" already exists.`);
            return undefined;
        }
    }
    let parsed;
    try {
        parsed = parsePattern(res.pattern, player);
    } catch (e) {
        err(player, e?.message ?? String(e));
        return undefined;
    }
    return {
        name,
        pattern: toStoredPattern(parsed),
        resetMinutes: Math.max(0, Math.round(Number(res.resetMinutes) || 0)),
        resetPercent: clamp(Math.round(Number(res.resetPercent) || 0), 0, 100),
    };
}

function boxCenter(min, max) {
    return { x: Math.floor((min.x + max.x) / 2), y: Math.floor((min.y + max.y) / 2), z: Math.floor((min.z + max.z) / 2) };
}

// If a zone already covers this box and explicitly blocks building, mining it would silently do
// nothing for players - offer to make a matching zone that allows it (world/zones.js's own
// creation function), or at least tell the admin what to fix.
function checkZoneRules(player, dimension, min, max, mineName) {
    const center = boxCenter(min, max);
    let blocked;
    try {
        blocked = regionFlag(dimension, center, "build") === false;
    } catch (e) {
        warnThrottled("upkeep.mines.zonecheck", e);
        return;
    }
    if (!blocked) return;
    flow(player, async (p) => {
        const makeZone = await confirm(
            p,
            "A zone blocks mining",
            `The area around "${mineName}" is inside a protected zone that does not allow breaking or placing blocks, so players will not be able to mine it. Create a matching zone here that allows it?`,
        );
        if (!makeZone) {
            info(p, `Remember to allow building in that zone's Rules, or nobody can mine "${mineName}".`);
            return;
        }
        const res = createZone(`${mineName}_mine`, dimension, min, max, { ...FRESH_RULES, build: true });
        if (!res.ok) return err(p, res.error);
        ok(p, `Created zone "${res.name}" so players can mine here.`);
    });
}

async function createMineFlow(player, back) {
    const box = await pickBox(player);
    if (!box) return back?.();
    const cfg = await configureMine(player, undefined);
    if (!cfg) return back?.();
    const wantsSafe = await confirm(
        player,
        "Safe Spot",
        "Set the safe spot to where you are standing right now? Players will be teleported here just before every reset.",
    );
    const safe = wantsSafe ? { x: player.location.x, y: player.location.y, z: player.location.z } : undefined;
    const mine = addMine({
        name: cfg.name,
        dim: box.dimension.id,
        min: box.min,
        max: box.max,
        pattern: cfg.pattern,
        resetMinutes: cfg.resetMinutes,
        resetPercent: cfg.resetPercent,
        safe,
        paused: false,
        nextResetAt: cfg.resetMinutes > 0 ? now() + cfg.resetMinutes * 60000 : undefined,
    });
    checkZoneRules(player, box.dimension, box.min, box.max, mine.name);
    ok(player, `Mine "${mine.name}" created - filling it now.`);
    startReset(mine, box.dimension, { onDone: () => broadcast(`§7"${mine.name}" is ready.`) });
    return openMinesMenu(player, back);
}

async function editMineFlow(player, mine, back) {
    const cfg = await configureMine(player, mine);
    if (!cfg) return back?.();
    mine.pattern = cfg.pattern;
    const scheduleChanged = cfg.resetMinutes !== mine.resetMinutes || cfg.resetPercent !== mine.resetPercent;
    mine.resetMinutes = cfg.resetMinutes;
    mine.resetPercent = cfg.resetPercent;
    if (scheduleChanged) {
        mine.nextResetAt = undefined; // mines_reset.js re-arms the schedule from "now" on its next tick
        forgetRuntime(mine.name);
    }
    saveMines();
    ok(player, `"${mine.name}" updated.`);
    return back?.();
}

async function deleteMineFlow(player, mine, back) {
    const sure = await confirm(player, "Delete Mine", `Delete "${mine.name}"? This does not restore its blocks - it only stops managing the area.`);
    if (!sure) return openMineScreen(player, mine.name, back);
    cancelReset(mine.name);
    try {
        removeHologram(mine, world.getDimension(mine.dim));
    } catch (e) {
        warnThrottled("upkeep.mines.deleteholo", e);
    }
    forgetRuntime(mine.name);
    deleteMine(mine.name);
    ok(player, `"${mine.name}" deleted.`);
    return openMinesMenu(player, back);
}

// ---------------------------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------------------------

function statusText(mine) {
    if (isResetting(mine.name)) return "§eresetting...";
    if (mine.paused) return "§7paused";
    if (mine.resetMinutes <= 0 && mine.resetPercent <= 0) return "§7manual only";
    const bits = [];
    if (mine.resetMinutes > 0) bits.push(`every ${mine.resetMinutes}m`);
    if (mine.resetPercent > 0) bits.push(`at ${mine.resetPercent}% mined`);
    return `§7${bits.join(" / ")}`;
}

async function openMineScreen(player, name, back) {
    const mine = getMine(name);
    if (!mine) {
        err(player, "That mine no longer exists.");
        return back?.();
    }
    const again = () => openMineScreen(player, name, back);
    await menu(player, {
        title: mine.name,
        body:
            `§7Blocks: §f${describeStoredPattern(mine.pattern)}\n` +
            `§7Status: ${statusText(mine)}\n` +
            `§7Dimension: §f${mine.dim.replace("minecraft:", "")}\n` +
            `§7Safe spot: ${mine.safe ? "§aset" : "§cnot set"}`,
        buttons: [
            {
                text: "Reset now",
                icon: "textures/ui/refresh",
                run: () => {
                    requestReset(mine);
                    ok(player, `"${mine.name}" will reset in 10 seconds.`);
                },
            },
            {
                text: mine.paused ? "Resume" : "Pause",
                icon: "textures/items/clock_item",
                run: () => {
                    mine.paused = !mine.paused;
                    saveMines();
                    again();
                },
            },
            { text: "Edit", icon: "textures/ui/icon_setting", run: () => editMineFlow(player, mine, again) },
            {
                text: "Set safe spot here",
                icon: "textures/items/ender_pearl",
                run: () => {
                    mine.safe = { x: player.location.x, y: player.location.y, z: player.location.z };
                    saveMines();
                    ok(player, "Safe spot updated.");
                    again();
                },
            },
            { text: "§cDelete", icon: "textures/ui/icon_trash", run: () => deleteMineFlow(player, mine, back) },
        ],
        back,
    });
}

export async function openMinesMenu(player, back) {
    const mines = listMines();
    await menu(player, {
        title: "Mines",
        body: mines.length
            ? `§7${mines.length} mine(s).`
            : "§7No mines yet - create one from a WorldEdit or Zone Wand selection, or around where you stand.",
        buttons: [
            { text: "§aCreate Mine", icon: "textures/ui/plus", run: () => createMineFlow(player, back) },
            ...mines.map((m) => ({
                text: `${m.name}\n§8${statusText(m)}`, // its dimension is on its own screen
                icon: "textures/blocks/stone",
                run: () => openMineScreen(player, m.name, () => openMinesMenu(player, back)),
            })),
        ],
        back,
    });
}

command({ name: "mine", description: "Manage resetting mines", permission: "admin" }, (ctx) => {
    flow(ctx.player, (p) => openMinesMenu(p, undefined));
});

export const minesAdminMenu = {
    text: "Mines",
    icon: "textures/ui/refresh",
    open: openMinesMenu,
};

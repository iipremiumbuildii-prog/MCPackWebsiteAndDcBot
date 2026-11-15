import { system } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { onInteractBefore, onItemUseBefore, PRIORITY } from "../core/events.js";
import { isBuilder } from "../core/perm.js";
import { err, info, ok } from "../core/ui.js";
import { clamp } from "../core/util.js";
import { runEdit } from "./ops.js";
import { parsePattern } from "./pattern.js";
import { cylCount, cylPoints, sphereCount, spherePoints } from "./shapes.js";

export const BRUSH_ID = "sg:brush";
export const BRUSH_SHAPES = ["sphere", "cyl", "none"];

const KEY = "we_brush";
const DEFAULT_BRUSH = { shape: "none", pattern: "stone", radius: 3, height: 3 };
const lastUse = new Map(); // playerId -> tick, so one click never paints twice
let openBrushMenu;

// Called when a player leaves; nothing else removes an entry from lastUse.
export function forgetBrushPlayer(playerId) {
    lastUse.delete(playerId);
}

/** A reset (we/reset.js): the brush settings stored on the player go back to the defaults. */
export function clearBrush(player) {
    setPlayerData(player, KEY, undefined);
}

export function setBrushMenuOpener(fn) {
    openBrushMenu = fn;
}

export function getBrush(player) {
    const stored = getPlayerData(player, KEY, undefined);
    return { ...DEFAULT_BRUSH, ...(stored ?? {}) };
}

export function setBrush(player, patch) {
    const next = { ...getBrush(player), ...patch };
    next.radius = clamp(Math.floor(next.radius) || 1, 1, 24);
    next.height = clamp(Math.floor(next.height) || 1, 1, 64);
    if (!BRUSH_SHAPES.includes(next.shape)) next.shape = "none";
    setPlayerData(player, KEY, next);
    return next;
}

export function describeBrush(brush) {
    if (brush.shape === "none") return "§7No brush set.";
    const size = brush.shape === "cyl" ? `radius ${brush.radius}, height ${brush.height}` : `radius ${brush.radius}`;
    return `§7${brush.shape} §8| §f${brush.pattern} §8| §7${size}`;
}

/** Aim and paint. Returns true when an edit started. */
export function useBrush(player) {
    const brush = getBrush(player);
    if (brush.shape === "none") {
        err(player, "No brush set yet. Try §f/brush sphere grass_block 4§c, or open §fWorldEdit > Brushes§c.");
        return false;
    }
    let hit;
    try {
        hit = player.getBlockFromViewDirection({ maxDistance: 120, includeLiquidBlocks: false, includePassableBlocks: false });
    } catch {
        hit = undefined;
    }
    if (!hit?.block) {
        err(player, "Aim at a block within 120 blocks.");
        return false;
    }
    let pattern;
    try {
        pattern = parsePattern(brush.pattern, player);
    } catch (e) {
        err(player, String(e?.message ?? e));
        return false;
    }
    const center = { x: hit.block.x, y: hit.block.y, z: hit.block.z };
    const r = brush.radius;
    if (brush.shape === "cyl") {
        const h = brush.height;
        const base = { x: center.x, y: center.y - Math.floor(h / 2), z: center.z };
        return runEdit(player, {
            label: "Brush",
            bounds: {
                min: { x: base.x - r, y: base.y, z: base.z - r },
                max: { x: base.x + r, y: base.y + h - 1, z: base.z + r },
            },
            estimate: cylCount(r, h, false),
            plan: (s) => s.paintPoints(cylPoints(base, r, h, false), pattern),
        });
    }
    return runEdit(player, {
        label: "Brush",
        bounds: { min: { x: center.x - r, y: center.y - r, z: center.z - r }, max: { x: center.x + r, y: center.y + r, z: center.z + r } },
        estimate: sphereCount(r, r, r, false),
        plan: (s) => s.paintPoints(spherePoints(center, r, r, r, false), pattern),
    });
}

export function configureBrush(player, shape, patternText, radius, height) {
    if (shape === "none") {
        setBrush(player, { shape: "none" });
        ok(player, "Brush cleared.");
        return true;
    }
    if (patternText) {
        try {
            parsePattern(patternText, player); // fail now, not on the first click
        } catch (e) {
            err(player, String(e?.message ?? e));
            return false;
        }
    }
    const brush = setBrush(player, {
        shape,
        pattern: patternText ?? getBrush(player).pattern,
        radius: radius ?? getBrush(player).radius,
        height: height ?? getBrush(player).height,
    });
    ok(player, `Brush set: ${describeBrush(brush)}`);
    info(player, "§7Hold the §fWorldEdit Brush§7 and aim at a block. §fSneak + use§7 opens the brush menu.");
    return true;
}

// One physical click can arrive as itemUse and as playerInteractWithBlock.
function fresh(player) {
    const now = system.currentTick;
    if (now - (lastUse.get(player.id) ?? -100) < 5) return false;
    lastUse.set(player.id, now);
    return true;
}

export function initBrush() {
    onItemUseBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== BRUSH_ID) return false;
            const player = ev.source;
            if (!isBuilder(player)) return false;
            ev.cancel = true;
            if (!fresh(player)) return true;
            if (player.isSneaking) system.run(() => openBrushMenu?.(player));
            else system.run(() => useBrush(player));
            return true;
        },
        "we.brush.itemUse",
    );

    onInteractBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== BRUSH_ID) return false;
            const player = ev.player;
            if (!isBuilder(player)) return false;
            ev.cancel = true;
            if (!ev.isFirstEvent || !fresh(player)) return true;
            if (player.isSneaking) system.run(() => openBrushMenu?.(player));
            else system.run(() => useBrush(player));
            return true;
        },
        "we.brush.interact",
    );
}

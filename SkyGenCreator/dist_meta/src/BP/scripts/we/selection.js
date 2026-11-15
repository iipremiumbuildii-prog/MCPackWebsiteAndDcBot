import { system, world } from "@minecraft/server";
import { every, onBreakBefore, onInteractBefore, onItemUseBefore, PRIORITY, warnThrottled } from "../core/events.js";
import { isBuilder } from "../core/perm.js";
import { settings } from "../core/settings.js";
import { info, sound } from "../core/ui.js";
import { clamp, floorVec, lookDirection, maxVec, minVec, vecStr } from "../core/util.js";

export const WAND_ID = "sg:wand";

// The selection is a cuboid between two corners. It is kept in memory only: a builder who
// reconnects re-picks their corners, which is cheaper and less surprising than a stale selection
// pointing at a region someone else has since rebuilt.
const selections = new Map(); // playerId -> { dimId, a, b }
const lastPick = new Map(); // playerId -> { tick, key } - break + entityHitBlock can both fire
const lastTouch = new Map(); // playerId -> tick of the last pos2, so sneak-tap does not also open the menu
let openMenu; // set by index.js so this file does not have to import the menu (cycle)

export function setMenuOpener(fn) {
    openMenu = fn;
}

function state(playerId) {
    let s = selections.get(playerId);
    if (!s) {
        s = { dimId: undefined, a: undefined, b: undefined };
        selections.set(playerId, s);
    }
    return s;
}

/**
 * The cross-module contract: both corners set, integer coordinates, min <= max on every axis.
 * @returns {{ dimension: any, min: any, max: any } | undefined}
 */
export function getSelection(player) {
    const s = selections.get(player.id);
    if (!s || !s.a || !s.b || !s.dimId) return undefined;
    let dimension;
    try {
        dimension = world.getDimension(s.dimId);
    } catch {
        return undefined;
    }
    return { dimension, min: minVec(s.a, s.b), max: maxVec(s.a, s.b) };
}

export function selectionOwner(playerId) {
    return selections.get(playerId);
}

export function clearSelection(player) {
    selections.delete(player.id);
}

// Called when a player leaves. These maps are keyed by player id and nothing else ever removes an
// entry, so without this they grow for as long as the server is up.
export function forgetPlayer(playerId) {
    selections.delete(playerId);
    lastPick.delete(playerId);
    lastTouch.delete(playerId);
}

function announce(player, which, pos) {
    const sel = getSelection(player);
    const size = sel ? ` §8(${sel.max.x - sel.min.x + 1}x${sel.max.y - sel.min.y + 1}x${sel.max.z - sel.min.z + 1})` : "";
    info(player, `§bPosition ${which}§7 set to §f${vecStr(pos)}§7.${size}`);
    sound(player, which === 1 ? "random.click" : "random.click", which === 1 ? 1 : 1.3);
}

// Setting a corner in a different dimension starts a fresh selection - a cuboid cannot span two.
function setCorner(player, which, pos) {
    const p = floorVec(pos);
    const s = state(player.id);
    if (s.dimId !== player.dimension.id) {
        s.dimId = player.dimension.id;
        s.a = undefined;
        s.b = undefined;
    }
    if (which === 1) s.a = p;
    else s.b = p;
    announce(player, which, p);
    return p;
}

export function setPos1(player, pos) {
    return setCorner(player, 1, pos);
}

export function setPos2(player, pos) {
    return setCorner(player, 2, pos);
}

// One left click can arrive as playerBreakBlock AND entityHitBlock; only react to the first.
function debounced(player, pos) {
    const key = `${pos.x},${pos.y},${pos.z}`;
    const prev = lastPick.get(player.id);
    const now = system.currentTick;
    if (prev && prev.key === key && now - prev.tick < 6) return true;
    lastPick.set(player.id, { tick: now, key });
    return false;
}

// Reach is about 5 blocks in creative; 6 gives a little slack without swallowing air clicks.
function aimedAtBlock(player) {
    try {
        return !!player.getBlockFromViewDirection({ maxDistance: 6 })?.block;
    } catch {
        return false;
    }
}

function holdingWand(player) {
    try {
        const container = player.getComponent("minecraft:inventory")?.container;
        return container?.getItem(player.selectedSlotIndex)?.typeId === WAND_ID;
    } catch {
        return false;
    }
}

// ---------------------------------------------------------------------------------------------
// Wand wiring
// ---------------------------------------------------------------------------------------------

export function initWand() {
    // Survival-style breaking with the wand. The item also carries can_destroy_in_creative=false,
    // so in creative this event never fires and entityHitBlock below does the work instead.
    onBreakBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== WAND_ID) return false;
            const player = ev.player;
            if (!isBuilder(player)) return false;
            ev.cancel = true;
            const pos = floorVec(ev.block.location);
            if (debounced(player, pos)) return true;
            system.run(() => setPos1(player, pos));
            return true;
        },
        "we.wand.break",
    );

    onInteractBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== WAND_ID) return false;
            const player = ev.player;
            if (!isBuilder(player)) return false;
            ev.cancel = true;
            if (!ev.isFirstEvent) return true; // fires every tick while the button is held
            const pos = floorVec(ev.block.location);
            lastTouch.set(player.id, system.currentTick);
            system.run(() => setPos2(player, pos));
            return true;
        },
        "we.wand.interact",
    );

    onItemUseBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== WAND_ID) return false;
            const player = ev.source;
            if (!isBuilder(player) || !player.isSneaking) return false;
            ev.cancel = true;
            // "Use in the air": a sneak-tap aimed at a block is a pos2, not a menu. itemUse and
            // playerInteractWithBlock can fire in either order for one tap, so check both the
            // recent-tap stamps and whether a block is actually within reach.
            const now = system.currentTick;
            if (now - (lastTouch.get(player.id) ?? -100) < 4) return true;
            if (now - (lastPick.get(player.id)?.tick ?? -100) < 4) return true;
            if (aimedAtBlock(player)) return true;
            system.run(() => openMenu?.(player));
            return true;
        },
        "we.wand.itemUse",
    );

    // Creative left click. The wand cannot break blocks, so this is the only signal we get.
    world.afterEvents.entityHitBlock.subscribe((ev) => {
        try {
            const player = ev.damagingEntity;
            if (!player || player.typeId !== "minecraft:player") return;
            if (!holdingWand(player) || !isBuilder(player)) return;
            const pos = floorVec(ev.hitBlock.location);
            if (debounced(player, pos)) return;
            setPos1(player, pos);
        } catch (e) {
            warnThrottled("we.wand.hitBlock", e);
        }
    });
}

// ---------------------------------------------------------------------------------------------
// Selection outline
// ---------------------------------------------------------------------------------------------

const PARTICLE = "minecraft:endrod";
const MAX_PARTICLES = 150;
const MAX_VIEW_DISTANCE = 96;

function pushEdge(out, from, axis, length, step) {
    for (let t = 0; t < length; t += step) {
        const p = { x: from.x, y: from.y, z: from.z };
        p[axis] += t;
        out.push(p);
    }
    const end = { x: from.x, y: from.y, z: from.z };
    end[axis] += length; // the far corner always gets a particle
    out.push(end);
}

export function outlinePoints(min, max) {
    const lo = { x: min.x, y: min.y, z: min.z };
    const hi = { x: max.x + 1, y: max.y + 1, z: max.z + 1 };
    const sx = hi.x - lo.x;
    const sy = hi.y - lo.y;
    const sz = hi.z - lo.z;
    const total = 4 * (sx + sy + sz);
    const step = Math.max(1, Math.ceil(total / MAX_PARTICLES));
    const out = [];
    for (const y of [lo.y, hi.y]) {
        for (const z of [lo.z, hi.z]) pushEdge(out, { x: lo.x, y, z }, "x", sx, step);
        for (const x of [lo.x, hi.x]) pushEdge(out, { x, y, z: lo.z }, "z", sz, step);
    }
    for (const x of [lo.x, hi.x]) {
        for (const z of [lo.z, hi.z]) pushEdge(out, { x, y: lo.y, z }, "y", sy, step);
    }
    return out;
}

function drawFor(player) {
    const sel = getSelection(player);
    if (!sel || sel.dimension.id !== player.dimension.id) return;
    const loc = player.location;
    const cx = (sel.min.x + sel.max.x) / 2;
    const cy = (sel.min.y + sel.max.y) / 2;
    const cz = (sel.min.z + sel.max.z) / 2;
    const span = Math.max(sel.max.x - sel.min.x, sel.max.y - sel.min.y, sel.max.z - sel.min.z);
    const dx = loc.x - cx;
    const dy = loc.y - cy;
    const dz = loc.z - cz;
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) > MAX_VIEW_DISTANCE + span) return;
    for (const p of outlinePoints(sel.min, sel.max)) {
        try {
            player.spawnParticle(PARTICLE, p);
        } catch {
            // particle ids differ between versions; the outline is decoration only
            return;
        }
    }
}

export function initSelectionDisplay() {
    every(10, "we.outline", () => {
        if (!settings().weSelectionParticles) return;
        for (const player of world.getAllPlayers()) {
            if (!selections.has(player.id)) continue;
            if (!isBuilder(player)) continue;
            drawFor(player);
        }
    });
}

// ---------------------------------------------------------------------------------------------
// Selection maths (expand / contract / shift / outset / inset)
// ---------------------------------------------------------------------------------------------

export const DIRECTIONS = ["me", "up", "down", "north", "south", "east", "west", "vert"];

const DIR_VECTORS = {
    up: { x: 0, y: 1, z: 0 },
    down: { x: 0, y: -1, z: 0 },
    north: { x: 0, y: 0, z: -1 },
    south: { x: 0, y: 0, z: 1 },
    east: { x: 1, y: 0, z: 0 },
    west: { x: -1, y: 0, z: 0 },
};

/** @returns {any} a unit vector, or the string "vert". Throws on an unknown word. */
export function parseDirection(player, text) {
    const key = String(text ?? "me").trim().toLowerCase();
    if (key === "vert") return "vert";
    if (key === "me" || key === "" || key === "look" || key === "forward") return lookDirection(player);
    const v = DIR_VECTORS[key];
    if (!v) throw new Error(`"${text}" is not a direction. Use one of: §f${DIRECTIONS.join(" ")}§c.`);
    return v;
}

// Only ever called after getSelection() succeeded, so the selection already knows which dimension
// it is in. Re-stamping it with the player's CURRENT dimension silently moved a selection made in
// the overworld into the nether the moment the builder walked through a portal and typed /expand.
function writeBack(player, min, max) {
    const s = state(player.id);
    s.a = min;
    s.b = max;
}

function verticalRange(dimension) {
    const range = dimension.heightRange;
    return { min: range.min, max: range.max - 1 };
}

/** Grow the selection by n blocks on the given side. n < 0 shrinks. */
export function expandSelection(player, n, dirText) {
    const sel = getSelection(player);
    if (!sel) throw new Error("Make a selection first - left click for corner 1, right click for corner 2.");
    const dir = parseDirection(player, dirText);
    let min = { ...sel.min };
    let max = { ...sel.max };
    if (dir === "vert") {
        // /contract calls this with a negative n. "Contract vert" has no meaning, and quietly
        // running the expand branch made /contract 5 vert grow the selection to full world height.
        if (n < 0) throw new Error("§fvert§c only works with §f/expand§c. To shrink, use §f/contract <n> up§c or §fdown§c.");
        const range = verticalRange(sel.dimension);
        min.y = range.min;
        max.y = range.max;
    } else {
        for (const axis of ["x", "y", "z"]) {
            if (dir[axis] > 0) max[axis] += n;
            else if (dir[axis] < 0) min[axis] -= n;
        }
        if (min.x > max.x || min.y > max.y || min.z > max.z) {
            throw new Error("That would shrink the selection past nothing.");
        }
        // The same clamp shift and outset already do. Without it, /expand 500 up left a selection
        // reaching y=564, and /set then counted all of it towards weMaxBlocks even though four
        // fifths of it is outside the world.
        const range = verticalRange(sel.dimension);
        min.y = clamp(min.y, range.min, range.max);
        max.y = clamp(max.y, range.min, range.max);
    }
    writeBack(player, min, max);
    return { min, max };
}

export function shiftSelection(player, n, dirText) {
    const sel = getSelection(player);
    if (!sel) throw new Error("Make a selection first.");
    const dir = parseDirection(player, dirText);
    if (dir === "vert") throw new Error("§fvert§c only makes sense for expand and contract.");
    // Shift moves the box; it must not resize it. Clamping the two corners separately squashed a
    // selection flat when it was pushed against the world ceiling or floor, so clamp the MOVE.
    const range = verticalRange(sel.dimension);
    let dy = dir.y * n;
    if (sel.min.y + dy < range.min) dy = range.min - sel.min.y;
    if (sel.max.y + dy > range.max) dy = range.max - sel.max.y;
    const min = { x: sel.min.x + dir.x * n, y: sel.min.y + dy, z: sel.min.z + dir.z * n };
    const max = { x: sel.max.x + dir.x * n, y: sel.max.y + dy, z: sel.max.z + dir.z * n };
    writeBack(player, min, max);
    return { min, max };
}

/** Grow (n > 0) or shrink (n < 0) on all six sides at once. */
export function outsetSelection(player, n) {
    const sel = getSelection(player);
    if (!sel) throw new Error("Make a selection first.");
    const min = { x: sel.min.x - n, y: sel.min.y - n, z: sel.min.z - n };
    const max = { x: sel.max.x + n, y: sel.max.y + n, z: sel.max.z + n };
    if (min.x > max.x || min.y > max.y || min.z > max.z) throw new Error("That would shrink the selection past nothing.");
    const range = verticalRange(sel.dimension);
    min.y = clamp(min.y, range.min, range.max);
    max.y = clamp(max.y, range.min, range.max);
    writeBack(player, min, max);
    return { min, max };
}

export function selectionSize(sel) {
    return {
        x: sel.max.x - sel.min.x + 1,
        y: sel.max.y - sel.min.y + 1,
        z: sel.max.z - sel.min.z + 1,
    };
}

export function describeSelection(player) {
    const sel = getSelection(player);
    if (!sel) return "§7No selection.";
    const s = selectionSize(sel);
    return `§7${s.x} x ${s.y} x ${s.z} §8= §f${s.x * s.y * s.z}§7 blocks\n§7from §f${vecStr(sel.min)}§7 to §f${vecStr(sel.max)}§7 in §f${sel.dimension.id.replace("minecraft:", "")}`;
}

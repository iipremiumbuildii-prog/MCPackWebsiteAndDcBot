import { BlockPermutation } from "@minecraft/server";
import { acExempt } from "../anticheat/movement_exempt.js";
import { warnThrottled } from "../core/events.js";
import { err, info, ok } from "../core/ui.js";
import { clamp, floorVec } from "../core/util.js";

// Getting around a build site. None of these are undoable except the block /up leaves under your
// feet - they move the player, not the world.

function blockAt(dimension, pos) {
    try {
        return dimension.getBlock(pos);
    } catch {
        return undefined; // outside the height range
    }
}

// An unloaded chunk reads as undefined; treat that as solid so we never drop a player into it.
function passable(block) {
    return !!block && (block.isAir || block.isLiquid);
}

function solid(block) {
    return !!block && !block.isAir && !block.isLiquid;
}

function range(dimension) {
    const r = dimension.heightRange;
    return { min: r.min, max: r.max - 1 };
}

function goto(player, x, y, z) {
    acExempt(player, "move", 20); // /up, /thru, /ascend ... move through blocks on purpose
    player.teleport({ x: x + 0.5, y, z: z + 0.5 });
}

export function doUp(player, n) {
    const steps = clamp(Math.floor(n || 1), 1, 384);
    const feet = floorVec(player.location);
    const bounds = range(player.dimension);
    const y = clamp(feet.y + steps, bounds.min + 1, bounds.max - 1);
    if (y === feet.y) {
        err(player, "There is no room above you.");
        return false;
    }
    try {
        const under = player.dimension.getBlock({ x: feet.x, y: y - 1, z: feet.z });
        if (under && under.isAir) under.setPermutation(BlockPermutation.resolve("minecraft:glass"));
    } catch (e) {
        warnThrottled("we.up.glass", e);
    }
    goto(player, feet.x, y, feet.z);
    info(player, `Up ${y - feet.y} block(s). §8(the glass is not part of undo)`);
    return true;
}

export function doThru(player) {
    const feet = floorVec(player.location);
    const view = player.getViewDirection();
    const len = Math.hypot(view.x, view.z) || 1;
    const dx = view.x / len;
    const dz = view.z / len;
    let sawWall = false;
    for (let d = 1; d <= 40; d++) {
        const x = Math.floor(player.location.x + dx * d);
        const z = Math.floor(player.location.z + dz * d);
        const here = blockAt(player.dimension, { x, y: feet.y, z });
        const head = blockAt(player.dimension, { x, y: feet.y + 1, z });
        const below = blockAt(player.dimension, { x, y: feet.y - 1, z });
        if (!passable(here) || !passable(head)) {
            sawWall = true;
            continue;
        }
        if (sawWall && solid(below)) {
            goto(player, x, feet.y, z);
            ok(player, "Through.");
            return true;
        }
    }
    err(player, "No gap in front of you within 40 blocks.");
    return false;
}

export function doAscend(player) {
    const feet = floorVec(player.location);
    const bounds = range(player.dimension);
    for (let y = feet.y + 2; y <= bounds.max - 1; y++) {
        const floorBlock = blockAt(player.dimension, { x: feet.x, y: y - 1, z: feet.z });
        const body = blockAt(player.dimension, { x: feet.x, y, z: feet.z });
        const head = blockAt(player.dimension, { x: feet.x, y: y + 1, z: feet.z });
        if (solid(floorBlock) && passable(body) && passable(head)) {
            goto(player, feet.x, y, feet.z);
            ok(player, `Up to y=${y}.`);
            return true;
        }
    }
    err(player, "Nothing to stand on above you.");
    return false;
}

export function doDescend(player) {
    const feet = floorVec(player.location);
    const bounds = range(player.dimension);
    for (let y = feet.y - 1; y >= bounds.min + 1; y--) {
        const floorBlock = blockAt(player.dimension, { x: feet.x, y: y - 1, z: feet.z });
        const body = blockAt(player.dimension, { x: feet.x, y, z: feet.z });
        const head = blockAt(player.dimension, { x: feet.x, y: y + 1, z: feet.z });
        if (solid(floorBlock) && passable(body) && passable(head)) {
            goto(player, feet.x, y, feet.z);
            ok(player, `Down to y=${y}.`);
            return true;
        }
    }
    err(player, "Nothing to stand on below you.");
    return false;
}

export function doUnstuck(player) {
    const feet = floorVec(player.location);
    const bounds = range(player.dimension);
    for (let y = feet.y; y <= bounds.max - 1; y++) {
        const body = blockAt(player.dimension, { x: feet.x, y, z: feet.z });
        const head = blockAt(player.dimension, { x: feet.x, y: y + 1, z: feet.z });
        if (passable(body) && passable(head)) {
            if (y !== feet.y) goto(player, feet.x, y, feet.z);
            ok(player, y === feet.y ? "You were not stuck." : `Freed you at y=${y}.`);
            return true;
        }
    }
    err(player, "No free space above you.");
    return false;
}

// Shared bootstrap for the scenario.we.* test files. Not a *.test.mjs, so runall.mjs ignores it.
import { system, __harness } from "../mock/server.js";

// Import we/index.js, fire the startup/worldLoad events main.js normally fires, and run init().
export async function bootWorldEdit() {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    await import("../../BP/scripts/we/index.js");
    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("we").init();
    return getModule("we");
}

// Run a command and let the deferred handler (core/cmd.js defers by one tick) plus the runJob
// driver finish. Throws with the engine's own message when the command itself was rejected.
export function cmd(player, text, ticks = 8) {
    const res = __harness.runCommand(player, text);
    if (res.status !== 0) throw new Error(`/${text} was rejected: ${res.message}`);
    __harness.runTicks(ticks);
    return res;
}

// The last §c (error) line SkyGen sent this player.
export function lastError(player) {
    const msgs = player.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].includes("§c")) return msgs[i];
    }
    return undefined;
}

export function messages(player) {
    return [...(player.messages ?? [])];
}

export function clearMessages(player) {
    if (player.messages) player.messages.length = 0;
}

/**
 * The block-index maps for rotating / mirroring the block grid about the origin, derived from
 * first principles and deliberately NOT reusing anything in we/struct.js: a block with index i
 * occupies the unit cube [i, i+1). Rotating that cube 90 degrees clockwise about the origin (the
 * +X = east, +Z = south convention, seen from above) sends [z, z+1) on the Z axis to
 * [-(z+1), -z) on the X axis, so the new index is -z-1. The same reasoning gives every entry.
 */
export const TRANSFORMS = {
    none: (b) => ({ x: b.x, y: b.y, z: b.z }),
    rot90: (b) => ({ x: -b.z - 1, y: b.y, z: b.x }),
    rot180: (b) => ({ x: -b.x - 1, y: b.y, z: -b.z - 1 }),
    rot270: (b) => ({ x: b.z, y: b.y, z: -b.x - 1 }),
    flipx: (b) => ({ x: -b.x - 1, y: b.y, z: b.z }),
    flipz: (b) => ({ x: b.x, y: b.y, z: -b.z - 1 }),
};

/** Compose a list of TRANSFORMS names, applied left to right (the order the builder typed them). */
export function composeOps(names) {
    return (b) => names.reduce((acc, name) => TRANSFORMS[name](acc), b);
}

/** The bounding box of a transform applied to a box, computed by transforming its eight corners. */
export function transformedBounds(fn, min, size) {
    const max = { x: min.x + size.x - 1, y: min.y + size.y - 1, z: min.z + size.z - 1 };
    let lo;
    let hi;
    for (const x of [min.x, max.x]) {
        for (const y of [min.y, max.y]) {
            for (const z of [min.z, max.z]) {
                const p = fn({ x, y, z });
                if (!lo) {
                    lo = { ...p };
                    hi = { ...p };
                    continue;
                }
                for (const axis of ["x", "y", "z"]) {
                    if (p[axis] < lo[axis]) lo[axis] = p[axis];
                    if (p[axis] > hi[axis]) hi[axis] = p[axis];
                }
            }
        }
    }
    return { min: lo, max: hi };
}

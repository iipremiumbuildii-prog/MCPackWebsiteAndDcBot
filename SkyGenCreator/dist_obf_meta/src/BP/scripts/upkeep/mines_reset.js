// upkeep/mines_reset.js — the reset job, and the per-mine scheduling clock that decides when to
// run it.
//
// Scheduling uses the wall clock (util.js's now(), a replaceable Date.now()), not
// system.currentTick: a mine's "resets every N minutes" has to survive a server restart the same
// way world/kits.js's cooldowns do, and system.currentTick resets to 0 every time the script
// engine restarts.
//
// The job itself is a generator stepped by system.runJob, exactly the shape we/ops.js uses for
// WorldEdit edits: a single block type takes the fast native fillBlocks path (sliced into 32-block
// cubes so one call never blocks a frame), a weighted mix falls back to a block-by-block paint,
// and both count blocks-since-last-yield against a per-tick budget.
import { BlockVolume, system, world } from "@minecraft/server";
import { acExempt } from "../anticheat/movement_exempt.js";
import { every, warnThrottled } from "../core/events.js";
import { duration } from "../core/util.js";
import { suspendHud } from "../hud/hud.js";
import { ensureHologram } from "./mines_hologram.js";
import { fromStoredPattern, listMines, sampleMinedPercent, saveMines } from "./mines_store.js";
import { broadcast, now as clockNow } from "./util.js";

export const DEFAULT_BUDGET = 4000; // blocks per tick
const CHUNK_STEP = 32;
const WARN_SECONDS = 10;
const PERCENT_CHECK_MS = 15000; // how often a mine with a %-mined trigger is sampled

const activeJobs = new Map(); // mine name -> { changed, since, canceled }
const runtime = new Map(); // mine name -> { warned, forceAt, nextPercentCheck } - not persisted

function runtimeOf(name) {
    let r = runtime.get(name);
    if (!r) {
        r = { warned: false, forceAt: undefined, nextPercentCheck: 0 };
        runtime.set(name, r);
    }
    return r;
}

export function isResetting(name) {
    return activeJobs.has(name);
}

// Test/diagnostic only: how far a running job has got, so a per-tick budget can be verified as
// actually spreading work across ticks instead of doing it all in one go.
export function jobProgress(name) {
    const s = activeJobs.get(name);
    return s ? { changed: s.changed, since: s.since } : undefined;
}

export function cancelReset(name) {
    const state = activeJobs.get(name);
    if (!state) return false;
    state.canceled = true;
    return true;
}

// ---------------------------------------------------------------------------------------------
// The job
// ---------------------------------------------------------------------------------------------

function* fillGenerator(dimension, min, max, pattern, state, budget) {
    if (pattern.single) {
        for (let x = min.x; x <= max.x; x += CHUNK_STEP) {
            for (let y = min.y; y <= max.y; y += CHUNK_STEP) {
                for (let z = min.z; z <= max.z; z += CHUNK_STEP) {
                    if (state.canceled) return;
                    const a = { x, y, z };
                    const b = { x: Math.min(x + CHUNK_STEP - 1, max.x), y: Math.min(y + CHUNK_STEP - 1, max.y), z: Math.min(z + CHUNK_STEP - 1, max.z) };
                    const n = (b.x - a.x + 1) * (b.y - a.y + 1) * (b.z - a.z + 1);
                    try {
                        dimension.fillBlocks(new BlockVolume(a, b), pattern.single, { ignoreChunkBoundErrors: true });
                        state.changed += n;
                    } catch (e) {
                        warnThrottled("upkeep.mines.fill", e);
                    }
                    state.since += n;
                    if (state.since >= budget) {
                        state.since = 0;
                        yield;
                    }
                }
            }
        }
        return;
    }
    for (let x = min.x; x <= max.x; x++) {
        for (let y = min.y; y <= max.y; y++) {
            for (let z = min.z; z <= max.z; z++) {
                if (state.canceled) return;
                try {
                    const block = dimension.getBlock({ x, y, z });
                    if (block) {
                        block.setPermutation(pattern.pick());
                        state.changed++;
                    }
                } catch (e) {
                    warnThrottled("upkeep.mines.paint", e);
                }
                state.since++;
                if (state.since >= budget) {
                    state.since = 0;
                    yield;
                }
            }
        }
    }
}

/** Start (or refuse, if one is already running) a reset job for `mine`. */
export function startReset(mine, dimension, opts = {}) {
    if (activeJobs.has(mine.name)) return false;
    const pattern = fromStoredPattern(mine.pattern);
    const state = { changed: 0, since: 0, canceled: false };
    activeJobs.set(mine.name, state);
    const budget = opts.budget ?? DEFAULT_BUDGET;
    function* driver() {
        try {
            yield* fillGenerator(dimension, mine.min, mine.max, pattern, state, budget);
        } finally {
            activeJobs.delete(mine.name);
            opts.onDone?.(state);
        }
    }
    try {
        system.runJob(driver());
    } catch (e) {
        activeJobs.delete(mine.name);
        warnThrottled("upkeep.mines.startReset", e);
        return false;
    }
    return true;
}

// ---------------------------------------------------------------------------------------------
// Players in the box
// ---------------------------------------------------------------------------------------------

function inBox(loc, min, max) {
    return (
        loc.x >= min.x && loc.x <= max.x + 1 &&
        loc.y >= min.y && loc.y <= max.y + 1 &&
        loc.z >= min.z && loc.z <= max.z + 1
    );
}

function playersInMine(dimension, mine) {
    return world.getAllPlayers().filter((p) => p.dimension.id === dimension.id && inBox(p.location, mine.min, mine.max));
}

function warnMineArea(dimension, mine, text) {
    broadcast(text);
    for (const p of playersInMine(dimension, mine)) {
        try {
            suspendHud(p, 25);
            p.onScreenDisplay.setActionBar(text);
        } catch (e) {
            warnThrottled("upkeep.mines.actionbar", e);
        }
    }
}

function teleportOut(dimension, mine) {
    if (!mine.safe) {
        warnThrottled(`upkeep.mines.nosafe.${mine.name}`, new Error(`mine "${mine.name}" has no safe spot set - players inside will not be moved`));
        return;
    }
    for (const p of playersInMine(dimension, mine)) {
        try {
            acExempt(p, "move", 20); // moved out of the resetting mine: not a movement cheat
            p.teleport(mine.safe, { dimension });
        } catch (e) {
            warnThrottled("upkeep.mines.teleport", e);
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Ask a mine to reset as soon as the standard warning has run (used by "reset now" and by a
// %-mined trigger) - this bypasses the timer schedule but still gives players the same 10 seconds
// and the same teleport.
// ---------------------------------------------------------------------------------------------
export function requestReset(mine) {
    const r = runtimeOf(mine.name);
    r.forceAt = clockNow() + WARN_SECONDS * 1000;
    r.warned = false;
}

function statusLine(mine, text) {
    return `§f${mine.name}\n${text}`;
}

function tickMine(mine, now) {
    if (activeJobs.has(mine.name)) return; // ensureHologram below is skipped too - nothing to say yet
    let dimension;
    try {
        dimension = world.getDimension(mine.dim);
    } catch (e) {
        warnThrottled(`upkeep.mines.dim.${mine.name}`, e);
        return;
    }
    const r = runtimeOf(mine.name);

    if (mine.paused && r.forceAt === undefined) {
        ensureHologram(mine, dimension, statusLine(mine, "§7paused"));
        return;
    }

    if (mine.resetPercent > 0 && r.forceAt === undefined && now >= r.nextPercentCheck) {
        r.nextPercentCheck = now + PERCENT_CHECK_MS;
        let pct;
        try {
            pct = sampleMinedPercent(dimension, mine.min, mine.max, 150);
        } catch (e) {
            warnThrottled(`upkeep.mines.sample.${mine.name}`, e);
        }
        if (pct !== undefined && pct >= mine.resetPercent) requestReset(mine);
    }

    // A mine whose timer is on but has no schedule yet (just created, or just turned on) is armed
    // here rather than at creation time - one place decides what "the clock starts now" means.
    if (mine.resetMinutes > 0 && mine.nextResetAt === undefined && r.forceAt === undefined) {
        mine.nextResetAt = now + mine.resetMinutes * 60000;
        saveMines();
    }

    let dueAt;
    if (r.forceAt !== undefined) dueAt = r.forceAt;
    else if (mine.resetMinutes > 0 && mine.nextResetAt !== undefined) dueAt = mine.nextResetAt;
    else {
        ensureHologram(mine, dimension, statusLine(mine, "§7manual reset only"));
        return;
    }

    const secondsLeft = Math.ceil((dueAt - now) / 1000);
    if (secondsLeft > WARN_SECONDS) {
        r.warned = false;
        ensureHologram(mine, dimension, statusLine(mine, `§7resets in §f${duration(secondsLeft)}`));
        return;
    }
    const clamped = Math.max(0, secondsLeft);
    if (!r.warned) {
        r.warned = true;
        warnMineArea(dimension, mine, `§e"${mine.name}" resets in ${clamped}s! Get clear or you will be moved to the safe spot.`);
    }
    ensureHologram(mine, dimension, statusLine(mine, `§cresetting in §e${clamped}s`));
    if (secondsLeft > 0) return;

    teleportOut(dimension, mine);
    r.warned = false;
    r.forceAt = undefined;
    mine.nextResetAt = mine.resetMinutes > 0 ? now + mine.resetMinutes * 60000 : undefined;
    saveMines();
    startReset(mine, dimension, {
        onDone: () => broadcast(`§7"${mine.name}" has been reset.`),
    });
}

every(20, "upkeep.mines.clock", () => {
    const mines = listMines();
    if (!mines.length) return;
    const now = clockNow();
    for (const mine of mines) {
        try {
            tickMine(mine, now);
        } catch (e) {
            warnThrottled(`upkeep.mines.tick.${mine.name}`, e);
        }
    }
});

export function forgetRuntime(name) {
    runtime.delete(name);
}

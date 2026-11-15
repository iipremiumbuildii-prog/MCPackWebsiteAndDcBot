import { BlockVolume, system } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { settings } from "../core/settings.js";
import { err, info, ok } from "../core/ui.js";
import { clamp, commas } from "../core/util.js";
// Progress shares the action bar with the scoreboard and the combat countdown; see Session.report.
// Both of these only read a Map, so neither needs its own module to have been init()ed first.
import { suspendHud } from "../hud/hud.js";
import { inCombat } from "../world/combat.js";
import { historyCounts, redoOnce, snapshot, undoOnce } from "./history.js";
import { volumeOf } from "./struct.js";

// The edit engine. Every world-changing WorldEdit command goes through runEdit():
//   * it refuses edits bigger than weMaxBlocks,
//   * it takes the undo snapshot BEFORE anything changes and aborts if that fails,
//   * it runs the work as a generator through system.runJob so the server keeps ticking,
//   * it lets the player cancel, and reports how many blocks actually changed.
// One job per player: two concurrent generators editing overlapping regions would corrupt the
// undo snapshot of whichever started second.

const jobs = new Map(); // playerId -> { session }

// How much bigger than weMaxBlocks the undo snapshot's bounding box is allowed to be. See runEdit.
const SNAPSHOT_BOX_FACTOR = 4;

export function jobOf(player) {
    return jobs.get(player.id)?.session;
}

export function cancelJob(player) {
    const job = jobs.get(player.id);
    if (!job) return false;
    job.session.canceled = true;
    return true;
}

/**
 * Step undo or redo `count` times. Refuses while an edit is still painting, because the redo
 * snapshot would capture a half-finished region.
 */
export function applyHistory(player, count, direction) {
    const running = jobs.get(player.id);
    if (running) {
        err(player, `"${running.session.label}" is still running. Use §f/wecancel§c or wait for it to finish.`);
        return false;
    }
    const word = direction === "redo" ? "Redo" : "Undo";
    const once = direction === "redo" ? redoOnce : undoOnce;
    const n = clamp(Math.floor(count || 1), 1, 50);
    let done = 0;
    try {
        for (let i = 0; i < n; i++) {
            if (!once(player)) break;
            done++;
        }
    } catch (e) {
        err(player, `${word} failed: ${e?.message ?? e}`);
        return false;
    }
    if (!done) {
        info(player, `Nothing left to ${word.toLowerCase()}.`);
        return false;
    }
    const counts = historyCounts(player);
    ok(player, `${word} x${done}. §8(${counts.undo} undo / ${counts.redo} redo left)`);
    return true;
}

export class Session {
    /**
     * @param {import("@minecraft/server").Player} player
     * @param {import("@minecraft/server").Dimension} dimension
     */
    constructor(player, dimension, label, estimate) {
        this.player = player;
        this.playerId = player.id;
        this.dimension = dimension;
        this.label = label;
        this.estimate = Math.max(1, estimate || 1);
        this.changed = 0;
        this.visited = 0;
        this.skipped = 0;
        this.since = 0;
        this.canceled = false;
        this.note = undefined;
        this.startTick = system.currentTick;
        this.lastReport = system.currentTick;
        const budget = Number(settings().weBlocksPerTick);
        this.budget = Number.isFinite(budget) && budget > 0 ? Math.floor(budget) : 8000;
        const range = dimension.heightRange;
        this.minY = range.min;
        this.maxY = range.max - 1;
    }

    due() {
        return this.since >= this.budget;
    }

    clampY(v) {
        return { x: v.x, y: clamp(v.y, this.minY, this.maxY), z: v.z };
    }

    // getBlock returns undefined in unloaded chunks and throws outside the height range; both are
    // counted as skipped so the player is told rather than losing part of an edit silently.
    blockAt(pos) {
        if (pos.y < this.minY || pos.y > this.maxY) {
            this.skipped++;
            return undefined;
        }
        try {
            const block = this.dimension.getBlock(pos);
            if (!block) this.skipped++;
            return block;
        } catch (e) {
            this.skipped++;
            warnThrottled("we.getBlock", e);
            return undefined;
        }
    }

    setBlock(pos, permutation) {
        this.visited++;
        this.since++;
        const block = this.blockAt(pos);
        if (!block) return false;
        try {
            block.setPermutation(permutation);
            this.changed++;
            return true;
        } catch (e) {
            this.skipped++;
            warnThrottled("we.setBlock", e);
            return false;
        }
    }

    // Native cuboid fill, cut into 32x32x32 pieces so one call never blocks the frame.
    *fillCuboid(min, max, permutation, blockFilter) {
        const lo = this.clampY(min);
        const hi = this.clampY(max);
        if (lo.y > hi.y) return;
        const STEP = 32;
        for (let x = lo.x; x <= hi.x; x += STEP) {
            for (let y = lo.y; y <= hi.y; y += STEP) {
                for (let z = lo.z; z <= hi.z; z += STEP) {
                    if (this.canceled) return;
                    const a = { x, y, z };
                    const b = {
                        x: Math.min(x + STEP - 1, hi.x),
                        y: Math.min(y + STEP - 1, hi.y),
                        z: Math.min(z + STEP - 1, hi.z),
                    };
                    const n = volumeOf(a, b);
                    try {
                        const filled = this.dimension.fillBlocks(new BlockVolume(a, b), permutation, {
                            ignoreChunkBoundErrors: true,
                            blockFilter,
                        });
                        this.changed += filled.getCapacity();
                    } catch (e) {
                        this.skipped += n;
                        warnThrottled("we.fillBlocks", e);
                    }
                    this.visited += n;
                    this.since += n;
                    if (this.due()) yield;
                }
            }
        }
    }

    // Fill a cuboid with a mixed pattern, block by block. `mask` is optional.
    *paintCuboid(min, max, pattern, mask) {
        for (let x = min.x; x <= max.x; x++) {
            for (let y = min.y; y <= max.y; y++) {
                for (let z = min.z; z <= max.z; z++) {
                    if (this.canceled) return;
                    const pos = { x, y, z };
                    if (mask && !mask.isAll) {
                        const block = this.blockAt(pos);
                        this.visited++;
                        this.since++;
                        if (!block || !mask.matches(block)) {
                            if (this.due()) yield;
                            continue;
                        }
                        try {
                            block.setPermutation(pattern.pick());
                            this.changed++;
                        } catch (e) {
                            this.skipped++;
                            warnThrottled("we.paint", e);
                        }
                    } else {
                        this.setBlock(pos, pattern.pick());
                    }
                    if (this.due()) yield;
                }
            }
        }
    }

    // Place a pattern at an arbitrary stream of positions (shapes, lines, brushes).
    *paintPoints(points, pattern, mask) {
        for (const pos of points) {
            if (this.canceled) return;
            if (mask && !mask.isAll) {
                const block = this.blockAt(pos);
                this.visited++;
                this.since++;
                if (block && mask.matches(block)) {
                    try {
                        block.setPermutation(pattern.pick());
                        this.changed++;
                    } catch (e) {
                        this.skipped++;
                        warnThrottled("we.paintPoints", e);
                    }
                }
            } else {
                this.setBlock(pos, pattern.pick());
            }
            if (this.due()) yield;
        }
    }

    // Four things share the action bar: the scoreboard (only in hudMode "actionbar"), the combat
    // countdown, the plot notice, and this. The rule: edit progress is the least important of them.
    // It stands down entirely while the player is combat-tagged (that countdown is the one that
    // costs you your inventory if you miss it), and otherwise asks the HUD to stay quiet for a
    // second so the two do not flicker against each other. A plot notice fires when you cross a
    // plot border, which is a one-off - it simply wins the tick it happens on.
    report() {
        if (this.estimate < 20000) return;
        const now = system.currentTick;
        if (now - this.lastReport < 10) return;
        this.lastReport = now;
        try {
            if (inCombat(this.player)) return;
            const pct = Math.min(99, Math.floor((this.visited / this.estimate) * 100));
            suspendHud(this.player, 20);
            this.player.onScreenDisplay.setActionBar(`§b${this.label}§r §7${pct}%  §f${commas(this.changed)}§7 blocks`);
        } catch {
            // the action bar is decoration; losing it must not stop the edit
        }
    }
}

function finish(job) {
    const s = job.session;
    jobs.delete(s.playerId);
    if (!s.player.isValid) return;
    const seconds = ((system.currentTick - s.startTick) / 20).toFixed(1);
    const skipped = s.skipped ? ` §8(${commas(s.skipped)} skipped - unloaded chunk or outside the world)` : "";
    try {
        if (s.canceled) {
            info(s.player, `${s.label} cancelled after §f${commas(s.changed)}§7 blocks.`);
        } else if (job.onDone) {
            job.onDone(s);
        } else {
            ok(s.player, `${s.label}: §f${commas(s.changed)}§a blocks in §f${seconds}s§a.${skipped}`);
        }
        if (!s.canceled && s.note) info(s.player, s.note);
    } catch (e) {
        warnThrottled("we.finish", e);
    }
}

function* driver(job, inner) {
    const s = job.session;
    try {
        for (const _ of inner) {
            if (s.canceled) break;
            s.since = 0;
            s.report();
            yield;
        }
    } finally {
        finish(job);
    }
}

// The undo snapshot can only photograph blocks that exist: getBlock() throws outside the height
// range, so an unclamped box takes the whole capture - and with it the whole edit - down with it.
// A sphere at y=315 or an island whose taper runs past bedrock is perfectly reasonable, so the box
// is trimmed to the world and Session counts the parts outside as skipped.
function clampBoundsToWorld(dimension, bounds) {
    const range = dimension.heightRange;
    const minY = range.min;
    const maxY = range.max - 1;
    if (bounds.max.y < minY || bounds.min.y > maxY) return undefined;
    return {
        min: { x: bounds.min.x, y: clamp(bounds.min.y, minY, maxY), z: bounds.min.z },
        max: { x: bounds.max.x, y: clamp(bounds.max.y, minY, maxY), z: bounds.max.z },
    };
}

/**
 * Start an edit.
 * @param {import("@minecraft/server").Player} player
 * @param {{ label: string, dimension?: any, bounds?: { min: any, max: any }, estimate?: number,
 *           history?: boolean, plan: (session: Session) => Generator, onDone?: (session: Session) => void }} opts
 * @returns {boolean} true when the job started
 */
export function runEdit(player, opts) {
    const s = settings();
    const running = jobs.get(player.id);
    if (running) {
        err(player, `"${running.session.label}" is still running. Wait for it or use §f/wecancel§c.`);
        return false;
    }
    const dimension = opts.dimension ?? player.dimension;
    let bounds;
    if (opts.bounds) {
        bounds = clampBoundsToWorld(dimension, opts.bounds);
        if (!bounds) {
            err(player, `${opts.label} would be entirely above or below the world.`);
            return false;
        }
    }
    const estimate = Math.max(1, Math.floor(opts.estimate ?? (bounds ? volumeOf(bounds.min, bounds.max) : 1)));
    const maxBlocks = Number(s.weMaxBlocks) || 2000000;
    if (estimate > maxBlocks) {
        err(player, `That is about ${commas(estimate)} blocks and the limit is ${commas(maxBlocks)}. Make the selection smaller, or raise the limit in §fWorldEdit > Limits§c.`);
        return false;
    }
    // Undo photographs the whole box around the edit, which for walls / stack / move / an island
    // is far more blocks than the edit itself writes: checking only `estimate` let an edit slip a
    // hundred-million-block structure capture past the limit. The snapshot is native and much
    // cheaper per block than a scripted write, so it gets a looser budget than weMaxBlocks rather
    // than the same one - an island is mostly empty box and would otherwise never build.
    if (bounds && opts.history !== false) {
        const boxBlocks = volumeOf(bounds.min, bounds.max);
        if (boxBlocks > maxBlocks * SNAPSHOT_BOX_FACTOR) {
            err(player, `Undo would have to photograph the whole ${commas(boxBlocks)}-block box around this edit, which is more than ${commas(maxBlocks * SNAPSHOT_BOX_FACTOR)}. Make the selection smaller, or raise the limit in §fWorldEdit > Limits§c.`);
            return false;
        }
        try {
            snapshot(player, dimension, bounds.min, bounds.max, opts.label);
        } catch (e) {
            err(player, `Nothing was changed: the undo snapshot failed (${e?.message ?? e}). Stand closer so the chunks are loaded, or select a smaller area.`);
            return false;
        }
    }
    const session = new Session(player, dimension, opts.label, estimate);
    let inner;
    try {
        inner = opts.plan(session);
    } catch (e) {
        err(player, `${opts.label} could not start: ${e?.message ?? e}`);
        return false;
    }
    const job = { session, onDone: opts.onDone };
    jobs.set(player.id, job);
    try {
        system.runJob(driver(job, inner));
    } catch (e) {
        jobs.delete(player.id);
        err(player, `${opts.label} could not start: ${e?.message ?? e}`);
        return false;
    }
    return true;
}

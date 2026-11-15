// crates/spin.js - what opening a crate LOOKS and SOUNDS like. The reward is already decided and
// written down as pending (open.js) before any of this plays: nothing here picks or gives anything.
//
// The opener always sees the roll on the ACTION BAR (the scoreboard owns the title channel). When
// the crate was opened at a crate block, the same roll also plays on that block's floating label,
// on a line of its own ("Steve » 3x Diamond «"), with a tick at the block for everyone nearby,
// slowing down, then lands on the prize with the crate's win sound and particles, holds it for a
// moment and gives the label back. A second player opening the same crate gets a second line
// (labels.js addSpinLine), so two spins never write over each other.
import { system } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { describeReward } from "../core/rewards.js";
import { sound } from "../core/ui.js";
import { addSpinLine, removeSpinLine, setSpinLine } from "./labels.js";
import { DEFAULT_SOUND } from "./store.js";

// Ticks between frames: fast at first, slowing down - 45 ticks, about 2.25 s in all.
export const ROLL_STEPS = [2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7];
// How long the landed prize (or a 10-at-once summary) stays on the label.
export const HOLD_TICKS = 50;
const TICK_SOUND = "note.hat";
const TICK_VOLUME = 0.8;

export function actionBar(player, text) {
    try {
        player.onScreenDisplay.setActionBar(text);
    } catch {
        // the player left between frames - the spin's end handles it
    }
}

// A spin line is one short line under the label, whatever an item's custom name holds.
function oneLine(text) {
    return String(text).replace(/\n/g, " ").slice(0, 120);
}

export function rollLine(name, rewardText) {
    return oneLine(`§e${name} §8» §r${rewardText} §8«`);
}

export function landLine(name, reward) {
    return oneLine(`§e${name} §6won §r${describeReward(reward)}§r§6!`);
}

function centre(at) {
    const p = at.location;
    return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5, z: Math.floor(p.z) + 0.5 };
}

// A sound at the crate block: everyone near it hears the same spin.
function blockSound(at, id, pitch) {
    try {
        at.dimension.playSound(id, centre(at), { pitch, volume: TICK_VOLUME });
    } catch (e) {
        warnThrottled("crates.sound", e);
    }
}

/** The win: the crate's sound and particles at the block for everyone near it, or the opener's own sound. */
export function winEffects(player, crate, at) {
    const id = crate.openSound || DEFAULT_SOUND;
    if (!at) {
        sound(player, id);
        return;
    }
    blockSound(at, id, 1);
    try {
        const c = centre(at);
        at.dimension.spawnParticle("minecraft:totem_particle", { x: c.x, y: c.y + 0.7, z: c.z });
    } catch (e) {
        warnThrottled("crates.particle", e);
    }
}

// Frames pick from the crate's rewards, never the same one twice in a row, so the label visibly
// cycles even in a crate with two rewards. Frames are decoration: Math.random, not the roll's RNG.
function framePicker(pool) {
    let last = -1;
    return () => {
        let i = Math.floor(Math.random() * pool.length);
        if (pool.length > 1 && i === last) i = (i + 1) % pool.length;
        last = i;
        return pool[i];
    };
}

/** Show a short line (a 10-at-once summary) under a crate block's label, then take it away. */
export function flashLine(at, text) {
    if (!at) return;
    const line = addSpinLine(at, oneLine(text));
    if (line) system.runTimeout(() => removeSpinLine(line), HOLD_TICKS);
}

/**
 * Play a roll whose result is already decided.
 * `at` = the crate block ({ dimension, location }) or undefined (opened from a menu: action bar only).
 * `done()` hands the reward over and returns true when it reached the player; only then is the
 * prize shown as won. It runs exactly once, when the roll ends or the player leaves.
 */
export function playSpin({ player, crate, reward, at, done }) {
    const name = player.name;
    const pool = crate.rewards.length ? crate.rewards : [reward];
    const next = framePicker(pool);
    const line = at ? addSpinLine(at, rollLine(name, "§7...")) : undefined;
    const here = line ? at : undefined; // more than MAX_SPIN_LINES at once: that spin stays on the action bar
    let step = 0;
    let ended = false;

    const end = () => {
        if (ended) return;
        ended = true;
        let given = false;
        try {
            given = done() === true;
        } catch (e) {
            warnThrottled("crates.finish", e);
        }
        if (!given) {
            removeSpinLine(line);
            return;
        }
        actionBar(player, `§6» §r${describeReward(reward)} §6«`);
        winEffects(player, crate, here);
        if (!line) return;
        setSpinLine(line, landLine(name, reward));
        system.runTimeout(() => removeSpinLine(line), HOLD_TICKS);
    };

    const frame = () => {
        try {
            if (!player.isValid || step >= ROLL_STEPS.length) {
                end();
                return;
            }
            const text = describeReward(next());
            actionBar(player, `§8» §r${text} §8«`);
            if (line) setSpinLine(line, rollLine(name, text));
            const pitch = 0.6 + step * 0.1;
            if (here) blockSound(here, TICK_SOUND, pitch);
            else sound(player, TICK_SOUND, pitch);
            system.runTimeout(frame, ROLL_STEPS[step++]);
        } catch (e) {
            // never leave a player locked out of crates because one frame failed
            warnThrottled("crates.roll", e);
            end();
        }
    };
    frame();
}

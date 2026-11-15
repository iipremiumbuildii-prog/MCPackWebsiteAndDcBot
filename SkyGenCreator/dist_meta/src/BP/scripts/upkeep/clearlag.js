// upkeep/clearlag.js — periodic ground-item / entity clear, with a countdown and protections.
//
// One "clock" (every() at module top level, ticking once a second) drives everything: it arms an
// automatic run when the interval elapses, counts a manual /clearlag run down from 10 seconds, and
// fires the 60/30/10/3-2-1 warnings as the remaining time crosses each threshold. The actual sweep
// runs as a system.runJob generator so a world with thousands of loose items never freezes a tick -
// see sweepGen(). Settings are admin-editable from the Server Upkeep screen (upkeep_menu.js).
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every, warnThrottled } from "../core/events.js";
import { isGenItem } from "../core/genitem.js";
import { modal } from "../core/ui.js";
import { commas, DIM_IDS, duration } from "../core/util.js";
import { isBossGate } from "../bosses/gate_ids.js";
import { suspendHud } from "../hud/hud.js";
import { regionAt } from "../world/regions.js";
import { clearlagSettings, setClearlag } from "./store.js";
import { broadcast, HOSTILE_MOB_TYPES, now } from "./util.js";

const SWEEP_BUDGET = 300; // entities looked at per tick before the job yields
const WARN_THRESHOLDS = [60, 30, 10, 3, 2, 1];

// Types that count towards the removal count and can each be toggled off. Ground items are the
// point of the feature and are not behind a toggle of their own.
const TOGGLE_TYPES = () => {
    const s = clearlagSettings();
    const out = ["minecraft:item"];
    if (s.clearXp) out.push("minecraft:xp_orb");
    if (s.clearArrows) out.push("minecraft:arrow");
    return out;
};

// ---------------------------------------------------------------------------------------------
// Age tracking - a dropped item is only as young as we have actually watched it spawn. Anything
// that existed before the pack (or this map) noticed it is treated as old enough to clear; that is
// the safe default for "should this be swept", never the safe default for "must this be kept".
// ---------------------------------------------------------------------------------------------
const TRACKED_TYPES = new Set(["minecraft:item", "minecraft:xp_orb", "minecraft:arrow"]);
const spawnTick = new Map(); // entity id -> system.currentTick at first sight

world.afterEvents.entitySpawn.subscribe((ev) => {
    try {
        const entity = ev.entity;
        if (entity?.isValid && TRACKED_TYPES.has(entity.typeId)) spawnTick.set(entity.id, system.currentTick);
    } catch (e) {
        warnThrottled("upkeep.clearlag.trackSpawn", e);
    }
});
world.afterEvents.entityRemove.subscribe((ev) => spawnTick.delete(ev.removedEntityId));

function ageSeconds(entity) {
    const t = spawnTick.get(entity.id);
    return t === undefined ? undefined : (system.currentTick - t) / 20;
}

// ---------------------------------------------------------------------------------------------
// The sweep itself
// ---------------------------------------------------------------------------------------------

function keepableItem(entity, s) {
    if (!s.keepGenItems) return false;
    try {
        const stack = entity.getComponent("minecraft:item")?.itemStack;
        return !!stack && isGenItem(stack);
    } catch {
        return false; // an unreadable stack is not worth protecting over
    }
}

export function removable(entity, dimension, s) {
    if (isBossGate(entity)) return false; // an admin-placed boss gate is never swept (bosses/gate_ids.js)
    if (entity.nameTag) return false; // a custom name is always a keep, on any entity type
    if (s.respectZones) {
        try {
            if (regionAt(dimension, entity.location)) return false;
        } catch (e) {
            warnThrottled("upkeep.clearlag.zone", e);
        }
    }
    const age = ageSeconds(entity);
    if (age !== undefined && age < s.keepAgeSeconds) return false;
    if (entity.typeId === "minecraft:item" && keepableItem(entity, s)) return false;
    return true;
}

function* sweepGen(state, s) {
    for (const dimId of DIM_IDS) {
        let dimension;
        try {
            dimension = world.getDimension(dimId);
        } catch (e) {
            warnThrottled("upkeep.clearlag.dimension", e);
            continue;
        }
        const types = [...TOGGLE_TYPES(), ...(s.clearHostileMobs ? HOSTILE_MOB_TYPES : [])];
        for (const typeId of types) {
            let list;
            try {
                list = dimension.getEntities({ type: typeId });
            } catch (e) {
                warnThrottled("upkeep.clearlag.scan", e);
                continue;
            }
            for (const entity of list) {
                if (state.canceled) return;
                if (removable(entity, dimension, s)) {
                    try {
                        entity.remove();
                        state.removed++;
                    } catch (e) {
                        warnThrottled("upkeep.clearlag.remove", e);
                    }
                }
                state.since++;
                if (state.since >= SWEEP_BUDGET) {
                    state.since = 0;
                    yield;
                }
            }
        }
    }
}

let running = false;

function runSweep() {
    if (running) return; // a run already in flight; the countdown will not fire again until it ends
    running = true;
    const s = clearlagSettings();
    const state = { removed: 0, since: 0, canceled: false };
    function* driver() {
        try {
            yield* sweepGen(state, s);
        } finally {
            running = false;
            broadcast(`§7Removed §f${commas(state.removed)}§7 items.`);
        }
    }
    try {
        system.runJob(driver());
    } catch (e) {
        running = false;
        warnThrottled("upkeep.clearlag.run", e);
    }
}

// ---------------------------------------------------------------------------------------------
// Countdown clock
// ---------------------------------------------------------------------------------------------
let nextAt; // epoch ms of the next run, or undefined while nothing is scheduled
let warned = new Set();

function armIn(seconds) {
    nextAt = now() + seconds * 1000;
    // Thresholds bigger than the countdown we were given must never fire (a manual 10s run has no
    // 60s/30s warning to give).
    warned = new Set(WARN_THRESHOLDS.filter((t) => t > seconds));
}

function disarm() {
    nextAt = undefined;
    warned = new Set();
}

function warnCountdown(secondsLeft) {
    const text = secondsLeft > 3 ? `§eClear Lag in §f${secondsLeft}§e seconds.` : `§c${secondsLeft}...`;
    broadcast(text);
    for (const p of world.getAllPlayers()) {
        try {
            suspendHud(p, 25);
            p.onScreenDisplay.setActionBar(text);
        } catch (e) {
            warnThrottled("upkeep.clearlag.actionbar", e);
        }
    }
}

every(20, "upkeep.clearlag.clock", () => {
    const s = clearlagSettings();
    if (nextAt === undefined) {
        if (s.enabled && s.intervalMinutes > 0) armIn(s.intervalMinutes * 60);
        return;
    }
    const secondsLeft = Math.ceil((nextAt - now()) / 1000);
    for (const t of WARN_THRESHOLDS) {
        if (secondsLeft <= t && !warned.has(t)) {
            warned.add(t);
            warnCountdown(t);
        }
    }
    if (secondsLeft <= 0) {
        disarm();
        runSweep();
        if (s.enabled && s.intervalMinutes > 0) armIn(s.intervalMinutes * 60);
    }
});

// Exposed for /clearlag and the admin menu's "run now" button: always available, independent of
// the "enabled" toggle (that toggle only governs the automatic schedule).
export function triggerNow() {
    armIn(10);
}

command(
    { name: "clearlag", description: "Remove loose items and entities now, after a 10 second warning", permission: "admin" },
    (ctx) => {
        triggerNow();
        ctx.reply("Clear Lag will run in 10 seconds.");
    },
);

// ---------------------------------------------------------------------------------------------
// Admin settings screen
// ---------------------------------------------------------------------------------------------
export async function openClearlagSettings(player, back) {
    const s = clearlagSettings();
    const res = await modal(player, {
        title: "Clear Lag",
        fields: [
            { key: "enabled", type: "toggle", label: "Automatic sweeps enabled", value: s.enabled },
            { key: "intervalMinutes", type: "slider", label: "Interval (minutes, 0 = off)", min: 0, max: 60, step: 5, value: s.intervalMinutes },
            { key: "keepAgeSeconds", type: "slider", label: "Keep items younger than (seconds)", min: 0, max: 300, step: 10, value: s.keepAgeSeconds },
            { key: "keepGenItems", type: "toggle", label: "Keep generator items", value: s.keepGenItems },
            { key: "clearXp", type: "toggle", label: "Also clear XP orbs", value: s.clearXp },
            { key: "clearArrows", type: "toggle", label: "Also clear stuck arrows", value: s.clearArrows },
            { key: "clearHostileMobs", type: "toggle", label: "Also clear unnamed hostile mobs", value: s.clearHostileMobs },
            { key: "respectZones", type: "toggle", label: "Skip items inside a protected zone", value: s.respectZones },
        ],
        submit: "Save",
    });
    if (!res) return back?.();
    setClearlag({
        enabled: !!res.enabled,
        intervalMinutes: Math.max(0, Math.round(Number(res.intervalMinutes) || 0)),
        keepAgeSeconds: Math.max(0, Math.round(Number(res.keepAgeSeconds) || 0)),
        keepGenItems: !!res.keepGenItems,
        clearXp: !!res.clearXp,
        clearArrows: !!res.clearArrows,
        clearHostileMobs: !!res.clearHostileMobs,
        respectZones: !!res.respectZones,
    });
    disarm(); // the new interval takes effect from now, not from whenever the old one last armed
    return back?.();
}

// A human-readable "time left" string for the Server Upkeep screen.
export function describeSchedule() {
    if (nextAt === undefined) return "not scheduled";
    return duration(Math.max(0, Math.round((nextAt - now()) / 1000)));
}

// upkeep/mobstacker.js — merges same-type mobs within a radius into one entity carrying a count
// (an entity dynamic property) shown in its name tag, e.g. "§eZombie §fx12". Default OFF.
//
// On death the stacked entity is gone (that is vanilla, and is what gives one mob's worth of drops
// per death); world.afterEvents.entityDie spawns a fresh replacement at the same spot with count-1,
// unless the stack was already down to one.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { modal } from "../core/ui.js";
import { DIM_IDS, prettyId } from "../core/util.js";
import { mobStackerSettings, parseTypeList, setMobStacker } from "./store.js";
import { isBossGate } from "../bosses/gate_ids.js";
import { isNeverStackType, isNonMobType } from "./util.js";

export const COUNT_KEY = "sg:stackCount";
const RIDER_CHECK_RADIUS = 1.5;
const MAX_MOBS_PER_DIMENSION = 300;

export function countOf(entity) {
    let v;
    try {
        v = entity.getDynamicProperty(COUNT_KEY);
    } catch {
        v = undefined;
    }
    return typeof v === "number" && v > 0 ? Math.floor(v) : 1;
}

function labelFor(typeId, count) {
    return count > 1 ? `§e${prettyId(typeId)} §fx${count}` : "";
}

function setCount(entity, count) {
    try {
        entity.setDynamicProperty(COUNT_KEY, count);
        entity.nameTag = labelFor(entity.typeId, count);
    } catch (e) {
        warnThrottled("upkeep.mobstacker.setCount", e);
    }
}

// Best-effort: is some other entity currently sitting in `mob`'s seat? The API only exposes riding
// from the RIDER's side (minecraft:riding.entityRidingOn), so this looks at what is standing right
// on top of the mob rather than asking the mob itself.
function isRidden(dimension, mob) {
    try {
        for (const other of dimension.getEntities({ location: mob.location, maxDistance: RIDER_CHECK_RADIUS })) {
            if (other === mob) continue;
            if (other.getComponent?.("minecraft:riding")?.entityRidingOn === mob) return true;
        }
    } catch {
        // best effort only - never let a component read block the rest of the sweep
    }
    return false;
}

function eligible(mob, dimension, s) {
    if (isNeverStackType(mob.typeId)) return false;
    if (isBossGate(mob)) return false; // boss gates are never merged or removed (bosses/gate_ids.js)
    if (mob.nameTag) return false; // a custom name always opts a mob out
    if (s.denyTypes.includes(mob.typeId)) return false;
    if (s.allowTypes.length && !s.allowTypes.includes(mob.typeId)) return false;
    try {
        if (mob.hasComponent("minecraft:is_tamed")) return false;
        if (mob.getComponent("minecraft:leashable")?.isLeashed) return false;
    } catch {
        // a component read failing is not a reason to stack something we could not fully check
        return false;
    }
    if (isRidden(dimension, mob)) return false;
    return true;
}

// getEntities has no "give me every mob" option that excludes players cheaply across all types, so
// the sweep asks for entities with no filter and sorts them itself - capped, like the item stacker,
// so a flooded dimension cannot make one pass unbounded.
function liveMobsIn(dimension) {
    let list;
    try {
        list = dimension.getEntities();
    } catch (e) {
        warnThrottled("upkeep.mobstacker.scan", e);
        return [];
    }
    return list.filter((e) => e.typeId !== "minecraft:player" && !isNonMobType(e.typeId)).slice(0, MAX_MOBS_PER_DIMENSION);
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function mergeCluster(anchor, group) {
    let total = countOf(anchor);
    const removed = [];
    for (const mob of group) {
        total += countOf(mob);
        removed.push(mob);
    }
    for (const mob of removed) {
        try {
            mob.remove();
        } catch (e) {
            warnThrottled("upkeep.mobstacker.remove", e);
        }
    }
    setCount(anchor, total);
}

export function sweepDimension(dimension, s) {
    const byType = new Map();
    for (const mob of liveMobsIn(dimension)) {
        if (!eligible(mob, dimension, s)) continue;
        const list = byType.get(mob.typeId);
        if (list) list.push(mob);
        else byType.set(mob.typeId, [mob]);
    }
    for (const list of byType.values()) {
        const remaining = [...list];
        while (remaining.length > 1) {
            const anchor = remaining.shift();
            let total = countOf(anchor);
            const group = [];
            for (let i = remaining.length - 1; i >= 0; i--) {
                const cand = remaining[i];
                if (distance(anchor.location, cand.location) > s.radius) continue;
                const c = countOf(cand);
                if (total + c > s.maxStack) continue;
                total += c;
                group.push(cand);
                remaining.splice(i, 1);
            }
            if (group.length) mergeCluster(anchor, group);
        }
    }
}

let dimCursor = 0;
let nextRun = 0;

every(20, "upkeep.mobstacker.clock", () => {
    const s = mobStackerSettings();
    if (!s.enabled) return;
    if (system.currentTick < nextRun) return;
    nextRun = system.currentTick + Math.max(20, Math.round(s.intervalSeconds * 20));
    const dimId = DIM_IDS[dimCursor % DIM_IDS.length];
    dimCursor++;
    let dimension;
    try {
        dimension = world.getDimension(dimId);
    } catch (e) {
        warnThrottled("upkeep.mobstacker.dimension", e);
        return;
    }
    try {
        sweepDimension(dimension, s);
    } catch (e) {
        warnThrottled("upkeep.mobstacker.sweep", e);
    }
});

// A stacked mob's death only ever kills the ONE entity: vanilla loot already fired for it before
// this handler runs. A fresh replacement (count - 1) picks up where the stack left off.
world.afterEvents.entityDie.subscribe((ev) => {
    try {
        const dead = ev.deadEntity;
        if (!dead) return;
        let count;
        try {
            count = dead.getDynamicProperty(COUNT_KEY);
        } catch {
            count = undefined;
        }
        if (typeof count !== "number" || count <= 1) return;
        const dimension = dead.dimension;
        const location = { ...dead.location };
        const typeId = dead.typeId;
        const replacement = dimension.spawnEntity(/** @type {any} */ (typeId), location);
        setCount(replacement, count - 1);
    } catch (e) {
        warnThrottled("upkeep.mobstacker.death", e);
    }
});

export async function openMobStackerSettings(player, back) {
    const s = mobStackerSettings();
    const res = await modal(player, {
        title: "Mob Stacker",
        fields: [
            { key: "enabled", type: "toggle", label: "Enabled", value: s.enabled },
            { key: "radius", type: "slider", label: "Merge radius (blocks)", min: 1, max: 16, step: 1, value: s.radius },
            { key: "intervalSeconds", type: "slider", label: "Check every (seconds)", min: 1, max: 30, step: 1, value: s.intervalSeconds },
            { key: "maxStack", type: "slider", label: "Max stack size", min: 2, max: 64, step: 2, value: s.maxStack },
            { key: "allowTypes", type: "text", label: "Allow only these types (blank = all)", value: s.allowTypes.join(", ") },
            { key: "denyTypes", type: "text", label: "Never stack these types", value: s.denyTypes.join(", ") },
        ],
        submit: "Save",
    });
    if (!res) return back?.();
    setMobStacker({
        enabled: !!res.enabled,
        radius: Math.max(1, Math.round(Number(res.radius) || 1)),
        intervalSeconds: Math.max(1, Math.round(Number(res.intervalSeconds) || 1)),
        maxStack: Math.max(2, Math.round(Number(res.maxStack) || 2)),
        allowTypes: parseTypeList(res.allowTypes),
        denyTypes: parseTypeList(res.denyTypes),
    });
    return back?.();
}

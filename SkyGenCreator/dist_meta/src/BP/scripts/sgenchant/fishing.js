// sgenchant/fishing.js - SG Lure. The script API has no fishing bite timer, so the pack bites itself:
// a hook cast by a player with SG Lure that has lain in water for max(0.5 s, 5 s - 0.5 s per level)
// reels in a fish - cod 60%, salmon 25%, pufferfish 13%, tropical fish 2% (vanilla's odds among fish) -
// flung to the player like a real catch, with 1-6 XP. Removing the hook opens the Luck of the Sea zone
// (drops.js), so SG Luck multiplies these catches too. Reeling in earlier is plain vanilla fishing.
import { ItemStack, system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { F } from "./data.js";
import { levelOf } from "./active.js";

const CHECK = 5; // ticks between two looks at the cast hooks
const CAST_RANGE = 4; // a new hook appears at the player who cast it
const MAX_WAIT = 20 * 60; // a hook is forgotten after a minute

const hooks = new Map(); // hook id -> { hook, player, wet, need, born }
const FISH = [
    { id: "minecraft:cod", weight: 60 },
    { id: "minecraft:salmon", weight: 25 },
    { id: "minecraft:pufferfish", weight: 13 },
    { id: "minecraft:tropical_fish", weight: 2 },
];

let random = Math.random;
/** Tests pin the catch roll. */
export function setFishRandom(fn) {
    random = typeof fn === "function" ? fn : Math.random;
}

/** @returns {string} */
export function pickFish() {
    let roll = random() * 100;
    for (const f of FISH) {
        roll -= f.weight;
        if (roll < 0) return f.id;
    }
    return FISH[0].id;
}

/** entitySpawn after-event: a fishing hook appeared (exported for tests). */
export function onHookSpawn(hook) {
    if (hook?.typeId !== "minecraft:fishing_hook") return false;
    let caster;
    let best = Infinity;
    try {
        for (const p of hook.dimension.getPlayers({ location: hook.location, maxDistance: CAST_RANGE })) {
            const d = (p.location.x - hook.location.x) ** 2 + (p.location.y - hook.location.y) ** 2 + (p.location.z - hook.location.z) ** 2;
            if (d < best) {
                best = d;
                caster = p;
            }
        }
    } catch {
        return false;
    }
    const level = caster ? levelOf(caster, "lure") : 0;
    if (!level) return false;
    hooks.set(hook.id, { hook, player: caster, wet: 0, need: F.lureTicks(level), born: system.currentTick });
    return true;
}

/** Reel in a fish on the pack's own bite (exported for tests). */
export function reelIn(rec) {
    const { hook, player } = rec;
    const loc = { ...hook.location };
    const item = hook.dimension.spawnItem(new ItemStack(pickFish(), 1), loc);
    const p = player.location;
    const d = { x: p.x - loc.x, y: p.y - loc.y, z: p.z - loc.z };
    const dist = Math.hypot(d.x, d.y, d.z);
    try {
        item.applyImpulse({ x: d.x * 0.1, y: d.y * 0.1 + Math.sqrt(dist) * 0.08, z: d.z * 0.1 });
    } catch {
        // it still lies at the hook
    }
    hook.remove(); // the cast ends, as with a real catch (and Luck of the Sea's zone opens here)
    try {
        player.addExperience(1 + Math.floor(random() * 6));
    } catch {
        // no XP is no reason to lose the fish
    }
    return item;
}

/** One look at every tracked hook (exported for tests). */
export function checkHooks(step = CHECK) {
    const t = system.currentTick;
    for (const [id, rec] of hooks) {
        if (!rec.hook.isValid || !rec.player.isValid || t - rec.born > MAX_WAIT) {
            hooks.delete(id);
            continue;
        }
        let wet = false;
        try {
            wet = rec.hook.isInWater === true;
        } catch {
            wet = false;
        }
        if (!wet) continue;
        rec.wet += step;
        if (rec.wet < rec.need) continue;
        hooks.delete(id);
        try {
            reelIn(rec);
        } catch (e) {
            warnThrottled("sgenchant.lure", e);
        }
    }
}

let wired = false;

export function wireFishing() {
    if (wired) return;
    wired = true;
    world.afterEvents.entitySpawn.subscribe((ev) => {
        try {
            onHookSpawn(ev.entity);
        } catch (e) {
            warnThrottled("sgenchant.lure.spawn", e);
        }
    });
    every(CHECK, "sgenchant.lure", () => {
        if (hooks.size) checkHooks(CHECK);
    });
}

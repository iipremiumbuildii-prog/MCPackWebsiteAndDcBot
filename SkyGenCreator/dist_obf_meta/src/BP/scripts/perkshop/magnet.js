// perkshop/magnet.js - Magnet I / II: once a second, items lying within 4 / 8 blocks are moved to the
// owner's feet, where vanilla pick-up takes them. Three rules keep it from being a theft tool:
//   * only items lying where the owner may BUILD (world/regions.js canBuild) - never out of someone
//     else's plot, a protected spawn or any other no-build zone;
//   * never while the owner is in a duel;
//   * never an item younger than about a second, so a player's own dropped or thrown item is not
//     sucked straight back, and death sweeps (keep inventory) get their items first.
// Age is "how long a magnet has continuously seen it", which is never MORE than the item's real age.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { floorVec } from "../core/util.js";
import { inDuel } from "../pvp/duels.js";
import { canBuild } from "../world/regions.js";
import { MAGNET_RADIUS } from "./catalog.js";
import { activeLevel } from "./perks.js";

export const MAGNET_TICKS = 20;
export const MIN_AGE_TICKS = 20;

let seen = new Map(); // item entity id -> tick a magnet first saw it

function alive(player) {
    try {
        const health = player.getComponent("minecraft:health");
        return !health || health.currentValue > 0;
    } catch {
        return false;
    }
}

function closeTo(a, b) {
    return Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1.5 && Math.abs(a.z - b.z) < 1;
}

function pullFor(player, now, next) {
    const radius = MAGNET_RADIUS[activeLevel(player, "magnet")] ?? 0;
    if (radius <= 0 || inDuel(player) || !alive(player)) return 0;
    const dimension = player.dimension;
    let pulled = 0;
    for (const item of dimension.getEntities({ type: "minecraft:item", location: player.location, maxDistance: radius })) {
        const first = next.get(item.id) ?? seen.get(item.id) ?? now;
        next.set(item.id, first);
        if (now - first < MIN_AGE_TICKS) continue;
        if (closeTo(item.location, player.location)) continue; // already at their feet (full inventory)
        if (!canBuild(player, dimension, floorVec(item.location))) continue;
        try {
            item.teleport(player.location);
            pulled++;
        } catch (e) {
            warnThrottled("perkshop.magnet.pull", e);
        }
    }
    return pulled;
}

export function magnetSweep(now = system.currentTick) {
    const next = new Map();
    for (const player of world.getAllPlayers()) {
        try {
            pullFor(player, now, next);
        } catch (e) {
            warnThrottled("perkshop.magnet", e);
        }
    }
    seen = next; // an item no magnet can see any more starts from zero if it comes back into range
}

export function startMagnet() {
    every(MAGNET_TICKS, "perkshop.magnet", () => magnetSweep());
}

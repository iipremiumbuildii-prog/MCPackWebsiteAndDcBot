// world/retired.js - hands back what the removed Backpacks and Graves were holding. The owner had
// both taken out on 2026-09-22, a day after they shipped (with Launchpads, the warp details, and
// then /feed /repair /smelt /near /back /rtp and homes - "there are plots, nothing to explore"),
// so a world may still hold their data. Leftover homes and /back spots are just unused player data.
// Nothing that held ITEMS is thrown away unseen:
//   - backpack items go back into the owner's inventory (overflow at their feet) when they join;
//   - each stored grave drops its items where it stood once that spot is loaded, and its floating
//     label (an sg:hologram tagged sggrave:<id>) is removed.
// Records are cleared BEFORE the items are handed out - the lose-never-duplicate order the removed
// features used themselves. Launchpads held no items and left no entities, so nothing is needed.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { info } from "../core/ui.js";
import { buildItem } from "./kits.js";

// --- backpacks: player dynamic properties "sg:bp" (chunk count) + "sg:bp#<i>" (JSON text chunks)

const BP_KEY = "sg:bp";

// The stored item snapshots, with the properties already cleared; [] when there is no backpack. A
// backpack that cannot be read is left exactly as it is (and logged) rather than cleared.
export function takeBackpack(player) {
    const head = player.getDynamicProperty(BP_KEY);
    if (typeof head !== "number") return [];
    let text = "";
    for (let i = 0; i < head; i++) {
        const part = player.getDynamicProperty(`${BP_KEY}#${i}`);
        if (typeof part === "string") text += part;
    }
    let items;
    try {
        const parsed = JSON.parse(text);
        items = Array.isArray(parsed?.items) ? parsed.items : [];
    } catch (e) {
        warnThrottled("perks.retired.backpack", `${player.name}'s old backpack could not be read, left untouched: ${e}`);
        return [];
    }
    for (let i = 0; i < head; i++) player.setDynamicProperty(`${BP_KEY}#${i}`, undefined);
    player.setDynamicProperty(BP_KEY, undefined);
    return items;
}

function giveOrDrop(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

export function returnBackpack(player) {
    let count = 0;
    for (const snap of takeBackpack(player)) {
        const stack = buildItem(snap);
        if (!stack) continue;
        try {
            giveOrDrop(player, stack);
            count += stack.amount;
        } catch (e) {
            warnThrottled("perks.retired.backpack.give", e);
        }
    }
    if (count) info(player, `Backpacks were removed from this server. The §f${count}§7 item(s) in yours are back in your inventory.`);
    return count;
}

world.afterEvents.playerSpawn.subscribe(
    safe("perks.retired.spawn", (ev) => {
        if (ev.initialSpawn) returnBackpack(ev.player);
    }),
);

// --- graves: world Store "graves" = { list: [{ id, dim, pos, items }] } --------------------------

const graves = new Store("graves", () => ({ list: [] }));

// The live list of graves still waiting to drop (tests seed it; nothing else adds to it).
export function oldGraveList() {
    return graves.data.list;
}

function loaded(dimension, pos) {
    try {
        return !!dimension.getBlock(pos);
    } catch {
        return false; // unloaded chunk
    }
}

export function dropOldGraves() {
    const list = graves.data.list;
    if (!Array.isArray(list) || !list.length) return 0;
    let dropped = 0;
    for (const grave of [...list]) {
        let dimension;
        try {
            dimension = world.getDimension(grave.dim);
        } catch {
            continue;
        }
        if (!grave.pos || !loaded(dimension, grave.pos)) continue; // tried again later
        list.splice(list.indexOf(grave), 1);
        graves.flush();
        try {
            for (const e of dimension.getEntities({ type: "sg:hologram", tags: [`sggrave:${grave.id}`] })) e.remove();
        } catch (e) {
            warnThrottled("perks.retired.grave.label", e);
        }
        for (const snap of grave.items ?? []) {
            const stack = buildItem(snap);
            if (!stack) continue;
            try {
                dimension.spawnItem(stack, grave.pos);
            } catch (e) {
                warnThrottled("perks.retired.grave.drop", e);
            }
        }
        dropped++;
    }
    return dropped;
}

export function initRetired() {
    for (const player of world.getAllPlayers()) {
        try {
            returnBackpack(player); // a script reload fires no playerSpawn
        } catch (e) {
            warnThrottled("perks.retired.init", e);
        }
    }
    every(100, "perks.retired.graves", dropOldGraves);
}

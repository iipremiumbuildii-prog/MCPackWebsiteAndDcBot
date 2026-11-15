// perkshop/keepinv.js - Keep Inventory. When an owner dies, the item entities the game just dropped
// around the death point are swept up (the same 1/2/4/8-tick sweep pvp/inv.js uses) and handed back
// on respawn, overflow at their feet. Not in a duel (pvp/inv.js returns duel gear itself) and never
// for the anti combat-log drop (that happens on leave, not death). Anything else that ever sweeps
// a death's drops must ask keepsInventory() first, so the two never compete for the drops.
//
// "Only NEW items": items lying around before the death - somebody else's drops, a gen's output -
// must not be taken. A snapshot taken in the death's own tick could already contain the death's
// drops (the game spawns them before the after-event reaches a script), so every owner's
// surroundings are scanned every few ticks and the death uses a scan at least two ticks OLDER than
// the event, which cannot contain them.
//
// Never lose, never duplicate: an entity is removed BEFORE its stack is kept (a stack whose entity
// could not be removed stays on the ground). The kept stacks are real ItemStacks in memory; a JSON
// copy goes into the player's own dynamic properties as a crash fallback and is deleted the moment
// the real stacks are handed back (same trade-off, same shape as pvp/inv.js).
import { EquipmentSlot, system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { err, ok } from "../core/ui.js";
import { buildItem, snapshotItem } from "../world/kits.js";
import { keepsInventory } from "./perks.js";

const SCAN_TICKS = 4;
const SCAN_RADIUS = 16;
const SCANS_KEPT = 3;
const SWEEPS = [1, 2, 4, 8]; // ticks after the death, like pvp/inv.js
const SWEEP_RADIUS = 6;
const FALLBACK_KEY = "perkkeep";

const scans = new Map(); // player.id -> [{ tick, ids: Set }] oldest first
const held = new Map(); // player.id -> { items: ItemStack[], left: sweeps still to run, respawned }

// --- background scan ----------------------------------------------------------------------------

function scan() {
    const tick = system.currentTick;
    const live = new Set();
    for (const player of world.getAllPlayers()) {
        if (!keepsInventory(player)) continue;
        live.add(player.id);
        try {
            const ids = new Set();
            for (const e of player.dimension.getEntities({ type: "minecraft:item", location: player.location, maxDistance: SCAN_RADIUS })) {
                ids.add(e.id);
            }
            const list = scans.get(player.id) ?? [];
            list.push({ tick, ids });
            while (list.length > SCANS_KEPT) list.shift();
            scans.set(player.id, list);
        } catch (e) {
            warnThrottled("perkshop.keepinv.scan", e);
        }
    }
    for (const id of scans.keys()) if (!live.has(id)) scans.delete(id);
}

// The newest scan taken at least two ticks before `tick`.
function seenBefore(playerId, tick) {
    const list = scans.get(playerId) ?? [];
    for (let i = list.length - 1; i >= 0; i--) if (list[i].tick <= tick - 2) return list[i].ids;
    return undefined;
}

export function startKeepInventory() {
    every(SCAN_TICKS, "perkshop.keepinv.scan", scan);
}

// --- giving back ----------------------------------------------------------------------------------

const WEAR = [
    { re: /(_helmet|_skull|_head)$/, slot: EquipmentSlot.Head },
    { re: /(_chestplate|elytra)$/, slot: EquipmentSlot.Chest },
    { re: /_leggings$/, slot: EquipmentSlot.Legs },
    { re: /_boots$/, slot: EquipmentSlot.Feet },
];

// Armour goes back on if that slot is empty; everything else into the inventory, overflow at the feet.
function giveBack(player, stack) {
    try {
        const slot = WEAR.find((w) => w.re.test(stack.typeId))?.slot;
        const equip = slot ? player.getComponent("minecraft:equippable") : undefined;
        if (equip && !equip.getEquipment(slot) && equip.setEquipment(slot, stack)) return;
        const left = player.getComponent("minecraft:inventory")?.container?.addItem(stack) ?? stack;
        if (left) player.dimension.spawnItem(left, player.location);
    } catch (e) {
        warnThrottled("perkshop.keepinv.give", e);
        try {
            player.dimension.spawnItem(stack, player.location);
        } catch {
            // the inventory and the world both refused it; the warning above is the failure signal
        }
    }
}

function writeFallback(player, items) {
    try {
        setPlayerData(player, FALLBACK_KEY, items.length ? items.map(snapshotItem).filter(Boolean) : undefined);
    } catch (e) {
        warnThrottled("perkshop.keepinv.fallback", e); // the live copy still holds everything
    }
}

function onlinePlayer(id) {
    return world.getAllPlayers().find((p) => p.id === id);
}

// Hand over everything collected so far. Called on respawn, and by each later sweep once the player
// is already back on their feet (an instant-respawn world can beat the last sweep).
function deliver(playerId) {
    const rec = held.get(playerId);
    const player = onlinePlayer(playerId);
    if (!rec || !player) return;
    const items = rec.items;
    rec.items = [];
    if (rec.left <= 0) held.delete(playerId);
    writeFallback(player, []); // cleared before the give: a crash now can only lose, never double
    for (const stack of items) giveBack(player, stack);
    rec.given += items.length;
    if (rec.left <= 0 && rec.given > 0) ok(player, `Keep Inventory: your items are back (${rec.given} stacks).`);
}

// --- the death ------------------------------------------------------------------------------------

function sweep(playerId, rec, dimension, point, seen) {
    let found = 0;
    try {
        for (const entity of dimension.getEntities({ type: "minecraft:item", location: point, maxDistance: SWEEP_RADIUS })) {
            if (seen.has(entity.id)) continue;
            seen.add(entity.id);
            const stack = entity.getComponent("minecraft:item")?.itemStack;
            if (!stack) continue;
            try {
                entity.remove();
            } catch (e) {
                warnThrottled("perkshop.keepinv.remove", e);
                continue; // could not take it off the ground - leave it rather than risk a duplicate
            }
            rec.items.push(stack);
            found++;
        }
    } catch (e) {
        warnThrottled("perkshop.keepinv.sweep", e);
    }
    rec.left--;
    const player = onlinePlayer(playerId);
    if (rec.respawned) return deliver(playerId);
    if (found && player) writeFallback(player, rec.items);
}

// Called for a dying player that keepsInventory() said yes to.
export function keepOnDeath(player) {
    const seen = new Set(seenBefore(player.id, system.currentTick) ?? []);
    const rec = held.get(player.id) ?? { items: [], left: 0, respawned: false, given: 0 };
    rec.left += SWEEPS.length;
    rec.respawned = false;
    held.set(player.id, rec);
    const dimension = player.dimension;
    const point = { ...player.location };
    const id = player.id;
    for (const delay of SWEEPS) system.runTimeout(() => sweep(id, rec, dimension, point, seen), delay);
}

export function heldKeepCount(playerId) {
    return held.get(playerId)?.items.length ?? 0;
}

/** /reset (perkshop/reset.js): items held back from a death, and the crash snapshot of them. */
export function forgetKeptItems(player) {
    held.delete(player.id);
    scans.delete(player.id);
    setPlayerData(player, FALLBACK_KEY, undefined);
}

world.afterEvents.entityDie.subscribe(
    safe("perkshop.keepinv.die", (ev) => {
        const victim = ev.deadEntity;
        if (victim?.typeId !== "minecraft:player") return;
        if (!keepsInventory(victim)) return;
        keepOnDeath(victim);
    }),
);

world.afterEvents.playerSpawn.subscribe(
    safe("perkshop.keepinv.spawn", (ev) => {
        const player = ev.player;
        const rec = held.get(player.id);
        if (rec) {
            rec.respawned = true;
            deliver(player.id);
            return;
        }
        if (!ev.initialSpawn) return;
        // No live record but a fallback: the server restarted between a death and the respawn.
        const snap = getPlayerData(player, FALLBACK_KEY, undefined);
        if (!Array.isArray(snap) || !snap.length) return;
        writeFallback(player, []);
        for (const entry of snap) {
            const stack = buildItem(entry);
            if (stack) giveBack(player, stack);
        }
        err(player, "The server restarted before you respawned - your kept items are back, minus their damage bars.");
    }),
);

// world/combatlog.js — anti combat-log. Quitting while the combat tag is running drops everything
// you carry where you stood, scores the fight as a kill for whoever tagged you, and tells the
// server. Controlled by settings().antiClog: "night" (default) | "always" | "off".
//
// world.beforeEvents.playerLeave hands us a LIVE player but is read-only: that is the only moment
// the inventory can be read (a tick later the player object is gone), and it is the one moment we
// cannot change it. The player's save keeps whatever was in it. So the work is split into three
// steps that can never leave items in two places at once:
//   1. before event  — copy, by value, every non-empty stack with its slot, plus who tagged them.
//   2. next tick     — spawn those stacks, then write ONE record of exactly which slots were
//                      actually dropped and flush it to disk immediately.
//   3. next join     — clear exactly those slots, delete the record, flush, and explain.
// Nothing can change an offline player's inventory, so the slots wiped in step 3 still hold
// exactly the stacks spawned in step 2. If step 2 never runs (the server is closing) nothing is
// dropped and nothing is recorded — the player keeps everything, which is the right answer for a
// shutdown rather than a combat log.
import { EquipmentSlot, GameMode, system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { safe, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { settings } from "../core/settings.js";
import { err } from "../core/ui.js";
import { applyDeathLoss, combatTagger, inCombat, isNight, ruleActive, scoreDeath, scoreKill } from "./combat.js";
// Runtime-only calls across the world <-> pvp import cycle, exactly like warps.js does.
import { inDuel } from "../pvp/duels.js";
import { payBounty } from "../pvp/bounties.js";

// Mainhand is deliberately absent: it is the selected hotbar slot, already covered by the container.
const EQUIP_SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];

// The pack's own tools are UI, not loot. sg:menu in particular is handed out ONCE per player
// (menus.js remembers with a dynamic property), so dropping it means that player never gets another
// one, and an admin panel on the floor is a thing for someone else to pick up. Leave them alone.
function isPackTool(typeId) {
    return typeof typeId === "string" && typeId.startsWith("sg:") && !typeId.startsWith("sg:gen_");
}

// { [playerId]: { name, slots: [container indices], equip: [slot names], at, killerName, night } }
const store = new Store("combatlog", () => ({}));

let shuttingDown = false;
system.beforeEvents.shutdown.subscribe(() => {
    shuttingDown = true;
});

// The record waiting for this player's next join, if any (used by the tests and the HUD).
export function pendingDrop(playerId) {
    return store.data[playerId];
}

function containerOf(player) {
    return player.getComponent("minecraft:inventory")?.container;
}

function equippableOf(player) {
    return player.getComponent("minecraft:equippable");
}

// Read-only phase: Container.getItem and EntityEquippableComponent.getEquipment are both readable
// in a before event (neither is /*NO-READONLY*/ in the 2.1.0 typings). Every stack is cloned so
// what we hold is a value, not a live view of a slot that is about to disappear.
function capture(player) {
    const out = [];
    const container = containerOf(player);
    if (container) {
        for (let i = 0; i < container.size; i++) {
            const item = container.getItem(i);
            if (item && !isPackTool(item.typeId)) out.push({ slot: i, stack: item.clone(), id: item.typeId });
        }
    }
    const equippable = equippableOf(player);
    if (equippable) {
        try {
            for (const slot of EQUIP_SLOTS) {
                const item = equippable.getEquipment(slot);
                if (item) out.push({ equip: slot, stack: item.clone() });
            }
        } catch (e) {
            // If a future build makes getEquipment read-only-hostile, dropping the container alone
            // is still correct (nothing is recorded that was not spawned). Lose the armour rather
            // than the whole drop, and say so in the log.
            warnThrottled("combatlog.capture.equipment", e);
        }
    }
    return out;
}

world.beforeEvents.playerLeave.subscribe(
    safe("combatlog.leave", (ev) => {
        const player = ev.player;
        if (shuttingDown) return; // a server close is not a combat log
        if (!ruleActive(settings().antiClog)) return; // off, or daytime while the mode is "night"
        if (!inCombat(player)) return;
        // A duel already treats leaving as a forfeit and may have swapped the inventory for a kit;
        // touching it here would corrupt the restore pvp/duels.js is about to do.
        if (inDuel(player)) return;
        if (isAdmin(player) && player.getGameMode() === GameMode.Creative) return;

        const stacks = capture(player);
        if (!stacks.length) return;
        const job = {
            id: player.id,
            name: player.name,
            dimension: player.dimension,
            location: { ...player.location },
            tagger: combatTagger(player.id),
            night: isNight(),
            stacks,
        };
        system.run(() => dropAndRecord(job));
    }),
);

function dropAndRecord(job) {
    if (shuttingDown) return;
    const slots = [];
    const ids = [];
    const equip = [];
    for (const entry of job.stacks) {
        try {
            job.dimension.spawnItem(entry.stack, job.location);
        } catch (e) {
            warnThrottled("combatlog.spawnItem", e);
            // Nothing landed at all (the chunk is gone): drop nothing rather than half a kit, and
            // leave the player's inventory exactly as it is.
            if (!slots.length && !equip.length) return;
            continue;
        }
        if (entry.equip) {
            equip.push(entry.equip);
        } else {
            slots.push(entry.slot);
            ids.push(entry.id);
        }
    }
    store.data[job.id] = {
        name: job.name,
        slots,
        // What was in each of those slots. The rejoin wipe below only empties a slot that still
        // holds the same kind of item, so a join handler that got there first (a starter kit, the
        // menu item, a duel restore) cannot have what it gave destroyed by this.
        ids,
        equip,
        at: Date.now(),
        killerName: job.tagger?.name,
        night: job.night,
    };
    // Flush now, not on the usual debounce: a crash between the drop and the write would leave the
    // items on the ground AND in the player's save.
    store.flush();

    const tagger = job.tagger ? world.getAllPlayers().find((p) => p.id === job.tagger.id) : undefined;
    const credited = !!tagger && !inDuel(tagger);
    if (credited) scoreKill(tagger, job.id);
    const credit = job.tagger?.name ? ` §7Kill credited to §c${job.tagger.name}§7.` : "";
    world.sendMessage(`§c${job.name} §7combat logged and dropped their items.${credit}`);
    // Quitting must not be a way to keep the price on your head. The tagger claims it exactly like
    // a real kill would (pvp/bounties.js owns every rule); an offline tagger claims nothing, so the
    // bounty simply stays up for whoever finishes the job later. Paid once: the leaver never fires
    // entityDie, and the record their rejoin consumes never comes back through here.
    if (credited) payBounty(tagger, job.id, job.name);
}

function clearRecorded(player, record) {
    const container = containerOf(player);
    const slots = record.slots ?? [];
    const ids = record.ids ?? [];
    slots.forEach((i, n) => {
        try {
            // No recorded id (a record written before this check existed) means clear it as before.
            const expected = ids[n];
            if (expected !== undefined && container?.getItem(i)?.typeId !== expected) return;
            container?.setItem(i, undefined);
        } catch (e) {
            warnThrottled("combatlog.clearSlot", e);
        }
    });
    const equippable = equippableOf(player);
    for (const slot of record.equip ?? []) {
        try {
            equippable?.setEquipment(slot, undefined);
        } catch (e) {
            warnThrottled("combatlog.clearEquipment", e);
        }
    }
}

// This is NOT guaranteed to be the first playerSpawn handler in the pack: world/combat.js imports
// pvp/duels.js, which imports world/kits.js, so the starter-kit handler is registered before this
// file is even evaluated. That is why clearRecorded() checks what is actually in each slot instead
// of trusting the index alone - whatever another handler gave the player survives.
world.afterEvents.playerSpawn.subscribe(
    safe("combatlog.rejoin", (ev) => {
        if (!ev.initialSpawn) return;
        const player = ev.player;
        const record = store.data[player.id];
        if (!record) return;

        clearRecorded(player, record);
        delete store.data[player.id];
        store.flush();

        // The death the leaver dodged. It is scored here rather than at logout because stats live
        // in the player's own dynamic properties, which only exist while they are online.
        scoreDeath(player);
        const lost = applyDeathLoss(player);

        const when = record.night ? "during a fight at night" : "during a fight";
        const by = record.killerName ? ` §c${record.killerName}§7 was credited with the kill.` : "";
        const fine = lost > 0 ? ` §7You also lost §f${lost}§7 from your balance.` : "";
        err(player, `You left ${when} — your items were dropped where you stood.${by}${fine}`);
    }),
);

// perks/graves.js — on death (not a duel, not the anti combat-log drop - that path never fires
// entityDie at all, it fires on leave), the items the game just dropped are swept up into a grave:
// a record plus a floating label on our OWN sg:hologram entity, tagged sggrave:<id> so we manage it
// ourselves (another builder is rewriting world/holograms.js).
//
// Never lose or duplicate: a grave record is deleted (and flushed to disk immediately) BEFORE its
// items are handed out or dropped, never after. The tiny window that leaves - a crash between the
// flush and the give - can only ever lose items, never double them; the alternative order can
// double them, which is worse. See pvp/inv.js for the same trade-off made the same way.
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { Store } from "../core/db.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { err, flow, menu, modal, ok } from "../core/ui.js";
import { DIM_IDS, duration, parseAmount } from "../core/util.js";
import { requestTeleport } from "../world/warps.js";
import { buildItem, snapshotItem } from "../world/kits.js";
// pvp/duels.js is documented cross-module API (SPEC): inDuel(player).
import { inDuel } from "../pvp/duels.js";
// perkshop/perks.js's Keep Inventory perk sweeps a death's drops itself when it applies; asking the
// same keepsInventory() here means the two features can never both grab a death's items. It already
// returns false for a duel death and wraps its own body in try/catch, so no extra guarding is needed.
import { keepsInventory } from "../perkshop/perks.js";

const ENTITY_ID = "sg:hologram";
const TAG_PREFIX = "sggrave:";
const SWEEP_DELAYS = [1, 2, 4, 8]; // same shape as pvp/inv.js's DROP_SWEEPS
const SWEEP_RADIUS = 5;
const PICKUP_RADIUS = 1.6; // "walks into" the grave
let nextId = 1;

const store = new Store("graves", () => ({ list: [] }));
const cfgStore = new Store("graves_cfg", () => ({ enabled: true, expirySeconds: 600, expiryAction: "public" }));

function list() {
    return store.data.list;
}

export function listGravesOf(playerId) {
    return list().filter((g) => g.ownerId === playerId);
}

// ---------------------------------------------------------------------------------------------
// Death -> sweep -> grave record
//
// "Only NEW item entities" cannot be read by snapshotting ids the instant entityDie fires: the
// game may already have spawned the death's own drops by the time an after-event reaches a script
// (the same way a broken block is already gone by playerBreakBlock's after-event). Even a scan on
// its own periodic tick is not safe by itself - that tick could BE the death's tick, running after
// the drops exist but before entityDie reaches this script - so the last few scans are kept with
// the tick each was taken, and a death uses the newest one still at least 2 ticks older than it,
// which cannot contain that death's drops. Same fix perkshop/keepinv.js uses for the same race.
// ---------------------------------------------------------------------------------------------

const SCAN_TICKS = 4;
const SCANS_KEPT = 3;
const scans = []; // [{ tick, ids }], oldest first

every(SCAN_TICKS, "perks.graves.scan", () => {
    const ids = new Set();
    for (const dimId of DIM_IDS) {
        try {
            for (const e of world.getDimension(dimId).getEntities({ type: "minecraft:item" })) ids.add(e.id);
        } catch (e) {
            warnThrottled("perks.graves.scan", e);
        }
    }
    scans.push({ tick: system.currentTick, ids });
    while (scans.length > SCANS_KEPT) scans.shift();
});

// The newest scan taken at least two ticks before `tick`; an empty set before the first scan has
// run yet (a death in the opening seconds of the world) rather than nothing to compare against.
function knownBefore(tick) {
    for (let i = scans.length - 1; i >= 0; i--) if (scans[i].tick <= tick - 2) return scans[i].ids;
    return new Set();
}

function sweepOnce(dimension, point, seen, collected) {
    let entities;
    try {
        entities = dimension.getEntities({ type: "minecraft:item", location: point, maxDistance: SWEEP_RADIUS });
    } catch (e) {
        warnThrottled("perks.graves.sweep", e);
        return;
    }
    for (const entity of entities) {
        if (seen.has(entity.id)) continue;
        const stack = entity.getComponent("minecraft:item")?.itemStack;
        if (!stack) continue;
        try {
            entity.remove();
        } catch (e) {
            warnThrottled("perks.graves.remove", e);
            continue; // could not remove it - leave it on the ground rather than risk a duplicate
        }
        seen.add(entity.id);
        collected.push(snapshotItem(stack));
    }
}

function finishGrave(ownerId, ownerName, dimId, pos, items) {
    if (!items.length) return; // an empty-handed death (keepInventory on, or nothing dropped) leaves no clutter
    // The counter restarts at 1 on every script reload while saved graves keep their ids, so the
    // clock is part of the id: a reused "g1" would share its label entity tag with an older grave.
    const grave = { id: `g${Date.now().toString(36)}${nextId++}`, ownerId, ownerName, dim: dimId, pos: { ...pos }, items, createdAt: Date.now(), expiresAt: Date.now() + cfgStore.data.expirySeconds * 1000 };
    list().push(grave);
    store.save();
    const owner = world.getAllPlayers().find((p) => p.id === ownerId);
    if (owner) ok(owner, `A grave was made where you died. §7Walk into it, or use §f/graves§7.`);
}

world.afterEvents.entityDie.subscribe(
    safe("perks.graves.die", (ev) => {
        const victim = ev.deadEntity;
        if (victim?.typeId !== "minecraft:player") return;
        if (!cfgStore.data.enabled) return;
        if (inDuel(victim)) return; // pvp/duels.js already returns their gear on respawn
        if (keepsInventory(victim)) return; // perkshop/keepinv.js is collecting these drops instead
        const dimension = victim.dimension;
        const point = { ...victim.location };
        const dimId = dimension.id;
        const ownerId = victim.id;
        const ownerName = victim.name;
        const seen = new Set(knownBefore(system.currentTick));
        const collected = [];
        SWEEP_DELAYS.forEach((delay, i) => {
            system.runTimeout(() => {
                sweepOnce(dimension, point, seen, collected);
                if (i === SWEEP_DELAYS.length - 1) finishGrave(ownerId, ownerName, dimId, point, collected);
            }, delay);
        });
    }),
);

// ---------------------------------------------------------------------------------------------
// Entity (our own sg:hologram, tagged sggrave:<id> - never touch world/holograms.js's own entities)
// ---------------------------------------------------------------------------------------------

function findEntity(dim, id) {
    return dim.getEntities({ type: ENTITY_ID, tags: [TAG_PREFIX + id] })[0];
}

function labelFor(grave) {
    const left = Math.max(0, Math.round((grave.expiresAt - Date.now()) / 1000));
    const status = left > 0 ? duration(left) : cfgStore.data.expiryAction === "public" ? "§aopen to everyone" : "§7closing...";
    return `§c${grave.ownerName}'s grave §7- ${status}`;
}

function syncEntity(grave) {
    let dim;
    try {
        dim = world.getDimension(grave.dim);
    } catch (e) {
        warnThrottled("perks.graves.dim", e);
        return;
    }
    const text = labelFor(grave);
    let ent = findEntity(dim, grave.id);
    if (!ent) {
        try {
            ent = dim.spawnEntity(ENTITY_ID, grave.pos);
            ent.addTag(TAG_PREFIX + grave.id);
        } catch (e) {
            warnThrottled("perks.graves.spawn", e); // chunk likely not loaded - tried again next tick
            return;
        }
    }
    if (ent.nameTag !== text) {
        try {
            ent.nameTag = text;
        } catch (e) {
            warnThrottled("perks.graves.nametag", e);
        }
    }
}

function despawnEntity(grave) {
    let dim;
    try {
        dim = world.getDimension(grave.dim);
    } catch {
        return;
    }
    for (const ent of dim.getEntities({ type: ENTITY_ID, tags: [TAG_PREFIX + grave.id] })) {
        try {
            ent.remove();
        } catch (e) {
            warnThrottled("perks.graves.despawn", e);
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Claiming (owner any time, everyone once expired-and-public), and expiry drop.
// ---------------------------------------------------------------------------------------------

function giveOrDrop(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

function removeGrave(grave) {
    const i = list().indexOf(grave);
    if (i >= 0) list().splice(i, 1);
    store.flush(); // immediate - see the file header on why this happens before items move
    despawnEntity(grave);
}

function canClaim(player, grave) {
    if (player.id === grave.ownerId) return true;
    return Date.now() >= grave.expiresAt && cfgStore.data.expiryAction === "public";
}

function claimGrave(player, grave) {
    removeGrave(grave);
    for (const snap of grave.items) {
        const stack = buildItem(snap);
        if (stack) giveOrDrop(player, stack);
    }
    ok(player, player.id === grave.ownerId ? "You recovered your grave." : `You looted ${grave.ownerName}'s grave.`);
}

function dropGrave(grave) {
    removeGrave(grave);
    let dim;
    try {
        dim = world.getDimension(grave.dim);
    } catch (e) {
        warnThrottled("perks.graves.dropdim", e);
        return;
    }
    for (const snap of grave.items) {
        const stack = buildItem(snap);
        if (!stack) continue;
        try {
            dim.spawnItem(stack, grave.pos);
        } catch (e) {
            warnThrottled("perks.graves.drop", e);
        }
    }
}

every(20, "perks.graves.tick", () => {
    if (!list().length) return;
    const now = Date.now();
    for (const grave of [...list()]) {
        if (now >= grave.expiresAt && cfgStore.data.expiryAction === "drop") {
            dropGrave(grave);
            continue;
        }
        let claimedBy;
        for (const player of world.getAllPlayers()) {
            if (player.dimension.id !== grave.dim) continue;
            const d = player.location;
            const dist = Math.hypot(d.x - grave.pos.x, d.y - grave.pos.y, d.z - grave.pos.z);
            if (dist > PICKUP_RADIUS) continue;
            if (!canClaim(player, grave)) continue;
            claimedBy = player;
            break;
        }
        if (claimedBy) {
            claimGrave(claimedBy, grave);
            continue;
        }
        syncEntity(grave);
    }
});

world.afterEvents.playerInteractWithEntity.subscribe(
    safe("perks.graves.interact", (ev) => {
        const tag = ev.target?.getTags?.().find((t) => t.startsWith(TAG_PREFIX));
        if (!tag) return;
        const grave = list().find((g) => TAG_PREFIX + g.id === tag);
        if (!grave || !canClaim(ev.player, grave)) return;
        claimGrave(ev.player, grave);
    }),
);

// ---------------------------------------------------------------------------------------------
// /graves and the admin screen
// ---------------------------------------------------------------------------------------------

export function openGravesMenu(player, back) {
    const mine = listGravesOf(player.id);
    return menu(player, {
        title: "My Graves",
        body: mine.length ? "§7Tap one to teleport to it." : "§7You have no graves waiting.",
        buttons: mine.map((g) => {
            const left = Math.max(0, Math.round((g.expiresAt - Date.now()) / 1000));
            return {
                text: `§c${g.dim.replace("minecraft:", "")} §7- ${left > 0 ? duration(left) : "expired"}`,
                run: () => requestTeleport(player, { dim: g.dim, pos: g.pos, rot: { x: 0, y: 0 } }, "your grave"),
            };
        }),
        back,
    });
}

export const gravesPlayerMenu = { text: "My Graves", icon: "textures/ui/dead", group: "base", open: openGravesMenu };

command({ name: "graves", description: "List your graves" }, (ctx) => flow(ctx.player, (p) => openGravesMenu(p)));

export async function openGravesAdmin(player, back) {
    const cfg = cfgStore.data;
    const res = await modal(player, {
        title: "Graves",
        fields: [
            { key: "enabled", type: "toggle", label: "Enabled\n§7On by default - meant for worlds with keepInventory off.", value: cfg.enabled },
            { key: "expirySeconds", type: "text", label: "Owner-only minutes before it opens up", value: String(Math.round(cfg.expirySeconds / 60)) },
            { key: "expiryAction", type: "dropdown", label: "After that", options: ["Open to everyone", "Drop the items on the ground"], value: cfg.expiryAction === "drop" ? 1 : 0 },
        ],
    });
    if (!res) return back();
    const minutes = parseAmount(res.expirySeconds);
    if (!Number.isFinite(minutes) || minutes < 0) return err(player, "Minutes must be a number.");
    cfg.enabled = !!res.enabled;
    cfg.expirySeconds = Math.max(0, Math.round(minutes * 60));
    cfg.expiryAction = res.expiryAction === 1 ? "drop" : "public";
    cfgStore.save();
    ok(player, "Grave settings saved.");
    return back();
}

export const gravesAdminMenu = { text: "Graves", icon: "textures/ui/dead", open: openGravesAdmin };

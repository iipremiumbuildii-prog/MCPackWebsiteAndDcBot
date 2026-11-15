// staff/invsee_chest.js - /invsee <player> as a REAL chest screen (the owner: "make it a gui or a chest
// that I can see and I want to be able to take stuff out like a normal gui"). The form grid in
// staff/inv.js stays for moderators and as "/invsee <player> list".
//
// No script API or command opens a container screen for a player. What the game does open is an
// entity's inventory when a player taps / right-clicks it. So the viewer is an invisible entity
// (sg:invsee_view: a 27-slot private inventory, no collision) spawned on the admin's line of sight and
// kept there every tick until it is opened (OPEN_WAIT); one tap opens the game's own chest screen.
// Only that admin may open it: everyone else's tap is cancelled, and if anyone else still gets in, the
// viewer is removed, which closes every screen on it.
//
// The viewer only ever holds copies: staff/invsee_sync.js keeps it and the player's real slots in step
// every tick (the rules are there), staff/invsee_slots.js has the slot map. Filler, labels and buttons
// are the viewer's own items; any that escape are removed from the admin's cursor and inventory, from
// anyone's inventory and from the ground.
//
// Every way a session ends removes the viewer without dropping anything (Entity.remove() drops no
// loot, the container is emptied first): the admin closes it, walks over MAX_DIST away, changes
// dimension, dies or leaves; the player leaves (the admin's last unsynced move is undone, so nothing is
// copied); OPEN_WAIT / MAX_TICKS; the viewer removed by something else. If the viewer unloads or is
// removed before the next tick can read it (the admin logs out and its chunk goes), the last sync reads
// what it held just before (entityRemove), so a take made right before logging out is not left as a copy.
// A viewer no live session owns (a crash, /reload, a structure copy) is emptied and removed on the first
// tick and every SWEEP_EVERY.
import { GameMode, system, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { ok } from "../core/ui.js";
import { DIM_IDS } from "../core/util.js";
import { onlineById } from "./config.js";
import { isInvseeItem, UI_ITEM_IDS, VIEW_TAG, VIEW_TYPE } from "./invsee_ids.js";
import { cleanDrop, stripCopies } from "./invsee_marks.js";
import { enderOf, PAGES, removeDroppedUi, removeIfUiDrop, stripUi, VIEW_SIZE } from "./invsee_slots.js";
import { paint, sync, viewContainer } from "./invsee_sync.js";
import { protectionError } from "./players.js";

export const OPEN_WAIT = 600; // ticks to open the viewer once it is placed (30 s)
export const MAX_TICKS = 12000; // a session ends after 10 minutes whatever happens
export const MAX_DIST = 6; // blocks between the admin and the viewer
export const SWEEP_EVERY = 100; // ticks between two looks for leftover viewers
const FOLLOW = 1.6; // blocks in front of the eyes while it waits to be opened
const HALF = 0.45; // half the viewer's collision box (0.9): its centre sits on the line of sight
const PROMPT_EVERY = 20;
const INVENTORY = "Inventory"; // PlayerInventoryType.Inventory (the enum's string value)

const sessions = new Map(); // admin id -> session
const byView = new Map(); // viewer entity id -> session

/** The live session of this admin (for tests), if any. */
export function sessionOf(adminId) {
    return sessions.get(adminId);
}

function sessionOfTarget(targetId) {
    for (const s of sessions.values()) if (s.targetId === targetId) return s;
    return undefined;
}

/** Where the viewer waits: on the line of sight, short of the first block in it. */
export function eyePoint(player) {
    const head = player.getHeadLocation();
    const dir = player.getViewDirection();
    let d = FOLLOW;
    try {
        const block = player.getBlockFromViewDirection({ maxDistance: 3 })?.block;
        if (block) {
            const c = block.location;
            const far = Math.hypot(c.x + 0.5 - head.x, c.y + 0.5 - head.y, c.z + 0.5 - head.z);
            d = Math.min(d, Math.max(0.35, far - 1)); // the box's near side stays in front of the block's face
        }
    } catch {
        // nothing in view
    }
    return { x: head.x + dir.x * d, y: head.y + dir.y * d - HALF, z: head.z + dir.z * d };
}

// The model is empty, but the game still draws a ground shadow the width of the collision box - in front
// of a vanished admin, too. An invisible mob casts none and can still be tapped.
function hide(view) {
    try {
        view.addEffect("invisibility", OPEN_WAIT + MAX_TICKS + 200, { amplifier: 0, showParticles: false });
    } catch (e) {
        warnThrottled("invsee.hide", e);
    }
}

function discard(view) {
    try {
        view.getComponent("minecraft:inventory")?.container?.clearAll();
    } catch (e) {
        warnThrottled("invsee.clear", e);
    }
    try {
        view.remove();
    } catch (e) {
        warnThrottled("invsee.remove", e);
    }
}

const BYE = {
    far: () => "Inventory view closed: you moved away from it.",
    target: (s) => `Inventory view closed: ${s.targetName} left the game. Nothing was copied.`,
    dead: () => "Inventory view closed: you died.",
    unopened: (s) => `Inventory view timed out - /invsee ${s.targetName} to try again.`,
    timeout: () => "Inventory view closed after 10 minutes.",
    gone: () => "Inventory view closed (the viewer was removed).",
    intruder: () => "Inventory view closed: someone else tried to open it.",
};

// Viewer items off the admin, and the copy mark off anything they took (staff/invsee_marks.js).
function tidy(admin) {
    stripUi(admin);
    stripCopies(admin);
}

/** End a session: a last sync, then the viewer is emptied and removed (nothing drops). */
export function endSession(s, why) {
    if (sessions.get(s.adminId) !== s) return;
    sessions.delete(s.adminId);
    byView.delete(s.viewId);
    const admin = s.admin?.isValid ? s.admin : undefined;
    const target = s.target?.isValid ? s.target : undefined;
    // the last sync reads the viewer, or what it held just before it unloaded or was removed (onRemoving)
    if (viewContainer(s)) {
        try {
            sync(s, admin, target);
        } catch (e) {
            warnThrottled("invsee.final", e);
        }
    }
    s.snap = undefined;
    if (s.view?.isValid) {
        const dimension = s.view.dimension;
        const location = { ...s.view.location };
        discard(s.view);
        removeDroppedUi(dimension, location);
    }
    if (!admin) return;
    tidy(admin);
    // what the closing screen hands back from the cursor arrives a tick later
    system.runTimeout(safe("invsee.strip", () => admin.isValid && tidy(admin)), 2);
    const bye = BYE[why]?.(s);
    if (bye) admin.sendMessage(`§8[§cStaff§8]§r §7${bye}`);
}

function prompt(s) {
    try {
        s.admin.onScreenDisplay.setActionBar(`§eRight-click / tap Open right in front of you: §f${s.targetName}§e's inventory`);
    } catch {
        // left in between
    }
}

function follow(s, admin) {
    const p = eyePoint(admin);
    const q = s.point;
    if (q && Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + Math.abs(q.z - p.z) < 0.05) return;
    s.point = p;
    try {
        s.view.teleport(p, { dimension: admin.dimension });
    } catch (e) {
        warnThrottled("invsee.follow", e);
    }
}

function isDead(player) {
    try {
        return (player.getComponent("minecraft:health")?.currentValue ?? 1) <= 0;
    } catch {
        return false;
    }
}

function step(s) {
    const admin = s.admin?.isValid ? s.admin : undefined;
    const target = s.target?.isValid ? s.target : undefined;
    const view = s.view?.isValid ? s.view : undefined;
    if (!view) return endSession(s, "gone");
    if (!admin) return endSession(s, "admin");
    if (!target) return endSession(s, "target");
    if (isDead(admin)) return endSession(s, "dead");
    if (admin.dimension.id !== view.dimension.id) return endSession(s, "far");
    const age = system.currentTick - s.started;
    if (!s.opened && age > OPEN_WAIT) return endSession(s, "unopened");
    if (age > MAX_TICKS) return endSession(s, "timeout");
    if (!s.opened) follow(s, admin);
    const a = admin.location;
    const v = view.location;
    if (Math.hypot(a.x - v.x, a.y - v.y, a.z - v.z) > MAX_DIST) return endSession(s, "far");
    const io = sync(s, admin, target);
    if (!io) return endSession(s, "gone");
    // a change by the admin means the chest is open, even if the open event was ever missed
    if (io.log.length || io.actions.length) s.opened = true;
    if (!s.opened && age % PROMPT_EVERY === 0) prompt(s);
    if (io.actions.some((x) => x.action === "close")) return endSession(s, "closed");
    const to = io.actions.find((x) => x.action === "page")?.to;
    if (to && PAGES[to]) {
        s.page = to;
        paint(s);
    }
    return undefined;
}

function tick() {
    if (!sessions.size) return;
    for (const s of [...sessions.values()]) {
        try {
            step(s);
        } catch (e) {
            warnThrottled("invsee.tick", e);
        }
    }
}

/** Every viewer no live session owns: emptied and removed. Returns how many. */
export function sweepViewers() {
    let n = 0;
    for (const id of DIM_IDS) {
        let list = [];
        try {
            list = world.getDimension(id).getEntities({ type: VIEW_TYPE });
        } catch {
            continue;
        }
        for (const e of list) {
            if (byView.has(e.id)) continue;
            discard(e);
            n++;
        }
    }
    return n;
}

/**
 * Place the viewer of `target` ({ id, name }) in front of `admin`. Returns "" when placed, else why not
 * (the caller tells the admin). Admins only; never their own inventory (the two screens would copy items).
 */
export function openInvseeChest(admin, target) {
    if (!isAdmin(admin)) return "Only an admin can open a player's inventory as a chest.";
    const live = target?.id ? onlineById(target.id) : undefined;
    if (!live) return `${target?.name ?? "That player"} is offline. Inventories can only be read while the player is online.`;
    const why = protectionError(admin, live);
    if (why) return why;
    if (admin.getGameMode() === GameMode.Spectator) return `Spectators cannot open a chest. Stop spectating, or use /invsee ${live.name} list.`;
    const other = sessionOfTarget(live.id);
    if (other && other.adminId !== admin.id) return `${other.adminName} is already looking at ${live.name}'s inventory.`;
    const mine = sessions.get(admin.id);
    if (mine) endSession(mine, "replaced");
    const point = eyePoint(admin);
    let view;
    try {
        view = admin.dimension.spawnEntity(VIEW_TYPE, point);
        view.addTag(VIEW_TAG);
        hide(view);
    } catch (e) {
        warnThrottled("invsee.spawn", e);
        if (view?.isValid) discard(view);
        return `The chest could not be placed here - try /invsee ${live.name} list.`;
    }
    const s = {
        adminId: admin.id,
        adminName: admin.name,
        admin,
        targetId: live.id,
        targetName: live.name,
        target: live,
        view,
        viewId: view.id,
        page: "inv1",
        last: [],
        hasEnder: !!enderOf(live),
        opened: false,
        started: system.currentTick,
        point,
        took: 0,
        put: 0,
    };
    sessions.set(admin.id, s);
    byView.set(view.id, s);
    paint(s);
    prompt(s);
    ok(admin, `${live.name}'s inventory is right in front of you: right-click it (or tap Open) within 30 s, then take and put items like in any chest. /invsee ${live.name} list shows the old list.`);
    return "";
}

// --- events ------------------------------------------------------------------------------------------------

// Read-only before-event: only the session's admin may open a viewer; vanilla then opens the chest.
function onInteract(ev) {
    if (ev.target?.typeId !== VIEW_TYPE) return;
    const s = byView.get(ev.target.id);
    if (!s || s.adminId !== ev.player?.id) ev.cancel = true;
}

// The source entity is optional in the typings: an event without one is taken as the admin's (every
// other tap was cancelled above), so a missing field can never end the admin's own session as an intruder.
const byOther = (source, s) => !!source?.entity && source.entity.id !== s.adminId;

function onOpened(ev) {
    const view = ev.entity;
    if (view?.typeId !== VIEW_TYPE) return undefined;
    const s = byView.get(view.id);
    if (!s) return discard(view); // a leftover somebody got into: gone, which closes the screen
    if (byOther(ev.openSource, s)) return endSession(s, "intruder");
    s.opened = true;
    return undefined;
}

function onClosed(ev) {
    const view = ev.entity;
    if (view?.typeId !== VIEW_TYPE) return;
    const s = byView.get(view.id);
    if (s && !byOther(ev.closeSource, s)) endSession(s, "closed");
}

// Read-only before-event: a live viewer is about to go (its chunk unloads after the admin left, or it is
// killed or removed by something else). What it holds is kept, so the session's last sync still sees the
// admin's last move - a take made just before logging out is not left as a copy.
function onRemoving(ev) {
    const view = ev.removedEntity;
    if (view?.typeId !== VIEW_TYPE) return;
    const s = byView.get(view.id);
    const c = s && viewContainer(s);
    if (c) s.snap = Array.from({ length: VIEW_SIZE }, (_, k) => c.getItem(k)?.clone());
}

const single = (stack) => {
    try {
        return !!stack && stack.maxAmount === 1;
    } catch {
        return false;
    }
};

// The viewed player's own inventory slot changed. Comparing finds every change scripts can read, but a
// non-stackable swapped for a look-alike (two same-colour shulker boxes moved around) compares the same,
// and the viewer would go on showing the old box - a take would then hand the admin a copy of a box the
// player still has. So the slot, and the armour row (armour is worn from the inventory), is read again on
// the next sync, and an admin move on it in that tick is undone (the player wins). The sync's own writes
// to the player's slots are not the player's doing (invsee_sync.js keeps `wrote`).
function onTargetSlot(ev) {
    if (!sessions.size || !(single(ev.itemStack) || single(ev.beforeItemStack))) return;
    const s = sessionOfTarget(ev.player?.id);
    if (!s) return;
    // `slot` should be the container index (0-35); in case the Inventory part counts from its own first row,
    // the slot 9 further on is read again too (a spare refresh costs nothing)
    const slots = ev.inventoryType === INVENTORY && ev.slot < 27 ? [ev.slot, ev.slot + 9] : [ev.slot];
    const since = system.currentTick - 2;
    if (slots.some((i) => (s.wrote?.get(i) ?? -1) >= since)) return;
    s.dirty ??= new Set();
    for (const i of slots) s.dirty.add(`inv${i}`);
    s.dirty.add("equip");
}

let started = false;

export function initInvseeChest() {
    if (started) return;
    started = true;
    world.beforeEvents.playerInteractWithEntity.subscribe(safe("invsee.interact", onInteract));
    world.afterEvents.entityContainerOpened.subscribe(safe("invsee.opened", onOpened));
    world.afterEvents.entityContainerClosed.subscribe(safe("invsee.closed", onClosed));
    // a viewer item that reaches anyone's inventory, or the ground, never stays
    world.afterEvents.playerInventoryItemChange.subscribe(
        safe("invsee.stray", (ev) => {
            if (isInvseeItem(ev.itemStack)) stripUi(ev.player);
        }),
        { includeItems: [...UI_ITEM_IDS] },
    );
    world.afterEvents.entitySpawn.subscribe(safe("invsee.dropped", (ev) => removeIfUiDrop(ev.entity) || cleanDrop(ev.entity)));
    world.beforeEvents.entityRemove.subscribe(safe("invsee.removing", onRemoving));
    // a marked copy still carried when its holder left (on the cursor, which cannot be written) is cleaned on return
    world.afterEvents.playerSpawn.subscribe(safe("invsee.unmark", (ev) => stripCopies(ev.player)));
    world.afterEvents.playerInventoryItemChange.subscribe(safe("invsee.target", onTargetSlot));
    system.runInterval(safe("invsee.tick", tick), 1);
    system.runInterval(safe("invsee.sweep", sweepViewers), SWEEP_EVERY);
    system.run(
        safe("invsee.sweep0", () => {
            sweepViewers();
            for (const p of world.getAllPlayers()) stripCopies(p); // a copy mark carried through a /reload
        }),
    );
}

// Shared helpers for the /invsee chest tests (staff/invsee_chest.js, invsee_sync.js, invsee_slots.js).
// The setup (startup, world load, staff init) stays in each test file; this only drives the viewer the
// way the game would: the admin's clicks change the viewer's container and the admin's cursor
// (PlayerCursorInventoryComponent = p._cursor here), and the open / close events are fired by hand.
import assert from "node:assert/strict";
import { EquipmentSlot, ItemStack, __harness as H } from "../mock/server.js";

export const S = "../../BP/scripts/";
export const chest = await import(`${S}staff/invsee_chest.js`);
export const slots = await import(`${S}staff/invsee_slots.js`);
export const ids = await import(`${S}staff/invsee_ids.js`);
export const logs = await import(`${S}staff/logs.js`);

export const DIMS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];
export const WORN = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];
// Armour is one per slot in game; the mock stacks every non-tool to 64 unless told.
for (const m of ["leather", "iron", "diamond", "netherite"]) for (const k of ["helmet", "chestplate", "leggings", "boots"]) H.setMaxStack(`minecraft:${m}_${k}`, 1);
H.setMaxStack("minecraft:elytra", 1);
H.setMaxStack("minecraft:totem_of_undying", 1);

export function st(id, n = 1, name) {
    const s = new ItemStack(id, n);
    if (name) s.nameTag = name;
    return s;
}

/** Run ticks; any exception the pack threw fails the test. */
export function ticks(n = 1) {
    const ex = H.runTicks(n);
    assert.deepEqual(ex.map((e) => e?.stack ?? String(e)), [], "exceptions");
}

/** The admin's live session, its viewer and the viewer's container. */
export function viewOf(admin) {
    const s = chest.sessionOf(admin.id);
    return s && { s, view: s.view, vc: s.view.getComponent("minecraft:inventory").container };
}

/** /invsee <target> [extra] typed by `who` (the handler runs on the next tick). */
export function invsee(who, target, extra = "") {
    const res = H.runCommand(who, `invsee ${typeof target === "string" ? target : target.name}${extra}`);
    ticks(1);
    return res;
}

export function openChest(admin, by = admin) {
    const v = viewOf(admin);
    H.fireAfter("entityContainerOpened", { entity: v.view, openSource: { entity: by } });
    return v;
}

export function closeChest(admin, v) {
    H.fireAfter("entityContainerClosed", { entity: v.view, closeSource: { entity: admin } });
}

/** /invsee + the admin opens it: { s, view, vc }. */
export function startOpen(admin, target) {
    invsee(admin, target);
    const v = openChest(admin);
    ticks(1);
    return v;
}

/** The admin picks up `n` (default all) of cell k onto the cursor (mouse / controller). */
export function pickUp(admin, vc, k, n) {
    const it = vc.getItem(k).clone();
    const take = n === undefined ? it.amount : Math.min(n, it.amount);
    const held = it.clone();
    held.amount = take;
    if (take === it.amount) vc.setItem(k, undefined);
    else {
        it.amount -= take;
        vc.setItem(k, it);
    }
    admin._cursor = held;
    return held;
}

/** What is on the cursor goes into cell k; whatever was there comes onto the cursor (a swap). */
export function drop(admin, vc, k) {
    const had = vc.getItem(k)?.clone();
    vc.setItem(k, admin._cursor);
    admin._cursor = had;
}

/** The cursor goes into the admin's own inventory (a click on their own slot, or the screen closing). */
export function stash(admin) {
    if (admin._cursor) admin.getComponent("minecraft:inventory").container.addItem(admin._cursor);
    admin._cursor = undefined;
}

const groundItems = () => DIMS.flatMap((id) => H.dimension(id).getEntities({ type: "minecraft:item" }));

// Every real stack: the players' inventories, armour, ender chests, cursors, and the ground (viewer copies do not count).
function eachReal(players, fn) {
    for (const p of players) {
        p._container.__slots.forEach((s, i) => fn(s, `${p.name} inv ${i}`));
        p._ender.__slots.forEach((s, i) => fn(s, `${p.name} ender ${i}`));
        for (const [slot, s] of p._equipment) fn(s, `${p.name} ${slot}`);
        fn(p._cursor, `${p.name} cursor`);
    }
    for (const e of groundItems()) fn(e.getComponent("minecraft:item")?.itemStack, "ground");
}

/** How many real items of `typeId` (or matching a predicate over the stack) exist. */
export function count(typeId, players) {
    const want = typeof typeId === "function" ? typeId : (s) => s.typeId === typeId;
    let n = 0;
    eachReal(players, (s) => {
        if (s && want(s)) n += s.amount;
    });
    return n;
}

/** Every real stack still carrying the viewer's copy mark (it must never outlive the viewer). */
export function marked(players) {
    const out = [];
    eachReal(players, (s, where) => {
        if (s?.getDynamicProperty?.(ids.MARK) !== undefined) out.push(`${where}: ${s.typeId}`);
    });
    return out;
}

/** Viewer items anywhere they must not be: players' inventories, armour, ender chests, cursors, the ground. */
export function strayUi(players) {
    const out = [];
    const look = (where, s) => {
        if (ids.isInvseeItem(s)) out.push(`${where}: ${s.typeId}`);
    };
    for (const p of players) {
        p._container.__slots.forEach((s, i) => look(`${p.name} inv ${i}`, s));
        p._ender.__slots.forEach((s, i) => look(`${p.name} ender ${i}`, s));
        for (const [slot, s] of p._equipment) look(`${p.name} ${slot}`, s);
        look(`${p.name} cursor`, p._cursor);
    }
    for (const e of groundItems()) look("ground", e.getComponent("minecraft:item")?.itemStack);
    return out;
}

export const viewers = () => DIMS.flatMap((id) => H.dimension(id).getEntities({ type: ids.VIEW_TYPE }));
export const logHas = (part) => logs.readLog("mod").some((e) => e.x.includes(part));

/** Empty a player's inventory, armour, ender chest and cursor. */
export function wipe(p) {
    p._container.clearAll();
    p._ender.clearAll();
    for (const slot of WORN) p._equipment.set(slot, undefined);
    p._cursor = undefined;
}

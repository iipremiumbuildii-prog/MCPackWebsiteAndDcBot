// /invsee chest, the dupe hunt (staff/invsee_sync.js + invsee_slots.js + invsee_marks.js): every way an
// admin's moves and the player's own moves can cross, and every way the session can end around them,
// must leave each item existing exactly once - no copy made, nothing lost. Look-alike items whose
// difference scripts cannot read (a shulker box's contents, a trim) are told apart by the mark on the
// viewer's copy; a take that has to be undone is found wherever it went that tick (another cell, a
// control cell, a locked cell, the cursor, the inventory, the ground). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.staff_invsee_chest_dupe.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { system, __harness as H } from "../mock/server.js";
import { chest, count, drop, ids, logs, marked, pickUp, st, startOpen, stash, strayUi, ticks, viewOf, wipe } from "./invsee_chest_lib.mjs";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
await import("../../BP/scripts/staff/index.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
getModule("staff").init();

function mk(name, { op = false, at = { x: 10, y: 70, z: 10 } } = {}) {
    const p = H.addPlayer({ name, op, location: at });
    H.fireAfter("playerJoin", { playerId: p.id, playerName: p.name });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    return p;
}
const owner = mk("Owner", { op: true });
const admin2 = mk("Second", { op: true, at: { x: -10, y: 70, z: -10 } });
const victim = mk("Victim", { at: { x: 40, y: 70, z: 40 } });
const all = [owner, admin2, victim];
const vInv = victim._container;
const DIA = "minecraft:diamond";
for (const id of ["minecraft:white_shulker_box", "minecraft:bundle"]) H.setMaxStack(id, 1);

const ground = () => ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"].flatMap((id) => H.dimension(id).getEntities({ type: "minecraft:item" }));
const lost = () => logs.readLog("mod").filter((e) => e.x.includes("could not be taken back")).length;
const said = (p, part) => p.messages.some((m) => m.includes(part));
// A box whose contents scripts cannot read: two of them look exactly alike.
function box(contents) {
    const s = st("minecraft:white_shulker_box");
    s._hidden = contents;
    return s;
}
const holding = (contents) => (s) => s._hidden === contents;

function reset() {
    for (const p of all) if (!p.isValid) H.rejoinPlayer(p); // a failed test may have left one offline
    for (const p of [owner, admin2]) {
        const v = viewOf(p);
        if (v) chest.endSession(v.s, "closed");
    }
    owner.location = { x: 10, y: 70, z: 10 };
    owner.dimension = H.dimension();
    owner._health.current = 20;
    ticks(3);
    for (const p of all) wipe(p);
    for (const e of ground()) e.remove();
    for (const p of all) p.messages.length = 0;
}
function tidy(label) {
    assert.deepEqual(strayUi(all), [], `${label}: no viewer item escaped`);
    assert.deepEqual(marked(all), [], `${label}: no copy mark left on a real item`);
}

// -------------------------------------------------------------------------------------------------

test("a look-alike swap (contents scripts cannot read) is a real swap: no copy made, nothing lost", () => {
    reset();
    vInv.setItem(3, box("diamonds"));
    vInv.setItem(4, box("gold"));
    const { vc } = startOpen(owner, victim);
    assert.notEqual(vc.getItem(3).getDynamicProperty(ids.MARK), undefined, "the viewer's copy carries a mark");
    assert.equal(vInv.getItem(3).getDynamicProperty(ids.MARK), undefined, "the player's own box does not");
    owner._cursor = box("dirt");
    drop(owner, vc, 3); // the screen swaps them: the dirt box into the cell, the diamond box onto the cursor
    ticks(1);
    assert.equal(vInv.getItem(3)?._hidden, "dirt", "the player now has the box the admin put");
    assert.equal(owner._cursor?._hidden, "diamonds", "and the admin the one they took");
    for (const c of ["diamonds", "dirt", "gold"]) assert.equal(count(holding(c), all), 1, `one ${c} box`);
    assert.ok(logs.readLog("mod").some((e) => e.x.includes("took 1x minecraft:white_shulker_box from Victim (chest view, Hotbar 4)")));

    // the same trick spread over ticks: take A, swap it for look-alike B in another cell, put B where A was
    stash(owner);
    pickUp(owner, vc, 3);
    ticks(1);
    drop(owner, vc, 4); // dirt in, the gold box onto the cursor
    ticks(1);
    drop(owner, vc, 3);
    ticks(1);
    assert.deepEqual([vInv.getItem(3)?._hidden, vInv.getItem(4)?._hidden], ["gold", "dirt"]);
    for (const c of ["diamonds", "dirt", "gold"]) assert.equal(count(holding(c), all), 1, `still one ${c} box`);
    stash(owner);
    ticks(1);
    tidy("look-alike");
});

test("the player swaps two look-alike boxes in their own inventory: both cells are read again, a take racing it is undone", () => {
    reset();
    vInv.setItem(3, box("A"));
    vInv.setItem(4, box("B"));
    vInv.setItem(12, box("C"));
    vInv.setItem(13, box("D"));
    const { vc } = startOpen(owner, victim);
    const swap = (i, j, type) => {
        const a = vInv.getItem(i);
        const b = vInv.getItem(j);
        vInv.setItem(i, b);
        vInv.setItem(j, a);
        H.fireAfter("playerInventoryItemChange", { player: victim, slot: i, inventoryType: type, itemStack: b, beforeItemStack: a });
        H.fireAfter("playerInventoryItemChange", { player: victim, slot: j, inventoryType: type, itemStack: a, beforeItemStack: b });
    };
    swap(3, 4, "Hotbar"); // reads the same to a script: only the slot-change event tells
    ticks(1);
    pickUp(owner, vc, 3);
    ticks(1);
    assert.equal(owner._cursor?._hidden, "B", "the admin gets the box really in that slot");
    assert.equal(vInv.getItem(3), undefined);
    for (const c of ["A", "B"]) assert.equal(count(holding(c), all), 1, `one ${c} box`);
    stash(owner);

    swap(12, 13, "Inventory");
    pickUp(owner, vc, 12); // the same tick, still the old copy (C)
    ticks(1);
    assert.equal(owner._cursor, undefined, "the stale copy was taken back");
    assert.equal(vc.getItem(12)?._hidden, "D", "the cell shows the player's box now");
    for (const c of ["C", "D"]) assert.equal(count(holding(c), all), 1, `one ${c} box`);

    owner._cursor = box("E"); // the sync's own write raises the same event: not the player's, the next move stands
    drop(owner, vc, 5);
    ticks(1);
    H.fireAfter("playerInventoryItemChange", { player: victim, slot: 5, inventoryType: "Hotbar", itemStack: vInv.getItem(5), beforeItemStack: undefined });
    pickUp(owner, vc, 5);
    ticks(1);
    assert.equal(vInv.getItem(5), undefined, "taken out again");
    assert.equal(owner._cursor?._hidden, "E");
    stash(owner);
    ticks(1);
    tidy("player swap");
});

test("a stack moved to another cell the same tick the player changes its slot: the move is cancelled, nothing copied", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    vInv.setItem(2, st(DIA, 10));
    owner._container.setItem(0, st(DIA, 3)); // the admin's own
    const { vc } = startOpen(owner, victim);
    const before = lost();
    pickUp(owner, vc, 0);
    drop(owner, vc, 1); // the 5 copies into empty cell 1 ...
    vInv.setItem(0, st(DIA, 4)); // ... while the player uses one
    ticks(1);
    assert.equal(vInv.getItem(1), undefined, "the moved copies never reached the player");
    assert.equal(vc.getItem(1), undefined);
    assert.equal(vc.getItem(0)?.amount, 4, "the cell shows the player's slot");
    assert.equal(count(DIA, [owner]), 3, "the admin's own 3 were not taken instead");
    assert.equal(count(DIA, all), 4 + 10 + 3);

    pickUp(owner, vc, 0); // 4 copies onto a stack of 10, with the admin's own 3 on top
    owner._container.setItem(0, undefined);
    owner._cursor = undefined;
    vc.setItem(2, st(DIA, 17));
    vInv.setItem(0, st(DIA, 2));
    ticks(1);
    assert.equal(vInv.getItem(2)?.amount, 13, "only the admin's own 3 went in");
    assert.equal(vc.getItem(2)?.amount, 13);
    assert.equal(count(DIA, all), 2 + 13);
    assert.equal(lost(), before, "nothing had to be written off");
    tidy("moved");
});

test("dropped on the ground the same tick the player changes the slot: picked back up off the ground", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    const { vc } = startOpen(owner, victim);
    const before = lost();
    pickUp(owner, vc, 0);
    const e = H.dimension().spawnItem(owner._cursor, { ...owner.location }); // thrown out of the screen
    owner._cursor = undefined;
    H.fireAfter("entitySpawn", { entity: e, cause: "Spawned" });
    vInv.setItem(0, st(DIA, 3));
    ticks(1);
    assert.equal(e.isValid, false, "the thrown copies are gone");
    assert.equal(count(DIA, all), 3);
    assert.equal(lost(), before);
    tidy("ground");
});

test("a copy dropped on a control cell, or on a locked ender cell, while its take is undone: cancelled, never handed back", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    victim._ender.setItem(0, st("minecraft:gold_block", 9));
    for (let i = 3; i < 27; i++) victim._ender.setItem(i, st("sg:locked_slot"));
    const { s, vc } = startOpen(owner, victim);
    const before = lost();
    pickUp(owner, vc, 0);
    drop(owner, vc, 23); // onto the info cell: the info item comes onto the cursor
    vInv.setItem(0, st(DIA, 3));
    ticks(1);
    assert.equal(vc.getItem(23)?.typeId, ids.UI_ITEMS.info);
    assert.equal(count(DIA, all), 3, "not given to the admin on top of the player's");

    pickUp(owner, vc, 25);
    ticks(1);
    assert.equal(s.page, "ender1");
    pickUp(owner, vc, 0);
    drop(owner, vc, 5); // onto a locked cell: the Locked item comes onto the cursor
    victim._ender.setItem(0, st("minecraft:gold_block", 8));
    ticks(1);
    assert.equal(victim._ender.getItem(5)?.typeId, "sg:locked_slot", "still locked");
    assert.equal(vc.getItem(5)?.typeId, ids.UI_ITEMS.locked);
    assert.equal(count("minecraft:gold_block", all), 8);
    assert.equal(lost(), before);
    tidy("control");
});

test("the player leaves the same tick the admin moves a stack between cells: nothing copied", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    const { vc } = startOpen(owner, victim);
    pickUp(owner, vc, 0);
    drop(owner, vc, 1);
    H.removePlayer(victim);
    ticks(1);
    assert.equal(chest.sessionOf(owner.id), undefined);
    assert.equal(count(DIA, all), 5, "the player left with their 5; the admin got no copy");
    assert.equal(count(DIA, [owner]), 0);
    H.rejoinPlayer(victim);
    tidy("player left");
});

test("the admin leaves and the viewer unloads before the next tick: their last take still reaches the player", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    const v = startOpen(owner, victim);
    pickUp(owner, v.vc, 0);
    H.removePlayer(owner);
    H.fireBefore("entityRemove", { removedEntity: v.view }); // its chunk unloads along with the admin's ...
    v.view.isValid = false; // ... before the next tick
    ticks(1);
    assert.equal(chest.sessionOf(owner.id), undefined);
    assert.equal(vInv.getItem(0), undefined, "the take was applied from what the viewer held as they left");
    assert.equal(count(DIA, all), 5, "one set: on the admin's cursor");
    v.view.isValid = true; // the chunk loads again later
    H.runTicks(chest.SWEEP_EVERY + 1);
    assert.equal(v.view.isValid, false, "the leftover viewer is swept");
    assert.deepEqual(ground(), [], "nothing dropped");
    H.rejoinPlayer(owner);
    stash(owner);
    assert.equal(count(DIA, all), 5);
    tidy("admin left");
});

test("a snapshot taken while the viewer stays (a remove event it survives) never replays later: nothing put twice", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    const v = startOpen(owner, victim);
    H.fireBefore("entityRemove", { removedEntity: v.view }); // ... but it stays
    ticks(1);
    pickUp(owner, v.vc, 0);
    ticks(1);
    stash(owner);
    v.view.isValid = false; // gone later, with no snapshot of its own
    ticks(1);
    assert.equal(chest.sessionOf(owner.id), undefined);
    assert.equal(vInv.getItem(0), undefined, "the old snapshot's diamonds were not put back");
    assert.equal(count(DIA, all), 5);
    v.view.isValid = true;
    H.runTicks(chest.SWEEP_EVERY + 1);
    assert.equal(v.view.isValid, false);
    tidy("stale snapshot");
});

test("the admin dies the same tick (everything spills): an undone take is picked back up off the ground", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    const { vc } = startOpen(owner, victim);
    const before = lost();
    pickUp(owner, vc, 0);
    stash(owner); // touch: straight into the admin's inventory
    vInv.setItem(0, st(DIA, 3)); // the player changed it too
    for (let i = 0; i < owner._container.size; i++) {
        const it = owner._container.getItem(i);
        if (!it) continue;
        H.dimension().spawnItem(it.clone(), { ...owner.location });
        owner._container.setItem(i, undefined);
    }
    owner._health.current = 0;
    ticks(1);
    assert.ok(said(owner, "you died"));
    assert.equal(count(DIA, all), 3);
    assert.equal(lost(), before);
    owner._health.current = 20;
    tidy("died");
});

test("a full admin inventory and the player dying the same tick: a refused put lands at the admin's feet, a refused take is found", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    const { vc } = startOpen(owner, victim);
    for (let i = 0; i < owner._container.size; i++) owner._container.setItem(i, st("minecraft:stone", 64));
    owner._cursor = st("minecraft:gold_ingot", 4);
    drop(owner, vc, 2); // gold into an empty cell while the player puts a stick in that slot
    vInv.setItem(2, st("minecraft:stick"));
    ticks(1);
    const gold = ground().filter((e) => e.getComponent("minecraft:item").itemStack.typeId === "minecraft:gold_ingot");
    assert.equal(count("minecraft:gold_ingot", all), 4, "handed back: at the admin's feet, the inventory being full");
    assert.ok(gold.length === 1 && gold[0].hasTag("sg:kept_drop"), "a kept drop");
    pickUp(owner, vc, 0); // the admin takes the diamonds as the player dies and everything spills
    for (let i = 0; i < vInv.size; i++) {
        const it = vInv.getItem(i);
        if (it) H.dimension().spawnItem(it.clone(), { ...victim.location });
        vInv.setItem(i, undefined);
    }
    ticks(1);
    assert.equal(owner._cursor, undefined, "the copies were taken back");
    assert.equal(count(DIA, all), 5, "the player's 5, on the ground where they died");
    tidy("full and dead");
});

test("shift-click spread over two partial stacks, then undone: taken back from both", () => {
    reset();
    vInv.setItem(0, st(DIA, 5));
    owner._container.setItem(0, st(DIA, 60));
    owner._container.setItem(1, st(DIA, 62));
    const { vc } = startOpen(owner, victim);
    vc.setItem(0, undefined); // quick move: 4 onto the first stack, 1 onto the second
    owner._container.setItem(0, st(DIA, 64));
    owner._container.setItem(1, st(DIA, 63));
    vInv.setItem(0, st(DIA, 2));
    ticks(1);
    assert.equal(count(DIA, [owner]), 122);
    assert.equal(count(DIA, all), 124);
    tidy("shift-click");
});

test("non-stackable copies are marked only inside the viewer; name, lore, add-on data and damage travel intact", () => {
    reset();
    const sword = st("minecraft:diamond_sword", 1, "§bExcalibur");
    sword.setLore(["§7SG: Lifesteal II"]);
    sword.setDynamicProperty("sg:ench", "lifesteal:2");
    sword.getComponent("minecraft:durability").damage = 17;
    vInv.setItem(8, sword);
    const { vc } = startOpen(owner, victim);
    pickUp(owner, vc, 8);
    ticks(1);
    assert.equal(vInv.getItem(8), undefined);
    stash(owner);
    ticks(1);
    const at = owner._container.__slots.findIndex((x) => x?.typeId === "minecraft:diamond_sword");
    const mine = owner._container.getItem(at);
    assert.equal(mine.getDynamicProperty(ids.MARK), undefined, "the admin's sword lost the copy mark");
    assert.deepEqual([mine.nameTag, mine.getLore(), mine.getDynamicProperty("sg:ench"), mine.getComponent("minecraft:durability").damage], ["§bExcalibur", ["§7SG: Lifesteal II"], "lifesteal:2", 17]);

    owner._container.setItem(at, undefined);
    owner._cursor = mine.clone();
    drop(owner, vc, 6);
    ticks(1);
    const back = vInv.getItem(6);
    assert.equal(back?.getDynamicProperty(ids.MARK), undefined, "the player never gets a marked item");
    assert.deepEqual([back.nameTag, back.getDynamicProperty("sg:ench"), back.getComponent("minecraft:durability").damage], ["§bExcalibur", "lifesteal:2", 17]);
    assert.notEqual(vc.getItem(6).getDynamicProperty(ids.MARK), undefined, "the viewer shows a fresh marked copy");

    pickUp(owner, vc, 6);
    ticks(1);
    const e = H.dimension().spawnItem(owner._cursor, { ...owner.location }); // a marked copy thrown on the ground
    owner._cursor = undefined;
    H.fireAfter("entitySpawn", { entity: e, cause: "Spawned" });
    assert.equal(count("minecraft:diamond_sword", all), 1, "replaced by a clean one, not doubled");
    assert.deepEqual(marked(all), []);

    const old = st("minecraft:iron_sword"); // one still carried when its holder left: cleaned when they spawn
    old.setDynamicProperty(ids.MARK, "old.1");
    admin2._container.setItem(0, old);
    H.fireAfter("playerSpawn", { player: admin2, initialSpawn: true });
    assert.equal(admin2._container.getItem(0)?.typeId, "minecraft:iron_sword");
    tidy("marks");
});

test("an item changed where it lies (an apple put into a bundle in its cell) is written to the player", () => {
    reset();
    const bundle = st("minecraft:bundle");
    bundle.setLore(["§7empty"]);
    vInv.setItem(7, bundle);
    owner._cursor = st("minecraft:apple", 2);
    const { vc } = startOpen(owner, victim);
    const inCell = vc.getItem(7).clone(); // the same copy, mark and all ...
    inCell.setLore(["§7holds 1 apple"]); // ... with what it reads as changed
    vc.setItem(7, inCell);
    owner._cursor = st("minecraft:apple", 1);
    ticks(1);
    assert.deepEqual(vInv.getItem(7)?.getLore(), ["§7holds 1 apple"]);
    stash(owner);
    tidy("bundle");
});

test("stacks with a sell tag in the lore: half taken, swapped with plain ones, every count kept per kind", () => {
    reset();
    const tagged = (n) => {
        const s = st("minecraft:iron_block", n);
        s.setLore(["§7Sell: $50"]);
        return s;
    };
    const isTagged = (s) => s.typeId === "minecraft:iron_block" && s.getLore().length === 1;
    const isPlain = (s) => s.typeId === "minecraft:iron_block" && s.getLore().length === 0;
    vInv.setItem(5, tagged(64));
    vInv.setItem(6, st("minecraft:iron_block", 10));
    const { vc } = startOpen(owner, victim);
    pickUp(owner, vc, 5, 32);
    ticks(1);
    assert.equal(vInv.getItem(5)?.amount, 32);
    drop(owner, vc, 6); // they do not stack: a swap
    ticks(1);
    assert.ok(isTagged(vInv.getItem(6)), "the tagged half went in");
    assert.ok(isPlain(owner._cursor), "the plain ones came out");
    assert.equal(count(isTagged, all), 64);
    assert.equal(count(isPlain, all), 10);
    stash(owner);
    tidy("tags");
});

test("the viewer cannot be hurt, hoppers cannot empty it, and when it is killed anyway nothing drops", () => {
    reset();
    const ent = JSON.parse(readFileSync(new URL("../../BP/entities/invsee_view.json", import.meta.url), "utf8"))["minecraft:entity"].components;
    assert.equal(ent["minecraft:inventory"].private, true, "private: the inventory never drops when it dies");
    assert.notEqual(ent["minecraft:inventory"].can_be_siphoned_from, true, "no hopper pulls copies out");
    assert.deepEqual(ent["minecraft:damage_sensor"].triggers, [{ cause: "all", deals_damage: "no" }]);
    assert.equal(ent["minecraft:loot"].table, "loot_tables/empty.json");
    vInv.setItem(0, st(DIA, 5));
    const v = startOpen(owner, victim);
    v.view.kill();
    ticks(1);
    assert.equal(chest.sessionOf(owner.id), undefined);
    assert.ok(said(owner, "the viewer was removed"));
    assert.deepEqual(ground(), []);
    assert.equal(count(DIA, all), 5);
});

test("two admins looking into each other's inventory at once: every item still exists exactly once", () => {
    reset();
    owner._container.setItem(5, st("minecraft:gold_ingot", 4));
    admin2._container.setItem(0, st(DIA, 5));
    const a = startOpen(owner, admin2);
    const b = startOpen(admin2, owner);
    assert.ok(a && b, "both chests are open");
    pickUp(owner, a.vc, 0); // the owner takes the second admin's diamonds into their own inventory ...
    stash(owner);
    pickUp(admin2, b.vc, 5); // ... while the second admin takes the owner's gold onto the cursor
    ticks(1);
    assert.equal(count(DIA, all), 5);
    assert.equal(count("minecraft:gold_ingot", all), 4);
    drop(admin2, b.vc, 0); // the gold onto the diamonds the owner just stashed (a swap) ...
    owner._container.setItem(3, owner._container.getItem(0)); // ... while the owner moves them in their own inventory
    owner._container.setItem(0, undefined);
    ticks(2);
    stash(owner);
    stash(admin2);
    ticks(1);
    assert.equal(count(DIA, all), 5);
    assert.equal(count("minecraft:gold_ingot", all), 4);
    tidy("each other");
});

test("nothing above threw or logged a [SkyGen] failure", () => {
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), []);
    const bad = H.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception|threw)/i.test(w));
    assert.deepEqual(bad, []);
});

await run();

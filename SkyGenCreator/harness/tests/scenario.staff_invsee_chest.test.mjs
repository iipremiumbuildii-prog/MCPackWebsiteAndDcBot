// /invsee <player> as a real chest screen (staff/invsee_chest.js + invsee_sync.js + invsee_slots.js):
// the viewer entity and its files, where it appears, who may open it, taking and putting both ways,
// the armour rule, simultaneous changes (the player wins), viewer items that must never escape, and
// the pages (inventory 1/2, ender chest 1/2 with locked slots, close). Close paths, refusals, the
// staff card and leftovers: scenario.staff_invsee_chest2; the anti-cheat: scenario.staff_invsee_chest_ac.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.staff_invsee_chest.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, system, __harness as H } from "../mock/server.js";
import { chest, count, drop, ids, invsee, logHas, openChest, pickUp, slots, st, startOpen, stash, strayUi, ticks, viewers, viewOf, wipe } from "./invsee_chest_lib.mjs";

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
const victim = mk("Victim", { at: { x: 40, y: 70, z: 40 } });
const plain = mk("Plain", { at: { x: 12, y: 70, z: 10 } });
const all = [owner, victim, plain];
const vInv = victim._container;
const vEq = victim.getComponent("minecraft:equippable");
const U = ids.UI_ITEMS;
const { Head, Chest, Legs, Feet, Offhand } = EquipmentSlot;

function fill() {
    for (const p of all) wipe(p);
    vInv.setItem(0, st("minecraft:diamond", 5));
    vInv.setItem(8, st("minecraft:diamond_sword"));
    vInv.setItem(9, st("minecraft:cobblestone", 64));
    vInv.setItem(20, st("minecraft:iron_ingot", 32));
    vInv.setItem(35, st("minecraft:emerald", 7));
    vEq.setEquipment(Head, st("minecraft:netherite_helmet"));
    vEq.setEquipment(Offhand, st("minecraft:totem_of_undying"));
}
// Between tests: whatever session the owner has ends, everyone back in place.
function reset() {
    const v = viewOf(owner);
    if (v) chest.endSession(v.s, "closed");
    owner.location = { x: 10, y: 70, z: 10 };
    owner._viewDirection = undefined;
    H.setAimedBlock(owner, undefined);
    ticks(3);
    owner.messages.length = 0;
}
const ownerHas = (id) => count(id, [owner]);

// -------------------------------------------------------------------------------------------------

test("files: a 27-slot private chest entity with no interact, an invisible client entity, its name, 13 viewer items with real icons", () => {
    const root = new URL("../../", import.meta.url);
    const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8").trimStart());
    const ent = read("BP/entities/invsee_view.json")["minecraft:entity"];
    assert.equal(ent.description.identifier, ids.VIEW_TYPE);
    assert.equal(ent.description.is_summonable, true, "spawnEntity needs it");
    assert.deepEqual(ent.components["minecraft:inventory"], { container_type: "container", inventory_size: slots.VIEW_SIZE, private: true });
    for (const c of ["minecraft:interact", "minecraft:rideable", "minecraft:nameable", "minecraft:is_collidable", "minecraft:persistent"]) {
        assert.ok(!(c in ent.components), `${c} must not be there`);
    }
    assert.equal(ent.components["minecraft:physics"].has_collision, false, "players walk through it");
    const client = read("RP/entity/invsee_view.entity.json")["minecraft:client_entity"].description;
    assert.equal(client.identifier, ids.VIEW_TYPE, "no client entity = the missing-texture cube");
    const geos = read("RP/models/entity/hologram.geo.json")["minecraft:geometry"].map((g) => g.description.identifier);
    assert.ok(geos.includes(client.geometry.default), "an empty geometry the RP has");
    assert.ok(existsSync(new URL(`RP/${client.textures.default}.png`, root)));
    assert.match(readFileSync(new URL("RP/texts/en_US.lang", root), "utf8"), /^entity\.sg:invsee_view\.name=.+$/m);

    const atlas = read("RP/textures/item_texture.json").texture_data;
    const game = new Set(readFileSync(new URL("harness/data/vanilla_textures.txt", root), "utf8").split(/\r?\n/));
    const items = new Map();
    for (const f of readdirSync(new URL("BP/items/invsee/", root))) {
        const it = read(`BP/items/invsee/${f}`)["minecraft:item"];
        items.set(it.description.identifier, it);
    }
    assert.equal(items.size, ids.UI_ITEM_IDS.length);
    for (const id of ids.UI_ITEM_IDS) {
        const it = items.get(id);
        assert.ok(it, `${id} is not in BP/items/invsee`);
        assert.equal(it.components["minecraft:max_stack_size"], 1);
        assert.equal(it.description.menu_category.category, "none", "never in the creative menu");
        const tex = atlas[it.components["minecraft:icon"].textures.default]?.textures;
        assert.ok(tex && (game.has(tex) || existsSync(new URL(`RP/${tex}.png`, root))), `${id} -> ${tex}`);
    }
    assert.ok(!ids.UI_ITEM_IDS.includes("sg:locked_slot"), "echest's cursor poll would treat it as a slot purchase");
});

test("/invsee <player>: the viewer appears on the admin's line of sight with page 1 drawn by the map, and follows the eyes until opened", () => {
    fill();
    owner.messages.length = 0;
    assert.equal(invsee(owner, victim).status, 0);
    const { s, view, vc } = viewOf(owner);
    assert.equal(viewers().length, 1);
    assert.ok(view.hasTag(ids.VIEW_TAG));
    const at = (x, y, z) => ["x", "y", "z"].every((k, i) => Math.abs(view.location[k] - [x, y, z][i]) < 1e-6);
    assert.ok(at(10, 71.62 - 0.45, 11.6), `1.6 in front of the eyes, box centred: ${JSON.stringify(view.location)}`);
    const c = vc.__slots;
    assert.equal(c.length, 27);
    assert.deepEqual([c[0].typeId, c[0].amount], ["minecraft:diamond", 5], "hotbar 1 = cell 0");
    assert.equal(c[8].typeId, "minecraft:diamond_sword");
    assert.deepEqual([c[9].typeId, c[9].amount], ["minecraft:cobblestone", 64], "inventory slot 10 = cell 9");
    assert.equal(c[1], undefined, "an empty slot is an empty cell");
    assert.equal(c[18].typeId, "minecraft:netherite_helmet", "bottom row: helmet first");
    assert.equal(c[19].typeId, U.chestplate, "an empty armour slot shows the game's outline");
    assert.match(c[19].nameTag, /Chestplate slot/);
    assert.deepEqual([c[20].typeId, c[21].typeId], [U.leggings, U.boots]);
    assert.equal(c[22].typeId, "minecraft:totem_of_undying", "the offhand");
    assert.equal(c[23].typeId, U.info);
    assert.match(c[23].nameTag, /Victim's inventory/);
    assert.deepEqual([c[24].typeId, c[25].typeId, c[26].typeId], [U.next, U.ender, U.close]);
    assert.equal(c[23].lockMode, "slot", "info never moves");
    assert.equal(c[24].lockMode, "none", "a button is clicked by picking it up");
    assert.equal(c[19].lockMode, "none", "armour is swapped in for a label");
    assert.ok(!c.some((x) => x?.typeId === "sg:locked_slot"));
    assert.match(owner.hud.actionBar, /tap Open.*Victim/);
    assert.ok(owner.messages.some((m) => m.includes("right in front of you")));
    assert.equal(count("minecraft:diamond", all), 5, "the viewer holds copies: nothing new exists");
    assert.equal(s.opened, false);

    owner._viewDirection = { x: 1, y: 0, z: 0 };
    ticks(1);
    assert.ok(at(11.6, 71.17, 10), `turned: ${JSON.stringify(view.location)}`);
    H.setBlock("minecraft:overworld", { x: 11, y: 71, z: 10 }, "minecraft:stone");
    H.setAimedBlock(owner, H.dimension().getBlock({ x: 11, y: 71, z: 10 }));
    ticks(1);
    assert.ok(view.location.x > 10.35 && view.location.x < 10.6, `stays in front of a wall: ${view.location.x}`);
    H.setAimedBlock(owner, undefined);
    openChest(owner);
    ticks(1);
    assert.equal(s.opened, true);
    const opened = { ...view.location };
    owner._viewDirection = { x: -1, y: 0, z: 0 };
    ticks(2);
    assert.deepEqual(view.location, opened, "once open it stays where it is");
});

test("only the admin who asked may open it; anyone else who gets in removes it, nothing drops", () => {
    const { view, vc } = viewOf(owner);
    const tap = (p, target = view) => H.fireBefore("playerInteractWithEntity", { player: p, target });
    assert.equal(tap(owner).cancel, false, "the admin: the game opens the chest");
    assert.equal(tap(plain).cancel, true);
    assert.equal(tap(victim).cancel, true, "not even the player whose inventory it is");
    H.fireAfter("entityContainerOpened", { entity: view, openSource: { entity: plain } });
    assert.equal(view.isValid, false, "removed, which closes every screen on it");
    assert.equal(chest.sessionOf(owner.id), undefined);
    assert.ok(vc.__slots.every((x) => !x), "emptied before it went");
    assert.equal(count("minecraft:diamond", all), 5);
    assert.ok(owner.messages.some((m) => m.includes("someone else tried to open it")));
    const leftover = H.dimension().spawnEntity(ids.VIEW_TYPE, { x: 0, y: 70, z: 0 });
    assert.equal(tap(owner, leftover).cancel, true, "a viewer no session owns opens for nobody");
    assert.equal(chest.sweepViewers(), 1);
    assert.equal(viewers().length, 0);
});

test("take and put like a chest: the player's slots follow on the next tick, every move logged, no copies", () => {
    reset();
    fill();
    const { vc } = startOpen(owner, victim);
    pickUp(owner, vc, 0);
    ticks(1);
    assert.equal(vInv.getItem(0), undefined, "gone from the player");
    assert.equal(count("minecraft:diamond", all), 5, "one copy: on the admin's cursor");
    assert.ok(logHas("took 5x minecraft:diamond from Victim (chest view, Hotbar 1)"));
    stash(owner);
    ticks(1);
    assert.equal(ownerHas("minecraft:diamond"), 5);

    owner._cursor = st("minecraft:gold_ingot", 3); // the admin's own
    drop(owner, vc, 11);
    ticks(1);
    assert.deepEqual([vInv.getItem(11)?.typeId, vInv.getItem(11)?.amount], ["minecraft:gold_ingot", 3]);
    assert.ok(logHas("put 3x minecraft:gold_ingot into Victim's Inventory slot 12 (chest view)"));
    assert.equal(count("minecraft:gold_ingot", all), 3);

    pickUp(owner, vc, 9, 32); // half a stack
    ticks(1);
    assert.equal(vInv.getItem(9).amount, 32);
    assert.ok(logHas("took 32x minecraft:cobblestone"));
    vc.setItem(9, st("minecraft:cobblestone", 50)); // 18 of the 32 back on top
    owner._cursor = st("minecraft:cobblestone", 14);
    ticks(1);
    assert.equal(vInv.getItem(9).amount, 50);
    assert.ok(logHas("put 18x minecraft:cobblestone"));
    assert.equal(count("minecraft:cobblestone", all), 64);

    owner._cursor = st("minecraft:stick", 1); // a swap: stick in, sword out
    drop(owner, vc, 8);
    ticks(1);
    assert.equal(vInv.getItem(8)?.typeId, "minecraft:stick");
    assert.equal(owner._cursor?.typeId, "minecraft:diamond_sword");
    assert.equal(count("minecraft:diamond_sword", all), 1);

    vInv.setItem(5, st("minecraft:apple", 4)); // the player's own moves show at once
    vInv.setItem(11, undefined);
    ticks(1);
    assert.deepEqual([vc.getItem(5)?.typeId, vc.getItem(5)?.amount], ["minecraft:apple", 4]);
    assert.equal(vc.getItem(11), undefined);
    assert.ok(!logHas("apple"), "the player's own moves are not staff actions");
    vInv.setItem(12, st("minecraft:diamond_sword", 1, "Blade")); // non-stackable: told apart by what scripts read
    ticks(1);
    assert.equal(vc.getItem(12)?.nameTag, "Blade");
    vInv.setItem(12, st("minecraft:diamond_sword", 1, "Edge")); // renamed in place: same id, same amount
    ticks(1);
    assert.equal(vc.getItem(12)?.nameTag, "Edge", "the agreed copy's cached details never hide a change");
    assert.deepEqual(strayUi(all), []);
});

test("armour slots take only armour that fits, one at a time; what is refused comes straight back", () => {
    reset();
    fill();
    vEq.setEquipment(Head, undefined);
    const { vc } = startOpen(owner, victim);
    owner._cursor = st("minecraft:diamond_helmet");
    drop(owner, vc, 18); // onto the helmet outline: the outline comes onto the cursor
    assert.equal(owner._cursor.typeId, U.helmet);
    ticks(1);
    assert.equal(vEq.getEquipment(Head)?.typeId, "minecraft:diamond_helmet");
    assert.equal(owner._cursor, undefined, "the outline never stays on the cursor");
    assert.ok(logHas("put 1x minecraft:diamond_helmet into Victim's Helmet slot (chest view)"));

    owner._cursor = st("minecraft:dirt");
    drop(owner, vc, 19);
    ticks(1);
    assert.equal(vEq.getEquipment(Chest), undefined);
    assert.equal(vc.getItem(19).typeId, U.chestplate);
    assert.equal(ownerHas("minecraft:dirt"), 1, "handed back");
    assert.match(owner.hud.actionBar, /Only a chestplate or elytra fits/);

    owner._container.clearAll();
    owner._cursor = st("minecraft:dirt");
    drop(owner, vc, 18); // dirt onto the worn helmet: a swap the slot refuses
    assert.equal(owner._cursor?.typeId, "minecraft:diamond_helmet", "(the screen swapped them)");
    ticks(1);
    assert.equal(vEq.getEquipment(Head)?.typeId, "minecraft:diamond_helmet", "refused: the helmet stays on");
    assert.equal(owner._cursor, undefined, "taken back off the cursor");
    assert.equal(ownerHas("minecraft:dirt"), 1, "the dirt came back");
    assert.equal(vc.getItem(18)?.typeId, "minecraft:diamond_helmet");
    assert.equal(count("minecraft:diamond_helmet", all), 1);

    owner._cursor = st("minecraft:carved_pumpkin", 2);
    drop(owner, vc, 18);
    ticks(1);
    assert.equal(vEq.getEquipment(Head)?.typeId, "minecraft:diamond_helmet", "two at once: refused");
    assert.equal(ownerHas("minecraft:carved_pumpkin"), 2);
    owner._container.clearAll();
    owner._cursor = st("minecraft:carved_pumpkin");
    drop(owner, vc, 18); // one pumpkin onto the helmet: fits, the helmet comes off onto the cursor
    ticks(1);
    assert.equal(vEq.getEquipment(Head)?.typeId, "minecraft:carved_pumpkin", "a head item fits the helmet slot");
    assert.equal(owner._cursor?.typeId, "minecraft:diamond_helmet");
    assert.ok(logHas("took 1x minecraft:diamond_helmet from Victim (chest view, Helmet slot)"));
    assert.equal(count("minecraft:diamond_helmet", all), 1);
    stash(owner);
    owner._cursor = st("minecraft:elytra");
    drop(owner, vc, 19);
    ticks(1);
    owner._cursor = st("tnt:botas_end");
    drop(owner, vc, 21);
    ticks(1);
    assert.equal(vEq.getEquipment(Chest)?.typeId, "minecraft:elytra");
    assert.equal(vEq.getEquipment(Feet)?.typeId, "tnt:botas_end", "custom armour by its own slot");
    owner._cursor = st("tnt:botas_end");
    drop(owner, vc, 20);
    ticks(1);
    assert.equal(vEq.getEquipment(Legs), undefined, "boots do not fit the leggings slot");
    assert.equal(ownerHas("tnt:botas_end"), 1);

    // the offhand takes what the game takes; when setEquipment says no, nothing changes
    const base = victim.getComponent;
    victim.getComponent = (id) => {
        const c = base(id);
        if (id !== "minecraft:equippable") return c;
        return { ...c, setEquipment: (slot, s) => (slot === Offhand && s ? false : c.setEquipment(slot, s)) };
    };
    try {
        owner._container.clearAll();
        owner._cursor = st("minecraft:stick");
        drop(owner, vc, 22); // stick onto the totem: the totem comes onto the cursor
        ticks(1);
    } finally {
        victim.getComponent = base;
    }
    assert.equal(vEq.getEquipment(Offhand)?.typeId, "minecraft:totem_of_undying", "the totem stays");
    assert.equal(owner._cursor, undefined);
    assert.equal(ownerHas("minecraft:stick"), 1, "the refused stick came back");
    assert.equal(count("minecraft:totem_of_undying", all), 1);
    assert.equal(vc.getItem(22)?.typeId, "minecraft:totem_of_undying");
    owner._cursor = st("minecraft:arrow", 16); // anything the game accepts goes in
    drop(owner, vc, 22);
    ticks(1);
    assert.equal(vEq.getEquipment(Offhand)?.typeId, "minecraft:arrow");
    assert.equal(owner._cursor?.typeId, "minecraft:totem_of_undying");
    assert.ok(!logHas("could not be taken back"));
});

test("both sides change one slot in the same tick: the player wins and the admin's move is undone", () => {
    reset();
    fill();
    const { vc } = startOpen(owner, victim);
    pickUp(owner, vc, 0); // the admin takes 5 diamonds while the player uses 2
    vInv.setItem(0, st("minecraft:diamond", 3));
    ticks(1);
    assert.equal(owner._cursor, undefined, "taken back from the cursor");
    assert.equal(vInv.getItem(0).amount, 3);
    assert.equal(vc.getItem(0).amount, 3, "the viewer shows the player's slot");
    assert.equal(count("minecraft:diamond", all), 3);

    pickUp(owner, vc, 9); // touch: what was taken went straight into the admin's inventory
    stash(owner);
    vInv.setItem(9, st("minecraft:cobblestone", 60));
    ticks(1);
    assert.equal(ownerHas("minecraft:cobblestone"), 0, "taken back from the inventory");
    assert.equal(count("minecraft:cobblestone", all), 60);

    owner._cursor = st("minecraft:diamond", 13); // 10 of the admin's own + 3 just picked up
    vc.setItem(0, undefined);
    vInv.setItem(0, st("minecraft:diamond", 1));
    ticks(1);
    assert.equal(owner._cursor, undefined);
    assert.equal(ownerHas("minecraft:diamond"), 10, "only the 3 taken go; the rest lands in the inventory");
    assert.equal(count("minecraft:diamond", all), 11);

    owner._container.clearAll();
    owner._cursor = st("minecraft:gold_ingot", 4); // the admin puts gold where the player puts a stick
    drop(owner, vc, 2);
    vInv.setItem(2, st("minecraft:stick"));
    ticks(1);
    assert.equal(vInv.getItem(2)?.typeId, "minecraft:stick");
    assert.equal(vc.getItem(2)?.typeId, "minecraft:stick");
    assert.equal(ownerHas("minecraft:gold_ingot"), 4, "the gold came back");
    assert.ok(!logHas("could not be taken back"));
});

test("filler, info, labels and buttons never leave the viewer: cursor, inventory, ground, swaps", () => {
    reset();
    fill();
    const { vc } = startOpen(owner, victim);
    pickUp(owner, vc, 23);
    ticks(1);
    assert.equal(vc.getItem(23)?.typeId, U.info, "back in its cell");
    assert.equal(owner._cursor, undefined, "and gone from the cursor");
    pickUp(owner, vc, 19); // an empty-armour outline picked up on its own
    ticks(1);
    assert.equal(vc.getItem(19)?.typeId, U.chestplate);
    assert.equal(owner._cursor, undefined);
    owner._cursor = st("minecraft:apple", 2);
    drop(owner, vc, 23); // the admin's own item dropped on the info cell
    ticks(1);
    assert.equal(vc.getItem(23)?.typeId, U.info);
    assert.equal(ownerHas("minecraft:apple"), 2, "back to the admin");
    vc.setItem(3, st(U.filler)); // a stray filler dragged into an empty cell
    ticks(1);
    assert.equal(vc.getItem(3), undefined);
    assert.equal(vInv.getItem(3), undefined, "never written to the player");

    for (const p of [owner, plain]) {
        p._container.setItem(5, st(U.helmet)); // reached an inventory (touch moves it there)
        H.fireAfter("playerInventoryItemChange", { player: p, itemStack: p._container.getItem(5), slot: 5 });
        assert.equal(p._container.getItem(5), undefined, `${p.name}: removed at once`);
    }
    const e = H.dimension().spawnItem(st(U.close), { x: 10, y: 70, z: 11 });
    H.fireAfter("entitySpawn", { entity: e, cause: "Spawned" });
    assert.equal(e.isValid, false, "a dropped one is removed as it lands");
    assert.deepEqual(strayUi(all), []);
});

test("pages: next / previous, the ender chest (locked slots read-only, never echest's lock item), back, close", () => {
    reset();
    fill();
    victim._ender.setItem(0, st("minecraft:gold_block", 9));
    for (let i = 3; i < 27; i++) victim._ender.setItem(i, st("sg:locked_slot"));
    const { s, vc, view } = startOpen(owner, victim);
    pickUp(owner, vc, 24);
    ticks(1);
    assert.equal(s.page, "inv2");
    assert.equal(owner._cursor, undefined, "the button went back");
    assert.equal(vc.getItem(2)?.typeId, "minecraft:iron_ingot", "inventory slot 21 = cell 2");
    assert.equal(vc.getItem(17)?.typeId, "minecraft:emerald", "slot 36 = cell 17");
    assert.equal(vc.getItem(18)?.typeId, "minecraft:netherite_helmet", "the same armour row");
    assert.equal(vc.getItem(24)?.typeId, U.prev);
    pickUp(owner, vc, 2);
    ticks(1);
    assert.equal(vInv.getItem(20), undefined);
    assert.ok(logHas("took 32x minecraft:iron_ingot from Victim (chest view, Inventory slot 21)"));
    stash(owner);
    pickUp(owner, vc, 24);
    ticks(1);
    assert.equal(s.page, "inv1");
    pickUp(owner, vc, 25);
    ticks(1);
    assert.equal(s.page, "ender1");
    assert.equal(vc.getItem(0)?.typeId, "minecraft:gold_block");
    for (let k = 3; k < 18; k++) assert.equal(vc.getItem(k)?.typeId, U.locked, `cell ${k}`);
    assert.ok(!vc.__slots.some((x) => x?.typeId === "sg:locked_slot"), "echest's lock item never shows");
    owner._cursor = st("minecraft:apple");
    drop(owner, vc, 5);
    ticks(1);
    assert.equal(victim._ender.getItem(5)?.typeId, "sg:locked_slot", "locked: read-only");
    assert.equal(vc.getItem(5)?.typeId, U.locked);
    assert.equal(ownerHas("minecraft:apple"), 1);
    pickUp(owner, vc, 0);
    ticks(1);
    assert.equal(victim._ender.getItem(0), undefined);
    assert.ok(logHas("took 9x minecraft:gold_block from Victim (chest view, Ender chest slot 1)"));
    stash(owner);
    victim._ender.setItem(3, undefined); // slot 4 bought while the view is open
    ticks(1);
    assert.equal(vc.getItem(3), undefined, "an ordinary cell now");
    owner._cursor = st("minecraft:apple");
    drop(owner, vc, 3);
    ticks(1);
    assert.equal(victim._ender.getItem(3)?.typeId, "minecraft:apple");
    pickUp(owner, vc, 24);
    ticks(1);
    assert.equal(s.page, "ender2");
    assert.equal(vc.getItem(0)?.typeId, U.locked, "ender slot 19");
    assert.equal(vc.getItem(9)?.typeId, U.filler);
    pickUp(owner, vc, 25);
    ticks(1);
    assert.equal(s.page, "inv1", "back to the inventory");
    pickUp(owner, vc, 26);
    ticks(1);
    assert.equal(chest.sessionOf(owner.id), undefined, "Close ends the session");
    assert.equal(view.isValid, false);
    assert.equal(viewers().length, 0);
    assert.deepEqual(strayUi(all), []);
    assert.equal(count("minecraft:gold_block", all), 9);
});

test("nothing above threw or logged a [SkyGen] failure", () => {
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), []);
    const bad = H.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception|threw)/i.test(w));
    assert.deepEqual(bad, []);
});

await run();

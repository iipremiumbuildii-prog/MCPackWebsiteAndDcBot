// Boss gates, REMOVING (bosses/gates_remove.js, the adoption in gates_store.js) and class SHRINE removal
// (classes/shrines.js) - the owner: "I also still cant delete the minecraft shrines". A removed gate must
// stay removed: entity gone, record gone, never spawned again by the watch. Covered: Remove Nearest (to the
// gate's edge, the actual entity before a stale record), Remove Gate on its admin screen and on the gate's
// own menu, a hand-/summoned gate (adopted on sight, then removable like any gate), a gate removed while its
// chunk was unloaded or while its block was loaded but its entity not yet (removed when it shows up), Remove
// All Gates with its confirm, and class shrines removed from the Shrine Tool, Admin > Classes > Shrines and
// by an admin breaking the block. From ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.boss_gates_remove.test.mjs
// NOT covered: a /summon in a chunk no player ever comes within 48 blocks of before Remove All (never seen,
// so never adopted: it is a plain stray until a player comes near, then it is adopted - remove it then).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack } from "../mock/server.js";
import { arena, capture, clean, dim, ga, gates, gd, H, join, near, OW, place, plain, rm, settle, store, tap, ui } from "./boss_gates_lib.mjs";

const { buttonText } = await import("../../BP/scripts/core/ui.js");
const shrines = await import("../../BP/scripts/classes/shrines.js");
const classAdmin = await import("../../BP/scripts/classes/index.js");
const { CLASSES } = await import("../../BP/scripts/classes/data.js");
const { SHRINE_TOOL_ID } = await import("../../BP/scripts/classes/items.js");

/** Run the watch a few times, and the interval too: a removed gate must not come back. */
function watchHard() {
    for (let i = 0; i < 4; i++) gates.watchGates();
    H.runTicks(gates.WATCH_TICKS * 3);
}
const gatesAt = (type, at, r = 3) => near(type, at, r);

test("Remove Nearest (to the gate's edge) and Remove Gate on its admin screen: gone for good, never re-created", async () => {
    const op = join("RmNear", { op: true });
    arena(op, 14);
    const { gate, entity } = place(op, "seedstone_colossus");
    const pos = store.posOf(gate);
    // far away: refused, nothing changes
    const far = join("RmNearFar", { op: true });
    ui.pick(far, buttonText("Remove Nearest\n§7within 8 blocks"));
    ui.respond(far, { canceled: true });
    await ga.openGatesAdmin(far, undefined);
    await settle();
    assert.ok(far.messages.some((m) => /No boss gate within 8 blocks/.test(plain(m))), far.messages.join("|"));
    assert.ok(entity.isValid && store.gateById(gate.id));
    // 10 blocks from its origin, 7 from the edge of its 6-wide box: in reach
    op.location = { x: pos.x, y: 65, z: pos.z + 10 };
    ui.pick(op, buttonText("Remove Nearest\n§7within 8 blocks"));
    ui.respond(op, { canceled: true });
    await ga.openGatesAdmin(op, undefined);
    await settle();
    assert.equal(entity.isValid, false, "the entity is gone");
    assert.equal(store.gateById(gate.id), undefined, "and the record");
    watchHard();
    assert.equal(gatesAt("sg:gate_colossus", pos).length, 0, "never spawned again");
    // Remove Gate on its admin screen, with a confirm
    op.location = { x: pos.x + 300, y: 65, z: pos.z };
    arena(op);
    const two = place(op, "hollow_wraith");
    ui.pick(op, buttonText("Remove Gate\n§7takes it away"));
    ui.respond(op, { selection: 1 });
    ui.respond(op, { canceled: true }); // back on the boss's list
    await ga.openGateEdit(op, two.gate, () => ga.openBossGates(op, gd.gateOfBoss("hollow_wraith"), undefined));
    await settle();
    assert.equal(two.entity.isValid, false);
    assert.equal(store.gatesOfBoss("hollow_wraith").length, 0);
    watchHard();
    assert.equal(gatesAt("sg:gate_wraith", store.posOf(two.gate)).length, 0, "never spawned again");
    clean();
});

test("Remove Gate on the gate's own menu; the actual entity beats a stale record; a non-admin can't", async () => {
    const op = join("RmMenu", { op: true });
    arena(op);
    const { gate, entity } = place(op, "demon_lord");
    const pleb = join("RmMenuPleb", { at: { x: op.location.x + 2.5, z: op.location.z - 0.5 } });
    const pform = await capture(pleb, () => tap(pleb, entity));
    assert.ok(!pform.buttons.some((b) => /Remove/.test(plain(b.text))), "players get no Remove");
    H.runTicks(12);
    ui.pick(op, buttonText("Remove Gate\n§7admin: take it away"));
    ui.respond(op, { selection: 1 }); // the confirm: Remove
    tap(op, entity);
    await settle();
    assert.equal(entity.isValid, false, "removed from its own menu");
    assert.equal(store.gateById(gate.id), undefined);
    watchHard();
    assert.equal(gatesAt("sg:gate_demon_king", store.posOf(gate)).length, 0);
    // a record whose entity went missing 7 blocks away, and a stray gate right next to the admin: the stray goes
    const ghost = place(op, "shadow_golem");
    ghost.entity.remove();
    const stray = H.spawnEntity("sg:gate_wraith", OW, { x: op.location.x - 3, y: 65, z: op.location.z });
    assert.deepEqual(rm.removeNearest(op), { ok: true, name: "Gate of the Hollow Wraith" });
    assert.equal(stray.isValid, false, "the gate the admin stands next to");
    assert.ok(store.gateById(ghost.gate.id), "the stale record is next");
    assert.deepEqual(rm.removeNearest(op), { ok: true, name: "Gate of the Shadow Golem" });
    assert.equal(store.gatesOfBoss("shadow_golem").length, 0);
    watchHard();
    assert.equal(gatesAt("sg:gate_shadow_golem", store.posOf(ghost.gate)).length, 0);
    clean();
});

test("a gate made with /summon is adopted on sight (menu, price, Remove) and removed for good", async () => {
    const op = join("RmSummon", { op: true });
    arena(op);
    const at = { x: Math.floor(op.location.x) + 0.5, y: 65, z: Math.floor(op.location.z) + 6.5 };
    const hand = H.spawnEntity("sg:gate_ender_warlord", OW, at);
    hand.setRotation({ x: 0, y: 170 });
    gates.watchGates();
    const id = hand.getDynamicProperty(store.GATE_PROP);
    const rec = store.gateById(id);
    assert.ok(rec, "adopted: it has a record and carries its id");
    assert.deepEqual([rec.boss, rec.x, rec.z, rec.rot], ["ender_warlord", at.x, at.z, 180]);
    assert.equal(store.costOf(rec).price, 1750, "the boss's default price");
    gates.watchGates();
    assert.equal(gatesAt("sg:gate_ender_warlord", at).length, 1, "kept as it is, not doubled");
    // its menu now has the admin buttons; Remove Gate takes it away for good
    const form = await capture(op, () => tap(op, hand));
    assert.ok(form.buttons.some((b) => plain(b.text).startsWith("Gate Settings")));
    H.runTicks(12);
    ui.pick(op, buttonText("Remove Gate\n§7admin: take it away"));
    ui.respond(op, { selection: 1 });
    tap(op, hand);
    await settle();
    assert.equal(hand.isValid, false);
    assert.equal(store.gateById(id), undefined);
    watchHard();
    assert.equal(gatesAt("sg:gate_ender_warlord", at).length, 0, "not back");
    // a tap on a gate that is not registered yet adopts it there and then (the menu works at once)
    const tapped = H.spawnEntity("sg:gate_colossus", OW, { x: at.x + 20, y: 65, z: at.z });
    const f2 = await capture(op, () => tap(op, tapped));
    assert.equal(plain(f2.title), "Gate of the Seedstone Colossus");
    assert.ok(store.gateById(tapped.getDynamicProperty(store.GATE_PROP)), "adopted by the tap");
    rm.removeGateEntity(tapped);
    assert.equal(tapped.isValid, false);
    clean();
});

test("removed while unloaded, or while its block was loaded but its entity not yet: removed when it shows up", () => {
    const op = join("RmLate", { op: true });
    arena(op);
    const { gate, entity } = place(op, "hollow_wraith");
    const pos = store.posOf(gate);
    // the block is loaded but the entity is not (the engine loads entities after blocks)
    entity.isValid = false;
    assert.equal(rm.removeGate(gate.id), true);
    assert.equal(store.gateById(gate.id), undefined);
    assert.equal(store.goneGates().length, 1, "remembered: its entity was not seen go");
    entity.isValid = true; // ...and now it loads
    gates.watchGates();
    assert.equal(entity.isValid, false, "removed the moment the pack sees it");
    assert.equal(store.goneGates().length, 0);
    watchHard();
    assert.equal(gatesAt("sg:gate_wraith", pos).length, 0);
    // a leftover that stands off its old spot (moved by a structure copy): its removed id is enough
    const two = place(op, "hollow_wraith");
    two.entity.isValid = false;
    rm.removeGate(two.gate.id);
    two.entity.isValid = true;
    two.entity.location = { x: pos.x + 9, y: 65, z: pos.z };
    gates.watchGates();
    assert.equal(two.entity.isValid, false, "removed wherever it stands");
    clean();
});

test("Remove All Gates (with a confirm): every record and every loaded gate entity; unloaded ones when they load", async () => {
    const op = join("RmAll", { op: true });
    arena(op, 30);
    store.setAllowMore(true);
    const a = place(op, "demon_lord");
    op.location = { x: op.location.x + 12, y: 65, z: op.location.z };
    const b = place(op, "shadow_golem");
    const stray = H.spawnEntity("sg:gate_wraith", OW, { x: op.location.x + 12, y: 65, z: op.location.z });
    gates.watchGates(); // the /summon is adopted
    assert.equal(store.allGates().length, 3);
    // one far away in an unloaded chunk
    const farOp = join("RmAllFar", { op: true });
    arena(farOp);
    const c = place(farOp, "seedstone_colossus");
    const cpos = store.posOf(c.gate);
    const [cx, cz] = [Math.floor(cpos.x / 16), Math.floor(cpos.z / 16)];
    H.markUnloaded(OW, cx, cz);
    c.entity.isValid = false;
    farOp.location = { x: farOp.location.x + 900, y: 65, z: farOp.location.z };
    // Cancel keeps everything
    ui.pick(op, buttonText("Remove All Gates\n§7every gate, for good"));
    ui.respond(op, { selection: 0 });
    ui.respond(op, { canceled: true });
    await ga.openGatesAdmin(op, undefined);
    await settle();
    assert.equal(store.allGates().length, 4);
    // Remove All
    ui.pick(op, buttonText("Remove All Gates\n§7every gate, for good"));
    ui.respond(op, { selection: 1 });
    ui.respond(op, { canceled: true });
    await ga.openGatesAdmin(op, undefined);
    await settle();
    assert.equal(store.allGates().length, 0, "no records left");
    assert.ok(!a.entity.isValid && !b.entity.isValid && !stray.isValid, "every loaded gate entity is gone");
    assert.ok(op.messages.some((m) => /Removed 4 gates/.test(plain(m))), op.messages.join("|"));
    // the unloaded one loads, a player comes near: removed
    c.entity.isValid = true;
    H.markLoaded(OW, cx, cz);
    farOp.location = { x: cpos.x, y: 65, z: cpos.z - 8 };
    watchHard();
    assert.equal(c.entity.isValid, false, "removed once loaded");
    assert.equal(gatesAt("sg:gate_colossus", cpos).length, 0);
    store.setAllowMore(false);
    clean();
});

// ------------------------------------------------------------------------------------------ class shrines
function shrineBlock(op, dx) {
    const pos = { x: Math.floor(op.location.x) + dx, y: 64, z: Math.floor(op.location.z) + 2 };
    H.setBlock(OW, pos, "minecraft:lodestone");
    return pos;
}

test("class shrines: removed from the Shrine Tool, from Admin > Classes > Shrines, and by an admin breaking the block", async () => {
    const op = join("ShrineRm", { op: true });
    const pleb = join("ShrinePleb", { at: { x: op.location.x + 3, z: op.location.z } });
    const [A, B, C] = CLASSES;
    // the Shrine Tool: tap the shrine, Remove this shrine
    const p1 = shrineBlock(op, 0);
    shrines.placeShrine(OW, p1, A.id, "minecraft:lodestone");
    const tool = new ItemStack(SHRINE_TOOL_ID, 1);
    op.getComponent("minecraft:inventory").container.setItem(0, tool);
    ui.pick(op, "§cRemove this shrine");
    H.fireBefore("playerInteractWithBlock", { player: op, block: dim.getBlock(p1), dimension: dim, itemStack: tool, blockFace: "Up", isFirstEvent: true });
    await settle();
    assert.equal(shrines.shrineAt(OW, p1), undefined, "removed with the tool");
    assert.ok(op.messages.some((m) => /Shrine removed/.test(plain(m))));
    // Admin > Classes & PvP > Classes > Shrines > the shrine > Remove shrine
    const p2 = shrineBlock(op, 2);
    const s2 = shrines.placeShrine(OW, p2, B.id, "minecraft:lodestone");
    ui.pick(op, "Shrines\n§8list, teleport, remove");
    ui.pick(op, `${B.color}${B.name}\n§8${s2.x} ${s2.y} ${s2.z}`);
    ui.pick(op, "§cRemove shrine");
    ui.respond(op, { canceled: true }); // the list again
    ui.respond(op, { canceled: true }); // (Back from the list re-opens Classes)
    await classAdmin.openClassAdmin(op, undefined);
    await settle();
    ui.clear();
    assert.equal(shrines.shrineAt(OW, p2), undefined, "removed from the admin list");
    // a player can't break one; an admin breaking it removes the shrine with the block
    const p3 = shrineBlock(op, 4);
    shrines.placeShrine(OW, p3, C.id, "minecraft:lodestone");
    const ev = H.fireBefore("playerBreakBlock", { player: pleb, block: dim.getBlock(p3), dimension: dim });
    assert.equal(ev.cancel, true, "a player can't break a shrine");
    H.runTicks(3);
    assert.ok(shrines.shrineAt(OW, p3), "still a shrine");
    const ev2 = H.fireBefore("playerBreakBlock", { player: op, block: dim.getBlock(p3), dimension: dim });
    assert.notEqual(ev2.cancel, true);
    H.setBlock(OW, p3, "minecraft:air"); // the break goes through
    H.runTicks(3);
    assert.equal(shrines.shrineAt(OW, p3), undefined, "the shrine went with its block");
    assert.ok(op.messages.some((m) => /removed with its block/.test(plain(m))), op.messages.join("|"));
    // an admin break another handler cancelled (the block stays): the shrine stays too
    const p4 = shrineBlock(op, 6);
    shrines.placeShrine(OW, p4, A.id, "minecraft:lodestone");
    H.fireBefore("playerBreakBlock", { player: op, block: dim.getBlock(p4), dimension: dim });
    H.runTicks(3);
    assert.ok(shrines.shrineAt(OW, p4), "block still there: still a shrine");
    shrines.removeShrine(shrines.shrineAt(OW, p4));
    clean();
});

await run();

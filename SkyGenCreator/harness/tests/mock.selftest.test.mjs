// Is the mock itself honest? Run with: node --import ../register.mjs harness/tests/mock.selftest.test.mjs
import assert from "node:assert/strict";
import { test, run, assertThrows, assertRejects } from "./lib.mjs";
import { world, system, ItemStack, BlockPermutation, __harness } from "../mock/server.js";
import { ModalFormData, __uiHarness } from "../mock/server-ui.js";

test("unknown after-event name is undefined, not a working subscribe()", () => {
    assert.equal(world.afterEvents.itemUseOn, undefined, "itemUseOn is not a real after-event");
    assert.equal(world.beforeEvents.madeUpEvent, undefined, "a name the typings do not have is undefined");
    // The pack runs on the BETA API (2.11.0-beta): these two are real there.
    assert.equal(typeof world.beforeEvents.chatSend?.subscribe, "function", "chatSend is a beta before-event");
    assert.equal(typeof world.beforeEvents.playerPlaceBlock?.subscribe, "function", "so is before-playerPlaceBlock");
});

test("early-execution violation throws (module top level cannot touch world state)", () => {
    assert.equal(__harness.phase, "early", "test process should still be in early phase before startup/worldLoad fire");
    assertThrows(() => world.getAllPlayers(), "early-execution violation", "World.getAllPlayers() should throw before worldLoad");
    assertThrows(() => world.getDimension("minecraft:overworld"), "early-execution violation", "World.getDimension() should throw early");
    assertThrows(() => world.scoreboard.getObjective("x") ?? world.scoreboard.addObjective("x"), "early-execution violation", "Scoreboard.addObjective() should throw early");
    // EARLY-OK members must NOT throw
    system.run(() => {});
    world.beforeEvents.playerBreakBlock.subscribe(() => {});
});

test("read-only violation throws inside a before-event dispatch", () => {
    __harness.fireStartup();
    __harness.fireWorldLoad();
    let caught = null;
    world.beforeEvents.playerBreakBlock.subscribe((ev) => {
        try {
            __harness.dimension().setBlockType(ev.block.location, "minecraft:air"); // NO-READONLY
        } catch (e) {
            caught = e;
        }
    });
    const p = __harness.addPlayer({ name: "Reader" });
    __harness.setBlock("minecraft:overworld", { x: 5, y: 65, z: 5 }, "minecraft:stone");
    const block = __harness.dimension().getBlock({ x: 5, y: 65, z: 5 });
    __harness.fireBefore("playerBreakBlock", { player: p, block });
    assert.ok(caught, "setBlockType() should have thrown while dispatching a before-event");
    assert.match(caught.message, /read-only violation/);
});

test("system.run() defers past the read-only excursion, so the same change succeeds a tick later", () => {
    const before = __harness.dimension().getBlock({ x: 6, y: 65, z: 6 })?.typeId;
    world.beforeEvents.playerBreakBlock.subscribe((ev) => {
        system.run(() => __harness.dimension().setBlockType(ev.block.location, "minecraft:diamond_block"));
    });
    __harness.setBlock("minecraft:overworld", { x: 6, y: 65, z: 6 }, "minecraft:stone");
    const block = __harness.dimension().getBlock({ x: 6, y: 65, z: 6 });
    const p2 = __harness.addPlayer({ name: "Deferrer" });
    __harness.fireBefore("playerBreakBlock", { player: p2, block });
    const errs = __harness.runTicks(1);
    assert.equal(errs.length, 0, "the deferred system.run() callback should not throw");
    assert.equal(__harness.dimension().getBlock({ x: 6, y: 65, z: 6 }).typeId, "minecraft:diamond_block");
    assert.notEqual(before, "minecraft:diamond_block");
});

test("StructureManager.createFromWorld throws over the 64x384x64 limit", () => {
    __harness.setBlock("minecraft:overworld", { x: 0, y: 0, z: 0 }, "minecraft:stone");
    assertThrows(
        () => world.structureManager.createFromWorld("too-big", __harness.dimension(), { x: 0, y: 0, z: 0 }, { x: 70, y: 0, z: 0 }),
        "exceeds the 64x384x64 limit",
        "a 71-wide structure should be rejected",
    );
    // a legal size must still work
    const s = world.structureManager.createFromWorld("fine", __harness.dimension(), { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 });
    assert.equal(s.size.x, 2);
});

test("BlockPermutation.resolve rejects an id @minecraft/vanilla-data does not know", () => {
    assertThrows(() => BlockPermutation.resolve("sg:totally_made_up"), "not a valid block", "an unknown block id should throw, as in game");
    assert.equal(BlockPermutation.resolve("minecraft:stone").typeId, "minecraft:stone");
});

test("dynamic property strings over 32767 bytes throw", () => {
    const p = __harness.addPlayer({ name: "Chunky" });
    assertThrows(() => p.setDynamicProperty("big", "x".repeat(32768)), "32767 bytes");
    p.setDynamicProperty("ok", "x".repeat(32767)); // exactly at the limit must succeed
});

test("ItemStack.setDynamicProperty throws on a stackable (maxAmount > 1) item", () => {
    const stack = new ItemStack("minecraft:diamond", 1);
    assert.equal(stack.isStackable, true);
    assertThrows(() => stack.setDynamicProperty("x", 1), "stackable item");
    const tool = new ItemStack("sg:wand", 1);
    assert.equal(tool.isStackable, false);
    tool.setDynamicProperty("x", 1); // must not throw on a non-stackable tool
});

test("ModalFormData rejects the 1.x (bare string) option-argument shape", () => {
    const modal = new ModalFormData().title("t");
    assertThrows(() => modal.textField("label", "placeholder", "not an options object"), "1.x signature", "textField's third arg must be an options object in 2.0.0");
    assertThrows(() => modal.toggle("label", true), "1.x signature", "toggle's second arg must be an options object in 2.0.0");
    modal.textField("ok", "ph", { defaultValue: "x" }); // the real 2.0.0 shape must work
});

test("an unanswered form fails - it must not silently auto-cancel and look fine", async () => {
    __uiHarness.clear();
    const p = __harness.addPlayer({ name: "Ghost" });
    const modal = new ModalFormData().title("unanswered");
    modal.textField("l", "ph", { defaultValue: "" });
    const res = await modal.show(p); // nothing queued
    assert.equal(res.canceled, true);
    assert.ok(__uiHarness.hasUnansweredForm(), "showing a form with nothing queued must be flagged as a test failure");
    const message = __uiHarness.takeUnansweredFailure();
    assert.match(message, /unanswered/i);
    assert.equal(__uiHarness.hasUnansweredForm(), false, "the flag should clear once taken");
});

run();

// scenario.anticheat_items_fp2 - the ITEMS group's safety nets (anticheat/items_taken.js,
// items_creative.js landSafely, world/protect.js refund): everything taken can be given back (now or
// on the next join, from the Taken Items screen), a flying player the Creative Lock sends back is put
// on the ground or at spawn instead of dropping into the void, and a placement refunded at a zone edge
// keeps its gen marking. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.anticheat_items_fp2.test.mjs
// NOT covered: the real engine's fall damage and effects (the mock's addEffect is a stub - the test
// checks where the player ends up and the movement exemption).
import { addPlayer, assert, fresh, gameModeBefore, H, ItemStack, M, setBlock, setCfg, settle, setupAntiCheat, ticks, ui, vl } from "./anticheat_lib.mjs";
import { EnchantmentTypes } from "../mock/server.js";
import { run, test } from "./lib.mjs";

await setupAntiCheat();
const items = await import("../../BP/scripts/anticheat/items.js");
const scan = await import("../../BP/scripts/anticheat/items_scan.js");
const pack = await import("../../BP/scripts/anticheat/items_pack.js");
const taken = await import("../../BP/scripts/anticheat/items_taken.js");
const permit = await import("../../BP/scripts/anticheat/items_permit.js");
const creative = await import("../../BP/scripts/anticheat/items_creative.js");
const { deleteKey, saveJSON } = await import("../../BP/scripts/core/db.js");
const { isGenItem, tagGenItem } = await import("../../BP/scripts/core/genitem.js");
const regions = await import("../../BP/scripts/world/regions.js");
await import("../../BP/scripts/world/protect.js");
const { ILLEGAL, ENCHANT, STACK, CREATIVE } = items;
const core = M.core;

const inv = (p) => p.getComponent("minecraft:inventory").container;
function give(p, id, amount = 1) {
    const c = inv(p);
    const slot = c.firstEmptySlot();
    c.setItem(slot, new ItemStack(id, amount));
    return slot;
}
function count(p, id) {
    let n = 0;
    for (let i = 0; i < inv(p).size; i++) if (inv(p).getItem(i)?.typeId === id) n += inv(p).getItem(i).amount;
    return n;
}
const lastEntry = () => taken.takenList().at(-1);
function reset() {
    fresh();
    pack.clearPackMemory();
    scan.refreshPackItems();
}

// --- Taken Items ------------------------------------------------------------------------------------

test("everything taken is written down; Give Back returns it and the next scan leaves it alone", () => {
    reset();
    const p = addPlayer("Unlucky");
    give(p, "minecraft:barrier", 64);
    give(p, "minecraft:command_block", 2);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:barrier"), 0);
    const e = lastEntry();
    assert.equal(e.n, p.name);
    assert.equal(e.c, ILLEGAL);
    assert.equal(e.s, "taken");
    assert.deepEqual(e.items.map((s) => [s.typeId, s.amount]), [["minecraft:barrier", 64], ["minecraft:command_block", 2]]);
    assert.ok(p.messages.some((m) => m.includes("staff can give it back")));
    const res = taken.giveBack(e.id, "Owner");
    assert.equal(res.ok, true);
    assert.equal(count(p, "minecraft:barrier"), 64);
    assert.equal(count(p, "minecraft:command_block"), 2);
    assert.equal(lastEntry().s, "returned");
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:barrier"), 64, "on the player's keep list now");
    assert.equal(vl(p, ILLEGAL), 1, "no second flag");
    assert.equal(taken.giveBack(e.id, "Owner").ok, false, "only once");
    ticks(1);
    assert.ok(M.logs.readLog("ac").some((x) => x.x.includes(`gave back to ${p.name}`)));
});

test("an offline player gets it back on their next join", () => {
    reset();
    const p = addPlayer("Away");
    give(p, "minecraft:mob_spawner", 3);
    items.scanPlayer(p);
    const e = lastEntry();
    H.removePlayer(p);
    const res = taken.giveBack(e.id, "Owner");
    assert.match(res.msg, /offline/);
    assert.equal(lastEntry().s, "pending");
    H.rejoinPlayer(p);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    ticks(1);
    assert.equal(count(p, "minecraft:mob_spawner"), 3);
    assert.equal(lastEntry().s, "returned");
});

test("an over-enchanted item comes back at the max level; a trimmed stack's extra comes back as normal stacks", () => {
    reset();
    H.setMaxStack("minecraft:ender_pearl", 16);
    const p = addPlayer("Smith");
    setCfg(ENCHANT, { fix: "delete" });
    const sword = new ItemStack("minecraft:diamond_sword", 1);
    sword._ench = new Map([["minecraft:sharpness", { type: EnchantmentTypes.get("minecraft:sharpness"), level: 10 }]]);
    inv(p).setItem(0, sword);
    setCfg(STACK, { fix: "trim" });
    inv(p).setItem(1, new ItemStack("minecraft:ender_pearl", 64));
    items.scanPlayer(p);
    assert.equal(inv(p).getItem(0), undefined);
    const list = taken.takenList().slice(-2);
    assert.deepEqual(list.map((x) => x.c).sort(), [ENCHANT, STACK].sort());
    for (const x of list) taken.giveBack(x.id, "Owner");
    const back = inv(p).__slots.find((s) => s?.typeId === "minecraft:diamond_sword");
    assert.equal(back.getComponent("minecraft:enchantable").getEnchantment("minecraft:sharpness").level, 5);
    const pearls = inv(p).__slots.filter((s) => s?.typeId === "minecraft:ender_pearl").map((s) => s.amount);
    assert.deepEqual(pearls, [16, 16, 16, 16]);
    assert.equal(permit.keptItems(p).size, 0, "nothing illegal: no keep list entry needed");
    items.scanPlayer(p);
    assert.equal(inv(p).__slots.filter((s) => s?.typeId === "minecraft:ender_pearl").length, 4, "all legal now");
});

test("the Taken Items screen: an admin taps an entry and gives it back; a player gets no screen", async () => {
    reset();
    const admin = addPlayer("Admin", { admin: true });
    const p = addPlayer("Victim");
    give(p, "minecraft:light_block_3", 5);
    items.scanPlayer(p);
    ui.pick(admin, "§lTaken Items§r\n§7give items back");
    ui.respond(admin, { selection: 0 }); // the newest entry
    ui.respond(admin, { selection: 1 }); // Give Back
    ui.respond(admin, { canceled: true }); // the list again
    ui.respond(admin, { canceled: true }); // the check screen again
    await M.menu.openCheck(admin, ILLEGAL, () => undefined);
    await settle();
    assert.equal(count(p, "minecraft:light_block_3"), 5);
    assert.equal(lastEntry().by, admin.name);
    assert.equal(taken.openTaken(p, () => undefined), undefined);
    const jig = () => [{ stack: new ItemStack("minecraft:jigsaw", 1), amount: 1 }];
    for (let i = 0; i < 20; i++) taken.recordTaken(p, ILLEGAL, jig(), true);
    assert.equal(taken.takenList().filter((x) => x.p === p.id).length, taken.PER_PLAYER, "one player cannot flood the list");
    for (let c = 0; c < 15; c++) {
        const q = addPlayer(`Crowd${c}`);
        for (let i = 0; i < 5; i++) taken.recordTaken(q, ILLEGAL, jig(), true);
    }
    assert.equal(taken.takenList().length, taken.TAKEN_MAX, "only the newest are kept");
});

// --- Creative Lock: a safe landing ------------------------------------------------------------------

function flyer(name, location) {
    const p = addPlayer(name, { gameMode: "Creative", location });
    p.isOnGround = false;
    p.isFlying = true;
    return p;
}

test("a flying player sent back over the void lands at spawn (the server's /spawn, else the world spawn)", () => {
    reset();
    const p = flyer("Flyer", { x: 500.5, y: 120, z: 500.5 });
    items.scanPlayer(p);
    assert.equal(p.getGameMode(), "Survival");
    assert.deepEqual(p.location, { x: 0, y: 65, z: 0 }, "no /spawn set: the world spawn");
    assert.equal(core.isExempt(p, "move"), true, "the movement checks do not see the teleport as a cheat");
    saveJSON("warps", { spawn: { dim: "minecraft:overworld", pos: { x: 100.5, y: 70, z: 100.5 }, rot: { x: 0, y: 90 } }, warps: {} });
    try {
        const q = flyer("Flyer", { x: 500.5, y: 120, z: 500.5 });
        items.scanPlayer(q);
        assert.deepEqual(q.location, { x: 100.5, y: 70, z: 100.5 });
    } finally {
        deleteKey("warps");
    }
});

test("over an island: put on the ground below; a small drop or a player on the ground is not moved", () => {
    reset();
    setBlock({ x: 10, y: 60, z: 10 }, "minecraft:stone");
    const high = flyer("High", { x: 10.5, y: 90, z: 10.5 });
    items.scanPlayer(high);
    assert.deepEqual(high.location, { x: 10.5, y: 61, z: 10.5 });
    const low = flyer("Low", { x: 10.5, y: 63, z: 10.5 });
    items.scanPlayer(low);
    assert.deepEqual(low.location, { x: 10.5, y: 63, z: 10.5 }, "2 blocks: harmless");
    const grounded = addPlayer("Standing", { gameMode: "Creative", location: { x: 900.5, y: 65, z: 900.5 } });
    items.scanPlayer(grounded);
    assert.deepEqual(grounded.location, { x: 900.5, y: 65, z: 900.5 });
    assert.equal(grounded.getGameMode(), "Survival");
    setBlock({ x: 20, y: 60, z: 20 }, "minecraft:lava");
    const lava = flyer("Lava", { x: 20.5, y: 90, z: 20.5 });
    items.scanPlayer(lava);
    assert.deepEqual(lava.location, { x: 0, y: 65, z: 0 }, "lava below is not a landing");
    assert.equal(creative.landSafely(grounded), false);
});

test("the creative lock cancels a change and blames nobody: no VL however often it happens", () => {
    reset();
    const p = addPlayer("Helper");
    for (let i = 0; i < 30; i++) gameModeBefore(p, "Creative");
    assert.equal(vl(p, CREATIVE), 0);
});

// --- keep list ------------------------------------------------------------------------------------

test("console gives: which player a command names (quoted names, selectors, replaceitem); junk is ignored", () => {
    reset();
    const a = addPlayer("Ann");
    const b = addPlayer("Bob");
    permit.keepCommandGive(`give ${a.name} minecraft:barrier 5`);
    permit.keepCommandGive(`/replaceitem entity "${b.name}" slot.hotbar 0 bedrock`);
    permit.keepCommandGive("give NoSuchPlayer jigsaw");
    permit.keepCommandGive("say give me bedrock");
    permit.keepCommandGive("tp @a 0 0 0");
    assert.deepEqual([...permit.keptItems(a)], ["minecraft:barrier"]);
    assert.deepEqual([...permit.keptItems(b)], ["minecraft:bedrock"]);
    permit.keepCommandGive("give @a structure_void");
    assert.ok(permit.keptItems(a).has("minecraft:structure_void") && permit.keptItems(b).has("minecraft:structure_void"));
    permit.clearKeptItems(a);
    assert.equal(permit.keptItems(a).size, 0);
});

// --- world/protect.js refund ---------------------------------------------------------------------

test("a placement undone at a no-build zone edge hands back the HELD item: a gen-marked bedrock stays marked (and legal)", () => {
    reset();
    const dim = H.dimension();
    regions.createRegion("acnobuild", dim, { x: 4000, y: 60, z: 4000 }, { x: 4009, y: 69, z: 4009 });
    regions.setFlag("acnobuild", "build", false);
    const p = addPlayer("Edge", { location: { x: 3999.5, y: 61, z: 4000.5 } });
    inv(p).setItem(0, tagGenItem(new ItemStack("minecraft:bedrock", 1), "Bedrock")); // the last one in the stack
    const spot = { x: 4001, y: 61, z: 4001 };
    H.fireBefore("playerPlaceBlock", { player: p, block: dim.getBlock(spot), dimension: dim, face: "Up", faceLocation: { x: 0.5, y: 1, z: 0.5 }, permutationToPlace: { type: { id: "minecraft:bedrock" } } });
    inv(p).setItem(0, undefined); // the engine used the item up
    setBlock(spot, "minecraft:bedrock");
    H.fireAfter("playerPlaceBlock", { player: p, block: dim.getBlock(spot), dimension: dim });
    assert.equal(dim.getBlock(spot).typeId, "minecraft:air", "undone");
    const back = inv(p).__slots.find((s) => s?.typeId === "minecraft:bedrock");
    assert.equal(back?.amount, 1);
    assert.equal(isGenItem(back), true, "still marked");
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:bedrock"), 1, "so Illegal Items leaves it");
});

await run();

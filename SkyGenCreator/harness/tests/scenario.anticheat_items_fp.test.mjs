// scenario.anticheat_items_fp - Illegal Items against the honest paths the review found taking
// players' things (anticheat/items_scan.js, items_pack.js, items_permit.js, items_creative.js):
// creative leftovers of builders / staff-given creative, pack items whose kit / code / reward is gone,
// Discord gives, gen products after gen marking comes back on, a KOTH team name posing as an item id,
// the alert signature, and the cost of scanning legitimate pack items. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.anticheat_items_fp.test.mjs
// NOT covered: the real engine firing playerInventoryItemChange when a kit is claimed (the tests fire
// it where the engine would) and a real /give run from the Discord console (the mock's runCommand has
// no /give: the test puts the item in the inventory the way the command would).
import { addPlayer, assert, cfg, flagsFor, fresh, gameModeAfter, H, ItemStack, setCfg, settle, setupAntiCheat, ticks, ui, vl, world } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

await setupAntiCheat();
const items = await import("../../BP/scripts/anticheat/items.js");
const scan = await import("../../BP/scripts/anticheat/items_scan.js");
const pack = await import("../../BP/scripts/anticheat/items_pack.js");
const list = await import("../../BP/scripts/anticheat/items_list.js");
const permit = await import("../../BP/scripts/anticheat/items_permit.js");
const kits = await import("../../BP/scripts/world/kits.js");
const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");
const { deleteKey, flushAll, loadJSON, saveJSON } = await import("../../BP/scripts/core/db.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { openGameMode } = await import("../../BP/scripts/staff/tools.js");
const { giveItemTo } = await import("../../BP/scripts/discord/give.js");
const { handleConsole } = await import("../../BP/scripts/discord/actions.js");
const { ILLEGAL, CREATIVE } = items;

const inv = (p) => p.getComponent("minecraft:inventory").container;
function give(p, id, amount = 1) {
    const c = inv(p);
    const slot = c.firstEmptySlot();
    c.setItem(slot, new ItemStack(id, amount));
    return slot;
}
// What the engine fires when a slot changes (the mock does not fire it on its own).
function changed(p, slot, before) {
    H.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(slot), beforeItemStack: before, slot, inventoryType: "Inventory" });
}
function count(p, id) {
    let n = 0;
    for (let i = 0; i < inv(p).size; i++) if (inv(p).getItem(i)?.typeId === id) n += inv(p).getItem(i).amount;
    return n;
}
function takeOut(p, id) {
    for (let i = 0; i < inv(p).size; i++) if (inv(p).getItem(i)?.typeId === id) inv(p).setItem(i, undefined);
}
function reset() {
    fresh();
    pack.clearPackMemory();
    scan.refreshPackItems();
}

// --- 1. creative leftovers --------------------------------------------------------------------------

test("a builder (allowed creative) keeps the barriers and light blocks they built with after going back to survival", () => {
    reset();
    const b = addPlayer("Builder", { gameMode: "Creative", tags: ["sgbuilder"] });
    give(b, "minecraft:barrier", 64);
    give(b, "minecraft:light_block_15", 16);
    gameModeAfter(b, "Survival");
    items.scanPlayer(b);
    assert.equal(count(b, "minecraft:barrier"), 64);
    assert.equal(count(b, "minecraft:light_block_15"), 16);
    assert.equal(vl(b, ILLEGAL), 0, "no flag");
    // still theirs when builders lose creative later: what they carried out was kept for them
    setCfg(CREATIVE, { builders: false });
    items.scanPlayer(b);
    assert.equal(count(b, "minecraft:barrier"), 64);
    give(b, "minecraft:jigsaw", 1);
    items.scanPlayer(b);
    assert.equal(count(b, "minecraft:jigsaw"), 0, "what they never had in creative is still caught");
});

test("staff Game Mode: what the player held leaving creative stays, so does a listed item they put in a chest while in creative", async () => {
    reset();
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("Helper");
    ui.pick(mod, "Creative");
    await openGameMode(mod, { id: p.id, name: p.name }, () => undefined);
    await settle();
    gameModeAfter(p, "Creative", "Survival");
    give(p, "minecraft:barrier", 32);
    const s = give(p, "minecraft:structure_void", 4);
    changed(p, s); // taken from the creative menu
    takeOut(p, "minecraft:structure_void"); // ...and put in a chest
    gameModeAfter(p, "Survival", "Creative"); // the pass ends here
    assert.equal(permit.hasCreativePass(p), false);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:barrier"), 32, "carried out of creative with permission");
    give(p, "minecraft:structure_void", 4); // back out of the chest
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:structure_void"), 4);
    assert.equal(vl(p, ILLEGAL), 0);
    assert.deepEqual([...permit.keptItems(p)].sort(), ["minecraft:barrier", "minecraft:structure_void"]);
});

test("a player the lock sends back keeps nothing; with the lock off, whoever an admin put in creative keeps what they had", () => {
    reset();
    const p = addPlayer("Sneaky", { gameMode: "Creative" });
    give(p, "minecraft:barrier", 8);
    changed(p, 0);
    items.scanPlayer(p); // the lock puts them back in survival, the same scan takes the barrier
    gameModeAfter(p, "Survival", "Creative");
    assert.equal(count(p, "minecraft:barrier"), 0);
    assert.equal(permit.keptItems(p).size, 0);
    setCfg(CREATIVE, { on: false });
    const q = addPlayer("Guest", { gameMode: "Creative" });
    give(q, "minecraft:barrier", 8);
    gameModeAfter(q, "Survival", "Creative");
    items.scanPlayer(q);
    assert.equal(count(q, "minecraft:barrier"), 8, "nobody policed creative: an admin put them there");
});

// --- 2. pack items whose source is gone -----------------------------------------------------------------

test("event kit: spawn eggs claimed stay after the admin deletes the kit; the removed list takes them again", () => {
    reset();
    const p = addPlayer("Claimer");
    kits.saveKit("Event", { items: [kits.snapshotItem(new ItemStack("minecraft:pig_spawn_egg", 8))], armor: {} });
    assert.equal(kits.claimKit(p, "Event").ok, true);
    changed(p, 0);
    ticks(1); // the engine's inventory change queues a scan: it reads the kit
    assert.equal(count(p, "minecraft:pig_spawn_egg"), 8);
    kits.deleteKit("Event");
    ticks(200);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:pig_spawn_egg"), 8, "the kit is gone, the eggs are not");
    assert.equal(vl(p, ILLEGAL), 0);
    assert.deepEqual(pack.packMemory(), ["minecraft:pig_spawn_egg"]);
    give(p, "minecraft:cow_spawn_egg", 1);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:cow_spawn_egg"), 0, "an egg no kit ever had is still caught");
    // the admin decides pig eggs go after all
    assert.equal(list.addListedId("pig_spawn_egg", "extra"), "");
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:pig_spawn_egg"), 0);
    // ...but while a kit hands them out NOW, they stay even on the removed list
    ticks(1); // a kit is claimed at the earliest a tick after it was saved
    kits.saveKit("Event2", { items: [kits.snapshotItem(new ItemStack("minecraft:pig_spawn_egg", 1))], armor: {} });
    try {
        ticks(1);
        give(p, "minecraft:pig_spawn_egg", 3);
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:pig_spawn_egg"), 3);
    } finally {
        kits.deleteKit("Event2");
    }
});

test("a daily-reward command and a redeem code that change later: what was handed out stays", () => {
    reset();
    saveJSON("social_daily_settings", { rewards: [{ type: "command", command: "give {player} mob_spawner 1" }] });
    saveJSON("quests_codes", { next: 2, list: [{ id: 1, code: "SPRING", rewards: [{ type: "item", item: { typeId: "minecraft:trial_spawner", amount: 1 } }] }] });
    try {
        const p = addPlayer("Daily");
        give(p, "minecraft:mob_spawner", 1);
        give(p, "minecraft:trial_spawner", 1);
        items.scanPlayer(p);
        deleteKey("social_daily_settings");
        deleteKey("quests_codes");
        ticks(200);
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:mob_spawner"), 1);
        assert.equal(count(p, "minecraft:trial_spawner"), 1);
        assert.equal(vl(p, ILLEGAL), 0);
    } finally {
        deleteKey("social_daily_settings");
        deleteKey("quests_codes");
    }
});

test("with Illegal Items OFF the pack's items are still remembered (once a minute), so turning it on later takes nothing", () => {
    reset();
    setCfg(ILLEGAL, { on: false });
    kits.saveKit("Spawners", { items: [kits.snapshotItem(new ItemStack("minecraft:mob_spawner", 2))], armor: {} });
    const p = addPlayer("Early");
    give(p, "minecraft:mob_spawner", 2);
    ticks(1300);
    kits.deleteKit("Spawners");
    setCfg(ILLEGAL, { on: true });
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:mob_spawner"), 2);
});

// --- 3. Discord -------------------------------------------------------------------------------------

test("Discord: give.item and a console give stay with THAT player; packages and parked gives count as pack items", () => {
    reset();
    const buyer = addPlayer("Buyer");
    const other = addPlayer("Other");
    assert.equal(giveItemTo(buyer, { item: "minecraft:zombie_spawn_egg", amount: 2 }).ok, true);
    give(other, "minecraft:zombie_spawn_egg", 2);
    items.scanPlayer(buyer);
    items.scanPlayer(other);
    assert.equal(count(buyer, "minecraft:zombie_spawn_egg"), 2, "a purchase handed out from Discord");
    assert.equal(count(other, "minecraft:zombie_spawn_egg"), 0, "not a pass for everyone");
    handleConsole({ command: `give "${buyer.name}" barrier 3`, by: "Staff" });
    give(buyer, "minecraft:barrier", 3); // what the /give does
    handleConsole({ command: "execute as @a run give @s light_block_7 1", by: "Staff" });
    give(other, "minecraft:light_block_7", 1);
    items.scanPlayer(buyer);
    items.scanPlayer(other);
    assert.equal(count(buyer, "minecraft:barrier"), 3);
    assert.equal(count(other, "minecraft:light_block_7"), 1, "a selector gives every online player");
    assert.equal(vl(buyer, ILLEGAL), 0);
    saveJSON("discord_packages", { list: [{ id: "donor", name: "Donor", rewards: [{ type: "item", item: { typeId: "minecraft:vault", amount: 1 } }] }] });
    saveJSON("discord_pending", { list: [{ c: 7, t: "give.item", k: "give bedrock", n: "give bedrock", d: { item: "trial_spawner", amount: 1 }, at: 0, by: "minecraft:jigsaw" }] });
    try {
        scan.refreshPackItems();
        assert.equal(scan.isPackItemId("minecraft:vault"), true, "a Discord package");
        assert.equal(scan.isPackItemId("minecraft:trial_spawner"), true, "a parked give (bare id)");
        assert.equal(scan.isPackItemId("minecraft:bedrock"), false, "the target's NAME is not an item");
        assert.equal(scan.isPackItemId("minecraft:jigsaw"), false, "nor is the staff member's");
    } finally {
        deleteKey("discord_packages");
        deleteKey("discord_pending");
    }
});

// --- 4. gen marking ---------------------------------------------------------------------------------

test("gen marking off, then on again: the unmarked products mined meanwhile stay - deleted custom types too", () => {
    reset();
    flushAll();
    const types = loadJSON("gentypes", {});
    saveJSON("gentypes", { ...types, removed: { old_vault: { block: "minecraft:vault", product: "minecraft:vault" } } });
    try {
        setSetting("genTagDrops", false);
        const p = addPlayer("Miner");
        give(p, "minecraft:bedrock", 12); // the legacy Bedrock gen, unmarked
        give(p, "minecraft:vault", 2); // a custom gen type deleted since
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:bedrock"), 12);
        assert.equal(count(p, "minecraft:vault"), 2);
        setSetting("genTagDrops", true);
        ticks(200);
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:bedrock"), 12, "marking back on: what was mined unmarked is not confiscated");
        assert.equal(count(p, "minecraft:vault"), 2);
        assert.equal(vl(p, ILLEGAL), 0);
        assert.equal(pack.gensOffSeen(), true);
        give(p, "minecraft:jigsaw", 1);
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:jigsaw"), 0, "no gen makes it");
        // the admin can still say "unmarked bedrock goes" - only while marking is on
        list.addListedId("bedrock", "extra");
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:bedrock"), 0);
    } finally {
        setSetting("genTagDrops", true);
        saveJSON("gentypes", types);
    }
});

test("marking off is noticed by the round robin even with Illegal Items off", () => {
    reset();
    setCfg(ILLEGAL, { on: false });
    setSetting("genTagDrops", false);
    try {
        ticks(10);
        assert.equal(pack.gensOffSeen(), true);
    } finally {
        setSetting("genTagDrops", true);
    }
});

// --- validity: player-written text, alert signature, cost ---------------------------------------------

test("a KOTH team named like an item id holding a hill makes nothing legal; the hill's own rewards count", () => {
    reset();
    saveJSON("koth", {
        hills: [
            { id: 1, name: "minecraft:jigsaw", rewards: [{ type: "item", item: { typeId: "minecraft:trial_spawner", amount: 1 } }], holder: { key: "t:1", kind: "team", id: 1, name: "minecraft:command_block" } },
            { id: 2, name: "East", rewards: [], holder: { key: "t:2", kind: "team", id: 2, name: "give barrier bedrock" } },
        ],
        afkZones: [],
        cfg: {},
        afk: {},
        event: { ends: 0, by: "minecraft:structure_block" },
    });
    try {
        scan.refreshPackItems();
        const p = addPlayer("Holder");
        for (const id of ["command_block", "barrier", "bedrock", "jigsaw", "structure_block"]) give(p, `minecraft:${id}`, 1);
        give(p, "minecraft:trial_spawner", 1);
        items.scanPlayer(p);
        for (const id of ["command_block", "barrier", "bedrock", "jigsaw", "structure_block"]) assert.equal(count(p, `minecraft:${id}`), 0, id);
        assert.equal(count(p, "minecraft:trial_spawner"), 1, "a hill reward");
        assert.deepEqual(pack.packMemory(), ["minecraft:trial_spawner"]);
    } finally {
        deleteKey("koth");
    }
});

test("alert: placing one block or using one egg of a flagged stack is not a new finding", () => {
    reset();
    setCfg(ILLEGAL, { action: "alert" });
    const p = addPlayer("Placer");
    const slot = give(p, "minecraft:bedrock", 10);
    items.scanPlayer(p);
    assert.equal(vl(p, ILLEGAL), 1);
    const before = inv(p).getItem(slot);
    inv(p).setItem(slot, new ItemStack("minecraft:bedrock", 9));
    assert.equal(scan.worthAScan(inv(p).getItem(slot), before), false, "a count change queues no scan");
    items.scanPlayer(p);
    inv(p).setItem(slot, new ItemStack("minecraft:bedrock", 30));
    items.scanPlayer(p);
    assert.equal(vl(p, ILLEGAL), 1, "same item, other count: the same finding");
    assert.equal(flagsFor(ILLEGAL, p).length, 1);
});

test("cost: a pack item is answered from the cached list - no store re-read, no forced save; a real cheat item reads once a tick", () => {
    reset();
    kits.saveKit("Eggs", { items: [kits.snapshotItem(new ItemStack("minecraft:zombie_spawn_egg", 16))], armor: {} });
    flushAll();
    const realGet = world.getDynamicProperty;
    let reads = 0;
    world.getDynamicProperty = (key) => {
        if (key === "sg:kits") reads++;
        return realGet.call(world, key);
    };
    try {
        const p = addPlayer("Farmer");
        const slot = give(p, "minecraft:zombie_spawn_egg", 16);
        items.scanPlayer(p);
        assert.equal(reads, 1, "the first scan reads the stores once");
        for (let i = 0; i < 10; i++) {
            ticks(5);
            items.scanPlayer(p);
        }
        assert.equal(reads, 1, "every later scan in the next 5 s trusts the cached yes");
        assert.equal(count(p, "minecraft:zombie_spawn_egg"), 16);
        assert.equal(scan.worthAScan(inv(p).getItem(slot), undefined), false, "a known pack item queues no scan");
        const q = addPlayer("Cheat");
        const r = addPlayer("Cheat2");
        give(q, "minecraft:jigsaw", 1);
        give(r, "minecraft:jigsaw", 1);
        items.scanPlayer(q);
        items.scanPlayer(r);
        assert.equal(reads, 2, "a miss reads again before taking anything - once for both players this tick");
        assert.equal(count(q, "minecraft:jigsaw") + count(r, "minecraft:jigsaw"), 0);
    } finally {
        world.getDynamicProperty = realGet;
        kits.deleteKit("Eggs");
    }
});

test("defaults: block where a mistake can be undone (Taken Items), alert for Fast Eat, never a punishment", () => {
    for (const id of [ILLEGAL, items.ENCHANT, items.STACK, CREATIVE]) assert.equal(cfg(id).action, "block", id);
    assert.equal(cfg(items.FAST_EAT).action, "alert");
    for (const id of [ILLEGAL, items.ENCHANT, items.STACK, CREATIVE, items.FAST_EAT]) assert.equal(cfg(id).punish, "none", id);
    assert.equal(cfg(items.STACK).fix, "split");
});

await run();

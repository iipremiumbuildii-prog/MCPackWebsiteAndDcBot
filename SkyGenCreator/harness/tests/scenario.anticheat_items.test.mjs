// scenario.anticheat_items - the ITEMS group's Illegal Items check (anticheat/items.js, items_scan.js,
// items_list.js): what is taken away, what never is (gen products, gen eggs, anything a kit / crate /
// reward hands out, ids on the allow list), off / alert / block, the exemptions, the light round-robin
// scan and the inventory-change queue, the Item List screen, and that the default list holds nothing a
// pack feature hands out. Enchantments, stacks, the creative lock and fast eat:
// scenario.anticheat_items_more. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.anticheat_items.test.mjs
// NOT covered: shulker boxes / bundles (the game does not show scripts what is inside an item), the
// ender chest (no script access in 2.11), the cursor slot.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { acLog, addPlayer, assert, cfg, flagsFor, fresh, H, ItemStack, M, setCfg, settle, setupAntiCheat, ticks, ui, vl } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

await setupAntiCheat();
const items = await import("../../BP/scripts/anticheat/items.js");
const scan = await import("../../BP/scripts/anticheat/items_scan.js");
const list = await import("../../BP/scripts/anticheat/items_list.js");
const pack = await import("../../BP/scripts/anticheat/items_pack.js");
const { tagGenItem } = await import("../../BP/scripts/core/genitem.js");
const { deleteKey, saveJSON } = await import("../../BP/scripts/core/db.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const kits = await import("../../BP/scripts/world/kits.js");
const core = M.core;
const ILLEGAL = items.ILLEGAL;

const inv = (p) => p.getComponent("minecraft:inventory").container;
function give(p, id, amount = 1, slot) {
    const c = inv(p);
    const at = slot ?? c.firstEmptySlot();
    c.setItem(at, new ItemStack(id, amount));
    return at;
}
function count(p, id) {
    let n = 0;
    for (let i = 0; i < inv(p).size; i++) {
        const s = inv(p).getItem(i);
        if (s?.typeId === id) n += s.amount;
    }
    return n;
}
const logText = () => acLog().map((e) => e.x).join("\n");

// The pack's item memory (items_pack.js EVER) only grows in a world: each test starts without it.
function reset() {
    fresh();
    pack.clearPackMemory();
    scan.refreshPackItems();
}

test("block (default): command blocks and a barrier are taken away, the log names each id and count", () => {
    reset();
    const p = addPlayer("Hacker");
    give(p, "minecraft:command_block", 3);
    give(p, "minecraft:barrier", 64);
    give(p, "minecraft:diamond", 5);
    const res = items.scanPlayer(p);
    assert.equal(res.illegal, 2);
    assert.equal(count(p, "minecraft:command_block"), 0);
    assert.equal(count(p, "minecraft:barrier"), 0);
    assert.equal(count(p, "minecraft:diamond"), 5, "an ordinary item stays");
    assert.equal(vl(p, ILLEGAL), 1, "one flag per scan, however many stacks");
    assert.match(flagsFor(ILLEGAL, p)[0].d, /command_block x3 \+1 more/);
    ticks(1);
    assert.match(logText(), /items removed: minecraft:command_block x3, minecraft:barrier x64/);
    assert.ok(p.messages.some((m) => m.includes("Removed from your inventory")), "the player is told");
});

test("every default family is caught: structure, jigsaw, light, bedrock, border/allow/deny, spawners, spawn eggs", () => {
    reset();
    const ids = ["structure_block", "structure_void", "jigsaw", "light_block_15", "bedrock", "border_block", "allow", "deny", "mob_spawner", "trial_spawner", "vault", "zombie_spawn_egg", "command_block_minecart"];
    const p = addPlayer("Collector");
    for (const id of ids) give(p, `minecraft:${id}`);
    items.scanPlayer(p);
    for (const id of ids) assert.equal(count(p, `minecraft:${id}`), 0, id);
});

test("honest inventory: survival items, an off-by-default family and lookalike ids stay, no flag", () => {
    reset();
    const p = addPlayer("Honest");
    const keep = ["minecraft:stone", "minecraft:oak_log", "minecraft:dragon_egg", "minecraft:reinforced_deepslate", "minecraft:light_gray_wool", "minecraft:egg", "minecraft:spawner_pickaxe_not_real"];
    for (const id of keep) give(p, id, 2);
    const res = items.scanPlayer(p);
    assert.equal(res.illegal, 0);
    for (const id of keep) assert.equal(count(p, id), 2, id);
    assert.equal(vl(p, ILLEGAL), 0);
    // the "other" family is a toggle: on, reinforced deepslate goes
    setCfg(ILLEGAL, { catOther: true });
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:reinforced_deepslate"), 0);
});

test("armour and off-hand slots are scanned too", () => {
    reset();
    const p = addPlayer("Wearer");
    const eq = p.getComponent("minecraft:equippable");
    eq.setEquipment("Head", new ItemStack("minecraft:barrier", 1));
    eq.setEquipment("Offhand", new ItemStack("minecraft:structure_void", 1));
    eq.setEquipment("Chest", new ItemStack("minecraft:iron_chestplate", 1));
    items.scanPlayer(p);
    assert.equal(eq.getEquipment("Head"), undefined);
    assert.equal(eq.getEquipment("Offhand"), undefined);
    assert.equal(eq.getEquipment("Chest")?.typeId, "minecraft:iron_chestplate");
});

test("alert: flagged once, nothing taken, the same finding is not flagged again every scan", () => {
    reset();
    setCfg(ILLEGAL, { action: "alert" });
    const p = addPlayer("Watched");
    give(p, "minecraft:bedrock", 10);
    items.scanPlayer(p);
    items.scanPlayer(p);
    ticks(100);
    assert.equal(count(p, "minecraft:bedrock"), 10, "alert never takes anything");
    assert.equal(vl(p, ILLEGAL), 1, "VL counts the finding, not how often the scan looked");
    give(p, "minecraft:barrier", 1);
    items.scanPlayer(p);
    assert.equal(vl(p, ILLEGAL), 2, "something new is a new flag");
    assert.equal(acLog().some((e) => e.n === p.name && e.x.includes("items removed")), false);
});

test("off: nothing is looked at", () => {
    reset();
    setCfg(ILLEGAL, { on: false });
    const p = addPlayer("Free");
    give(p, "minecraft:bedrock", 1);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:bedrock"), 1);
    assert.equal(vl(p, ILLEGAL), 0);
});

test("exemptions: creative, admin (unless Test me), ac:bypass, exempt('all')", () => {
    reset();
    // a builder: the Creative Lock lets builders stay in creative (a plain player would be put back in survival first)
    const creative = addPlayer("Builder", { gameMode: "Creative", tags: ["sgbuilder"] });
    const admin = addPlayer("Owner", { admin: true });
    const tagged = addPlayer("Trusted", { tags: ["ac:bypass"] });
    const exempted = addPlayer("Busy");
    for (const p of [creative, admin, tagged, exempted]) give(p, "minecraft:bedrock", 1);
    core.exempt(exempted, "all", 100);
    for (const p of [creative, admin, tagged, exempted]) items.scanPlayer(p);
    for (const p of [creative, admin, tagged, exempted]) assert.equal(count(p, "minecraft:bedrock"), 1, p.name);
    core.setTesterMode(admin, true);
    items.scanPlayer(admin);
    assert.equal(count(admin, "minecraft:bedrock"), 0, "Test me: the owner is checked like a player");
    core.setTesterMode(admin, false);
    ticks(101);
    items.scanPlayer(exempted);
    assert.equal(count(exempted, "minecraft:bedrock"), 0, "the exemption ran out");
});

test("pack items are never illegal: gen products, gen eggs, untagged products while gen tagging is off", () => {
    reset();
    const p = addPlayer("Miner");
    const product = tagGenItem(new ItemStack("minecraft:bedrock", 64), "Bedrock");
    inv(p).setItem(0, product);
    const egg = new ItemStack("minecraft:command_block", 1);
    egg.nameTag = "Command Block Generator";
    egg.setLore(["§7Place it to start a generator.", "§7Mine the block - it grows back.", "§8#command_block"]);
    inv(p).setItem(1, egg);
    inv(p).setItem(2, new ItemStack("minecraft:barrier", 2)); // untagged: a cheat
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:bedrock"), 64, "a legacy bedrock gen's drops stay (they carry the gen lore)");
    assert.equal(count(p, "minecraft:command_block"), 1, "a gen egg made of the vanilla block stays");
    assert.equal(count(p, "minecraft:barrier"), 0);
    // "Mark everything a gen produces" off: no mark to read, so whatever any gen type makes is let through
    setSetting("genTagDrops", false);
    try {
        scan.refreshPackItems();
        inv(p).setItem(3, new ItemStack("minecraft:barrier", 2));
        inv(p).setItem(4, new ItemStack("minecraft:light_block_3", 1)); // no gen makes light blocks
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:barrier"), 2, "the legacy barrier gen could have made it");
        assert.equal(count(p, "minecraft:light_block_3"), 0, "still caught: nothing in the pack makes it");
    } finally {
        setSetting("genTagDrops", true);
        scan.refreshPackItems();
    }
});

test("an item an admin set a kit, crate or reward to hand out is never taken (also a give command reward)", () => {
    reset();
    saveJSON("kits", { builder: { items: [{ typeId: "minecraft:barrier", amount: 16 }] } });
    saveJSON("social_daily_settings", { rewards: [{ type: "command", command: "give {player} structure_void 4" }] });
    try {
        scan.refreshPackItems();
        const p = addPlayer("Winner");
        give(p, "minecraft:barrier", 16);
        give(p, "minecraft:structure_void", 4);
        give(p, "minecraft:jigsaw", 1);
        items.scanPlayer(p);
        assert.equal(count(p, "minecraft:barrier"), 16, "the kit hands it out");
        assert.equal(count(p, "minecraft:structure_void"), 4, "the daily reward command hands it out");
        assert.equal(count(p, "minecraft:jigsaw"), 0, "nothing hands this out");
        assert.equal(scan.isPackItemId("structure_void"), true);
    } finally {
        deleteKey("kits");
        deleteKey("social_daily_settings");
        scan.refreshPackItems();
    }
});

test("the real kit flow: an admin saves a kit with barriers, a player claims it the same second - nothing taken", () => {
    reset();
    const p = addPlayer("Claimer");
    give(p, "minecraft:jigsaw", 1);
    items.scanPlayer(p); // the admin-reward list is read now - before the kit exists
    assert.equal(count(p, "minecraft:jigsaw"), 0);
    ticks(5);
    const b = new ItemStack("minecraft:barrier", 16);
    kits.saveKit("Walls", { items: [kits.snapshotItem(b)], armor: {} }); // not even flushed to the world yet
    assert.equal(kits.claimKit(p, "Walls").ok, true);
    H.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(0), slot: 0, inventoryType: "Hotbar" });
    ticks(1);
    assert.equal(count(p, "minecraft:barrier"), 16, "the scan read the kit list again before taking anything");
    give(p, "minecraft:jigsaw", 1);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:jigsaw"), 0, "and still takes what no kit hands out");
    kits.deleteKit("Walls");
});

test("an item that arrives is caught on the next tick (inventory change), long before the round robin", () => {
    reset();
    const p = addPlayer("Quick");
    items.scanPlayer(p); // just scanned: the round robin leaves this player alone for 2 s
    const slot = give(p, "minecraft:creeper_spawn_egg", 3);
    H.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(slot), beforeItemStack: undefined, slot, inventoryType: "Inventory" });
    ticks(1);
    assert.equal(count(p, "minecraft:creeper_spawn_egg"), 0);
    // an ordinary item change queues nothing
    const before = flagsFor(ILLEGAL, p).length;
    const s2 = give(p, "minecraft:cobblestone", 32);
    H.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(s2), slot: s2, inventoryType: "Inventory" });
    ticks(1);
    assert.equal(flagsFor(ILLEGAL, p).length, before);
    assert.equal(scan.worthAScan(new ItemStack("minecraft:cobblestone", 32)), false);
    assert.equal(scan.worthAScan(tagGenItem(new ItemStack("minecraft:bedrock", 1), "Bedrock")), false, "a gen product does not even queue a scan");
});

test("round robin: a few players per pass, everyone reached within seconds, nobody every tick", () => {
    reset();
    const players = Array.from({ length: 10 }, (_, i) => addPlayer(`Crowd${i}`));
    for (const p of players) give(p, "minecraft:bedrock", 1);
    ticks(10);
    const cleanAfterOne = players.filter((p) => count(p, "minecraft:bedrock") === 0).length;
    assert.ok(cleanAfterOne >= 1 && cleanAfterOne <= 2, `one pass scans at most 2 players (got ${cleanAfterOne})`);
    ticks(50);
    assert.equal(players.filter((p) => count(p, "minecraft:bedrock") === 0).length, 10, "all ten within 3 s");
    // a lone player is scanned at most every 2 s
    reset();
    const solo = addPlayer("Solo");
    ticks(10);
    give(solo, "minecraft:bedrock", 1);
    ticks(20);
    assert.equal(count(solo, "minecraft:bedrock"), 1, "not looked at again this soon (no event fired)");
    ticks(30);
    assert.equal(count(solo, "minecraft:bedrock"), 0);
});

test("a player who joins with an illegal item loses it on their first tick", () => {
    reset();
    const p = addPlayer("Joiner");
    items.scanPlayer(p);
    give(p, "minecraft:repeating_command_block", 2);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    ticks(1);
    assert.equal(count(p, "minecraft:repeating_command_block"), 0);
});

test("the Item List: added ids are taken, allowed ids stay even when their family is on", () => {
    reset();
    assert.equal(list.addListedId("tnt", "extra"), "");
    assert.equal(list.addListedId("minecraft:barrier", "allow"), "");
    assert.match(list.addListedId("not an id!", "extra"), /not an item id/);
    assert.match(list.addListedId("minecraft:no_such_item_xyz", "extra"), /no item/);
    assert.deepEqual(cfg(ILLEGAL).extra, ["minecraft:tnt"]);
    const p = addPlayer("Lister");
    give(p, "minecraft:tnt", 5);
    give(p, "minecraft:barrier", 5);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:tnt"), 0);
    assert.equal(count(p, "minecraft:barrier"), 5);
    // moving an id to the other list takes it off the first
    list.addListedId("minecraft:barrier", "extra");
    assert.deepEqual(cfg(ILLEGAL).allow, []);
    list.removeListedId("minecraft:barrier", "extra");
    list.removeListedId("minecraft:tnt", "extra");
    setCfg(ILLEGAL, { catBarrier: false });
    give(p, "minecraft:tnt", 1);
    items.scanPlayer(p);
    assert.equal(count(p, "minecraft:tnt"), 1, "off the list again");
    assert.equal(count(p, "minecraft:barrier"), 5, "family toggled off");
});

test("the Item List screen: add by id, add the held item, drop an entry - admins only", async () => {
    reset();
    const admin = addPlayer("Admin", { admin: true });
    ui.pick(admin, "§lAdd an Item§r\n§8type its id");
    ui.respond(admin, { formValues: ["tnt", 0] });
    ui.respond(admin, { canceled: true }); // the list again, closed
    await list.openItemList(admin, () => undefined);
    await settle();
    assert.deepEqual(cfg(ILLEGAL).extra, ["minecraft:tnt"]);
    inv(admin).setItem(admin.selectedSlotIndex, new ItemStack("minecraft:bedrock", 1));
    ui.pick(admin, "§lAdd Held Item§r\n§8the item in your hand");
    ui.respond(admin, { formValues: [1] });
    ui.respond(admin, { canceled: true });
    await list.openItemList(admin, () => undefined);
    await settle();
    assert.deepEqual(cfg(ILLEGAL).allow, ["minecraft:bedrock"]);
    ui.respond(admin, { selection: 2 }); // the first listed id: tnt
    ui.respond(admin, { canceled: true });
    await list.openItemList(admin, () => undefined);
    await settle();
    assert.deepEqual(cfg(ILLEGAL).extra, []);
    const player = addPlayer("Nobody");
    assert.equal(list.openItemList(player, () => undefined), undefined, "a non-admin gets no screen");
    // reached from the check's own page in the Anti-Cheat menu
    ui.pick(admin, "§lItem List§r\n§8add / allow item ids");
    ui.pick(admin, "§lAdd an Item§r\n§8type its id");
    ui.respond(admin, { formValues: ["jigsaw", 1] });
    ui.respond(admin, { canceled: true });
    await M.menu.openCheck(admin, ILLEGAL, () => undefined);
    await settle();
    assert.deepEqual(cfg(ILLEGAL).allow, ["minecraft:bedrock", "minecraft:jigsaw"]);
});

// --- the default list against the pack -----------------------------------------------------------------

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
function jsFiles(dir, out = []) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) jsFiles(p, out);
        else if (name.endsWith(".js")) out.push(p);
    }
    return out;
}
// Where a default id may be named without the pack handing it out: the shop's blacklist and price
// tables, the gen types (their products carry the gen lore), entity-type lists (the command block
// MINECART entity), the plot floor (allow / deny placed as blocks) and this check itself.
const WORDS = new Set(["allow", "deny"]);
const NOT_A_GIVE = /[\\/](anticheat|gens)[\\/]|[\\/]eco[\\/](blocks|price_[a-z_]+)\.js$|[\\/]upkeep[\\/]util\.js$|[\\/]world[\\/]protect\.js$|[\\/]plots[\\/]upgrade_build\.js$/;

test("the default list holds nothing a pack feature hands out (kits, crates, shop, quests, bosses, classes, perks...)", () => {
    const ids = [];
    for (const c of scan.CATEGORIES) if (c.on) for (const id of c.ids ?? []) ids.push(id);
    const hits = [];
    for (const file of jsFiles(join(ROOT, "BP/scripts"))) {
        if (NOT_A_GIVE.test(file)) continue;
        const text = readFileSync(file, "utf8");
        for (const id of ids) {
            // "allow" / "deny" are also ordinary words (a tpa deny, a zone flag): those two only with the namespace
            const ns = WORDS.has(id) ? "minecraft:" : "(minecraft:)?";
            if (new RegExp(`["'\`]${ns}${id}["'\`]`).test(text)) hits.push(`${id} in ${file.slice(ROOT.length)}`);
        }
        if (/minecraft:[a-z_]+_spawn_egg/.test(text)) hits.push(`a spawn egg in ${file.slice(ROOT.length)}`);
    }
    assert.deepEqual(hits, []);
    // the pack stores read for admin-made rewards are real store keys
    const all = jsFiles(join(ROOT, "BP/scripts")).map((f) => readFileSync(f, "utf8")).join("\n");
    for (const key of scan.PACK_STORES) assert.ok(all.includes(`new Store("${key}"`), `store "${key}" exists`);
});

await run();

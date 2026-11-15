// scenario.anticheat_items_more - the rest of the ITEMS group (anticheat/items.js, items_scan.js,
// items_creative.js, items_permit.js): Illegal Enchants, Oversized Stacks, the Creative Lock (with the
// staff menu's Game Mode pass, builders, moderators, spectate round trips; never a VL, staff get a
// notice) and Fast Eat (both sides of every threshold, two fast eats in 30 s, lag, chained eating, the
// block cooldown). Illegal Items: scenario.anticheat_items (+ _fp, _fp2 for the review's cases). Run
// from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.anticheat_items_more.test.mjs
// NOT covered: that the real game fires playerGameModeChange for a script's own setGameMode (the mock
// never fires it; the tests fire it where the engine would), and the game's real itemStartUse
// useDuration for food (the check takes the smaller of it and 32, so a wrong value only loosens it).
import { addPlayer, advanceMs, alertsTo, assert, cfg, flagsFor, fresh, gameModeAfter, gameModeBefore, GameMode, H, ItemStack, M, setCfg, settle, setupAntiCheat, ticks, ui, vl } from "./anticheat_lib.mjs";
import { EnchantmentTypes } from "../mock/server.js";
import { run, test } from "./lib.mjs";

await setupAntiCheat();
const items = await import("../../BP/scripts/anticheat/items.js");
const permit = await import("../../BP/scripts/anticheat/items_permit.js");
const { openGameMode } = await import("../../BP/scripts/staff/tools.js");
const core = M.core;
const { ENCHANT, STACK, CREATIVE, FAST_EAT } = items;

const inv = (p) => p.getComponent("minecraft:inventory").container;
const sharp = (level) => ({ type: EnchantmentTypes.get("minecraft:sharpness"), level });
// The mock's addEnchantment refuses a level above the max, as the game does - so a hacked item is built by hand.
function enchanted(id, list) {
    const s = new ItemStack(id, 1);
    s._ench = new Map(list.map((e) => [e.type.id, e]));
    return s;
}
const levelOf = (stack, id) => stack?.getComponent("minecraft:enchantable")?.getEnchantment(id)?.level;
const notices = (staff) => alertsTo(staff).filter((l) => l.includes("creative"));

// --- Illegal Enchants ---------------------------------------------------------------------------------

test("enchants: Sharpness 10 is lowered to 5 (block); Sharpness 5 - the max - is honest", () => {
    fresh();
    const p = addPlayer("Smith");
    inv(p).setItem(0, enchanted("minecraft:diamond_sword", [sharp(10)]));
    inv(p).setItem(1, enchanted("minecraft:iron_sword", [sharp(5)]));
    const res = items.scanPlayer(p);
    assert.equal(res.enchant, 1);
    assert.equal(levelOf(inv(p).getItem(0), "minecraft:sharpness"), 5, "lowered to the max, the sword stays");
    assert.equal(levelOf(inv(p).getItem(1), "minecraft:sharpness"), 5);
    assert.equal(vl(p, ENCHANT), 1);
    assert.match(flagsFor(ENCHANT, p)[0].d, /sharpness 10\/5 on diamond_sword/);
    items.scanPlayer(p);
    assert.equal(vl(p, ENCHANT), 1, "fixed: nothing to find the second time");
});

test("enchants: 'delete the item' takes it (logged), alert leaves it, off ignores it, armour is scanned", () => {
    fresh();
    const p = addPlayer("Smith");
    setCfg(ENCHANT, { fix: "delete" });
    inv(p).setItem(0, enchanted("minecraft:diamond_sword", [sharp(10)]));
    items.scanPlayer(p);
    assert.equal(inv(p).getItem(0), undefined);
    setCfg(ENCHANT, { fix: "lower", action: "alert" });
    inv(p).setItem(0, enchanted("minecraft:diamond_sword", [sharp(50)]));
    items.scanPlayer(p);
    assert.equal(levelOf(inv(p).getItem(0), "minecraft:sharpness"), 50, "alert only");
    assert.equal(vl(p, ENCHANT), 2);
    setCfg(ENCHANT, { on: false });
    const q = addPlayer("Other");
    inv(q).setItem(0, enchanted("minecraft:diamond_sword", [sharp(50)]));
    items.scanPlayer(q);
    assert.equal(vl(q, ENCHANT), 0);
    setCfg(ENCHANT, { on: true, action: "block" });
    const prot = { type: EnchantmentTypes.get("minecraft:protection"), level: 9 };
    p.getComponent("minecraft:equippable").setEquipment("Head", enchanted("minecraft:diamond_helmet", [prot]));
    items.scanPlayer(p);
    assert.equal(levelOf(p.getComponent("minecraft:equippable").getEquipment("Head"), "minecraft:protection"), 5);
});

// --- Oversized Stacks ---------------------------------------------------------------------------------

test("stacks (default 'split'): 64 ender pearls (they stack to 16) become four stacks of 16 - none lost; 16 is honest", () => {
    fresh();
    H.setMaxStack("minecraft:ender_pearl", 16);
    const p = addPlayer("Duper");
    assert.equal(cfg(STACK).fix, "split", "a misread costs nothing by default");
    inv(p).setItem(0, new ItemStack("minecraft:ender_pearl", 64));
    inv(p).setItem(1, new ItemStack("minecraft:ender_pearl", 16));
    inv(p).setItem(2, new ItemStack("minecraft:cobblestone", 64));
    const res = items.scanPlayer(p);
    assert.equal(res.stack, 1);
    const pearls = inv(p).__slots.filter((s) => s?.typeId === "minecraft:ender_pearl").map((s) => s.amount);
    assert.deepEqual(pearls, [16, 16, 16, 16, 16], "80 pearls, every one kept, none over 16");
    assert.equal(inv(p).getItem(2).amount, 64);
    assert.match(flagsFor(STACK, p)[0].d, /ender_pearl 64\/16/);
    assert.deepEqual(res.removed, [], "nothing taken");
});

test("stacks: 'trim' deletes the extra (logged, and kept for Give Back); alert leaves it; a totem stack of 2 is caught", () => {
    fresh();
    H.setMaxStack("minecraft:ender_pearl", 16);
    H.setMaxStack("minecraft:totem_of_undying", 1);
    const p = addPlayer("Trimmed");
    setCfg(STACK, { fix: "trim" });
    inv(p).setItem(0, new ItemStack("minecraft:ender_pearl", 64));
    items.scanPlayer(p);
    assert.equal(inv(p).getItem(0).amount, 16);
    ticks(1);
    assert.ok(M.logs.readLog("ac").some((e) => e.n === p.name && e.x.includes("minecraft:ender_pearl x48")));
    setCfg(STACK, { action: "alert" });
    inv(p).setItem(10, new ItemStack("minecraft:totem_of_undying", 2));
    items.scanPlayer(p);
    assert.equal(inv(p).getItem(10).amount, 2, "alert only");
    assert.equal(vl(p, STACK), 2);
});

test("an oversized stack arriving in a slot is fixed on the next tick", () => {
    fresh();
    H.setMaxStack("minecraft:snowball", 16);
    const p = addPlayer("Thrower");
    items.scanPlayer(p);
    inv(p).setItem(3, new ItemStack("minecraft:snowball", 99));
    H.fireAfter("playerInventoryItemChange", { player: p, itemStack: inv(p).getItem(3), slot: 3, inventoryType: "Inventory" });
    ticks(1);
    assert.equal(inv(p).getItem(3).amount, 16);
});

// --- Creative Lock ------------------------------------------------------------------------------------

test("creative lock: a change to creative is cancelled (block) with NO VL - staff get a notice; alert lets it through; off ignores it", () => {
    fresh();
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("Helper");
    const ev = gameModeBefore(p, "Creative"); // an admin's /gamemode c Helper - the client cannot do it itself
    assert.equal(ev.cancel, true);
    assert.equal(vl(p, CREATIVE), 0, "never blamed: no VL");
    assert.equal(flagsFor(CREATIVE, p).length, 0, "and no flag");
    ticks(1);
    assert.ok(p.messages.some((m) => m.includes("Creative mode is locked")));
    assert.equal(notices(mod).length, 1);
    assert.match(notices(mod)[0], /Helper\d+ was put in creative - kept in survival\. Staff > Game Mode allows it\./);
    assert.ok(M.logs.readLog("ac").some((e) => e.n === p.name && e.x.includes("Creative Lock")), "staff log line");
    gameModeBefore(p, "Creative");
    ticks(1);
    assert.equal(notices(mod).length, 1, "a repeat within 10 s (a command block) is not announced again");
    assert.equal(gameModeBefore(p, "Adventure").cancel, false, "other modes are not this check's business");
    assert.equal(gameModeBefore(p, "Spectator").cancel, false);
    setCfg(CREATIVE, { action: "alert" });
    ticks(200);
    assert.equal(gameModeBefore(p, "Creative").cancel, false);
    ticks(1);
    assert.equal(notices(mod).length, 2, "alert: told, not stopped");
    assert.equal(vl(p, CREATIVE), 0);
    setCfg(CREATIVE, { on: false });
    ticks(200);
    assert.equal(gameModeBefore(p, "Creative").cancel, false);
    ticks(1);
    assert.equal(notices(mod).length, 2);
});

test("creative lock: a player found in creative is put back in survival (or adventure), no VL", () => {
    fresh();
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("Joined", { gameMode: "Creative" }); // a creative-default world
    items.scanPlayer(p);
    assert.equal(p.getGameMode(), GameMode.Survival);
    assert.equal(vl(p, CREATIVE), 0);
    ticks(1);
    assert.match(notices(mod)[0], /was in creative - sent back to survival/);
    setCfg(CREATIVE, { sendTo: "adventure" });
    p._gameMode = GameMode.Creative;
    items.scanPlayer(p);
    assert.equal(p.getGameMode(), GameMode.Adventure);
    // alert: stays, staff are told once a minute, not every scan
    setCfg(CREATIVE, { action: "alert" });
    const q = addPlayer("Left", { gameMode: "Creative" });
    items.scanPlayer(q);
    ticks(100);
    items.scanPlayer(q);
    ticks(1);
    assert.equal(q.getGameMode(), GameMode.Creative);
    assert.equal(vl(q, CREATIVE), 0);
    const told = () => notices(mod).filter((l) => l.includes(q.name)).length;
    assert.equal(told(), 1);
    ticks(1200);
    items.scanPlayer(q);
    ticks(1);
    assert.equal(told(), 2, "a minute later: told again");
});

test("creative lock: admins, builders (toggle), moderators (toggle off by default), ac:bypass; Test me locks the owner", () => {
    fresh();
    const admin = addPlayer("Owner", { admin: true });
    const builder = addPlayer("Builder", { tags: ["sgbuilder"] });
    const mod = addPlayer("Mod", { staff: true });
    const tagged = addPlayer("Trusted", { tags: ["ac:bypass"] });
    assert.equal(gameModeBefore(admin, "Creative").cancel, false);
    assert.equal(gameModeBefore(builder, "Creative").cancel, false);
    assert.equal(gameModeBefore(tagged, "Creative").cancel, false);
    assert.equal(gameModeBefore(mod, "Creative").cancel, true, "moderators only through the staff menu");
    core.setTesterMode(admin, true);
    assert.equal(gameModeBefore(admin, "Creative").cancel, true, "Test me: an admin is not let through as a 'builder'");
    core.setTesterMode(admin, false);
    setCfg(CREATIVE, { staff: true, builders: false });
    assert.equal(gameModeBefore(mod, "Creative").cancel, false);
    assert.equal(gameModeBefore(builder, "Creative").cancel, true);
    core.exempt(builder, "all", 40);
    assert.equal(gameModeBefore(builder, "Creative").cancel, false, "exempt('all') silences it");
});

test("creative lock: the staff menu's Game Mode gives a pass that lasts until survival, through spectator", async () => {
    fresh();
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("Guest");
    ui.pick(mod, "Creative");
    await openGameMode(mod, { id: p.id, name: p.name }, () => undefined);
    await settle();
    assert.equal(p.getGameMode(), GameMode.Creative, "the staff menu put them in creative");
    assert.equal(permit.hasCreativePass(p), true);
    assert.equal(gameModeBefore(p, "Creative", GameMode.Survival).cancel, false, "the engine's before-event lets it through");
    items.scanPlayer(p);
    assert.equal(p.getGameMode(), GameMode.Creative, "and the scan leaves them there");
    gameModeAfter(p, "Spectator");
    assert.equal(permit.hasCreativePass(p), true, "spectating keeps it (endSpectate goes back to creative)");
    assert.equal(gameModeBefore(p, "Creative").cancel, false);
    gameModeAfter(p, "Creative");
    ui.pick(mod, "Survival");
    await openGameMode(mod, { id: p.id, name: p.name }, () => undefined);
    await settle();
    gameModeAfter(p, "Survival", GameMode.Creative); // what the engine fires after setGameMode
    assert.equal(permit.hasCreativePass(p), false, "back in survival: the pass is gone");
    assert.equal(gameModeBefore(p, "Creative").cancel, true);
    assert.equal(vl(p, CREATIVE), 0);
});

// --- Fast Eat -----------------------------------------------------------------------------------------

function food(id) {
    const s = new ItemStack(id, 1);
    s.getComponent = (c) => (c === "minecraft:food" ? { nutrition: 4, saturationModifier: 0.6 } : undefined); // the mock has no food data
    return s;
}
const startEat = (p, id = "minecraft:bread", useDuration = 32) => H.fireAfter("itemStartUse", { source: p, itemStack: food(id), useDuration });
const finishEat = (p, id = "minecraft:bread") => H.fireAfter("itemCompleteUse", { source: p, itemStack: food(id), useDuration: 0 });
function eatIn(p, n, id, useDuration) {
    startEat(p, id, useDuration);
    ticks(n);
    finishEat(p, id);
}

test("fast eat (default): ONE fast eat is not a flag (a network stall can do that), a second within 30 s is", () => {
    fresh();
    assert.equal(cfg(FAST_EAT).strikes, 2);
    const p = addPlayer("Mobile");
    eatIn(p, 5);
    assert.equal(vl(p, FAST_EAT), 0, "one fast eat: maybe lag");
    ticks(560);
    eatIn(p, 5); // 28 s after the first
    assert.equal(vl(p, FAST_EAT), 1);
    assert.match(flagsFor(FAST_EAT, p)[0].d, /bread in 5 ticks \(min 20\), 2x in 30 s/);
    eatIn(p, 5);
    assert.equal(vl(p, FAST_EAT), 2, "a hack does it every time: each one after is a flag");
    const q = addPlayer("Wifi");
    eatIn(q, 5);
    ticks(620); // 31 s later
    eatIn(q, 5);
    assert.equal(vl(q, FAST_EAT), 0, "two stalls 31 s apart: never flagged");
    eatIn(q, 32);
    assert.equal(vl(q, FAST_EAT), 0, "an honest eat is not a strike");
});

test("fast eat: bread in 5 ticks is flagged; 32 ticks is honest; the line is 60% of 32 (19 flags, 20 does not)", () => {
    fresh();
    setCfg(FAST_EAT, { strikes: 1 }); // the strictest setting: every fast eat flags
    const p = addPlayer("Glutton");
    eatIn(p, 5);
    assert.equal(vl(p, FAST_EAT), 1);
    assert.match(flagsFor(FAST_EAT, p)[0].d, /bread in 5 ticks \(min 20\)$/);
    const q = addPlayer("Diner");
    eatIn(q, 32);
    eatIn(q, 20);
    assert.equal(vl(q, FAST_EAT), 0);
    eatIn(q, 19);
    assert.equal(vl(q, FAST_EAT), 1);
    setCfg(FAST_EAT, { minPct: 95 }); // 30.4 ticks
    eatIn(q, 31);
    assert.equal(vl(q, FAST_EAT), 1);
    eatIn(q, 30);
    assert.equal(vl(q, FAST_EAT), 2, "a stricter admin setting");
});

test("fast eat: drinks count, a crossbow does not; the game's shorter eat time is used, a nonsense one is not", () => {
    fresh();
    setCfg(FAST_EAT, { strikes: 1 });
    const p = addPlayer("Drinker");
    H.fireAfter("itemStartUse", { source: p, itemStack: new ItemStack("minecraft:potion"), useDuration: 32 });
    ticks(3);
    H.fireAfter("itemCompleteUse", { source: p, itemStack: new ItemStack("minecraft:potion"), useDuration: 0 });
    assert.equal(vl(p, FAST_EAT), 1, "a potion is a drink");
    const q = addPlayer("Archer");
    H.fireAfter("itemStartUse", { source: q, itemStack: new ItemStack("minecraft:crossbow"), useDuration: 25 });
    ticks(2);
    H.fireAfter("itemCompleteUse", { source: q, itemStack: new ItemStack("minecraft:crossbow"), useDuration: 0 });
    assert.equal(vl(q, FAST_EAT), 0, "loading a crossbow (Quick Charge) is not eating");
    eatIn(q, 10, "minecraft:dried_kelp", 16);
    assert.equal(vl(q, FAST_EAT), 0, "dried kelp is quick (16 ticks): 10 is honest");
    eatIn(q, 9, "minecraft:dried_kelp", 16);
    assert.equal(vl(q, FAST_EAT), 1);
    eatIn(q, 20, "minecraft:bread", 72000);
    assert.equal(vl(q, FAST_EAT), 1, "a nonsense duration falls back to 32");
    assert.equal(items.eatTicks("minecraft:apple", 40), 32, "a longer game figure never makes it stricter");
});

test("fast eat: a lagging server (fewer ticks, real time passed) is not even a strike", () => {
    fresh();
    setCfg(FAST_EAT, { strikes: 1 });
    const p = addPlayer("Laggy");
    startEat(p);
    ticks(8);
    advanceMs(1200); // the server only ran 8 ticks in 1.6 s
    finishEat(p);
    assert.equal(vl(p, FAST_EAT), 0);
});

test("fast eat: holding the button eats one after another - timed from the last finish", () => {
    fresh();
    setCfg(FAST_EAT, { strikes: 1 });
    const p = addPlayer("Feast");
    startEat(p);
    ticks(32);
    finishEat(p);
    ticks(32);
    finishEat(p); // no new start event
    assert.equal(vl(p, FAST_EAT), 0);
    ticks(4);
    finishEat(p);
    assert.equal(vl(p, FAST_EAT), 1);
});

test("fast eat: block stops eating for a few seconds (food only) once it flags; alert never does", () => {
    fresh();
    const p = addPlayer("Gobbler");
    eatIn(p, 2);
    eatIn(p, 2);
    assert.equal(vl(p, FAST_EAT), 1);
    assert.equal(H.fireBefore("itemUse", { source: p, itemStack: food("minecraft:bread") }).cancel, false, "alert (default)");
    setCfg(FAST_EAT, { action: "block", blockSec: 3 });
    const q = addPlayer("Blocked");
    eatIn(q, 2);
    assert.equal(H.fireBefore("itemUse", { source: q, itemStack: food("minecraft:cooked_beef") }).cancel, false, "one strike: not stopped yet");
    eatIn(q, 2);
    assert.equal(H.fireBefore("itemUse", { source: q, itemStack: food("minecraft:cooked_beef") }).cancel, true);
    assert.equal(H.fireBefore("itemUse", { source: q, itemStack: new ItemStack("minecraft:ender_pearl") }).cancel, false, "only eating");
    ticks(61);
    assert.equal(H.fireBefore("itemUse", { source: q, itemStack: food("minecraft:cooked_beef") }).cancel, false, "3 s later");
});

test("fast eat: creative, admins and ac:bypass are never checked", () => {
    fresh();
    setCfg(FAST_EAT, { strikes: 1 });
    const players = [addPlayer("C", { gameMode: "Creative", tags: ["sgbuilder"] }), addPlayer("A", { admin: true }), addPlayer("B", { tags: ["ac:bypass"] })];
    for (const p of players) eatIn(p, 1);
    for (const p of players) assert.equal(vl(p, FAST_EAT), 0, p.name);
    assert.equal(cfg(FAST_EAT).action, "alert");
    assert.equal(cfg(FAST_EAT).punish, "none");
});

await run();

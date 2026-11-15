// "If you pick up someone else's gen it tells you whose gen it is" (gens/owner.js). Every way of going
// for a gen that is not yours goes through the REAL handlers: the break before event (gens/mine.js),
// the first hit (entityHitBlock), an admin's Pick Up on the real gen menu (gens/menu.js -> actions.js)
// and the picked-up egg reaching somebody's inventory (playerInventoryItemChange). Who MAY mine or
// pick up is unchanged - only the notice is new. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.genowner.test.mjs
// NOT covered: how often the real engine fires entityHitBlock while a mouse button is held (the
// notice is throttled either way), and whether the action bar is readable over the real HUD.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { ActionFormData, MessageFormData, __uiHarness } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { isGenItem, genNameOf } = await import("../../BP/scripts/core/genitem.js");
await import("../../BP/scripts/gens/index.js");
const { getGenType, eggTypeOf, eggUpgradesOf, makeGenEgg } = await import("../../BP/scripts/gens/registry.js");
const { eggOwnerOf, setEggOwner } = await import("../../BP/scripts/gens/eggs.js");
const { addTrust, deleteGen, getGen, setGen } = await import("../../BP/scripts/gens/storage.js");
const { openGenMenu } = await import("../../BP/scripts/gens/menu.js");
const { genOwnerName } = await import("../../BP/scripts/gens/owner.js");
const { touchPlayer } = await import("../../BP/scripts/staff/players.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("gens").init();

const dim = __harness.dimension();
const owner = __harness.addPlayer({ name: "GenOwner", location: { x: 0, y: 65, z: 0 } });
let n = 0;
// A new player per test: the 2 s throttle and the once-a-minute memory are per player.
const fresh = (op = false) => __harness.addPlayer({ name: `Visitor${++n}`, op, location: { x: 0, y: 65, z: 0 } });

function put(pos, typeId = "coal", who = owner, extra = {}) {
    deleteGen(dim, pos);
    dim.setBlockType(pos, getGenType(typeId).block);
    return setGen(dim, pos, { t: typeId, o: who.id, n: who.name, ...extra });
}

const pick = () => new ItemStack("minecraft:netherite_pickaxe", 1);

// One break attempt (the before event only - a refused break never gets further), then one tick for
// the deferred notice. Returns the event, so a test can see whether the break was cancelled.
function tryBreak(player, pos) {
    const ev = __harness.fireBefore("playerBreakBlock", { player, block: dim.getBlock(pos), dimension: dim, itemStack: pick() });
    __harness.runTicks(1);
    return ev;
}

function hit(player, pos) {
    __harness.fireAfter("entityHitBlock", { damagingEntity: player, hitBlock: dim.getBlock(pos), blockFace: "Up" });
    __harness.runTicks(1);
}

function clear(player) {
    player.hud.actionBar = undefined;
    player.messages.length = 0;
}

const chatLines = (player) => player.messages.filter((m) => /belongs to/.test(m));

// Every form shown is logged IN THIS FILE ONLY (the mock still answers it), so a test can read a
// panel's body on the way through a menu walk.
const shownForms = [];
for (const Form of [ActionFormData, MessageFormData]) {
    const realShow = Form.prototype.show;
    Form.prototype.show = function (player) {
        shownForms.push({ title: String(this._title ?? ""), body: String(this._body ?? "") });
        return realShow.call(this, player);
    };
}

test("breaking someone else's gen: refused as before, and the action bar + chat say whose it is", () => {
    const pos = { x: 10, y: 64, z: 0 };
    put(pos);
    const p = fresh();
    const ev = tryBreak(p, pos);
    assert.equal(ev.cancel, true, "still not allowed - only the information is new");
    assert.ok(getGen(dim, pos), "the gen is untouched");
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fGenOwner§c.");
    assert.equal(chatLines(p).length, 1, p.messages.join(" | "));
    assert.match(chatLines(p)[0], /This gen belongs to §fGenOwner§c\./);
});

test("own gen: no notice at all, on the hit or the break", () => {
    const pos = { x: 11, y: 64, z: 0 };
    put(pos);
    clear(owner);
    hit(owner, pos);
    const ev = tryBreak(owner, pos);
    assert.equal(ev.cancel, false, "the owner mines it as always");
    assert.equal(owner.hud.actionBar, undefined);
    assert.deepEqual(chatLines(owner), []);
});

test("the first hit already says it, and the break right after it adds nothing (one notice per 2 s)", () => {
    const pos = { x: 12, y: 64, z: 0 };
    put(pos);
    const p = fresh();
    hit(p, pos);
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fGenOwner§c.");
    assert.equal(chatLines(p).length, 1);
    clear(p);
    tryBreak(p, pos);
    tryBreak(p, pos);
    assert.equal(p.hud.actionBar, undefined, "inside 2 s: throttled");
    assert.deepEqual(chatLines(p), []);
});

test("throttle: the action bar again after 2 s, the chat line only once a minute per owner", () => {
    const a = { x: 13, y: 64, z: 0 };
    const b = { x: 14, y: 64, z: 0 };
    put(a);
    put(b);
    const p = fresh();
    tryBreak(p, a);
    assert.equal(chatLines(p).length, 1);
    clear(p);
    __harness.runTicks(40);
    tryBreak(p, a);
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fGenOwner§c.", "after 2 s the action bar shows again");
    assert.deepEqual(chatLines(p), [], "but no second chat line about the same owner");
    clear(p);
    __harness.runTicks(40);
    tryBreak(p, b);
    assert.ok(p.hud.actionBar, "another of the same owner's gens: the action bar");
    assert.deepEqual(chatLines(p), [], "still no chat line - same owner, same minute");
    clear(p);
    __harness.runTicks(20 * 60);
    tryBreak(p, a);
    assert.equal(chatLines(p).length, 1, "a minute on, the chat line once more");
});

test("a different owner's gen is a fresh notice with its own name", () => {
    const other = __harness.addPlayer({ name: "SecondOwner", location: { x: 0, y: 65, z: 0 } });
    const a = { x: 15, y: 64, z: 0 };
    const b = { x: 16, y: 64, z: 0 };
    put(a);
    put(b, "coal", other);
    const p = fresh();
    tryBreak(p, a);
    clear(p);
    __harness.runTicks(40);
    tryBreak(p, b);
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fSecondOwner§c.");
    assert.equal(chatLines(p).length, 1);
});

test("a record with only an owner id: the name comes from the known-players store", () => {
    const gone = __harness.addPlayer({ name: "LongGone", id: "player:longgone", location: { x: 0, y: 65, z: 0 } });
    touchPlayer(gone, "join"); // what staff/players.js records for everyone who ever joined
    __harness.removePlayer(gone);
    const pos = { x: 17, y: 64, z: 0 };
    deleteGen(dim, pos);
    dim.setBlockType(pos, getGenType("coal").block);
    setGen(dim, pos, { t: "coal", o: "player:longgone" }); // no `n`
    assert.equal(genOwnerName(getGen(dim, pos)), "LongGone");
    const p = fresh();
    tryBreak(p, pos);
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fLongGone§c.");
});

test("an admin may mine it: grey action bar only, no chat, once a minute per owner", () => {
    const a = { x: 18, y: 64, z: 0 };
    const b = { x: 19, y: 64, z: 0 };
    put(a);
    put(b);
    const admin = fresh(true);
    hit(admin, a);
    assert.equal(admin.hud.actionBar, "§7This gen belongs to §fGenOwner§7.");
    assert.deepEqual(chatLines(admin), [], "allowed miners get no chat line");
    const ev = tryBreak(admin, a);
    assert.equal(ev.cancel, false, "admins still break other players' gens");
    clear(admin);
    __harness.runTicks(60);
    hit(admin, b);
    assert.equal(admin.hud.actionBar, undefined, "the next gen of the same owner says nothing for a minute");
});

test("a trusted player mining along a row of a friend's gens is told once, not every 2 s", () => {
    const friend = fresh();
    addTrust(owner.id, friend.id, friend.name);
    let shown = 0;
    for (let i = 0; i < 4; i++) {
        const pos = { x: 20 + i, y: 64, z: 0 };
        put(pos);
        clear(friend);
        hit(friend, pos);
        if (friend.hud.actionBar) shown++;
        assert.equal(tryBreak(friend, pos).cancel, false, "trust still lets them mine");
        __harness.runTicks(60);
    }
    assert.equal(shown, 1);
});

test("others-can-mine on: everyone may mine, and is told whose gen it is in grey", () => {
    const pos = { x: 25, y: 64, z: 0 };
    put(pos);
    setSetting("genOthersCanMine", true);
    try {
        const p = fresh();
        hit(p, pos);
        assert.equal(p.hud.actionBar, "§7This gen belongs to §fGenOwner§7.");
        assert.equal(tryBreak(p, pos).cancel, false);
    } finally {
        setSetting("genOthersCanMine", false);
    }
});

// --- picking up -------------------------------------------------------------------------------------

async function pickUp(player, pos) {
    __uiHarness.clear();
    __uiHarness.pick(player, "§cPick Up Generator");
    player.messages.length = 0;
    await openGenMenu(player, dim, pos);
    const failure = __uiHarness.takeUnansweredFailure();
    assert.equal(failure, null, String(failure));
    __uiHarness.clear();
}

test("a non-admin is offered no Pick Up on someone else's gen, and the panel names the owner", async () => {
    const pos = { x: 30, y: 64, z: 0 };
    put(pos);
    const p = fresh();
    const discovered = __uiHarness.discover(p);
    await openGenMenu(p, dim, pos);
    const form = await discovered;
    assert.deepEqual((form.buttons ?? []).map((b) => b.text), ["Close"]);
    assert.match(form.body ?? "", /Owner: §fGenOwner/);
});

test("an admin picking up someone else's gen is told whose it was, and the egg carries 'Owner: <name>'", async () => {
    const pos = { x: 31, y: 64, z: 0 };
    put(pos, "coal", owner, { l: 2 });
    const admin = fresh(true);
    const container = admin.getComponent("minecraft:inventory").container;
    container.clearAll();
    await pickUp(admin, pos);
    assert.equal(getGen(dim, pos), undefined, "picked up exactly as before");
    assert.equal(admin.hud.actionBar, "§eThis gen belonged to §fGenOwner§e.");
    assert.ok(admin.messages.some((m) => /Picked up §fGenOwner§a's/.test(m)), admin.messages.join(" | "));

    const egg = container.getItem(0);
    assert.ok(egg, "the egg is in the admin's inventory");
    assert.equal(eggOwnerOf(egg), "GenOwner");
    const lore = egg.getLore();
    assert.ok(lore.includes("§7Owner: §fGenOwner"), lore.join(" | "));
    assert.equal(lore[lore.length - 1], "§8#coal", "the hidden id line stays LAST");
    assert.equal(eggTypeOf(egg), "coal", "still the same egg");
    assert.deepEqual(eggUpgradesOf(egg), { l: 2, s: 0, m: 0 }, "upgrades still read");
    // Selling goes by the "From: X Generator" tag (core/genitem.js): the owner line is not one.
    assert.equal(isGenItem(egg), false);
    assert.equal(genNameOf(egg), undefined);

    // The egg landing in the admin's inventory adds no second notice - the pick-up already said it.
    admin.messages.length = 0;
    __harness.fireAfter("playerInventoryItemChange", { player: admin, itemStack: egg, slot: 0, inventoryType: "Inventory" });
    assert.deepEqual(chatLines(admin), []);
    container.clearAll();
});

test("the owner picking up their own gen: no notice and no owner line", async () => {
    const pos = { x: 32, y: 64, z: 0 };
    put(pos);
    const container = owner.getComponent("minecraft:inventory").container;
    container.clearAll();
    clear(owner);
    await pickUp(owner, pos);
    assert.equal(getGen(dim, pos), undefined);
    assert.equal(owner.hud.actionBar, undefined);
    const egg = container.getItem(0);
    assert.equal(eggOwnerOf(egg), undefined);
    assert.ok(!egg.getLore().some((l) => /Owner/.test(l)));
    container.clearAll();
});

test("somebody else's egg reaching your inventory (ground, chest, trade) says whose it is - once in 5 min", () => {
    const p = fresh();
    const egg = setEggOwner(makeGenEgg("coal"), "GenOwner");
    __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: egg, slot: 3, inventoryType: "Inventory" });
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fGenOwner§c.");
    assert.equal(chatLines(p).length, 1);
    assert.match(chatLines(p)[0], /This gen egg belongs to §fGenOwner/);
    clear(p);
    __harness.runTicks(200);
    __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: egg, slot: 5, inventoryType: "Inventory" });
    assert.equal(p.hud.actionBar, undefined, "moving it about says nothing");

    // Their own egg back, a plain egg, or an item that is not an egg: nothing.
    clear(owner);
    __harness.fireAfter("playerInventoryItemChange", { player: owner, itemStack: egg, slot: 0, inventoryType: "Inventory" });
    const q = fresh();
    __harness.fireAfter("playerInventoryItemChange", { player: q, itemStack: makeGenEgg("coal"), slot: 0, inventoryType: "Inventory" });
    const fake = new ItemStack("minecraft:paper", 1);
    fake.setLore(["§7Owner: §fGenOwner"]); // no hidden egg line: not an egg
    __harness.fireAfter("playerInventoryItemChange", { player: q, itemStack: fake, slot: 1, inventoryType: "Inventory" });
    __harness.fireAfter("playerInventoryItemChange", { player: q, itemStack: undefined, slot: 2, inventoryType: "Inventory" });
    assert.equal(owner.hud.actionBar, undefined);
    assert.deepEqual(chatLines(owner), []);
    assert.equal(q.hud.actionBar, undefined);
    assert.deepEqual(chatLines(q), []);
});

test("several owners' eggs at once (a chest emptied): one notice, the next one when its egg moves again", () => {
    const p = fresh();
    const a = setEggOwner(makeGenEgg("coal"), "GenOwner");
    const b = setEggOwner(makeGenEgg("coal"), "SecondOwner");
    __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: a, slot: 0, inventoryType: "Inventory" });
    __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: b, slot: 1, inventoryType: "Inventory" });
    assert.equal(chatLines(p).length, 1, `one line, not one per egg: ${p.messages.join(" | ")}`);
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fGenOwner§c.");
    clear(p);
    __harness.runTicks(40);
    __harness.fireAfter("playerInventoryItemChange", { player: p, itemStack: b, slot: 2, inventoryType: "Inventory" });
    assert.equal(p.hud.actionBar, "§cThis gen belongs to §fSecondOwner§c.", "the egg left out was not forgotten");
    assert.equal(chatLines(p).length, 1);
});

test("a record with no name: the admin tools panel and the offline-storage confirm still name the owner", async () => {
    const gone = __harness.addPlayer({ name: "Departed", id: "player:departed", location: { x: 0, y: 65, z: 0 } });
    touchPlayer(gone, "join");
    __harness.removePlayer(gone);
    const pos = { x: 33, y: 64, z: 0 };
    deleteGen(dim, pos);
    dim.setBlockType(pos, getGenType("coal").block);
    setGen(dim, pos, { t: "coal", o: "player:departed", c: 10 }); // no `n` (a /reset hand-over), 10 items stored
    const admin = fresh(true);
    const container = admin.getComponent("minecraft:inventory").container;
    container.clearAll();

    __uiHarness.clear();
    __uiHarness.pick(admin, "More...");
    __uiHarness.pick(admin, "§cAdmin tools");
    __uiHarness.respond(admin, { canceled: true });
    shownForms.length = 0;
    await openGenMenu(admin, dim, pos);
    assert.equal(__uiHarness.takeUnansweredFailure(), null);
    const tools = shownForms.find((f) => /Admin: gen/.test(f.title));
    assert.ok(tools, shownForms.map((f) => f.title).join(" | "));
    assert.match(tools.body, /Owner §fDeparted/, "not 'nobody'");

    // Pick Up: the owner is offline, so the admin is asked to let the storage go - by the owner's name.
    __uiHarness.clear();
    __uiHarness.pick(admin, "§cPick Up Generator");
    __uiHarness.respond(admin, { selection: 1 });
    shownForms.length = 0;
    admin.messages.length = 0;
    await openGenMenu(admin, dim, pos);
    assert.equal(__uiHarness.takeUnansweredFailure(), null);
    const lost = shownForms.find((f) => /Storage will be lost/.test(f.title));
    assert.ok(lost, shownForms.map((f) => f.title).join(" | "));
    assert.match(lost.body, /Departed\S* is offline/, "not 'The owner'");
    assert.ok(admin.messages.some((m) => /Departed\S* is offline/.test(m)), admin.messages.join(" | "));
    assert.equal(getGen(dim, pos), undefined);
    assert.equal(admin.hud.actionBar, "§eThis gen belonged to §fDeparted§e.");
    assert.equal(eggOwnerOf(container.getItem(0)), "Departed");
    __uiHarness.clear();
    container.clearAll();
});

test("placing an egg with an owner line makes a gen of whoever places it, as with any egg", () => {
    const p = fresh();
    const container = p.getComponent("minecraft:inventory").container;
    container.clearAll();
    container.setItem(0, setEggOwner(makeGenEgg("coal"), "GenOwner"));
    p.selectedSlotIndex = 0;
    const target = { x: 40, y: 64, z: 0 };
    deleteGen(dim, target);
    __harness.fireBefore("playerInteractWithBlock", {
        player: p,
        block: dim.getBlock({ x: target.x, y: target.y - 1, z: target.z }),
        dimension: dim,
        itemStack: container.getItem(0),
        blockFace: "Up",
        isFirstEvent: true,
    });
    __harness.runTicks(1);
    const rec = getGen(dim, target);
    assert.ok(rec, `placed: ${p.messages.slice(-3).join(" | ")}`);
    assert.equal(rec.o, p.id, "the line is information only");
    container.clearAll();
});

test("nothing threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();

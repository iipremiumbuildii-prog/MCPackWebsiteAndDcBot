// scenario.discord_invsee - /invsee from Discord (discord/invsee.js): "inv.see" answered with an
// "inv.data" event (the compact item list the bot draws) before its cmd.result. An online player is read
// live (inventory, armour, offhand, ender chest, real + SG enchants, durability, name tags); an offline
// one gets the snapshot saved when they left (and periodically / at a server stop), labelled with when
// it was taken; never-joined names and players without a snapshot fail with a clear reason; the 16000-
// character event limit is met by shrinking, never by refusing; stale and re-sent requests. Run from ROOT:
//   node harness/runall.mjs scenario.discord_invsee
// NOT covered: the bot side and the picture (discord-bot npm test); what a real BDS returns for the beta
// ender_inventory component.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, command, hello, out, take, resultOf, resultsOf, join, leave, rejoin } = L;
const S = "../../BP/scripts/";
const { ItemStack, EquipmentSlot, EnchantmentTypes } = await import("../mock/server.js");
const invsee = await import(`${S}discord/invsee.js`);
const { MAX_EVENT } = await import(`${S}discord/protocol.js`);
const { asciiJson } = await import(`${S}discord/frames.js`);
const { applyEnchant } = await import(`${S}sgenchant/item.js`);
const { checkEvent } = await import("../../link_pack/scripts/messages.js");
const { setSetting } = await import(`${S}core/settings.js`);
const { pendingDrop } = await import(`${S}world/combatlog.js`);
const { inCombat } = await import(`${S}world/combat.js`);
// the bot's own validator (discord-bot/src/bridge/protocol.js, pure): what the game sends must pass it whole
const { validateEvent } = await import("../../discord-bot/src/bridge/protocol.js");
/** The link pack relays it (its own structural check, the 16000-character limit included). */
const relayed = (ev) => checkEvent(ev, asciiJson(ev).length, () => "x", 0).ok;
/** The bot takes it: every field valid (a bad item would drop the whole inventory). */
const botTakes = (ev) => validateEvent({ id: "ev-1", type: "inv.data", at: 1, ...ev }, 1);

const admin = join("Boss", { op: true });
const amy = join("Amy");
H.runTicks(80);
await L.settle(); // the lazy sgenchant import (SG enchant lines)
hello();
take();

const inv = (p) => p.getComponent("minecraft:inventory").container;
const equip = (p, slot, stack) => p.getComponent("minecraft:equippable").setEquipment(slot, stack);
const ender = (p) => p.getComponent("minecraft:ender_inventory").container;
const dataOf = (id) => out("inv.data").filter((e) => e.cmdId === id);
const LOCK = "sg:locked_slot"; // echest/ keeps a lock item in every ender chest slot not bought yet
const unlocked = (ec) => ec.filter((i) => i.t !== LOCK);

function stack(id, amount = 1, extra = {}) {
    const s = new ItemStack(id, amount);
    if (extra.name) s.nameTag = extra.name;
    for (const [e, l] of extra.ench ?? []) s.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get(e), level: l });
    if (extra.damage) s.getComponent("minecraft:durability").damage = extra.damage;
    return s;
}

function kitOut(p) {
    inv(p).setItem(0, stack("minecraft:diamond_sword", 1, { name: "§6Excalibur", ench: [["sharpness", 5], ["unbreaking", 3]], damage: 40 }));
    inv(p).setItem(1, stack("minecraft:cobblestone", 64));
    inv(p).setItem(35, stack("minecraft:oak_log", 12));
    equip(p, EquipmentSlot.Head, stack("minecraft:diamond_helmet", 1, { ench: [["protection", 4]] }));
    equip(p, EquipmentSlot.Feet, stack("minecraft:iron_boots"));
    equip(p, EquipmentSlot.Offhand, stack("minecraft:totem_of_undying"));
    ender(p).setItem(4, stack("minecraft:diamond_block", 9));
}

// -------------------------------------------------------------------------------------------
test("an online player: inv.data with the live inventory, armour, offhand and ender chest, then done", () => {
    kitOut(amy);
    const id = command("inv.see", { target: { name: "amy" } });
    const [data] = dataOf(id);
    assert.ok(data, "an inv.data event is sent");
    assert.deepEqual([data.name, data.pid, data.live, data.taken], ["Amy", amy.id, true, L.clockNow()]);
    assert.deepEqual(data.inv, [
        { s: 0, t: "diamond_sword", nm: "Excalibur", e: [["sharpness", 5], ["unbreaking", 3]], d: [40, 250] },
        { s: 1, t: "cobblestone", n: 64 },
        { s: 35, t: "oak_log", n: 12 },
    ]);
    assert.deepEqual(data.eq, [
        { s: "head", t: "diamond_helmet", e: [["protection", 4]] },
        { s: "feet", t: "iron_boots" },
        { s: "offhand", t: "totem_of_undying" },
    ]);
    assert.deepEqual(unlocked(data.ec), [{ s: 4, t: "diamond_block", n: 9 }]);
    const locks = data.ec.filter((i) => i.t === LOCK);
    assert.ok(locks.length > 0, "locked slots are sent too (drawn as locked)");
    assert.ok(locks.every((i) => Object.keys(i).join() === "s,t"), "a lock item is only its slot: its name is a price");
    assert.equal(data.ecNote, undefined);
    assert.equal(data.trim, undefined, "nothing left out");
    assert.ok(relayed(data), "the link pack passes it on");
    const all = out().map((e) => e.type);
    assert.ok(all.lastIndexOf("inv.data") < all.lastIndexOf("cmd.result"), "the data goes out before the result");
    assert.deepEqual([resultOf(id).ok, resultOf(id).status], [true, "done"]);
    assert.match(resultOf(id).detail, new RegExp(`sent Amy's inventory \\(online, ${7 + locks.length} stacks\\)`));
});

test("by player id (a linked target) and SG enchants above the vanilla max as their own list", () => {
    const blade = stack("minecraft:netherite_sword");
    assert.equal(applyEnchant(blade, "sharpness", 50), "sg");
    inv(amy).setItem(2, blade);
    const id = command("inv.see", { target: { playerId: amy.id, name: "OldName" } });
    const item = dataOf(id)[0].inv.find((i) => i.s === 2);
    assert.deepEqual(item.sg, [["sharpness", 50]]);
    assert.equal(item.e, undefined, "the level-1 enchantment borrowed for the glint is not listed as real");
    inv(amy).setItem(2, undefined);
});

test("no ender_inventory component: the answer says so instead of an ender chest", () => {
    amy.__noEnderComponent = true;
    const id = command("inv.see", { target: { name: "Amy" } });
    const [data] = dataOf(id);
    assert.equal(data.ec, undefined);
    assert.match(data.ecNote, /can't be read/);
    amy.__noEnderComponent = false;
});

test("leaving saves a snapshot; an offline request answers with it, labelled with when it was taken", () => {
    const leftAt = L.clockNow();
    leave(amy);
    H.runTicks(1);
    assert.equal(typeof L.world.getDynamicProperty(`sg:invsnap_${amy.id}`), "number", "stored in the world");
    L.tick(2 * 3600 * 1000);
    const id = command("inv.see", { target: { name: "AMY" } });
    const [data] = dataOf(id);
    assert.deepEqual([data.name, data.live, data.taken, data.pid], ["Amy", false, leftAt, amy.id]);
    assert.equal(data.inv.length, 3);
    assert.deepEqual(data.eq.map((i) => i.s), ["head", "feet", "offhand"]);
    assert.deepEqual(unlocked(data.ec), [{ s: 4, t: "diamond_block", n: 9 }]);
    assert.match(resultOf(id).detail, new RegExp(`sent Amy's last saved inventory \\(offline, saved 2 h ago, ${6 + data.ec.length} stacks\\)`));
    rejoin(amy);
    H.runTicks(1);
});

test("never joined, and known but nothing saved: failed with the reason", () => {
    const ghost = command("inv.see", { target: { name: "Nobody123" } });
    assert.deepEqual([resultOf(ghost).status, dataOf(ghost).length], ["failed", 0]);
    assert.match(resultOf(ghost).detail, /Nobody123 has never joined this server/);

    const ben = join("Ben");
    H.runTicks(1);
    H.removePlayer(ben); // gone without a leave event (a crash): the register knows Ben, no snapshot exists
    const none = command("inv.see", { target: { name: "Ben" } });
    assert.equal(resultOf(none).status, "failed");
    assert.match(resultOf(none).detail, /Ben is offline and no inventory was saved for them yet/);
});

test("combat logged: the stacks the anti combat-log dropped are left out of the offline answer, and its note says so", () => {
    setSetting("antiClog", "always");
    const clog = join("Clogger", { location: { x: 400, y: 65, z: 400 } });
    const hunter = join("Hunter", { location: { x: 402, y: 65, z: 400 } });
    H.runTicks(1); // (not more: Amy's delayed join handlers must not run before the periodic test below)
    inv(clog).setItem(20, stack("minecraft:diamond_sword", 1, { name: "Loot" }));
    equip(clog, EquipmentSlot.Head, stack("minecraft:iron_helmet"));
    ender(clog).setItem(4, stack("minecraft:emerald", 5));
    H.fireAfter("entityHurt", { hurtEntity: clog, damageSource: { damagingEntity: hunter } });
    assert.ok(inCombat(clog), "sanity: the hit tagged them");
    leave(clog);
    H.runTicks(1);
    const drop = pendingDrop(clog.id);
    assert.ok(drop?.slots.includes(20) && drop.equip.length === 1, JSON.stringify(drop));

    const id = command("inv.see", { target: { name: "Clogger" } });
    const [data] = dataOf(id);
    assert.equal(data.live, false);
    assert.ok(!data.inv.some((i) => drop.slots.includes(i.s)), "no dropped stack is shown");
    assert.deepEqual(data.eq, [], "the helmet lies where they left");
    assert.deepEqual(unlocked(data.ec), [{ s: 4, t: "emerald", n: 5 }], "the ender chest is never dropped");
    const n = drop.slots.length + drop.equip.length;
    assert.match(data.note, new RegExp(`^Combat logged: ${n} stacks were dropped where they left`));
    assert.match(botTakes(data).note, /^Combat logged/);
    assert.match(resultOf(id).detail, /combat-log drop left out/);

    rejoin(clog);
    H.runTicks(1);
    assert.equal(pendingDrop(clog.id), undefined, "the rejoin cleared the record");
    const [now] = dataOf(command("inv.see", { target: { name: "Clogger" } }));
    assert.deepEqual([now.live, now.note], [true, undefined], "online: the live inventory, no note");
    setSetting("antiClog", "night");
    // gone without a leave event: no snapshot, and they are not online for the periodic test below
    H.removePlayer(clog);
    H.removePlayer(hunter);
});

test("periodic snapshots only write when something changed; a server stop saves everyone online", () => {
    assert.equal(invsee.snapshotOnline(), 1, "Boss's first snapshot; Amy's is unchanged since she left");
    assert.equal(invsee.snapshotOnline(), 0, "nothing changed: nothing written");
    inv(admin).setItem(5, stack("minecraft:bread", 3));
    assert.equal(invsee.snapshotOnline(), 1);
    inv(admin).setItem(6, stack("minecraft:apple", 2));
    H.fireShutdown();
    assert.deepEqual(invsee.loadSnapshot(admin.id).inv.map((i) => i.t), ["bread", "apple"]);
});

test("too big for one event: shrunk step by step, never refused, and says what it left out", () => {
    const ENCH = ["sharpness", "unbreaking", "mending", "looting", "fire_aspect", "knockback"];
    const fat = (i) => {
        const s = stack("minecraft:diamond_sword", 1, { name: `§c${"Very long sword name ".repeat(3)}${i}`, ench: ENCH.map((e) => [e, 1]), damage: 7 });
        for (const e of ["smite", "bane_of_arthropods", "fortune", "efficiency", "power"]) applyEnchant(s, e, 1000);
        return s;
    };
    for (let i = 0; i < 36; i++) inv(amy).setItem(i, fat(i));
    for (let i = 0; i < 27; i++) ender(amy).setItem(i, fat(i));
    const id = command("inv.see", { target: { name: "Amy" } });
    const [data] = dataOf(id);
    assert.ok(data, "still sent");
    assert.ok(asciiJson(data).length <= MAX_EVENT, `${asciiJson(data).length} characters`);
    assert.ok(relayed(data), "the link pack passes it on");
    assert.ok(data.trim >= 1, "marked as shortened");
    assert.equal(data.inv.length, 36, "every stack is still there");
    assert.equal(resultOf(id).status, "done");

    // a synthetic worst case: even the bare list is too long -> ender chest left out, then stacks cut
    const huge = { inv: Array.from({ length: 36 }, (_, s) => ({ s, t: `sg:${"x".repeat(300)}`, n: 64 })), eq: [], ec: [{ s: 0, t: "stone" }] };
    const p = invsee.fitPayload(huge, { cmdId: "x", name: "Amy" }, 6000);
    assert.equal(p.trim, 3);
    assert.equal(p.ec, undefined);
    assert.match(p.ecNote, /too big/);
    assert.ok(p.cut > 0 && p.inv.length + p.cut === 36, JSON.stringify([p.cut, p.inv.length]));
    assert.ok(asciiJson(p).length <= 6000);
    inv(amy).clearAll();
    ender(amy).clearAll();
});

test("a FULL inventory of enchanted items with long non-ASCII names: fits live and offline, the bot takes it whole, the world keys stay within their byte limit", () => {
    const WEAPON = ["sharpness", "unbreaking", "mending", "looting", "fire_aspect", "knockback"];
    const ARMOUR = ["protection", "unbreaking", "mending"];
    const named = (id, i, ench) => {
        const s = stack(id, 1, { name: `§b${"名刀🗡épée ".repeat(8)}${i}`, ench: ench.map((e) => [e, 1]), damage: 3 + i });
        for (const e of ["smite", "bane_of_arthropods", "fortune", "efficiency", "power"]) applyEnchant(s, e, 32000 + i);
        return s;
    };
    const ARMOUR_SLOTS = [
        [EquipmentSlot.Head, "minecraft:diamond_helmet"],
        [EquipmentSlot.Chest, "minecraft:diamond_chestplate"],
        [EquipmentSlot.Legs, "minecraft:diamond_leggings"],
        [EquipmentSlot.Feet, "minecraft:diamond_boots"],
        [EquipmentSlot.Offhand, "minecraft:shield"],
    ];
    for (let i = 0; i < 36; i++) inv(amy).setItem(i, named("minecraft:netherite_sword", i, WEAPON));
    for (let i = 0; i < 27; i++) ender(amy).setItem(i, named("minecraft:netherite_sword", 40 + i, WEAPON));
    for (const [slot, id] of ARMOUR_SLOTS) equip(amy, slot, named(id, 90, slot === EquipmentSlot.Offhand ? ["unbreaking", "mending"] : ARMOUR));
    const check = (data, live) => {
        assert.ok(data, "sent");
        const size = asciiJson(data).length;
        assert.ok(size <= MAX_EVENT, `${size} characters`);
        assert.ok(relayed(data), "the link pack passes it on");
        const bot = botTakes(data);
        assert.deepEqual([bot.live, bot.inv.length, bot.eq.length, bot.ec.length], [live, 36, 5, 27], "every stack is there");
        assert.ok(bot.trim >= 1 && !bot.cut, `shortened, nothing cut (trim ${bot.trim})`);
    };
    check(dataOf(command("inv.see", { target: { name: "Amy" } }))[0], true);

    leave(amy);
    H.runTicks(1);
    const keys = L.world.getDynamicPropertyIds().filter((k) => /^sg:(invsnap_|discord_invsnaps)/.test(k));
    assert.ok(keys.some((k) => k.startsWith(`sg:invsnap_${amy.id}#`)), "stored in chunks");
    for (const k of keys) {
        const v = L.world.getDynamicProperty(k);
        if (typeof v === "string") assert.ok(Buffer.byteLength(v, "utf8") <= 32767, `${k}: ${Buffer.byteLength(v, "utf8")} bytes (a world string holds 32767)`);
    }
    check(dataOf(command("inv.see", { target: { name: "Amy" } }))[0], false);
    rejoin(amy);
    H.runTicks(1);
    inv(amy).clearAll();
    ender(amy).clearAll();
    for (const [slot] of ARMOUR_SLOTS) equip(amy, slot, undefined);
});

test("a stale request (sent while the server was away) and a re-send are not answered twice", () => {
    const old = command("inv.see", { target: { name: "Amy" } }, L.cmdId());
    assert.equal(dataOf(old).length, 1);
    L.sendIn({ id: old, type: "inv.see", by: "Mod#1", at: L.clockNow(), target: { name: "Amy" } });
    assert.equal(dataOf(old).length, 1, "a re-sent id gets its stored result, no second picture");
    assert.deepEqual(resultsOf(old).map((r) => r.status), ["done", "done"]);

    const id = L.cmdId();
    L.sendIn({ id, type: "inv.see", by: "Mod#1", at: L.clockNow() - invsee.STALE_MS - 1000, target: { name: "Amy" } });
    assert.deepEqual([resultOf(id).status, dataOf(id).length], ["failed", 0]);
    assert.match(resultOf(id).detail, /over 3 minutes old/);
    const bad = command("inv.see", { target: { name: 'Bad"Name' } });
    assert.match(resultOf(bad).detail, /refused/);
});

test("at most SNAP_MAX snapshots: the longest-unseen are dropped", () => {
    const before = invsee.snapshotCount();
    const empty = { inv: [], eq: [] };
    for (let i = 0; i <= invsee.SNAP_MAX; i++) invsee.saveSnapshot(`-9${i}`, `Bot${i}`, empty, { at: 1000 + i });
    assert.equal(invsee.snapshotCount(), invsee.SNAP_MAX);
    assert.equal(invsee.loadSnapshot("-90"), undefined, "the oldest went");
    assert.equal(L.world.getDynamicProperty("sg:invsnap_-90"), undefined, "and its world key with it");
    assert.ok(invsee.loadSnapshot(`-9${invsee.SNAP_MAX}`), "the newest stays");
    assert.ok(before >= 2);
    L.noExceptions();
});

// last: it restarts the scripts
test("a script restart: the snapshots are read back from the world (left before it -> answered offline)", async () => {
    const zed = join("Zed");
    H.runTicks(1);
    inv(zed).setItem(7, stack("minecraft:golden_apple", 3));
    const leftAt = L.clockNow();
    leave(zed);
    H.runTicks(2);
    H.fireShutdown();
    H.reloadScripts();
    L.resetCaptured();
    const modules2 = await import(`${S}core/modules.js?sgreload=7`);
    const bridge2 = await import(`${S}discord/bridge.js?sgreload=7`);
    const invsee2 = await import(`${S}discord/invsee.js?sgreload=7`);
    await import(`${S}discord/index.js?sgreload=7`);
    H.fireWorldLoad();
    bridge2.setBridgeClock(() => L.clockNow());
    modules2.getModule("discord").init();
    await L.settle();
    hello();
    assert.notEqual(invsee2, invsee, "a fresh module: nothing kept in memory");
    L.tick(60_000);
    const [data] = dataOf(command("inv.see", { target: { name: "zed" } }));
    assert.deepEqual([data.name, data.live, data.taken], ["Zed", false, leftAt]);
    assert.deepEqual(data.inv.find((i) => i.s === 7), { s: 7, t: "golden_apple", n: 3 });
    assert.equal(invsee2.loadSnapshot(zed.id).name, "Zed");
});

await run();

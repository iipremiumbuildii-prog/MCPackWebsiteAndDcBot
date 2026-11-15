// End to end: the real bot <-> real HTTP + HMAC <-> the real link pack <-> the real SkyGen Creator pack (in the
// harness mock), driven from a fake Discord client through the real slash-command router. See e2e.kit.js for
// what is simulated (only the Discord gateway, the engine's script-event queue and the passing of time).
// Skipped when the bot folder runs on its own (no ../BP, ../link_pack or ../harness next to it).
// SG_E2E_VERBOSE=1 prints the game, link pack and bot logs at the end.
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { HAVE_WORLD, TEST_SECRET, bootWorld, clock } from "./e2e.kit.js";

let W;
let failed = false;
const S = (fn) => async () => {
  try {
    await fn();
  } catch (err) {
    failed = true;
    throw err;
  }
};
const q = (id) => W.bot.store.queue.get(id);
const newest = (type) => W.bot.store.queue.list({ type, limit: 1 })[0];
const resultsIn = (list, id) => W.bus.outEvents(list).filter((e) => e.type === "cmd.result" && e.cmdId === id);
const logged = (re) => W.logCh.sent.some((p) => re.test(W.F.textOf(p)));
const FINAL = new Set(["done", "delivered", "failed"]);

/**
 * The game's answers reach the bot late (a lagging server). The bot re-sends the command (no ack after 8 s), the
 * link pack holds it back for 30 s, then relays it again: the game must answer the copy without applying it.
 */
async function lagged(type, applied) {
  W.bus.hold((e) => e.id === "sglink:out");
  await W.pump(() => newest(type) && applied(), `${type} applied in game`);
  const id = newest(type).id;
  await W.pump(() => resultsIn(W.bus.held, id).length === 1, "the game's answer is on its way");
  clock.advance(9_000);
  await W.pump(() => q(id).tries >= 2, "the bot re-sends (no ack yet)");
  const sent = W.net.netControl.requests.length;
  await W.pump(() => W.net.netControl.requests.length > sent && W.net.netControl.inFlight === 0, "that reply reached the link pack");
  assert.equal(resultsIn(W.bus.held, id).length, 1, "within 30 s the link pack does not relay a re-send again");
  clock.advance(31_000);
  await W.pump(() => resultsIn(W.bus.held, id).length >= 2, "the link pack relays it again and the game answers the copy");
  const copy = resultsIn(W.bus.held, id).at(-1);
  W.bus.release();
  await W.pump(() => q(id).ackedAt && FINAL.has(q(id).status), "the answers reach the bot");
  return { id, copy };
}

describe("e2e: Discord bot <-> link pack <-> SkyGen Creator", { skip: !HAVE_WORLD && "the game and link pack are not next to this bot folder" }, () => {
  let steve;
  let alex;
  let staff;
  let staffPerms;
  let firstGive;
  before(async () => {
    W = await bootWorld();
    alex = W.F.user("400000000000000001", "alex");
    staff = W.F.user("400000000000000010", "mod");
    staffPerms = [W.F.PermissionFlagsBits.ManageGuild];
    await W.startBot();
  });
  after(async () => {
    if (failed || process.env.SG_E2E_VERBOSE) {
      process.stdout.write(`--- game / link pack console ---\n${W?.lines.join("\n")}\n--- bot log ---\n${W?.botLines.join("\n")}\n`);
    }
    await W?.close();
  });
  const give = (opts, who = staff, perms = staffPerms) => W.slash({ name: "give", sub: opts.sub ?? "item", opts, who, perms });

  test("the link pack connects: the bot sees the server, the game says connected, the package list arrives", S(async () => {
    steve = W.join("Steve");
    await W.pump(() => W.bot.bridge.status().connected, "bot sees the server");
    await W.pump(() => W.game.bridge.linkState().ok, "game shows connected");
    await W.pump(() => W.bot.bridge.packages().at, "the game answered packages.list");
    await W.pump(() => W.bot.bridge.status().online.includes("Steve"), "status: Steve online");
  }));

  test("/connect in Discord -> /link CODE in game -> linked on both sides", S(async () => {
    const i = W.slash({ name: "connect", who: alex });
    const text = await W.reply(i);
    const code = /```\n([A-Z0-9]{6})\n```/.exec(text)?.[1];
    assert.ok(code, text);
    W.H.runCommand(steve, `link ${code.toLowerCase()}`);
    await W.pump(() => steve.messages.some((m) => m.includes("Linked!")), "player told");
    const link = W.bot.store.links.byDiscord(alex.id);
    assert.deepEqual([link.playerId, link.name], [steve.id, "Steve"]);
    assert.equal(W.game.links.linkOf(steve.id)?.tag, "alex", "the game's copy names the Discord account");
    assert.ok(steve.messages.some((m) => m.includes("Not your Discord account?")), "the way back is shown");
    await W.pump(() => /Linked!/.test(W.textOf(i)), "the /connect reply turns into Linked!");
    await W.pump(() => logged(/Account linked/), "logged");
    assert.equal(W.bot.store.codes.peek(code), undefined, "the code works once");
  }));

  test("/give item to an online, linked member: given at once, and only once when the bot re-sends it", S(async () => {
    const before = W.countItem(steve, "minecraft:diamond");
    const i = give({ member: alex, item: "diamond", amount: 5 });
    assert.match(await W.reply(i), /Give item: done[\s\S]*gave 5x Diamond to Steve/);
    assert.equal(W.countItem(steve, "minecraft:diamond"), before + 5);
    firstGive = newest("give.item").id;
    assert.equal(q(firstGive).status, "done");

    const j = give({ mcname: "Steve", item: "minecraft:diamond", amount: 3 });
    const { id, copy } = await lagged("give.item", () => W.countItem(steve, "minecraft:diamond") === before + 8);
    assert.match(copy.detail, /already done - not applied again/);
    assert.equal(W.countItem(steve, "minecraft:diamond"), before + 8, "3 more, not 6");
    assert.ok(q(id).tries >= 3, `re-sent (tries ${q(id).tries})`);
    assert.equal(q(id).status, "done");
    assert.match(q(id).detail, /gave 3x Diamond/, "the first answer is the one kept");
    assert.match(await W.reply(j), /Give item: done/);
  }));

  test("/give to an offline player: parked, delivered on their next join, and the bot hears delivered", S(async () => {
    const notch = W.join("Notch");
    await W.ticks(80);
    W.leave(notch);
    const i = give({ mcname: "Notch", item: "minecraft:gold_ingot", amount: 4 });
    const text = await W.reply(i);
    assert.match(text, /Give item: parked[\s\S]*Notch is offline - 4x Gold Ingot waits for their next join/);
    const id = newest("give.item").id;
    assert.equal(q(id).status, "queued");
    await W.ticks(200);
    assert.equal(W.countItem(notch, "minecraft:gold_ingot"), 0);
    W.rejoin(notch);
    await W.pump(() => q(id).status === "delivered", "delivered on join");
    assert.equal(W.countItem(notch, "minecraft:gold_ingot"), 4);
    assert.ok(notch.messages.some((m) => m.includes("You received")), notch.messages.join(" | "));
    await W.pump(() => logged(/Delivery delivered/), "the delivery is logged on Discord");
  }));

  test("/invsee: a live inventory comes back as a picture; after a leave, the snapshot the game saved then", S(async () => {
    const invsee = (player) => W.slash({ name: "invsee", opts: { player }, who: staff, perms: staffPerms });
    const live = invsee("Steve");
    const text = await W.reply(live);
    assert.match(text, /Steve's inventory[\s\S]*Live/);
    assert.match(text, /\d+ Diamond/, text);
    const [file] = live.calls.at(-1)[1].files;
    assert.equal(Buffer.from(file.attachment).subarray(1, 4).toString(), "PNG");
    assert.equal(newest("inv.see").status, "done");

    const dinner = W.join("Dinnerbone");
    dinner.getComponent("minecraft:inventory").container.setItem(4, new W.mc.ItemStack("minecraft:cooked_beef", 12));
    await W.ticks(20);
    W.leave(dinner);
    await W.ticks(2);
    const saved = await W.reply(invsee("dinnerbone"));
    assert.match(saved, /Dinnerbone's inventory[\s\S]*Offline/);
    assert.match(saved, /12 Cooked Beef/, saved);
    W.rejoin(dinner);
    assert.match(await W.reply(invsee("NeverWasHere")), /Can't show NeverWasHere's inventory[\s\S]*never joined/);
    await W.pump(() => logged(/Inventory viewed/), "every look is logged");
  }));

  test("/invsee of a FULL inventory of enchanted, named items: one event in frames, under 16000 characters, every stack drawn", S(async () => {
    const p = W.join("Hoarder");
    await W.ticks(5);
    const named = (id, i, ench) => {
      const s = new W.mc.ItemStack(id, 1);
      s.nameTag = `§6${"Épée légendaire 名刀 ".repeat(3)}${i}`;
      for (const e of ench) s.getComponent("minecraft:enchantable").addEnchantment({ type: W.mc.EnchantmentTypes.get(e), level: 1 });
      s.getComponent("minecraft:durability").damage = 5 + i;
      return s;
    };
    const weapon = ["sharpness", "unbreaking", "mending", "looting", "fire_aspect", "knockback"];
    const box = p.getComponent("minecraft:inventory").container;
    for (let i = 0; i < 36; i++) box.setItem(i, named("minecraft:diamond_sword", i, weapon));
    const ender = p.getComponent("minecraft:ender_inventory").container;
    for (let i = 0; i < 27; i++) ender.setItem(i, named("minecraft:diamond_sword", 50 + i, weapon));
    const E = W.mc.EquipmentSlot;
    const worn = [[E.Head, "minecraft:diamond_helmet"], [E.Chest, "minecraft:diamond_chestplate"], [E.Legs, "minecraft:diamond_leggings"], [E.Feet, "minecraft:diamond_boots"]];
    for (const [slot, id] of worn) p.getComponent("minecraft:equippable").setEquipment(slot, named(id, 90, ["protection", "unbreaking", "mending"]));

    const got = [];
    const onData = (e) => got.push(e);
    W.bot.bridge.on("inv.data", onData);
    const from = W.bus.log.length;
    const i = W.slash({ name: "invsee", opts: { player: "Hoarder" }, who: staff, perms: staffPerms });
    const text = await W.reply(i);
    W.bot.bridge.off("inv.data", onData);
    assert.match(text, /Hoarder's inventory[\s\S]*Live/);
    assert.match(text, /Inventory \(36\/36 slots\)/);
    assert.match(text, /Ender chest \(27\/27\)/);
    const [file] = i.calls.at(-1)[1].files;
    assert.equal(Buffer.from(file.attachment).subarray(1, 4).toString(), "PNG");
    // what the game sent: the inv.data went as frames (over 2000 characters), within the link pack's limit
    const framed = W.bus.log.slice(from).filter((e) => e.id === "sglink:out" && e.message.startsWith("#"));
    assert.ok(framed.length >= 2, "sent in frames");
    const whole = framed.map((e) => e.message.replace(/^#[0-9a-z]+:\d+\/\d+:/, "")).join("");
    assert.ok(whole.length <= 16000 && JSON.parse(whole).type === "inv.data", `${whole.length} characters`);
    assert.equal(got.length, 1, "the bot took it (validated whole)");
    assert.deepEqual([got[0].inv.length, got[0].eq.length, got[0].ec.length], [36, 4, 27]);
    assert.equal(newest("inv.see").status, "done");
  }));

  test("/mcban by Minecraft name works while the player is offline (and for a name never seen)", S(async () => {
    const hb = W.join("Herobrine");
    await W.ticks(80);
    W.leave(hb);
    const i = W.slash({ name: "mcban", opts: { mcname: "Herobrine", duration: "7d", reason: "griefing" }, who: staff, perms: staffPerms });
    assert.match(await W.reply(i), /Minecraft ban: done[\s\S]*banned Herobrine[\s\S]*offline - it applies when they join/);
    const ban = W.game.punish.listBans().find((b) => b.n === "Herobrine");
    assert.ok(ban, "in the game's ban list");
    assert.match(String(ban.by), /^Discord/);
    const k = W.slash({ name: "mcban", opts: { mcname: "Griefer99" }, who: staff, perms: staffPerms });
    assert.match(await W.reply(k), /Griefer99 has never joined this server - check the spelling/);
    await W.ticks(150);
    assert.ok(!W.bus.outEvents().some((e) => e.type === "ban"), "a ban made from Discord is not echoed back as an in-game ban");

    const ow = W.mc.world.getDimension("minecraft:overworld");
    const real = ow.runCommand;
    const ran = [];
    ow.runCommand = (c) => (ran.push(c), { successCount: 1 });
    try {
      W.rejoin(hb);
      await W.ticks(40);
    } finally {
      ow.runCommand = real;
    }
    assert.ok(ran.some((c) => c.startsWith('kick "Herobrine"')), `kicked on join: ${ran.join(" | ")}`);
    W.leave(hb);
  }));

  test("/console (admin only) runs once on the server, even when the command is re-sent", S(async () => {
    const ow = W.mc.world.getDimension("minecraft:overworld");
    const real = ow.runCommand;
    const ran = [];
    ow.runCommand = (c) => (ran.push(c), { successCount: 1 });
    try {
      const no = W.slash({ name: "console", opts: { command: "op Steve" }, who: staff, perms: staffPerms });
      assert.match(await W.reply(no), /Not allowed/);
      const i = W.slash({ name: "console", opts: { command: "time set day" }, who: staff, perms: [W.F.PermissionFlagsBits.Administrator] });
      const { id, copy } = await lagged("console", () => ran.includes("time set day"));
      assert.match(copy.detail, /already done - not applied again/);
      assert.match(await W.reply(i), /Console: done[\s\S]*ran: 1 succeeded/);
      assert.deepEqual(ran, ["time set day"], "run exactly once; the refused one never reached the game");
      assert.equal(q(id).status, "done");
    } finally {
      ow.runCommand = real;
    }
  }));

  test("chat both ways: game -> Discord chat channel, Discord channel -> game", S(async () => {
    W.H.chat(steve, "hello from minecraft");
    await W.pump(() => W.chatCh.sent.some((p) => p.content === "**Steve**: hello from minecraft"), "game -> Discord");
    W.discordMessage(alex, "hi from discord");
    await W.pump(() => W.H.worldMessages().some((m) => m.includes("hi from discord")), "Discord -> game");
    assert.ok(W.H.worldMessages().some((m) => /\[Discord\].*alex.*hi from discord/.test(m)));
  }));

  /** /generate -> preview -> the staff member presses a button; returns the button interaction once final. */
  async function generate(opts, press = "ok") {
    const i = W.slash({ name: "generate", opts, who: staff, perms: staffPerms });
    assert.match(await W.reply(i, "/generate preview"), /Make this code\?/);
    const id = W.F.buttonIds(i.calls.at(-1)[1]).find((c) => c.startsWith(`sgcode:${press}:`));
    const b = W.F.fakeButton({ customId: id, who: staff, perms: staffPerms });
    W.bot.client.emit(W.Events.InteractionCreate, b);
    await W.pump(() => b.calls.length > 0 && !/sending\.\.\./.test(W.textOf(b)), "the /generate reply is final");
    return b;
  }
  const codeIn = (text) => /```\n(SG-[A-Z0-9]{4}-[A-Z0-9]{4})\n```/.exec(text)?.[1];

  test("/generate -> code.create -> /claimcode in game: rewards once, code.redeemed reaches the bot, log masked", S(async () => {
    const money = W.game.money.getMoney(steve);
    const diamonds = W.countItem(steve, "minecraft:diamond");
    const b = await generate({ prompt: "money:1.5k, item:diamond x2", for: "<@400000000000000001>", note: "order 42" });
    const text = W.textOf(b);
    assert.match(text, /Code created - active[\s\S]*\/claimcode/, text);
    const code = codeIn(text);
    assert.ok(code, text);
    const rec = W.bot.store.redeem.get(code);
    assert.deepEqual([rec.status, rec.forPlayer, rec.uses], ["active", { name: "Steve", playerId: steve.id }, 1]);
    assert.equal(q(rec.cmdId).status, "done");

    // the player types it the lazy way: lower case, no dashes
    W.H.runCommand(steve, `claimcode ${code.toLowerCase().replace(/-/g, "")}`);
    await W.pump(() => steve.messages.some((m) => m.includes("redeemed!")), "the player is told what they got");
    assert.equal(W.game.money.getMoney(steve), money + 1500);
    assert.equal(W.countItem(steve, "minecraft:diamond"), diamonds + 2);
    await W.pump(() => W.bot.store.redeem.get(code).usesLeft === 0, "code.redeemed reached the bot");
    assert.deepEqual(W.bot.store.redeem.get(code).redemptions.map((r) => [r.playerId, r.name]), [[steve.id, "Steve"]]);
    await W.pump(() => logged(/Redeem code used[\s\S]*Player: Steve/), "the redemption is logged on Discord");

    W.H.runCommand(steve, `claimcode ${code}`);
    await W.ticks(60);
    assert.ok(steve.messages.some((m) => m.includes("already been used")), steve.messages.slice(-3).join(" | "));
    assert.equal(W.game.money.getMoney(steve), money + 1500, "paid once");
    assert.equal(W.countItem(steve, "minecraft:diamond"), diamonds + 2, "given once");
    assert.equal(W.bot.store.redeem.get(code).redemptions.length, 1, "redeemed once on the bot too");
    const logs = W.logCh.sent.map((p) => W.F.textOf(p)).join("\n");
    assert.ok(logs.includes(`${code.slice(0, 8)}****`) && !logs.includes(code), "the log channel never shows the full code");
  }));

  test("/generate galeborn class x2 -> the class_galeborn package code -> /claimcode in game unlocks the paid class", S(async () => {
    const hasClasses = () => (W.bot.store.settings.get("bridge.packages")?.list ?? []).some((p) => p.id === "class_galeborn");
    await W.pump(hasClasses, "the game installed its donation packages and told the bot");
    const b = await generate({ prompt: "galeborn class x2" });
    const text = W.textOf(b);
    assert.match(text, /Code created - active[\s\S]*Galeborn class unlock/, text);
    const code = codeIn(text);
    const rec = W.bot.store.redeem.get(code);
    assert.deepEqual([rec.rewards, rec.uses], [[{ kind: "package", package: "class_galeborn" }], 2]);
    assert.ok(!steve.hasTag("classes:galeborn"), "locked before");
    W.H.runCommand(steve, `claimcode ${code}`);
    await W.pump(() => steve.hasTag("classes:galeborn"), "the class is unlocked in game");
    assert.ok(!steve.hasTag("classes:hollowborn") && !steve.hasTag("classes:starwright"), "that class only");
    assert.ok(steve.messages.some((m) => m.includes("the Galeborn Class package")), steve.messages.slice(-3).join(" | "));
    await W.pump(() => W.bot.store.redeem.get(code).usesLeft === 1, "code.redeemed reached the bot");
  }));

  test("/generate with a rank the game doesn't have is refused; /codes revoke stops a code in game", S(async () => {
    const bad = await generate({ prompt: "rank:NoSuchRank123" });
    assert.match(W.textOf(bad), /Code refused by the server[\s\S]*does \*\*not\*\* work: there is no chat rank called "NoSuchRank123"/);
    assert.equal(W.bot.store.redeem.get(codeIn(W.textOf(bad))).status, "failed");

    const money = W.game.money.getMoney(steve);
    const b = await generate({ prompt: "money:777", uses: 5 });
    const code = codeIn(W.textOf(b));
    const r = W.slash({ name: "codes", sub: "revoke", opts: { code }, who: staff, perms: staffPerms });
    assert.match(await W.reply(r), /Revoke code: done/);
    W.H.runCommand(steve, `claimcode ${code}`);
    await W.ticks(60);
    assert.ok(steve.messages.some((m) => m.includes("cancelled by the staff")), steve.messages.slice(-3).join(" | "));
    assert.equal(W.game.money.getMoney(steve), money, "a revoked code gives nothing");
    assert.equal(W.bot.store.redeem.get(code).status, "revoked");
    await W.ticks(20);
    assert.ok(!W.bus.outEvents().some((e) => e.type === "code.revoked"), "a revoke that came from Discord is not echoed back");
  }));

  test("an admin revokes a code in game: code.revoked reaches the bot, which marks it revoked and logs it masked", S(async () => {
    const b = await generate({ prompt: "money:333", uses: 2 });
    const code = codeIn(W.textOf(b));
    assert.equal(W.bot.store.redeem.get(code).status, "active");
    assert.equal(W.game.codes.revokeInGame(code, "AdminSteve").ok, true, "the admin screen's revoke");
    await W.pump(() => W.bot.store.redeem.get(code).status === "revoked", "code.revoked reached the bot");
    assert.equal(W.bot.store.redeem.get(code).revokedBy, "in game: AdminSteve");
    await W.pump(() => logged(/Redeem code revoked in game by AdminSteve/), "logged on Discord");
    const line = W.logCh.sent.map((p) => W.F.textOf(p)).find((t) => t.startsWith("Redeem code revoked in game"));
    assert.ok(line.includes(`${code.slice(0, 8)}****`) && !line.includes(code), "masked");
    const list = W.slash({ name: "codes", sub: "list", who: staff, perms: staffPerms });
    assert.ok(!(await W.reply(list)).includes(code), "no longer listed as open on Discord");
    const again = W.slash({ name: "codes", sub: "revoke", opts: { code }, who: staff, perms: staffPerms });
    assert.match(await W.reply(again), /Already revoked/);
    const money = W.game.money.getMoney(steve);
    W.H.runCommand(steve, `claimcode ${code}`);
    await W.ticks(60);
    assert.equal(W.game.money.getMoney(steve), money, "a code revoked in game gives nothing");
  }));

  test("bad signatures: a forged or replayed request and a tampered reply are refused; nothing is applied", S(async () => {
    const parked = give({ sub: "money", mcname: "Ghost42", amount: "1" });
    assert.match(await W.reply(parked), /parked/);
    const target = newest("give.money").id;
    const url = `http://127.0.0.1:${W.port}/bridge/v1/sync`;
    const post = async (headers, body) => {
      const res = await fetch(url, { method: "POST", headers, body });
      return { status: res.status, json: await res.json() };
    };
    const forge = (secret, events) => {
      const body = JSON.stringify({ server: "main", seq: 1, events, acks: [] });
      const time = String(Date.now());
      const nonce = W.packCrypto.randomHex(16);
      return { body, headers: { "Content-Type": "application/json", "X-SG-Time": time, "X-SG-Nonce": nonce, "X-SG-Sig": W.packCrypto.signRequest(secret, time, nonce, body) } };
    };
    const evil = [{ id: "forged-1", type: "cmd.result", at: Date.now(), cmdId: target, ok: true, status: "delivered", detail: "forged" }];
    const wrong = forge(`${TEST_SECRET.slice(0, -4)}XXXX`, evil);
    assert.deepEqual(await post(wrong.headers, wrong.body), { status: 401, json: { error: "unauthorized", reason: "signature" } });
    const swapped = forge(TEST_SECRET, []);
    assert.equal((await post(swapped.headers, wrong.body)).json.reason, "signature", "right secret, other body");
    const last = W.net.netControl.requests.at(-1);
    assert.equal((await post(Object.fromEntries(last.headers), last.body)).json.reason, "replay", "a genuine request sent twice");
    assert.equal(q(target).status, "queued", "the forged result was not applied");

    const money = W.game.money.getMoney(steve);
    W.bus.foreign("sg:discord", JSON.stringify({ id: "00000000-0000-4000-8000-00000000f00d", type: "give.money", by: "x", at: Date.now(), target: { playerId: steve.id, name: "Steve" }, amount: 999 }));
    await W.ticks(5);
    assert.equal(W.game.money.getMoney(steve), money, "/scriptevent sg:discord typed by a player is ignored");

    const before = W.countItem(steve, "minecraft:emerald");
    let tampered = 0;
    W.tamper((body) => (body.includes('"amount":7') ? (tampered++, body.replace('"amount":7', '"amount":70')) : body));
    const i = give({ mcname: "Steve", item: "minecraft:emerald", amount: 7 });
    await W.pump(() => tampered > 0, "a reply was changed on the way");
    W.tamper(null);
    await W.ticks(80);
    assert.equal(W.countItem(steve, "minecraft:emerald"), before, "the changed reply was dropped whole");
    assert.ok(W.lines.some((l) => l.includes("reply signature is wrong")), "the link pack says why");
    clock.advance(9_000); // the bot never got an ack, so it re-sends the real command
    assert.match(await W.reply(i), /Give item: done/);
    assert.equal(W.countItem(steve, "minecraft:emerald"), before + 7);
  }));

  test("the bot crashes mid-queue and restarts: nothing is lost, nothing is applied twice", S(async () => {
    const jeb = W.join("Jeb");
    await W.ticks(80);
    W.leave(jeb);
    const parked = W.bot.bridge.send({ type: "give.item", by: "@mod", target: { name: "Jeb" }, item: "minecraft:iron_ingot", amount: 6 });
    await W.pump(() => q(parked.id).status === "queued", "parked before the crash");
    const bea = W.F.user("400000000000000002", "bea");
    const code = /```\n([A-Z0-9]{6})\n```/.exec(await W.reply(W.slash({ name: "connect", who: bea })))[1];
    const money = W.game.money.getMoney(steve);
    const emeralds = W.countItem(steve, "minecraft:emerald");

    const a = W.bot.bridge.send({ type: "give.money", by: "@mod", target: { playerId: steve.id, name: "Steve" }, amount: 250 });
    await W.pump(() => W.bus.log.some((e) => e.id === "sg:discord" && e.message.includes(a.id)), "A reached the link pack");
    const b = W.bot.bridge.send({ type: "give.item", by: "@mod", target: { playerId: steve.id, name: "Steve" }, item: "minecraft:emerald", amount: 2 });
    assert.equal(q(a.id).status, "sent");
    assert.equal(q(b.id).status, "pending");
    await W.crashBot();

    const beaP = W.join("Bea");
    await W.ticks(60);
    assert.equal(W.game.money.getMoney(steve), money + 250, "the game applied A; its answer waits in the link pack");
    W.H.runCommand(beaP, `link ${code}`);
    await W.ticks(120);
    assert.ok(!beaP.messages.some((m) => m.includes("Linked!")), "no answer while the bot is down");

    await W.startBot();
    assert.ok(W.botLines.some((l) => l.includes("taking over a stale lock")), "the crashed run's lock is taken over");
    await W.pump(() => W.bot.store.links.byDiscord(bea.id), "Bea's link request (sent while the bot was down) is answered");
    await W.pump(() => q(a.id).status === "done" && q(b.id).status === "done", "A and B done after the restart");
    await W.pump(() => beaP.messages.some((m) => m.includes("Linked!")), "Bea told");
    W.rejoin(jeb);
    await W.pump(() => q(parked.id).status === "delivered", "the parked delivery reaches the new bot as delivered");
    assert.equal(W.countItem(jeb, "minecraft:iron_ingot"), 6);
    assert.equal(W.game.money.getMoney(steve), money + 250, "A once");
    assert.equal(W.countItem(steve, "minecraft:emerald"), emeralds + 2, "B once");
    assert.equal(q(firstGive).status, "done", "older records survived the crash");
    assert.equal(W.bot.store.links.byDiscord(alex.id)?.name, "Steve", "links survived the crash");
  }));

  test("nothing went wrong on the way: no script errors, no unanswered forms, no bot errors", S(async () => {
    await W.ticks(40);
    assert.deepEqual(W.H.getExceptions().map((e) => String(e?.stack ?? e)), []);
    assert.equal(W.ui.takeUnansweredFailure(), null);
    assert.deepEqual(W.botLines.filter((l) => l.startsWith("error")), []);
    assert.deepEqual(W.lines.filter((l) => l.startsWith("error:") || l.startsWith("bus:")), []);
  }));
});

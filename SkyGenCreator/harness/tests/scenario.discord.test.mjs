// scenario.discord - the Discord bridge in the main pack (BP/scripts/discord, DISCORD_CONTRACT.md):
// the pack working with NO link pack, the link pack's hello, the source check (only a script may send
// sg:discord), malformed and refused messages, every command type applied to an online player, the
// dedupe ring (and that it survives a script restart), bans / unbans / kicks, the console, and chat,
// joins, leaves and status going to Discord. Offline deliveries and packages: scenario.discord_deliver;
// /link and the menus: scenario.discord_link. Run from ROOT: node harness/runall.mjs scenario.discord
// NOT covered: the link pack itself and the HTTP side (they have their own tests); how a real client
// draws the chat line; the engine's real answer to a console command (the mock's runCommand is a stub,
// so the test decides what it returns).
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, world, bridge, command, hello, out, take, resultOf, resultsOf, join, leave, cmd, said, sendIn } = L;
const S = "../../BP/scripts/";
const { getMoney } = await import(`${S}core/money.js`);
const { listBans } = await import(`${S}staff/punish.js`);
const { readLog } = await import(`${S}staff/logs.js`);
const { setDset } = await import(`${S}discord/config.js`);
const { openLinkScreen } = await import(`${S}discord/menu_player.js`);
const { openDiscordAdmin } = await import(`${S}discord/menu_admin.js`);
const { KEEP_TAG } = await import(`${S}world/vanish_items.js`);
const protocol = await import(`${S}discord/protocol.js`);

const steve = join("Steve");
const admin = join("Boss", { op: true });
H.runTicks(80);
const money = () => getMoney(steve);
const target = (p = steve) => ({ playerId: p.id, name: p.name });

// -------------------------------------------------------------------------------------------
test("with no link pack: /link says it isn't set up, nothing is sent and the screens say so", async () => {
    assert.equal(bridge.linkState().present, false);
    cmd(steve, "link ABC123");
    assert.ok(said(steve, "Discord link isn't set up on this server"), L.last(steve));
    const seen = ui.discover(steve);
    openLinkScreen(steve, undefined);
    const form = await seen;
    assert.ok(form.body.includes("isn't set up"), form.body);
    assert.deepEqual(form.buttons.map((b) => b.text), ["Close"], "no code box without the link pack");
    cmd(admin, "discord");
    assert.ok(admin.messages.some((m) => m.includes("not connected")), admin.messages.slice(-3).join(" | "));
    const panel = ui.discover(admin);
    openDiscordAdmin(admin, undefined);
    assert.ok((await panel).body.includes("not connected"));
    cmd(admin, "ban Nobody 1d test");
    H.runTicks(120);
    assert.deepEqual(out(), [], "nothing is sent, and nothing piles up for a link pack this world never had");
    assert.equal(bridge.outboxSize(), 0);
    L.answered();
    L.noExceptions();
});

// -------------------------------------------------------------------------------------------
test("the link pack's hello: connected, and the package list goes to the bot at once", () => {
    hello();
    const s = bridge.linkState();
    assert.equal(s.present, true);
    assert.equal(s.ok, true);
    assert.equal(s.version, "1.0.0");
    const pk = out("packages");
    assert.equal(pk.length, 1);
    assert.deepEqual(pk[0].list, [], "the whole list in one event (the bot keeps the latest list)");
    assert.match(pk[0].id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, "events carry a v4 id");
    assert.equal(typeof pk[0].at, "number");
    cmd(admin, "discord");
    assert.ok(admin.messages.some((m) => m.includes("§aconnected")), admin.messages.slice(-3).join(" | "));
    hello(false);
    assert.equal(bridge.linkState().ok, false, "the link pack can say it cannot reach the bot");
    hello(true);
    take();
});

// -------------------------------------------------------------------------------------------
test("only the link pack's script may send: /scriptevent by a player, a command block or an NPC is ignored", () => {
    const before = money();
    // What the game really attaches: a player's /scriptevent has the player, a command block its block,
    // an NPC button the NPC and the player who pressed it. (A script-sent event has none of these.)
    const real = { Entity: { sourceEntity: steve }, Block: { sourceBlock: { typeId: "minecraft:command_block" } }, NPCDialogue: { sourceEntity: steve, initiator: steve } };
    for (const sourceType of ["Entity", "Block", "NPCDialogue"]) {
        const id = L.cmdId();
        sendIn({ id, type: "give.money", by: "x", target: target(), amount: 1000 }, sourceType, real[sourceType]);
        assert.equal(resultOf(id), undefined, `${sourceType}: not even answered`);
        const cid = L.cmdId();
        sendIn({ id: cid, type: "console", by: "x", command: "op Steve" }, sourceType, real[sourceType]);
        assert.equal(resultOf(cid), undefined);
    }
    H.runTicks(1);
    assert.equal(money(), before, "nothing was applied");
    assert.deepEqual(out("cmd.result"), []);
    // A script-sent event on a real BDS (not labelled "Server", no player/block/NPC) is accepted.
    const sid = L.cmdId();
    sendIn({ id: sid, type: "give.money", by: "x", target: target(), amount: 1 }, "Entity");
    H.runTicks(1);
    assert.ok(resultOf(sid), "a script-sent event is answered");
    take();
});

// -------------------------------------------------------------------------------------------
test("malformed messages are ignored; a good id with a bad field is refused and never applied", () => {
    const before = money();
    sendIn("not json at all");
    sendIn("[1,2,3]");
    sendIn("null");
    sendIn({ type: "give.money", target: target(), amount: 5 }); // no id
    sendIn({ id: "bad id!", type: "give.money", target: target(), amount: 5 });
    sendIn({ id: L.cmdId(), type: "give.money", target: target(), amount: 5, pad: "x".repeat(5000) }); // too long
    assert.deepEqual(out("cmd.result"), [], "nothing to answer: no usable id");
    const bad = [
        ["give.money", { target: target(), amount: -5 }],
        ["give.money", { target: target(), amount: "100" }],
        ["give.money", { target: target(), amount: Infinity }],
        ["give.money", { amount: 5 }],
        ["give.money", { target: { name: 'Ste"ve' }, amount: 5 }],
        ["give.item", { target: target(), item: "../../evil", amount: 1 }],
        ["give.item", { target: target(), item: "diamond", amount: 99999 }],
        ["give.item", { target: target(), item: "diamond", amount: 1, lore: Array(30).fill("x") }],
        ["give.house", { target: target() }],
        ["console", { command: "say a\nop Steve" }],
        ["mod.ban", { target: target(), seconds: -1, reason: "x" }],
        ["chat", { author: "", text: "hi" }],
        ["link.result", { code: "ABC123", playerId: steve.id, ok: "yes" }],
    ];
    for (const [type, fields] of bad) {
        const id = command(type, fields);
        const r = resultOf(id);
        assert.ok(r, `${type} ${JSON.stringify(fields).slice(0, 60)} was answered`);
        assert.deepEqual([r.ok, r.status], [false, "failed"], JSON.stringify(r));
        assert.match(r.detail, /^refused: /, r.detail);
    }
    H.runTicks(1);
    assert.equal(money(), before, "nothing was applied");
    L.noExceptions();
});

// -------------------------------------------------------------------------------------------
test("give.money and give.item to an online player: applied, a chat line, a done result", () => {
    const before = money();
    const id = command("give.money", { target: target(), amount: 250.5 });
    assert.equal(money(), before + 250.5);
    assert.deepEqual([resultOf(id).ok, resultOf(id).status], [true, "done"]);
    assert.match(resultOf(id).detail, /gave \$250\.50 to Steve/);
    assert.ok(said(steve, "§b[Discord]§r §7You received §f$250.50§7."), L.last(steve));
    assert.ok(readLog("mod").some((e) => e.n === "Discord (Mod#1)" && e.x.includes("gave $250.50 to Steve")), "in the staff action log");

    const item = command("give.item", { target: { name: "steve" }, item: "diamond", amount: 70, name: "§bShiny", lore: ["From the store", "Thanks!"] });
    assert.equal(resultOf(item).status, "done", resultOf(item).detail);
    assert.equal(L.countItem(steve, "minecraft:diamond"), 70, "a typed name (any case) finds the online player");
    const c = steve.getComponent("minecraft:inventory").container;
    const stack = [...Array(c.size).keys()].map((i) => c.getItem(i)).find((s) => s?.typeId === "minecraft:diamond");
    assert.equal(stack.nameTag, "§bShiny");
    assert.deepEqual(stack.getLore(), ["From the store", "Thanks!"]);

    const nope = command("give.item", { target: target(), item: "minecraft:not_a_real_item", amount: 1 });
    assert.deepEqual([resultOf(nope).ok, resultOf(nope).status], [false, "failed"]);
    assert.match(resultOf(nope).detail, /not an item/);
});

test("give.item with a full inventory: the rest is dropped at the player's feet as a kept drop", async () => {
    const p = join("Packed");
    H.runTicks(70);
    await L.fillInventory(p);
    const id = command("give.item", { target: target(p), item: "minecraft:gold_ingot", amount: 10 });
    assert.equal(resultOf(id).status, "done");
    assert.match(resultOf(id).detail, /10 dropped at their feet/);
    const drops = H.dimension().getEntities({ type: "minecraft:item" }).filter((e) => e.getComponent("minecraft:item")?.itemStack?.typeId === "minecraft:gold_ingot");
    assert.equal(drops.length, 1);
    assert.ok(drops[0].hasTag(KEEP_TAG), "kept: it never vanishes");
    assert.equal(drops[0].getComponent("minecraft:item").itemStack.amount, 10);
});

test("give.rank: the chat rank tag; already holding it is fine; an unknown rank is refused", () => {
    const id = command("give.rank", { target: target(), rank: "vip" });
    assert.equal(resultOf(id).status, "done", resultOf(id).detail);
    assert.ok(steve.hasTag("rank:VIP"));
    assert.ok(said(steve, "VIP"));
    assert.ok(readLog("mod").some((e) => e.n === "Discord (Mod#1)" && e.x === "gave chat rank VIP to Steve"));
    const again = command("give.rank", { target: target(), rank: "VIP" });
    assert.deepEqual([resultOf(again).ok, resultOf(again).status], [true, "done"]);
    assert.match(resultOf(again).detail, /already had it/);
    const bad = command("give.rank", { target: target(), rank: "Emperor" });
    assert.deepEqual([resultOf(bad).ok, resultOf(bad).status], [false, "failed"]);
    assert.match(resultOf(bad).detail, /no chat rank called "Emperor"/);
});

// -------------------------------------------------------------------------------------------
test("dedupe: a re-sent command is answered again with how it ended and never applied twice", () => {
    const before = money();
    const msg = { id: L.cmdId(), type: "give.money", by: "Mod#1", target: target(), amount: 100 };
    sendIn(msg);
    sendIn(msg);
    sendIn(msg);
    assert.equal(money(), before + 100, "applied once");
    const answers = resultsOf(msg.id);
    assert.equal(answers.length, 3, "every copy is answered (the bot stops re-sending)");
    assert.deepEqual(answers.map((r) => r.status), ["done", "done", "done"]);
    assert.match(answers[2].detail, /already done - not applied again/);
    const failedOnce = command("give.rank", { target: target(), rank: "Nope" });
    sendIn({ id: failedOnce, type: "give.rank", by: "Mod#1", target: target(), rank: "VIP" });
    assert.deepEqual(resultsOf(failedOnce).map((r) => [r.ok, r.status]), [[false, "failed"], [false, "failed"]], "a failed id stays failed");
    H.runTicks(2);
    assert.equal(typeof world.getDynamicProperty("sg:discord_seen"), "number", "the ids are in the world, not only in memory");
});

test("the ring keeps the last 1000 ids: an id 1000 commands old is forgotten", () => {
    setDset("chatToGame", false); // cheap commands to push the ring along
    const before = money();
    const old = { id: L.cmdId(), type: "give.money", by: "Mod#1", target: target(), amount: 1 };
    sendIn(old);
    for (let i = 0; i < 999; i++) command("chat", { author: "Bot", text: `filler ${i}` });
    sendIn(old);
    assert.equal(money(), before + 1, "still remembered after 999 more");
    command("chat", { author: "Bot", text: "one more" });
    command("chat", { author: "Bot", text: "and one more" });
    sendIn(old);
    assert.equal(money(), before + 2, "pushed out of the ring: applied again (the bot never re-sends that late)");
    assert.equal(bridge.seenCount(), 1000);
    setDset("chatToGame", true);
    take();
});

// -------------------------------------------------------------------------------------------
test("bans: offline by name, online with a kick, unban; Discord's own bans are not echoed back", () => {
    const rec = L.recordCommands((text) => (text.startsWith("kick ") ? { successCount: 1 } : undefined));
    try {
        const off = command("mod.ban", { target: { name: "Griefer" }, seconds: 0, reason: "§cgriefing spawn" });
        assert.equal(resultOf(off).status, "done", resultOf(off).detail);
        // never on this server: the detail warns of a likely typo (the ban still applies if the name joins)
        assert.match(resultOf(off).detail, /banned Griefer \(permanent\) \(Griefer has never joined this server - check the spelling/);
        const ban = listBans().find((b) => b.n === "Griefer");
        assert.deepEqual([ban.r, ban.by, ban.until], ["griefing spawn", "Discord (Mod#1)", 0], "colour codes stripped from the reason");

        const alex = join("Alex");
        H.runTicks(5);
        const on = command("mod.ban", { target: target(alex), seconds: 3600, reason: "hacking" });
        assert.match(resultOf(on).detail, /banned Alex \(1h[^)]*\) and kicked/, resultOf(on).detail);
        assert.ok(rec.ran.some((c) => c.startsWith('kick "Alex"')), rec.ran.join(" | "));

        const un = command("mod.unban", { target: { name: "griefer" } });
        assert.deepEqual([resultOf(un).status, resultOf(un).detail], ["done", "unbanned Griefer"]);
        assert.equal(listBans().some((b) => b.n === "Griefer"), false);
        const none = command("mod.unban", { target: { name: "Griefer" } });
        assert.deepEqual([resultOf(none).ok, resultOf(none).detail], [false, "Griefer is not banned"]);

        H.runTicks(120);
        assert.deepEqual(out("ban"), [], "bans made from Discord are the bot's own news");
        assert.deepEqual(out("unban"), []);
        leave(alex);
    } finally {
        rec.restore();
    }
});

test("bans made in game are sent to the bot's log; an unban too", () => {
    take();
    cmd(admin, "ban Cheater 2d flying");
    H.runTicks(101);
    const b = out("ban");
    assert.equal(b.length, 1);
    assert.deepEqual([b[0].name, b[0].by, b[0].reason, b[0].seconds], ["Cheater", "Boss", "flying", 172800]);
    cmd(admin, "unban Cheater");
    H.runTicks(101);
    assert.deepEqual(out("unban").map((u) => [u.name, u.expired]), [["Cheater", false]]);
});

test("kicks: an online player is kicked with the reason; an offline one is refused", () => {
    const rec = L.recordCommands((text) => (text.startsWith("kick ") ? { successCount: 1 } : undefined));
    try {
        const kim = join("Kim");
        H.runTicks(2);
        const id = command("mod.kick", { target: { name: "Kim" }, reason: "go to bed" });
        assert.deepEqual([resultOf(id).status, resultOf(id).detail], ["done", "kicked Kim"]);
        assert.ok(rec.ran.some((c) => c.startsWith('kick "Kim"') && c.includes("go to bed")), rec.ran.join(" | "));
        leave(kim);
        const off = command("mod.kick", { target: { name: "Kim" }, reason: "x" });
        assert.deepEqual([resultOf(off).ok, resultOf(off).detail], [false, "Kim is not online"]);
    } finally {
        rec.restore();
    }
});

// -------------------------------------------------------------------------------------------
test("console: runs as the server and the result goes back; logged; switched off in game it is refused", () => {
    const rec = L.recordCommands((text) => {
        if (text.startsWith("say ")) return { successCount: 1 };
        if (text.startsWith("bogus")) throw new Error('Syntax error: Unexpected "bogus": at ">>bogus<<"');
        return { successCount: 0 };
    });
    try {
        const ok = command("console", { command: "/say hello from Discord" });
        assert.deepEqual(rec.ran, ["say hello from Discord"], "one leading slash dropped, run on the overworld");
        assert.deepEqual([resultOf(ok).ok, resultOf(ok).status, resultOf(ok).detail], [true, "done", "ran: 1 succeeded"]);
        assert.ok(readLog("cmd").some((e) => e.n === "Discord (Mod#1)" && e.x.includes("/say hello from Discord")), "in the command log");
        const zero = command("console", { command: "kill @e[type=zombie]" });
        assert.equal(resultOf(zero).detail, "ran, but it changed nothing (0 succeeded)");
        const bad = command("console", { command: "bogus thing" });
        assert.deepEqual([resultOf(bad).ok, resultOf(bad).status], [false, "failed"]);
        assert.match(resultOf(bad).detail, /the game refused it: Syntax error/);

        setDset("console", false);
        rec.ran.length = 0;
        const off = command("console", { command: "say should not run" });
        assert.deepEqual(rec.ran, []);
        assert.match(resultOf(off).detail, /turned off in game/);
        setDset("console", true);

        // a player with /scriptevent (an operator) cannot reach it
        sendIn({ id: L.cmdId(), type: "console", by: "me", command: "op Steve" }, "Entity", { sourceEntity: admin });
        assert.deepEqual(rec.ran, []);
    } finally {
        rec.restore();
    }
});

// -------------------------------------------------------------------------------------------
test("chat from Discord: shown in game as plain text with the author; off in settings = not shown", () => {
    H.clearWorldMessages();
    const id = command("chat", { author: "§4Bob\nthe Builder", text: "hi §lthere§r friends" });
    assert.deepEqual(H.worldMessages(), ["§9[Discord]§r §fBob the Builder§7: §fhi there friends"]);
    assert.equal(resultOf(id).status, "done");
    const long = command("chat", { author: "Ann", text: "y".repeat(600) });
    assert.equal(resultOf(long).status, "done");
    assert.ok(H.worldMessages()[1].length < 300, "capped");
    setDset("chatToGame", false);
    H.clearWorldMessages();
    const off = command("chat", { author: "Bob", text: "hidden" });
    assert.deepEqual(H.worldMessages(), []);
    assert.match(resultOf(off).detail, /turned off/);
    setDset("chatToGame", true);
});

test("chat to Discord: colour codes stripped, @everyone defused, capped; private lines, vanished staff and the off switch stay out", () => {
    take();
    hello();
    const chatter = join("Chatter");
    H.runTicks(2);
    H.chat(chatter, "§ahello @everyone and <@123>");
    H.runTicks(1);
    assert.deepEqual(take("chat").map((e) => [e.name, e.text]), [["Chatter", "hello @​everyone and <@​123>"]]);
    L.tick(3000);
    H.chat(chatter, "z".repeat(400));
    H.runTicks(1);
    assert.equal(take("chat")[0].text.length, protocol.CHAT_CAP);
    L.tick(3000);
    H.chat(chatter, "just for you", [admin]);
    H.runTicks(1);
    assert.deepEqual(take("chat"), [], "a private line stays private");
    const ghost = join("Ghost", { op: true });
    ghost.setDynamicProperty("sg:vanish", true);
    L.tick(3000);
    H.chat(ghost, "I am not here");
    H.chat(ghost, "I am not here");
    H.runTicks(1);
    assert.deepEqual(take("chat"), [], "vanished staff are never sent");
    setDset("chatToDiscord", false);
    H.chat(chatter, "off now");
    H.runTicks(1);
    assert.deepEqual(take("chat"), []);
    setDset("chatToDiscord", true);
});

test("chat to Discord respects the anti-cheat mute (and holds a burst to 5 lines per 10 s itself)", async () => {
    const { muteLeft } = await import(`${S}anticheat/chat.js`);
    const acCore = await import(`${S}anticheat/core.js`);
    // Shipped defaults: Chat Spam is off, so 7 quick lines all reach Discord and nobody is muted.
    assert.equal(acCore.checkCfg("chat.spam").on, false, "Chat Spam ships off");
    const free = join("Free");
    H.runTicks(2);
    hello();
    take();
    for (let i = 1; i <= 7; i++) {
        L.tick(2500);
        H.chat(free, `free line ${i}`);
        H.runTicks(1);
    }
    assert.equal(muteLeft(free), 0, "defaults: never muted");
    assert.deepEqual(take("chat").map((e) => e.text), [1, 2, 3, 4, 5, 6, 7].map((i) => `free line ${i}`), "defaults: every line sent");

    acCore.setCheckCfg("chat.spam", { on: true }); // an admin turned Chat Spam on
    try {
        const loud = join("Loud");
        H.runTicks(2);
        hello();
        for (let i = 1; i <= 7; i++) {
            L.tick(2500); // the bridge's own burst limit stays clear; the anti-cheat counts real time
            H.chat(loud, `message number ${i}`);
            H.runTicks(1);
        }
        assert.ok(muteLeft(loud) > 0, "7 lines in a few real seconds: the anti-cheat muted them");
        const sentLines = take("chat").map((e) => e.text);
        assert.deepEqual(sentLines, [1, 2, 3, 4, 5, 6].map((i) => `message number ${i}`), "the 7th (blocked and muted) never reached Discord");
        L.tick(2500);
        H.chat(loud, "still muted?");
        H.runTicks(1);
        assert.deepEqual(take("chat"), [], "a muted player's line is not sent");
    } finally {
        acCore.resetCheckCfg("chat.spam");
    }

    const fast = join("Fast");
    H.runTicks(2);
    hello();
    for (let i = 0; i < 4; i++) {
        H.chat(fast, `quick ${i}`);
        H.runTicks(1);
    }
    for (let i = 4; i < 7; i++) {
        L.tick(100);
        H.chat(fast, `quick ${i}`);
        H.runTicks(1);
    }
    assert.equal(take("chat").length, 5, "at most 5 lines per 10 s per player");
});

// -------------------------------------------------------------------------------------------
test("joins, leaves and the 30-second status go to Discord; vanished staff never show", () => {
    hello();
    take();
    const nina = join("Nina");
    const shade = H.addPlayer({ name: "Shade", op: true });
    shade.setDynamicProperty("sg:vanish", true);
    H.fireAfter("playerSpawn", { player: shade, initialSpawn: true });
    assert.deepEqual(out("join").map((e) => [e.name, e.playerId]), [["Nina", nina.id]]);
    leave(nina);
    leave(shade);
    H.runTicks(1);
    assert.deepEqual(out("leave").map((e) => e.name), ["Nina"]);
    const hidden = H.addPlayer({ name: "Hidden", op: true });
    hidden.setDynamicProperty("sg:vanish", true);
    H.fireAfter("playerSpawn", { player: hidden, initialSpawn: true });
    hello();
    H.runTicks(601);
    const st = out("status").at(-1);
    assert.ok(st, "a status event every 30 s");
    assert.ok(st.online.includes("Steve") && !st.online.includes("Hidden"), st.online.join(","));
    assert.equal(st.count, st.online.length);
    assert.equal(typeof st.tps, "number");
    setDset("joinLeave", false);
    take();
    join("Quiet");
    assert.deepEqual(out("join"), [], "off in settings");
    setDset("joinLeave", true);
});

test("results made while the link pack is away wait in the outbox and go out on its next hello", () => {
    hello();
    L.tick(31_000); // no hello for 31 s: the link pack is gone (the server is restarting it, say)
    assert.equal(bridge.linkState().present, false);
    take();
    cmd(admin, "ban Later 1h spam");
    H.runTicks(101);
    assert.deepEqual(out("ban"), [], "not sent while the link pack is away");
    assert.equal(bridge.outboxSize(), 1, "kept for it");
    hello();
    assert.deepEqual(out("ban").map((e) => e.name), ["Later"], "sent on the next hello");
    assert.equal(bridge.outboxSize(), 0);
    cmd(admin, "unban Later");
    H.runTicks(101);
});

test("protocol pieces: codes, plain text, text for Discord", () => {
    assert.equal(protocol.normaliseCode(" ab-c 12 3 "), "ABC123");
    assert.equal(protocol.normaliseCode("ABC12"), undefined);
    assert.equal(protocol.normaliseCode("ABC12!"), undefined);
    assert.equal(protocol.plain("§ca\n\tb  c§"), "a b c");
    assert.equal(protocol.forDiscord("§a@here <@&99>"), "@​here <@​&99>");
});

// -------------------------------------------------------------------------------------------
test("a script restart keeps the dedupe ring: a re-sent command is still not applied twice", async () => {
    hello();
    const before = money();
    const msg = { id: L.cmdId(), type: "give.money", by: "Mod#1", target: target(), amount: 42 };
    sendIn(msg);
    assert.equal(money(), before + 42);
    H.runTicks(2);
    H.fireShutdown();
    H.reloadScripts();
    L.resetCaptured();
    const modules2 = await import(`${S}core/modules.js?sgreload=2`);
    const bridge2 = await import(`${S}discord/bridge.js?sgreload=2`);
    await import(`${S}discord/index.js?sgreload=2`);
    H.fireWorldLoad();
    bridge2.setBridgeClock(() => L.clockNow());
    modules2.getModule("discord").init();
    sendIn(msg);
    assert.equal(money(), before + 42, "not applied again after the restart");
    const r = resultsOf(msg.id).at(-1);
    assert.deepEqual([r.status, r.detail], ["done", "already done - not applied again"]);
});

await run();

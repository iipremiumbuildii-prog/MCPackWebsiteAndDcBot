// The whole pack (scripts/main.js, unchanged) in the fake world, talking REAL HTTP to the fake bot,
// with a stand-in for the main pack on the other side of the script events.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fake, system } from "@minecraft/server";
import { adminControl } from "@minecraft/server-admin";
import { asciiJson, encodeFrames, Reassembler } from "../scripts/frames.js";
import { SCRIPT_MODULE_UUID } from "../scripts/version.js";
import { startFakeBot } from "./fake_bot.mjs";
import { giveCmd, netControl, SECRET, until } from "./lib.mjs";

const consoleLines = [];
for (const level of ["log", "warn", "error"]) console[level] = (m) => consoleLines.push(String(m));

/** Minimal main pack: collects sg:discord messages, can answer with sglink:out events. */
const game = {
    got: [],
    hellos: [],
    hold: false,
    autoAnswer: "done",
    attach() {
        const reasm = new Reassembler();
        system.afterEvents.scriptEventReceive.subscribe(
            (ev) => {
                if (ev.id !== "sg:discord") return;
                assert.ok(ev.message.length <= 2000, "every sg:discord message <= 2000 chars");
                const text = reasm.push(ev.message, Date.now());
                if (!text) return;
                const msg = JSON.parse(text);
                if (msg.type === "hello") return game.hellos.push(msg);
                game.got.push(msg);
                if (!game.hold && game.autoAnswer) game.result(msg.id, game.autoAnswer);
            },
            { namespaces: ["sg"] },
        );
    },
    send(event) {
        for (const f of encodeFrames(event, `g${Math.random().toString(36).slice(2, 8)}`)) system.sendScriptEvent("sglink:out", f);
    },
    result(cmdId, status, detail = "ok") {
        game.send({ type: "cmd.result", cmdId, ok: status !== "failed", status, detail });
    },
};

let bot;
let boot = 0;
async function bootPack() {
    await import(`../scripts/main.js?boot=${++boot}`);
}
const lastHello = () => game.hellos.at(-1);

test("unconfigured server: a clear console warning with the exact files, hello says not connected, no HTTP", async () => {
    adminControl.set({});
    game.attach();
    await bootPack();
    await until(() => game.hellos.length >= 1, { label: "first hello" });
    const text = consoleLines.join("\n");
    assert.match(text, /Discord bridge is OFF: bridge_url is not set; bridge_secret is not set/);
    assert.ok(text.includes(`config/${SCRIPT_MODULE_UUID}/variables.json`));
    assert.equal(lastHello().ok, false);
    assert.equal(lastHello().error, "not configured on this server: bridge_url is not set; bridge_secret is not set");
    assert.equal(lastHello().lastSyncMs, 0);
    assert.equal(netControl.requests.length, 0);
    // Plain http to another machine is refused; the reason reaches the main pack's admin screen.
    adminControl.set({ bridge_url: "http://203.0.113.9:8787", bridge_secret: SECRET, server_id: "main" });
    await until(() => /plain http/.test(lastHello()?.error ?? ""), { label: "http refused", maxTicks: 1000 });
    assert.ok(lastHello().error.length <= 200);
    assert.match(lastHello().error, /allow_http/);
    assert.equal(netControl.requests.length, 0, "nothing sent over plain http");
});

test("config written later is picked up within 30 s; hello turns ok; heartbeat every 10 s", async () => {
    bot = await startFakeBot({ secret: SECRET });
    adminControl.set({ bridge_url: bot.url, bridge_secret: SECRET, server_id: "main" });
    await until(() => lastHello()?.ok === true, { label: "connected hello", maxTicks: 1500 });
    assert.equal(lastHello().version, "1.0.4");
    assert.ok(lastHello().lastSyncMs > Date.now() - 60000);
    assert.ok(!consoleLines.join("\n").includes(SECRET), "secret never printed");
    const n = game.hellos.length;
    await until(() => game.hellos.length >= n + 2, { label: "two more hellos", maxTicks: 450 });
});

test("a bot command reaches the main pack ONCE, its cmd.result goes back with the ack, and it stops", async () => {
    game.hold = true;
    const cmd = giveCmd({ name: "Crate Key ✓" });
    bot.state.queue.push(cmd);
    await until(() => game.got.some((c) => c.id === cmd.id), { label: "command in game" });
    // While the main pack is still working on it the bot keeps re-sending; the relay must not repeat it.
    await until(() => (bot.state.sentCount.get(cmd.id) ?? 0) >= 3, { label: "bot re-sends" });
    assert.equal(game.got.filter((c) => c.id === cmd.id).length, 1);
    assert.deepEqual(game.got.find((c) => c.id === cmd.id), cmd);
    game.hold = false;
    game.result(cmd.id, "done", "gave 1 diamond");
    await until(() => bot.state.acked.has(cmd.id), { label: "ack" });
    const ev = bot.state.events.find((e) => e.type === "cmd.result" && e.cmdId === cmd.id);
    assert.equal(ev.status, "done");
    assert.match(ev.id, /^ev-/);
    const sent = bot.state.sentCount.get(cmd.id);
    const reqs = bot.state.requests.length;
    await until(() => bot.state.requests.length >= reqs + 2, { label: "two more syncs" });
    assert.equal(bot.state.sentCount.get(cmd.id), sent);
});

test("queued for an offline player is acked at once; the later 'delivered' event still reaches the bot", async () => {
    game.autoAnswer = "queued";
    const cmd = giveCmd({ target: { name: "OfflineAlex" } });
    bot.state.queue.push(cmd);
    await until(() => bot.state.acked.has(cmd.id), { label: "queued ack" });
    game.autoAnswer = "done";
    game.result(cmd.id, "delivered", "delivered on join");
    await until(() => bot.state.events.some((e) => e.cmdId === cmd.id && e.status === "delivered"), { label: "delivered event" });
    assert.deepEqual(bot.state.events.filter((e) => e.cmdId === cmd.id).map((e) => e.status), ["queued", "delivered"]);
});

test("a command the bot re-sends after it was answered is re-acked without reaching the main pack again", async () => {
    const cmd = giveCmd();
    bot.state.queue.push(cmd);
    await until(() => bot.state.acked.has(cmd.id), { label: "first ack" });
    bot.state.acked.delete(cmd.id); // the bot "forgot" the ack (e.g. its store was restored from backup)
    const before = bot.state.sentCount.get(cmd.id);
    await until(() => bot.state.acked.has(cmd.id) && bot.state.sentCount.get(cmd.id) > before, { label: "re-ack" });
    assert.equal(game.got.filter((c) => c.id === cmd.id).length, 1);
});

test("a big command is framed (<= 2000 chars per message) and rebuilt exactly", async () => {
    const lore = Array.from({ length: 20 }, (_, i) => `Lore line ${i} ✓ ${"x".repeat(150)}`);
    const cmd = giveCmd({ lore });
    bot.state.queue.push(cmd);
    await until(() => game.got.some((c) => c.id === cmd.id), { label: "big command" });
    assert.deepEqual(game.got.find((c) => c.id === cmd.id).lore, lore);
    assert.ok(fake.sent.some((s) => s.id === "sg:discord" && s.message.startsWith("#")), "it really was framed");
});

test("an invalid command never reaches the main pack; the bot gets a failed cmd.result and an ack", async () => {
    const bad = { id: "bad-1", type: "give.item", target: { name: "Steve" }, item: "minecraft:dirt" };
    const spoof = { id: "bad-2", type: "hello", ok: true };
    bot.state.queue.push(bad, spoof);
    await until(() => bot.state.acked.has("bad-1") && bot.state.acked.has("bad-2"), { label: "rejections acked" });
    assert.ok(!game.got.some((c) => c.id === "bad-1" || c.id === "bad-2"));
    assert.ok(!game.hellos.some((h) => h.id === "bad-2"));
    const r = bot.state.events.find((e) => e.cmdId === "bad-1");
    assert.equal(r.status, "failed");
    assert.match(r.detail, /rejected by the link pack: missing amount/);
});

test("main pack events: framed ones are rebuilt; forged /scriptevent from a player is ignored", async () => {
    const list = Array.from({ length: 40 }, (_, i) => ({ id: `pkg${i}`, name: `Package ${i} ✓`, about: "y".repeat(80) }));
    game.send({ type: "packages", list });
    fake.foreignScriptEvent("sglink:out", asciiJson({ type: "link.request", code: "AAAAAA", playerId: "-9", name: "Hacker" }));
    game.send({ type: "chat", name: "Steve", text: "hi discord 😀" });
    await until(() => bot.state.events.some((e) => e.type === "chat" && e.name === "Steve"), { label: "chat event" });
    assert.deepEqual(bot.state.events.find((e) => e.type === "packages").list, list);
    assert.equal(bot.state.events.find((e) => e.type === "chat" && e.name === "Steve").text, "hi discord 😀");
    assert.ok(!bot.state.events.some((e) => e.name === "Hacker"));
    assert.match(consoleLines.join("\n"), /ignored sglink:out from a Entity/);
});

test("restart while the bot is down: unsent priority events and acks survive (world property) and arrive once", async () => {
    const port = bot.port;
    await bot.close();
    const cmdId = "restart-cmd-1";
    const saved = () => fake.props.get("sglink:outbox") ?? "";
    game.result(cmdId, "delivered", "delivered on join");
    // Saved on the next tick, not after the 5 s interval: a clean stop right now must not lose it.
    await until(() => saved().includes(cmdId), { label: "delivered result saved at once", maxTicks: 3 });
    game.send({ type: "link.request", code: "K7Q2MX", playerId: "-42", name: "Steve" });
    game.send({ type: "unlink", playerId: "-43", name: "Alex", by: "Alex" });
    await until(() => saved().includes("K7Q2MX") && saved().includes('"unlink"'), { label: "queue saved", maxTicks: 3 });
    // A real restart kills the script context; here the old instance must not have a request in flight.
    await until(() => netControl.inFlight === 0, { label: "old request settled" });
    fake.restart();
    bot = await startFakeBot({ secret: SECRET, port });
    game.hellos.length = 0;
    game.attach();
    await bootPack();
    await until(() => bot.state.events.some((e) => e.type === "link.request"), { label: "restored events sent", maxTicks: 1500 });
    assert.ok(bot.state.acked.has(cmdId));
    assert.equal(bot.state.events.filter((e) => e.cmdId === cmdId).length, 1);
    assert.equal(bot.state.events.filter((e) => e.type === "unlink" && e.playerId === "-43").length, 1, "the unlink survived the restart");
    assert.match(consoleLines.join("\n"), /restored 3 unsent event/);
    assert.ok(!consoleLines.some((l) => /arrive on this server as/.test(l)), "self-test: script events arrive as Server here");
    await until(() => lastHello()?.ok === true, { label: "hello after restart" });
    await bot.close();
    assert.deepEqual(fake.errors, []);
});

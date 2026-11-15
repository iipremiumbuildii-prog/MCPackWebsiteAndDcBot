// scenario.discord_frames - the script-event framing between the SkyGen Discord Link pack and the main
// pack (DISCORD_CONTRACT.md "Final notes"): a message over 2000 characters travels as frames
// "#cid:i/n:slice" of pure-ASCII JSON. Both directions are checked against the LINK PACK's own code
// (link_pack/scripts/frames.js): its encodeFrames makes the frames this pack reads, and its
// Reassembler reads the frames this pack sends (scenario.discord_lib.mjs). Also: command ids in the
// link pack's format, the hello rules ("connected" = a hello in the last 25 s that says ok, and the
// reason when it is not), and events kept inside the bot's ranges. Run from ROOT:
//   node harness/runall.mjs scenario.discord_frames
// NOT covered: the engine's real script-event size limit (the mock has none; the 2000-character
// budget is the contract's).
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, bridge, command, hello, out, take, resultOf, resultsOf, join, cmd, said, sendIn, sendFramed } = L;
const S = "../../BP/scripts/";
const linkFrames = await import("../../link_pack/scripts/frames.js");
const frames = await import(`${S}discord/frames.js`);
const { getMoney } = await import(`${S}core/money.js`);
const { banPlayer, unban } = await import(`${S}staff/punish.js`);
const { statusLines } = await import(`${S}discord/menu_admin.js`);
const relay = await import(`${S}discord/relay.js`);
const packages = await import(`${S}discord/packages.js`);

const steve = join("Steve");
const admin = join("Boss", { op: true });
H.runTicks(80);
hello();
take();
const target = (p = steve) => ({ playerId: p.id, name: p.name });
const ASCII = /^[\x20-\x7e]*$/;

// -------------------------------------------------------------------------------------------
test("the two packs frame the same way: this pack's frames.js matches the link pack's exactly", () => {
    const values = [
        { type: "chat", text: "short" },
        { type: "x", text: "a".repeat(5000) },
        { type: "x", text: "é☃😀 mixed ".repeat(400), list: Array.from({ length: 40 }, (_, i) => ({ i, s: "ü".repeat(i) })) },
    ];
    for (const v of values) {
        const text = frames.asciiJson(v);
        assert.equal(text, linkFrames.asciiJson(v), "the same ASCII JSON");
        assert.ok(ASCII.test(text));
        assert.deepEqual(frames.frameText(text, "abc12"), linkFrames.encodeFrames(v, "abc12"), "the same frames");
        const mine = new frames.Reassembler();
        const theirs = new linkFrames.Reassembler();
        let a;
        let b;
        for (const f of linkFrames.encodeFrames(v, "zz9")) a = mine.push(f, 0) ?? a;
        for (const f of frames.frameText(text, "q1")) b = theirs.push(f, 0) ?? b;
        assert.deepEqual([JSON.parse(a), JSON.parse(b)], [v, v], "each reads the other's frames");
    }
    assert.equal(frames.frameText("x".repeat(2000 * 70), "a"), undefined, "more than 64 frames: not sent");
});

// -------------------------------------------------------------------------------------------
test("a command the link pack had to split into frames is put back together and applied once", () => {
    const lore = Array.from({ length: 10 }, (_, i) => `${i} ${"é".repeat(40)}`);
    const msg = { id: L.cmdId(), type: "give.item", by: "Mod#1", at: L.clockNow(), target: target(), item: "minecraft:emerald", amount: 2, name: "★ Store Gem ★", lore };
    const sentFrames = sendFramed(msg, "abc1");
    assert.ok(sentFrames.length >= 2 && sentFrames.every((f) => f.length <= 2000 && f.startsWith("#abc1:")), `${sentFrames.length} frames`);
    assert.equal(resultOf(msg.id)?.status, "done", JSON.stringify(resultOf(msg.id)));
    assert.equal(L.countItem(steve, "minecraft:emerald"), 2);
    const c = steve.getComponent("minecraft:inventory").container;
    const gem = [...Array(c.size).keys()].map((i) => c.getItem(i)).find((s) => s?.typeId === "minecraft:emerald");
    assert.equal(gem.nameTag, "★ Store Gem ★", "non-ASCII survives the \\u escapes");
    assert.deepEqual(gem.getLore(), lore);

    // the link pack relays an unanswered id again after 30 s: the dedupe still holds
    sendFramed(msg, "abc2");
    assert.equal(L.countItem(steve, "minecraft:emerald"), 2, "not applied twice");
    assert.deepEqual(resultsOf(msg.id).map((r) => r.status), ["done", "done"]);

    // frames may arrive in any order
    const before = getMoney(steve);
    const m2 = { id: L.cmdId(), type: "give.money", by: "Mod#1", target: target(), amount: 7, note: "ä".repeat(600) };
    const list = linkFrames.encodeFrames(m2, "rev1");
    assert.ok(list.length >= 2);
    for (const f of [...list].reverse()) sendIn(f);
    assert.equal(getMoney(steve), before + 7);
    assert.equal(resultOf(m2.id).status, "done");
    L.noExceptions();
});

test("broken frames apply nothing: a missing frame, garbage, and a set left incomplete for 15 s", () => {
    const before = getMoney(steve);
    const msg = { id: L.cmdId(), type: "give.money", by: "Mod#1", target: target(), amount: 50, pad: "x".repeat(4500) };
    const list = linkFrames.encodeFrames(msg, "gap1");
    assert.ok(list.length >= 3, `${list.length} frames`);
    for (const f of list.slice(0, -1)) sendIn(f);
    assert.equal(resultOf(msg.id), undefined, "waits for the last frame");
    for (const junk of ["#", "#gap2:3/2:x", "#GAP:0/2:x", "#gap3:0/99:x", "#gap4:0/1:{}", "y".repeat(2100), "", "}{", "#gap5:a/2:x"]) sendIn(junk);
    L.tick(16_000);
    sendIn(list.at(-1));
    assert.equal(resultOf(msg.id), undefined, "the set was dropped after 15 s: a lone last frame is not a message");
    assert.equal(getMoney(steve), before);
    hello();
    for (const f of linkFrames.encodeFrames(msg, "gap6")) sendIn(f);
    assert.equal(resultOf(msg.id)?.status, "done", "sent again whole, it works");
    assert.equal(getMoney(steve), before + 50);
    L.noExceptions();
});

// -------------------------------------------------------------------------------------------
test("command ids in the link pack's format are accepted, not only UUIDs; anything else is ignored", () => {
    for (const id of ["cmd-1", "q_7.a:b", "A", `x${"y".repeat(63)}`]) {
        command("chat", { author: "Bot", text: `id ${id}` }, id);
        assert.equal(resultOf(id)?.status, "done", id);
    }
    for (const id of ["-x", "_x", ".x", "a b", `x${"y".repeat(64)}`, "ä1"]) {
        command("chat", { author: "Bot", text: "nope" }, id);
        assert.equal(resultOf(id), undefined, `"${id}" is not an id the link pack would pass`);
    }
});

// -------------------------------------------------------------------------------------------
test("big events go out as frames the link pack reads back: every online name in the status", () => {
    const crowd = Array.from({ length: 70 }, (_, i) => H.addPlayer({ name: `Gamertag With A Long Name ${String(i).padStart(6, "0")}` }));
    take();
    const mark = L.rawFrames().list.length;
    assert.equal(relay.sendStatus(), true);
    const st = out("status").at(-1);
    assert.equal(st.count, L.world.getAllPlayers().length, "nobody here is vanished");
    assert.ok(crowd.every((p) => st.online.includes(p.name)), `${st.online.length} names: every one is there`);
    assert.equal(st.online.length, st.count, "nobody left out");
    const raw = L.rawFrames();
    const mine = raw.list.slice(mark);
    assert.ok(mine.length >= 2 && mine.every((f) => f.message.length <= 2000 && ASCII.test(f.message)), `${mine.length} frames, each <= 2000 ASCII characters`);
    assert.ok(mine[0].message.startsWith("#"));
    assert.deepEqual([raw.malformed, raw.waiting], [0, 0], "the link pack read every frame");
    for (const p of crowd) H.removePlayer(p);
});

test("the whole package list goes in one event (the bot keeps the latest list), framed when it is big", () => {
    for (let i = 0; i < packages.MAX_PACKAGES; i++) {
        const made = packages.createPackage(`Package ${String(i).padStart(2, "0")} ${"N".repeat(20)}`, "A".repeat(100));
        assert.ok(made.ok, made.error);
    }
    take();
    hello();
    const id = command("packages.list");
    assert.equal(resultOf(id).detail, `sent the list of ${packages.MAX_PACKAGES} package(s)`);
    const ev = out("packages");
    assert.equal(ev.length, 1, "one event");
    assert.equal(ev[0].list.length, packages.MAX_PACKAGES);
    assert.deepEqual(Object.keys(ev[0].list[0]).sort(), ["about", "id", "name"]);
    assert.deepEqual([L.rawFrames().malformed, L.rawFrames().waiting], [0, 0]);
});

test("non-ASCII chat reaches the link pack as pure ASCII and reads back the same", () => {
    hello();
    take();
    const mark = L.rawFrames().list.length;
    L.tick(11_000);
    H.chat(steve, "§ahéllo ☃ 😀 ünïcode");
    H.runTicks(1);
    assert.deepEqual(take("chat").map((e) => e.text), ["héllo ☃ 😀 ünïcode"]);
    const raw = L.rawFrames().list.slice(mark).filter((f) => f.id === "sglink:out");
    assert.ok(raw.length === 1 && ASCII.test(raw[0].message), raw.map((f) => f.message).join(" | "));
});

// -------------------------------------------------------------------------------------------
test("connected = a hello in the last 25 s that says ok; the link pack's reason is shown when it is not", () => {
    hello();
    assert.equal(bridge.linkState().ok, true);
    L.tick(26_000);
    assert.deepEqual([bridge.linkState().present, bridge.linkState().ok], [true, false], "26 s without a hello: running, not connected");
    assert.match(statusLines()[0], /no hello for 26 s/, statusLines()[0]);
    hello(false, { error: "bot unreachable (HTTP 502)", queued: 12, dropped: 3 });
    const lines = statusLines().join("\n").replace(/§./g, "");
    assert.match(lines, /bot unreachable \(HTTP 502\)/, lines);
    assert.match(lines, /12 waiting to go to the bot/, lines);
    assert.match(lines, /3 dropped/, lines);
    L.tick(6000);
    cmd(steve, "link ABC123");
    assert.ok(said(steve, "The Discord bot can't be reached right now"), L.last(steve));
    sendIn({ type: "hello", version: { evil: 1 }, ok: "yes", lastSyncMs: "soon", dropped: -5, queued: "x", error: 42 });
    assert.equal(bridge.linkState().ok, false, "ok must be exactly true");
    assert.ok(statusLines().length >= 1);
    hello(true);
    assert.equal(bridge.linkState().ok, true);
    assert.match(statusLines()[0], /§aconnected/);
    assert.doesNotMatch(statusLines().join("\n"), /waiting to go to the bot|dropped/, "nothing to report once the queue is empty");
    L.noExceptions();
});

test("a ban made in game for longer than the bot's 10-year range is sent as 10 years", () => {
    hello();
    take();
    banPlayer({ name: "Forever" }, { seconds: 50 * 365 * 86400, reason: "x", byName: "Boss" });
    H.runTicks(101);
    const b = out("ban").find((e) => e.name === "Forever");
    assert.ok(b, "sent");
    assert.equal(b.seconds, 315_360_000);
    unban("Forever", "Boss");
    H.runTicks(101);
    assert.deepEqual(out("unban").map((e) => e.name), ["Forever"]);
    L.noExceptions();
});

await run();

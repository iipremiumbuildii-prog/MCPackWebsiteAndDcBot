// The relay's trust rule for "sglink:out" and its start-up self-test, against a stub `system` whose
// script-sent events can carry any sourceType (the real label is only knowable on a live BDS).
import assert from "node:assert/strict";
import { test } from "node:test";
import { asciiJson } from "../scripts/frames.js";
import { Outbox } from "../scripts/outbox.js";
import { createRelay, OUT_EVENT_ID, SELFTEST_EVENT_ID } from "../scripts/relay.js";

/** A stub system: sendScriptEvent queues the event with `scriptSource` as its sourceType. */
function stubWorld(scriptSource) {
    const queue = [];
    const subs = [];
    const system = {
        sendScriptEvent: (id, message) => queue.push({ id, message, sourceType: scriptSource }),
        afterEvents: { scriptEventReceive: { subscribe: (cb) => subs.push(cb) } },
    };
    const lines = [];
    const log = { info: (m) => lines.push(m), warn: (m) => lines.push(m), error: (m) => lines.push(`ERROR ${m}`), throttled: (_k, _l, m) => lines.push(m), forget() {} };
    const flush = () => {
        for (const ev of queue.splice(0)) for (const cb of subs) cb(ev);
    };
    const inject = (ev) => subs.forEach((cb) => cb(ev));
    return { system, log, lines, flush, inject, queue };
}

const linkReq = (name) => asciiJson({ type: "link.request", code: "K7Q2MX", playerId: "-1", name });

function setup(scriptSource) {
    const w = stubWorld(scriptSource);
    const outbox = new Outbox();
    const relay = createRelay({ system: w.system, outbox, log: w.log, version: "test", serverSource: "Server" });
    return { ...w, outbox, relay };
}

test("sourceType Server (the expected case): self-test is silent, scripts are relayed, players / blocks / NPCs are not", () => {
    const s = setup("Server");
    s.relay.selfTest();
    s.flush();
    assert.equal(s.relay.scriptSource(), "Server");
    assert.ok(!s.lines.some((l) => l.startsWith("ERROR")));
    s.inject({ id: OUT_EVENT_ID, message: linkReq("Script"), sourceType: "Server" });
    s.inject({ id: OUT_EVENT_ID, message: linkReq("Player"), sourceType: "Entity", sourceEntity: { typeId: "minecraft:player" } });
    s.inject({ id: OUT_EVENT_ID, message: linkReq("CmdBlock"), sourceType: "Block", sourceBlock: { typeId: "minecraft:command_block" } });
    s.inject({ id: OUT_EVENT_ID, message: linkReq("Npc"), sourceType: "NPCDialogue", sourceEntity: {}, initiator: {} });
    s.inject({ id: OUT_EVENT_ID, message: linkReq("BareEntity"), sourceType: "Entity" });
    assert.deepEqual(s.outbox.events.map((e) => e.name), ["Script"]);
    assert.equal(s.relay.stats.foreign, 4);
});

test("a server that labels script events differently: a loud console error, and that label is accepted only with no actor", () => {
    const s = setup("Entity");
    s.inject({ id: OUT_EVENT_ID, message: linkReq("BeforeSelfTest"), sourceType: "Entity" });
    assert.equal(s.outbox.size, 0, "nothing extra is trusted before the self-test answered");
    s.relay.selfTest();
    s.flush();
    assert.equal(s.relay.scriptSource(), "Entity");
    assert.match(s.lines.join("\n"), /ERROR script events sent by scripts arrive on this server as "Entity", not "Server".*SkyGen Creator must do the same/);
    s.inject({ id: OUT_EVENT_ID, message: linkReq("Script"), sourceType: "Entity" });
    s.inject({ id: OUT_EVENT_ID, message: linkReq("Player"), sourceType: "Entity", sourceEntity: { typeId: "minecraft:player" } });
    s.inject({ id: OUT_EVENT_ID, message: linkReq("CmdBlock"), sourceType: "Block", sourceBlock: {} });
    s.inject({ id: OUT_EVENT_ID, message: linkReq("Console"), sourceType: "Server" });
    assert.deepEqual(s.outbox.events.map((e) => e.name), ["Script", "Console"]);
});

test("the self-test cannot be spoofed: a wrong token or an event with a player behind it is ignored", () => {
    const s = setup("Server");
    s.inject({ id: SELFTEST_EVENT_ID, message: "0000000000000000", sourceType: "Entity" });
    assert.equal(s.relay.scriptSource(), undefined, "wrong token");
    s.relay.selfTest();
    const token = s.queue[0].message;
    // A player who somehow knew the token: the event has a sourceEntity, so it does not count.
    s.inject({ id: SELFTEST_EVENT_ID, message: token, sourceType: "Entity", sourceEntity: { typeId: "minecraft:player" } });
    assert.equal(s.relay.scriptSource(), undefined, "a player's copy of the token is ignored");
    s.flush();
    assert.equal(s.relay.scriptSource(), "Server");
    s.inject({ id: OUT_EVENT_ID, message: linkReq("BareEntity"), sourceType: "Entity" });
    assert.equal(s.outbox.size, 0);
});

test("an unlink event is validated and queued as priority (needs a playerId)", () => {
    const s = setup("Server");
    s.inject({ id: OUT_EVENT_ID, message: asciiJson({ type: "unlink", playerId: "-42", name: "Steve", by: "Steve" }), sourceType: "Server" });
    s.inject({ id: OUT_EVENT_ID, message: asciiJson({ type: "unlink", name: "NoId" }), sourceType: "Server" });
    assert.deepEqual(s.outbox.events.map((e) => [e.type, e.playerId]), [["unlink", "-42"]]);
    assert.equal(s.relay.stats.badEvents, 1);
    assert.equal(s.outbox.dirty, true, "priority: marked for saving");
});

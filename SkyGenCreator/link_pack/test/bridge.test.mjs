// The HTTP sync loop against a REAL local HTTP server that checks signatures with node:crypto.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHmac } from "node:crypto";
import { MAX_BACKOFF_MS } from "../scripts/bridge.js";
import { giveCmd, netControl, SECRET, setupBridge, until } from "./lib.mjs";

async function started(t, opts) {
    const s = await setupBridge(opts);
    netControl.reset();
    t.after(async () => {
        s.bridge.stop();
        await s.bot.close();
    });
    return s;
}

test("signed round trip: the bot verifies our HMAC, we verify its reply, events + acks + commands flow", async (t) => {
    const { bot, outbox, got, bridge } = await started(t);
    outbox.push({ id: "e1", at: 1, type: "chat", name: "Steve", text: "héllo 😀 §a" });
    outbox.push({ id: "e2", at: 2, type: "cmd.result", cmdId: "old", ok: true, status: "done" });
    outbox.ack("old");
    const cmd = giveCmd({ name: "Ünïcode ✓" });
    bot.state.queue.push(cmd);
    bridge.start(0);
    await until(() => got.length >= 1, { label: "first command" });
    assert.deepEqual(got[0], cmd, "command arrives intact (non-ASCII too)");
    assert.deepEqual(bot.state.rejected, []);
    assert.deepEqual(bot.state.events.map((e) => e.id), ["e1", "e2"]);
    assert.equal(bot.state.events[0].text, "héllo 😀 §a");
    assert.ok(bot.state.acked.has("old"));
    assert.match(bot.state.rawBodies[0], /^[\x00-\x7e]*$/, "request body is pure ASCII");
    const body = bot.state.requests[0];
    assert.equal(body.server, "main");
    assert.equal(body.seq, 1);
    assert.deepEqual(body.meta, { version: "test", boot: "b00t", dropped: 0, queued: 2 });
    assert.equal(outbox.size, 0);
    assert.equal(outbox.acks.size, 0);
    assert.equal(bridge.health().ok, true);

    // Headers: fresh nonce per request, time = now, signature = node HMAC of sgreq\ntime\nnonce\nbody.
    const req = netControl.requests[0];
    const h = Object.fromEntries(req.headers);
    assert.equal(h["Content-Type"], "application/json");
    assert.match(h["X-SG-Nonce"], /^[0-9a-f]{16}$/);
    assert.ok(Math.abs(Date.now() - Number(h["X-SG-Time"])) < 5000);
    assert.equal(h["X-SG-Sig"], createHmac("sha256", SECRET).update(`sgreq\n${h["X-SG-Time"]}\n${h["X-SG-Nonce"]}\n${req.body}`).digest("hex"));

    // Unacked commands are re-sent; once acked they stop.
    await until(() => got.length >= 2, { label: "re-send" });
    outbox.ack(cmd.id);
    await until(() => bot.state.acked.has(cmd.id), { label: "ack reaches bot" });
    const sent = bot.state.sentCount.get(cmd.id);
    const reqs = bot.state.requests.length;
    await until(() => bot.state.requests.length >= reqs + 3, { label: "three more syncs" });
    assert.equal(bot.state.sentCount.get(cmd.id), sent, "acked command is not sent again");
    const nonces = netControl.requests.map((r) => Object.fromEntries(r.headers)["X-SG-Nonce"]);
    assert.equal(new Set(nonces).size, nonces.length, "every request has its own nonce");
    const seqs = bot.state.requests.map((r) => r.seq);
    assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
});

test("bad replies are dropped whole: wrong signature, unsigned, altered, stale, replayed, reflected, for another request, no commands, not JSON", async (t) => {
    const { bot, got, bridge } = await started(t);
    const cmd = giveCmd();
    bot.state.queue.push(cmd);
    bridge.start(0);
    await until(() => bridge.state.okCount >= 1, { label: "first good sync" });
    const expect = {
        badsig: /signature is wrong/,
        nosig: /unsigned reply/,
        altered: /signature is wrong/,
        stale: /more than 60 s off/,
        replay: /signature is wrong/, // an old reply is bound to an old request's nonce
        samenonce: /replayed/, // bound to this request, but a reply nonce seen before
        reflect: /signature is wrong/, // our own signed request echoed back as the reply
        wrongreq: /signature is wrong/,
        nocommands: /no commands list/,
        notjson: /not JSON/,
    };
    for (const [mode, re] of Object.entries(expect)) {
        const before = got.length;
        const fails = bridge.state.failCount;
        bot.state.mode = mode;
        await until(() => bridge.state.failCount > fails, { label: `failure in mode ${mode}` });
        assert.match(bridge.state.lastError, re, mode);
        assert.equal(got.length, before, `${mode}: no command relayed from a bad reply`);
        bot.state.mode = "ok";
        const oks = bridge.state.okCount;
        await until(() => bridge.state.okCount > oks, { label: `recovery after ${mode}` });
    }
});

test("security probe 4: our own request reflected back is NOT a sync - the events and acks stay queued", async (t) => {
    const { bot, outbox, bridge } = await started(t);
    outbox.push({ id: "r1", at: 1, type: "cmd.result", cmdId: "cmd-1", ok: true, status: "done", detail: "gave 64x Diamond" });
    outbox.ack("cmd-1");
    bot.state.mode = "reflect";
    bridge.start(0);
    await until(() => bridge.state.failCount >= 2, { label: "two reflected replies" });
    assert.equal(bridge.state.okCount, 0, "never counted as a verified sync");
    assert.equal(bridge.health().ok, false);
    assert.equal(outbox.size, 1, "the cmd.result is still queued");
    assert.deepEqual([...outbox.acks], ["cmd-1"], "the ack is still queued");
    bot.state.mode = "ok";
    await until(() => outbox.size === 0 && outbox.acks.size === 0, { label: "real sync", maxTicks: 3000 });
    assert.ok(bot.state.acked.has("cmd-1"));
});

test("raw UTF-8 replies still verify; a bad signature on a non-ASCII reply says the bot must send ASCII", async (t) => {
    const { bot, got, bridge } = await started(t);
    bot.state.asciiReplies = false;
    const cmd = giveCmd({ name: "Épée ✓ 😀" });
    bot.state.queue.push(cmd);
    bridge.start(0);
    await until(() => got.length >= 1, { label: "non-ASCII reply accepted" });
    assert.deepEqual(got[0], cmd);
    assert.match(bot.state.lastReply.body, /😀/, "the reply really was raw UTF-8");
    const fails = bridge.state.failCount;
    bot.state.mode = "badsig";
    await until(() => bridge.state.failCount > fails, { label: "bad signature" });
    assert.match(bridge.state.lastError, /signature is wrong.*non-ASCII.*ASCII-only/);
    assert.ok(bridge.state.lastError.length <= 200, "fits the hello error field");
});

test("HTTP 429 (blocked after rejected requests): a hint naming bridge_secret + clock, Retry-After honoured", async (t) => {
    const { bot, timers, bridge } = await started(t);
    bot.state.mode = "e429";
    bot.state.retryAfter = 45;
    bridge.start(0);
    await until(() => bridge.state.failures >= 1, { label: "429" });
    assert.match(bridge.state.lastError, /HTTP 429.*bridge_secret.*clock/);
    assert.equal(timers.delays.at(-1), 45000, "next try waits for Retry-After");
    bot.state.retryAfter = 600;
    await until(() => bridge.state.failures >= 2, { label: "second 429", maxTicks: 3000 });
    assert.equal(timers.delays.at(-1), MAX_BACKOFF_MS, "Retry-After is capped at 60 s");
});

test("a pack secret that differs from the bot's: HTTP 401, a message naming bridge_secret, nothing lost", async (t) => {
    const { bot, outbox, bridge } = await started(t, { packSecret: `${SECRET}x` });
    outbox.push({ id: "keep", at: 1, type: "link.request", code: "ABC123", playerId: "-1", name: "Steve" });
    bridge.start(0);
    await until(() => bridge.state.failCount >= 2, { label: "two failures" });
    assert.match(bridge.state.lastError, /HTTP 401.*bridge_secret is not the bot's BRIDGE_SECRET/);
    assert.doesNotMatch(bridge.state.lastError, /clock/, "the bot said why: no either/or guess");
    assert.ok(bot.state.rejected.every((r) => r === "bad signature"));
    assert.equal(outbox.size, 1);
    assert.equal(bridge.health().ok, false);
});

test("401 reasons from the bot become precise hints (clock, old release); an unknown reason keeps the generic one", async (t) => {
    const { bot, bridge } = await started(t, { clock: () => Date.now() - 120000 });
    bridge.start(0);
    await until(() => bridge.state.failCount >= 1, { label: "clock skew" });
    assert.deepEqual(bot.state.rejected.slice(0, 1), ["stale"]);
    assert.match(bridge.state.lastError, /HTTP 401.*clock is more than 60 s off/);
    for (const [reason, re] of [["old_scheme", /different releases/], ["__proto__", /bridge_secret is not the bot's BRIDGE_SECRET, or this server's clock/]]) {
        bot.state.rejectReason = reason;
        const fails = bridge.state.failCount;
        await until(() => bridge.state.failCount > fails, { label: reason, maxTicks: 3000 });
        assert.match(bridge.state.lastError, re, reason);
    }
});

test("bot down: exponential backoff with jitter capped at 60 s, then recovery delivers everything exactly once", async (t) => {
    const { bot, outbox, timers, bridge, cap } = await started(t);
    const port = bot.port;
    await bot.close();
    for (let i = 0; i < 5; i++) outbox.push({ id: `ev${i}`, at: i, type: "cmd.result", cmdId: `c${i}`, status: "done" });
    bridge.start(0);
    await until(() => bridge.state.failures >= 7, { label: "7 failures", maxTicks: 20000 });
    // delays = [start 0, watchdog, backoff 1, watchdog, backoff 2, ...]
    const backoffs = timers.delays.filter((_, i) => i >= 2 && i % 2 === 0);
    assert.ok(timers.delays.filter((_, i) => i % 2 === 1).every((d) => d === 15000));
    // failure n: random in [cap/2, cap], cap = min(60 s, 2 s * 2^n)
    backoffs.slice(0, 7).forEach((d, i) => {
        const capMs = Math.min(MAX_BACKOFF_MS, 2000 * 2 ** (i + 1));
        assert.ok(d >= capMs / 2 && d <= capMs, `backoff ${i + 1} = ${d} not in [${capMs / 2}, ${capMs}]`);
    });
    assert.ok(new Set(backoffs).size > 3, "jittered");
    assert.match(bridge.state.lastError, /unreachable/);
    assert.ok(cap.lines.length < 5, "console is throttled during an outage");
    assert.equal(outbox.size, 5);

    const { startFakeBot } = await import("./fake_bot.mjs");
    const bot2 = await startFakeBot({ secret: SECRET, port });
    t.after(() => bot2.close());
    await until(() => bridge.state.okCount >= 1, { label: "recovery", maxTicks: 3000 });
    assert.deepEqual(bot2.state.events.map((e) => e.id), ["ev0", "ev1", "ev2", "ev3", "ev4"]);
    assert.equal(bot2.state.duplicateEvents, 0);
    assert.equal(outbox.size, 0);
    assert.match(cap.text(), /reconnected after 7 failed sync/);
});

test("a status-0 'response' (engine reports no connection) is a failure too", async (t) => {
    const { bot, bridge } = await started(t);
    await bot.close();
    netControl.networkErrorAs = "status0";
    bridge.start(0);
    await until(() => bridge.state.failures >= 1, { label: "failure" });
    assert.match(bridge.state.lastError, /unreachable/);
});

test("server 500s: retried, the queued events survive and arrive once", async (t) => {
    const { bot, outbox, bridge } = await started(t);
    outbox.push({ id: "x1", at: 1, type: "ban", name: "Griefer" });
    bot.state.mode = "e500";
    bridge.start(0);
    await until(() => bridge.state.failures >= 2, { label: "500s" });
    assert.match(bridge.state.lastError, /HTTP 500/);
    bot.state.mode = "ok";
    await until(() => bridge.state.okCount >= 1, { label: "recovery", maxTicks: 3000 });
    assert.equal(bot.state.events.filter((e) => e.id === "x1").length, 1);
});

test("pollSeconds from the bot is used and clamped to 1..60", async (t) => {
    const { bot, timers, bridge } = await started(t);
    bridge.start(0);
    for (const [poll, want] of [[5, 5000], [0.1, 1000], [999, 60000]]) {
        bot.state.pollSeconds = poll;
        const oks = bridge.state.okCount;
        await until(() => bridge.state.okCount > oks, { label: `poll ${poll}`, maxTicks: 3000 });
        assert.equal(bridge.state.pollSeconds, want / 1000);
        assert.ok(timers.delays.includes(want), `scheduled ${want} ms`);
        bot.state.pollSeconds = 2;
        await until(() => bridge.state.okCount > oks + 1, { label: "back to 2 s", maxTicks: 3000 });
    }
});

test("more waiting (25 commands, or events left behind) -> next sync after 0.5 s", async (t) => {
    const { bot, outbox, got, timers, bridge } = await started(t);
    for (let i = 0; i < 30; i++) bot.state.queue.push(giveCmd());
    for (let i = 0; i < 120; i++) outbox.push({ id: `m${i}`, at: i, type: "chat", name: "a", text: "b" });
    bridge.start(0);
    await until(() => bridge.state.okCount >= 1, { label: "first sync" });
    assert.equal(got.length, 25, "at most 25 commands per sync");
    assert.equal(bot.state.requests[0].events.length, 50, "at most 50 events per sync");
    assert.equal(timers.delays.at(-1), 500);
    await until(() => outbox.size === 0, { label: "drain" });
    assert.equal(bot.state.events.length, 120);
});

test("request body too large for the BDS limit: smaller batches, everything still delivered once", async (t) => {
    const { bot, outbox, bridge } = await started(t);
    netControl.maxBodyBytes = 6000;
    for (let i = 0; i < 40; i++) outbox.push({ id: `big${i}`, at: i, type: "chat", name: "a", text: "t".repeat(400) });
    bridge.start(0);
    await until(() => outbox.size === 0, { label: "all sent", maxTicks: 20000 });
    assert.equal(bot.state.events.length, 40);
    assert.equal(bot.state.duplicateEvents, 0);
    assert.ok(bot.state.rawBodies.every((b) => Buffer.byteLength(b) <= 6000));
});

test("URI not allowed / TLS only: 60 s retry and a console error that says what to fix", async (t) => {
    const { bridge, timers, cap } = await started(t);
    netControl.allow = ["https://somewhere-else.net/"];
    bridge.start(0);
    await until(() => bridge.state.failures >= 1, { label: "refused" });
    assert.match(bridge.state.lastError, /allow list/);
    assert.equal(timers.delays.at(-1), 60000);
    assert.match(cap.text(), /allow list/);
    netControl.allow = null;
    netControl.tlsOnly = true;
    await until(() => bridge.state.failures >= 2, { label: "tls only", maxTicks: 3000 });
    assert.match(bridge.state.lastError, /https/);
});

test("a hung bot: the watchdog gives up after 15 s game time, the late answer is ignored, syncing resumes", async (t) => {
    const { bot, bridge, got } = await started(t);
    bot.state.mode = "hang";
    bridge.start(0);
    await until(() => bridge.state.failures >= 1, { label: "watchdog", freeze: false, maxTicks: 1000 });
    assert.match(bridge.state.lastError, /no answer within 15 s/);
    const fails = bridge.state.failCount;
    bot.state.mode = "ok";
    bot.state.queue.push(giveCmd());
    bot.unhang();
    await until(() => bridge.state.okCount >= 1, { label: "recovery", maxTicks: 3000 });
    assert.equal(bridge.state.failCount, fails, "the late 503 for the abandoned request was ignored");
    assert.equal(got.length, 1);
});

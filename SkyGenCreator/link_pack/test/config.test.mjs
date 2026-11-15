// Reading bridge_url / bridge_secret / server_id from the BDS variables.
import assert from "node:assert/strict";
import { test } from "node:test";
import { configHelp, MIN_SECRET_CHARS, readConfig } from "../scripts/config.js";
import { SCRIPT_MODULE_UUID } from "../scripts/version.js";

const SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
const vars = (o) => ({ get: (k) => o[k] });

test("a good config gives the full endpoint, the secret and the server id", () => {
    const c = readConfig(vars({ bridge_url: "https://bot.skygen.net/", bridge_secret: SECRET, server_id: "main" }));
    assert.equal(c.ok, true);
    assert.equal(c.url, "https://bot.skygen.net/bridge/v1/sync");
    assert.equal(c.secret, SECRET);
    assert.equal(c.serverId, "main");
    assert.deepEqual(c.warnings, []);
});

test("URL normalisation: path prefix kept, the sync path is not doubled", () => {
    assert.equal(readConfig(vars({ bridge_url: "https://h.net/sg", bridge_secret: SECRET })).url, "https://h.net/sg/bridge/v1/sync");
    assert.equal(readConfig(vars({ bridge_url: "https://h.net/bridge/v1/sync/", bridge_secret: SECRET })).url, "https://h.net/bridge/v1/sync");
});

test("plain http: refused to another machine unless allow_http is true (then a warning); fine to this machine", () => {
    const remote = readConfig(vars({ bridge_url: "http://10.0.0.5:8080", bridge_secret: SECRET, server_id: "s1" }));
    assert.equal(remote.ok, false);
    assert.match(remote.problems.join(), /plain http.*https.*"allow_http": true/);
    for (const allow of [true, "true"]) {
        const opted = readConfig(vars({ bridge_url: "http://203.0.113.7:8787", bridge_secret: SECRET, server_id: "s1", allow_http: allow }));
        assert.equal(opted.ok, true, `allow_http ${JSON.stringify(allow)}`);
        assert.equal(opted.url, "http://203.0.113.7:8787/bridge/v1/sync");
        assert.match(opted.warnings.join(), /plain http \(allow_http is on\)/);
    }
    assert.equal(readConfig(vars({ bridge_url: "http://h.net", bridge_secret: SECRET, allow_http: "yes" })).ok, false, "only true / \"true\" opt in");
    for (const local of ["http://127.0.0.1:8787", "http://localhost:8787/sg", "http://[::1]:8787", "HTTP://LOCALHOST"]) {
        const c = readConfig(vars({ bridge_url: local, bridge_secret: SECRET, server_id: "s1" }));
        assert.equal(c.ok, true, local);
        assert.deepEqual(c.warnings, [], `${local}: no warning`);
    }
    assert.equal(readConfig(vars({ bridge_url: "http://127.0.0.1.evil.net", bridge_secret: SECRET })).ok, false, "not fooled by a lookalike host");
    assert.equal(readConfig(vars({ bridge_url: "http://localhost.evil.net:80", bridge_secret: SECRET })).ok, false);
});

test("the secret follows the bot's rule: trimmed, no inner spaces, 32-256 chars, README placeholder caught", () => {
    const padded = readConfig(vars({ bridge_url: "https://h.net", bridge_secret: ` ${SECRET}\n`, server_id: "main" }));
    assert.equal(padded.ok, true);
    assert.equal(padded.secret, SECRET, "same bytes as the bot's trimmed BRIDGE_SECRET");
    assert.match(padded.warnings.join(), /start or end - ignored/);
    const inner = readConfig(vars({ bridge_url: "https://h.net", bridge_secret: `${SECRET.slice(0, 20)} ${SECRET.slice(20)}` }));
    assert.match(inner.problems.join(), /spaces or line breaks/);
    assert.ok(!inner.problems.join().includes(SECRET.slice(0, 20)), "secret not echoed");
    for (const p of ["PASTE THE SAME VALUE AS BRIDGE_SECRET IN THE BOT .env", "paste_here_0123456789abcdef0123456789", "<same value as BRIDGE_SECRET in the bot .env>", "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "...0123456789abcdef0123456789abcdef"]) {
        assert.match(readConfig(vars({ bridge_url: "https://h.net", bridge_secret: p })).problems.join(), /placeholder/, p);
    }
    assert.match(readConfig(vars({ bridge_url: "https://h.net", bridge_secret: "a".repeat(257) })).problems.join(), /too long/);
    assert.equal(readConfig(vars({ bridge_url: "https://h.net", bridge_secret: "a1".repeat(128) })).ok, true, "256 is fine");
    assert.equal(readConfig(vars({ bridge_url: "https://h.net", bridge_secret: SECRET, server_id: " main " })).serverId, "main");
});

test("server_id defaults to main (with a warning), numbers are accepted, junk is refused", () => {
    const d = readConfig(vars({ bridge_url: "https://h.net", bridge_secret: SECRET }));
    assert.equal(d.serverId, "main");
    assert.match(d.warnings.join(), /server_id/);
    assert.equal(readConfig(vars({ bridge_url: "https://h.net", bridge_secret: SECRET, server_id: 2 })).serverId, "2");
    assert.equal(readConfig(vars({ bridge_url: "https://h.net", bridge_secret: SECRET, server_id: "has space" })).ok, false);
});

test("missing / short / placeholder values are problems, and the secret never leaks into them", () => {
    const none = readConfig(vars({}));
    assert.equal(none.ok, false);
    assert.equal(none.problems.length, 2);
    assert.equal(none.secret, undefined);
    const short = readConfig(vars({ bridge_url: "https://h.net", bridge_secret: "abc123" }));
    assert.match(short.problems.join(), new RegExp(`${MIN_SECRET_CHARS}\\+ characters`));
    assert.ok(!short.problems.join().includes("abc123"));
    assert.equal(short.secret, undefined);
    assert.match(readConfig(vars({ bridge_url: "https://h.net", bridge_secret: "CHANGE_ME_to_a_long_random_value_please" })).problems.join(), /placeholder/);
    assert.match(readConfig(vars({ bridge_url: "https://bot.example.com", bridge_secret: SECRET })).problems.join(), /example value/);
    assert.match(readConfig(vars({ bridge_url: "ftp://h.net", bridge_secret: SECRET })).problems.join(), /not a plain http/);
    assert.match(readConfig(vars({ bridge_url: "https://h.net/a b", bridge_secret: SECRET })).problems.join(), /not a plain http/);
    assert.match(readConfig(vars({ bridge_url: 5, bridge_secret: SECRET })).problems.join(), /must be a string/);
});

test("variables.get throwing (module not allowed) is just 'not set'", () => {
    const c = readConfig({ get: () => { throw new Error("no"); } });
    assert.equal(c.ok, false);
    assert.match(c.problems.join(), /bridge_url is not set/);
    assert.equal(readConfig(undefined).ok, false);
});

test("the help text names the exact config folder (script module uuid) and both files", () => {
    const h = configHelp(["bridge_url is not set"]);
    assert.ok(h.includes(`config/${SCRIPT_MODULE_UUID}/variables.json`));
    assert.ok(h.includes(`config/${SCRIPT_MODULE_UUID}/permissions.json`));
    assert.match(h, /@minecraft\/server-net/);
    assert.match(h, /bridge_url is not set/);
});

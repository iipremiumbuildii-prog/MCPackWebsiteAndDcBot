// Setup script: content rendering (placeholders, channel mentions, limits) and the command line.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { content } from "./setup.fakes.js";
import { LIMITS, fitMessages, loadContent, parseColor, parseContent, renderSection } from "../src/setup/content.js";
import { main, parseCli } from "../src/setup/run.js";

const chans = [{ id: "111111111111111111", name: "❗・report", kind: "text" }, { id: "222222222222222222", name: "⬆️・level-ups", kind: "text" }];
const resolve = (name) => chans.find((c) => c.name.replace(/️/g, "") === name.replace(/️/g, ""))?.id ?? null;

test("sections are found at the top level and one level down; auto flags are kept", () => {
  const c = content();
  const keys = c.sections.map((s) => s.key);
  assert.ok(keys.includes("rules") && keys.includes("welcome") && keys.includes("rolePanels"));
  assert.ok(!keys.includes("boosts.thanks"), "sub-templates of a section are not sections");
  assert.equal(c.sections.find((s) => s.key === "welcome").auto, false);
  const nested = parseContent({ announcements: { launch: { channel: "📣・announcements", auto: false, embeds: [{ title: "x" }] } } });
  assert.deepEqual(nested.sections.map((s) => s.key), ["announcements.launch"]);
});

test("channel mentions, placeholders, requires and the edit marker", () => {
  const c = content({ CONTENT_IP: "1.2.3.4", CONTENT_PORT: "19132", CONTENT_GAMERTAG: "SkyHost" });
  const rules = renderSection(c.sections.find((s) => s.key === "rules"), c, resolve);
  assert.deepEqual(rules.problems, []);
  assert.match(rules.messages[0].embeds[0].description, /<#111111111111111111>/);
  assert.equal(rules.messages[0].embeds[0].color, 0xf5b301);
  const join = renderSection(c.sections.find((s) => s.key === "howToJoin"), c, resolve);
  assert.match(join.messages[0].embeds[0].description, /1\.2\.3\.4:19132/);
  assert.equal(join.messages[0].embeds[0].fields[0].value, "add SkyHost");
  const store = renderSection(c.sections.find((s) => s.key === "donationItems"), c, resolve);
  assert.deepEqual(store.problems, ['replace "{edit me}"']);
  const welcome = renderSection(c.sections.find((s) => s.key === "welcome"), c, resolve);
  assert.deepEqual(welcome.problems, ["fill {user}"], "dynamic placeholders block auto-posting");
  const missing = renderSection({ embeds: [{ description: "see {#nope}" }] }, c, resolve);
  assert.equal(missing.messages[0].embeds[0].description, "see #nope", "unknown channel stays readable text");
  assert.equal(renderSection({ embeds: [{ description: "{#⬆・level-ups}" }] }, c, resolve).messages[0].embeds[0].description, "<#222222222222222222>", "U+FE0F ignored");
});

test("messages are split to Discord's limits", () => {
  const big = (n) => ({ title: "t", description: "x".repeat(n) });
  const msgs = fitMessages("hi", [big(4000), big(4000), big(1000)]);
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].content, "hi");
  for (const m of msgs) assert.ok(m.embeds.reduce((n, e) => n + e.title.length + e.description.length, 0) <= LIMITS.total);
  assert.equal(fitMessages(null, Array.from({ length: 12 }, () => big(10))).length, 2, "max 10 embeds per message");
  const fields = Array.from({ length: 25 }, (_, i) => ({ name: `f${i}`, value: "y".repeat(1000) }));
  const split = fitMessages(null, [{ title: "huge", fields }]);
  assert.ok(split.length >= 5);
  const r = renderSection({ embeds: [{ title: "T".repeat(300), description: "D".repeat(5000) }] }, content(), resolve);
  assert.equal(r.messages[0].embeds[0].title.length, LIMITS.title);
  assert.equal(r.messages[0].embeds[0].description.length, LIMITS.description);
});

test("colours and a broken or missing content file", () => {
  assert.equal(parseColor("#22C55E"), 0x22c55e);
  assert.equal(parseColor(123), 123);
  assert.equal(parseColor("red"), 0xf5b301);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-content-"));
  try {
    assert.equal(loadContent(path.join(dir, "none.json")).ok, false);
    fs.writeFileSync(path.join(dir, "bad.json"), "{ nope");
    assert.match(loadContent(path.join(dir, "bad.json")).error, /not valid JSON/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the real content file (if present) loads and has auto sections", () => {
  const file = path.resolve(import.meta.dirname, "..", "content", "server-content.json");
  if (!fs.existsSync(file)) return;
  const c = loadContent(file, { env: {} });
  assert.equal(c.ok, true, c.error);
  assert.ok(c.sections.some((s) => s.auto));
});

test("command line: defaults, parts and bad input", () => {
  assert.deepEqual(parseCli([]), { mode: "plan", only: [], community: false, demo: false, guild: null, delay: 400, help: false });
  const a = parseCli(["--apply", "--only", "roles,channels", "--only", "AutoMod", "--delay", "0"]);
  assert.equal(a.mode, "apply");
  assert.deepEqual(a.only, ["roles", "channels", "automod"]);
  assert.equal(parseCli(["--only", "community"]).community, true);
  assert.throws(() => parseCli(["--plan", "--apply"]), /not both/);
  assert.throws(() => parseCli(["--guild", "abc"]), /server id/);
  assert.throws(() => parseCli(["--nope"]));
});

test("main: --demo plans offline; no token = clear message; the token is never printed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-cli-"));
  try {
    const out = [];
    const token = "Fake_Token_For_Tests";
    const code = await main(["--demo"], { env: { DISCORD_TOKEN: token }, root: dir, out: (l) => out.push(l) });
    assert.equal(code, 0);
    const text = out.join("\n");
    assert.match(text, /DEMO/);
    assert.match(text, /Member -> @Verified/);
    assert.match(text, /Nothing was changed/);
    assert.ok(!text.includes(token));
    const out2 = [];
    assert.equal(await main([], { env: {}, root: dir, out: (l) => out2.push(l) }), 1);
    assert.match(out2.join("\n"), /DISCORD_TOKEN is not set/);
    const out3 = [];
    assert.equal(await main(["--only", "nothing"], { env: {}, root: dir, out: (l) => out3.push(l) }), 1);
    assert.match(out3.join("\n"), /unknown part nothing/);
    const out4 = [];
    assert.equal(await main(["--demo", "--apply"], { env: {}, root: dir, out: (l) => out4.push(l) }), 0);
    assert.match(out4.join("\n"), /Second run on the result: 0 steps left - nothing is duplicated/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

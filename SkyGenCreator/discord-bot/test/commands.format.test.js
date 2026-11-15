// Pure helpers: durations, names, item ids, chat text, console commands, summaries, embeds.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseDuration, formatDuration, cleanMcName, cleanItemId, cleanChatText, cleanConsoleCommand, cleanReason,
  describeCommand, esc, ts, shortId, statusLabel, MAX_BAN_SECONDS,
} from "../src/discord/format.js";
import { makeEmbed, field, replyOf, editOf, codeBlock, COLORS } from "../src/discord/embeds.js";
import { cleanPackages } from "../src/discord/settings.js";
import { createResults } from "../src/discord/results.js";

test("parseDuration reads common forms and rejects junk", () => {
  assert.equal(parseDuration("perm"), 0);
  assert.equal(parseDuration(""), 0);
  assert.equal(parseDuration(null), 0);
  assert.equal(parseDuration("30m"), 1800);
  assert.equal(parseDuration("12h"), 43200);
  assert.equal(parseDuration("7d"), 604800);
  assert.equal(parseDuration("1d12h"), 129600);
  assert.equal(parseDuration("2 weeks"), 1209600);
  assert.equal(parseDuration("45 mins"), 2700);
  assert.equal(parseDuration("1y"), 31536000);
  assert.equal(parseDuration("7"), null);
  assert.equal(parseDuration("3months"), null);
  assert.equal(parseDuration("abc"), null);
  assert.equal(parseDuration("1d x"), null);
  assert.equal(parseDuration("11y"), null, "over the 10 year cap");
  assert.ok(MAX_BAN_SECONDS <= 315_360_000, "fits the protocol's seconds limit");
});

test("formatDuration is short and readable", () => {
  assert.equal(formatDuration(0), "permanent");
  assert.equal(formatDuration(60), "1 minute");
  assert.equal(formatDuration(129600), "1 day 12 hours");
  assert.equal(formatDuration(604800), "1 week");
  assert.equal(formatDuration(90061), "1 day 1 hour");
});

test("Minecraft names and item ids are cleaned or refused", () => {
  assert.equal(cleanMcName("  Steve  Builder "), "Steve Builder");
  assert.equal(cleanMcName("Cool_Guy#1234"), "Cool_Guy#1234");
  assert.equal(cleanMcName("bad\"name"), null);
  assert.equal(cleanMcName("x".repeat(33)), null);
  assert.equal(cleanMcName(""), null);
  assert.equal(cleanItemId("diamond"), "minecraft:diamond");
  assert.equal(cleanItemId("Minecraft:Diamond_Block"), "minecraft:diamond_block");
  assert.equal(cleanItemId("sg:gen_coal"), "sg:gen_coal");
  assert.equal(cleanItemId("golden apple"), "minecraft:golden_apple");
  assert.equal(cleanItemId("bad;id"), null);
  assert.equal(cleanItemId("minecraft:a/b"), null, "the main pack refuses slashes");
  assert.equal(cleanItemId("minecraft:.dot"), null);
  assert.equal(cleanItemId(""), null);
});

test("chat text loses colour codes, control and invisible characters, and is capped", () => {
  const section = String.fromCharCode(0xa7);
  const sep = String.fromCharCode(0x2028);
  const zw = String.fromCharCode(0x200b);
  assert.equal(cleanChatText(`${section}chello ${section}lworld${section}`), "hello world");
  assert.equal(cleanChatText(`a\nb\r\nc${sep}d${zw}e`), "a b c d e");
  assert.equal(cleanChatText("<:pog:123456789012345678> nice"), ":pog: nice");
  assert.equal(cleanChatText("x".repeat(300)).length, 200);
  assert.ok(cleanChatText("x".repeat(300)).endsWith("..."));
  assert.equal(cleanReason("   "), "No reason given");
  assert.equal(cleanReason("griefing\nspawn"), "griefing spawn");
});

test("console commands: one line, slash stripped, length checked", () => {
  assert.equal(cleanConsoleCommand("/time set day"), "time set day");
  assert.equal(cleanConsoleCommand("  say hi "), "say hi");
  assert.equal(cleanConsoleCommand("say hi\nop me"), null);
  assert.equal(cleanConsoleCommand("/"), null);
  assert.equal(cleanConsoleCommand("x".repeat(501)), null);
});

test("describeCommand summarises every command type", () => {
  const t = { name: "Steve", playerId: "p1" };
  assert.equal(describeCommand({ type: "give.item", target: t, item: "minecraft:diamond", amount: 64 }), "64 x minecraft:diamond to Steve");
  assert.equal(describeCommand({ type: "give.money", target: t, amount: 1500 }), "$1,500 money to Steve");
  assert.equal(describeCommand({ type: "give.rank", target: t, rank: "vip" }), "rank vip to Steve");
  assert.equal(describeCommand({ type: "give.package", target: t, package: "starter" }), "package starter to Steve");
  assert.equal(describeCommand({ type: "mod.ban", target: t, seconds: 0 }), "ban Steve (permanent)");
  assert.equal(describeCommand({ type: "mod.kick", target: t }), "kick Steve");
  assert.equal(describeCommand({ type: "console", command: "time set day" }), "console: /time set day");
  assert.equal(describeCommand(null), "unknown command");
});

test("esc, ts, shortId, statusLabel", () => {
  assert.equal(esc("Cool_Guy_99"), "Cool\\_Guy\\_99");
  assert.equal(esc("**bold**"), "\\*\\*bold\\*\\*");
  assert.equal(ts(1700000000000), "<t:1700000000:R>");
  assert.equal(ts(null), "unknown");
  assert.equal(shortId("0f1e2d3c-aaaa-bbbb"), "0f1e2d3c");
  assert.equal(statusLabel("queued"), "Parked until the player joins");
  assert.equal(statusLabel(undefined), "Waiting for the server");
});

test("embeds: one style, clipped to Discord limits, private by default, no mentions", () => {
  const e = makeEmbed("ok", "t".repeat(300), "d".repeat(5000), [field("n", "v".repeat(2000)), ["a", ""], null]);
  assert.equal(e.data.color, COLORS.ok);
  assert.equal(e.data.title.length, 256);
  assert.equal(e.data.description.length, 4096);
  assert.equal(e.data.fields[0].value.length, 1024);
  assert.equal(e.data.fields[1].value, "-");
  assert.equal(e.data.fields.length, 2);
  const r = replyOf(e);
  assert.equal(r.flags, 64);
  assert.deepEqual(r.allowedMentions, { parse: [] });
  assert.equal(replyOf(e, { ephemeral: false }).flags, undefined);
  assert.equal(editOf(e).flags, undefined);
  assert.ok(codeBlock("a```b").includes("a'''b"));
});

test("cleanPackages keeps only well-formed unique entries", () => {
  const out = cleanPackages([{ id: "vip", name: "VIP", about: "x" }, { id: "vip" }, { name: "no id" }, null, { id: "starter" }]);
  assert.deepEqual(out, [{ id: "vip", name: "VIP", about: "x" }, { id: "starter", name: "starter", about: "" }]);
  assert.deepEqual(cleanPackages("nope"), []);
});

test("result waiter: resolves on the result, null on timeout, remembers early results", async () => {
  const r = createResults({ defaultMs: 30 });
  const p = r.wait("a");
  r.handle({ cmdId: "a", status: "done", ok: true });
  assert.equal((await p).status, "done");
  assert.equal(await r.wait("b", 10), null);
  assert.equal(r.pending(), 0);
  r.handle({ cmdId: "c", status: "queued", ok: true });
  assert.equal((await r.wait("c")).status, "queued");
  r.handle(null);
  r.handle({ nope: 1 });
});

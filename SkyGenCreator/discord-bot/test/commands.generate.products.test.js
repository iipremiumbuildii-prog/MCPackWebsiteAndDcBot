// /generate for what the donation items sell (src/discord/redeem-products.js): the paid classes and the Donator
// tiers said in words ("hollowborn class", "class galeborn x3", "donator III package") become their donation package
// { kind: "package", package: "class_<id>" | "donator_N" } - the 6 ids of CONTRACT v3 - with the code's
// restrictions said in the prompt too. Unknown classes and tiers are refused, package:<name> for a package made in
// game is unchanged, a donation package never comes with money or crate keys, and every code.create the bot sends
// passes the bot's own protocol check. The bot's protocol also takes { kind: "classunlock" } (the game does), but
// /generate never sends it. The game side (both forms redeemed) is harness scenario.class_codes.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as generate from "../src/commands/generate.js";
import { parsePrompt, promptChoices, describeRewards, GRAMMAR_HELP } from "../src/discord/redeem-grammar.js";
import { normalizeCommand, REWARD_KINDS } from "../src/bridge/protocol.js";
import { SELLABLE_PACKAGES } from "../src/donations/defaults.js";
import { BRIDGE_PACKAGES_KEY } from "../src/discord/settings.js";
import { setup, fakeInteraction, fakeButton, buttonIds, user, textOf, PermissionFlagsBits } from "./commands.fakes.js";

const STAFF = { who: user("400000000000000009", "mod"), perms: [PermissionFlagsBits.ManageGuild] };
const GAME = SELLABLE_PACKAGES.map((id) => ({ id, name: id, about: "" }));
const pkg = (id) => [{ kind: "package", package: id }];
const META = { id: "c-1", at: 1 };
const codeCreate = (rewards, extra = {}) => ({ type: "code.create", by: "@mod", code: "SG-ABCD-EFGH", rewards, uses: 1, expiresAt: Date.now() + 86400000, ...extra });

/** prompt -> [package id, restrictions said in the prompt] */
const PHRASES = [
  ["hollowborn class", "class_hollowborn", {}],
  ["Hollowborn Class", "class_hollowborn", {}],
  ["class galeborn x3", "class_galeborn", { uses: 3 }],
  ["galeborn", "class_galeborn", {}],
  ["class:starwright", "class_starwright", {}],
  ["class_starwright", "class_starwright", {}],
  ["starwright unlock", "class_starwright", {}],
  ["hollowborn class x3", "class_hollowborn", { uses: 3 }],
  ["class:galeborn x2", "class_galeborn", { uses: 2 }],
  ["galeborn x3 uses", "class_galeborn", { uses: 3 }],
  ["1 use hollowborn class for Steve", "class_hollowborn", { uses: 1, forName: "Steve" }],
  ["galeborn class for:Alex expires 7d", "class_galeborn", { forName: "Alex", expires: "7d" }],
  ["donator 2", "donator_2", {}],
  ["donator III package", "donator_3", {}],
  ["Donator II", "donator_2", {}],
  ["donator two", "donator_2", {}],
  ["donator-1", "donator_1", {}],
  ["donator_3", "donator_3", {}],
  ["donator:1", "donator_1", {}],
  ["donor tier 2", "donator_2", {}],
  ["donator 2 x5", "donator_2", { uses: 5 }],
];

test("every class and Donator phrasing becomes its donation package { kind: 'package' } (never classunlock)", () => {
  for (const packages of [[], GAME]) {
    for (const [prompt, id, said] of PHRASES) {
      const r = parsePrompt(prompt, { packages });
      assert.ok(r.ok, `${prompt}: ${r.error}`);
      assert.deepEqual(r.rewards, pkg(id), prompt);
      assert.deepEqual(r.restrictions, said, prompt);
      assert.ok(SELLABLE_PACKAGES.includes(r.rewards[0].package), prompt);
    }
  }
  assert.deepEqual(parsePrompt("hollowborn class galeborn class").rewards, [...pkg("class_hollowborn"), ...pkg("class_galeborn")], "two classes in one code");
  assert.deepEqual(parsePrompt("galeborn class:galeborn").rewards, pkg("class_galeborn"), "the same package once");
  assert.equal(describeRewards([...pkg("donator_2"), ...pkg("class_galeborn")]), "Donator II package, Galeborn class unlock");
});

test("unknown classes and tiers are refused with the names that work; 'class' or 'package' alone asks which", () => {
  const bad = (prompt, re) => {
    const r = parsePrompt(prompt, { packages: GAME });
    assert.equal(r.ok, false, prompt);
    assert.match(r.error, re, prompt);
  };
  for (const p of ["class foo", "foo class", "class:foo", "class_foo", "unicorn unlock"]) bad(p, /no paid class "(foo|unicorn)" - a code can unlock only the paid classes hollowborn, galeborn, starwright/);
  bad("class:warrior", /no paid class "warrior"/); // a free class needs no unlock
  bad("donator 4", /no Donator 4 package - the donator packages are donator 1, donator 2 and donator 3/);
  bad("donator V", /no Donator V package/);
  bad("donator", /which donator tier\?/);
  bad("class", /Which class\?.*Hollowborn, Galeborn and Starwright/);
  bad("donator 2 class", /Which class\?/);
  bad("package", /Which package\?/);
  bad("vip package", /no donation package "vip".*package:vip/);
  bad("money:5 x3", /`x3`.*right after an item, a key or a class \/ Donator package/);
  bad("hollowborn class x3 uses:4", /says how many uses twice \(3 and 4\)/);
});

test("package:<name> is unchanged: any package made in game, by id or name; next to a donation package too", () => {
  const list = [...GAME, { id: "starter", name: "Starter Kit", about: "" }];
  assert.deepEqual(parsePrompt("package:starter").rewards, pkg("starter"), "no list yet: as typed");
  assert.deepEqual(parsePrompt('package:"Starter Kit"', { packages: list }).rewards, pkg("starter"), "by name -> id");
  assert.deepEqual(parsePrompt("package:donator_2", { packages: list }).rewards, pkg("donator_2"), "a donation package by id works the old way too");
  assert.deepEqual(parsePrompt("donator 1 package:starter", { packages: list }).rewards, [...pkg("donator_1"), ...pkg("starter")]);
  assert.match(parsePrompt("package:nope", { packages: list }).error, /no package called "nope"/);
  assert.deepEqual(parsePrompt("money:50k package:starter", { packages: list }).rewards, [{ kind: "money", amount: 50000 }, ...pkg("starter")], "an admin's own package may come with money");
});

test("a code with a donation package never also gives money or crate keys; the game must have the package", () => {
  for (const p of ["hollowborn class money:5", "donator 1 key:vote", "key:vote x2 galeborn"]) {
    assert.match(parsePrompt(p).error, /can't also give money or crate keys - real money never buys those/, p);
  }
  const older = [{ id: "donator_1", name: "Donator I", about: "" }, { id: "starter", name: "Starter", about: "" }];
  assert.match(parsePrompt("galeborn class", { packages: older }).error, /the game doesn't have the class_galeborn package yet - add it in game \(Admin > Server & Setup > Discord Link > Packages > Add Donation Presets\)/);
  assert.match(parsePrompt("class:starwright", { packages: older }).error, /doesn't have the class_starwright package/);
  assert.deepEqual(parsePrompt("donator 1", { packages: older }).rewards, pkg("donator_1"));
});

/** /generate prompt:<text> [extra options] -> Confirm -> { preview, cmd } (cmd: what the bot queued for the game). */
async function make(opts) {
  const { ctx, bridge, store } = setup();
  store.settings.set(BRIDGE_PACKAGES_KEY, { at: Date.now(), list: GAME });
  const i = fakeInteraction({ name: "generate", opts, ...STAFF });
  await generate.execute(i, ctx);
  const preview = textOf(i.last()[1]);
  const [okId] = buttonIds(i.last()[1]);
  if (!okId) return { preview, cmd: null };
  bridge.autoAnswer = { status: "done", ok: true, detail: "code active" };
  await generate.onButton(fakeButton({ customId: okId, ...STAFF }), ctx);
  return { preview, cmd: bridge.sent[0] ?? null };
}

test("/generate end to end: the preview says what it gives in game; Confirm queues a code.create the protocol accepts", async () => {
  for (const [prompt, id, said] of PHRASES.filter(([p]) => !/for|expires/.test(p))) {
    const { preview, cmd } = await make({ prompt });
    assert.match(preview, /Make this code\?/, prompt);
    assert.ok(cmd, `${prompt}: a code.create was queued`);
    assert.equal(cmd.type, "code.create");
    assert.deepEqual(cmd.rewards, pkg(id), prompt);
    assert.equal(cmd.uses, said.uses ?? 1, `${prompt}: uses`);
    const again = normalizeCommand({ ...cmd }, META); // what the queue stores is already valid
    assert.deepEqual(again.rewards, cmd.rewards);
  }
  const cls = await make({ prompt: "galeborn class x3", for: "Steve", note: "order 5" });
  assert.match(cls.preview, /Galeborn class unlock[\s\S]*\*\*In game\*\*\n- \*\*Galeborn class unlock\*\* \(`class_galeborn`\): the class only - they swear its oath at its shrine/);
  assert.match(cls.preview, /For: Steve[\s\S]*Uses: 3/);
  assert.deepEqual([cls.cmd.forPlayer, cls.cmd.uses, cls.cmd.note], [{ name: "Steve" }, 3, "order 5"]);
  const tier = await make({ prompt: "donator III package" });
  assert.match(tier.preview, /\*\*Donator III package\*\* \(`donator_3`\): the whole package, as \/give package gives it - the chat rank, the perk passes, the ender chest slots and the weekly kits/);
});

test("the prompt's restrictions and the options: the same is fine, different is refused, nothing is made", async () => {
  assert.equal((await make({ prompt: "class galeborn x3", uses: 3 })).cmd.uses, 3);
  const clash = await make({ prompt: "class galeborn x3", uses: 5 });
  assert.equal(clash.cmd, null);
  assert.match(clash.preview, /`uses` is 5 but the prompt says 3 - say it in one place/);
  const who = await make({ prompt: "hollowborn class for Steve", for: "Alex" });
  assert.equal(who.cmd, null);
  assert.match(who.preview, /`for` is Alex but the prompt says Steve/);
  const unknown = await make({ prompt: "class foo" });
  assert.equal(unknown.cmd, null);
  assert.match(unknown.preview, /Can't make that code[\s\S]*no paid class "foo"[\s\S]*How to write a prompt[\s\S]*hollowborn class/);
  assert.match(GRAMMAR_HELP, /`galeborn class x3` = 3 uses/);
});

test("the bot's protocol takes classunlock as the game does (a class id), but no prompt produces it", () => {
  assert.ok(REWARD_KINDS.includes("classunlock") && REWARD_KINDS.includes("package"));
  const cmd = normalizeCommand(codeCreate([{ kind: "classunlock", class: " Galeborn " }]), META);
  assert.deepEqual(cmd.rewards, [{ kind: "classunlock", class: "galeborn" }]);
  assert.equal(describeRewards(cmd.rewards), "Galeborn class unlock");
  for (const bad of [{ kind: "classunlock" }, { kind: "classunlock", class: "Bad Id!" }, { kind: "classunlock", class: 5 }]) {
    assert.throws(() => normalizeCommand(codeCreate([bad]), META), /class must be a class id like hollowborn/, JSON.stringify(bad));
  }
  assert.throws(() => normalizeCommand(codeCreate([{ kind: "pet" }]), META), /kind money \| rank \| item \| key \| package \| classunlock/);
  for (const [prompt] of PHRASES) assert.ok(parsePrompt(prompt).rewards.every((r) => r.kind === "package"), prompt);
});

test("prompt autocomplete offers the class and Donator phrases", () => {
  const values = (typed) => promptChoices(typed, { packages: GAME }).map((c) => c.value);
  assert.ok(values("gale").includes("galeborn class"));
  assert.ok(values("money:5k hollow").includes("money:5k hollowborn class"));
  assert.deepEqual(values("donator").filter((v) => v.startsWith("donator ")), ["donator 1", "donator 2", "donator 3"]);
  assert.deepEqual(values("class:").slice(1), ["class:hollowborn", "class:galeborn", "class:starwright"]);
  assert.ok(promptChoices("donator:", {}).some((c) => c.value === "donator:2" && /Donator II package/.test(c.name)));
});

test("the Donator III preview reminds staff the class of choice isn't in the package, unless the same code has one", async () => {
  const alone = await make({ prompt: "donator 3" });
  assert.match(alone.preview, /`donator_3`\): the whole package[^\n]* - \*\*not\*\* the paid class of their choice: add it to this code \(`donator 3 hollowborn class`\) or make a code for it/);
  const both = await make({ prompt: "donator 3 galeborn class" });
  assert.deepEqual(both.cmd.rewards, [...pkg("donator_3"), ...pkg("class_galeborn")]);
  assert.doesNotMatch(both.preview, /not\*\* the paid class of their choice/);
  assert.doesNotMatch((await make({ prompt: "donator 2" })).preview, /class of their choice/, "Donator III only");
});

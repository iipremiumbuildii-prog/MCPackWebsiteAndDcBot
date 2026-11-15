// server-content.json: every message fits Discord's limits (after the longest possible fill), every placeholder and
// channel link is known, and the required pieces (rules, guidelines-safe store, panels, modals...) are present.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toMarkdown, loadContent, JSON_PATH, MD_PATH } from "../content/build-md.js";

const content = loadContent();
const { meta, channels } = content;
const CHANNEL_NAMES = new Set(Object.values(channels));
const PH = meta.placeholders;

// Discord limits (API docs). Onboarding limits are kept conservative.
const LIMIT = {
  content: 2000, title: 256, description: 4096, fields: 25, fieldName: 256, fieldValue: 1024, footer: 2048,
  embedTotal: 6000, embeds: 10, buttonLabel: 80, selectPlaceholder: 150, optionLabel: 100, optionDescription: 100,
  selectOptions: 25, modalTitle: 45, modalInputs: 5, inputLabel: 45, inputPlaceholder: 100, inputValue: 4000,
  roleName: 100, promptTitle: 100, onboardingTitle: 50, onboardingDescription: 100,
  line: 72, // mobile-friendly: visible characters per line
};

const REQUIRED = [
  "version", "meta", "channels", "welcome", "verify", "rules", "howToJoin", "linkAccount", "faq", "donationItems",
  "boosts", "partnerships", "announcements", "qotd", "counting", "leaderboards", "rolePanels", "onboarding",
  "staffApplication",
];

/** Every object below `node`, with its path. */
function* objects(node, path = "") {
  if (!node || typeof node !== "object") return;
  yield [node, path];
  for (const [k, v] of Object.entries(node)) yield* objects(v, path ? `${path}.${k}` : k);
}
/** Every string outside meta, with its path. */
function* strings(node = content, path = "") {
  if (typeof node === "string") yield [node, path];
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (path === "" && k === "meta") continue;
      yield* strings(v, path ? `${path}.${k}` : k);
    }
  }
}

const TOKEN = /\{([^{}]*)\}/g;
/** Worst case after the bot fills it: every token replaced by its longest possible value. */
function expand(text, where = "") {
  return String(text).replace(TOKEN, (all, inner) => {
    if (inner === "edit me") return all;
    if (inner.startsWith("#")) return "x".repeat(Math.max(23, inner.length)); // <#id> or #name
    if (PH[inner]) return "x".repeat(PH[inner].max);
    throw new Error(`unknown placeholder ${all} in ${where}`);
  });
}
const visible = (line) => line
  .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
  .replace(/\{#([^{}]+)\}/g, "#$1")
  .replace(/\*\*|`|\*/g, "");

const messages = [...objects(content)].filter(([o, p]) => Array.isArray(o.embeds) && !p.startsWith("meta"));
const embeds = messages.flatMap(([m, p]) => m.embeds.map((e, i) => [e, `${p}.embeds[${i}]`]));
const rolePanelRoles = content.rolePanels.panels.flatMap((p) => p.roles);
const ROLE_NAMES = new Set(rolePanelRoles.map((r) => r.role));

test("every section the setup script and community module read is there", () => {
  for (const key of REQUIRED) assert.ok(content[key], `missing ${key}`);
  assert.equal(content.version, 1);
  assert.equal(meta.editMarker, "{edit me}");
  for (const name of meta.newChannels) assert.ok(CHANNEL_NAMES.has(name), name);
  assert.ok(messages.length >= 15, "messages found: " + messages.length);
});

test("every placeholder and channel link is known", () => {
  for (const [s, path] of strings()) {
    for (const [, inner] of s.matchAll(TOKEN)) {
      if (inner === "edit me") continue;
      if (inner.startsWith("#")) assert.ok(CHANNEL_NAMES.has(inner.slice(1)), `${path}: unknown channel {${inner}}`);
      else assert.ok(PH[inner], `${path}: unknown placeholder {${inner}}`);
    }
  }
  for (const [o, path] of objects(content)) {
    if (typeof o.channel === "string") assert.ok(CHANNEL_NAMES.has(o.channel), `${path}.channel ${o.channel}`);
    if (typeof o.requires === "string") assert.ok(PH[o.requires], `${path}.requires ${o.requires}`);
  }
  for (const [name, p] of Object.entries(PH)) {
    assert.ok(typeof p.about === "string" && p.about.length > 0, name);
    assert.ok(Number.isInteger(p.max) && p.max >= 0, name);
  }
});

test("every embed and message fits Discord's limits after the longest fill", () => {
  for (const [m, path] of messages) {
    assert.ok(m.embeds.length >= 1 && m.embeds.length <= LIMIT.embeds, path);
    if (m.content !== undefined) assert.ok(expand(m.content, path).length <= LIMIT.content, `${path}.content`);
    let total = 0;
    m.embeds.forEach((e, i) => {
      const at = `${path}.embeds[${i}]`;
      const title = expand(e.title, at);
      assert.ok(title.length > 0 && title.length <= LIMIT.title, `${at}.title`);
      const desc = expand(e.description ?? "", at);
      assert.ok(desc.length <= LIMIT.description, `${at}.description ${desc.length}`);
      const footer = expand(e.footer ?? "", at);
      assert.ok(footer.length <= LIMIT.footer, `${at}.footer`);
      const fields = e.fields ?? [];
      assert.ok(fields.length <= LIMIT.fields, `${at}.fields count`);
      total += title.length + desc.length + footer.length;
      for (const f of fields) {
        const name = expand(f.name, at);
        const value = expand(f.value, at);
        assert.ok(name.length > 0 && name.length <= LIMIT.fieldName, `${at} field name ${f.name}`);
        assert.ok(value.length > 0 && value.length <= LIMIT.fieldValue, `${at} field ${f.name}: ${value.length}`);
        total += name.length + value.length;
      }
      assert.match(e.color, /^#[0-9A-F]{6}$/, `${at}.color`);
      if (e.thumbnail !== undefined) assert.equal(e.thumbnail, "{avatar}", `${at}.thumbnail`);
    });
    assert.ok(total <= LIMIT.embedTotal, `${path}: ${total} characters across embeds`);
  }
});

test("replies and bot messages fit one message", () => {
  for (const [o, path] of objects(content)) {
    for (const k of ["replies", "messages"]) {
      if (!o[k] || Array.isArray(o[k]) || path.startsWith("meta")) continue;
      for (const [name, text] of Object.entries(o[k])) {
        assert.equal(typeof text, "string", `${path}.${k}.${name}`);
        assert.ok(expand(text, path).length <= LIMIT.content, `${path}.${k}.${name}`);
      }
    }
  }
});

test("lines stay short for phones", () => {
  const texts = [];
  for (const [e, at] of embeds) {
    texts.push([e.description ?? "", at]);
    for (const f of e.fields ?? []) texts.push([f.value, `${at} ${f.name}`]);
  }
  for (const [text, at] of texts) {
    for (const line of text.split("\n")) {
      assert.ok(visible(line).length <= LIMIT.line, `${at}: "${line}" (${visible(line).length})`);
    }
  }
});

test("rules: numbered, short, cite Discord ToS + Minecraft EULA, punishment ladder and appeals", () => {
  const [rules, ladder] = content.rules.embeds;
  for (let i = 1; i <= 10; i++) assert.ok(rules.description.includes(`**${i}. `), `rule ${i}`);
  assert.match(rules.description, /discord\.com\/terms/);
  assert.match(rules.description, /discord\.com\/guidelines/);
  assert.match(rules.description, /minecraft\.net\/eula/);
  assert.match(rules.description, /13\+/);
  for (const step of ["Warning", "mute", "ban", "Permanent ban", "Appeals"]) assert.ok(ladder.description.includes(step), step);
});

test("welcome, verify and boosts use their placeholders", () => {
  const w = content.welcome;
  const all = w.content + w.embeds[0].description;
  assert.ok(all.includes("{user}") && all.includes("{memberCount}"));
  assert.ok(w.embeds[0].description.includes(`{#${channels.verify}}`));
  const v = content.verify;
  assert.equal(v.channel, channels.verify);
  assert.ok(v.button.label && v.replies.success && v.replies.already && v.replies.failed);
  // Unverified members see only the verify channel: links to locked channels would show as "No Access".
  assert.doesNotMatch(v.embeds[0].description, /\{#/, "verify panel links only to channels @everyone can see");
  const t = content.boosts.thanks;
  assert.ok(t.embeds[0].description.includes("{boostCount}") && t.content.includes("{user}"));
});

test("how-to-join covers every platform, the console workaround and {ip} / {port}", () => {
  const e = content.howToJoin.embeds[0];
  const text = [e.description, ...e.fields.map((f) => f.name + "\n" + f.value)].join("\n");
  for (const word of ["{ip}", "{port}", "Mobile", "Windows", "Xbox", "PlayStation", "Switch", "BedrockTogether", "LAN", "Java"]) {
    assert.ok(text.includes(word), word);
  }
  const friend = e.fields.find((f) => f.requires === "gamertag");
  assert.ok(friend && friend.value.includes("{gamertag}"), "friend join only when a gamertag is set");
  for (const f of e.fields) if (f.value.includes("{gamertag}")) assert.equal(f.requires, "gamertag", f.name);
});

test("link-account matches the bot's /connect codes", async () => {
  const { CODE_TTL_MS, CODE_LENGTH, CODE_ALPHABET } = await import("../src/store/codes.js");
  const e = content.linkAccount.embeds[0];
  const text = [e.description, ...e.fields.map((f) => f.value)].join("\n");
  assert.ok(text.includes("/connect") && text.includes("/link CODE") && text.includes("/unlink"));
  assert.ok(text.includes(`${CODE_TTL_MS / 60000} minutes`), "code lifetime");
  assert.ok(text.includes(`${CODE_LENGTH}-character`), "code length");
  const never = text.match(/never contain ([^\n]+)/)[1].match(/\b[0-9A-Z]\b/g);
  for (const ch of never) assert.ok(!CODE_ALPHABET.includes(ch), `code alphabet has ${ch}`);
});

test("donation items follow the Minecraft Usage Guidelines", () => {
  const d = content.donationItems;
  const text = d.embeds.map((e) => [e.title, e.description, ...(e.fields ?? []).map((f) => f.name + " " + f.value)].join("\n")).join("\n");
  assert.ok(text.includes("{edit me}"), "examples are marked {edit me}");
  const plain = text.replace(/\*/g, "").replace(/\s+/g, " ");
  assert.ok(plain.includes("Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft."));
  for (const must of ["never sell", "In-game money", "loot boxes", "anything that adds power", `{#${channels.tickets}}`]) {
    assert.ok(text.includes(must), must);
  }
  const ranks = d.embeds[1].fields;
  assert.ok(ranks.length >= 3);
  const PAY_TO_WIN = /\b(money|coins?|cash|keys?|crates?|gens?|generators?|spawners?|kits?|fly|god|op|loot|xp|boosters?|multipliers?)\b/i;
  for (const f of ranks) assert.doesNotMatch(f.value, PAY_TO_WIN, `${f.name} sells something that affects gameplay`);
  assert.doesNotMatch(text, /gambl|casino|bet\b/i);
});

test("question of the day: 30 unique questions that fit the daily template", () => {
  const q = content.qotd;
  assert.equal(q.questions.length, 30);
  assert.equal(new Set(q.questions.map((s) => s.toLowerCase())).size, 30);
  for (const s of q.questions) {
    assert.ok(s.length >= 10 && s.length <= PH.question.max, s);
    assert.doesNotMatch(s, TOKEN, s);
  }
  assert.ok(q.post.embeds[0].description.includes("{question}"));
  assert.ok(q.post.embeds[0].title.includes("{n}"));
});

test("counting and leaderboards have rules and templates", () => {
  const c = content.counting;
  assert.ok(Number.isInteger(c.milestoneEvery) && c.milestoneEvery > 0);
  for (const k of ["wrong", "twice", "milestone", "record"]) assert.ok(c.messages[k], k);
  assert.ok(c.messages.wrong.includes("{next}") && c.messages.wrong.includes("{user}"));
  const b = content.leaderboards.board;
  assert.ok(b.embeds[0].title.includes("{board}") && b.embeds[0].description === "{lines}");
  assert.ok(b.line.includes("{rank}") && b.line.includes("{name}") && b.line.includes("{value}"));
  assert.equal(b.medals.length, 3);
  // 10 lines with the longest fill still fit the {lines} budget.
  assert.ok(10 * (expand(b.line).length + 1) <= PH.lines.max);
});

test("role panels: unique roles and emoji, fit select menus and buttons, listed in their embed", () => {
  const panels = content.rolePanels.panels;
  assert.deepEqual(panels.map((p) => p.id), ["pings", "platforms", "regions"]);
  assert.equal(ROLE_NAMES.size, rolePanelRoles.length, "role names are unique");
  for (const p of panels) {
    assert.ok(p.roles.length >= 2 && p.roles.length <= LIMIT.selectOptions, p.id);
    assert.ok(p.placeholder.length <= LIMIT.selectPlaceholder, p.id);
    assert.equal(typeof p.multi, "boolean");
    assert.equal(new Set(p.roles.map((r) => r.emoji)).size, p.roles.length, `${p.id}: emoji are unique`);
    for (const r of p.roles) {
      assert.ok(r.role.length > 0 && r.role.length <= LIMIT.roleName, r.role);
      assert.ok(r.label.length <= Math.min(LIMIT.optionLabel, LIMIT.buttonLabel), r.label);
      assert.ok(r.description.length > 0 && r.description.length <= LIMIT.optionDescription, r.role);
      assert.ok(r.emoji && !/[A-Za-z0-9]/.test(r.emoji), `${r.role}: unicode emoji`);
      assert.ok(p.embeds[0].description.includes(`${r.emoji} ▸ **${r.label}**`), `${r.role} listed in ${p.id}`);
    }
  }
  assert.equal(panels.find((p) => p.id === "regions").multi, false);
});

test("onboarding options give real roles or channels and fit the limits", () => {
  const titles = new Set();
  for (const p of content.onboarding.prompts) {
    assert.ok(p.title.length <= LIMIT.promptTitle && !titles.has(p.title), p.title);
    titles.add(p.title);
    assert.ok(p.options.length >= 1 && p.options.length <= LIMIT.selectOptions, p.title);
    for (const o of p.options) {
      assert.ok(o.title.length <= LIMIT.onboardingTitle, o.title);
      assert.ok(o.description.length <= LIMIT.onboardingDescription, o.title);
      assert.ok(o.roles.length + o.channels.length > 0, `${o.title} gives nothing`);
      for (const r of o.roles) assert.ok(ROLE_NAMES.has(r), `${o.title}: unknown role ${r}`);
      for (const c of o.channels) assert.ok(CHANNEL_NAMES.has(c), `${o.title}: unknown channel ${c}`);
    }
  }
});

test("staff application fits Discord modals", () => {
  const s = content.staffApplication;
  const ids = new Set();
  assert.ok(s.pages.length >= 1);
  for (const page of s.pages) {
    assert.ok(page.title.length <= LIMIT.modalTitle, page.title);
    assert.ok(page.questions.length >= 1 && page.questions.length <= LIMIT.modalInputs, page.title);
    for (const q of page.questions) {
      assert.ok(/^[a-z]+$/.test(q.id) && !ids.has(q.id), q.id);
      ids.add(q.id);
      assert.ok(q.label.length <= LIMIT.inputLabel, `${q.label} (${q.label.length})`);
      assert.ok(q.placeholder.length <= LIMIT.inputPlaceholder, q.id);
      assert.ok(["short", "paragraph"].includes(q.style), q.id);
      assert.ok(q.minLength >= 0 && q.minLength <= q.maxLength && q.maxLength <= LIMIT.inputValue, q.id);
      assert.equal(typeof q.required, "boolean");
    }
  }
  assert.ok(s.pages.length < 2 || (s.continueButton && s.replies.next), "multi-page needs a Continue step");
});

test("buttons fit and drafts are not auto-posted", () => {
  for (const [o, path] of objects(content)) {
    for (const k of ["button", "continueButton"]) {
      if (!o[k]) continue;
      assert.ok(o[k].label.length > 0 && o[k].label.length <= LIMIT.buttonLabel, `${path}.${k}`);
      assert.ok(["Primary", "Secondary", "Success", "Danger"].includes(o[k].style), `${path}.${k}.style`);
      assert.ok(o[k].emoji, `${path}.${k}.emoji`);
    }
  }
  assert.equal(content.announcements.launch.auto, false);
  assert.equal(content.staffApplication.auto, false);
  assert.equal(content.welcome.auto, false);
});

test("the .md copy is up to date and both files stay under 500 lines", () => {
  const md = readFileSync(MD_PATH, "utf8").replace(/\r\n/g, "\n");
  assert.equal(md, toMarkdown(content), "run: node content/build-md.js");
  assert.ok(md.split("\n").length < 500);
  assert.ok(readFileSync(JSON_PATH, "utf8").split("\n").length < 500);
});

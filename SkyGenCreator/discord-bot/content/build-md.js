// Turns server-content.json into the readable server-content.md copy.
// Edit the JSON, then run: node content/build-md.js   (test/content.test.js fails while the .md is stale)

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
export const JSON_PATH = join(HERE, "server-content.json");
export const MD_PATH = join(HERE, "server-content.md");

const TITLES = {
  welcome: "👋 Welcome message",
  verify: "✅ Verify panel",
  rules: "📜 Rules",
  howToJoin: "📖 How to join",
  linkAccount: "🔗 Link account",
  faq: "❓ FAQ",
  donationItems: "💲 Donation items",
  boosts: "⚡ Boost perks",
  partnerships: "🤝 Partnerships",
  announcements: "📣 Announcements",
  qotd: "🎲 Question of the day",
  counting: "🔢 Counting",
  leaderboards: "🏆 Leaderboards",
  rolePanels: "📍 Role panels",
  onboarding: "🧭 Onboarding questions",
  staffApplication: "🛡️ Staff application",
};
const SKIP = new Set(["version", "meta", "channels"]);

const oneLine = (s) => String(s).replace(/\n+/g, " / ");
/** Quote lines keeping Discord's line breaks (two trailing spaces = hard break); blank lines are dropped. */
const quote = (text) => String(text).split("\n").filter((l) => l.trim()).map((l) => `> ${l}  `);
/** Pack short items several to a line, joined with " • " and hard breaks. */
function packed(items, perLine) {
  const out = [];
  for (let i = 0; i < items.length; i += perLine) out.push(items.slice(i, i + perLine).join(" • ") + "  ");
  return out;
}

/** One embed = one quote block: title, description, fields, footer (only when it is not the usual one). */
function embedLines(e, ctx) {
  const out = [`> ### ${e.title ?? "(no title)"}`];
  if (e.description) out.push(...quote(e.description));
  for (const f of e.fields ?? []) {
    const note = f.requires ? ` *(only when {${f.requires}} is set)*` : "";
    out.push(`> **${f.name}**${note}  `, ...quote(f.value));
  }
  if (e.footer && e.footer !== ctx.footer) out.push(`> *${e.footer}*`);
  out.push("");
  return out;
}

function messageLines(m, ctx) {
  const out = [];
  const head = [];
  if (m.channel) head.push(`**#${m.channel}**`);
  if (typeof m.auto === "boolean") head.push(m.auto ? "posted by the setup script" : "template / draft, not auto-posted");
  if (m.suggestedPing) head.push(`ping when posting: ${m.suggestedPing}`);
  if (m.content) head.push(`message text: \`${oneLine(m.content)}\``);
  if (m.about) head.push(`*${m.about}*`);
  if (head.length) out.push(head.join(" • "), "");
  for (const e of m.embeds ?? []) out.push(...embedLines(e, ctx));
  const buttons = ["button", "continueButton"].filter((k) => m[k]).map((k) => `${m[k].emoji} **${m[k].label}** (${m[k].style})`);
  if (buttons.length) out.push(`Buttons: ${buttons.join(" • ")}`, "");
  for (const k of ["replies", "messages"]) {
    if (!m[k]) continue;
    out.push(`${k === "replies" ? "Replies" : "Bot messages"}:`);
    for (const [name, text] of Object.entries(m[k])) out.push(`- **${name}**: ${oneLine(text)}`);
    out.push("");
  }
  return out;
}

function rolesTable(roles) {
  return [
    "| Emoji | Role | Description |",
    "|---|---|---|",
    ...roles.map((r) => `| ${r.emoji} | ${cell(r.role)} | ${cell(r.description)} |`),
    "",
  ];
}
const cell = (s) => String(s).replace(/\|/g, "\\|");

function onboardingLines(s) {
  const out = [`*${s.about}*`, ""];
  for (const p of s.prompts) {
    out.push(`### ${p.title} (${p.singleSelect ? "pick one" : "pick any"})`);
    // Options that just give the role of the same name: one line (the role panel tables above have the details).
    if (p.options.every((o) => o.channels.length === 0 && o.roles.length === 1 && o.roles[0] === o.title)) {
      out.push(`${p.options.map((o) => `${o.emoji} ${o.title}`).join(" • ")} - each gives the role of the same name.`, "");
      continue;
    }
    for (const o of p.options) {
      const gives = [...o.roles.map((r) => `@${r}`), ...o.channels.map((c) => `#${c}`)].join(", ");
      out.push(`- ${o.emoji} **${o.title}** - ${o.description} → ${gives}`);
    }
    out.push("");
  }
  return out;
}

function staffLines(s, ctx) {
  const out = messageLines(s, ctx);
  for (const page of s.pages) {
    out.push(`### ${page.title}`);
    page.questions.forEach((q, i) => {
      const need = q.required ? "required" : "optional";
      out.push(`${i + 1}. **${q.label}** (${q.style}, ${need}, ${q.minLength}-${q.maxLength} chars) - *${q.placeholder}*`);
    });
    out.push("");
  }
  return out;
}

function sectionLines(key, s, ctx) {
  const out = [`## ${TITLES[key] ?? key}`];
  if (key === "announcements") {
    for (const [name, m] of Object.entries(s)) out.push(`### ${name}`, ...messageLines(m, ctx));
    return out;
  }
  if (key === "onboarding") return out.concat(onboardingLines(s));
  if (key === "staffApplication") return out.concat(staffLines(s, ctx));
  out.push(...messageLines(s, ctx));
  if (key === "rolePanels") {
    for (const p of s.panels) {
      out.push(`### ${p.embeds[0].title} (${p.multi ? "pick any" : "pick one"}) - menu text: ${p.placeholder}`);
      out.push(...rolesTable(p.roles));
    }
  }
  if (key === "qotd") {
    out.push("### Daily post template", ...messageLines(s.post, ctx));
    out.push(`### Questions (${s.questions.length})`, ...packed(s.questions.map((q, i) => `**${i + 1}.** ${q}`), 3), "");
  }
  if (key === "counting") out.push(`Milestone every **${s.milestoneEvery}**.`, "");
  if (key === "boosts") out.push("### Thank-you message", ...messageLines(s.thanks, ctx));
  if (key === "leaderboards") {
    const b = s.board;
    out.push("### Board template", ...messageLines(b, ctx));
    out.push(`Line: \`${b.line}\` • Medals: ${b.medals.join(" ")} • Empty: ${b.empty}`, "");
  }
  return out;
}

export function toMarkdown(content) {
  const m = content.meta;
  const ctx = { footer: m.footer };
  const out = [
    `# ${m.server} - server content`,
    "",
    "Readable copy of `server-content.json`, made by `node content/build-md.js`. **Edit the JSON, not this file.**",
    "",
    "- `{#channel-name}` becomes a clickable channel link.",
    `- \`${m.editMarker}\` = the owner fills this in. Messages that still contain it are not posted.`,
    `- Usual embed footer: *${m.footer}* (only other footers are shown below).`,
    `- New channels: ${m.newChannels.map((c) => `#${c}`).join(", ")}`,
    "",
    "**Placeholders**  ",
    ...packed(Object.entries(m.placeholders).map(([k, v]) => `\`{${k}}\` ${v.about}`), 3),
    "",
  ];
  for (const [key, section] of Object.entries(content)) {
    if (!SKIP.has(key)) out.push(...sectionLines(key, section, ctx));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

export function loadContent(path = JSON_PATH) {
  return JSON.parse(readFileSync(path, "utf8"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(MD_PATH, toMarkdown(loadContent()), "utf8");
  console.log("wrote " + MD_PATH);
}

// Post one message from discord-bot/content/server-content.json as the PREMIUM SKYGEN bot.
//   node discord_post.mjs <key> [--apply] [--pin]
// Preview by default. Skips if the bot already posted a message with the same first embed title there.
// Never pings anyone (allowed_mentions parse: []). Never prints the token.
import { readFileSync } from "node:fs";

const argv = process.argv.slice(2);
const [key] = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--file");
const APPLY = process.argv.includes("--apply");
const PIN = process.argv.includes("--pin");
const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
// --file <path> posts from another JSON with the same shape (e.g. server-tools/carl-panels.json).
const fileArg = argv.indexOf("--file");
const contentPath = fileArg >= 0 ? argv[fileArg + 1] : "C:/Users/Jordan/SkyGenCreator/discord-bot/content/server-content.json";
const content = JSON.parse(readFileSync(contentPath, "utf8"));
const msg = content[key];
if (!msg?.channel || !msg.embeds) throw new Error(`no postable message "${key}" in server-content.json`);
const H = { Authorization: `Bot ${env.DISCORD_TOKEN}`, "Content-Type": "application/json" };
async function call(method, path, body) {
    const r = await fetch(`https://discord.com/api/v10${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
}
const norm = (s) => s.toLowerCase().replace(/\uFE0F/g, "");
const channels = await call("GET", `/guilds/${env.GUILD_ID}/channels`);
const target = channels.find((c) => norm(c.name) === norm(msg.channel));
if (!target) throw new Error(`channel ${msg.channel} not found`);
const link = (s) => s.replace(/\{#([^}]+)\}/g, (m, name) => {
    const c = channels.find((x) => norm(x.name) === norm(name));
    return c ? `<#${c.id}>` : `#${name}`;
});
const text = JSON.stringify(msg);
if (text.includes(content.meta.editMarker) || /\{(ip|port|gamertag)\}/.test(text)) throw new Error(`"${key}" still has {edit me}/{ip}/{port} - fill those in first`);
const hex = (c) => (c ? parseInt(c.replace("#", ""), 16) : undefined);
const embeds = msg.embeds.map((e) => ({
    title: e.title,
    description: e.description ? link(e.description) : undefined,
    color: hex(e.color),
    fields: e.fields?.map((f) => ({ name: f.name, value: link(f.value), inline: !!f.inline })),
    footer: e.footer ? { text: e.footer } : undefined,
}));
const me = await call("GET", "/users/@me");
const recent = await call("GET", `/channels/${target.id}/messages?limit=50`);
const dupe = recent.find((m) => m.author.id === me.id && m.embeds?.[0]?.title === embeds[0].title);
console.log(`${APPLY ? "POST" : "PREVIEW"} "${key}" -> #${target.name}: ${embeds.length} embed(s), first "${embeds[0].title}"${dupe ? " - ALREADY POSTED, skipping" : ""}`);
if (APPLY && !dupe) {
    const posted = await call("POST", `/channels/${target.id}/messages`, { embeds, allowed_mentions: { parse: [] } });
    console.log(`posted message ${posted.id}`);
    if (PIN) { await call("PUT", `/channels/${target.id}/pins/${posted.id}`); console.log("pinned"); }
}

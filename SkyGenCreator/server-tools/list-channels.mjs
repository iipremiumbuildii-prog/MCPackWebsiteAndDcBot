// Read-only: the Discord server's categories and channels (name, type, id) and roles (name, id, colour),
// plus the bot's own role permissions summary. Never prints the token.
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const H = { headers: { Authorization: `Bot ${env.DISCORD_TOKEN}` } };
const get = async (p) => {
    const r = await fetch(`https://discord.com/api/v10${p}`, H);
    if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
    return r.json();
};
const TYPES = { 0: "text", 2: "voice", 4: "category", 5: "news", 13: "stage", 15: "forum" };
const chans = await get(`/guilds/${env.GUILD_ID}/channels`);
const cats = chans.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
const byParent = (id) => chans.filter((c) => c.parent_id === id && c.type !== 4).sort((a, b) => a.position - b.position);
for (const c of [{ id: null, name: "(no category)" }, ...cats]) {
    const kids = byParent(c.id);
    if (!kids.length && c.id === null) continue;
    console.log(`# ${c.name}${c.id ? ` [${c.id}]` : ""}`);
    for (const k of kids) console.log(`   ${TYPES[k.type] ?? k.type}  ${k.name} [${k.id}]`);
}
const roles = (await get(`/guilds/${env.GUILD_ID}/roles`)).sort((a, b) => b.position - a.position);
console.log("\n# roles (top first)");
for (const r of roles) console.log(`   ${r.name} [${r.id}]${r.managed ? " (bot)" : ""}`);

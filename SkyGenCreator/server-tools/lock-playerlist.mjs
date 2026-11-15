// #world-playerlist: read-only for everyone except admins and bots. Only ADDS "Send Messages" denies
// (and keeps every existing view allow) - grants nothing. Preview by default; --apply to do it.
// Reads the token from discord-bot/.env and never prints it.
import { readFileSync } from "node:fs";

const APPLY = process.argv.includes("--apply");
const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const H = { Authorization: `Bot ${env.DISCORD_TOKEN}`, "Content-Type": "application/json", "X-Audit-Log-Reason": "PREMIUM SKYGEN: player list is read-only" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body) {
    for (let i = 0; i < 6; i++) {
        const r = await fetch(`https://discord.com/api/v10${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
        if (r.status === 429) { await sleep(((await r.json()).retry_after ?? 2) * 1000 + 300); continue; }
        if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${await r.text()}`);
        await sleep(400);
        return r.status === 204 ? null : r.json();
    }
    throw new Error(`${method} ${path}: still rate limited`);
}
const NO_TALK = (1n << 11n) | (1n << 6n) | (1n << 35n) | (1n << 36n) | (1n << 38n); // send, add reactions, threads
const [roles, channels] = await Promise.all([call("GET", `/guilds/${env.GUILD_ID}/roles`), call("GET", `/guilds/${env.GUILD_ID}/channels`)]);
const ch = channels.find((c) => c.type === 0 && c.name.includes("playerlist"));
if (!ch) throw new Error("player list channel not found");
const name = (id) => roles.find((r) => r.id === id)?.name ?? id;
const plan = [];
for (const o of ch.permission_overwrites) {
    if (o.type !== 0 || o.id === env.GUILD_ID) continue;
    const deny = BigInt(o.deny);
    if ((deny & NO_TALK) === NO_TALK) continue;
    const allow = BigInt(o.allow) & ~NO_TALK;
    plan.push({ what: `${name(o.id)}: can see, can't type`, run: () => call("PUT", `/channels/${ch.id}/permissions/${o.id}`, { type: 0, allow: allow.toString(), deny: (deny | NO_TALK).toString() }) });
}
console.log(`${APPLY ? "APPLY" : "PREVIEW"} #${ch.name}: ${plan.length} role(s)`);
for (const s of plan) console.log(` - ${s.what}`);
if (APPLY) { for (const s of plan) await s.run(); console.log("done"); }

// Adds a "BOT COMMANDS" category under COMMUNITY CHANNELS, in the server's "emoji・name" style, with the same
// verify-gate permission pattern as the rest of the server. Moves the existing #🤖・bot-commands into it (history
// and its own permissions kept). Never deletes or renames anything. Preview by default; --apply to do it.
// Reads the token from discord-bot/.env and never prints it.
import { readFileSync } from "node:fs";

const APPLY = process.argv.includes("--apply");
const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const G = env.GUILD_ID;
const H = { Authorization: `Bot ${env.DISCORD_TOKEN}`, "Content-Type": "application/json", "X-Audit-Log-Reason": "PREMIUM SKYGEN setup: bot commands section" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body) {
    for (let i = 0; i < 5; i++) {
        const r = await fetch(`https://discord.com/api/v10${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
        if (r.status === 429) { await sleep(((await r.json()).retry_after ?? 1) * 1000 + 200); continue; }
        if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${await r.text()}`);
        await sleep(350);
        return r.status === 204 ? null : r.json();
    }
    throw new Error("rate limited");
}
const P = { REACT: 1n << 6n, VIEW: 1n << 10n, SEND: 1n << 11n, EMBED: 1n << 14n, ATTACH: 1n << 15n, HISTORY: 1n << 16n, CONNECT: 1n << 20n, APPCMD: 1n << 31n, THREADS: 1n << 35n, SEND_THREADS: 1n << 38n };
const or = (...xs) => xs.reduce((a, b) => a | b, 0n).toString();
const ow = (id, allow, deny) => ({ id, type: 0, allow: allow ?? "0", deny: deny ?? "0" });

const [roles, channels] = await Promise.all([call("GET", `/guilds/${G}/roles`), call("GET", `/guilds/${G}/channels`)]);
const role = (n) => roles.find((r) => r.name === n)?.id;
const VERIFIED = role("⛏・VERIFIED");
const STAFF = role("🛠️・STAFF MEMBER");
const STAFF_TIERS = ["🛠️・TRIAL MODERATOR", "🛠️・MODERATOR", "🛠️・SENIOR MODERATOR", "🛠️・JUNIOR ADMINISTRATOR", "🛠️・ADMINISTRATOR", "🛠️・SENIOR ADMINISTRATOR", "🛠️・HEAD OF STAFF"].map(role).filter(Boolean);
if (!VERIFIED || !STAFF) throw new Error("VERIFIED or STAFF MEMBER role missing");
const norm = (s) => s.toLowerCase().replace(/[\uFE0F]/g, "");
const find = (name, type) => channels.find((c) => norm(c.name) === norm(name) && (type === undefined || c.type === type));
const community = find("COMMUNITY CHANNELS", 4);
const voice = find("VOICE CHANNELS", 4);

// Verified members: see, talk and use slash commands; @everyone (unverified) sees nothing - same gate as COMMUNITY.
const MEMBER = or(P.VIEW, P.SEND, P.HISTORY, P.REACT, P.EMBED, P.ATTACH, P.APPCMD, P.SEND_THREADS);
const MEMBER_CMDS_ONLY = or(P.VIEW, P.HISTORY, P.APPCMD); // slash commands work without Send Messages; keeps the channel clean
const STAFF_ALL = or(P.VIEW, P.SEND, P.HISTORY, P.REACT, P.EMBED, P.ATTACH, P.APPCMD, P.THREADS, P.SEND_THREADS);
const base = [ow(G, "0", or(P.VIEW, P.CONNECT)), ow(STAFF, STAFF_ALL)];
const CHANNELS = [
    { name: "🤖・bot-commands", topic: "Use any bot here: /status, /online, /whois, /connect, Arcane /rank, giveaways and more.", overwrites: [...base, ow(VERIFIED, MEMBER)], slowmode: 3, existing: true },
    { name: "🔗・link-account", topic: "Type /connect to get your code, then /link CODE in Minecraft. Replies are private.", overwrites: [...base, ow(VERIFIED, MEMBER_CMDS_ONLY, or(P.SEND))] },
    { name: "📈・levels", topic: "Check your level with /rank and the top chatters with /leaderboard (Arcane).", overwrites: [...base, ow(VERIFIED, MEMBER)], slowmode: 5 },
    { name: "🛠️・staff-commands", topic: "Staff only: /give, /generate, /codes, /mcban, /mckick, /delivery, /console.", overwrites: [ow(G, "0", or(P.VIEW)), ow(VERIFIED, "0", or(P.VIEW)), ow(STAFF, STAFF_ALL), ...STAFF_TIERS.map((id) => ow(id, STAFF_ALL))] },
];

const plan = [];
let cat = find("BOT COMMANDS", 4);
if (!cat) plan.push({ what: "create category BOT COMMANDS (after COMMUNITY CHANNELS)", run: async () => { cat = await call("POST", `/guilds/${G}/channels`, { name: "BOT COMMANDS", type: 4, permission_overwrites: [...base, ow(VERIFIED, MEMBER)] }); } });
for (const c of CHANNELS) {
    const have = find(c.name, 0);
    if (have && have.parent_id === cat?.id) continue;
    if (have) plan.push({ what: `move #${c.name} into BOT COMMANDS (keeps history; ${c.existing ? "adds the slash-command permission for VERIFIED" : "permissions set"})`, run: async () => {
        await call("PATCH", `/channels/${have.id}`, { parent_id: cat.id, lock_permissions: false, topic: c.topic, rate_limit_per_user: c.slowmode ?? 0 });
        const cur = have.permission_overwrites.find((o) => o.id === VERIFIED) ?? { allow: "0", deny: "0" };
        await call("PUT", `/channels/${have.id}/permissions/${VERIFIED}`, { type: 0, allow: (BigInt(cur.allow) | BigInt(MEMBER)).toString(), deny: (BigInt(cur.deny) & ~BigInt(MEMBER)).toString() });
    } });
    else plan.push({ what: `create #${c.name}`, run: async () => { await call("POST", `/guilds/${G}/channels`, { name: c.name, type: 0, parent_id: cat.id, topic: c.topic, rate_limit_per_user: c.slowmode ?? 0, permission_overwrites: c.overwrites }); } });
}
plan.push({ what: "order: BOT COMMANDS right after COMMUNITY CHANNELS, before VOICE CHANNELS", run: async () => {
    const cats = (await call("GET", `/guilds/${G}/channels`)).filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
    const rest = cats.filter((c) => c.id !== cat.id);
    const at = rest.findIndex((c) => c.id === community?.id);
    rest.splice(at >= 0 ? at + 1 : rest.findIndex((c) => c.id === voice?.id), 0, cat);
    await call("PATCH", `/guilds/${G}/channels`, rest.map((c, i) => ({ id: c.id, position: i })));
} });

console.log(`${APPLY ? "APPLYING" : "PREVIEW (nothing changed)"}:`);
for (const s of plan) console.log(` - ${s.what}`);
if (APPLY) { for (const s of plan) { await s.run(); console.log(`   done: ${s.what}`); } console.log("all done"); }

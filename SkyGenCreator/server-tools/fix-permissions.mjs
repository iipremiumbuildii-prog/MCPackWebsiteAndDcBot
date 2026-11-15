// PREMIUM SKYGEN permission fix. Default = preview (prints the plan, changes nothing). --apply = do it.
// Non-destructive: never deletes or renames; only ADDS channel allows, sets staff role base permissions,
// creates missing ping/platform roles. Reads the token from discord-bot/.env and never prints it.
import { readFileSync } from "node:fs";

const APPLY = process.argv.includes("--apply");
const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const G = env.GUILD_ID;
const H = { Authorization: `Bot ${env.DISCORD_TOKEN}`, "Content-Type": "application/json", "X-Audit-Log-Reason": "PREMIUM SKYGEN setup: permission fix" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body) {
    for (let i = 0; i < 5; i++) {
        const r = await fetch(`https://discord.com/api/v10${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
        if (r.status === 429) { const j = await r.json(); await sleep((j.retry_after ?? 1) * 1000 + 200); continue; }
        if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${await r.text()}`);
        await sleep(350);
        return r.status === 204 ? null : r.json();
    }
    throw new Error(`${method} ${path}: rate limited`);
}

const P = {
    KICK: 1n << 1n, BAN: 1n << 2n, MANAGE_CHANNELS: 1n << 4n, REACT: 1n << 6n, AUDIT: 1n << 7n, VIEW: 1n << 10n, SEND: 1n << 11n,
    MANAGE_MSG: 1n << 13n, EMBED: 1n << 14n, ATTACH: 1n << 15n, HISTORY: 1n << 16n, MENTION_ALL: 1n << 17n, EXT_EMOJI: 1n << 18n,
    CONNECT: 1n << 20n, SPEAK: 1n << 21n, MUTE: 1n << 22n, DEAFEN: 1n << 23n, MOVE: 1n << 24n, VAD: 1n << 25n, NICK: 1n << 26n,
    MANAGE_NICK: 1n << 27n, MANAGE_ROLES: 1n << 28n, APPCMD: 1n << 31n, MANAGE_EVENTS: 1n << 33n, MANAGE_THREADS: 1n << 34n,
    THREADS: 1n << 35n, SEND_THREADS: 1n << 38n, TIMEOUT: 1n << 40n,
};
const or = (...xs) => xs.reduce((a, b) => a | b, 0n);
// What every staff member can do (the STAFF MEMBER role already has the chat basics); each tier adds to the one below.
const CHAT = or(P.VIEW, P.SEND, P.HISTORY, P.REACT, P.EMBED, P.ATTACH, P.EXT_EMOJI, P.CONNECT, P.SPEAK, P.VAD, P.NICK, P.APPCMD, P.SEND_THREADS, P.THREADS);
const TIERS = [
    ["🛠️・TRIAL MODERATOR", or(CHAT, P.TIMEOUT, P.MANAGE_MSG)],
    ["🛠️・MODERATOR", or(P.KICK, P.MANAGE_THREADS, P.MUTE, P.MOVE)],
    ["🛠️・SENIOR MODERATOR", or(P.MANAGE_NICK, P.DEAFEN)],
    ["🛠️・JUNIOR ADMINISTRATOR", or(P.BAN, P.AUDIT)],
    ["🛠️・ADMINISTRATOR", or(P.MANAGE_EVENTS, P.MENTION_ALL)],
    ["🛠️・SENIOR ADMINISTRATOR", or(P.MANAGE_ROLES, P.MANAGE_CHANNELS)],
    ["🛠️・HEAD OF STAFF", 0n],
];
const NEW_ROLES = [
    { name: "🎉・Giveaway Ping", color: 0xf1c40f },
    { name: "📅・Event Ping", color: 0x9b59b6 },
    { name: "🎮・Xbox", color: 0x107c10 },
    { name: "🎮・PlayStation", color: 0x003791 },
    { name: "🎮・Switch", color: 0xe60012 },
    { name: "📱・Mobile", color: 0x95a5a6 },
    { name: "💻・PC", color: 0x3498db },
];

const [roles, channels] = await Promise.all([call("GET", `/guilds/${G}/roles`), call("GET", `/guilds/${G}/channels`)]);
const byName = (n) => roles.find((r) => r.name === n);
const ch = (frag, type) => channels.find((c) => c.name.includes(frag) && (type === undefined || c.type === type));
const STAFF = byName("🛠️・STAFF MEMBER");
const VERIFIED = byName("⛏・VERIFIED");
if (!STAFF || !VERIFIED) throw new Error("STAFF MEMBER or VERIFIED role not found");
const plan = [];

// 1) staff tier base permissions (cumulative)
let acc = 0n;
for (const [name, add] of TIERS) {
    acc |= add;
    const r = byName(name);
    if (!r) { plan.push({ what: `skip ${name} (role not found)` }); continue; }
    const now = BigInt(r.permissions);
    const want = now | acc;
    if (want !== now) plan.push({ what: `role ${name}: add base permissions`, run: () => call("PATCH", `/guilds/${G}/roles/${r.id}`, { permissions: want.toString() }) });
}

// 2) STAFF MEMBER can see what VERIFIED sees + moderator-only (adds an allow overwrite only)
function addAllow(c, roleId, allow, label) {
    const cur = (c.permission_overwrites ?? []).find((o) => o.id === roleId);
    const curAllow = cur ? BigInt(cur.allow) : 0n;
    const curDeny = cur ? BigInt(cur.deny) : 0n;
    if ((curAllow & allow) === allow && (curDeny & allow) === 0n) return;
    plan.push({ what: `#${c.name}: allow ${label}`, run: () => call("PUT", `/channels/${c.id}/permissions/${roleId}`, { type: 0, allow: (curAllow | allow).toString(), deny: (curDeny & ~allow).toString() }) });
}
// Important channels stay read-only for staff too (the owners post there); voice = join + talk.
const STAFF_SEE = {
    "IMPORTANT CHANNELS": [or(P.VIEW, P.HISTORY, P.REACT), "STAFF MEMBER (read)"],
    TICKETS: [or(P.VIEW, P.HISTORY), "STAFF MEMBER (read)"],
    "VOICE CHANNELS": [or(P.VIEW, P.CONNECT, P.SPEAK), "STAFF MEMBER (join + talk)"],
};
for (const [catName, [allow, label]] of Object.entries(STAFF_SEE)) {
    const cat = ch(catName, 4);
    if (!cat) continue;
    addAllow(cat, STAFF.id, allow, label);
    for (const c of channels.filter((x) => x.parent_id === cat.id)) addAllow(c, STAFF.id, allow, label);
}
const modOnly = ch("moderator-only", 0);
if (modOnly) addAllow(modOnly, STAFF.id, or(P.VIEW, P.SEND, P.HISTORY, P.REACT, P.ATTACH, P.EMBED), "STAFF MEMBER");

// 3) VERIFIED can read #rules history (it was denied, so new members saw an empty channel)
const rules = ch("rules", 0);
if (rules) addAllow(rules, VERIFIED.id, or(P.VIEW, P.HISTORY), "VERIFIED read history");

// 4) the reaction-roles + verify channels: members may react with the emoji already there (Carl-bot adds them)
const rr = ch("reaction-roles", 0);
if (rr) addAllow(rr, VERIFIED.id, or(P.VIEW, P.HISTORY), "VERIFIED view + history");
const verify = ch("verify", 0);
if (verify) addAllow(verify, G, or(P.VIEW, P.HISTORY), "@everyone view + history");

// 5) new self-assignable roles (pings + platforms), created at the bottom, no permissions, mentionable for pings
for (const nr of NEW_ROLES) {
    if (byName(nr.name)) continue;
    plan.push({ what: `create role ${nr.name}`, run: () => call("POST", `/guilds/${G}/roles`, { name: nr.name, color: nr.color, permissions: "0", mentionable: false, hoist: false }) });
}

console.log(`${APPLY ? "APPLYING" : "PREVIEW (nothing changed)"}: ${plan.length} step(s)`);
for (const s of plan) console.log(` - ${s.what}`);
if (APPLY) {
    for (const s of plan) if (s.run) { await s.run(); console.log(`   done: ${s.what}`); }
    console.log("all done");
}

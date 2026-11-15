// Read-only: the PREMIUM SKYGEN bot's effective permissions in chosen channels (Discord's own
// algorithm: @everyone + member roles, Administrator, then category/channel overwrites).
//   node server-tools/bot-perms.mjs <channel name fragment> [...]
// Never prints the token.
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
const FLAGS = {
    Administrator: 1n << 3n, ManageChannels: 1n << 4n, ViewChannel: 1n << 10n, SendMessages: 1n << 11n, ManageMessages: 1n << 13n,
    EmbedLinks: 1n << 14n, AttachFiles: 1n << 15n, ReadMessageHistory: 1n << 16n, MentionEveryone: 1n << 17n, ManageRoles: 1n << 28n,
    ManageThreads: 1n << 34n, CreatePrivateThreads: 1n << 36n, SendMessagesInThreads: 1n << 38n,
};
const me = await get("/users/@me");
const gid = env.GUILD_ID;
const [roles, member, chans] = await Promise.all([get(`/guilds/${gid}/roles`), get(`/guilds/${gid}/members/${me.id}`), get(`/guilds/${gid}/channels`)]);
const roleById = new Map(roles.map((r) => [r.id, r]));
let base = BigInt(roleById.get(gid).permissions);
for (const id of member.roles) base |= BigInt(roleById.get(id)?.permissions ?? 0);
const admin = (base & FLAGS.Administrator) !== 0n;
const show = (p) => Object.entries(FLAGS).filter(([, b]) => (p & b) !== 0n).map(([n]) => n).join(", ") || "(none)";
console.log(`bot ${me.username}: roles ${member.roles.map((id) => roleById.get(id)?.name).join(" | ")}`);
console.log(`server-wide: ${admin ? "ADMINISTRATOR (everything)" : show(base)}`);
function apply(p, ows) {
    const every = ows.find((o) => o.id === gid);
    if (every) p = (p & ~BigInt(every.deny)) | BigInt(every.allow);
    let a = 0n, d = 0n;
    for (const o of ows) if (o.type === 0 && member.roles.includes(o.id)) { a |= BigInt(o.allow); d |= BigInt(o.deny); }
    p = (p & ~d) | a;
    const mine = ows.find((o) => o.type === 1 && o.id === me.id);
    if (mine) p = (p & ~BigInt(mine.deny)) | BigInt(mine.allow);
    return p;
}
for (const frag of process.argv.slice(2)) {
    const c = chans.find((x) => x.name.includes(frag));
    if (!c) { console.log(`\n${frag}: no such channel`); continue; }
    const p = admin ? (1n << 50n) - 1n : apply(base, c.permission_overwrites ?? []);
    console.log(`\n${c.name}: ${admin ? "everything (Administrator)" : show(p)}`);
}

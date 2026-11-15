// #✅・verify: stop @everyone adding NEW reactions (they can still click the ✅ already there),
// and remove any reaction on the verify panel that is not ✅. Restricts only; grants nothing.
// Preview by default; --apply to do it. Never prints the token.
import { readFileSync } from "node:fs";

const APPLY = process.argv.includes("--apply");
const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const H = { Authorization: `Bot ${env.DISCORD_TOKEN}`, "Content-Type": "application/json", "X-Audit-Log-Reason": "PREMIUM SKYGEN setup: verify panel reactions" };
async function call(method, path, body) {
    const r = await fetch(`https://discord.com/api/v10${path}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
}
const ADD_REACTIONS = 1n << 6n;
const VERIFY_MSG = "1556016725575598164";
const channels = await call("GET", `/guilds/${env.GUILD_ID}/channels`);
const verify = channels.find((c) => c.name.includes("verify") && c.type === 0);
const ow = verify.permission_overwrites.find((o) => o.id === env.GUILD_ID) ?? { allow: "0", deny: "0" };
const deny = BigInt(ow.deny);
const msg = await call("GET", `/channels/${verify.id}/messages/${VERIFY_MSG}`);
const junk = (msg.reactions ?? []).filter((r) => r.emoji.name !== "✅");
console.log(`${APPLY ? "APPLY" : "PREVIEW"}: #${verify.name} @everyone add-reactions ${deny & ADD_REACTIONS ? "already denied" : "-> deny"}; remove reactions: ${junk.map((r) => `${r.emoji.name} x${r.count}`).join(", ") || "none"}`);
if (APPLY) {
    if (!(deny & ADD_REACTIONS)) await call("PUT", `/channels/${verify.id}/permissions/${env.GUILD_ID}`, { type: 0, allow: ow.allow, deny: (deny | ADD_REACTIONS).toString() });
    for (const r of junk) {
        const e = r.emoji.id ? `${r.emoji.name}:${r.emoji.id}` : r.emoji.name;
        await call("DELETE", `/channels/${verify.id}/messages/${VERIFY_MSG}/reactions/${encodeURIComponent(e)}`);
    }
    console.log("done");
}

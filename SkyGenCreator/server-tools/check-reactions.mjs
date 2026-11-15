// Read-only: list the reactions on the verify and role-panel messages. Never prints the token.
//   node check-reactions.mjs <channelId/messageId> ...   (defaults: the two Carl-bot panels)
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const H = { Authorization: `Bot ${env.DISCORD_TOKEN}` };
const get = async (p) => {
    const r = await fetch(`https://discord.com/api/v10${p}`, { headers: H });
    if (!r.ok) throw new Error(`${p} -> ${r.status} ${await r.text()}`);
    return r.json();
};
const channels = await get(`/guilds/${env.GUILD_ID}/channels`);
const byName = (frag) => channels.find((c) => c.name.includes(frag));
const targets = process.argv.slice(2).length
    ? process.argv.slice(2).map((s) => s.split("/"))
    : [[byName("verify").id, "1556016725575598164"], [byName("reaction-roles").id, "1556016733742039142"]];
for (const [ch, msg] of targets) {
    const m = await get(`/channels/${ch}/messages/${msg}`);
    const name = channels.find((c) => c.id === ch)?.name;
    console.log(`#${name} "${m.embeds?.[0]?.title}": ${(m.reactions ?? []).map((r) => `${r.emoji.name} x${r.count}`).join("  ") || "(no reactions)"}`);
}

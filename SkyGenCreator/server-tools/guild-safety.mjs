// Read-only: the Discord server's safety settings (verification level, explicit content filter,
// Community/onboarding features). Never prints the token.
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const LEVELS = ["None", "Low (verified email)", "Medium (on Discord 5+ min)", "High (in this server 10+ min)", "Highest (verified phone)"];
const r = await fetch(`https://discord.com/api/v10/guilds/${env.GUILD_ID}`, { headers: { Authorization: `Bot ${env.DISCORD_TOKEN}` } });
if (!r.ok) {
    console.log(`HTTP ${r.status}`);
    process.exit(1);
}
const g = await r.json();
console.log(`verification level: ${g.verification_level} = ${LEVELS[g.verification_level] ?? "?"}`);
console.log(`explicit content filter: ${g.explicit_content_filter}`);
console.log(`features: ${(g.features ?? []).join(", ")}`);

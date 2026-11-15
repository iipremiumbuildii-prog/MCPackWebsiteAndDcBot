// Read-only: list the Discord server's AutoMod rules (name, trigger, actions, exempt channels). Never prints the token.
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
    readFileSync("C:/Users/Jordan/SkyGenCreator/discord-bot/.env", "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const r = await fetch(`https://discord.com/api/v10/guilds/${env.GUILD_ID}/auto-moderation/rules`, { headers: { Authorization: `Bot ${env.DISCORD_TOKEN}` } });
const rules = r.ok ? await r.json() : [];
console.log(r.ok ? `${rules.length} AutoMod rule(s)` : `AutoMod: HTTP ${r.status}`);
for (const x of rules) console.log(` - ${x.name} (trigger ${x.trigger_type}, enabled ${x.enabled}, exempt channels ${x.exempt_channels.length}, actions ${x.actions.map((a) => a.type).join("/")})`);

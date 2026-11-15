// Registers the slash commands in the one Discord server (guild commands show up instantly).
// Run with: npm run register   (needs DISCORD_TOKEN, CLIENT_ID and GUILD_ID in .env)

import { REST, Routes } from "discord.js";
import { commandBodies } from "./commands.js";

/** PUTs every command to the guild (replaces the old set). Returns how many are registered. */
export async function registerCommands(config, { rest } = {}) {
  if (!config?.clientId || !config?.guildId) throw new Error("registerCommands needs config.clientId and config.guildId");
  const body = commandBodies();
  const api = rest ?? new REST({ version: "10" }).setToken(config.token);
  const res = await api.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body });
  return { count: Array.isArray(res) ? res.length : body.length, names: body.map((c) => c.name) };
}

/** One clear sentence for the usual registration mistakes. */
export function explainRegisterError(err) {
  const status = err?.status ?? err?.rawError?.status;
  const code = err?.code ?? err?.rawError?.code;
  if (status === 401) return "Discord said the token is wrong. Check DISCORD_TOKEN (Developer Portal > Bot > Reset Token).";
  if (code === 50001 || status === 403) {
    return "Missing Access: the bot isn't in that server, or it was invited without the applications.commands scope. Re-invite it with the link in the README, then run this again.";
  }
  if (code === 10002 || code === 10004 || status === 404) return "Unknown application or server. Check CLIENT_ID (Application ID) and GUILD_ID (Server ID).";
  if (code === 50035) return `Discord rejected a command definition: ${err.message}`;
  return `Registering failed: ${err?.message ?? err}`;
}

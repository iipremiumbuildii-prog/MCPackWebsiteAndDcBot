// The discord.js client. Intents:
//   Guilds           - slash commands, channels, roles (always)
//   GuildModeration  - guildBanAdd for ban sync (not privileged)
//   GuildMembers     - PRIVILEGED ("Server Members Intent" in the Developer Portal): member lookups for roles
//   GuildMessages + MessageContent - PRIVILEGED ("Message Content Intent"): only when a chat-bridge channel is
//                      set, to relay Discord messages into the game.
// If a privileged intent isn't switched on in the portal, login fails with "disallowed intents"; index.js then
// retries without it and logs what to switch on.

import { Client, GatewayIntentBits } from "discord.js";
import { NO_MENTIONS } from "./embeds.js";

export function intentsFor({ members = true, chatBridge = false } = {}) {
  const list = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildModeration];
  if (members) list.push(GatewayIntentBits.GuildMembers);
  if (chatBridge) list.push(GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent);
  return list;
}

/**
 * Discord allows 2 renames per channel per 10 minutes. On a 429 for a channel edit, discord.js would sleep (up to
 * 10 minutes) and then send the old name anyway; this makes the call fail at once with a RateLimitError instead,
 * so the live player count (playercount.js) renames to the newest count when Discord says it may.
 */
export function rejectChannelEditLimit(data) {
  return String(data?.method ?? "").toUpperCase() === "PATCH" && data?.route === "/channels/:id";
}

/** createClient(config, { members?, chatBridge? }) -> a discord.js Client (not logged in yet). */
export function createClient(config, opts = {}) {
  if (!config) throw new Error("createClient needs the config");
  return new Client({
    intents: intentsFor(opts),
    allowedMentions: NO_MENTIONS,
    failIfNotExists: false,
    rest: { rejectOnRateLimit: rejectChannelEditLimit },
  });
}

/** True when login failed because a privileged intent isn't enabled in the Developer Portal. */
export function isDisallowedIntents(err) {
  const text = `${err?.code ?? ""} ${err?.message ?? ""}`;
  return err?.code === 4014 || /disallowed ?intents|privileged intent/i.test(text);
}

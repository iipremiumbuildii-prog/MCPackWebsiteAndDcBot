// Discord -> bot listeners on one client: slash commands, ban sync, the Discord -> Minecraft chat bridge and
// the ready check. Attached again to a new client if index.js has to re-login with fewer intents.

import { Events } from "discord.js";
import { createRouter } from "./interactions.js";
import { makeEmbed, field } from "./embeds.js";
import { cleanChatText, cleanReason, esc, actorTag, ts, CHAT_MAX } from "./format.js";
import { SETTING, getId, getSetting } from "./settings.js";
import { statusOf } from "./context.js";
import { refreshPackages } from "../commands/give.js";
import { onMemberJoin } from "./welcome.js";

export const CHAT_COOLDOWN_MS = 1500;
/** Overall Discord -> Minecraft chat limit (all members together): a burst, then this many lines per second. */
export const CHAT_GLOBAL_BURST = 8;
export const CHAT_GLOBAL_PER_SEC = 1;
/**
 * Ban sync leaves younger links to staff: whoever types a code gets linked, so a troll could hand out a
 * throwaway account's code ("type /link CODE for a free kit"), get the throwaway banned and frame the victim.
 */
export const BAN_SYNC_MIN_LINK_AGE_MS = 24 * 60 * 60 * 1000;
// View Channels, Send Messages, Embed Links, Attach Files (/invsee pictures, ticket transcripts), Read Message
// History, Manage Roles, plus Create Private Threads, Send Messages in Threads and Manage Threads (tickets)
export const INVITE_PERMISSIONS = "361045806080";

export function inviteUrl(clientId) {
  return `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot%20applications.commands&permissions=${INVITE_PERMISSIONS}`;
}

/** Token bucket shared by every member of the chat channel. Returns false when the line must be dropped. */
export function takeChatToken(ctx, now = Date.now()) {
  const b = (ctx.state.chatBucket ??= { tokens: CHAT_GLOBAL_BURST, at: now, dropped: 0, warnedAt: 0 });
  b.tokens = Math.min(CHAT_GLOBAL_BURST, b.tokens + (Math.max(0, now - b.at) / 1000) * CHAT_GLOBAL_PER_SEC);
  b.at = now;
  if (b.tokens >= 1) {
    b.tokens -= 1;
    return true;
  }
  b.dropped++;
  if (now - b.warnedAt > 60_000) {
    b.warnedAt = now;
    ctx.log.warn(`[discord] chat bridge is busy: dropped ${b.dropped} Discord message(s) so in-game chat isn't flooded`);
    b.dropped = 0;
  }
  return false;
}

/** Discord ban -> permanent Minecraft ban of the linked account, when ban sync is on (links >= 24 h old). */
export async function onGuildBan(ctx, ban) {
  if (ban?.guild?.id !== ctx.config.guildId) return null;
  if (!getSetting(ctx.store, SETTING.banSync, false)) return null;
  const user = ban.user;
  const link = user ? await ctx.store.links.byDiscord(user.id) : null;
  if (!link) return null;
  const linkedAt = Number(link.at) || 0;
  if (Date.now() - linkedAt < BAN_SYNC_MIN_LINK_AGE_MS) {
    const text = `<@${user.id}> was banned on Discord. Their link to **${esc(link.name)}** is less than 24 hours old, so the Minecraft account was **not** banned automatically.`;
    await ctx.audit.send(
      makeEmbed("warn", "Ban sync: not applied (new link)", text, [
        field("Linked", ts(linkedAt)),
        field("Why", "Whoever types a /connect code gets linked, so a brand-new link may not be the same person. Check first.", false),
        field("If it's really them", `Use \`/mcban mcname:${link.name}\`.`, false),
      ]),
    );
    return null;
  }
  let reason = ban.reason ?? null;
  if (!reason && typeof ban.fetch === "function") {
    try {
      reason = (await ban.fetch())?.reason ?? null;
    } catch {
      reason = null; // needs Ban Members to read the reason; a generic one is fine
    }
  }
  const cmd = await ctx.bridge.send({
    type: "mod.ban",
    target: { playerId: link.playerId, name: link.name },
    seconds: 0,
    reason: cleanReason(reason ? `Banned on Discord: ${reason}` : "Banned on Discord"),
    by: "Discord ban sync",
  });
  await ctx.audit.send(
    makeEmbed("warn", "Ban sync: Minecraft ban queued", `<@${user.id}> was banned on Discord, so **${esc(link.name)}** is banned in Minecraft too.`, [
      field("Id", `\`${String(cmd?.id ?? "").slice(0, 8)}\``),
      field("Undo", "Use /mcunban if this was a mistake.", false),
    ]),
  );
  return cmd;
}

/** Discord message in the chat-bridge channel -> chat command for the game. */
export async function onDiscordMessage(ctx, message) {
  const chatId = getId(ctx.store, SETTING.chatChannel);
  if (!chatId || message.channelId !== chatId || message.guildId !== ctx.config.guildId) return null;
  if (!message.author || message.author.bot || message.webhookId || message.system) return null;
  if (!statusOf(ctx).connected) return null; // stale chat is useless; don't pile it up while the server is down
  const now = Date.now();
  const cool = ctx.state.chatCooldown;
  if (now - (cool.get(message.author.id) ?? 0) < CHAT_COOLDOWN_MS) return null;
  cool.set(message.author.id, now);
  if (cool.size > 500) for (const [id, at] of cool) if (now - at > 10 * CHAT_COOLDOWN_MS) cool.delete(id);
  if (!takeChatToken(ctx, now)) return null;

  let raw = message.cleanContent ?? message.content ?? "";
  if (message.attachments?.size) raw += " [attachment]";
  if (message.stickers?.size) raw += " [sticker]";
  const text = cleanChatText(raw, CHAT_MAX);
  if (!text) return null;
  return ctx.bridge.send({ type: "chat", author: chatAuthor(ctx, message), text, by: actorTag(message.author) });
}

/**
 * The name shown in game: the Discord display name, plus the linked Minecraft name as
 * "DiscordName (McName)". Both sides cap the author at 32 characters, so the Discord part is
 * shortened to make room for the whole Minecraft name.
 */
export function chatAuthor(ctx, message) {
  const discordName = cleanChatText(message.member?.displayName ?? message.author.globalName ?? message.author.username, 32) || "Discord";
  const link = ctx.store.links.byDiscord(message.author.id);
  const mc = link?.name ? cleanChatText(link.name, 16) : "";
  if (!mc || mc.toLowerCase() === discordName.toLowerCase()) return discordName;
  const room = 32 - mc.length - 3;
  const short = Array.from(discordName).slice(0, Math.max(1, room)).join("").trimEnd();
  return `${short} (${mc})`;
}

export async function onReady(ctx, client) {
  ctx.log.info(`[discord] logged in as ${client.user?.tag ?? "?"}`);
  const guild = client.guilds.cache.get(ctx.config.guildId);
  if (!guild) {
    ctx.log.warn(`[discord] the bot is not in the server GUILD_ID=${ctx.config.guildId}. Invite it with: ${inviteUrl(ctx.config.clientId)}`);
  }
  const i = ctx.state.intents;
  if (!i.members) ctx.log.warn("[discord] Server Members Intent is off - turn it on in the Developer Portal (Bot tab) and restart for reliable linked roles.");
  if (getId(ctx.store, SETTING.chatChannel) && !i.chatBridge) {
    ctx.log.warn("[discord] a chat-bridge channel is set but Message Content Intent is off - Discord -> Minecraft chat is disabled until you turn it on and restart.");
  }
  refreshPackages(ctx);
}

export function wireClient(client, ctx, commands) {
  const route = createRouter(ctx, commands);
  const guard = (name, fn) => (...args) => {
    Promise.resolve()
      .then(() => fn(...args))
      .catch((err) => ctx.log.error(`[discord] ${name} failed: ${err?.stack ?? err}`));
  };
  client.on(Events.InteractionCreate, guard("interaction", route));
  // ticket panel buttons, ticket forms and Claim / Close ("sgtk:" ids; tickets/index.js)
  client.on(Events.InteractionCreate, guard("tickets", (i) => ctx.tickets?.onInteraction(i)));
  client.on(Events.GuildBanAdd, guard("ban sync", (ban) => onGuildBan(ctx, ban)));
  // the welcome card; Discord only sends member joins with the Server Members Intent (onReady warns when it's off)
  client.on(Events.GuildMemberAdd, guard("welcome", (member) => onMemberJoin(ctx, member)));
  if (ctx.state.intents.chatBridge) client.on(Events.MessageCreate, guard("chat bridge", (m) => onDiscordMessage(ctx, m)));
  client.once(Events.ClientReady, guard("ready", (c) => onReady(ctx, c)));
  client.on(Events.Error, (err) => ctx.log.error(`[discord] client error: ${err?.message ?? err}`));
  client.on(Events.Warn, (msg) => ctx.log.warn(`[discord] ${msg}`));
  client.on(Events.ShardDisconnect, (ev, id) => {
    const fatal = [4004, 4010, 4011, 4012, 4013, 4014].includes(ev?.code);
    ctx.log.warn(`[discord] gateway closed (shard ${id}, code ${ev?.code})${fatal ? " - it will not reconnect; see the error above" : ""}`);
  });
  return client;
}

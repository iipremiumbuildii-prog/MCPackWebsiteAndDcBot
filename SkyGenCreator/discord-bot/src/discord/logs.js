// Log channel + chat-bridge channel helpers. Sending never throws: a missing channel or permission is
// reported to the console at most once every 10 minutes and the bot keeps working.

import { makeEmbed, field, NO_MENTIONS } from "./embeds.js";
import { SETTING, getId } from "./settings.js";
import { clip, shortId, describeCommand } from "./format.js";

const WARN_EVERY_MS = 10 * 60 * 1000;

export function createAudit({ getClient, store, log }) {
  const warnedAt = new Map();

  function warnOnce(key, message) {
    const last = warnedAt.get(key) ?? 0;
    if (Date.now() - last < WARN_EVERY_MS) return;
    warnedAt.set(key, Date.now());
    log.warn(message);
  }

  async function channelFor(settingKey) {
    const id = getId(store, settingKey);
    if (!id) return null;
    const client = getClient();
    if (!client) return null;
    try {
      const ch = client.channels?.cache?.get(id) ?? (await client.channels.fetch(id));
      if (ch && typeof ch.send === "function") return ch;
      warnOnce(`type:${id}`, `[discord] channel ${id} is not a text channel - pick another one with /setup`);
    } catch (err) {
      warnOnce(`fetch:${id}`, `[discord] can't open channel ${id} (${err?.message ?? err}) - check /setup and the bot's channel permissions`);
    }
    return null;
  }

  async function sendTo(settingKey, payload) {
    const ch = await channelFor(settingKey);
    if (!ch) return false;
    try {
      await ch.send({ allowedMentions: NO_MENTIONS, ...payload });
      return true;
    } catch (err) {
      warnOnce(`send:${ch.id}`, `[discord] can't post in #${ch.name ?? ch.id} (${err?.message ?? err}) - the bot needs View Channel, Send Messages and Embed Links there`);
      return false;
    }
  }

  return {
    channelFor,
    /** Posts one embed to the log channel (no-op when no log channel is set). */
    send: (embed) => sendTo(SETTING.logChannel, { embeds: [embed] }),
    /** Posts plain text to the chat-bridge channel, mentions disabled. */
    chat: (content) => sendTo(SETTING.chatChannel, { content: clip(content, 1900) }),
  };
}

/** Standard log embed for a staff action that queued a game command. */
export function actionEmbed({ actor, title, cmd, target, extra = [] }) {
  const fields = [
    field("Staff", actor ? `<@${actor.id}>` : "Discord"),
    field("Target", target ?? "-"),
  ];
  if (cmd?.id) fields.push(field("Id", `\`${shortId(cmd.id)}\``));
  return makeEmbed("info", title, cmd ? describeCommand(cmd) : undefined, [...fields, ...extra]);
}

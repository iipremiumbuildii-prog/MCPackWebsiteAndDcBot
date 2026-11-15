// Counting game in #counting: post the next number. The same member can't count twice in a row; a wrong
// number resets the count to 0 (❌ + a message); the best run is kept. Plain chat (no number first) is ignored.
// Messages are handled one at a time, so two people posting at once can't both "win" the same number.

import { KEYS, getConfig, readSetting, resolveChannel, writeSetting } from "./config.js";
import { esc, nameOf, safeReact, safeSend } from "./util.js";

export const LATE_GRACE_MS = 3000;
const NUMBER = /^\s*(\d{1,12})(?!\S)/;

export function loadCount(store) {
  const s = readSetting(store, KEYS.counting, null) ?? {};
  const int = (v) => (Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
  return {
    count: int(s.count),
    best: int(s.best),
    startBest: int(s.startBest ?? s.best), // the record when this run started (trophy once per run)
    bestAt: int(s.bestAt),
    lastUserId: typeof s.lastUserId === "string" ? s.lastUserId : null,
    lastMessageId: typeof s.lastMessageId === "string" ? s.lastMessageId : null,
    lastAt: int(s.lastAt),
    resets: int(s.resets),
  };
}

export async function saveCount(store, state) {
  await writeSetting(store, KEYS.counting, state);
}

/** The number a counting message starts with, or null for chatter. */
export function parseCount(content) {
  const m = NUMBER.exec(String(content ?? ""));
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) ? n : null;
}

export function createCounting(rt) {
  let queue = Promise.resolve();

  async function channelFor(message) {
    if (!message?.guild || message.guildId !== rt.config.guildId) return null;
    const cfg = getConfig(rt.store);
    const ch = await resolveChannel(message.guild, cfg.counting.channelId, "counting");
    return ch && ch.id === message.channelId ? ch : null;
  }

  async function handle(message) {
    if (!message?.author || message.author.bot || message.webhookId || message.system) return null;
    const channel = await channelFor(message);
    if (!channel) return null;
    const n = parseCount(message.content);
    if (n === null) return null;
    const st = loadCount(rt.store);
    const expected = st.count + 1;
    const now = rt.now();
    const who = message.author.id;

    if (n === expected && st.lastUserId === who) {
      await safeReact(message, "⛔");
      await safeSend(rt, channel, { content: `<@${who}> you can't count twice in a row - let someone else go! The next number is still **${expected}**.` });
      return "double";
    }
    if (n === expected) {
      Object.assign(st, { count: n, lastUserId: who, lastMessageId: message.id, lastAt: now });
      if (n > st.best) Object.assign(st, { best: n, bestAt: now });
      await saveCount(rt.store, st);
      const emoji = n === st.startBest + 1 && st.startBest >= 5 ? "🏆" : n % 100 === 0 ? "💯" : "✅";
      await safeReact(message, emoji);
      return emoji === "🏆" ? "record" : "ok";
    }
    if (n === st.count && st.count > 0 && who !== st.lastUserId && now - st.lastAt < LATE_GRACE_MS) {
      await safeReact(message, "👀"); // someone beat them to it by a moment; no reset
      return "late";
    }
    const ruinedAt = st.count;
    Object.assign(st, { count: 0, startBest: st.best, lastUserId: null, lastMessageId: null, lastAt: now, resets: st.resets + 1 });
    await saveCount(rt.store, st);
    await safeReact(message, "❌");
    const name = esc(nameOf(message.member, message.author), 64);
    const text =
      ruinedAt === 0
        ? `❌ **${name}**, the count starts at **1**!`
        : `💥 **${name}** ruined it at **${ruinedAt}**! The next number was **${expected}**.\nStart again from **1**. 🏆 Best: **${st.best}**`;
    await safeSend(rt, channel, { content: text });
    return "wrong";
  }

  async function handleDelete(message) {
    if (!message?.id) return null;
    const st = loadCount(rt.store);
    if (!st.lastMessageId || message.id !== st.lastMessageId) return null;
    const channel = message.guild ? await channelFor(message) : null;
    if (!channel) return null;
    st.lastMessageId = null;
    await saveCount(rt.store, st);
    const by = message.author?.id ? `<@${message.author.id}>` : "Someone";
    await safeSend(rt, channel, { content: `🔢 ${by} deleted their number (**${st.count}**). The next number is **${st.count + 1}**.` });
    return "announced";
  }

  const serial = (fn) => (message) => {
    const run = queue.then(() => fn(message));
    queue = run.catch((err) => rt.log.warn(`[community] counting failed: ${err?.stack ?? err}`));
    return run;
  };

  return { onMessage: serial(handle), onDelete: serial(handleDelete) };
}

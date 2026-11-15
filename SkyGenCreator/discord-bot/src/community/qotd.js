// Question of the Day: once a day, at or after the configured hour in the configured time zone, posts the
// next unused question (staff-added ones first) with an optional role ping and an answer thread.
// The "last posted" date is saved, so a restart never posts twice on the same day.

import { KEYS, getConfig, isId, readSetting, resolveChannel, writeSetting } from "./config.js";
import { QOTD_QUESTIONS } from "./qotd-questions.js";
import { clip, embed } from "./util.js";

export const MAX_CUSTOM = 200;
export const QUESTION_MAX = 300;

/** { date: "YYYY-MM-DD", hour: 0-23 } at time `ms` in `timeZone`. */
export function localParts(ms, timeZone = "UTC") {
  let f;
  try {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  } catch {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
}

export function loadQotd(store) {
  const s = readSetting(store, KEYS.qotd, null) ?? {};
  return {
    lastDate: typeof s.lastDate === "string" ? s.lastDate : null,
    number: Number(s.number) > 0 ? Number(s.number) : 0,
    used: Array.isArray(s.used) ? s.used.filter((x) => typeof x === "string").slice(-1000) : [],
    custom: Array.isArray(s.custom) ? s.custom.filter((c) => c && typeof c.text === "string" && Number.isInteger(c.id)) : [],
    nextId: Number(s.nextId) > 0 ? Number(s.nextId) : 1,
  };
}

export async function saveQotd(store, state) {
  await writeSetting(store, KEYS.qotd, state);
}

export function allQuestions(state) {
  return [...state.custom.map((c) => ({ id: `c${c.id}`, text: c.text })), ...QOTD_QUESTIONS.map((text, i) => ({ id: `b${i}`, text }))];
}

/** Next question: unused staff questions first, then unused built-ins; starts over when all are used. */
export function pickQuestion(state, random = Math.random) {
  const all = allQuestions(state);
  if (!all.length) return null;
  const used = new Set(state.used);
  let pool = all.filter((q) => !used.has(q.id));
  if (!pool.length) {
    state.used = [];
    pool = all;
  }
  const custom = pool.filter((q) => q.id.startsWith("c"));
  const from = custom.length ? custom : pool;
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))];
}

/** Adds a staff question. -> { ok, id } or { ok: false, reason } */
export async function addQuestion(store, text, by) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length < 5) return { ok: false, reason: "too_short" };
  const state = loadQotd(store);
  if (state.custom.length >= MAX_CUSTOM) return { ok: false, reason: "full" };
  if (allQuestions(state).some((q) => q.text.toLowerCase() === clean.toLowerCase())) return { ok: false, reason: "duplicate" };
  const id = state.nextId;
  state.custom.push({ id, text: clip(clean, QUESTION_MAX), by: String(by ?? "") });
  state.nextId = id + 1;
  await saveQotd(store, state);
  return { ok: true, id };
}

export async function removeQuestion(store, id) {
  const state = loadQotd(store);
  const before = state.custom.length;
  state.custom = state.custom.filter((c) => c.id !== id);
  if (state.custom.length === before) return false;
  await saveQotd(store, state);
  return true;
}

export function qotdPayload(q, number, roleId) {
  const e = embed("brand", {
    title: `❓ Question of the Day #${number}`,
    description: `**${clip(q.text, QUESTION_MAX)}**`,
    footer: "Answer in the thread below! • a new question every day",
  });
  const ping = isId(roleId);
  return { content: ping ? `<@&${roleId}>` : undefined, embeds: [e], allowedMentions: ping ? { roles: [roleId] } : { parse: [] } };
}

export function createQotd(rt) {
  let running = false;

  /** Posts now. -> { ok, number, question } or { ok: false, reason } */
  async function post({ force = false } = {}) {
    const guild = await rt.guild();
    if (!guild) return { ok: false, reason: "no_guild" };
    const cfg = getConfig(rt.store);
    const channel = await resolveChannel(guild, cfg.qotd.channelId, "qotd");
    if (!channel) return { ok: false, reason: "no_channel" };
    const today = localParts(rt.now(), cfg.qotd.timezone);
    const state = loadQotd(rt.store);
    if (!force && state.lastDate === today.date) return { ok: false, reason: "already_posted" };
    const q = pickQuestion(state, rt.random);
    if (!q) return { ok: false, reason: "no_questions" };
    const number = state.number + 1;
    let msg;
    try {
      msg = await channel.send(qotdPayload(q, number, cfg.qotd.roleId));
    } catch (err) {
      rt.warnOnce(`qotd:${channel.id}`, `[community] can't post the question of the day in #${channel.name}: ${err?.message ?? err}`);
      return { ok: false, reason: "send_failed" };
    }
    const fresh = loadQotd(rt.store); // keep questions added while we were sending
    fresh.used = [...state.used, q.id].slice(-1000);
    fresh.number = number;
    fresh.lastDate = today.date;
    await saveQotd(rt.store, fresh);
    try {
      await msg.startThread?.({ name: `QOTD #${number} answers`, autoArchiveDuration: 1440, reason: "Question of the day" });
    } catch {
      // threads are a bonus; answers can go in the channel
    }
    return { ok: true, number, question: q.text };
  }

  /** Called every minute: posts when the hour has come and today's question isn't out yet. */
  async function check() {
    if (running) return null;
    running = true;
    try {
      const cfg = getConfig(rt.store);
      const now = localParts(rt.now(), cfg.qotd.timezone);
      if (now.hour < Number(cfg.qotd.hour)) return null;
      if (loadQotd(rt.store).lastDate === now.date) return null;
      return await post();
    } catch (err) {
      rt.log.warn(`[community] QOTD check failed: ${err?.stack ?? err}`);
      return null;
    } finally {
      running = false;
    }
  }

  return { check, post };
}

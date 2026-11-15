// Reads the CONTENT agent's messages (content/server-content.json) and turns a section into Discord message
// payloads. Rules from that file's meta.notes: only sections with "auto": true are posted by the setup script;
// "{#channel-name}" becomes a channel mention; "{name}" placeholders come from meta.placeholders.<name>.value
// (or CONTENT_IP / CONTENT_PORT / CONTENT_GAMERTAG in .env); a field with "requires": "x" is dropped when x is
// empty; a message that still contains the edit marker or an unfilled placeholder is never posted.
import fs from 'node:fs';
import { looseName, normName } from './names.js';

const SKIP_KEYS = new Set(['version', 'meta', 'channels', 'onboarding']);
const ENV_PLACEHOLDERS = { ip: 'CONTENT_IP', port: 'CONTENT_PORT', gamertag: 'CONTENT_GAMERTAG' };
const DEFAULT_COLOR = 0xf5b301;
export const LIMITS = Object.freeze({ title: 256, description: 4096, fields: 25, fieldName: 256, fieldValue: 1024, footer: 2048, total: 6000, embeds: 10, content: 2000 });

/** -> { ok, file, error?, sections: [{ key, channel, auto, content, embeds, pin }], placeholders, editMarker } */
export function loadContent(file, { env = process.env } = {}) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { ok: false, file, error: err.code === 'ENOENT' ? 'file not found' : err.message, sections: [], placeholders: {}, editMarker: '{edit me}' };
  }
  try {
    return parseContent(JSON.parse(text), { env, file });
  } catch (err) {
    return { ok: false, file, error: `not valid JSON (${err.message})`, sections: [], placeholders: {}, editMarker: '{edit me}' };
  }
}

export function parseContent(data, { env = {}, file = null } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('the content file must be a JSON object');
  const meta = data.meta && typeof data.meta === 'object' ? data.meta : {};
  const editMarker = typeof meta.editMarker === 'string' && meta.editMarker ? meta.editMarker : '{edit me}';
  const placeholders = {};
  for (const [name, def] of Object.entries(meta.placeholders ?? {})) {
    const raw = def && typeof def === 'object' && def.value != null ? def.value : env[ENV_PLACEHOLDERS[name]];
    const max = Number(def?.max) > 0 ? Number(def.max) : 2000;
    if (raw != null && String(raw).trim()) placeholders[name] = String(raw).trim().slice(0, max);
  }
  const sections = [];
  const visit = (key, node, depth) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    if (typeof node.channel === 'string' && (Array.isArray(node.embeds) || typeof node.content === 'string')) {
      sections.push({
        key,
        channel: node.channel,
        auto: node.auto === true,
        content: typeof node.content === 'string' ? node.content : null,
        embeds: Array.isArray(node.embeds) ? node.embeds : [],
        pin: node.pin === true,
      });
      return;
    }
    if (depth < 1) for (const [k, v] of Object.entries(node)) visit(`${key}.${k}`, v, depth + 1);
  };
  for (const [k, v] of Object.entries(data)) if (!SKIP_KEYS.has(k)) visit(k, v, 0);
  return { ok: true, file, sections, placeholders, editMarker };
}

/** Channel id for a content channel name: exact name (case and U+FE0F ignored) first, then the loose name. */
export function findChannelId(channels, name) {
  const text = channels.filter((c) => c.kind !== 'category');
  const exact = text.find((c) => looseName(c.name) === looseName(name));
  if (exact) return exact.id ?? null;
  const k = normName(name);
  return (k && text.find((c) => normName(c.name) === k)?.id) || null;
}

export function parseColor(v) {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffff) return v;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(v ?? '').trim());
  return m ? parseInt(m[1], 16) : DEFAULT_COLOR;
}

const clip = (s, max) => (typeof s === 'string' && s.length > max ? `${s.slice(0, max - 1)}…` : s);
const url = (v) => (typeof v === 'string' && /^https:\/\/\S+$/.test(v) ? v : null);

function embedSize(e) {
  return (e.title?.length ?? 0) + (e.description?.length ?? 0) + (e.footer?.text?.length ?? 0) + (e.author?.name?.length ?? 0) +
    (e.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
}

/** Splits embeds over as many messages as Discord's limits need (10 embeds / 6000 characters per message). */
export function fitMessages(content, embeds) {
  const pieces = [];
  for (const e of embeds) {
    if (embedSize(e) <= LIMITS.total) {
      pieces.push(e);
      continue;
    }
    const { fields = [], ...head } = e; // one huge embed: move fields into follow-up embeds
    let cur = { ...head, fields: [] };
    for (const f of fields) {
      if (embedSize(cur) + f.name.length + f.value.length > LIMITS.total || cur.fields.length >= LIMITS.fields) {
        pieces.push(cur);
        cur = { color: e.color, fields: [] };
      }
      cur.fields.push(f);
    }
    pieces.push(cur);
  }
  const messages = [];
  let cur = { content: content || undefined, embeds: [] };
  let size = 0;
  for (const e of pieces) {
    const s = embedSize(e);
    if (cur.embeds.length && (cur.embeds.length >= LIMITS.embeds || size + s > LIMITS.total)) {
      messages.push(cur);
      cur = { embeds: [] };
      size = 0;
    }
    cur.embeds.push(e);
    size += s;
  }
  if (cur.embeds.length || cur.content) messages.push(cur);
  return messages;
}

/**
 * Renders one section. resolveChannel(name) -> id | null. -> { messages: [{ content?, embeds }], problems: [] }.
 * problems lists what the owner must fill in first; a section with problems must not be posted.
 */
export function renderSection(section, content, resolveChannel) {
  const problems = new Set();
  const ph = content.placeholders ?? {};
  const fill = (text) => {
    if (typeof text !== 'string') return undefined;
    let t = text.replace(/\{#([^{}]+)\}/g, (_, name) => {
      const id = resolveChannel(name);
      return id ? `<#${id}>` : `#${name}`;
    });
    if (content.editMarker && t.includes(content.editMarker)) problems.add(`replace "${content.editMarker}"`);
    t = t.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (m, name) => {
      if (ph[name]) return ph[name];
      problems.add(`fill {${name}}`);
      return m;
    });
    return t;
  };
  const embeds = [];
  for (const raw of section.embeds ?? []) {
    if (!raw || typeof raw !== 'object') continue;
    const e = { color: parseColor(raw.color) };
    const title = fill(raw.title);
    const description = fill(raw.description);
    if (title) e.title = clip(title, LIMITS.title);
    if (description) e.description = clip(description, LIMITS.description);
    const fields = (Array.isArray(raw.fields) ? raw.fields : [])
      .filter((f) => f && typeof f === 'object' && !(typeof f.requires === 'string' && !ph[f.requires]))
      .slice(0, LIMITS.fields)
      .map((f) => ({ name: clip(fill(f.name) || '​', LIMITS.fieldName), value: clip(fill(f.value) || '​', LIMITS.fieldValue), inline: f.inline === true }));
    if (fields.length) e.fields = fields;
    const footer = typeof raw.footer === 'string' ? raw.footer : raw.footer?.text;
    if (footer) e.footer = { text: clip(fill(footer), LIMITS.footer) };
    for (const key of ['thumbnail', 'image']) {
      const v = typeof raw[key] === 'string' ? raw[key] : raw[key]?.url;
      if (!v) continue;
      const u = url(fill(v));
      if (u) e[key] = { url: u };
    }
    if (url(raw.url)) e.url = raw.url;
    embeds.push(e);
  }
  const text = section.content ? clip(fill(section.content), LIMITS.content) : undefined;
  return { messages: fitMessages(text, embeds), problems: [...problems] };
}

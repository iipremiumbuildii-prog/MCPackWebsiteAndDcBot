// Bridge protocol shapes (see DISCORD_CONTRACT.md). Strict validators for everything that crosses the wire:
// commands the bot queues for the game (normalizeCommand) and events/envelopes the game sends (validate*).
// Validators return fresh objects that contain ONLY known fields, so nothing unexpected is ever forwarded.
import { invData } from './invdata.js';

export const LIMITS = Object.freeze({
  commandsPerSync: 25,
  eventsPerSync: 200,
  acksPerSync: 500,
  commandChars: 1900, // one script-event message is <= 2000 chars; keep headroom for the link pack's wrapper
});

export const COMMAND_TYPES = Object.freeze([
  'link.result', 'give.item', 'give.money', 'give.rank', 'give.package',
  'mod.ban', 'mod.unban', 'mod.kick', 'console', 'chat', 'unlink', 'packages.list',
  'code.create', 'code.revoke',
  'inv.see', // /invsee: the game answers with an inv.data event (invdata.js), then the cmd.result
]);
// `unlink` as an EVENT is an extension: the game reports a player unlinking from the in-game menu.
export const EVENT_TYPES = Object.freeze([
  'link.request', 'cmd.result', 'chat', 'join', 'leave', 'ban', 'unban', 'status', 'packages', 'unlink',
  'code.redeemed', 'code.revoked', // code.revoked: an admin revoked a code in game (Discord Link > Codes)
  'inv.data', // a player's inventory, the answer to inv.see
]);

// Redeem codes (/generate, GENERATE_CODES_SPEC.md): SG-XXXX-XXXX from an alphabet without 0/O/1/I/L.
export const REDEEM_CODE_RE = /^SG-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;
export const REDEEM_LIMITS = Object.freeze({ rewards: 10, money: 1_000_000_000, items: 6400, keys: 1000, uses: 100, note: 100 });
// The kinds the game's codes accept (BP/scripts/discord/protocol.js codeReward). /generate sends a paid class
// or a donator tier as the package reward of its donation package (class_<id>, donator_N); classunlock (a paid
// class's unlock on its own) is accepted for the game's sake but /generate never sends it.
export const REWARD_KINDS = Object.freeze(['money', 'rank', 'item', 'key', 'package', 'classunlock']);
export const RESULT_STATUSES = Object.freeze(['done', 'queued', 'delivered', 'failed']);

export class ProtocolError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProtocolError';
    this.code = 'INVALID';
  }
}

const fail = (msg) => {
  throw new ProtocolError(msg);
};

// Control characters, zero-width / bidi overrides, line/paragraph separators and the BOM.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

/** Plain text: colour codes and control characters removed, whitespace collapsed, trimmed, capped. */
export function cleanText(value, max) {
  return String(value)
    .replace(/§./gs, '')
    .replace(/§/g, '')
    .replace(INVISIBLE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function text(value, field, min, max) {
  if (typeof value !== 'string') fail(`${field} must be a string`);
  const t = cleanText(value, max);
  if (t.length < min) fail(min > 0 && !t ? `${field} is empty` : `${field} is too short`);
  return t;
}

function optText(obj, key, max, field = key) {
  return obj[key] == null || obj[key] === '' ? {} : { [key]: text(obj[key], field, 0, max) };
}

function int(value, field, min, max) {
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) value = Number(value);
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`${field} must be a whole number from ${min} to ${max}`);
  return value;
}

function bool(value, field) {
  if (typeof value !== 'boolean') fail(`${field} must be true or false`);
  return value;
}

const PLAYER_ID = /^[A-Za-z0-9:._-]{1,64}$/;
function playerId(value, field = 'playerId') {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  if (typeof value !== 'string' || !PLAYER_ID.test(value)) fail(`${field} must be 1-64 letters, digits or :._-`);
  return value;
}

/** Minecraft name: 1-32 printable characters, no colour codes. */
export function playerName(value, field = 'name') {
  return text(value, field, 1, 32);
}

function target(value) {
  if (typeof value === 'string') return { name: playerName(value, 'target.name') };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('target must be { playerId?, name }');
  const out = { name: playerName(value.name, 'target.name') };
  if (value.playerId != null && value.playerId !== '') out.playerId = playerId(value.playerId, 'target.playerId');
  return out;
}

function itemId(value) {
  if (typeof value !== 'string') fail('item must be a string like minecraft:diamond');
  let id = value.trim().toLowerCase();
  if (!id.includes(':')) id = `minecraft:${id}`;
  if (id.length > 100 || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id)) fail(`item "${value.slice(0, 40)}" is not a valid item id`);
  return id;
}

function lore(value) {
  const lines = typeof value === 'string' ? value.split(/\r?\n|\|/) : value;
  if (!Array.isArray(lines) || lines.length > 10) fail('lore must be up to 10 lines');
  return lines.map((l, i) => text(l, `lore[${i}]`, 0, 100));
}

function byField(value) {
  if (value && typeof value === 'object') value = value.tag ?? value.username ?? value.id;
  if (value == null || value === '') return 'bot';
  return text(String(value), 'by', 1, 64);
}

const COMMAND_FIELDS = {
  'link.result': (c) => ({
    code: text(c.code, 'code', 1, 16),
    playerId: playerId(c.playerId),
    ok: bool(c.ok, 'ok'),
    ...optText(c, 'discordTag', 64),
    ...optText(c, 'error', 200),
  }),
  'give.item': (c) => ({
    target: target(c.target),
    item: itemId(c.item),
    amount: int(c.amount ?? 1, 'amount', 1, 6400),
    ...optText(c, 'name', 64),
    ...(c.lore == null ? {} : { lore: lore(c.lore) }),
  }),
  'give.money': (c) => ({ target: target(c.target), amount: int(c.amount, 'amount', 1, 1e12) }),
  'give.rank': (c) => ({ target: target(c.target), rank: text(c.rank, 'rank', 1, 32) }),
  'give.package': (c) => ({ target: target(c.target), package: text(c.package, 'package', 1, 64) }),
  'mod.ban': (c) => ({
    target: target(c.target),
    seconds: int(c.seconds ?? 0, 'seconds', 0, 315_360_000),
    reason: c.reason == null ? '' : text(c.reason, 'reason', 0, 200),
  }),
  'mod.unban': (c) => ({ target: target(c.target) }),
  'mod.kick': (c) => ({ target: target(c.target), reason: c.reason == null ? '' : text(c.reason, 'reason', 0, 200) }),
  console: (c) => {
    if (typeof c.command !== 'string') fail('command must be a string');
    if (/[\u0000-\u001f\u007f]/.test(c.command)) fail('command must be one line');
    const command = c.command.trim().replace(/^\/+/, '');
    if (!command || command.length > 500) fail('command must be 1-500 characters');
    return { command };
  },
  chat: (c) => ({ author: text(c.author, 'author', 1, 32), text: text(c.text, 'text', 1, 256) }),
  unlink: (c) => ({ playerId: playerId(c.playerId) }),
  'packages.list': () => ({}),
  'code.create': (c) => {
    const out = {
      code: redeemCode(c.code),
      rewards: rewards(c.rewards),
      uses: int(c.uses ?? 1, 'uses', 1, REDEEM_LIMITS.uses),
      expiresAt: int(c.expiresAt, 'expiresAt', 1, 8_640_000_000_000_000),
    };
    if (c.forPlayer != null) out.forPlayer = target(c.forPlayer);
    return { ...out, ...optText(c, 'note', REDEEM_LIMITS.note) };
  },
  'code.revoke': (c) => ({ code: redeemCode(c.code) }),
  'inv.see': (c) => ({ target: target(c.target) }),
};

function redeemCode(value) {
  if (typeof value !== 'string' || !REDEEM_CODE_RE.test(value)) fail('code must look like SG-XXXX-XXXX');
  return value;
}

const REWARD_FIELDS = {
  money: (r) => ({ amount: int(r.amount, 'money amount', 1, REDEEM_LIMITS.money) }),
  rank: (r) => ({ rank: text(r.rank, 'rank', 1, 32) }),
  item: (r) => ({ item: itemId(r.item), amount: int(r.amount ?? 1, 'item amount', 1, REDEEM_LIMITS.items) }),
  key: (r) => ({ crate: text(r.crate, 'crate', 1, 32), amount: int(r.amount ?? 1, 'key amount', 1, REDEEM_LIMITS.keys) }),
  package: (r) => ({ package: text(r.package, 'package', 1, 64) }),
  classunlock: (r) => ({ class: classId(r.class) }),
};

/** A class id as the game writes it ("hollowborn"); the game checks it is a paid class. */
function classId(value) {
  const id = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[a-z0-9_]{1,24}$/.test(id)) fail('class must be a class id like hollowborn');
  return id;
}

function rewards(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > REDEEM_LIMITS.rewards) {
    fail(`rewards must be a list of 1-${REDEEM_LIMITS.rewards} rewards`);
  }
  return list.map((r, i) => {
    if (!r || typeof r !== 'object' || !REWARD_FIELDS[r.kind]) fail(`rewards[${i}] must have kind ${REWARD_KINDS.join(' | ')}`);
    return { kind: r.kind, ...REWARD_FIELDS[r.kind](r) };
  });
}

/**
 * Build a clean command from caller input: { id, type, by, at, ...validated fields }. Throws ProtocolError.
 * `meta.id` / `meta.at` are assigned by the queue.
 */
export function normalizeCommand(input, meta) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('command must be an object');
  const build = COMMAND_FIELDS[input.type];
  if (!build) fail(`unknown command type "${String(input.type).slice(0, 40)}"`);
  const cmd = { id: meta.id, type: input.type, by: byField(input.by), at: meta.at, ...build(input) };
  if (JSON.stringify(cmd).length > LIMITS.commandChars) fail(`command is too long (max ${LIMITS.commandChars} characters as JSON)`);
  return cmd;
}

const EVENT_FIELDS = {
  'link.request': (e) => ({
    code: text(e.code, 'code', 1, 16).toUpperCase().replace(/[\s-]/g, ''),
    playerId: playerId(e.playerId),
    name: playerName(e.name),
  }),
  'cmd.result': (e) => {
    if (!RESULT_STATUSES.includes(e.status)) fail(`status must be one of ${RESULT_STATUSES.join(', ')}`);
    return {
      cmdId: text(e.cmdId, 'cmdId', 1, 64),
      ok: bool(e.ok, 'ok'),
      status: e.status,
      detail: e.detail == null ? '' : text(e.detail, 'detail', 0, 500),
    };
  },
  chat: (e) => ({ name: playerName(e.name), text: text(e.text, 'text', 1, 512) }),
  // quiet: true = keep the bot's names current but post nothing (join/leave logging off, or a vanished player).
  join: (e) => ({ name: playerName(e.name), playerId: playerId(e.playerId), ...quiet(e) }),
  leave: (e) => ({ name: playerName(e.name), playerId: playerId(e.playerId), ...quiet(e) }),
  ban: (e) => modEvent(e),
  unban: (e) => modEvent(e),
  status: (e) => {
    if (!Array.isArray(e.online) || e.online.length > 1000) fail('online must be a list of up to 1000 names');
    const out = { online: e.online.map((n, i) => playerName(n, `online[${i}]`)) };
    if (e.max != null) out.max = int(e.max, 'max', 0, 100000);
    if (e.tps != null) {
      if (typeof e.tps !== 'number' || !Number.isFinite(e.tps) || e.tps < 0 || e.tps > 1000) fail('tps must be a number');
      out.tps = Math.round(e.tps * 10) / 10;
    }
    return out;
  },
  packages: (e) => {
    if (!Array.isArray(e.list) || e.list.length > 200) fail('list must be up to 200 packages');
    return {
      list: e.list.map((p, i) => {
        if (!p || typeof p !== 'object') fail(`list[${i}] must be an object`);
        return {
          id: text(p.id, `list[${i}].id`, 1, 64),
          name: text(p.name ?? p.id, `list[${i}].name`, 1, 64),
          about: p.about == null ? '' : text(p.about, `list[${i}].about`, 0, 200),
        };
      }),
    };
  },
  unlink: (e) => ({ playerId: playerId(e.playerId), ...(e.name == null ? {} : { name: playerName(e.name) }) }),
  'code.redeemed': (e) => ({
    code: redeemCode(typeof e.code === 'string' ? e.code.trim().toUpperCase() : e.code),
    playerId: playerId(e.playerId),
    name: playerName(e.name),
    usesLeft: int(e.usesLeft ?? 0, 'usesLeft', 0, REDEEM_LIMITS.uses),
  }),
  'code.revoked': (e) => ({
    code: redeemCode(typeof e.code === 'string' ? e.code.trim().toUpperCase() : e.code),
    by: e.by == null || e.by === '' ? 'an admin' : text(e.by, 'by', 1, 64),
  }),
  'inv.data': (e) => invData(e, { text, int, fail, playerName, playerId }),
};

function quiet(e) {
  if (e.quiet == null || e.quiet === false) return {};
  return { quiet: bool(e.quiet, 'quiet') };
}

function modEvent(e) {
  const out = { name: playerName(e.name) };
  if (e.playerId != null && e.playerId !== '') out.playerId = playerId(e.playerId);
  Object.assign(out, optText(e, 'by', 64), optText(e, 'reason', 200));
  if (e.seconds != null) out.seconds = int(e.seconds, 'seconds', 0, 315_360_000);
  return out;
}

/** Validate one game event. Returns a clean copy; throws ProtocolError. A missing `at` becomes `receivedAt`. */
export function validateEvent(raw, receivedAt) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('event must be an object');
  if (!EVENT_TYPES.includes(raw.type)) fail(`unknown event type "${String(raw.type).slice(0, 40)}"`);
  let id = raw.id;
  if (typeof id === 'number' && Number.isSafeInteger(id)) id = String(id);
  if (typeof id !== 'string' || !/^[A-Za-z0-9:._-]{1,64}$/.test(id)) fail('event id must be 1-64 letters, digits or :._-');
  let at = receivedAt;
  if (raw.at != null) {
    if (typeof raw.at !== 'number' || !Number.isFinite(raw.at) || raw.at < 0) fail('event at must be a unix time in ms');
    at = Math.floor(raw.at);
  }
  return { id, type: raw.type, at, ...EVENT_FIELDS[raw.type](raw) };
}

/** Validate the sync request envelope { server, seq, events, acks }. Events are validated one by one later. */
export function validateEnvelope(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('body must be a JSON object');
  if (typeof body.server !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(body.server)) fail('server must be 1-32 letters, digits, _ or -');
  if (!Number.isSafeInteger(body.seq) || body.seq < 0) fail('seq must be a whole number >= 0');
  const events = body.events ?? [];
  if (!Array.isArray(events)) fail('events must be a list');
  if (events.length > LIMITS.eventsPerSync) fail(`too many events (max ${LIMITS.eventsPerSync} per sync)`);
  const acks = body.acks ?? [];
  if (!Array.isArray(acks)) fail('acks must be a list');
  if (acks.length > LIMITS.acksPerSync) fail(`too many acks (max ${LIMITS.acksPerSync} per sync)`);
  for (const a of acks) {
    if (typeof a !== 'string' || a.length < 1 || a.length > 64) fail('every ack must be a command id string');
  }
  return { server: body.server, seq: body.seq, events, acks };
}

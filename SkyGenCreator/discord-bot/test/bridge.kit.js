// Shared helpers for the bridge/store tests (no tests in here). Everything runs on 127.0.0.1 with an ephemeral
// port, a temp data folder and an injectable clock - no network, no Discord.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newNonce, replySignature, signRequest } from '../src/bridge/auth.js';
import { startBridge } from '../src/bridge/server.js';
import { createLogger } from '../src/logger.js';
import { openStore } from '../src/store/index.js';

/** Test-only shared secret (not used anywhere real). */
export const SECRET = 'test-only-bridge-secret-0123456789abcdef';
export const DISCORD_A = '100000000000000001';
export const DISCORD_B = '100000000000000002';

export function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sgbot-test-'));
}

export function rmDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

/** A controllable clock: now(), now.advance(ms). */
export function makeClock(start = 1_800_000_000_000) {
  let t = start;
  const now = () => t;
  now.advance = (ms) => (t += ms);
  return now;
}

export function captureLog() {
  const lines = [];
  const log = createLogger({ level: 'debug', sink: (_, line) => lines.push(line) });
  log.lines = lines;
  return log;
}

export function testConfig(over = {}) {
  return {
    port: 0,
    bridgeHost: '127.0.0.1',
    bridgePrefix: '',
    serverId: 'main',
    pollSeconds: 2,
    trustProxy: 0,
    maxBodyBytes: 16 * 1024,
    bridgeSecret: SECRET,
    ...over,
  };
}

/**
 * Start store + bridge on a temp dir. Returns { dir, now, log, store, bridge, url, post, sync, restart, close }.
 * post(bodyOrString, { secret, time, nonce, scheme, headers, path }) -> { status, json, text, headers, signed, nonce }
 *   scheme 2 (default, current link pack) or 1 (old format, refused); `signed` = the reply verifies as a reply
 *   to THIS request.
 * sync({ events, acks, seq }) -> parsed response (asserts nothing).
 */
export async function startKit({ dir = tmpDir(), now = makeClock(), config: over = {}, log = captureLog(), publicSite = null } = {}) {
  const config = testConfig(over);
  const kit = { dir, now, log, config, seq: 0 };

  async function boot() {
    kit.store = openStore(dir, { now, log, serverId: config.serverId });
    kit.bridge = startBridge({ store: kit.store, config, log, now, publicSite });
    const { port } = await kit.bridge.ready;
    kit.url = `http://127.0.0.1:${port}`;
  }

  kit.post = async (body, opts = {}) => {
    const text = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const scheme = opts.scheme ?? 2;
    const nonce = opts.nonce ?? newNonce();
    const signed = signRequest(opts.secret ?? SECRET, opts.signBody ?? text, { time: opts.time ?? now(), nonce, scheme });
    const res = await fetch(`${kit.url}${opts.path ?? `${config.bridgePrefix}/bridge/v1/sync`}`, {
      method: opts.method ?? 'POST',
      headers: { 'content-type': 'application/json', ...(opts.unsigned ? {} : signed), ...(opts.headers ?? {}) },
      body: opts.method === 'GET' ? undefined : text,
    });
    const raw = await res.text();
    let json = null;
    try {
      json = JSON.parse(raw);
    } catch {
      /* not JSON */
    }
    const t = res.headers.get('x-sg-time');
    const n = res.headers.get('x-sg-nonce');
    const s = res.headers.get('x-sg-sig');
    const expected = t && n ? replySignature(SECRET, t, n, nonce, raw) : null;
    const sigOk = Boolean(s && expected === s);
    return { status: res.status, json, text: raw, headers: res.headers, signed: sigOk, nonce };
  };

  kit.sync = async ({ events = [], acks = [], seq, server = config.serverId } = {}) => {
    const res = await kit.post({ server, seq: seq ?? kit.seq++, events, acks });
    if (res.status !== 200) throw new Error(`sync failed: ${res.status} ${res.text}`);
    return res.json;
  };

  /** Like a well-behaved link pack: every sync acks all commands of the previous response. */
  kit.unacked = [];
  kit.pump = async (opts = {}) => {
    const res = await kit.sync({ ...opts, acks: [...(opts.acks ?? []), ...kit.unacked] });
    kit.unacked = res.commands.map((c) => c.id);
    return res;
  };

  /** Flush pending listener calls (the bridge fires events on setImmediate after responding). */
  kit.settle = () => new Promise((r) => setImmediate(() => setImmediate(r)));

  kit.restart = async () => {
    await kit.bridge.close();
    kit.store.close();
    await boot();
  };

  kit.close = async () => {
    await kit.bridge.close();
    kit.store.close();
    rmDir(dir);
  };

  await boot();
  return kit;
}

let eventSeq = 0;
/** Build a game event with a unique id. */
export function ev(type, fields = {}, at = Date.now()) {
  eventSeq += 1;
  return { id: `e${eventSeq}`, type, at, ...fields };
}

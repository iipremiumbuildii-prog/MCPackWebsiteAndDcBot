// The bridge HTTP endpoint the Bedrock server's link pack polls: POST {prefix}/bridge/v1/sync.
// Order of checks: route -> HMAC headers present + time window -> body size cap -> signature -> nonce replay
// -> strict JSON + envelope validation -> sync. Only requests that FAIL authentication are rate limited and
// counted towards the per-address block, so a correctly signed request always gets through (a shared egress
// IP can't lock the real server out). Only 200 replies to authenticated requests are signed (scheme 2 binds
// the reply to the request nonce, see auth.js); every reply body is ASCII-only JSON.
//
// startBridge({ store, config, log, now?, publicSite? }) -> bridge (EventEmitter)
//   publicSite (optional, from public.js createPublicSite): the website's read-only GET endpoint; null = off.
//   events: link.request, linked, link.failed, unlink (+ discordId when a link was removed), cmd.result (ev, record),
//           chat, join, leave, ban, unban, status, packages, connected, disconnected
//   bridge.status()   -> { connected, lastSyncMs, agoMs, online, max, tps, statusAt, serverId, lastSeq, waiting }
//   bridge.send(cmd, opts?) -> queued command (store.queue.enqueue for this server; throws ProtocolError if invalid)
//   bridge.packages() -> { list, at }   bridge.ready -> Promise<{ host, port }>   bridge.close() -> Promise
import { EventEmitter } from 'node:events';
import http from 'node:http';
import { silentLogger } from '../logger.js';
import { asciiJson, newNonce, readAuthHeaders, signReply, verifyRequest } from './auth.js';
import { validateEnvelope } from './protocol.js';
import { createJail, createRateLimiter, resolveClientIp } from './ratelimit.js';
import { createSync } from './sync.js';

const AUTH_HINTS = {
  headers: 'missing or malformed X-SG-Time / X-SG-Nonce / X-SG-Sig headers',
  signature: 'bad signature - BRIDGE_SECRET here and "bridge_secret" in the BDS variables.json must be identical',
  replay: 'a replayed request (nonce already used)',
  old_scheme: 'the link pack on the Bedrock server is an old build (signature scheme 1) - install the current SkyGenDiscordLink.mcpack',
};
const BLOCKED_HINT = 'blocked for a few minutes after repeated rejected requests - check bridge_secret and the server clock';
const decoder = new TextDecoder('utf-8', { fatal: true });
const LOOPBACK_HOST = /^(127\.|::1$|localhost$|\[::1\]$)/i;

export function startBridge({ store, config, log = silentLogger, now = Date.now, publicSite = null }) {
  if (!store || !config) throw new TypeError('startBridge needs { store, config }');
  const secret = config.bridgeSecret;
  if (typeof secret !== 'string' || secret.length < 32) throw new TypeError('startBridge: config.bridgeSecret is missing or too short');
  const serverId = config.serverId ?? 'main';
  const pollSeconds = config.pollSeconds ?? 2;
  const syncPath = `${config.bridgePrefix ?? ''}/bridge/v1/sync`;
  const maxBody = config.maxBodyBytes ?? 128 * 1024;
  const disconnectMs = Math.max(15_000, pollSeconds * 6000);

  const bridge = new EventEmitter();
  const state = {
    connected: false,
    lastSyncAt: null,
    lastSeq: null,
    online: [],
    max: null,
    tps: null,
    statusAt: null,
    packages: store.settings.get('bridge.packages', { list: [], at: null }),
  };
  const sync = createSync({ store, config: { ...config, pollSeconds }, log, state, now });
  const limiter = createRateLimiter({ capacity: 60, perSecond: 2, now });
  const jail = createJail({ maxFailures: 10, windowMs: 10 * 60_000, jailMs: 5 * 60_000, now });
  let proxyWarned = false;
  let directWarned = false;

  /** Call every listener on its own so one failing (or rejecting) listener can't break the others. */
  function fire(name, ...args) {
    for (const fn of bridge.listeners(name)) {
      try {
        const r = fn.apply(bridge, args);
        if (r && typeof r.catch === 'function') r.catch((err) => log.error(`a "${name}" listener failed:`, err));
      } catch (err) {
        log.error(`a "${name}" listener failed:`, err);
      }
    }
  }
  const fireAll = (emits) => {
    for (const [name, ...args] of emits) fire(name, ...args);
  };

  function clientIp(req) {
    const remote = req.socket.remoteAddress ?? 'unknown';
    const xff = req.headers['x-forwarded-for'];
    if (!config.trustProxy) {
      if (xff && !proxyWarned && /^(::1|127\.|::ffff:127\.)/.test(remote)) {
        proxyWarned = true;
        log.warn('requests arrive through a proxy: set BRIDGE_TRUST_PROXY=1 so rate limits apply to the real address');
      }
      return remote;
    }
    const { ip, ignoredHeader } = resolveClientIp(remote, xff, config.trustProxy);
    if (ignoredHeader && !directWarned) {
      directWarned = true;
      log.warn(
        `bridge: ignored X-Forwarded-For from ${remote} - BRIDGE_TRUST_PROXY only trusts a proxy on this machine or a private network. ` +
          'If that address is not your proxy, the bridge port is reachable from the internet: use BRIDGE_HOST=127.0.0.1 (pm2) or publish only 127.0.0.1:PORT (Docker).',
      );
    }
    return ip;
  }

  /** opts.sign = { nonce, requestNonce } signs the reply (only for 200s to authenticated requests). */
  function send(res, status, obj, { sign = null, headers = {} } = {}) {
    if (res.headersSent) return;
    const body = asciiJson(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(sign ? signReply(secret, body, { time: now(), ...sign }) : {}),
      ...headers,
    });
    res.end(body);
  }

  /** Answer, then drop the connection (the rest of the body is not read). */
  function sendAndClose(req, res, status, obj, headers = {}) {
    send(res, status, obj, { headers: { ...headers, Connection: 'close' } });
    res.on('finish', () => req.destroy());
  }

  /** -> Buffer, null (over the size cap) or undefined (client disconnected). */
  function readBody(req) {
    return new Promise((resolve) => {
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBody) return resolve(null);
      const chunks = [];
      let size = 0;
      let done = false;
      req.on('data', (chunk) => {
        if (done) return;
        size += chunk.length;
        if (size > maxBody) {
          done = true;
          resolve(null);
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (!done) {
          done = true;
          resolve(Buffer.concat(chunks));
        }
      });
      const abort = () => {
        if (!done) {
          done = true;
          resolve(undefined); // the client went away mid-body: nothing to answer
        }
      };
      req.on('error', abort);
      req.on('close', abort);
    });
  }

  /** The link pack retries every few seconds: repeat the same warning at most once a minute. */
  const lastWarned = new Map();
  function warnThrottled(key, message) {
    const t = now();
    if (t - (lastWarned.get(key) ?? -Infinity) < 60_000) return;
    if (lastWarned.size > 1000) lastWarned.clear();
    lastWarned.set(key, t);
    log.warn(message);
  }

  const skewHint = (auth) =>
    auth.reason === 'skew' ? `: clocks differ by ${Math.round(auth.skewMs / 1000)} s (max 60) - sync the clock on the BDS host or this machine (NTP)` : '';

  /**
   * An unauthenticated request: refuse it with 429 when the address is blocked or over its rate limit.
   * Returns true when it answered. Correctly signed requests never come here.
   */
  function limited(req, res, ip, { close = false } = {}) {
    const jailedFor = jail.jailedFor(ip);
    const waitMs = jailedFor || limiter.take(ip);
    if (!waitMs) return false;
    const body = jailedFor ? { error: 'rate_limited', message: BLOCKED_HINT } : { error: 'rate_limited' };
    const headers = { 'Retry-After': String(Math.ceil(waitMs / 1000)) };
    if (close) sendAndClose(req, res, 429, body, headers);
    else send(res, 429, body, { headers });
    return true;
  }

  function authFailed(req, res, ip, reason, extra = '') {
    if (limited(req, res, ip)) return;
    const { justJailed, jailed } = jail.fail(ip);
    if (justJailed) log.warn(`bridge: ${ip} is blocked for 5 minutes after 10 failed attempts (last: ${reason}${extra}) - correctly signed requests still get through`);
    else if (!jailed) log.warn(`bridge: rejected a request from ${ip}: ${AUTH_HINTS[reason] ?? reason}${extra}`);
    send(res, 401, { error: 'unauthorized', reason });
  }

  async function handleSync(req, res, ip) {
    const pre = readAuthHeaders(req.headers, { now: now() });
    if (!pre.ok) {
      req.resume();
      return authFailed(req, res, ip, pre.reason, skewHint(pre));
    }
    const raw = await readBody(req);
    if (raw === undefined) return;
    if (raw === null) {
      if (limited(req, res, ip, { close: true })) return;
      warnThrottled(`413:${ip}`, `bridge: ${ip} sent a body over ${maxBody} bytes (raise BRIDGE_MAX_BODY_KB if this is your server)`);
      return sendAndClose(req, res, 413, { error: 'too_large', max: maxBody });
    }
    const auth = verifyRequest(req.headers, raw, { secret, now: now() });
    if (!auth.ok) return authFailed(req, res, ip, auth.reason, skewHint(auth));

    let result;
    try {
      result = store.transaction(() => {
        if (!store.seen.nonce(auth.nonce)) return { replay: true };
        let body;
        try {
          body = JSON.parse(decoder.decode(raw));
        } catch {
          return { status: 400, body: { error: 'bad_json', message: 'body is not valid UTF-8 JSON' } };
        }
        let envelope;
        try {
          envelope = validateEnvelope(body);
        } catch (err) {
          return { status: 400, body: { error: 'bad_request', message: err.message } };
        }
        if (envelope.server !== serverId) {
          return {
            status: 400,
            body: { error: 'unknown_server', message: `this bot expects server_id "${serverId}"` },
            hint: `the BDS says server_id "${envelope.server}" but this bot is SERVER_ID "${serverId}" - make them match`,
          };
        }
        const out = sync.handle(envelope);
        const response = { commands: out.commands, pollSeconds };
        const extraConfig = store.settings.get('bridge.config', null);
        if (extraConfig && typeof extraConfig === 'object') response.config = extraConfig;
        // Our own reply nonce is marked as used, so this reply can never be replayed to us as a request.
        const replyNonce = newNonce();
        store.seen.nonce(replyNonce);
        return { status: 200, body: response, emits: out.emits, sign: { nonce: replyNonce, requestNonce: auth.rawNonce } };
      });
    } catch (err) {
      log.error('bridge: sync failed:', err);
      return send(res, 500, { error: 'internal' });
    }
    if (result.replay) return authFailed(req, res, ip, 'replay');
    if (result.status === 400) warnThrottled(`400:${ip}:${result.body.error}`, `bridge: refused a sync from ${ip}: ${result.hint ?? result.body.message}`);
    send(res, result.status, result.body, { sign: result.sign });
    if (result.emits?.length) setImmediate(() => fireAll(result.emits));
  }

  async function onRequest(req, res) {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      req.resume();
      return send(res, 200, { ok: true });
    }
    if (publicSite && path === publicSite.path) {
      try {
        return publicSite.handle(req, res, { ip: clientIp(req), status: bridge.status, send });
      } catch (err) {
        log.error('bridge: the website endpoint failed:', err);
        return send(res, 500, { error: 'internal' });
      }
    }
    if (path !== syncPath) {
      req.resume();
      return send(res, 404, { error: 'not_found' });
    }
    if (req.method !== 'POST') {
      req.resume();
      return send(res, 405, { error: 'method_not_allowed' }, { headers: { Allow: 'POST' } });
    }
    const ip = clientIp(req);
    try {
      await handleSync(req, res, ip);
    } catch (err) {
      log.error('bridge: request failed:', err);
      send(res, 500, { error: 'internal' });
    }
  }

  const server = http.createServer({ maxHeaderSize: 16 * 1024 }, (req, res) => {
    onRequest(req, res).catch((err) => log.error('bridge: unexpected error:', err));
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 50;
  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    else socket.destroy();
  });

  /** Housekeeping every 5 s: connection timeout, command expiry, limiter cleanup. */
  function tick() {
    try {
      limiter.sweep();
      jail.sweep();
      publicSite?.sweep();
      const emits = store.closed ? [] : store.transaction(() => sync.sweep());
      if (state.connected && now() - state.lastSyncAt > disconnectMs) {
        state.connected = false;
        emits.push(['disconnected', { serverId, lastSyncMs: state.lastSyncAt }]);
        log.warn(`Minecraft server "${serverId}" stopped syncing (last contact ${Math.round((now() - state.lastSyncAt) / 1000)} s ago)`);
      }
      fireAll(emits);
    } catch (err) {
      log.error('bridge: watchdog failed:', err);
    }
  }
  const watchdog = setInterval(tick, 5000);
  watchdog.unref();

  const host = config.bridgeHost ?? '0.0.0.0';
  bridge.ready = new Promise((resolve, reject) => {
    const onError = (err) => {
      const hint = err.code === 'EADDRINUSE' ? ` - port ${config.port} is already in use; change PORT in .env` : '';
      reject(new Error(`the bridge could not listen on ${host}:${config.port}${hint} (${err.message})`));
    };
    server.once('error', onError);
    server.listen(config.port ?? 8787, host, () => {
      server.off('error', onError);
      server.on('error', (err) => log.error('bridge: server error:', err));
      const addr = server.address();
      log.info(`bridge listening on ${host}:${addr.port}${syncPath}`);
      if (config.inContainer && LOOPBACK_HOST.test(host)) {
        log.warn(
          `BRIDGE_HOST=${host} inside Docker: nothing outside this container (not even "-p" or Caddy on the host) can reach the bridge. ` +
            'Use BRIDGE_HOST=0.0.0.0 and keep it private with "-p 127.0.0.1:8787:8787" (ignore this with --network host).',
        );
      }
      resolve({ host, port: addr.port });
    });
  });
  bridge.ready.catch(() => {}); // the caller awaits it; avoid an unhandled rejection if it does not

  bridge.status = () => ({
    connected: state.connected,
    lastSyncMs: state.lastSyncAt,
    agoMs: state.lastSyncAt == null ? null : now() - state.lastSyncAt,
    online: [...state.online],
    max: state.max,
    tps: state.tps,
    statusAt: state.statusAt,
    serverId,
    lastSeq: state.lastSeq,
    waiting: store.queue.list({ status: ['pending', 'sent'], server: serverId, limit: 500 }).length,
  });
  bridge.send = (cmd, opts = {}) => store.queue.enqueue(cmd, { ...opts, server: serverId });
  bridge.packages = () => structuredClone(state.packages ?? { list: [], at: null });
  bridge.address = () => server.address();
  bridge.tick = tick; // run the 5 s housekeeping now (tests)
  let closing;
  bridge.close = () => {
    closing ??= new Promise((resolve) => {
      clearInterval(watchdog);
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
    return closing;
  };
  return bridge;
}

// The bot's durable store: one JSON file per collection in DATA_DIR (links, codes, queue, settings, seen),
// each written atomically with a .bak of the previous version. Every mutation is on disk before the call
// returns; store.transaction(fn) batches the writes of several mutations into one write per file.
//
// openStore(dataDir, { log?, now?, serverId? }) -> {
//   links:    { byDiscord, byPlayer, byName, set, remove, removeByPlayer, updateName, updateTag, all, count }
//   codes:    { create(discordId, { tag }?) -> code (throws { code: 'RATE', retryAfterMs }), peek, consume, active, revoke }
//   queue:    { enqueue(cmd, { server?, ttlMs? }?) -> cmd, pending(server, max, { resendMs }?), markSent, ack, get,
//               list({ status?, target?, type?, server?, limit? }), cancel, markResult, sweep, stats }
//   settings: { get(key, fallback), set(key, value), delete, all }
//   seen:     { nonce(n) -> isNew, event(key) -> isNew }      (replay protection, used by the bridge)
//   redeem:   { create, attach, discard, get, byCmd, list({ open?, limit? }), setCreateResult, revoke, revokedInGame, unrevoke,
//               applyRedeemed, count }
//             (/generate redeem codes, see redeem.js)
//   transaction(fn), close(), dataDir
// }
import fs from 'node:fs';
import path from 'node:path';
import { silentLogger } from '../logger.js';
import { createCodes } from './codes.js';
import { readJsonDurable, writeJsonAtomic } from './jsonfile.js';
import { createLinks } from './links.js';
import { acquireLock } from './lock.js';
import { createQueue } from './queue.js';
import { createRedeemCodes } from './redeem.js';
import { createSeen } from './seen.js';
import { createSettings } from './settings.js';

export { RateLimitError, normalizeCode, CODE_ALPHABET, CODE_LENGTH, CODE_TTL_MS } from './codes.js';
export { STATUSES, MAX_TRIES } from './queue.js';

export function openStore(dataDir, opts = {}) {
  if (!dataDir || typeof dataDir !== 'string') throw new TypeError('openStore(dataDir) needs a folder path');
  const log = opts.log ?? silentLogger;
  const now = opts.now ?? Date.now;
  const dir = path.resolve(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const lock = acquireLock(dir, log);

  let closed = false;
  let depth = 0;
  const dirty = new Set();

  function fileHandle(name) {
    const file = path.join(dir, `${name}.json`);
    let serializer = () => ({ v: 1 });
    const handle = {
      load: () => readJsonDurable(file, { log }),
      serialize(fn) {
        serializer = fn;
      },
      touch() {
        if (closed) throw new Error('the store is closed');
        if (depth > 0) dirty.add(handle);
        else handle.flush();
      },
      flush() {
        dirty.delete(handle);
        writeJsonAtomic(file, serializer());
      },
    };
    return handle;
  }

  function flushDirty() {
    let firstError;
    for (const handle of [...dirty]) {
      try {
        handle.flush();
      } catch (err) {
        firstError ??= err;
        log.error(`store: write failed: ${err.message}`);
      }
    }
    if (firstError) throw firstError;
  }

  let links, codes, queue, settings, seen, redeem;
  try {
    links = createLinks(fileHandle('links'), { now });
    codes = createCodes(fileHandle('codes'), { now });
    queue = createQueue(fileHandle('queue'), { now, serverId: opts.serverId ?? 'main' });
    settings = createSettings(fileHandle('settings'));
    seen = createSeen(fileHandle('seen'), { now });
    redeem = createRedeemCodes(fileHandle('redeem'), { now });
  } catch (err) {
    lock.release();
    throw err;
  }

  return {
    dataDir: dir,
    links,
    codes,
    queue,
    settings,
    seen,
    redeem,
    /** Run fn synchronously; all writes it causes are flushed once at the end (even if fn throws). */
    transaction(fn) {
      depth++;
      try {
        return fn();
      } finally {
        depth--;
        if (depth === 0 && dirty.size) flushDirty();
      }
    },
    get closed() {
      return closed;
    },
    close() {
      if (closed) return;
      try {
        if (dirty.size) flushDirty();
      } finally {
        closed = true;
        lock.release();
      }
    },
  };
}

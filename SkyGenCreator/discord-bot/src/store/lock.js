// One bot process per data folder: two bots sharing a store would send every command twice.
// The lock file holds { pid, host, at } and its mtime is refreshed every HEARTBEAT_MS while the bot runs.
// A lock is stale (taken over with a warning) when it is unreadable, from another host, our own pid (Docker
// restarts reuse pid 1), a pid that is gone, older than the last boot (after a reboot the old pid may belong to
// an unrelated process), or its heartbeat stopped more than STALE_MS ago.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const HEARTBEAT_MS = 15_000;
export const STALE_MS = 90_000;

function isAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // exists but belongs to another user
  }
}

/** Why an existing lock does not count (a short reason), or null when another live bot really holds it. */
export function staleReason(cur, mtimeMs, { me, now = Date.now(), bootMs = Date.now() - os.uptime() * 1000 } = {}) {
  if (!cur || typeof cur !== 'object') return 'unreadable';
  if (cur.host !== me.host) return `written on ${String(cur.host).slice(0, 60)}`;
  if (cur.pid === me.pid) return 'left by an earlier run with our process id';
  if (!isAlive(cur.pid)) return `pid ${cur.pid} is not running`;
  if (Number.isFinite(mtimeMs) && mtimeMs < bootMs - 5_000) return 'written before this machine last started';
  if (Number.isFinite(mtimeMs) && now - mtimeMs > STALE_MS) return `no heartbeat for ${Math.round((now - mtimeMs) / 1000)} s`;
  return null;
}

/** acquireLock(dir, log?, { heartbeatMs? }) -> { file, release() }; throws when another live bot holds it. */
export function acquireLock(dir, log, { heartbeatMs = HEARTBEAT_MS } = {}) {
  const file = path.join(dir, 'bot.lock');
  const me = { pid: process.pid, host: os.hostname(), at: Date.now() };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      fs.writeFileSync(file, JSON.stringify(me), { flag: 'wx' });
      const beat = setInterval(() => {
        try {
          const t = new Date();
          fs.utimesSync(file, t, t);
        } catch {
          /* the folder went away; release() copes */
        }
      }, heartbeatMs);
      beat.unref();
      return {
        file,
        release() {
          clearInterval(beat);
          try {
            const cur = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (cur.pid === me.pid && cur.at === me.at) fs.rmSync(file, { force: true });
          } catch {
            /* already gone */
          }
        },
      };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      let cur = null;
      let mtimeMs = NaN;
      try {
        mtimeMs = fs.statSync(file).mtimeMs;
        cur = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        /* unreadable lock = stale */
      }
      const why = staleReason(cur, mtimeMs, { me });
      if (!why) {
        throw new Error(
          `Another bot (pid ${cur.pid}) is already using ${dir}. Stop it first - two bots on one data folder would ` +
            `deliver everything twice. If no other bot is running, delete ${file} and start again.`,
        );
      }
      log?.warn(`store: taking over a stale lock (${cur ? `pid ${cur.pid} on ${cur.host}` : 'no owner'}: ${why})`);
      fs.rmSync(file, { force: true });
    }
  }
  throw new Error(`could not create ${file}`);
}

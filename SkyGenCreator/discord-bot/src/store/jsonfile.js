// Durable JSON files: atomic write (tmp + fsync + rename) with the previous version kept as <file>.bak.
// Reading falls back to the backup when the main file is missing or corrupt, and a corrupt file is moved
// aside (never silently overwritten) so nothing is lost without a trace.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Windows can briefly lock a file (antivirus, indexer); retry the few operations that hit that. */
function withRetry(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return fn();
    } catch (err) {
      if (!RETRY_CODES.has(err.code) || attempt >= 6) throw err;
      sleepSync(15 * (attempt + 1));
    }
  }
}

function tryRead(file, validate) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { missing: true };
    return { error: err };
  }
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not a JSON object');
    if (validate) validate(data);
    return { data };
  } catch (err) {
    return { error: err };
  }
}

/** Write `data` as JSON to `file` atomically; the version it replaces becomes `file.bak`. */
export function writeJsonAtomic(file, data) {
  const json = JSON.stringify(data);
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  try {
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, json);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (fs.existsSync(file)) withRetry(() => fs.copyFileSync(file, `${file}.bak`));
    withRetry(() => fs.renameSync(tmp, file));
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  try {
    // Make the rename itself durable (POSIX). Windows cannot open a directory this way; that is fine.
    const dfd = fs.openSync(path.dirname(file), 'r');
    try {
      fs.fsyncSync(dfd);
    } finally {
      fs.closeSync(dfd);
    }
  } catch {
    /* not supported on this platform */
  }
}

/**
 * Read a JSON object from `file`, falling back to `file.bak`. Returns the data or null when neither exists
 * (or both are unusable - then the bad file is kept as file.corrupt-<time> and the caller starts fresh).
 */
export function readJsonDurable(file, { log, validate } = {}) {
  const dir = path.dirname(file);
  const base = path.basename(file);
  try {
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(`${base}.tmp-`)) fs.rmSync(path.join(dir, name), { force: true });
    }
  } catch {
    /* directory missing: nothing to clean */
  }

  const main = tryRead(file, validate);
  if (main.data) return main.data;
  const bak = tryRead(`${file}.bak`, validate);
  if (main.missing && bak.missing) return null;

  if (main.error) {
    const aside = `${file}.corrupt-${Date.now()}`;
    try {
      withRetry(() => fs.renameSync(file, aside));
      log?.error(`store: ${base} was unreadable (${main.error.message}); kept it as ${path.basename(aside)}`);
    } catch (err) {
      log?.error(`store: ${base} was unreadable (${main.error.message}) and could not be moved aside: ${err.message}`);
    }
  }
  if (bak.data) {
    log?.warn(`store: restored ${base} from its backup`);
    writeJsonAtomic(file, bak.data);
    return bak.data;
  }
  if (bak.error) log?.error(`store: ${base}.bak is unreadable too (${bak.error.message}); starting ${base} empty`);
  return null;
}

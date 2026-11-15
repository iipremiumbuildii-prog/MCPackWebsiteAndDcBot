import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, test } from 'node:test';
import { CODE_ALPHABET, normalizeCode, openStore } from '../src/store/index.js';
import { STALE_MS, acquireLock, staleReason } from '../src/store/lock.js';
import { DISCORD_A, DISCORD_B, captureLog, makeClock, rmDir, tmpDir } from './bridge.kit.js';

const dirs = [];
function fresh(opts = {}) {
  const dir = opts.dir ?? tmpDir();
  if (!opts.dir) dirs.push(dir);
  const now = opts.now ?? makeClock();
  return { dir, now, store: openStore(dir, { now, log: opts.log }) };
}
afterEach(() => {
  while (dirs.length) rmDir(dirs.pop());
});

describe('links', () => {
  test('set / lookups / one-to-one / remove / rename', () => {
    const { store } = fresh();
    const link = store.links.set({ discordId: DISCORD_A, discordTag: 'alice', playerId: '-42', name: 'Alice Mc' });
    assert.equal(link.name, 'Alice Mc');
    assert.equal(store.links.byDiscord(DISCORD_A).playerId, '-42');
    assert.equal(store.links.byPlayer('-42').discordId, DISCORD_A);
    assert.equal(store.links.byName('alice mc').discordId, DISCORD_A, 'name lookup is case-insensitive');
    assert.equal(store.links.byName('nobody'), undefined);

    // the same Minecraft account linked by another Discord user replaces the old link
    store.links.set({ discordId: DISCORD_B, discordTag: 'bob', playerId: '-42', name: 'Alice Mc' });
    assert.equal(store.links.byDiscord(DISCORD_A), undefined);
    assert.equal(store.links.byPlayer('-42').discordId, DISCORD_B);
    assert.equal(store.links.count(), 1);

    assert.equal(store.links.updateName('-42', 'Alice2'), true);
    assert.equal(store.links.byName('ALICE2').discordId, DISCORD_B);
    assert.equal(store.links.updateName('-42', 'Alice2'), false, 'no change, no write');

    const returned = store.links.byDiscord(DISCORD_B);
    returned.name = 'mutated';
    assert.equal(store.links.byDiscord(DISCORD_B).name, 'Alice2', 'callers get copies');

    assert.equal(store.links.remove(DISCORD_B).playerId, '-42');
    assert.equal(store.links.remove(DISCORD_B), undefined);
    assert.equal(store.links.byPlayer('-42'), undefined);
    store.close();
  });

  test('rejects bad input', () => {
    const { store } = fresh();
    assert.throws(() => store.links.set({ discordId: 'abc', playerId: '1', name: 'x' }), /Discord user id/);
    assert.throws(() => store.links.set({ discordId: DISCORD_A, playerId: 'bad id!', name: 'x' }), /playerId/);
    assert.throws(() => store.links.set({ discordId: DISCORD_A, playerId: '1', name: '' }), /name/);
    store.close();
  });
});

describe('codes', () => {
  test('format, one active per user, consume once', () => {
    const { store, now } = fresh();
    const code = store.codes.create(DISCORD_A, { tag: 'alice' });
    assert.match(code, /^[A-Z2-9]{6}$/);
    for (const ch of code) assert.ok(CODE_ALPHABET.includes(ch));
    assert.ok(!/[01OIL]/.test(CODE_ALPHABET), 'no look-alike characters');
    assert.equal(store.codes.peek(code.toLowerCase()).discordId, DISCORD_A, 'case-insensitive');
    assert.equal(store.codes.peek(`${code.slice(0, 3)}-${code.slice(3)}`).tag, 'alice', 'dashes ignored');
    assert.equal(store.codes.active(DISCORD_A).code, code);

    now.advance(20_000);
    const second = store.codes.create(DISCORD_A);
    assert.notEqual(second, code);
    assert.equal(store.codes.peek(code), undefined, 'the previous code is replaced');
    assert.equal(store.codes.consume(second), DISCORD_A);
    assert.equal(store.codes.consume(second), undefined, 'a code works once');
    assert.equal(store.codes.active(DISCORD_A), undefined);
    store.close();
  });

  test('expires after 10 minutes', () => {
    const { store, now } = fresh();
    const code = store.codes.create(DISCORD_A);
    now.advance(10 * 60_000 - 1);
    assert.ok(store.codes.peek(code));
    now.advance(1);
    assert.equal(store.codes.peek(code), undefined);
    assert.equal(store.codes.consume(code), undefined);
    store.close();
  });

  test('rate limited per user', () => {
    const { store, now } = fresh();
    store.codes.create(DISCORD_A);
    assert.throws(
      () => store.codes.create(DISCORD_A),
      (err) => err.code === 'RATE' && err.retryAfterMs > 0 && err.retryAfterMs <= 15_000,
    );
    store.codes.create(DISCORD_B); // other users are not affected
    for (let i = 0; i < 5; i++) {
      now.advance(16_000);
      store.codes.create(DISCORD_A);
    }
    now.advance(16_000);
    assert.throws(() => store.codes.create(DISCORD_A), (err) => err.code === 'RATE', 'max 6 per hour');
    now.advance(60 * 60_000);
    assert.match(store.codes.create(DISCORD_A), /^[A-Z2-9]{6}$/, 'allowed again after an hour');
    store.close();
  });

  test('normalizeCode', () => {
    assert.equal(normalizeCode(' ab c-d2 3 '), 'ABCD23');
    assert.equal(normalizeCode('ABCDE0'), '', '0 is not in the alphabet');
    assert.equal(normalizeCode('ABC'), '');
    assert.equal(normalizeCode(null), '');
  });
});

describe('settings', () => {
  test('get / set / delete / copies', () => {
    const { store } = fresh();
    assert.equal(store.settings.get('x', 'fallback'), 'fallback');
    store.settings.set('obj', { a: [1, 2] });
    const got = store.settings.get('obj');
    got.a.push(3);
    assert.deepEqual(store.settings.get('obj'), { a: [1, 2] });
    store.settings.set('obj', null);
    assert.equal(store.settings.get('obj', 0), 0);
    assert.throws(() => store.settings.set('', 1), /key/);
    assert.throws(() => store.settings.set('fn', () => 1), /JSON/);
    store.close();
  });
});

describe('durability', () => {
  test('everything survives a restart', () => {
    const { dir, now, store } = fresh();
    store.links.set({ discordId: DISCORD_A, playerId: 'p1', name: 'Alice' });
    const code = store.codes.create(DISCORD_B, { tag: 'bob' });
    store.settings.set('logChannel', '123456789012345678');
    const cmd = store.queue.enqueue({ type: 'give.money', target: 'Alice', amount: 5, by: 'staff' });
    assert.equal(store.seen.nonce('aaaaaaaaaaaaaaaa'), true);
    store.close();

    const again = openStore(dir, { now });
    assert.equal(again.links.byPlayer('p1').discordId, DISCORD_A);
    assert.equal(again.codes.peek(code).tag, 'bob');
    assert.equal(again.settings.get('logChannel'), '123456789012345678');
    assert.equal(again.queue.get(cmd.id).status, 'pending');
    assert.equal(again.seen.nonce('aaaaaaaaaaaaaaaa'), false, 'nonces survive restarts');
    again.close();
  });

  test('a corrupt file is restored from its backup and kept aside', () => {
    const log = captureLog();
    const { dir, now, store } = fresh({ log });
    store.links.set({ discordId: DISCORD_A, playerId: 'p1', name: 'Alice' });
    store.links.set({ discordId: DISCORD_B, playerId: 'p2', name: 'Bob' }); // .bak now holds the Alice-only version
    store.close();
    fs.writeFileSync(path.join(dir, 'links.json'), '{"v":1,"links":{"broken');

    const again = openStore(dir, { now, log });
    assert.equal(again.links.byPlayer('p1').name, 'Alice', 'previous version restored');
    assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('links.json.corrupt-')), 'corrupt file kept');
    assert.ok(log.lines.some((l) => /restored links\.json from its backup/.test(l)));
    again.close();
  });

  test('both files unreadable: starts empty, never deletes the evidence', () => {
    const log = captureLog();
    const { dir, now, store } = fresh({ log });
    store.close();
    fs.writeFileSync(path.join(dir, 'queue.json'), 'not json');
    fs.writeFileSync(path.join(dir, 'queue.json.bak'), 'also not json');
    fs.writeFileSync(path.join(dir, 'queue.json.tmp-1-abcd'), 'half written');
    const again = openStore(dir, { now, log });
    assert.deepEqual(again.queue.list(), []);
    const files = fs.readdirSync(dir);
    assert.ok(files.some((f) => f.startsWith('queue.json.corrupt-')));
    assert.ok(!files.some((f) => f.includes('.tmp-')), 'leftover temp files are cleaned');
    again.close();
  });

  test('transaction writes once at the end', () => {
    const { dir, store } = fresh();
    const file = path.join(dir, 'links.json');
    store.transaction(() => {
      store.links.set({ discordId: DISCORD_A, playerId: 'p1', name: 'Alice' });
      assert.ok(!fs.existsSync(file) || !fs.readFileSync(file, 'utf8').includes('Alice'), 'not written yet');
      store.links.set({ discordId: DISCORD_B, playerId: 'p2', name: 'Bob' });
    });
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(Object.keys(saved.links).sort(), [DISCORD_A, DISCORD_B]);
    store.close();
  });

  test('a second live bot on the same folder is refused; a closed store refuses writes', () => {
    const dir = tmpDir();
    dirs.push(dir);
    // pretend our parent process (alive, same host) holds the lock
    fs.writeFileSync(path.join(dir, 'bot.lock'), JSON.stringify({ pid: process.ppid, host: os.hostname(), at: 1 }));
    assert.throws(() => openStore(dir), /Another bot/);
    fs.rmSync(path.join(dir, 'bot.lock'));

    // a stale lock (dead pid) is taken over
    fs.writeFileSync(path.join(dir, 'bot.lock'), JSON.stringify({ pid: 999_999_999, host: os.hostname(), at: 1 }));
    const store = openStore(dir);
    store.close();
    assert.ok(!fs.existsSync(path.join(dir, 'bot.lock')), 'lock released on close');
    assert.throws(() => store.settings.set('a', 1), /closed/);
  });

  test('stale locks: own pid (Docker restart), from before the last boot (pid reused), no heartbeat', () => {
    const me = { pid: process.pid, host: os.hostname() };
    const t = 1_800_000_000_000;
    const live = { pid: process.ppid, host: me.host, at: 1 };
    assert.equal(staleReason(live, t, { me, now: t, bootMs: t - 3_600_000 }), null, 'a live bot with a fresh heartbeat holds it');
    assert.match(staleReason({ ...live, pid: process.pid }, t, { me, now: t, bootMs: 0 }), /our process id/);
    assert.match(staleReason(live, t - 7_200_000, { me, now: t, bootMs: t - 3_600_000 }), /before this machine last started/);
    assert.match(staleReason(live, t - STALE_MS - 1000, { me, now: t, bootMs: 0 }), /no heartbeat/);
    assert.match(staleReason({ ...live, host: 'other-box' }, t, { me, now: t, bootMs: 0 }), /other-box/);
    assert.match(staleReason(null, t, { me }), /unreadable/);

    // end to end: an old lock of a live process whose heartbeat stopped is taken over, with a warning
    const dir = tmpDir();
    dirs.push(dir);
    const file = path.join(dir, 'bot.lock');
    fs.writeFileSync(file, JSON.stringify(live));
    const old = new Date(Date.now() - STALE_MS - 60_000);
    fs.utimesSync(file, old, old);
    const log = captureLog();
    const store = openStore(dir, { log });
    assert.ok(log.lines.some((l) => /taking over a stale lock .*no heartbeat/.test(l)));
    store.close();
  });

  test('the lock heartbeat keeps the file fresh while the bot runs', async () => {
    const dir = tmpDir();
    dirs.push(dir);
    const lock = acquireLock(dir, null, { heartbeatMs: 20 });
    const old = new Date(Date.now() - 600_000);
    fs.utimesSync(lock.file, old, old);
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(Date.now() - fs.statSync(lock.file).mtimeMs < 10_000, 'mtime refreshed');
    lock.release();
    assert.ok(!fs.existsSync(lock.file));
  });
});

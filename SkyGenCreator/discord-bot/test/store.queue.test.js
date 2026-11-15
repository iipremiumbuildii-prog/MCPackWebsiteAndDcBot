import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { MAX_TRIES, openStore } from '../src/store/index.js';
import { CHAT_BACKLOG, CHAT_PER_SYNC } from '../src/store/queue.js';
import { makeClock, rmDir, tmpDir } from './bridge.kit.js';

const dirs = [];
function fresh() {
  const dir = tmpDir();
  dirs.push(dir);
  const now = makeClock();
  return { dir, now, store: openStore(dir, { now }) };
}
afterEach(() => {
  while (dirs.length) rmDir(dirs.pop());
});

const give = (name = 'Steve', extra = {}) => ({ type: 'give.item', target: { name }, item: 'diamond', amount: 3, by: 'staff#1', ...extra });

describe('enqueue validation', () => {
  test('adds id/at, keeps only known fields, normalizes', () => {
    const { store, now } = fresh();
    const cmd = store.queue.enqueue({ ...give(), junk: 'dropped', id: 'ignored' });
    assert.match(cmd.id, /^[0-9a-f-]{36}$/);
    assert.notEqual(cmd.id, 'ignored');
    assert.equal(cmd.at, now());
    assert.equal(cmd.item, 'minecraft:diamond');
    assert.deepEqual(cmd.target, { name: 'Steve' });
    assert.equal(cmd.junk, undefined);

    const chat = store.queue.enqueue({ type: 'chat', author: 'Bob', text: '§chello\nworld§' });
    assert.equal(chat.text, 'hello world', 'colour codes and newlines removed');
    assert.equal(chat.by, 'bot', 'default author of a command');
    const con = store.queue.enqueue({ type: 'console', command: '/say hi', by: { tag: 'admin', id: '1' } });
    assert.equal(con.command, 'say hi');
    assert.equal(con.by, 'admin');
    const ban = store.queue.enqueue({ type: 'mod.ban', target: 'Griefer', by: 's' });
    assert.deepEqual([ban.seconds, ban.reason], [0, ''], 'permanent by default');
    store.close();
  });

  test('rejects bad commands with code INVALID', () => {
    const { store } = fresh();
    const bad = [
      { type: 'nope' },
      give('Steve', { amount: 0 }),
      give('Steve', { item: 'Bad Item!' }),
      give(''),
      { type: 'give.item', item: 'diamond', amount: 1 }, // no target
      { type: 'give.money', target: 'Steve', amount: 1.5 },
      { type: 'console', command: 'say a\nop me' },
      { type: 'console', command: '   ' },
      { type: 'mod.ban', target: 'x', seconds: -1 },
      { type: 'link.result', code: 'ABC', playerId: 'p', ok: 'yes' },
      give('Steve', { lore: Array.from({ length: 11 }, () => 'x') }),
      { type: 'chat', author: 'a', text: 'x'.repeat(300) + '§' }, // ok text (capped), so build a too-long command below
    ];
    for (const input of bad.slice(0, -1)) {
      assert.throws(() => store.queue.enqueue(input), (err) => err.code === 'INVALID', JSON.stringify(input).slice(0, 80));
    }
    assert.equal(store.queue.enqueue(bad.at(-1)).text.length, 256, 'chat text is capped, not rejected');
    assert.equal(store.queue.list({ limit: 500 }).length, 1, 'nothing invalid was queued');
    store.close();
  });
});

describe('send / ack / results', () => {
  test('pending is oldest first, per server, capped', () => {
    const { store, now } = fresh();
    const ids = [];
    for (let i = 0; i < 30; i++) {
      ids.push(store.queue.enqueue(give(`P${i}`)).id);
      now.advance(1);
    }
    store.queue.enqueue(give('Other'), { server: 'lobby' });
    const first = store.queue.pending('main', 25);
    assert.equal(first.length, 25);
    assert.deepEqual(first.map((c) => c.id), ids.slice(0, 25));
    assert.equal(store.queue.pending('lobby', 25).length, 1);
    assert.equal(store.queue.pending('nope', 25).length, 0);
    store.close();
  });

  test('resend until acked, never after', () => {
    const { store, now } = fresh();
    const { id } = store.queue.enqueue(give());
    store.queue.markSent([id]);
    assert.equal(store.queue.get(id).status, 'sent');
    assert.equal(store.queue.pending('main', 25, { resendMs: 8000 }).length, 0, 'just sent: wait for the ack');
    now.advance(8000);
    assert.equal(store.queue.pending('main', 25, { resendMs: 8000 }).length, 1, 'no ack yet: send again');
    store.queue.markSent([id]);
    assert.equal(store.queue.get(id).tries, 2);
    assert.equal(store.queue.ack([id, 'unknown-id']), 1);
    assert.equal(store.queue.ack([id]), 0, 'acking twice changes nothing');
    now.advance(60_000);
    assert.equal(store.queue.pending('main', 25, { resendMs: 8000 }).length, 0);
    assert.equal(store.queue.get(id).status, 'acked');
    store.close();
  });

  test('result transitions: queued -> delivered, finals never overwritten', () => {
    const { store } = fresh();
    const { id } = store.queue.enqueue(give());
    assert.equal(store.queue.markResult(id, 'queued', 'Steve is offline').status, 'queued');
    assert.ok(store.queue.get(id).ackedAt, 'a result implies the ack');
    assert.equal(store.queue.markResult(id, 'queued', 'again').detail, 'Steve is offline', 'duplicate queued ignored');
    assert.equal(store.queue.markResult(id, 'delivered', 'on join').status, 'delivered');
    assert.equal(store.queue.markResult(id, 'queued').status, 'delivered', 'late out-of-order event ignored');
    assert.equal(store.queue.markResult(id, 'failed').status, 'delivered');
    assert.deepEqual(store.queue.get(id).history.map((h) => h.status), ['pending', 'queued', 'delivered']);
    assert.equal(store.queue.markResult('missing', 'done'), undefined);
    assert.throws(() => store.queue.markResult(id, 'weird'), /status/);
    store.close();
  });

  test('cancel only before the game has it', () => {
    const { store } = fresh();
    const a = store.queue.enqueue(give('A'));
    const b = store.queue.enqueue(give('B'));
    const c = store.queue.enqueue(give('C'));
    store.queue.markSent([b.id, c.id]);
    store.queue.ack([c.id]);
    assert.deepEqual(
      (({ ok, wasSent }) => ({ ok, wasSent }))(store.queue.cancel(a.id)),
      { ok: true, wasSent: false },
    );
    const rb = store.queue.cancel(b.id);
    assert.equal(rb.ok, true);
    assert.equal(rb.wasSent, true);
    assert.equal(store.queue.cancel(c.id).reason, 'too_late');
    assert.equal(store.queue.cancel('missing').reason, 'not_found');
    assert.equal(store.queue.pending('main', 25).length, 0, 'cancelled commands are not sent');
    // the game had b after all: its ack/result still lands so the record stays truthful
    store.queue.markResult(b.id, 'done');
    assert.equal(store.queue.get(b.id).status, 'done');
    store.close();
  });
});

describe('list / stats / sweep / prune / restart', () => {
  test('list filters, newest first', () => {
    const { store, now } = fresh();
    const a = store.queue.enqueue(give('Alice'));
    now.advance(1);
    const b = store.queue.enqueue({ type: 'give.money', target: { name: 'bob', playerId: '-7' }, amount: 5 });
    now.advance(1);
    store.queue.enqueue({ type: 'unlink', playerId: '-7' });
    store.queue.markResult(a.id, 'done');
    assert.deepEqual(store.queue.list().map((r) => r.cmd.type), ['unlink', 'give.money', 'give.item']);
    assert.deepEqual(store.queue.list({ status: 'open' }).map((r) => r.id).includes(a.id), false);
    assert.equal(store.queue.list({ status: 'done' })[0].id, a.id);
    assert.equal(store.queue.list({ target: 'ALICE' })[0].id, a.id);
    assert.equal(store.queue.list({ target: '-7' }).length, 2, 'playerId matches target.playerId and cmd.playerId');
    assert.equal(store.queue.list({ target: { name: 'Bob' } })[0].id, b.id);
    assert.equal(store.queue.list({ type: 'give.money' })[0].id, b.id);
    assert.equal(store.queue.list({ limit: 1 }).length, 1);
    const s = store.queue.stats();
    assert.equal(s.done, 1);
    assert.equal(s.pending, 2);
    store.close();
  });

  test('ttl expiry and give-up after MAX_TRIES', () => {
    const { store, now } = fresh();
    const chat = store.queue.enqueue({ type: 'chat', author: 'a', text: 'hi' });
    const custom = store.queue.enqueue(give(), { ttlMs: 1000 });
    const stuck = store.queue.enqueue(give('Stuck'));
    for (let i = 0; i < MAX_TRIES; i++) store.queue.markSent([stuck.id]);
    assert.equal(store.queue.pending('main', 25).some((c) => c.id === stuck.id), false, 'not sent past MAX_TRIES');
    now.advance(5 * 60_000);
    assert.equal(store.queue.pending('main', 25).length, 0, 'expired ones are not sent');
    const changed = store.queue.sweep();
    assert.deepEqual(changed.map((r) => r.status).sort(), ['expired', 'expired', 'failed']);
    assert.equal(store.queue.get(chat.id).status, 'expired');
    assert.equal(store.queue.get(custom.id).status, 'expired');
    assert.match(store.queue.get(stuck.id).detail, /never confirmed/);
    assert.deepEqual(store.queue.sweep(), [], 'sweep is idempotent');
    store.close();
  });

  test('console and kick expire after 10 minutes if the server never picked them up; gives and bans wait', () => {
    const { store, now } = fresh();
    const con = store.queue.enqueue({ type: 'console', command: 'say hi', by: 'admin' });
    const kick = store.queue.enqueue({ type: 'mod.kick', target: { name: 'Steve' }, reason: 'x' });
    const ban = store.queue.enqueue({ type: 'mod.ban', target: { name: 'Steve' }, seconds: 0, reason: 'x' });
    const gift = store.queue.enqueue(give());
    const acked = store.queue.enqueue({ type: 'console', command: 'say ok' });
    store.queue.markSent([acked.id]);
    store.queue.ack([acked.id]);
    now.advance(10 * 60_000);
    assert.deepEqual(store.queue.sweep().map((r) => r.id).sort(), [con.id, kick.id].sort());
    assert.equal(store.queue.get(con.id).status, 'expired');
    assert.deepEqual([ban, gift, acked].map((c) => store.queue.get(c.id).status), ['pending', 'pending', 'acked']);
    store.close();
  });

  test('every other command goes before chat, at most CHAT_PER_SYNC chat lines per sync', () => {
    const { store, now } = fresh();
    const chats = [];
    for (let i = 0; i < 12; i++) {
      chats.push(store.queue.enqueue({ type: 'chat', author: `u${i}`, text: `line ${i}` }).id);
      now.advance(1);
    }
    const gift = store.queue.enqueue(give()).id;
    const out = store.queue.pending('main', 25);
    assert.equal(out[0].id, gift, 'the give is not stuck behind a chat flood');
    assert.deepEqual(out.slice(1).map((c) => c.id), chats.slice(0, CHAT_PER_SYNC), 'oldest chat first, capped');
    const gives = Array.from({ length: 24 }, (_, i) => store.queue.enqueue(give(`G${i}`)).id);
    const full = store.queue.pending('main', 25);
    assert.deepEqual(full.map((c) => c.id), [gift, ...gives], 'chat only fills free slots');
    store.close();
  });

  test('a chat flood keeps only the newest CHAT_BACKLOG unsent lines', () => {
    const { store } = fresh();
    const ids = Array.from({ length: CHAT_BACKLOG + 5 }, (_, i) => store.queue.enqueue({ type: 'chat', author: 'raid', text: `spam ${i}` }).id);
    const open = store.queue.list({ status: ['pending', 'sent'], type: 'chat', limit: 500 }).map((r) => r.id);
    assert.equal(open.length, CHAT_BACKLOG);
    assert.deepEqual(new Set(open), new Set(ids.slice(5)), 'the oldest were dropped');
    assert.match(store.queue.get(ids[0]).detail, /too many chat messages/);
    assert.equal(store.queue.list({ status: 'pending', server: 'lobby', limit: 500 }).length, 0);
    store.close();
  });

  test('finished records are pruned after 30 days, live ones kept', () => {
    const { store, now } = fresh();
    const done = store.queue.enqueue(give('Done'));
    store.queue.markResult(done.id, 'done');
    const parked = store.queue.enqueue(give('Offline'));
    store.queue.markResult(parked.id, 'queued');
    const waiting = store.queue.enqueue(give('Waiting'));
    now.advance(31 * 24 * 60 * 60_000);
    store.queue.sweep();
    assert.equal(store.queue.get(done.id), undefined);
    assert.equal(store.queue.get(parked.id).status, 'queued', 'parked for an offline player: kept');
    assert.equal(store.queue.get(waiting.id).status, 'pending', 'never sent (server offline for a month): kept');
    store.close();
  });

  test('queue state survives a restart exactly', () => {
    const { dir, now, store } = fresh();
    const a = store.queue.enqueue(give('A'));
    const b = store.queue.enqueue(give('B'));
    const c = store.queue.enqueue(give('C'));
    store.queue.markSent([a.id, b.id]);
    store.queue.ack([a.id]);
    store.close();
    const again = openStore(dir, { now });
    assert.equal(again.queue.get(a.id).status, 'acked');
    assert.equal(again.queue.get(b.id).tries, 1);
    assert.deepEqual(again.queue.pending('main', 25).map((x) => x.id), [b.id, c.id], 'unacked ones are re-sent after a restart');
    again.close();
  });
});

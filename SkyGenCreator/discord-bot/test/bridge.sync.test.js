import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { LINK_ERRORS } from '../src/bridge/sync.js';
import { DISCORD_A, DISCORD_B, ev, startKit } from './bridge.kit.js';

const kits = [];
async function kit(opts) {
  const k = await startKit(opts);
  kits.push(k);
  return k;
}
afterEach(async () => {
  while (kits.length) await kits.pop().close();
});

const give = (name) => ({ type: 'give.item', target: { name }, item: 'minecraft:diamond', amount: 1, by: 'staff' });
const ofType = (res, type) => res.commands.filter((c) => c.type === type);
/** Record every bridge event: k.seen -> [[name, ...args]] */
function record(k, names) {
  const seen = [];
  for (const n of names) k.bridge.on(n, (...args) => seen.push([n, ...args]));
  return seen;
}

describe('delivery: queue, resend, ack', () => {
  test('commands queued while the server is offline go out on the first sync', async () => {
    const k = await kit();
    assert.equal(k.bridge.status().connected, false);
    const cmd = k.bridge.send(give('Steve'));
    assert.match(cmd.id, /^[0-9a-f-]{36}$/);
    const res = await k.sync();
    assert.deepEqual(ofType(res, 'give.item').map((c) => c.id), [cmd.id]);
    assert.equal(ofType(res, 'packages.list').length, 1, 'connecting refreshes the package list');
    assert.equal(k.store.queue.get(cmd.id).status, 'sent');
    assert.equal(k.bridge.status().connected, true);
  });

  test('re-sent until acked, then never again', async () => {
    const k = await kit();
    const { id } = k.bridge.send(give('Steve'));
    await k.sync();
    assert.equal(ofType(await k.sync(), 'give.item').length, 0, 'not re-sent while the ack may be in flight');
    k.now.advance(8000);
    const again = await k.sync();
    assert.deepEqual(ofType(again, 'give.item').map((c) => c.id), [id], 're-sent after 8 s without an ack');
    assert.equal(k.store.queue.get(id).tries, 2);
    await k.sync({ acks: [id] });
    k.now.advance(60_000);
    assert.equal(ofType(await k.sync(), 'give.item').length, 0);
    assert.equal(k.store.queue.get(id).status, 'acked');
  });

  test('at most 25 commands per sync', async () => {
    const k = await kit();
    const ids = Array.from({ length: 30 }, (_, i) => k.bridge.send(give(`P${i}`)).id);
    const first = await k.sync();
    assert.equal(first.commands.length, 25);
    const second = await k.sync({ acks: first.commands.map((c) => c.id) });
    const sent = [...first.commands, ...second.commands].filter((c) => c.type === 'give.item').map((c) => c.id);
    assert.deepEqual(sent, ids, 'every command exactly once, oldest first');
  });

  test('results are recorded once and emitted once', async () => {
    const k = await kit();
    const seen = record(k, ['cmd.result']);
    const { id } = k.bridge.send(give('Offline'));
    await k.sync();
    const queued = ev('cmd.result', { cmdId: id, ok: true, status: 'queued', detail: 'Offline is offline' });
    await k.sync({ acks: [id], events: [queued] });
    await k.sync({ events: [queued] }); // the link pack re-sent the same event
    await k.sync({ events: [ev('cmd.result', { cmdId: id, ok: true, status: 'queued', detail: 'Offline is offline' })] });
    await k.sync({ events: [ev('cmd.result', { cmdId: id, ok: true, status: 'delivered', detail: 'on join' })] });
    await k.settle();
    assert.deepEqual(seen.map(([, e]) => e.status), ['queued', 'delivered']);
    assert.equal(seen[1][2].status, 'delivered', 'the listener also gets the queue record');
    assert.equal(k.store.queue.get(id).status, 'delivered');
  });

  test('everything survives a bot restart mid-delivery', async () => {
    const k = await kit();
    const a = k.bridge.send(give('A'));
    const b = k.bridge.send(give('B'));
    await k.sync();
    await k.sync({ acks: [a.id] });
    await k.restart();
    k.now.advance(10_000);
    const res = await k.sync();
    assert.deepEqual(ofType(res, 'give.item').map((c) => c.id), [b.id], 'only the unacked one comes back');
  });

  test('chat expires instead of arriving late; long-lived commands are reported when they expire', async () => {
    const k = await kit();
    const seen = record(k, ['cmd.result']);
    k.bridge.send({ type: 'chat', author: 'Bob', text: 'hi' });
    const timed = k.bridge.send(give('T'), { ttlMs: 60_000 });
    k.now.advance(5 * 60_000);
    k.bridge.tick();
    const res = await k.sync();
    assert.equal(ofType(res, 'chat').length, 0);
    assert.equal(k.store.queue.get(timed.id).status, 'expired');
    assert.deepEqual(seen.map(([, e, rec]) => [e.cmdId, e.status, rec.status]), [[timed.id, 'failed', 'expired']]);
  });
});

describe('game events', () => {
  test('malformed events are dropped one by one, the rest still applies', async () => {
    const k = await kit();
    const seen = record(k, ['chat', 'join']);
    const res = await k.post({
      server: 'main',
      seq: 1,
      events: [
        ev('chat', { name: 'Steve', text: '§ahello' }),
        { id: 'bad1', type: 'chat', name: 'Steve' }, // no text
        { id: 'bad2', type: 'teleport' },
        'not an object',
        ev('join', { name: 'Alex', playerId: '-5' }),
      ],
    });
    assert.equal(res.status, 200);
    await k.settle();
    assert.deepEqual(seen.map(([n, e]) => [n, e.name, e.text]), [['chat', 'Steve', 'hello'], ['join', 'Alex', undefined]]);
    assert.ok(k.log.lines.filter((l) => /dropped a malformed/.test(l)).length >= 3);
  });

  test('status / packages / disconnect', async () => {
    const k = await kit();
    const seen = record(k, ['connected', 'disconnected', 'packages']);
    await k.sync({ events: [ev('status', { online: ['Steve', 'Alex'], max: 20, tps: 19.94 })] });
    await k.sync({ events: [ev('packages', { list: [{ id: 'vip', name: 'VIP kit', about: 'stuff' }, { id: 'starter' }] })] });
    const s = k.bridge.status();
    assert.deepEqual([s.connected, s.online, s.max, s.tps, s.lastSyncMs], [true, ['Steve', 'Alex'], 20, 19.9, k.now()]);
    assert.deepEqual(k.bridge.packages().list.map((p) => p.name), ['VIP kit', 'starter']);
    k.now.advance(16_000);
    k.bridge.tick();
    await k.settle();
    assert.equal(k.bridge.status().connected, false);
    assert.deepEqual(seen.map(([n]) => n), ['connected', 'packages', 'disconnected']);
    await k.restart();
    assert.equal(k.bridge.packages().list.length, 2, 'package list is remembered across restarts');
  });

  test('a throwing or rejecting listener never breaks a sync', async () => {
    const k = await kit();
    let reached = 0;
    k.bridge.on('chat', () => {
      throw new Error('boom');
    });
    k.bridge.on('chat', async () => {
      throw new Error('async boom');
    });
    k.bridge.on('chat', () => reached++);
    const res = await k.post({ server: 'main', seq: 1, events: [ev('chat', { name: 'S', text: 'x' })] });
    assert.equal(res.status, 200);
    await k.settle();
    assert.equal(reached, 1);
    assert.ok(k.log.lines.some((l) => /"chat" listener failed/.test(l)));
  });

  test('a quiet join/leave keeps names current but is never posted', async () => {
    const k = await kit();
    const seen = record(k, ['join', 'leave']);
    k.store.links.set({ discordId: DISCORD_A, discordTag: 'alice', playerId: '-9', name: 'OldName' });
    await k.sync({
      events: [
        ev('join', { name: 'Renamed', playerId: '-9', quiet: true }),
        ev('leave', { name: 'Renamed', playerId: '-9', quiet: true }),
        ev('join', { name: 'Loud', playerId: '-3', quiet: false }),
        ev('join', { name: 'Odd', playerId: '-4', quiet: 'yes' }), // not a boolean: dropped, never posted
      ],
    });
    await k.settle();
    assert.equal(k.store.links.byPlayer('-9').name, 'Renamed');
    assert.deepEqual(seen.map(([n, e]) => [n, e.name, e.quiet]), [['join', 'Loud', undefined]]);
  });

  test('a console command that expires unsent is reported as failed', async () => {
    const k = await kit();
    const seen = record(k, ['cmd.result']);
    const con = k.bridge.send({ type: 'console', command: 'say late', by: 'admin' });
    k.now.advance(10 * 60_000);
    k.bridge.tick();
    await k.settle();
    assert.deepEqual(seen.map(([, e, rec]) => [e.cmdId, e.status, rec.status]), [[con.id, 'failed', 'expired']]);
    assert.equal(ofType(await k.sync(), 'console').length, 0, 'it never runs late');
  });

  test('join keeps the linked name current; unlink in game removes the link', async () => {
    const k = await kit();
    const seen = record(k, ['unlink']);
    k.store.links.set({ discordId: DISCORD_A, discordTag: 'alice', playerId: '-9', name: 'OldName' });
    await k.sync({ events: [ev('join', { name: 'NewName', playerId: '-9' })] });
    assert.equal(k.store.links.byPlayer('-9').name, 'NewName');
    await k.sync({ events: [ev('unlink', { playerId: '-9' })] });
    await k.settle();
    assert.equal(k.store.links.byPlayer('-9'), undefined);
    assert.equal(seen[0][1].discordId, DISCORD_A, 'Discord learns whose role to remove');
    assert.equal(seen[0][1].name, 'NewName');
  });
});

describe('link.request', () => {
  test('a valid code links the accounts and answers in the same sync', async () => {
    const k = await kit();
    const seen = record(k, ['linked', 'link.request']);
    const code = k.store.codes.create(DISCORD_A, { tag: 'alice' });
    const res = await k.sync({ events: [ev('link.request', { code: code.toLowerCase(), playerId: '-77', name: 'Steve' })] });
    const [result] = ofType(res, 'link.result');
    assert.deepEqual(
      { code: result.code, playerId: result.playerId, ok: result.ok, discordTag: result.discordTag, by: result.by },
      { code, playerId: '-77', ok: true, discordTag: 'alice', by: 'bot' },
    );
    assert.equal(k.store.links.byPlayer('-77').discordId, DISCORD_A);
    assert.equal(k.store.codes.peek(code), undefined, 'the code is used up');
    await k.settle();
    assert.deepEqual(seen.map(([n]) => n), ['link.request', 'linked']);
    assert.deepEqual((({ discordId, playerId, name }) => ({ discordId, playerId, name }))(seen[1][1]), { discordId: DISCORD_A, playerId: '-77', name: 'Steve' });
  });

  test('a re-sent link.request is not applied twice', async () => {
    const k = await kit();
    const code = k.store.codes.create(DISCORD_A);
    const req = ev('link.request', { code, playerId: '-77', name: 'Steve' });
    const first = await k.sync({ events: [req] });
    const second = await k.sync({ events: [req], acks: first.commands.map((c) => c.id) });
    assert.equal(ofType(first, 'link.result')[0].ok, true);
    assert.equal(ofType(second, 'link.result').length, 0, 'no "wrong code" answer for the duplicate');
  });

  test('wrong codes are answered and rate limited per player', async () => {
    const k = await kit();
    const failures = record(k, ['link.failed']);
    const answers = [];
    for (let i = 0; i < 6; i++) {
      const res = await k.pump({ events: [ev('link.request', { code: 'ZZZZZZ', playerId: '-1', name: 'Guesser' })] });
      answers.push(...ofType(res, 'link.result'));
    }
    assert.deepEqual(answers.map((a) => a.ok), Array(6).fill(false));
    assert.equal(answers[0].error, LINK_ERRORS.badCode);
    assert.equal(answers[5].error, LINK_ERRORS.tooMany);
    const code = k.store.codes.create(DISCORD_A);
    const blocked = await k.pump({ events: [ev('link.request', { code, playerId: '-1', name: 'Guesser' })] });
    assert.equal(ofType(blocked, 'link.result')[0].error, LINK_ERRORS.tooMany, 'even a right code waits out the block');
    assert.ok(k.store.codes.peek(code), 'and it is not used up');
    k.now.advance(10 * 60_000);
    const fresh = k.store.codes.create(DISCORD_A);
    const later = await k.pump({ events: [ev('link.request', { code: fresh, playerId: '-1', name: 'Guesser' })] });
    assert.deepEqual(ofType(later, 'link.result').map((r) => r.ok), [true]);
    await k.settle();
    assert.deepEqual(failures.slice(0, 2).map(([, f]) => f.reason), ['bad_code', 'bad_code']);
  });

  test('expired codes are refused', async () => {
    const k = await kit();
    const code = k.store.codes.create(DISCORD_A);
    k.now.advance(10 * 60_000 + 1);
    const res = await k.sync({ events: [ev('link.request', { code, playerId: '-2', name: 'Late' })] });
    assert.equal(ofType(res, 'link.result')[0].error, LINK_ERRORS.badCode);
    assert.equal(k.store.links.byPlayer('-2'), undefined);
  });

  test('accounts already linked elsewhere are not silently moved', async () => {
    const k = await kit();
    k.store.links.set({ discordId: DISCORD_A, discordTag: 'alice', playerId: '-1', name: 'AliceMc' });
    const codeB = k.store.codes.create(DISCORD_B, { tag: 'bob' });
    const r1 = await k.pump({ events: [ev('link.request', { code: codeB, playerId: '-1', name: 'AliceMc' })] });
    assert.equal(ofType(r1, 'link.result')[0].error, LINK_ERRORS.playerLinked('alice'));
    assert.ok(k.store.codes.peek(codeB), 'code kept for its owner');

    k.now.advance(20_000);
    const codeA = k.store.codes.create(DISCORD_A);
    const r2 = await k.pump({ events: [ev('link.request', { code: codeA, playerId: '-2', name: 'Other' })] });
    assert.deepEqual(ofType(r2, 'link.result').map((r) => r.error), [LINK_ERRORS.discordLinked('AliceMc')]);
    assert.equal(k.store.links.byDiscord(DISCORD_A).playerId, '-1');

    // linking the same pair again is fine (idempotent)
    const r3 = await k.pump({ events: [ev('link.request', { code: codeA, playerId: '-1', name: 'AliceMc' })] });
    assert.deepEqual(ofType(r3, 'link.result').map((r) => r.ok), [true]);
  });
});

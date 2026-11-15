import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { normalizeCommand, validateEvent } from '../src/bridge/protocol.js';
import { ev, startKit } from './bridge.kit.js';
import { SAMPLE_EVENT } from './invsee.fixtures.js';

// /invsee over the signed bridge: the inv.see command, the game's inv.data answer (strictly validated:
// only known fields, every item checked), and a request nobody picked up expiring quietly.

const kits = [];
async function kit(opts) {
  const k = await startKit(opts);
  kits.push(k);
  return k;
}
afterEach(async () => {
  while (kits.length) await kits.pop().close();
});

const sample = (over = {}) => ({ ...structuredClone(SAMPLE_EVENT), ...over });

describe('inv.see / inv.data', () => {
  test('inv.see carries only a target', () => {
    const cmd = normalizeCommand({ type: 'inv.see', by: 'mod', target: { name: 'Steve', playerId: '-42' }, extra: 'x' }, { id: 'c1', at: 1 });
    assert.deepEqual(cmd, { id: 'c1', type: 'inv.see', by: 'mod', at: 1, target: { name: 'Steve', playerId: '-42' } });
    assert.throws(() => normalizeCommand({ type: 'inv.see', target: {} }, { id: 'c2', at: 1 }), /target.name/);
  });

  test('inv.data: the compact items come out clean (namespace added, amounts filled, nothing extra)', () => {
    const e = validateEvent(sample({ sneaky: true }), 5);
    assert.equal(e.sneaky, undefined);
    assert.deepEqual(e.inv[0], { s: 0, t: 'minecraft:diamond_sword', n: 1, nm: 'Excalibur', e: [['sharpness', 5], ['unbreaking', 3], ['looting', 3]], d: [380, 1561] });
    assert.deepEqual(e.inv.find((i) => i.s === 8), { s: 8, t: 'sg:menu', n: 1 });
    assert.deepEqual(e.eq.map((i) => i.s), ['head', 'chest', 'legs', 'feet', 'offhand']);
    assert.equal(e.ec.length, 14);
    assert.deepEqual([e.name, e.pid, e.live, e.taken], ['l0oJORDANo0l', '-4294967295', false, SAMPLE_EVENT.taken]);
  });

  test("inv.data: the game's note (a combat log) is kept, cleaned and capped", () => {
    const e = validateEvent(sample({ note: `§cCombat logged:\u0000 3 stacks were dropped ${'x'.repeat(300)}` }), 5);
    assert.match(e.note, /^Combat logged: 3 stacks were dropped x+$/);
    assert.equal(e.note.length, 160);
    assert.equal(validateEvent(sample({ note: '' }), 5).note, undefined);
    assert.equal(validateEvent(sample(), 5).note, undefined);
    assert.throws(() => validateEvent(sample({ note: 42 }), 5), /note must be a string/);
  });

  test('inv.data: a bad item is a bad event', () => {
    const bad = [
      { inv: [{ s: 36, t: 'stone' }] },
      { inv: [{ s: 1, t: 'stone' }, { s: 1, t: 'dirt' }] },
      { inv: [{ s: 1, t: 'Not An Id' }] },
      { eq: [{ s: 'hat', t: 'stone' }] },
      { ec: [{ s: 27, t: 'stone' }] },
      { inv: [{ s: 1, t: 'stone', n: 0 }] },
      { inv: [{ s: 1, t: 'stone', e: [['sharpness', 0]] }] },
      { inv: [{ s: 1, t: 'stone', d: [500, 100] }] },
      { inv: Array.from({ length: 37 }, (_, s) => ({ s, t: 'stone' })) },
      { name: '' },
    ];
    for (const over of bad) assert.throws(() => validateEvent(sample(over), 5), undefined, JSON.stringify(over).slice(0, 80));
  });

  test('through the signed bridge: the command goes out, the answer is emitted for Discord', async () => {
    const k = await kit();
    const seen = [];
    k.bridge.on('inv.data', (e) => seen.push(e));
    const cmd = k.bridge.send({ type: 'inv.see', by: 'mod', target: { name: 'Steve' } }, { ttlMs: 120_000 });
    const res = await k.sync();
    assert.deepEqual(res.commands.filter((c) => c.type === 'inv.see').map((c) => c.id), [cmd.id]);
    const { id, type, at, ...fields } = sample();
    await k.sync({ acks: [cmd.id], events: [ev('inv.data', { ...fields, cmdId: cmd.id }), ev('inv.data', { cmdId: cmd.id, name: 'X', inv: 'no' })] });
    await k.settle();
    assert.equal(seen.length, 1, 'the malformed one is dropped');
    assert.equal(seen[0].cmdId, cmd.id);
    assert.equal(seen[0].inv.length, SAMPLE_EVENT.inv.length);
    assert.match(k.log.lines.join('\n'), /dropped a malformed inv\.data event/);
  });

  test('a request the server never picked up expires quietly (no failed result for Discord to log)', async () => {
    const k = await kit();
    const results = [];
    k.bridge.on('cmd.result', (e) => results.push(e));
    const cmd = k.bridge.send({ type: 'inv.see', by: 'mod', target: { name: 'Steve' } });
    assert.equal(k.store.queue.get(cmd.id).expiresAt - k.store.queue.get(cmd.id).createdAt, 120_000, 'expires after 2 minutes by default');
    k.now.advance(121_000);
    k.bridge.tick();
    await k.settle();
    assert.equal(k.store.queue.get(cmd.id).status, 'expired');
    assert.deepEqual(results, []);
  });
});

// Redeem codes on the bridge side: the wire shapes (code.create / code.revoke / code.redeemed), the store's
// redeem collection (durable, deduplicated) and what one sync does with the game's answers.
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { normalizeCommand, validateEvent, REDEEM_CODE_RE } from '../src/bridge/protocol.js';
import { normalizeRedeemCode, maskRedeemCode, stateOf, REDEEM_ALPHABET } from '../src/store/redeem.js';
import { ev, startKit } from './bridge.kit.js';

const kits = [];
async function kit(opts) {
  const k = await startKit(opts);
  kits.push(k);
  return k;
}
afterEach(async () => {
  while (kits.length) await kits.pop().close();
});

const META = { id: '11111111-2222-4333-8444-555555555555', at: 1 };
const REWARDS = [
  { kind: 'money', amount: 50000 },
  { kind: 'rank', rank: 'VIP' },
  { kind: 'item', item: 'diamond', amount: 3 },
  { kind: 'key', crate: 'mythic', amount: 2 },
  { kind: 'package', package: 'starter' },
];
const create = (over = {}) => ({ type: 'code.create', by: '@mod', code: 'SG-AB2C-D3EF', rewards: REWARDS, uses: 1, expiresAt: 2e12, ...over });

describe('protocol', () => {
  test('code.create: exactly the contract fields, item ids get their namespace', () => {
    const cmd = normalizeCommand(create({ forPlayer: { playerId: 'p-1', name: 'Steve' }, note: 'order 77', junk: 'x' }), META);
    assert.deepEqual(cmd, {
      id: META.id, type: 'code.create', by: '@mod', at: 1, code: 'SG-AB2C-D3EF',
      rewards: [REWARDS[0], REWARDS[1], { kind: 'item', item: 'minecraft:diamond', amount: 3 }, REWARDS[3], REWARDS[4]],
      uses: 1, expiresAt: 2e12, forPlayer: { name: 'Steve', playerId: 'p-1' }, note: 'order 77',
    });
    assert.equal('forPlayer' in normalizeCommand(create(), META), false, 'no for = anyone');
  });

  test('code.create refuses bad codes, rewards, uses and expiry', () => {
    const bad = [
      create({ code: 'SG-AB2C-D3E0' }), create({ code: 'sg-ab2c-d3ef' }), create({ code: 'AB2C-D3EF' }),
      create({ rewards: [] }), create({ rewards: [{ kind: 'xp', amount: 5 }] }), create({ rewards: Array(11).fill(REWARDS[0]) }),
      create({ rewards: [{ kind: 'money', amount: 1_000_000_001 }] }), create({ rewards: [{ kind: 'money', amount: 1.5 }] }),
      create({ rewards: [{ kind: 'item', item: 'diamond', amount: 6401 }] }), create({ rewards: [{ kind: 'item', item: 'bad item!' }] }),
      create({ uses: 0 }), create({ uses: 101 }), create({ expiresAt: undefined }), create({ forPlayer: { playerId: 'p' } }),
    ];
    for (const c of bad) assert.throws(() => normalizeCommand(c, META), { name: 'ProtocolError' }, JSON.stringify(c).slice(0, 120));
  });

  test('code.revoke and the code.redeemed event', () => {
    assert.deepEqual(normalizeCommand({ type: 'code.revoke', by: '@mod', code: 'SG-AB2C-D3EF' }, META), { id: META.id, type: 'code.revoke', by: '@mod', at: 1, code: 'SG-AB2C-D3EF' });
    const e = validateEvent({ id: 'e1', type: 'code.redeemed', at: 5, code: 'sg-ab2c-d3ef', playerId: 'p-1', name: 'Steve', usesLeft: 0, extra: 1 }, 9);
    assert.deepEqual(e, { id: 'e1', type: 'code.redeemed', at: 5, code: 'SG-AB2C-D3EF', playerId: 'p-1', name: 'Steve', usesLeft: 0 });
    assert.throws(() => validateEvent({ id: 'e2', type: 'code.redeemed', code: 'nope', playerId: 'p', name: 'S' }, 1), { name: 'ProtocolError' });
  });

  test('code helpers: alphabet has no 0/O/1/I/L, any typing is normalised, logs are masked', () => {
    assert.equal(/[0O1IL]/.test(REDEEM_ALPHABET), false);
    for (const typed of ['SG-AB2C-D3EF', 'sg-ab2c-d3ef', 'sgab2cd3ef', 'AB2C-D3EF', 'ab2c d3ef', ' SG AB2C D3EF ']) {
      assert.equal(normalizeRedeemCode(typed), 'SG-AB2C-D3EF', typed);
    }
    for (const typed of ['', 'SG-AB2C-D3E', 'SG-AB2C-D3EO', 'XX-AB2C-D3EF', 'AB2C-D3EF-GH']) assert.equal(normalizeRedeemCode(typed), '', typed);
    assert.equal(maskRedeemCode('SG-AB2C-D3EF'), 'SG-AB2C-****');
  });
});

describe('store + sync', () => {
  test('codes are unique, crypto random, saved and survive a restart', async () => {
    const k = await kit();
    const seen = new Set();
    k.store.transaction(() => {
      for (let i = 0; i < 300; i++) {
        const rec = k.store.redeem.create({ rewards: REWARDS, uses: 1, expiresAt: k.now() + 60_000, by: '@mod' });
        assert.match(rec.code, REDEEM_CODE_RE);
        assert.ok(!seen.has(rec.code));
        seen.add(rec.code);
      }
    });
    const one = [...seen][7];
    k.store.redeem.attach(one, 'cmd-7');
    await k.restart();
    assert.equal(k.store.redeem.get(one.toLowerCase()).cmdId, 'cmd-7');
    assert.equal(k.store.redeem.count(), 300);
  });

  test('the game answer and a redemption are saved in the sync itself; repeats are not counted twice', async () => {
    const k = await kit();
    const events = [];
    k.bridge.on('code.redeemed', (e, rec) => events.push([e, rec]));
    const rec = k.store.redeem.create({ rewards: REWARDS, uses: 2, expiresAt: k.now() + 3_600_000, by: '@mod' });
    const cmd = k.bridge.send(create({ code: rec.code, uses: 2, expiresAt: rec.expiresAt }));
    k.store.redeem.attach(rec.code, cmd.id);
    const res = await k.sync();
    assert.deepEqual(res.commands.filter((c) => c.type === 'code.create').map((c) => c.code), [rec.code]);
    assert.equal(stateOf(k.store.redeem.get(rec.code), k.now()), 'pending');

    await k.sync({ acks: [cmd.id], events: [ev('cmd.result', { cmdId: cmd.id, ok: true, status: 'done', detail: 'code saved' })] });
    assert.equal(k.store.redeem.get(rec.code).status, 'active');

    const used = ev('code.redeemed', { code: rec.code, playerId: 'p-steve', name: 'Steve', usesLeft: 1 }, k.now());
    await k.sync({ events: [used] });
    await k.sync({ events: [used] }); // the link pack re-sent it (its reply was lost)
    await k.restart(); // already on disk, before any Discord listener ran
    let saved = k.store.redeem.get(rec.code);
    assert.equal(saved.usesLeft, 1);
    assert.deepEqual(saved.redemptions.map((r) => r.name), ['Steve']);
    assert.equal(k.store.redeem.applyRedeemed(used).changed, false, 'the Discord side applying it again changes nothing');

    k.bridge.on('code.redeemed', (e, r) => events.push([e, r]));
    await k.sync({ events: [ev('code.redeemed', { code: rec.code, playerId: 'p-alex', name: 'Alex', usesLeft: 0 }, k.now())] });
    await k.settle();
    saved = k.store.redeem.get(rec.code);
    assert.equal(stateOf(saved, k.now()), 'used');
    assert.equal(events.at(-1)[1].usesLeft, 0, 'listeners get the updated record');
  });

  test('code.revoked (an admin revoked it in game): validated, saved in the sync, idempotent, emitted', async () => {
    assert.deepEqual(validateEvent({ id: 'r1', type: 'code.revoked', at: 5, code: 'sg-ab2c-d3ef', by: 'AdminSteve', x: 1 }, 9), {
      id: 'r1', type: 'code.revoked', at: 5, code: 'SG-AB2C-D3EF', by: 'AdminSteve',
    });
    assert.equal(validateEvent({ id: 'r2', type: 'code.revoked', code: 'SG-AB2C-D3EF' }, 9).by, 'an admin', 'by is optional');
    assert.throws(() => validateEvent({ id: 'r3', type: 'code.revoked', code: 'nope', by: 'x' }, 1), { name: 'ProtocolError' });

    const k = await kit();
    const seen = [];
    const rec = k.store.redeem.create({ rewards: REWARDS, uses: 3, expiresAt: k.now() + 3_600_000, by: '@mod' });
    k.store.redeem.setCreateResult(rec.code, true, '');
    const revoked = ev('code.revoked', { code: rec.code, by: 'AdminSteve' }, k.now());
    k.bridge.on('code.revoked', (e, r) => seen.push([e, r]));
    await k.sync({ events: [revoked] });
    await k.sync({ events: [revoked] }); // re-sent by the link pack: not emitted twice
    await k.settle();
    assert.equal(seen.length, 1);
    assert.equal(seen[0][1].status, 'revoked', 'listeners get the updated record');
    await k.restart(); // on disk before any Discord listener ran
    const saved = k.store.redeem.get(rec.code);
    assert.deepEqual([saved.status, saved.revokedBy], ['revoked', 'in game: AdminSteve']);
    assert.deepEqual(k.store.redeem.list({ open: true }), [], 'no longer listed as open');
    const again = k.store.redeem.revokedInGame(rec.code, 'Someone');
    assert.equal(again.changed, false, 'a second revoke changes nothing');
    assert.equal(again.record.revokedBy, 'in game: AdminSteve', 'the first revoker is kept');
    assert.equal(k.store.redeem.revokedInGame('SG-ZZZZ-ZZZZ', 'x').record, undefined, 'unknown codes are ignored');
  });

  test('a refused code.create marks the code failed with the reason', async () => {
    const k = await kit();
    const rec = k.store.redeem.create({ rewards: [{ kind: 'rank', rank: 'Nope' }], uses: 1, expiresAt: k.now() + 60_000, by: '@mod' });
    const cmd = k.bridge.send(create({ code: rec.code, rewards: rec.rewards }));
    k.store.redeem.attach(rec.code, cmd.id);
    await k.sync();
    await k.sync({ acks: [cmd.id], events: [ev('cmd.result', { cmdId: cmd.id, ok: false, status: 'failed', detail: 'unknown rank "Nope"' })] });
    const saved = k.store.redeem.get(rec.code);
    assert.equal(stateOf(saved), 'failed');
    assert.equal(saved.detail, 'unknown rank "Nope"');
  });

  test('list: open codes newest first; revoked, used, expired and failed ones only with all', async () => {
    const k = await kit();
    const mk = (over = {}) => k.store.redeem.create({ rewards: REWARDS, uses: 1, expiresAt: k.now() + 60_000, by: '@mod', ...over });
    const a = mk();
    const b = mk({ expiresAt: k.now() + 10 });
    const c = mk();
    const d = mk();
    k.store.redeem.revoke(c.code, { by: '@mod' });
    k.store.redeem.setCreateResult(d.code, false, 'nope');
    const e = mk();
    k.store.redeem.applyRedeemed({ id: 'x', code: e.code, playerId: 'p', name: 'P', usesLeft: 0 });
    k.now.advance(1000);
    assert.deepEqual(k.store.redeem.list({ open: true }).map((r) => r.code), [a.code]);
    assert.deepEqual(k.store.redeem.list().map((r) => r.code), [e.code, d.code, c.code, b.code, a.code]);
    assert.deepEqual([b, c, d, e].map((r) => stateOf(k.store.redeem.get(r.code), k.now())), ['expired', 'revoked', 'failed', 'used']);
  });
});

import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { computeSignature, signRequest, verifyRequest } from '../src/bridge/auth.js';
import { SECRET, startKit } from './bridge.kit.js';

const kits = [];
async function kit(opts) {
  const k = await startKit(opts);
  kits.push(k);
  return k;
}
afterEach(async () => {
  while (kits.length) await kits.pop().close();
});

const body = (extra = {}) => ({ server: 'main', seq: 1, events: [], acks: [], ...extra });

describe('verifyRequest (pure)', () => {
  test('accepts a good signature and rejects tampering', () => {
    const raw = JSON.stringify(body());
    const h = Object.fromEntries(Object.entries(signRequest(SECRET, raw, { time: 1000_000_000_000, nonce: '0123456789abcdef' })).map(([k, v]) => [k.toLowerCase(), v]));
    assert.deepEqual(verifyRequest(h, raw, { secret: SECRET, now: 1000_000_000_000 }), {
      ok: true,
      time: 1000_000_000_000,
      nonce: '0123456789abcdef',
      rawNonce: '0123456789abcdef',
    });
    assert.equal(verifyRequest(h, `${raw} `, { secret: SECRET, now: 1000_000_000_000 }).reason, 'signature');
    assert.equal(verifyRequest(h, raw, { secret: `${SECRET}x`, now: 1000_000_000_000 }).reason, 'signature');
    assert.equal(verifyRequest({ ...h, 'x-sg-sig': h['x-sg-sig'].slice(2) }, raw, { secret: SECRET, now: 1000_000_000_000 }).reason, 'headers');
    assert.equal(verifyRequest({ ...h, 'x-sg-nonce': 'xyz' }, raw, { secret: SECRET, now: 1000_000_000_000 }).reason, 'headers');
    assert.equal(verifyRequest({ ...h, 'x-sg-time': ['1', '2'] }, raw, { secret: SECRET, now: 1000_000_000_000 }).reason, 'headers');
    assert.equal(verifyRequest(h, raw, { secret: SECRET, now: 1000_000_060_001 }).reason, 'skew');
  });

  test('old scheme 1 signature (recognised, refused) is hex HMAC-SHA256 of time\\nnonce\\nbody', async () => {
    const { createHmac } = await import('node:crypto');
    const expect = createHmac('sha256', SECRET).update('123\nabcdefabcdefabcd\n{"a":1}').digest('hex');
    assert.equal(computeSignature(SECRET, '123', 'abcdefabcdefabcd', '{"a":1}'), expect);
  });
});

describe('bridge HTTP auth', () => {
  test('signed request -> 200 with a signed response', async () => {
    const k = await kit();
    const res = await k.post(body());
    assert.equal(res.status, 200);
    assert.equal(res.signed, true, 'response carries a valid X-SG signature');
    assert.ok(Math.abs(Number(res.headers.get('x-sg-time')) - k.now()) < 1000);
    assert.match(res.headers.get('x-sg-nonce'), /^[0-9a-f]{16}$/);
    assert.ok(Array.isArray(res.json.commands));
    assert.equal(res.json.pollSeconds, 2);
  });

  test('missing headers, wrong secret, tampered body -> 401', async () => {
    const k = await kit();
    assert.deepEqual((await k.post(body(), { unsigned: true })).json, { error: 'unauthorized', reason: 'headers' });
    assert.equal((await k.post(body(), { secret: 'another-secret-that-is-long-enough-0000' })).json.reason, 'signature');
    assert.equal((await k.post(body(), { signBody: JSON.stringify(body({ seq: 2 })) })).json.reason, 'signature');
    assert.ok(k.log.lines.some((l) => /BRIDGE_SECRET here and "bridge_secret"/.test(l)), 'the log says how to fix it');
    assert.equal(k.store.queue.list().length, 0, 'nothing was processed');
  });

  test('clock skew window is 60 s each way', async () => {
    const k = await kit();
    assert.equal((await k.post(body(), { time: k.now() - 61_000 })).json.reason, 'skew');
    assert.equal((await k.post(body(), { time: k.now() + 61_000 })).json.reason, 'skew');
    assert.equal((await k.post(body(), { time: k.now() - 59_000 })).status, 200);
    assert.equal((await k.post(body(), { time: k.now() + 59_000 })).status, 200);
    assert.ok(k.log.lines.some((l) => /clocks differ by -61 s|clocks differ by 61 s/.test(l)));
  });

  test('a nonce works once, also across a restart', async () => {
    const k = await kit();
    const nonce = 'abcdef0123456789';
    assert.equal((await k.post(body(), { nonce })).status, 200);
    const replay = await k.post(body(), { nonce });
    assert.equal(replay.status, 401);
    assert.equal(replay.json.reason, 'replay');
    await k.restart();
    assert.equal((await k.post(body(), { nonce })).json.reason, 'replay');
    assert.equal((await k.post(body(), { nonce: 'ABCDEF0123456789' })).json.reason, 'replay', 'nonce case does not matter');
  });

  test('a bad request still uses up its nonce (no retry with the same signature)', async () => {
    const k = await kit();
    const nonce = '1111111111111111';
    assert.equal((await k.post('{oops', { nonce })).status, 400);
    assert.equal((await k.post('{oops', { nonce })).json.reason, 'replay');
  });

  test('10 failures block the address for 5 minutes - but a correctly signed request still gets through', async () => {
    const k = await kit();
    for (let i = 0; i < 10; i++) assert.equal((await k.post(body(), { unsigned: true })).status, 401);
    const blocked = await k.post(body(), { unsigned: true });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.match(blocked.json.message, /check bridge_secret and the server clock/, 'the 429 says what to check');
    assert.equal((await k.post(body(), { secret: 'another-secret-that-is-long-enough-0000' })).status, 429, 'bad signatures stay blocked');
    assert.ok(k.log.lines.some((l) => /blocked for 5 minutes/.test(l)));
    const real = await k.post(body());
    assert.equal(real.status, 200, 'someone sharing the BDS address cannot lock the real server out');
    assert.equal(real.signed, true);
    k.now.advance(5 * 60_000 + 1);
    assert.equal((await k.post(body(), { unsigned: true })).status, 401, 'the block ends');
  });

  test('behind a trusted proxy the block is per real client', async () => {
    const k = await kit({ config: { trustProxy: 1 } });
    for (let i = 0; i < 10; i++) await k.post(body(), { unsigned: true, headers: { 'x-forwarded-for': '203.0.113.9' } });
    assert.equal((await k.post(body(), { unsigned: true, headers: { 'x-forwarded-for': '203.0.113.9' } })).status, 429);
    assert.equal((await k.post(body(), { unsigned: true, headers: { 'x-forwarded-for': '198.51.100.7' } })).status, 401, 'another client is not blocked');
    assert.equal((await k.post(body(), { headers: { 'x-forwarded-for': '203.0.113.9' } })).status, 200, 'signed requests always pass');
  });

  test('unauthenticated requests are rate limited per IP (burst 60, 2/s); signed ones never', async () => {
    const k = await kit();
    const big = JSON.stringify(body({ events: [{ id: 'x', type: 'chat', name: 'a', text: 'x'.repeat(20_000) }] }));
    const statuses = [];
    for (let i = 0; i < 61; i++) statuses.push((await k.post(big)).status); // too large = never authenticated
    assert.deepEqual(statuses.slice(0, 60), Array(60).fill(413));
    assert.equal(statuses[60], 429);
    for (let i = 0; i < 70; i++) assert.equal((await k.post(body())).status, 200, `signed request ${i}`);
    k.now.advance(1000);
    assert.equal((await k.post(big)).status, 413, 'refills over time');
  });
});

describe('bridge HTTP bodies and routes', () => {
  test('body size cap -> 413', async () => {
    const k = await kit();
    const big = JSON.stringify(body({ events: [{ id: 'x', type: 'chat', name: 'a', text: 'x'.repeat(20_000) }] }));
    const res = await k.post(big);
    assert.equal(res.status, 413);
    assert.equal(res.json.error, 'too_large');
  });

  test('strict JSON and envelope validation -> 400', async () => {
    const k = await kit();
    const cases = [
      ['{not json', 'bad_json'],
      [Buffer.from([0x7b, 0xff, 0xfe, 0x7d]), 'bad_json'], // invalid UTF-8
      ['[]', 'bad_request'],
      ['null', 'bad_request'],
      [JSON.stringify({ server: 'main', events: [] }), 'bad_request'], // no seq
      [JSON.stringify(body({ seq: -1 })), 'bad_request'],
      [JSON.stringify(body({ server: 'bad server!' })), 'bad_request'],
      [JSON.stringify(body({ events: {} })), 'bad_request'],
      [JSON.stringify(body({ acks: [1] })), 'bad_request'],
      [JSON.stringify(body({ events: Array.from({ length: 201 }, (_, i) => ({ id: `e${i}`, type: 'leave' })) })), 'bad_request'],
    ];
    for (const [raw, error] of cases) {
      const res = await k.post(raw);
      const label = String(raw).slice(0, 60);
      assert.equal(res.status, 400, label);
      assert.equal(res.json.error, error, label);
      assert.equal(res.headers.get('x-sg-sig'), null, 'only 200 replies are signed');
    }
  });

  test('wrong server id is refused with a hint', async () => {
    const k = await kit();
    const res = await k.post(body({ server: 'lobby' }));
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'unknown_server');
    assert.match(res.json.message, /"main"/);
    await k.post(body({ server: 'lobby' }));
    const warned = k.log.lines.filter((l) => /server_id "lobby" but this bot is SERVER_ID "main"/.test(l));
    assert.equal(warned.length, 1, 'a misconfigured server polling every 2 s logs once a minute, not every poll');
  });

  test('routes: 404 / 405 / health / prefix', async () => {
    const k = await kit({ config: { bridgePrefix: '/sg' } });
    assert.equal((await k.post(body())).status, 200, 'prefixed sync path works');
    assert.equal((await k.post(body(), { path: '/bridge/v1/sync' })).status, 404);
    assert.equal((await k.post(body(), { method: 'GET' })).status, 405);
    const health = await k.post('', { method: 'GET', path: '/health' });
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { ok: true });
    assert.equal(health.headers.get('x-sg-sig'), null, 'health is not signed');
  });
});

// Security review fixes (bot-core): direction-bound signatures (no reflection), ASCII-only replies, only 200s
// signed, signed requests never blocked, X-Forwarded-For only from a private proxy, Docker host warning.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { afterEach, describe, test } from 'node:test';
import { asciiJson, computeSignature, replySignature, requestSignature, signReply, signRequest, verifyRequest } from '../src/bridge/auth.js';
import { isPrivateAddress, resolveClientIp } from '../src/bridge/ratelimit.js';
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
const lower = (h) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
const sigHeaders = (res) => ({
  'x-sg-time': res.headers.get('x-sg-time'),
  'x-sg-nonce': res.headers.get('x-sg-nonce'),
  'x-sg-sig': res.headers.get('x-sg-sig'),
});

describe('scheme 2 signatures', () => {
  test('exact strings: sgreq\\ntime\\nnonce\\nbody and sgres\\ntime\\nnonce\\nrequestNonce\\nbody', () => {
    const want = (s) => createHmac('sha256', SECRET).update(s).digest('hex');
    assert.equal(requestSignature(SECRET, '123', 'abcdefabcdefabcd', '{"a":1}'), want('sgreq\n123\nabcdefabcdefabcd\n{"a":1}'));
    assert.equal(
      replySignature(SECRET, '456', '0123456789abcdef', 'abcdefabcdefabcd', '{"commands":[]}'),
      want('sgres\n456\n0123456789abcdef\nabcdefabcdefabcd\n{"commands":[]}'),
    );
  });

  test('a request signature never verifies as anything else, and vice versa', () => {
    const raw = JSON.stringify(body());
    const t = 1_800_000_000_000;
    const asReply = lower({ 'X-SG-Time': String(t), 'X-SG-Nonce': '0123456789abcdef', 'X-SG-Sig': replySignature(SECRET, String(t), '0123456789abcdef', 'ffffffffffffffff', raw) });
    assert.equal(verifyRequest(asReply, raw, { secret: SECRET, now: t }).reason, 'signature', 'a reply is not a request');
    const old = lower(signRequest(SECRET, raw, { time: t, nonce: '0123456789abcdef', scheme: 1 }));
    assert.equal(verifyRequest(old, raw, { secret: SECRET, now: t }).reason, 'old_scheme', 'the old format is refused');
    const other = lower(signRequest('another-secret-that-is-long-enough-0000', raw, { time: t, nonce: '0123456789abcdef', scheme: 1 }));
    assert.equal(verifyRequest(other, raw, { secret: SECRET, now: t }).reason, 'signature', 'old format + wrong secret = bad signature');
  });

  test('the 200 reply is bound to the request nonce', async () => {
    const k = await kit();
    const res = await k.post(body());
    assert.equal(res.status, 200);
    assert.equal(res.signed, true);
    const h = sigHeaders(res);
    assert.notEqual(replySignature(SECRET, h['x-sg-time'], h['x-sg-nonce'], 'ffffffffffffffff', res.text), h['x-sg-sig'], 'other request nonce -> no match');
    assert.notEqual(computeSignature(SECRET, h['x-sg-time'], h['x-sg-nonce'], res.text), h['x-sg-sig'], 'not a scheme-1 signature');
    assert.notEqual(h['x-sg-nonce'], res.nonce);
    assert.throws(() => signReply(SECRET, '{}', {}), /request nonce/, 'a reply can only be signed for a request');
  });

  test('an outdated (scheme 1) link pack is refused with a clear hint', async () => {
    const k = await kit();
    const res = await k.post(body(), { scheme: 1 });
    assert.equal(res.status, 401);
    assert.equal(res.json.reason, 'old_scheme');
    assert.ok(k.log.lines.some((l) => /old build \(signature scheme 1\) - install the current SkyGenDiscordLink\.mcpack/.test(l)));
    assert.equal(k.store.queue.list().length, 0, 'nothing was processed');
  });
});

describe('no reflection, only 200s signed', () => {
  test('a signed 200 reply replayed to the bot as a request is refused', async () => {
    const k = await kit();
    const res = await k.post(body());
    const back = await fetch(`${k.url}/bridge/v1/sync`, { method: 'POST', headers: { 'content-type': 'application/json', ...sigHeaders(res) }, body: res.text });
    assert.equal(back.status, 401);
    assert.equal((await back.json()).reason, 'signature');
  });

  test('our own reply nonces are marked used (defence in depth)', async () => {
    const k = await kit();
    const res = await k.post(body());
    const replyNonce = res.headers.get('x-sg-nonce');
    const again = await k.post(body({ seq: 2 }), { nonce: replyNonce });
    assert.equal(again.status, 401);
    assert.equal(again.json.reason, 'replay');
  });

  test('401 / 413 / 429 / 400 replies carry no signature', async () => {
    const k = await kit();
    const replies = [
      await k.post(body(), { unsigned: true }),
      await k.post(JSON.stringify(body({ events: [{ id: 'x', type: 'chat', name: 'a', text: 'x'.repeat(20_000) }] }))),
      await k.post('{oops'),
    ];
    for (let i = 0; i < 10; i++) await k.post(body(), { unsigned: true });
    replies.push(await k.post(body(), { unsigned: true }));
    assert.deepEqual(replies.map((r) => r.status), [401, 413, 400, 429]);
    for (const r of replies) assert.equal(r.headers.get('x-sg-sig'), null, String(r.status));
  });
});

describe('ASCII-only replies', () => {
  test('non-ASCII chat and item names go out escaped; the signature covers those exact bytes', async () => {
    const k = await kit();
    k.bridge.send({ type: 'chat', author: 'Zoë', text: 'héllo 😀   ok' });
    k.bridge.send({ type: 'give.item', target: { name: 'Steve' }, item: 'diamond', amount: 1, name: 'Épée ★', lore: ['line ü'] });
    const res = await k.post(body());
    assert.equal(res.status, 200);
    assert.ok(/^[\x20-\x7e]*$/.test(res.text), `pure printable ASCII: ${res.text.slice(0, 120)}`);
    assert.equal(res.signed, true);
    const chat = res.json.commands.find((c) => c.type === 'chat');
    assert.equal(chat.author, 'Zoë');
    assert.match(chat.text, /^héllo 😀/);
    assert.equal(res.json.commands.find((c) => c.type === 'give.item').name, 'Épée ★');
  });

  test('asciiJson escapes every char >= 0x7f, including surrogate pairs and DEL', () => {
    const out = asciiJson({ s: 'a\u007fé😀' });
    assert.equal(out, '{"s":"a\\u007f\\u00e9\\ud83d\\ude00"}');
    assert.deepEqual(JSON.parse(out), { s: 'a\u007fé😀' });
  });
});

describe('client address', () => {
  test('isPrivateAddress', () => {
    for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '10.1.2.3', '172.17.0.1', '172.31.255.255', '192.168.1.5', '169.254.1.1', 'fd12:3456::1', 'fe80::1']) {
      assert.equal(isPrivateAddress(ip), true, ip);
    }
    for (const ip of ['8.8.8.8', '172.32.0.1', '172.15.0.1', '203.0.113.9', '::ffff:8.8.8.8', '2001:db8::1', '', undefined]) {
      assert.equal(isPrivateAddress(ip), false, String(ip));
    }
  });

  test('X-Forwarded-For counts only from a private proxy, and only with trustProxy', () => {
    assert.deepEqual(resolveClientIp('127.0.0.1', '203.0.113.9', 1), { ip: '203.0.113.9', ignoredHeader: false });
    assert.deepEqual(resolveClientIp('172.17.0.1', '1.1.1.1, 203.0.113.9', 1), { ip: '203.0.113.9', ignoredHeader: false }, 'Docker bridge peer, last hop');
    assert.deepEqual(resolveClientIp('198.51.100.20', '203.0.113.9', 1), { ip: '198.51.100.20', ignoredHeader: true }, 'a public peer cannot pick its address');
    assert.deepEqual(resolveClientIp('127.0.0.1', '203.0.113.9', 0), { ip: '127.0.0.1', ignoredHeader: false });
    assert.deepEqual(resolveClientIp('127.0.0.1', undefined, 1), { ip: '127.0.0.1', ignoredHeader: false });
  });
});

describe('Docker', () => {
  test('a loopback BRIDGE_HOST inside a container is warned about', async () => {
    const k = await kit({ config: { inContainer: true } });
    assert.ok(k.log.lines.some((l) => /BRIDGE_HOST=127\.0\.0\.1 inside Docker/.test(l)));
    const plain = await kit();
    assert.ok(!plain.log.lines.some((l) => /inside Docker/.test(l)), 'no warning outside a container');
  });
});

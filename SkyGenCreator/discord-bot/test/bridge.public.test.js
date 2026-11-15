// The website endpoint (bridge/public.js): GET /public/v1/site -> live status + the donation shop. Real HTTP on
// 127.0.0.1, a fake catalog reader built from the bot's built-in list, an injectable clock. No Discord, no network.
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { createPublicSite, groupOf, hexColor, plain, publicItem } from '../src/bridge/public.js';
import { DEFAULT_CATALOG } from '../src/donations/defaults.js';
import { captureLog, ev, makeClock, startKit, testConfig } from './bridge.kit.js';

const SITE = 'https://premium.example';
const PATH = '/public/v1/site';
const shopFile = () => ({ ok: true, pricesConfirmed: false, items: DEFAULT_CATALOG.items.filter((i) => i.enabled !== false) });

let kit;
afterEach(async () => {
  await kit?.close();
  kit = null;
});

/** A kit with the website endpoint on. opts: { prefix, loadShop } */
async function start({ prefix = '', loadShop = shopFile } = {}) {
  const now = makeClock();
  const log = captureLog();
  const config = testConfig({ bridgePrefix: prefix, publicSiteOrigins: [SITE] });
  const calls = { shop: 0 };
  const publicSite = createPublicSite({
    config,
    now,
    log,
    loadShop: () => {
      calls.shop += 1;
      return loadShop();
    },
  });
  kit = await startKit({ now, log, config: { bridgePrefix: prefix }, publicSite });
  kit.calls = calls;
  kit.get = async (headers = {}, path = `${prefix}${PATH}`, method = 'GET') => {
    const res = await fetch(`${kit.url}${path}`, { method, headers });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, headers: res.headers, text, json };
  };
  return kit;
}

describe('website endpoint: off unless configured', () => {
  test('no PUBLIC_SITE_ORIGINS -> no endpoint object and a plain 404', async () => {
    assert.equal(createPublicSite({ config: testConfig(), loadShop: shopFile }), null);
    kit = await startKit();
    const res = await fetch(`${kit.url}${PATH}`);
    assert.equal(res.status, 404);
    await res.text();
  });
});

describe('website endpoint: what it serves', () => {
  test('the shop from the catalog, with nothing staff-only or internal in it', async () => {
    await start();
    const res = await kit.get({ origin: SITE });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.shop.pricesConfirmed, false);
    assert.deepEqual(
      res.json.shop.items.map((i) => i.id),
      ['donator-1', 'donator-2', 'donator-3', 'custom-tag', 'tag-change', 'class-hollowborn', 'class-galeborn', 'class-starwright'],
    );
    const [d1, , , tag, , hollow] = res.json.shop.items;
    assert.deepEqual(Object.keys(d1), ['id', 'name', 'price', 'color', 'about', 'perks', 'group']);
    assert.equal(d1.price, '$4.99');
    assert.equal(d1.color, '#55ff55');
    assert.equal(d1.group, 'Donator ranks');
    assert.equal(tag.group, 'Custom chat tags');
    assert.equal(hollow.group, 'Classes');
    for (const item of res.json.shop.items) {
      assert.ok(item.perks.length > 0, `${item.id} has perks`);
      assert.ok(!/\*\*|`/.test(`${item.about} ${item.perks.join(' ')}`), `${item.id}: markdown is gone`);
    }
    for (const internal of ['staffNote', 'discordRole', 'chatRank', '"package"', 'class_hollowborn', 'donator_1', 'LEVEL DONATOR', 'Never a staff title']) {
      assert.ok(!res.text.includes(internal), `"${internal}" stays behind`);
    }
  });

  test('the live player count follows the Minecraft server, and no names are given out', async () => {
    await start();
    let res = await kit.get({ origin: SITE });
    assert.deepEqual(res.json.server, { online: false, players: 0, max: null, updatedAt: null });
    await kit.sync({ events: [ev('status', { online: ['Steve', 'Alex', 'Sam'], max: 20, tps: 19.9 })] });
    await kit.settle();
    kit.now.advance(11_000); // past the browser cache window; the status itself is never cached by the bot
    res = await kit.get({ origin: SITE });
    assert.equal(res.json.server.online, true);
    assert.equal(res.json.server.players, 3);
    assert.equal(res.json.server.max, 20);
    assert.ok(!res.text.includes('Steve') && !res.text.includes('Alex'), 'player names are never published');
  });

  test('a broken catalog file -> shop is null (the site keeps its own list), status still served, one warning', async () => {
    await start({ loadShop: () => ({ ok: false, error: 'not valid JSON: Unexpected token (line 3, column 1)' }) });
    const res = await kit.get();
    assert.equal(res.status, 200);
    assert.equal(res.json.shop, null);
    assert.equal(res.json.server.online, false);
    kit.now.advance(11_000);
    await kit.get();
    assert.equal(kit.log.lines.filter((l) => /donation catalog can't be read/.test(l)).length, 1, 'warned once, not on every request');
  });

  test('the catalog is read at most every 10 seconds', async () => {
    await start();
    await kit.get();
    await kit.get();
    assert.equal(kit.calls.shop, 1);
    kit.now.advance(10_500);
    await kit.get();
    assert.equal(kit.calls.shop, 2);
  });

  test('BRIDGE_PATH_PREFIX is honoured', async () => {
    await start({ prefix: '/sg' });
    assert.equal((await kit.get({}, '/sg/public/v1/site')).status, 200);
    assert.equal((await kit.get({}, '/public/v1/site')).status, 404);
  });
});

describe('website endpoint: browsers, methods and limits', () => {
  test('CORS: only the configured website gets Access-Control-Allow-Origin', async () => {
    await start();
    const ok = await kit.get({ origin: SITE });
    assert.equal(ok.headers.get('access-control-allow-origin'), SITE);
    assert.match(ok.headers.get('vary'), /Origin/i);
    assert.match(ok.headers.get('cache-control'), /public, max-age=10/);
    const other = await kit.get({ origin: 'https://evil.example' });
    assert.equal(other.headers.get('access-control-allow-origin'), null, 'another site is not allowed to read it from a browser');
    assert.equal(other.status, 200, 'curl and server-side tools still work');
  });

  test('OPTIONS preflight answers 204 and POST is refused', async () => {
    await start();
    const pre = await kit.get({ origin: SITE, 'access-control-request-method': 'GET' }, `${PATH}`, 'OPTIONS');
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), SITE);
    const post = await kit.get({ origin: SITE }, PATH, 'POST');
    assert.equal(post.status, 405);
    assert.match(post.headers.get('allow'), /GET/);
  });

  test('one address is rate limited (30 burst), with Retry-After', async () => {
    await start();
    for (let i = 0; i < 30; i += 1) assert.equal((await kit.get()).status, 200, `request ${i + 1}`);
    const limited = await kit.get();
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  });

  test('the signed bridge still works, and a flood on the website path never blocks it', async () => {
    await start();
    for (let i = 0; i < 40; i += 1) await kit.get();
    const reply = await kit.sync({ events: [ev('status', { online: ['Steve'], max: 10, tps: 20 })] });
    assert.ok(Array.isArray(reply.commands), 'a normal signed reply (on first contact the bot asks for the package list)');
    assert.equal(reply.pollSeconds, 2);
    await kit.settle();
    kit.now.advance(11_000);
    assert.equal((await kit.get()).json.server.players, 1, 'and the status it carried shows on the website endpoint');
  });
});

describe('website endpoint: helpers', () => {
  test('plain() turns Discord markdown into page text', () => {
    assert.equal(plain('**Free Will:** use any 2 actives\n*Step off the edge.*  `x`', 200), 'Free Will: use any 2 actives Step off the edge. x');
    assert.equal(plain('a'.repeat(50), 10).length, 10);
    assert.equal(plain(null, 10), '');
  });

  test('hexColor() takes a number or #RRGGBB and falls back to gold', () => {
    assert.equal(hexColor(0x55ff55), '#55ff55');
    assert.equal(hexColor('#55FFFF'), '#55ffff');
    for (const bad of ['red', '#fff', null, -1, 0x1000000, 'url(javascript:alert(1))']) assert.equal(hexColor(bad), '#f2b63d', String(bad));
  });

  test('groupOf() sorts items into the shop sections', () => {
    assert.equal(groupOf({ id: 'donator-9' }), 'Donator ranks');
    assert.equal(groupOf({ id: 'class-new' }), 'Classes');
    assert.equal(groupOf({ id: 'custom-tag' }), 'Custom chat tags');
    assert.equal(groupOf({ id: 'something-else' }), 'More');
  });

  test('publicItem() keeps only the public fields', () => {
    const out = publicItem({ id: 'x', name: 'X', price: '$1', color: 1, about: 'a', perks: ['p'], staffNote: 'secret', discordRole: 'R', package: 'donator_1', chatRank: { name: 'X' } });
    assert.deepEqual(Object.keys(out), ['id', 'name', 'price', 'color', 'about', 'perks', 'group']);
  });
});

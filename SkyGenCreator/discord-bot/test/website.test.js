// The website (../website/index.html) against the REAL bot endpoint: the page's own script runs in a tiny stub
// DOM and fetches GET /public/v1/site over real HTTP from a real bridge on 127.0.0.1. Guards the contract between
// the two (field names, colours, groups, price changes, offline fallback). Skipped when the website folder is not
// next to the bot folder. No browser, no Discord, no network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, test } from 'node:test';
import { createPublicSite } from '../src/bridge/public.js';
import { DEFAULT_CATALOG } from '../src/donations/defaults.js';
import { captureLog, ev, makeClock, startKit, testConfig } from './bridge.kit.js';

const PAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'website', 'index.html');
const SKIP = !fs.existsSync(PAGE) && 'the website folder is not next to the bot folder';
const SITE = 'https://premium.example';

class El {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.className = '';
    this.hidden = false;
    this.style = { props: {}, setProperty: (k, v) => (this.style.props[k] = v) };
    this._text = '';
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  appendChild(c) {
    this.children.push(c);
    return c;
  }
  addEventListener() {}
  all(cls) {
    const out = this.className.split(' ').includes(cls) ? [this] : [];
    return out.concat(...this.children.map((c) => (c.all ? c.all(cls) : [])));
  }
}

/** Run the page's script. -> { ids, ctx, settle() } */
function runPage(apiUrl) {
  const html = fs.readFileSync(PAGE, 'utf8').replace('api: ""', `api: ${JSON.stringify(apiUrl)}`);
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
  const ids = { shopGroups: new El('div'), ipText: new El('span'), copyBtn: new El('button'), liveStatus: new El('p'), priceNote: new El('span') };
  ids.liveStatus.hidden = true;
  const document = {
    getElementById: (id) => ids[id] ?? null,
    createElement: (tag) => new El(tag),
    createTextNode: (t) => ({ textContent: String(t) }),
    querySelectorAll: () => [],
    body: { scrollHeight: 0 },
  };
  const ctx = vm.createContext({
    document, fetch, AbortController, setTimeout, clearTimeout, setInterval: () => 0,
    navigator: {}, innerHeight: 0, scrollY: 0, addEventListener() {},
  });
  ctx.window = ctx;
  vm.runInContext(code, ctx);
  const settle = async (done, ms = 3000) => {
    const t0 = Date.now();
    while (!done() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 10));
  };
  return { ids, ctx, settle };
}

const cards = (ids) => ids.shopGroups.all('item');
const titles = (ids) => ids.shopGroups.children.map((g) => g.children[0].textContent);
const priceOf = (card) => card.all('price')[0].textContent;
const nameOf = (card) => card.children[0].textContent;

let kit;
afterEach(async () => {
  await kit?.close();
  kit = null;
});

async function startBot(loadShop) {
  const now = makeClock();
  const log = captureLog();
  const publicSite = createPublicSite({ config: testConfig({ publicSiteOrigins: [SITE] }), now, log, loadShop });
  kit = await startKit({ now, log, publicSite });
  return `${kit.url}/public/v1/site`;
}
const catalog = (over = {}) => ({ ok: true, pricesConfirmed: false, items: DEFAULT_CATALOG.items.filter((i) => i.enabled !== false), ...over });

describe('website <-> bot', { skip: SKIP }, () => {
  test('no api set: the page is static, shows its own shop and never calls the bot', async () => {
    const calls = [];
    const page = runPage('');
    page.ctx.fetch = (...a) => calls.push(a);
    assert.deepEqual(titles(page.ids), ['Donator ranks', 'Custom chat tags', 'Classes']);
    assert.equal(cards(page.ids).length, 8);
    assert.equal(page.ids.liveStatus.hidden, true);
    assert.equal(calls.length, 0);
  });

  test('the shop, prices and player count come from the bot', async () => {
    const edited = DEFAULT_CATALOG.items.map((i) => (i.id === 'donator-1' ? { ...i, price: '$5.49' } : i));
    const url = await startBot(() => catalog({ items: edited, pricesConfirmed: true }));
    await kit.sync({ events: [ev('status', { online: ['Steve', 'Alex', 'Sam'], max: 20, tps: 20 })] });
    await kit.settle();

    const page = runPage(url);
    await page.settle(() => !page.ids.liveStatus.hidden && page.ctx.shopFromBot);

    assert.equal(page.ids.liveStatus.hidden, false);
    assert.equal(page.ids.liveStatus.textContent, '3 / 20 players online');
    assert.ok(!page.ids.liveStatus.className.includes('off'));
    assert.deepEqual(titles(page.ids), ['Donator ranks', 'Custom chat tags', 'Classes'], 'same sections, same order as the static list');
    assert.equal(cards(page.ids).length, 8);
    const d1 = cards(page.ids).find((c) => nameOf(c) === 'Donator I');
    assert.equal(priceOf(d1), '$5.49', 'a price changed in donations.json shows on the site');
    assert.equal(d1.style.props['--c'], '#55ff55');
    assert.equal(d1.all('ref')[0].textContent, 'Ticket ref: donator-1', 'buyers quote the same ref the bot posts');
    assert.ok(d1.all('tagline')[0].textContent.startsWith('The first tier'));
    assert.equal(page.ids.shopGroups.children[2].children[1].textContent.slice(0, 9), 'Every cla', 'the Classes note is kept');
    assert.equal(page.ids.priceNote.hidden, true, 'prices confirmed -> "Prices are not final" goes away');
  });

  test('server offline is shown as offline', async () => {
    const url = await startBot(() => catalog());
    const page = runPage(url);
    await page.settle(() => !page.ids.liveStatus.hidden);
    assert.equal(page.ids.liveStatus.textContent, 'Server offline');
    assert.ok(page.ids.liveStatus.className.includes('off'));
    assert.equal(page.ids.priceNote.hidden, false, 'prices not confirmed -> the note stays');
  });

  test('a bot that is down or has a broken catalog leaves the static page untouched', async () => {
    const down = runPage('http://127.0.0.1:9/public/v1/site');
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(down.ids.liveStatus.hidden, true);
    assert.equal(cards(down.ids).length, 8);

    const url = await startBot(() => ({ ok: false, error: 'not valid JSON' }));
    const broken = runPage(url);
    await broken.settle(() => !broken.ids.liveStatus.hidden);
    assert.equal(broken.ids.liveStatus.textContent, 'Server offline', 'status still works');
    assert.equal(broken.ctx.shopFromBot, false);
    assert.equal(cards(broken.ids).length, 8, 'the built-in shop stays');
  });

  test('hostile catalog values cannot inject markup or CSS', async () => {
    const evil = [{ ...DEFAULT_CATALOG.items[0], name: '<img src=x onerror=alert(1)>', color: 'red;background:url(//evil)' }];
    const url = await startBot(() => catalog({ items: evil }));
    const page = runPage(url);
    await page.settle(() => page.ctx.shopFromBot);
    const [card] = cards(page.ids);
    assert.equal(nameOf(card), '<img src=x onerror=alert(1)>', 'shown as plain text (the page only uses textContent)');
    assert.equal(card.style.props['--c'], '#f2b63d');
  });
});

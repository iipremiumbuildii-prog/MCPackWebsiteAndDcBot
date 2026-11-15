// The website's read-only endpoint: GET {prefix}/public/v1/site -> the live server status and the donation shop.
// OFF unless PUBLIC_SITE_ORIGINS lists the website's address (createPublicSite returns null then and the bridge
// answers 404 as before). Nothing here can change anything: no secrets, no player names, no staff notes, no
// Discord role names, no in-game package ids - only what the shop page shows and how many players are online.
//
// createPublicSite({ config, loadShop, log?, now? }) -> { path, handle(req, res, { ip, status, send }), sweep() } | null
//   loadShop() -> the donation catalog as catalog.js loadCatalog() returns it ({ ok, pricesConfirmed, items } or
//   { ok: false }). It is passed in (not imported) so the bridge stays free of Discord code; the answer is cached 10 s.
//   status() -> bridge.status();  send(res, code, obj, { headers }) -> the bridge's own JSON writer.
// Browsers may read it only from the addresses in config.publicSiteOrigins (CORS); curl works for everybody.
import { silentLogger } from '../logger.js';
import { createRateLimiter } from './ratelimit.js';

export const SITE_PATH = '/public/v1/site';
const SHOP_CACHE_MS = 10_000;
const BROWSER_CACHE_SECONDS = 10;
const DEFAULT_COLOR = '#f2b63d';

/** Discord markdown -> plain text for a web page (**bold**, *italic*, `code`, line breaks). */
export function plain(text, max) {
  return String(text ?? '')
    .replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    .replace(/\*([\s\S]+?)\*/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** A number (0xRRGGBB) or "#RRGGBB" -> "#rrggbb"; anything else -> the default gold. */
export function hexColor(c) {
  if (Number.isInteger(c) && c >= 0 && c <= 0xffffff) return `#${c.toString(16).padStart(6, '0')}`;
  const s = String(c ?? '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : DEFAULT_COLOR;
}

/** The section of the shop page an item belongs to (by its id). */
export function groupOf(item) {
  const id = String(item.id ?? '');
  if (id.startsWith('donator-')) return 'Donator ranks';
  if (id.startsWith('class-')) return 'Classes';
  if (id.includes('tag')) return 'Custom chat tags';
  return 'More';
}

/** One catalog item -> what the website may show. Staff notes, roles, chat ranks and packages stay behind. */
export function publicItem(item) {
  return {
    id: String(item.id),
    name: plain(item.name, 80),
    price: plain(item.price, 40),
    color: hexColor(item.color),
    about: plain(item.about, 600),
    perks: (Array.isArray(item.perks) ? item.perks : []).slice(0, 10).map((p) => plain(p, 300)).filter(Boolean),
    group: groupOf(item),
  };
}

export function createPublicSite({ config, loadShop, log = silentLogger, now = Date.now }) {
  const origins = new Set(config?.publicSiteOrigins ?? []);
  if (!origins.size) return null;
  if (typeof loadShop !== 'function') throw new TypeError('createPublicSite needs loadShop()');
  const path = `${config.bridgePrefix ?? ''}${SITE_PATH}`;
  const limiter = createRateLimiter({ capacity: 30, perSecond: 1, now });
  let cached = null; // { at, shop }
  let lastProblem = '';

  /** { pricesConfirmed, items } | null (a broken catalog file: the website keeps its built-in list). */
  function shop() {
    const t = now();
    if (cached && t - cached.at < SHOP_CACHE_MS) return cached.shop;
    let view = null;
    try {
      const res = loadShop();
      if (res?.ok) view = { pricesConfirmed: res.pricesConfirmed === true, items: res.items.map(publicItem) };
      else if (lastProblem !== String(res?.error)) log.warn(`website endpoint: the donation catalog can't be read (${String(res?.error ?? 'unknown').slice(0, 200)}) - the site keeps its own list`);
      lastProblem = res?.ok ? '' : String(res?.error);
    } catch (err) {
      log.error('website endpoint: reading the donation catalog failed:', err);
    }
    cached = { at: t, shop: view };
    return view;
  }

  function serverView(status) {
    const s = status();
    const connected = Boolean(s.connected);
    return {
      online: connected,
      players: connected && Array.isArray(s.online) ? s.online.length : 0,
      max: connected && Number.isInteger(s.max) ? s.max : null,
      updatedAt: s.statusAt ?? null,
    };
  }

  function handle(req, res, { ip, status, send }) {
    const origin = req.headers.origin;
    const headers = { Vary: 'Origin' };
    if (origin && origins.has(String(origin).toLowerCase())) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'GET, HEAD, OPTIONS';
      headers['Access-Control-Max-Age'] = '600';
    }
    req.resume();
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...headers, 'Content-Length': 0 });
      return res.end();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, { error: 'method_not_allowed' }, { headers: { ...headers, Allow: 'GET, HEAD, OPTIONS' } });
    }
    const waitMs = limiter.take(ip);
    if (waitMs) return send(res, 429, { error: 'rate_limited' }, { headers: { ...headers, 'Retry-After': String(Math.ceil(waitMs / 1000)) } });
    const body = { ok: true, at: now(), server: serverView(status), shop: shop() };
    return send(res, 200, body, { headers: { ...headers, 'Cache-Control': `public, max-age=${BROWSER_CACHE_SECONDS}` } });
  }

  return { path, handle, sweep: () => limiter.sweep() };
}

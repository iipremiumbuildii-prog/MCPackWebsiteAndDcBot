// The "inv.data" event: the game's answer to an "inv.see" command (/invsee), a player's inventory in the
// main pack's compact format (BP/scripts/discord/invsee.js, DISCORD_CONTRACT.md):
//   { cmdId, name, pid?, live, taken, inv: [Item], eq: [Item], ec?: [Item], ecNote?, note?, trim?, cut? }
//   note = something the reply must say (e.g. a combat log dropped part of an offline player's inventory)
//   Item = { s: slot, t: type id ("minecraft:" left out), n?: amount, nm?: name tag, e?: [[enchant, level]],
//            sg?: [[SG enchant, level]], d?: [damage, max durability], g?: 1 (glint) }
// inv slots 0-35 (0-8 hotbar), ec 0-26, eq "head" | "chest" | "legs" | "feet" | "offhand".
// Strict like every other validator: a fresh object with only these fields, every value checked; a bad
// item is a bad event (the game never sends one). The helpers come from protocol.js so the errors match.

export const INV_SLOTS = 36;
export const EC_SLOTS = 27;
export const EQUIP_SLOTS = Object.freeze(["head", "chest", "legs", "feet", "offhand"]);
// Another add-on's items may use capitals: refusing one would lose the whole inventory.
const ITEM_ID = /^([A-Za-z0-9_.-]+:)?[A-Za-z0-9_./-]+$/;
const ENCH_ID = /^[A-Za-z0-9_.:-]{1,48}$/;
const MAX_LIST = 12;

/** h = { text, int, fail, playerName, playerId } from protocol.js. Returns the clean event fields. */
export function invData(e, h) {
  const list = (v, field, max, slot) => {
    if (v == null) return [];
    if (!Array.isArray(v) || v.length > max) h.fail(`${field} must be a list of up to ${max} items`);
    const seen = new Set();
    return v.map((it, i) => {
      const out = item(it, `${field}[${i}]`, slot);
      if (seen.has(out.s)) h.fail(`${field}[${i}] repeats slot ${out.s}`);
      seen.add(out.s);
      return out;
    });
  };
  const pairs = (v, field) => {
    if (!Array.isArray(v) || v.length > MAX_LIST) h.fail(`${field} must be up to ${MAX_LIST} [id, level] pairs`);
    return v.map((p, i) => {
      if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'string' || !ENCH_ID.test(p[0])) h.fail(`${field}[${i}] must be [id, level]`);
      return [p[0].replace(/^minecraft:/, ''), h.int(p[1], `${field}[${i}] level`, 1, 32767)];
    });
  };
  const item = (it, field, slot) => {
    if (!it || typeof it !== 'object' || Array.isArray(it)) h.fail(`${field} must be an item`);
    const out = { s: slot(it.s, `${field}.s`) };
    if (typeof it.t !== 'string' || it.t.length > 100 || !ITEM_ID.test(it.t)) h.fail(`${field}.t must be an item id`);
    out.t = it.t.includes(':') ? it.t : `minecraft:${it.t}`;
    out.n = it.n == null ? 1 : h.int(it.n, `${field}.n`, 1, 255);
    if (it.nm != null && it.nm !== '') out.nm = h.text(it.nm, `${field}.nm`, 0, 50);
    if (it.e != null) out.e = pairs(it.e, `${field}.e`);
    if (it.sg != null) out.sg = pairs(it.sg, `${field}.sg`);
    if (it.d != null) {
      if (!Array.isArray(it.d) || it.d.length !== 2) h.fail(`${field}.d must be [damage, max]`);
      const max = h.int(it.d[1], `${field}.d max`, 1, 1_000_000);
      out.d = [h.int(it.d[0], `${field}.d damage`, 0, max), max];
    }
    if (it.g != null && it.g !== 0 && it.g !== false) out.g = 1;
    return out;
  };
  const index = (max) => (v, field) => h.int(v, field, 0, max - 1);
  const equip = (v, field) => {
    if (!EQUIP_SLOTS.includes(v)) h.fail(`${field} must be one of ${EQUIP_SLOTS.join(', ')}`);
    return v;
  };

  const out = {
    cmdId: h.text(e.cmdId, 'cmdId', 1, 64),
    name: h.playerName(e.name),
    live: e.live === true,
    taken: e.taken == null ? 0 : h.int(e.taken, 'taken', 0, 8_640_000_000_000_000),
    inv: list(e.inv, 'inv', INV_SLOTS, index(INV_SLOTS)),
    eq: list(e.eq, 'eq', EQUIP_SLOTS.length, equip),
  };
  if (e.pid != null && e.pid !== '') out.pid = h.playerId(e.pid, 'pid');
  if (e.ec != null) out.ec = list(e.ec, 'ec', EC_SLOTS, index(EC_SLOTS));
  if (e.ecNote != null && e.ecNote !== '') out.ecNote = h.text(e.ecNote, 'ecNote', 0, 120);
  if (e.note != null && e.note !== '') out.note = h.text(e.note, 'note', 0, 160);
  if (e.trim != null) out.trim = h.int(e.trim, 'trim', 0, 3);
  if (e.cut != null) out.cut = h.int(e.cut, 'cut', 0, INV_SLOTS);
  return out;
}

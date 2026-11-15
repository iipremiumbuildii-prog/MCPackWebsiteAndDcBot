// Replay protection that survives restarts: request nonces (kept 5 minutes, which covers the +-60 s clock
// window twice over) and recently processed game event keys (kept 1 hour) so a re-sent sync never applies
// an event twice.
export const NONCE_TTL_MS = 5 * 60_000;
export const EVENT_TTL_MS = 60 * 60_000;
const MAX_NONCES = 50_000;
const MAX_EVENTS = 20_000;

export function createSeen(file, { now }) {
  const loaded = file.load();
  const valid = ([, at]) => Number.isFinite(at);
  const nonces = new Map(Object.entries(loaded?.nonces ?? {}).filter(valid));
  const events = new Map(Object.entries(loaded?.events ?? {}).filter(valid));
  file.serialize(() => ({ v: 1, nonces: Object.fromEntries(nonces), events: Object.fromEntries(events) }));

  function prune(map, ttl, max) {
    const t = now();
    for (const [k, at] of map) {
      // Maps iterate in insertion order, so the oldest entries come first.
      if (t - at < ttl && map.size <= max) break;
      map.delete(k);
    }
  }

  return {
    /** true = first time this nonce is seen (now remembered); false = replay. */
    nonce(nonce) {
      prune(nonces, NONCE_TTL_MS, MAX_NONCES);
      const key = String(nonce).toLowerCase();
      if (nonces.has(key)) return false;
      nonces.set(key, now());
      file.touch();
      return true;
    },
    /** true = first time this event key is seen (now remembered); false = duplicate. */
    event(key) {
      prune(events, EVENT_TTL_MS, MAX_EVENTS);
      const k = String(key);
      if (events.has(k)) return false;
      events.set(k, now());
      file.touch();
      return true;
    },
  };
}

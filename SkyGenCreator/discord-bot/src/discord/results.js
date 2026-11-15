// Waits for the game's cmd.result for one command id, so a staff reply can say "Delivered" instead of
// "queued" when the server answers quickly. Results that arrive before anyone waits are kept for a minute.

const KEEP_MS = 60 * 1000;

export function createResults({ defaultMs = 15000 } = {}) {
  const waiters = new Map();
  const recent = new Map();

  function prune(now) {
    for (const [id, hit] of recent) {
      if (now - hit.at > KEEP_MS) recent.delete(id);
      else break;
    }
  }

  function handle(evt) {
    if (!evt || typeof evt.cmdId !== "string") return;
    const now = Date.now();
    prune(now);
    if (!recent.has(evt.cmdId)) recent.set(evt.cmdId, { evt, at: now });
    const list = waiters.get(evt.cmdId);
    if (!list) return;
    waiters.delete(evt.cmdId);
    for (const done of list) done(evt);
  }

  /** Resolves with the first result event for cmdId, or null after ms. */
  function wait(cmdId, ms = defaultMs) {
    const hit = recent.get(cmdId);
    if (hit) return Promise.resolve(hit.evt);
    return new Promise((resolve) => {
      const done = (evt) => {
        clearTimeout(timer);
        resolve(evt);
      };
      const timer = setTimeout(() => {
        const list = waiters.get(cmdId);
        if (list) {
          const rest = list.filter((d) => d !== done);
          if (rest.length) waiters.set(cmdId, rest);
          else waiters.delete(cmdId);
        }
        resolve(null);
      }, ms);
      timer.unref?.();
      const list = waiters.get(cmdId) ?? [];
      list.push(done);
      waiters.set(cmdId, list);
    });
  }

  return { handle, wait, pending: () => waiters.size };
}

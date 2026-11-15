// Key/value settings (log channel, staff role, toggles, cached package list...). Values must be JSON-safe;
// get() returns a copy so callers can never mutate the stored value by accident.
const MAX_BYTES = 512 * 1024;

export function createSettings(file) {
  const values = new Map(Object.entries(file.load()?.values ?? {}));
  file.serialize(() => ({ v: 1, values: Object.fromEntries(values) }));

  return {
    get(key, fallback) {
      const k = String(key);
      return values.has(k) ? structuredClone(values.get(k)) : fallback;
    },
    /** Store a JSON-safe value; undefined or null removes the key. Returns the stored value. */
    set(key, value) {
      const k = String(key ?? '');
      if (!k || k.length > 100) throw new TypeError('setting key must be 1-100 characters');
      if (value === undefined || value === null) {
        if (values.delete(k)) file.touch();
        return undefined;
      }
      const json = JSON.stringify(value);
      if (json === undefined) throw new TypeError(`setting "${k}" is not JSON-serializable`);
      const clean = JSON.parse(json);
      const before = values.get(k);
      values.set(k, clean);
      if (JSON.stringify(Object.fromEntries(values)).length > MAX_BYTES) {
        if (before === undefined) values.delete(k);
        else values.set(k, before);
        throw new RangeError('settings are too large');
      }
      file.touch();
      return structuredClone(clean);
    },
    delete(key) {
      return this.set(key, undefined);
    },
    all() {
      return structuredClone(Object.fromEntries(values));
    },
  };
}

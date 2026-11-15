// Console output for the BDS log, prefixed, with per-key throttling so an unreachable bot cannot
// flood the server console (one line per key per window, plus a "N more like this" count).
// Never pass the bridge secret (or a request body containing it) to these functions.
import { LOG_PREFIX } from "./version.js";

export function makeLog(sink = console, clock = Date.now) {
    const last = new Map();
    const out = (level, msg) => {
        try {
            (sink[level] ?? sink.log).call(sink, `${LOG_PREFIX} ${msg}`);
        } catch {
            // console unavailable - nothing sensible to do
        }
    };
    return {
        info: (msg) => out("log", msg),
        warn: (msg) => out("warn", msg),
        error: (msg) => out("error", msg),
        /** At most one line per `key` per `everyMs`; returns true when it printed. */
        throttled(key, level, msg, everyMs = 60000) {
            const now = clock();
            const prev = last.get(key);
            if (prev && now - prev.at < everyMs) {
                prev.suppressed++;
                return false;
            }
            const extra = prev?.suppressed ? ` (${prev.suppressed} more like this since)` : "";
            last.set(key, { at: now, suppressed: 0 });
            out(level, msg + extra);
            return true;
        },
        forget(key) {
            last.delete(key);
        },
    };
}

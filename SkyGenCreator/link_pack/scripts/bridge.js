// The sync loop: POST {bridge_url}/bridge/v1/sync with queued Events + acks, signed with the
// shared secret; verify the bot's signed reply; hand its Commands to the relay. One request in
// flight at a time. Success -> next sync after pollSeconds (0.5 s when more is waiting).
// Failure -> exponential backoff with jitter, capped at 60 s. Protocol: DISCORD_CONTRACT.md.
// A reply only counts when its signature covers THIS request's nonce (crypto.js signReply), so an
// echo of our own request or a reply meant for another request is refused.
//
// Everything engine-specific is injected (net = @minecraft/server-net, timers = system.runTimeout
// wrapper, clock = Date.now) so test/ can drive it against a real local HTTP server.
import { randomHex, safeEqualHex, signReply, signRequest, utf8Encode } from "./crypto.js";
import { asciiJson } from "./frames.js";

export const DEFAULT_POLL_SECONDS = 2;
export const MAX_COMMANDS_PER_SYNC = 25;
export const MAX_EVENTS_PER_SYNC = 50;
export const MAX_ACKS_PER_SYNC = 200;
export const REQUEST_TIMEOUT_S = 10;
export const MAX_BACKOFF_MS = 60000;
const TIME_WINDOW_MS = 60000;
const NONCE_TTL_MS = 5 * 60000;
const FAST_FOLLOW_MS = 500;
const MIN_BODY_CHARS = 2000;

const errName = (e) => (e && (e.constructor?.name || e.name)) || "";
const isA = (e, net, name) => (typeof net[name] === "function" && e instanceof net[name]) || errName(e) === name;

// The bot's 401 body is { error: "unauthorized", reason }. It is unsigned, so it only picks the hint
// text shown to the owner - it never changes what is accepted.
const REJECT_HINTS = {
    signature: "bridge_secret is not the bot's BRIDGE_SECRET (they must be identical)",
    skew: "this server's clock is more than 60 s off the bot's - fix the time on one of them",
    old_scheme: "this link pack and the bot are different releases - install the pack that matches the bot",
    replay: "the bot saw this request before (replayed or duplicated)",
    headers: "the bot could not read the signature headers - is something between them rewriting requests?",
};

function rejectHint(body) {
    try {
        const reason = typeof body === "string" && body.length < 2000 ? JSON.parse(body)?.reason : undefined;
        return typeof reason === "string" && Object.prototype.hasOwnProperty.call(REJECT_HINTS, reason) ? REJECT_HINTS[reason] : undefined;
    } catch {
        return undefined;
    }
}

/** Response headers -> { lower-case key: string value } (first occurrence wins). */
// On a real BDS (1.26.5x) iterating the native header array with for...of threw (stack only, no
// message), so: index loop, and every read on its own try - one unreadable header can't break the sync.
let headerShapeLogged = false;
function headerMap(headers, log) {
    const map = {};
    let count = 0;
    try {
        count = headers && typeof headers.length === "number" ? headers.length : 0;
    } catch {
        count = 0;
    }
    const shape = [];
    for (let i = 0; i < count; i++) {
        let h;
        let key;
        let value;
        try {
            h = headers[i];
            key = h?.key;
        } catch {
            continue;
        }
        try {
            value = h.value;
        } catch {
            value = undefined;
        }
        if (shape.length < 8) shape.push(`${typeof key === "string" ? key : typeof key}=${typeof value}`);
        if (typeof key !== "string") continue;
        let text;
        try {
            text = typeof value === "string" ? value : String(value);
        } catch {
            continue;
        }
        const k = key.toLowerCase();
        if (!(k in map)) map[k] = text;
    }
    if (!headerShapeLogged && log) {
        headerShapeLogged = true;
        log.info(`reply headers seen (${count}): ${shape.join(", ") || "none"}`);
    }
    return map;
}

/**
 * @param {{
 *   net: typeof import("@minecraft/server-net"),
 *   config: { url: string, secret: string, serverId: string },
 *   outbox: import("./outbox.js").Outbox,
 *   onCommands: (commands: object[]) => void,
 *   clock: () => number,
 *   random?: () => number,
 *   timers: { after: (ms: number, fn: () => void) => number, cancel: (handle: number) => void },
 *   log: ReturnType<typeof import("./log.js").makeLog>,
 *   version: string,
 *   boot: string,
 * }} deps
 */
export function createBridge({ net, config, outbox, onCommands, clock, random = Math.random, timers, log, version, boot }) {
    const secret = utf8Encode(config.secret);
    const seenNonces = new Map();
    const state = { running: false, inFlight: false, seq: 0, failures: 0, okCount: 0, failCount: 0, lastSyncMs: 0, lastError: "", pollSeconds: DEFAULT_POLL_SECONDS };
    let maxChars = 48000;
    let current = null; // token of the request in flight; replaced/cleared when it is abandoned
    let timer;

    function schedule(ms) {
        if (!state.running) return;
        if (timer !== undefined) timers.cancel(timer);
        timer = timers.after(ms, () => {
            timer = undefined;
            syncOnce().catch((e) => {
                // A bug, not a network problem - keep the loop alive anyway.
                current = null;
                state.inFlight = false;
                log.error(`sync crashed: ${e?.stack ?? e}`);
                fail("internal error (see the line above)");
            });
        });
    }

    /** -> { ok: true, commands, poll } or { reason, waitMs? }. requestNonce = the nonce we sent. */
    function verify(res, requestNonce) {
        if (!res || typeof res.status !== "number") return { reason: "no response" };
        let rawHeaders;
        try {
            rawHeaders = res.headers;
        } catch {
            rawHeaders = undefined;
        }
        const h = headerMap(rawHeaders, log);
        if (res.status === 401 || res.status === 403) {
            const hint = rejectHint(res.body) ?? "bridge_secret is not the bot's BRIDGE_SECRET, or this server's clock is more than 60 s off";
            return { reason: `rejected by the bot (HTTP ${res.status}): ${hint}` };
        }
        if (res.status === 429) {
            // The bot blocks an address for a few minutes after repeated rejected requests, so the
            // useful hint is still the secret / clock one. Retry-After is honoured (up to 60 s).
            const after = Number(h["retry-after"]);
            return {
                reason: "the bot is refusing this server for a while (HTTP 429), usually after repeated rejected requests - check bridge_secret and this server's clock",
                waitMs: Number.isFinite(after) && after > 0 ? Math.min(MAX_BACKOFF_MS, after * 1000) : 0,
            };
        }
        if (res.status === 0) return { reason: "bot unreachable (no HTTP status)" };
        if (res.status < 200 || res.status > 299) return { reason: `bot answered HTTP ${res.status}` };
        const body = typeof res.body === "string" ? res.body : "";
        const time = h["x-sg-time"];
        const nonce = h["x-sg-nonce"];
        const sig = h["x-sg-sig"];
        if (!time || !nonce || !sig) return { reason: "unsigned reply - is bridge_url pointing at the SkyGen bot?" };
        if (!/^\d{1,16}$/.test(time) || !/^[0-9a-fA-F]{16}$/.test(nonce)) return { reason: "malformed reply signature headers" };
        if (!safeEqualHex(signReply(secret, time, nonce, requestNonce, body), sig)) {
            // The bot accepted our signature (2xx), so a wrong reply signature usually means a bot of
            // another version, or something between the two that rewrote the reply.
            const ascii = /^[\x00-\x7e]*$/.test(body) ? "" : "; the reply has non-ASCII characters - the bot must send ASCII-only JSON";
            return { reason: `reply signature is wrong - check bridge_secret, and that the bot and this pack are the same release${ascii}` };
        }
        const now = clock();
        if (Math.abs(now - Number(time)) > TIME_WINDOW_MS) return { reason: "reply timestamp is more than 60 s off - check the clocks of this server and the bot host" };
        for (const [n, until] of seenNonces) {
            if (until > now && seenNonces.size < 5000) break;
            seenNonces.delete(n);
        }
        if (seenNonces.has(nonce)) return { reason: "replayed reply (nonce seen before) - dropped" };
        seenNonces.set(nonce, now + NONCE_TTL_MS);
        let data;
        try {
            data = JSON.parse(body);
        } catch {
            return { reason: "reply is not JSON" };
        }
        if (typeof data !== "object" || data === null || Array.isArray(data)) return { reason: "reply is not a JSON object" };
        // The bot always sends a commands list, even an empty one (contract).
        if (!Array.isArray(data.commands)) return { reason: "reply has no commands list - is bridge_url pointing at the SkyGen bot?" };
        const commands = data.commands;
        let poll;
        if (typeof data.pollSeconds === "number" && Number.isFinite(data.pollSeconds)) poll = Math.min(60, Math.max(1, data.pollSeconds));
        return { ok: true, commands, poll };
    }

    function succeed(batch, result) {
        outbox.commit(batch);
        const recovered = state.failures;
        state.failures = 0;
        state.okCount++;
        state.lastSyncMs = clock();
        state.lastError = "";
        if (result.poll !== undefined) state.pollSeconds = result.poll;
        if (recovered) log.info(`bridge reconnected after ${recovered} failed sync(s)`);
        log.forget("sync-fail");
        const commands = result.commands.slice(0, MAX_COMMANDS_PER_SYNC);
        if (commands.length) {
            try {
                onCommands(commands);
            } catch (e) {
                log.error(`relaying commands failed: ${e?.message ?? e}`);
            }
        }
        // More waiting on either side: the bot filled the command cap, or this batch left events/acks behind.
        const more = result.commands.length >= MAX_COMMANDS_PER_SYNC || batch.more;
        schedule(more ? FAST_FOLLOW_MS : state.pollSeconds * 1000);
    }

    function fail(reason, { permanent = false, minDelayMs = 0 } = {}) {
        state.failures++;
        state.failCount++;
        state.lastError = reason;
        const base = state.pollSeconds * 1000;
        const cap = Math.min(MAX_BACKOFF_MS, base * 2 ** Math.min(state.failures, 10));
        const delay = permanent ? MAX_BACKOFF_MS : Math.max(FAST_FOLLOW_MS, minDelayMs, Math.round(cap * (0.5 + random() * 0.5)));
        log.throttled("sync-fail", permanent ? "error" : "warn", `sync failed: ${reason} - retrying in ${Math.round(delay / 1000)} s`);
        schedule(delay);
    }

    function failFromError(e, batch) {
        if (isA(e, net, "UriNotAllowedError")) return fail(`the server does not allow requests to bridge_url (${config.url}) - check the BDS network allow list`, { permanent: true });
        if (isA(e, net, "TLSOnlyError")) return fail("this server only allows https:// - change bridge_url to https", { permanent: true });
        if (isA(e, net, "MalformedUriError")) return fail(`bridge_url is malformed (${config.url})`, { permanent: true });
        if (isA(e, net, "RequestBodyTooLargeError")) {
            const limit = typeof e.maxBytes === "number" && e.maxBytes > 0 ? e.maxBytes - 1024 : maxChars / 2;
            if (batch.events.length <= 1 && maxChars <= MIN_BODY_CHARS * 2) {
                if (batch.events[0]) outbox.discard(batch.events[0]);
                log.error("dropped one event bigger than the server's request size limit");
            }
            maxChars = Math.max(MIN_BODY_CHARS, Math.min(maxChars / 2, limit));
            return fail(`request too large for the server's limit - sending smaller batches (${Math.round(maxChars)} chars)`);
        }
        if (isA(e, net, "HttpRequestLimitExceededError")) return fail("too many HTTP requests in flight on this server");
        const detail = e?.errorMessage || e?.message || String(e);
        return fail(`bot unreachable (${detail})`);
    }

    async function syncOnce() {
        if (!state.running || state.inFlight) return;
        state.inFlight = true;
        const token = {};
        current = token;
        const batch = outbox.takeBatch({ maxEvents: MAX_EVENTS_PER_SYNC, maxChars, maxAcks: MAX_ACKS_PER_SYNC });
        const meta = { version, boot, dropped: outbox.dropped, queued: outbox.size };
        const body = asciiJson({ server: config.serverId, seq: ++state.seq, events: batch.events, acks: batch.acks, meta });
        const time = String(Math.floor(clock()));
        const nonce = randomHex(16, random);
        const sig = signRequest(secret, time, nonce, body);
        const watchdog = timers.after((REQUEST_TIMEOUT_S + 5) * 1000, () => {
            if (current !== token) return;
            current = null;
            state.inFlight = false;
            fail(`no answer within ${REQUEST_TIMEOUT_S + 5} s`);
        });
        let res;
        let error;
        try {
            const req = new net.HttpRequest(config.url);
            req.setMethod(net.HttpRequestMethod.Post);
            req.setBody(body);
            req.setTimeout(REQUEST_TIMEOUT_S);
            req.setHeaders([
                new net.HttpHeader("Content-Type", "application/json"),
                new net.HttpHeader("X-SG-Time", time),
                new net.HttpHeader("X-SG-Nonce", nonce),
                new net.HttpHeader("X-SG-Sig", sig),
            ]);
            res = await net.http.request(req);
        } catch (e) {
            error = e ?? new Error("request failed");
        }
        if (current !== token) return; // abandoned by the watchdog (or stopped): ignore the late result
        current = null;
        timers.cancel(watchdog);
        state.inFlight = false;
        if (error) return failFromError(error, batch);
        const result = verify(res, nonce);
        if (!result.ok) return fail(result.reason, { minDelayMs: result.waitMs });
        succeed(batch, result);
    }

    return {
        state,
        start(firstDelayMs = 1000) {
            if (state.running) return;
            state.running = true;
            schedule(firstDelayMs);
        },
        stop() {
            state.running = false;
            current = null;
            state.inFlight = false;
            if (timer !== undefined) timers.cancel(timer);
            timer = undefined;
        },
        /** For the hello heartbeat: connected = a verified sync within the last 30 s (or 3 polls). */
        health() {
            const window = Math.max(30000, state.pollSeconds * 3000 + 10000);
            const ok = state.lastSyncMs > 0 && clock() - state.lastSyncMs <= window;
            return { ok, lastSyncMs: state.lastSyncMs, error: ok ? undefined : state.lastError || (state.lastSyncMs ? "no recent sync" : "connecting") };
        },
        syncNow: () => syncOnce(),
    };
}

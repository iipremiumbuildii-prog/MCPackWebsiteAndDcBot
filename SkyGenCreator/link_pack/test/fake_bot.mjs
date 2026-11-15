// A stand-in for the bot's bridge endpoint (node:http + node:crypto), written straight from
// DISCORD_CONTRACT.md: verifies the link pack's HMAC / time window / nonce, records events
// (deduped by id) and acks, re-sends every unacked command (max 25) and signs its reply.
// Signatures are direction-bound: requests over `sgreq\n${time}\n${nonce}\n${body}`, replies over
// `sgres\n${time}\n${nonce}\n${requestNonce}\n${body}` (the nonce of the request being answered).
// `state.mode` makes it misbehave on purpose so the pack's defences can be tested.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const mac = (secret, text) => createHmac("sha256", secret).update(text).digest("hex");
export const signReq = (secret, time, nonce, body) => mac(secret, `sgreq\n${time}\n${nonce}\n${body}`);
export const signRes = (secret, time, nonce, requestNonce, body) => mac(secret, `sgres\n${time}\n${nonce}\n${requestNonce}\n${body}`);
const newNonce = () => randomBytes(8).toString("hex");

export async function startFakeBot({ secret, prefix = "", port = 0 }) {
    const state = {
        // ok | badsig | nosig | stale | replay | samenonce | altered | reflect | wrongreq | nocommands
        // | e500 | e401 | e429 | hang | notjson
        mode: "ok",
        pollSeconds: undefined,
        retryAfter: 30,
        asciiReplies: true,
        requests: [], // parsed bodies of authenticated requests
        rawBodies: [],
        events: [],
        eventIds: new Set(),
        duplicateEvents: 0,
        acked: new Set(),
        queue: [], // commands waiting for an ack
        sentCount: new Map(), // command id -> times sent
        rejected: [], // reasons for 401s
        lastReply: null,
        hung: [],
    };
    const nonces = new Map();

    // Same 401 body as the real bot: { error: "unauthorized", reason: <code> }.
    const REASONS = { "missing headers": "headers", "bad nonce format": "headers", stale: "skew", "nonce reused": "replay", "bad signature": "signature" };
    function reject(res, why) {
        state.rejected.push(why);
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized", reason: state.rejectReason ?? REASONS[why] ?? why }));
    }

    function reply(res, status, bodyStr, requestNonce, { sign = true, signSecret = secret, time = Date.now(), nonce = newNonce(), forNonce = requestNonce, alterAfterSign = false } = {}) {
        const headers = { "Content-Type": "application/json; charset=utf-8" };
        if (sign) {
            headers["X-SG-Time"] = String(time);
            headers["X-SG-Nonce"] = nonce;
            headers["X-SG-Sig"] = signRes(signSecret, String(time), nonce, forNonce, bodyStr);
        }
        const sent = alterAfterSign ? bodyStr.replace("give.item", "give.ite_") : bodyStr;
        state.lastReply = { status, headers, body: sent, requestNonce };
        res.writeHead(status, headers);
        res.end(sent);
    }

    function answer(res, req, raw, nonce, text) {
        const prev = state.lastReply;
        switch (state.mode) {
            case "notjson":
                return reply(res, 200, "<html>proxy error</html>", nonce);
            case "replay": // an old signed reply, headers and all, for this new request
                if (!prev) break;
                res.writeHead(prev.status, prev.headers);
                return res.end(prev.body);
            case "samenonce": // correctly bound to this request, but reusing the last reply's nonce
                return reply(res, 200, text, nonce, { nonce: prev?.headers["X-SG-Nonce"] ?? newNonce() });
            case "reflect": // an on-path attacker echoes the pack's own signed request as the "reply"
                res.writeHead(200, { "X-SG-Time": req.headers["x-sg-time"], "X-SG-Nonce": req.headers["x-sg-nonce"], "X-SG-Sig": req.headers["x-sg-sig"] });
                return res.end(raw);
            case "wrongreq": // a genuine reply, but signed for another request
                return reply(res, 200, text, nonce, { forNonce: prev?.requestNonce ?? newNonce() });
            case "nocommands":
                return reply(res, 200, "{}", nonce);
            case "badsig":
                return reply(res, 200, text, nonce, { signSecret: `${secret}-wrong` });
            case "nosig":
                return reply(res, 200, text, nonce, { sign: false });
            case "stale":
                return reply(res, 200, text, nonce, { time: Date.now() - 120000 });
            case "altered":
                return reply(res, 200, text, nonce, { alterAfterSign: true });
        }
        return reply(res, 200, text, nonce);
    }

    const server = createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
            if (req.method !== "POST" || req.url !== `${prefix}/bridge/v1/sync`) {
                res.writeHead(404);
                return res.end("not found");
            }
            if (state.mode === "e429") {
                res.writeHead(429, { "Retry-After": String(state.retryAfter) });
                return res.end('{"error":"rate_limited"}');
            }
            const raw = Buffer.concat(chunks).toString("utf8");
            const time = req.headers["x-sg-time"];
            const nonce = req.headers["x-sg-nonce"];
            const sig = req.headers["x-sg-sig"];
            if (!time || !nonce || !sig) return reject(res, "missing headers");
            if (!/^[0-9a-f]{16}$/.test(nonce)) return reject(res, "bad nonce format");
            if (Math.abs(Date.now() - Number(time)) > 60000) return reject(res, "stale");
            if (nonces.has(nonce)) return reject(res, "nonce reused");
            const want = Buffer.from(signReq(secret, time, nonce, raw), "hex");
            const got = Buffer.from(String(sig), "hex");
            if (got.length !== want.length || !timingSafeEqual(got, want)) return reject(res, "bad signature");
            nonces.set(nonce, Date.now());
            if (state.mode === "e401") return reject(res, "forced 401");
            state.rawBodies.push(raw);
            const body = JSON.parse(raw);
            if (state.mode === "e500") {
                res.writeHead(500);
                return res.end("boom");
            }
            state.requests.push(body);
            for (const ev of body.events) {
                if (state.eventIds.has(ev.id)) state.duplicateEvents++;
                else {
                    state.eventIds.add(ev.id);
                    state.events.push(ev);
                }
            }
            for (const a of body.acks) state.acked.add(a);
            if (state.mode === "hang") return state.hung.push(res);
            const commands = state.queue.filter((c) => !state.acked.has(c.id)).slice(0, 25);
            for (const c of commands) state.sentCount.set(c.id, (state.sentCount.get(c.id) ?? 0) + 1);
            const out = { commands };
            if (state.pollSeconds !== undefined) out.pollSeconds = state.pollSeconds;
            let text = JSON.stringify(out);
            if (state.asciiReplies) text = text.replace(/[\u007f-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
            answer(res, req, raw, nonce, text);
        });
    });
    await new Promise((r) => server.listen(port, "127.0.0.1", r));
    const boundPort = server.address().port;
    return {
        url: `http://127.0.0.1:${boundPort}${prefix}`,
        port: boundPort,
        state,
        unhang() {
            for (const res of state.hung.splice(0)) {
                try {
                    res.writeHead(503);
                    res.end();
                } catch {
                    // client already gone
                }
            }
        },
        close: () =>
            new Promise((r) => {
                server.closeAllConnections?.();
                server.close(() => r());
            }),
    };
}

// Script-event side of the link pack (same world as SkyGen Creator):
//   main pack -> "sglink:out" (Event JSON or frames) -> validated -> Outbox -> bot
//   bot Commands -> validated -> "sg:discord" (JSON or frames, <= 2000 chars each) -> main pack
//   every 10 s -> "sg:discord" { type: "hello", ... } so the main pack can show "Discord: connected".
//
// Ack bookkeeping (see DISCORD_CONTRACT.md, "Final notes"): a command id is acked to the bot only
// once the main pack answered it with a cmd.result (any status, "queued" included) or the link
// pack itself rejected it. Until then the bot keeps re-sending it; the relay forwards a re-sent id
// at most once per 30 s (the main pack dedupes by id anyway), and an id already answered is
// re-acked without bothering the main pack again.
//
// Trust: "sglink:out" is accepted only from scripts / the server console (sourceType Server), never
// from a player, command block or NPC typing /scriptevent. At start a self-test sends one script
// event to itself to see how this server labels script-sent events; if that is not "Server" it says
// so loudly and also accepts that label - but only with no player, block or NPC behind the event.
import { randomHex } from "./crypto.js";
import { asciiJson, encodeFrames, Reassembler } from "./frames.js";
import { checkCommand, checkEvent } from "./messages.js";

export const OUT_EVENT_ID = "sglink:out";
export const IN_EVENT_ID = "sg:discord";
export const SELFTEST_EVENT_ID = "sglink:selftest";
const TRACK_MAX = 1000;

/** No player, command block or NPC behind this script event. */
const noActor = (ev) => !ev.sourceEntity && !ev.sourceBlock && !ev.initiator;

function remember(map, key, value) {
    map.delete(key);
    map.set(key, value);
    if (map.size > TRACK_MAX) map.delete(map.keys().next().value);
}

/**
 * @param {{
 *   system: import("@minecraft/server").System,
 *   outbox: import("./outbox.js").Outbox,
 *   clock?: () => number,
 *   random?: () => number,
 *   log: ReturnType<typeof import("./log.js").makeLog>,
 *   version: string,
 *   serverSource?: import("@minecraft/server").ScriptEventSource | string,
 *   inflightMs?: number,
 * }} deps
 */
export function createRelay({ system, outbox, clock = Date.now, random = Math.random, log, version, serverSource = "Server", inflightMs = 30000 }) {
    const bootTag = randomHex(6, random);
    const reassembler = new Reassembler();
    const answered = new Map(); // cmdId -> last status from the main pack (or "failed" from us)
    const inflight = new Map(); // cmdId -> when it was last forwarded to the main pack
    const stats = { relayed: 0, skippedInflight: 0, reacked: 0, rejected: 0, unreadable: 0, events: 0, badEvents: 0, foreign: 0, sendErrors: 0 };
    let eventSeq = 0;
    let frameSeq = 0;
    // scriptSource = the sourceType our own self-test event arrived with (undefined until seen).
    const self = { token: randomHex(16, random), scriptSource: undefined };

    const newEventId = () => `ev-${bootTag}-${(++eventSeq).toString(36)}`;

    const fromScript = (ev) => ev.sourceType === serverSource || (self.scriptSource !== undefined && ev.sourceType === self.scriptSource && noActor(ev));

    /** Send one script event to ourselves to learn how this server labels script-sent events. */
    function selfTest() {
        try {
            system.sendScriptEvent(SELFTEST_EVENT_ID, self.token);
        } catch (e) {
            log.warn(`self-test could not send a script event: ${e?.message ?? e}`);
        }
    }

    function onSelfTest(ev) {
        if (self.scriptSource !== undefined || ev.message !== self.token || !noActor(ev)) return;
        self.scriptSource = ev.sourceType;
        if (ev.sourceType === serverSource) return;
        log.error(
            `script events sent by scripts arrive on this server as "${ev.sourceType}", not "${serverSource}". This pack accepts them when no player, block or NPC sent them; SkyGen Creator must do the same, or it ignores this pack (Discord link shows "not connected").`,
        );
    }

    /** Send one object to the main pack on "sg:discord". false if it cannot be framed or sent. */
    function sendToGame(obj) {
        const frames = encodeFrames(obj, `${bootTag}${(++frameSeq).toString(36)}`.slice(-12));
        if (!frames) return false;
        for (const f of frames) system.sendScriptEvent(IN_EVENT_ID, f);
        return true;
    }

    function onScriptEvent(ev) {
        if (ev.id === SELFTEST_EVENT_ID) return onSelfTest(ev);
        if (ev.id !== OUT_EVENT_ID) return;
        if (!fromScript(ev)) {
            // A player, command block or NPC typed /scriptevent sglink:out - never relay that.
            stats.foreign++;
            log.throttled("foreign", "warn", `ignored ${OUT_EVENT_ID} from a ${ev.sourceType} (only scripts may send it)`);
            return;
        }
        const text = reassembler.push(ev.message, clock());
        if (text === null) return;
        let raw;
        try {
            raw = JSON.parse(text);
        } catch {
            stats.badEvents++;
            log.throttled("bad-event", "warn", "ignored an event from the main pack that is not JSON");
            return;
        }
        const r = checkEvent(raw, text.length, newEventId, clock());
        if (!r.ok) {
            stats.badEvents++;
            log.throttled("bad-event", "warn", `ignored a malformed event from the main pack (${r.reason})`);
            return;
        }
        const event = r.event;
        if (event.type === "cmd.result") {
            outbox.ack(event.cmdId);
            remember(answered, event.cmdId, event.status);
            inflight.delete(event.cmdId);
        }
        stats.events++;
        outbox.push(event);
    }

    /** Answer a command the main pack must never see: failed cmd.result + ack. */
    function reject(cmdId, reason) {
        stats.rejected++;
        log.throttled("reject", "warn", `rejected command ${cmdId}: ${reason}`);
        outbox.push({ id: newEventId(), type: "cmd.result", at: clock(), cmdId, ok: false, status: "failed", detail: `rejected by the link pack: ${reason}` });
        outbox.ack(cmdId);
        remember(answered, cmdId, "failed");
    }

    /** Commands from a verified bot reply, in order. */
    function deliver(commands) {
        const now = clock();
        for (const raw of commands) {
            let len = 0;
            try {
                len = asciiJson(raw).length;
            } catch {
                len = Infinity;
            }
            const r = checkCommand(raw, len);
            if (!r.ok) {
                if (r.id === undefined) {
                    stats.unreadable++;
                    log.throttled("unreadable", "warn", `dropped a command without a usable id (${r.reason}) - bot bug?`);
                } else if (answered.has(r.id)) outbox.ack(r.id);
                else reject(r.id, r.reason);
                continue;
            }
            const id = r.cmd.id;
            if (answered.has(id)) {
                stats.reacked++;
                outbox.ack(id);
                continue;
            }
            const last = inflight.get(id);
            if (last !== undefined && now - last < inflightMs) {
                stats.skippedInflight++;
                continue;
            }
            try {
                if (!sendToGame(r.cmd)) {
                    reject(id, "too large to pass to the main pack");
                    continue;
                }
            } catch (e) {
                // Not acked: the bot re-sends it and we try again.
                stats.sendErrors++;
                log.throttled("send-error", "error", `could not pass command ${id} to the main pack: ${e?.message ?? e}`);
                continue;
            }
            remember(inflight, id, now);
            stats.relayed++;
        }
    }

    /** Heartbeat to the main pack. health = { ok, lastSyncMs, error? }. */
    function hello(health) {
        const msg = { type: "hello", version, ok: !!health.ok, lastSyncMs: health.lastSyncMs || 0, dropped: outbox.dropped, queued: outbox.size };
        if (!health.ok && health.error) msg.error = String(health.error).slice(0, 200);
        try {
            sendToGame(msg);
        } catch (e) {
            log.throttled("hello-error", "warn", `heartbeat failed: ${e?.message ?? e}`);
        }
    }

    system.afterEvents.scriptEventReceive.subscribe(onScriptEvent, { namespaces: ["sglink"] });

    return { bootTag, stats, deliver, hello, onScriptEvent, answered, inflight, selfTest, scriptSource: () => self.scriptSource };
}

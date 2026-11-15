// discord/bridge.js - the script-event link to the SkyGen Discord Link pack: receiving commands (with
// the source check, validation and dedupe), answering them, sending events, and knowing whether the
// link pack is there at all.
//
// Trust: "sg:discord" is only accepted from another pack's script (system.sendScriptEvent) or the server
// console - see fromScript(). A player typing /scriptevent, a command block and an NPC button carry a
// source entity, block or initiator and are ignored, so nothing here (the console command above all)
// can be reached from inside the game.
//
// Exactly once: the last SEEN_MAX command ids are remembered with how they ended. A command the bot
// re-sends (it re-sends until it hears back) is answered with the stored result and NOT applied again.
//
// Nothing lost: results, link requests and ban notes made while the link pack is away wait in an
// outbox (only on a world that has seen the link pack before) and go out on its next heartbeat.
//
// Big messages: either side splits a message over 2000 characters into frames (frames.js); they are
// put back together here before anything reads them, and an incomplete set is dropped after 15 s.
import { system } from "@minecraft/server";
import { Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { frameText, Reassembler } from "./frames.js";
import { cap, encodeEvent, IN_EVENT, makeEvent, MAX_EVENT, OUT_EVENT, parseCommand } from "./protocol.js";

export const SEEN_MAX = 1000;
export const OUTBOX_MAX = 200;
export const PRESENT_MS = 30000; // heard from in this long: the link pack is running (hello every 10 s)
export const CONNECTED_MS = 25000; // "connected" = a hello this recent that says ok (the contract's rule)

const CODE = { done: "d", queued: "q", delivered: "v", failed: "f" };
const STATUS = { d: "done", q: "queued", v: "delivered", f: "failed" };

// ids: [[cmdId, status code]], oldest first
const seenStore = new Store("discord_seen", () => ({ ids: [] }));
// ever: a link pack has been seen in this world; list: event JSON waiting for it
const outbox = new Store("discord_outbox", () => ({ ever: false, list: [] }));

let seenIndex; // cmdId -> the stored [id, code] entry
let clock = () => Date.now();
const link = { contact: -Infinity, hello: undefined, helloAt: undefined };
const handlers = new Map(); // command type -> fn(cmd) -> { ok, status, detail }
const connectListeners = [];
let flushQueued = false;
const incoming = new Reassembler();
// frame ids: unique per sender, so a boot tag plus a counter ([0-9a-z], at most 12 characters)
const bootTag = Math.floor(Math.random() * 36 ** 5).toString(36).padStart(5, "0");
let frameSeq = 0;

/** Tests only: replace the wall clock. */
export function setBridgeClock(fn) {
    clock = typeof fn === "function" ? fn : () => Date.now();
}

export function now() {
    return clock();
}

// --- the seen-id ring ---------------------------------------------------------------------------

function seenMap() {
    if (!seenIndex) {
        seenIndex = new Map();
        for (const e of seenStore.data.ids ?? []) if (Array.isArray(e)) seenIndex.set(e[0], e);
    }
    return seenIndex;
}

/** How a command already ended ("done" | "queued" | "delivered" | "failed"), or undefined. */
export function seenStatus(cmdId) {
    const e = seenMap().get(cmdId);
    return e ? STATUS[e[1]] : undefined;
}

export function seenCount() {
    return seenMap().size;
}

// Written at the start of the next tick, once for a whole burst of commands.
function saveSoon() {
    seenStore.save();
    if (flushQueued) return;
    flushQueued = true;
    system.run(() => {
        flushQueued = false;
        seenStore.flush();
    });
}

function remember(cmdId, status) {
    const map = seenMap();
    const code = CODE[status] ?? "f";
    const known = map.get(cmdId);
    if (known) known[1] = code;
    else {
        const entry = [cmdId, code];
        const ids = (seenStore.data.ids ??= []);
        ids.push(entry);
        map.set(cmdId, entry);
        while (ids.length > SEEN_MAX) map.delete(ids.shift()[0]);
    }
    saveSoon();
}

// --- the link pack's presence -------------------------------------------------------------------

/**
 * { present, ok, version, lastSyncMs, helloAt, error, queued, dropped, ever } - present: the link pack
 * was heard from in the last 30 s; ok ("connected"): its last hello is under 25 s old and says it
 * reached the bot; error: its reason when not; queued / dropped: its own queue to the bot.
 */
export function linkState() {
    const t = now();
    const present = t - link.contact < PRESENT_MS;
    const h = link.hello;
    return {
        present,
        ok: present && h?.ok === true && t - link.helloAt < CONNECTED_MS,
        version: h?.version,
        lastSyncMs: h?.lastSyncMs,
        helloAt: link.helloAt,
        error: h?.error,
        queued: h?.queued,
        dropped: h?.dropped,
        ever: outbox.data.ever === true,
    };
}

/** fn() runs whenever the link pack comes (back): after a restart of either side, or a gap. */
export function onConnect(fn) {
    connectListeners.push(fn);
}

function touch() {
    const was = linkState().present;
    link.contact = now();
    if (was) return;
    if (!outbox.data.ever) {
        outbox.data.ever = true;
        outbox.save();
    }
    flushOutbox();
    for (const fn of connectListeners) {
        try {
            fn();
        } catch (e) {
            warnThrottled("discord.connect", e);
        }
    }
}

function onHello(h) {
    link.hello = h;
    link.helloAt = now();
    touch();
}

// --- sending ------------------------------------------------------------------------------------

/** One whole message (pure-ASCII JSON) -> the link pack, as frames when it is over 2000 characters. */
function sendRaw(json) {
    const parts = frameText(json, `${bootTag}${(++frameSeq).toString(36)}`.slice(-12));
    if (!parts) {
        warnThrottled("discord.size", new Error("an event too big for 64 frames was not sent"));
        return true; // nothing to keep: it would never fit
    }
    try {
        for (const part of parts) system.sendScriptEvent(OUT_EVENT, part);
        return true;
    } catch (e) {
        warnThrottled("discord.send", e);
        return false;
    }
}

export function outboxSize() {
    return outbox.data.list?.length ?? 0;
}

function flushOutbox() {
    const list = outbox.data.list ?? [];
    if (!list.length) return;
    outbox.data.list = [];
    const left = list.filter((json) => !sendRaw(json));
    outbox.data.list = left;
    outbox.save();
}

/**
 * Send one Event. `keep`: when the link pack is away, wait in the outbox for it (results, link
 * requests, ban notes) instead of being dropped (chat, joins, status). Returns true when sent now.
 */
export function sendEvent(type, fields, { keep = false } = {}) {
    const json = encodeEvent(makeEvent(type, fields, now()));
    if (!json) {
        warnThrottled(`discord.size.${type}`, new Error(`a "${type}" event is over ${MAX_EVENT} characters - not sent`));
        return false;
    }
    if (linkState().present && sendRaw(json)) return true;
    if (keep && outbox.data.ever) {
        const list = (outbox.data.list ??= []);
        list.push(json);
        if (list.length > OUTBOX_MAX) list.splice(0, list.length - OUTBOX_MAX);
        outbox.save();
    }
    return false;
}

/** Answer a command (and remember how it ended, for re-sends). */
export function finish(cmdId, { ok, status, detail }) {
    remember(cmdId, status);
    sendEvent("cmd.result", { cmdId, ok: !!ok, status, detail: cap(String(detail ?? ""), 300) }, { keep: true });
}

// --- receiving ----------------------------------------------------------------------------------

/** handler(cmd) -> { ok, status: "done" | "queued" | "failed", detail }. One per command type. */
export function onCommand(type, handler) {
    handlers.set(type, handler);
}

/** One message from the link pack (the source has already been checked). */
export function receive(message) {
    let res;
    try {
        res = parseCommand(message);
    } catch (e) {
        warnThrottled("discord.parse", e);
        return;
    }
    if (res.cmd?.type === "hello") return onHello(res.cmd);
    const id = res.cmd?.id ?? res.id;
    if (!id) {
        warnThrottled("discord.bad", new Error(`ignored a malformed ${IN_EVENT} message (${res.error})`));
        return;
    }
    touch();
    const before = seenStatus(id);
    if (before) {
        finish(id, { ok: before !== "failed", status: before, detail: `already ${before} - not applied again` });
        return;
    }
    if (res.error) {
        warnThrottled("discord.refused", new Error(`refused command ${id}: ${res.error}`));
        finish(id, { ok: false, status: "failed", detail: `refused: ${res.error}` });
        return;
    }
    const cmd = res.cmd;
    let out;
    try {
        out = handlers.get(cmd.type)?.(cmd) ?? { ok: false, status: "failed", detail: `"${cmd.type}" is not handled` };
    } catch (e) {
        warnThrottled(`discord.${cmd.type}`, e);
        out = { ok: false, status: "failed", detail: `error: ${e?.message ?? e}` };
    }
    finish(id, out);
}

// On a real BDS (1.26.5x) a script event sent by another pack's script does NOT arrive as "Server" (the
// link pack's self-test found this): accept any source that has no player, block or NPC behind it, which
// still shuts out /scriptevent typed in game, command blocks and NPC buttons.
function fromScript(ev) {
    if (ev.sourceType === "Server") return true;
    return !ev.sourceEntity && !ev.sourceBlock && !ev.initiator;
}

function onScriptEvent(ev) {
    if (ev.id !== IN_EVENT) return;
    if (!fromScript(ev)) {
        warnThrottled("discord.source", new Error(`ignored ${IN_EVENT} from "${ev.sourceType}" - only the link pack may send it`));
        return;
    }
    const bad = incoming.malformed;
    const whole = incoming.push(ev.message, now());
    if (whole !== undefined) receive(whole);
    else if (incoming.malformed > bad) warnThrottled("discord.frame", new Error(`ignored a malformed ${IN_EVENT} message or frame`));
}

let started = false;

export function initBridge() {
    if (started) return;
    started = true;
    system.afterEvents.scriptEventReceive.subscribe(onScriptEvent, { namespaces: ["sg"] });
}

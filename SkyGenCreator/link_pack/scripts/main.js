// SkyGen Discord Link - entry point. Bedrock Dedicated Server only (needs @minecraft/server-net and
// @minecraft/server-admin, which the server must allow in config/<script module uuid>/permissions.json).
// This pack is only the network layer; all game logic lives in SkyGen Creator (BP/scripts/discord/).
// Wiring: config (variables.json) -> bridge (HTTP sync loop) <-> relay (script events) <-> main pack.
import { ScriptEventSource, system, world } from "@minecraft/server";
import * as net from "@minecraft/server-net";
import { variables } from "@minecraft/server-admin";
import { createBridge } from "./bridge.js";
import { configHelp, readConfig } from "./config.js";
import { makeLog } from "./log.js";
import { Outbox } from "./outbox.js";
import { createRelay } from "./relay.js";
import { VERSION } from "./version.js";

const HELLO_TICKS = 200; // 10 s
const SAVE_TICKS = 100; // 5 s
const CONFIG_RETRY_TICKS = 600; // 30 s
const SAVE_KEY = "sglink:outbox";

const log = makeLog(console);
const outbox = new Outbox();
const relay = createRelay({ system, outbox, log, version: VERSION, serverSource: ScriptEventSource.Server });
const timers = {
    after: (ms, fn) => system.runTimeout(fn, Math.max(1, Math.ceil(ms / 50))),
    cancel: (handle) => {
        try {
            system.clearRun(handle);
        } catch {
            // already ran
        }
    },
};

let bridge = null;
let lastProblems = "";
let ready = false; // true once the saved queue is restored - saving earlier would overwrite it
let saveQueued = false;

function tryStart() {
    const cfg = readConfig(variables);
    if (!cfg.ok) {
        const text = cfg.problems.join("; ");
        if (text !== lastProblems) log.warn(configHelp(cfg.problems));
        lastProblems = text;
        return false;
    }
    for (const w of cfg.warnings) log.warn(w);
    bridge = createBridge({ net, config: cfg, outbox, onCommands: relay.deliver, clock: Date.now, timers, log, version: VERSION, boot: relay.bootTag });
    bridge.start();
    const host = /^https?:\/\/([^/]+)/i.exec(cfg.url)?.[1] ?? "?";
    log.info(`v${VERSION} bridge on: ${host} as server "${cfg.serverId}"`);
    return true;
}

function health() {
    // The reason goes into the hello, so the main pack's admin screen shows what to fix.
    return bridge ? bridge.health() : { ok: false, lastSyncMs: 0, error: `not configured on this server${lastProblems ? `: ${lastProblems}` : ""}` };
}

function restoreOutbox() {
    try {
        const saved = world.getDynamicProperty(SAVE_KEY);
        if (typeof saved === "string" && saved) {
            const n = outbox.restore(saved);
            if (n) log.info(`restored ${n} unsent event(s) from before the restart`);
        }
    } catch (e) {
        log.warn(`could not read the saved queue: ${e?.message ?? e}`);
    }
}

function saveOutbox() {
    if (!ready || !outbox.dirty) return;
    outbox.dirty = false;
    try {
        world.setDynamicProperty(SAVE_KEY, outbox.serialize());
    } catch (e) {
        outbox.dirty = true;
        log.throttled("save", "warn", `could not save the queue: ${e?.message ?? e}`);
    }
}

// Save on the next tick after a priority event / ack changes (at most once per tick), so a clean
// server stop a moment after a "delivered" result still keeps it. The 5 s interval is the fallback.
function saveSoon() {
    if (!ready || saveQueued) return;
    saveQueued = true;
    system.run(() => {
        saveQueued = false;
        saveOutbox();
    });
}
outbox.onDirty = saveSoon;

// Start once the world ticks (dynamic properties and script events are not available earlier).
system.runTimeout(() => {
    restoreOutbox();
    ready = true;
    if (outbox.dirty) saveSoon();
    relay.selfTest();
    if (!tryStart()) {
        const retry = system.runInterval(() => {
            if (tryStart()) system.clearRun(retry);
        }, CONFIG_RETRY_TICKS);
    }
    relay.hello(health());
    system.runInterval(() => relay.hello(health()), HELLO_TICKS);
    system.runInterval(saveOutbox, SAVE_TICKS);
}, 20);

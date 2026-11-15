// Shared helpers for the bridge / e2e tests (run under register.mjs, so @minecraft/* are the fakes).
import { fake, system } from "@minecraft/server";
import * as net from "@minecraft/server-net";
import { createBridge } from "../scripts/bridge.js";
import { makeLog } from "../scripts/log.js";
import { Outbox } from "../scripts/outbox.js";
import { startFakeBot } from "./fake_bot.mjs";

export const SECRET = "f3a9c1d2e4b5a6978877665544332211ffeeddccbbaa99887766554433221100";
export const { netControl } = net;

/** system.runTimeout-backed timers (like main.js) that also record every requested delay. */
export function makeTimers() {
    const delays = [];
    return {
        delays,
        after(ms, fn) {
            delays.push(ms);
            return system.runTimeout(fn, Math.max(1, Math.ceil(ms / 50)));
        },
        cancel(h) {
            system.clearRun(h);
        },
    };
}

export function captureLog() {
    const lines = [];
    const sink = { log: (m) => lines.push(m), warn: (m) => lines.push(m), error: (m) => lines.push(m) };
    return { lines, log: makeLog(sink), text: () => lines.join("\n") };
}

/**
 * Tick the fake world until cond() holds. While a real HTTP request is in flight the tick clock
 * is frozen (a fast network) unless freeze = false - then ticks keep running, which is how the
 * watchdog test lets 15 s of game time pass during a hung request.
 */
export async function until(cond, { maxTicks = 5000, label = "condition", freeze = true, maxRealMs = 20000 } = {}) {
    const start = Date.now();
    let ticks = 0;
    while (!cond()) {
        if (Date.now() - start > maxRealMs) throw new Error(`timed out (real time) waiting for ${label}`);
        if (freeze && netControl.inFlight > 0) {
            await new Promise((r) => setTimeout(r, 1));
            continue;
        }
        if (++ticks > maxTicks) throw new Error(`timed out after ${maxTicks} ticks waiting for ${label}`);
        fake.tick();
        if (freeze) await new Promise((r) => setImmediate(r));
        else await new Promise((r) => setTimeout(r, 1));
    }
    return ticks;
}

/** A fake bot + a bridge pointed at it. */
export async function setupBridge({ packSecret = SECRET, botPort = 0, clock = Date.now } = {}) {
    const bot = await startFakeBot({ secret: SECRET, port: botPort });
    const outbox = new Outbox();
    const got = [];
    const cap = captureLog();
    const timers = makeTimers();
    const config = { url: `${bot.url}/bridge/v1/sync`, secret: packSecret, serverId: "main" };
    const bridge = createBridge({ net, config, outbox, onCommands: (cmds) => got.push(...cmds), clock, timers, log: cap.log, version: "test", boot: "b00t" });
    return { bot, outbox, got, cap, timers, bridge, config };
}

let cmdN = 0;
export function giveCmd(extra = {}) {
    cmdN++;
    return { id: `cmd-${cmdN}-${Math.random().toString(16).slice(2, 10)}`, type: "give.item", by: "staff", at: Date.now(), target: { name: "Steve" }, item: "minecraft:diamond", amount: 1, ...extra };
}

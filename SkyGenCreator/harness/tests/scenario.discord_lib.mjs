// Shared set-up for the scenario.discord*.test.mjs files (not a test file itself: runall.mjs only runs
// *.test.mjs). Boots the whole pack with the beta chat event and stands in for the SkyGen Discord Link
// pack, which in game is another pack's script on the same world:
//   - sendIn(obj, sourceType) fires system.afterEvents.scriptEventReceive "sg:discord" the way the
//     engine does (the mock cannot fire system after-events, so subscribe() is wrapped to keep the
//     callbacks - every subscriber gets the event, server/cmenus.js's "sg:openmenu" listener too).
//   - system.sendScriptEvent is recorded: out() / take() read what this pack sent on "sglink:out".
//     Frames (a message over 2000 characters) are put back together with the LINK PACK's own
//     Reassembler (link_pack/scripts/frames.js), so the two packs' copies of the format are checked
//     against each other; rawFrames() has every message exactly as it was sent.
// The bridge's wall clock is a test clock (tick(ms) moves it), so the link pack's 30 s presence
// window and the /link rate limits can be crossed without waiting.
import assert from "node:assert/strict";
import { system, world, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";
import { encodeFrames, Reassembler } from "../../link_pack/scripts/frames.js";

const sent = []; // [{ id, message, event }] - message: the whole JSON text, after any frames
const frames = []; // [{ id, message }] - every script event as it was sent
const linkSide = new Reassembler({ maxAgeMs: Infinity });
let captured = [];
const sub = system.afterEvents.scriptEventReceive;
const realSubscribe = sub.subscribe.bind(sub);
sub.subscribe = (cb, options) => {
    captured.push({ cb, options });
    return realSubscribe(cb, options);
};
system.sendScriptEvent = (id, message) => {
    frames.push({ id, message });
    const text = id === "sglink:out" ? linkSide.push(message, 0) : message;
    if (text === null) return; // the link pack waits for the rest of the frames
    let event;
    try {
        event = JSON.parse(text);
    } catch {
        event = undefined;
    }
    sent.push({ id, message: text, event });
};

/** Every script event exactly as sent (frames not joined), and how many the link pack could not read. */
export function rawFrames() {
    return { list: [...frames], malformed: linkSide.malformed, waiting: linkSide.open.size };
}

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
export const bridge = await import("../../BP/scripts/discord/bridge.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");

let clock = 1_800_000_000_000;
bridge.setBridgeClock(() => clock);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

export { H, ui, world, system };

/** Move the bridge's clock on (ms). */
export function tick(ms) {
    clock += ms;
}

export function clockNow() {
    return clock;
}

/** Forget the recorded subscribers (a simulated script restart drops them). */
export function resetCaptured() {
    captured = [];
}

let n = 0;
/** A fresh command id in the bot's format (a v4 UUID). */
export function cmdId() {
    n++;
    return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

/** Fire one sg:discord script event. `obj` may be a string (sent as it is). */
export function sendIn(obj, sourceType = "Server", extra = {}) {
    const message = typeof obj === "string" ? obj : JSON.stringify(obj);
    const ev = { id: "sg:discord", message, sourceType, ...extra };
    for (const { cb, options } of captured) {
        if (options?.namespaces && !options.namespaces.some((ns) => ev.id.startsWith(`${ns}:`))) continue;
        cb(ev);
    }
}

/** A command from the bot: { id, type, by, at, ...fields }; returns its id. */
export function command(type, fields = {}, id = cmdId()) {
    sendIn({ id, type, by: "Mod#1", at: clock, ...fields });
    return id;
}

/** The link pack's heartbeat (what link_pack/scripts/relay.js hello() sends). */
export function hello(ok = true, extra = {}) {
    sendIn({ type: "hello", version: "1.0.0", ok, lastSyncMs: ok ? clock - 2000 : 0, dropped: 0, queued: 0, ...extra });
}

/** A command sent the way the link pack sends a big one: its encodeFrames, frame by frame. */
export function sendFramed(obj, cid = "t1") {
    const list = encodeFrames(obj, cid);
    for (const f of list) sendIn(f);
    return list;
}

/** Every event sent so far (parsed), optionally of one type. */
export function out(type) {
    return sent.filter((s) => s.id === "sglink:out" && (!type || s.event?.type === type)).map((s) => s.event);
}

/** The events sent since the last take(), then forgets them. */
export function take(type) {
    const all = sent.splice(0, sent.length);
    return all.filter((s) => s.id === "sglink:out" && (!type || s.event?.type === type)).map((s) => s.event);
}

export function rawSent() {
    return [...sent];
}

/** The cmd.result for one command id (the latest one), or undefined. */
export function resultOf(id) {
    return out("cmd.result")
        .filter((e) => e.cmdId === id)
        .at(-1);
}

export function resultsOf(id) {
    return out("cmd.result").filter((e) => e.cmdId === id);
}

export function join(name, { op = false, location } = {}) {
    const p = H.addPlayer({ name, op, location: location ?? { x: 5, y: 70, z: 5 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
}

export function leave(p) {
    H.fireBefore("playerLeave", { player: p });
    H.removePlayer(p);
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
}

export function rejoin(p) {
    H.rejoinPlayer(p);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
}

export function cmd(player, text, opts) {
    const res = H.runCommand(player, text, opts);
    H.runTicks(1);
    return res;
}

export const last = (p) => p.messages.at(-1) ?? "";
export const said = (p, part) => p.messages.some((m) => m.includes(part));

/** Every form in the flow was answered and none is left waiting. */
export function answered() {
    assert.equal(ui.takeUnansweredFailure(), null, "every form in the flow must be answered");
    assert.equal(ui.pendingCount(), 0, "no form may be left waiting");
    ui.clear();
}

/** Let a menu flow that awaits forms run to its end. */
export async function settle(rounds = 20) {
    for (let i = 0; i < rounds; i++) await new Promise((r) => setImmediate(r));
}

/** Count of an item id in a player's inventory. */
export function countItem(p, typeId) {
    const c = p.getComponent("minecraft:inventory").container;
    let total = 0;
    for (let i = 0; i < c.size; i++) {
        const s = c.getItem(i);
        if (s?.typeId === typeId) total += s.amount;
    }
    return total;
}

/** Fill every inventory slot with stone so nothing else fits. */
export async function fillInventory(p) {
    const { ItemStack } = await import("../mock/server.js");
    const c = p.getComponent("minecraft:inventory").container;
    for (let i = 0; i < c.size; i++) c.setItem(i, new ItemStack("minecraft:stone", 64));
}

/**
 * Overworld commands are recorded; `answer(cmd)` may return a result or throw like the engine.
 * While recording, world.getDimension also takes a bare "overworld" (the real API does; the mock only
 * knows "minecraft:overworld", and core/rewards.js runs command rewards on the bare id).
 */
export function recordCommands(answer) {
    const ow = world.getDimension("minecraft:overworld");
    const original = ow.runCommand;
    const getDimension = world.getDimension;
    const ran = [];
    ow.runCommand = (text) => {
        ran.push(text);
        const r = answer?.(text);
        return r ?? original(text);
    };
    world.getDimension = (id) => getDimension(String(id).includes(":") ? id : `minecraft:${id}`);
    return {
        ran,
        restore: () => {
            ow.runCommand = original;
            world.getDimension = getDimension;
        },
    };
}

/** No exception was thrown by a scheduled callback since the last check. */
export function noExceptions() {
    const ex = H.getExceptions();
    H.clearExceptions();
    assert.deepEqual(
        ex.map((e) => String(e?.stack ?? e)),
        [],
    );
}

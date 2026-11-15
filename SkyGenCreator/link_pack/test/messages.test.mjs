// Command / event validation against the shapes in DISCORD_CONTRACT.md.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCommand, checkEvent, MAX_COMMAND_CHARS, MAX_EVENT_CHARS } from "../scripts/messages.js";

const ID = "3f2a1c9e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";
const T = { name: "Steve", playerId: "-4294967295" };
const base = { id: ID, by: "staff#0001", at: 1759500000000 };

test("every contract command shape is accepted", () => {
    const good = [
        { type: "link.result", code: "K7Q2MX", playerId: "-123", ok: true, discordTag: "jordan" },
        { type: "link.result", code: "K7Q2MX", playerId: "-123", ok: false, error: "expired" },
        { type: "give.item", target: T, item: "minecraft:diamond", amount: 64, name: "Shiny", lore: ["a", "b"] },
        { type: "give.item", target: { name: "Alex" }, item: "minecraft:stone", amount: 1, lore: "one line" },
        { type: "give.money", target: T, amount: 2500 },
        { type: "give.rank", target: T, rank: "VIP" },
        { type: "give.package", target: { playerId: "-1" }, package: "starter" },
        { type: "mod.ban", target: T, seconds: 0, reason: "cheating" },
        { type: "mod.ban", target: T, seconds: 3600 },
        { type: "mod.unban", target: { name: "Steve" } },
        { type: "mod.kick", target: T, reason: "afk" },
        { type: "console", command: "time set day" },
        { type: "chat", author: "Jordan", text: "hello from discord" },
        { type: "unlink", playerId: "-123" },
        { type: "packages.list" },
        { type: "future.thing", anything: [1, 2, 3] },
    ];
    for (const g of good) assert.deepEqual(checkCommand({ ...base, ...g }, 100), { ok: true, cmd: { ...base, ...g } }, g.type);
});

test("bad commands are refused with their id (so they can be answered) and a reason", () => {
    const bad = [
        [{ type: "give.item", target: T, item: "minecraft:dirt" }, "missing amount"],
        [{ type: "give.item", target: {}, item: "x", amount: 1 }, "bad target"],
        [{ type: "give.money", target: T, amount: "100" }, "bad amount"],
        [{ type: "mod.ban", target: T, seconds: -5 }, "bad seconds"],
        [{ type: "console", command: "" }, "bad command"],
        [{ type: "chat", author: "x", text: "y".repeat(1001) }, "bad text"],
        [{ type: "hello", ok: true }, 'type "hello" is reserved'],
        [{ type: "Give.Item" }, "bad type"],
        [{ type: 5 }, "bad type"],
        [{ type: "link.result", code: "A", playerId: "1", ok: "yes" }, "bad ok"],
    ];
    for (const [fields, reason] of bad) {
        const r = checkCommand({ ...base, ...fields }, 100);
        assert.equal(r.ok, false, reason);
        assert.equal(r.id, ID);
        assert.equal(r.reason, reason);
    }
    assert.match(checkCommand({ ...base, type: "packages.list" }, MAX_COMMAND_CHARS + 1).reason, /too large/);
    assert.equal(checkCommand({ ...base, type: "packages.list", by: 5 }, 10).reason, "bad by");
});

test("a command without a usable id cannot be answered (id undefined)", () => {
    for (const c of [null, [], "x", { type: "chat" }, { id: "", type: "chat" }, { id: "has space", type: "chat" }, { id: "x".repeat(65), type: "chat" }]) {
        const r = checkCommand(c, 10);
        assert.equal(r.ok, false);
        assert.equal(r.id, undefined);
    }
});

test("events: contract shapes pass, missing id/at are filled in, bad ones are refused", () => {
    let n = 0;
    const mk = () => `ev-${++n}`;
    const ok = [
        { type: "cmd.result", cmdId: ID, ok: true, status: "done", detail: "gave 64 diamond" },
        { type: "cmd.result", cmdId: ID, status: "queued" },
        { type: "link.request", code: "K7Q2MX", playerId: "-123", name: "Steve" },
        { type: "chat", name: "Steve", text: "hi" },
        { type: "join", name: "Steve", playerId: "-123" },
        { type: "leave", name: "Steve" },
        { type: "ban", name: "Griefer", reason: "x" },
        { type: "status", online: ["Steve", "Alex"], max: 20, tps: 19.9 },
        { type: "packages", list: [{ id: "starter", name: "Starter kit", about: "..." }] },
    ];
    for (const e of ok) {
        const r = checkEvent(e, 50, mk, 777);
        assert.equal(r.ok, true, e.type);
        assert.equal(r.event.at, 777);
        assert.match(r.event.id, /^ev-\d+$/);
        assert.notEqual(r.event, e, "a copy, the input is not mutated");
    }
    const kept = checkEvent({ id: "main-1", at: 5, type: "join", name: "A" }, 10, mk, 9).event;
    assert.equal(kept.id, "main-1");
    assert.equal(kept.at, 5);
    const bad = [
        { type: "cmd.result", cmdId: ID, status: "finished" },
        { type: "cmd.result", status: "done" },
        { type: "link.request", code: "K7Q2MX", name: "Steve" },
        { type: "status", online: "Steve" },
        { type: "BAD" },
        { id: "bad id", type: "join", name: "x" },
        [],
    ];
    for (const e of bad) assert.equal(checkEvent(e, 10, mk, 1).ok, false, JSON.stringify(e));
    assert.equal(checkEvent({ type: "chat", name: "a", text: "b" }, MAX_EVENT_CHARS + 1, mk, 1).ok, false);
});

test("redeem codes: code.create / code.revoke commands and the code.redeemed event", () => {
    const rewards = [
        { kind: "money", amount: 50000 },
        { kind: "rank", rank: "VIP" },
        { kind: "item", item: "minecraft:diamond", amount: 3 },
        { kind: "key", crate: "mythic", amount: 2 },
        { kind: "package", package: "starter" },
    ];
    const create = { type: "code.create", code: "SG-AB2C-D3EF", rewards, uses: 1, expiresAt: 1759500000000 };
    for (const g of [create, { ...create, forPlayer: T, note: "order 7" }, { type: "code.revoke", code: "SG-AB2C-D3EF" }]) {
        assert.deepEqual(checkCommand({ ...base, ...g }, 500), { ok: true, cmd: { ...base, ...g } }, JSON.stringify(g));
    }
    const bad = [
        [{ ...create, code: "AB2C" }, "bad code"],
        [{ ...create, rewards: [] }, "bad rewards"],
        [{ ...create, rewards: [{ kind: "xp", amount: 1 }] }, "bad rewards"],
        [{ ...create, rewards: [{ kind: "toString" }] }, "bad rewards"],
        [{ ...create, rewards: [{ kind: "money", amount: "5" }] }, "bad rewards"],
        [{ ...create, uses: 0 }, "bad uses"],
        [{ ...create, expiresAt: undefined }, "missing expiresAt"],
        [{ ...create, forPlayer: {} }, "bad forPlayer"],
        [{ type: "code.revoke" }, "missing code"],
    ];
    for (const [fields, reason] of bad) assert.equal(checkCommand({ ...base, ...fields }, 500).reason, reason, reason);
    const ev = checkEvent({ type: "code.redeemed", code: "SG-AB2C-D3EF", playerId: "-123", name: "Steve", usesLeft: 0 }, 50, () => "ev-1", 5);
    assert.equal(ev.ok, true);
    assert.equal(checkEvent({ type: "code.redeemed", code: "SG-AB2C-D3EF", name: "Steve" }, 50, () => "ev-2", 5).ok, false);
    // an admin revoked a code in game
    assert.equal(checkEvent({ type: "code.revoked", code: "SG-AB2C-D3EF", by: "AdminSteve" }, 50, () => "ev-3", 5).ok, true);
    assert.equal(checkEvent({ type: "code.revoked", code: "SG-AB2C-D3EF" }, 50, () => "ev-4", 5).ok, true, "by is optional");
    assert.equal(checkEvent({ type: "code.revoked", by: "AdminSteve" }, 50, () => "ev-5", 5).ok, false);
    assert.equal(checkEvent({ type: "code.revoked", code: "SG-AB2C-D3EF", by: 7 }, 50, () => "ev-6", 5).ok, false);
});

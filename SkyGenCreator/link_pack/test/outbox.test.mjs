// The bounded event queue + ack set: drop policy, batching, commit, persistence.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPriority, Outbox } from "../scripts/outbox.js";

let n = 0;
const ev = (type, extra = {}) => ({ id: `e${++n}`, type, at: n, ...extra });

test("full queue drops the oldest LOW-priority event first and counts it", () => {
    const o = new Outbox({ maxEvents: 4 });
    const r1 = ev("cmd.result", { cmdId: "c1", status: "done" });
    const c1 = ev("chat");
    const l1 = ev("link.request");
    const c2 = ev("chat");
    o.push(r1);
    o.push(c1);
    o.push(l1);
    o.push(c2);
    o.push(ev("join"));
    assert.equal(o.dropped, 1);
    assert.deepEqual(o.events.map((e) => e.id), [r1.id, l1.id, c2.id, o.events[3].id]);
    assert.ok(!o.events.includes(c1));
    const p = new Outbox({ maxEvents: 2 });
    p.push(ev("ban"));
    p.push(ev("unban"));
    const last = ev("cmd.result");
    p.push(last);
    assert.equal(p.dropped, 1, "all priority: the oldest goes");
    assert.equal(p.events[1], last);
});

test("only the newest status event is kept", () => {
    const o = new Outbox();
    o.push(ev("status", { online: ["a"] }));
    o.push(ev("chat"));
    const s2 = ev("status", { online: ["a", "b"] });
    o.push(s2);
    assert.equal(o.events.filter((e) => e.type === "status").length, 1);
    assert.equal(o.events.at(-1), s2);
    assert.equal(o.dropped, 0);
});

test("takeBatch respects event / char / ack limits and reports `more`", () => {
    const o = new Outbox();
    for (let i = 0; i < 10; i++) o.push(ev("chat", { text: "x".repeat(100) }));
    for (let i = 0; i < 5; i++) o.ack(`c${i}`);
    let b = o.takeBatch({ maxEvents: 3, maxChars: 100000, maxAcks: 2 });
    assert.equal(b.events.length, 3);
    assert.deepEqual(b.acks, ["c0", "c1"]);
    assert.equal(b.more, true);
    b = o.takeBatch({ maxEvents: 50, maxChars: 400, maxAcks: 200 });
    assert.ok(b.events.length >= 1 && b.events.length < 10);
    b = o.takeBatch({ maxEvents: 50, maxChars: 10, maxAcks: 200 });
    assert.equal(b.events.length, 1, "one oversized event still goes alone");
    b = o.takeBatch({ maxEvents: 50, maxChars: 1e6, maxAcks: 200 });
    assert.equal(b.more, false);
    assert.equal(o.size, 10, "taking never removes");
});

test("commit forgets exactly the batch: events/acks added meanwhile survive", () => {
    const o = new Outbox();
    const a = ev("chat");
    o.push(a);
    o.ack("c1");
    const batch = o.takeBatch();
    const b = ev("cmd.result", { cmdId: "c2", status: "done" });
    o.push(b);
    o.ack("c2");
    o.commit(batch);
    assert.deepEqual(o.events, [b]);
    assert.deepEqual([...o.acks], ["c2"]);
});

test("re-acking moves the id to the back; the ack set is bounded", () => {
    const o = new Outbox({ maxAcks: 3 });
    for (const id of ["a", "b", "c", "a", "d"]) o.ack(id);
    assert.deepEqual([...o.acks], ["c", "a", "d"]);
    assert.equal(o.droppedAcks, 1);
});

test("serialize keeps priority events + acks within budget; restore merges without duplicates", () => {
    const o = new Outbox({ maxSavedChars: 600 });
    const pri = [];
    for (let i = 0; i < 10; i++) {
        const e = ev("cmd.result", { cmdId: `c${i}`, status: "delivered", detail: "d".repeat(40) });
        pri.push(e);
        o.push(e);
        o.push(ev("chat"));
    }
    o.ack("c9");
    const saved = o.serialize();
    assert.ok(saved.length <= 600, `${saved.length}`);
    const data = JSON.parse(saved);
    assert.ok(data.events.length > 0 && data.events.length < 10);
    assert.equal(data.events.at(-1).id, pri.at(-1).id, "newest kept");
    assert.ok(data.events.every((e) => e.type === "cmd.result"));

    const fresh = new Outbox();
    const already = { ...data.events[0] };
    fresh.push(already);
    const restored = fresh.restore(saved);
    assert.equal(restored, data.events.length - 1);
    assert.equal(fresh.size, data.events.length);
    assert.deepEqual([...fresh.acks], ["c9"]);
    assert.equal(fresh.restore("not json"), 0);
    assert.equal(fresh.restore('{"v":2}'), 0);
});

test("unlink and every link.* step are priority: never dropped for chat, saved across a restart", () => {
    for (const t of ["cmd.result", "link.request", "link.check", "unlink", "ban", "unban", "code.redeemed", "code.revoked"]) assert.ok(isPriority(t), t);
    for (const t of ["chat", "join", "leave", "status", "packages", "linkage", "code.other", undefined]) assert.ok(!isPriority(t), String(t));
    const o = new Outbox({ maxEvents: 3 });
    const un = ev("unlink", { playerId: "-7", name: "Steve" });
    o.push(un);
    for (let i = 0; i < 5; i++) o.push(ev("chat"));
    assert.ok(o.events.includes(un), "the unlink survived a full queue");
    assert.equal(o.dropped, 3);
    const fresh = new Outbox();
    assert.equal(fresh.restore(o.serialize()), 1);
    assert.equal(fresh.events[0].type, "unlink");
});

test("onDirty fires when the saved part changes (priority event, ack, commit), not for chat", () => {
    let calls = 0;
    const o = new Outbox({ onDirty: () => calls++ });
    o.push(ev("chat"));
    o.push(ev("status", { online: [] }));
    assert.equal(calls, 0, "low-priority events are not saved, so no save is asked for");
    o.push(ev("cmd.result", { cmdId: "c1", status: "delivered" }));
    assert.equal(calls, 1);
    o.ack("c1");
    assert.equal(calls, 2);
    o.commit(o.takeBatch());
    assert.ok(calls >= 3, "a commit that carried a priority event / ack asks for a save");
    const bad = new Outbox({
        onDirty: () => {
            throw new Error("save hook broke");
        },
    });
    bad.push(ev("ban"));
    assert.equal(bad.size, 1, "a throwing hook never breaks queueing");
    assert.equal(bad.dirty, true);
});

test("discard drops one event for good and counts it", () => {
    const o = new Outbox();
    const a = ev("chat");
    o.push(a);
    o.discard(a);
    o.discard(a);
    assert.equal(o.size, 0);
    assert.equal(o.dropped, 1);
});

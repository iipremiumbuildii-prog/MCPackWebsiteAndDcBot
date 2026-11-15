// Script-event framing: ASCII-only JSON, <= 2000-char messages, reassembly in any order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asciiJson, encodeFrames, MAX_FRAMES, MAX_MESSAGE, Reassembler } from "../scripts/frames.js";

const UNICODE = "héllo §a日本 😀   \u007f end";

test("asciiJson is pure ASCII and parses back to the same value", () => {
    const v = { text: UNICODE, n: 5, list: ["ü", { deep: "🎮" }] };
    const s = asciiJson(v);
    assert.match(s, /^[\x00-\x7e]*$/);
    assert.deepEqual(JSON.parse(s), v);
    assert.equal(asciiJson(undefined), "null");
});

test("small values are one plain message, big ones are frames of <= 2000 chars that rebuild exactly", () => {
    assert.deepEqual(encodeFrames({ type: "hello" }, "abc"), ['{"type":"hello"}']);
    const big = { type: "give.item", lore: Array.from({ length: 300 }, (_, i) => `${UNICODE} line ${i}`) };
    const frames = encodeFrames(big, "k3f9");
    assert.ok(frames.length > 1);
    for (const f of frames) {
        assert.ok(f.length <= MAX_MESSAGE, `frame of ${f.length}`);
        assert.match(f, /^#k3f9:\d+\/\d+:/);
        assert.match(f, /^[\x00-\x7e]*$/);
    }
    const r = new Reassembler();
    let out = null;
    for (const f of frames) out = r.push(f, 0);
    assert.deepEqual(JSON.parse(out), big);
});

test("frames arriving out of order, duplicated and interleaved with another set still rebuild", () => {
    const a = { type: "x", s: "a".repeat(5000) };
    const b = { type: "y", s: "b".repeat(4500) };
    const fa = encodeFrames(a, "aa");
    const fb = encodeFrames(b, "bb");
    const r = new Reassembler();
    const got = [];
    const order = [fa[2], fb[1], fa[0], fa[0], fb[0], fa[1], fb[2]];
    for (const f of order) {
        const t = r.push(f, 10);
        if (t) got.push(JSON.parse(t));
    }
    assert.deepEqual(got, [a, b]);
    assert.equal(r.open.size, 0);
});

test("malformed input is counted and ignored; mismatched n restarts the set", () => {
    const r = new Reassembler();
    for (const m of ["", "nope", "#BAD:0/2:x", "#ab:2/2:x", "#ab:0/1:x", "#ab:0/99:x", 42, "x".repeat(MAX_MESSAGE + 100)]) assert.equal(r.push(m, 0), null);
    assert.equal(r.malformed, 8);
    assert.equal(r.push("#ab:0/3:{", 0), null);
    assert.equal(r.push("#ab:1/2:}", 0), null);
    assert.equal(r.malformed, 9);
});

test("incomplete sets expire and the open-set cap evicts the oldest", () => {
    const r = new Reassembler({ maxAgeMs: 1000, maxOpen: 2 });
    r.push("#a:0/2:{", 0);
    r.push("#b:0/2:{", 0);
    r.push("#c:0/2:{", 0);
    assert.deepEqual([...r.open.keys()], ["b", "c"]);
    assert.equal(r.push("#a:1/2:}", 10), null, "a was evicted, its second half alone is not a message");
    r.push("#d:0/2:{", 5000);
    assert.equal(r.open.size, 1);
    assert.ok(r.expired >= 3);
});

test("a payload that needs more than MAX_FRAMES frames is refused (null)", () => {
    assert.equal(encodeFrames({ s: "z".repeat(MAX_MESSAGE * (MAX_FRAMES + 1)) }, "big"), null);
    assert.throws(() => encodeFrames({ s: "z".repeat(5000) }, "BAD ID"));
});

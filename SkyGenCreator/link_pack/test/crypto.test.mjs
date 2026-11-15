// The pack's pure-JS SHA-256 / HMAC against published vectors and against Node's own crypto.
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { test } from "node:test";
import { hmacHex, hmacSha256, randomHex, REPLY_LABEL, REQUEST_LABEL, safeEqualHex, sha256, signReply, signRequest, toHex, utf8Encode } from "../scripts/crypto.js";

const u8 = (buf) => new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
const fill = (n, b) => new Uint8Array(n).fill(b);
const ascii = (s) => u8(Buffer.from(s, "latin1"));

test("SHA-256 NIST vectors", () => {
    const vectors = [
        ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
        ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
        ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
        ["a".repeat(1000000), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"],
    ];
    for (const [msg, hex] of vectors) {
        assert.equal(toHex(sha256(ascii(msg))), hex, `sha256 of ${msg.length} chars`);
        assert.equal(createHash("sha256").update(msg).digest("hex"), hex, "vector sanity vs node");
    }
});

test("HMAC-SHA256 RFC 4231 vectors (the ones Node's own test-crypto-hmac uses)", () => {
    const k4 = new Uint8Array(25).map((_, i) => i + 1);
    const cases = [
        [fill(20, 0x0b), ascii("Hi There"), "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"],
        [ascii("Jefe"), ascii("what do ya want for nothing?"), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"],
        [fill(20, 0xaa), fill(50, 0xdd), "773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe"],
        [k4, fill(50, 0xcd), "82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b"],
        [fill(131, 0xaa), ascii("Test Using Larger Than Block-Size Key - Hash Key First"), "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54"],
        [
            fill(131, 0xaa),
            ascii("This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm."),
            "9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2",
        ],
    ];
    for (const [key, msg, hex] of cases) {
        assert.equal(toHex(hmacSha256(key, msg)), hex);
        assert.equal(createHmac("sha256", key).update(msg).digest("hex"), hex, "vector sanity vs node");
    }
    // Case 5: truncated to 128 bits.
    assert.equal(toHex(hmacSha256(fill(20, 0x0c), ascii("Test With Truncation"))).slice(0, 32), "a3b6167473100ee06e0c796c2955552b");
});

test("SHA-256 matches node:crypto at every padding boundary and random lengths", () => {
    const lengths = [0, 1, 55, 56, 57, 63, 64, 65, 111, 112, 119, 120, 127, 128, 129, 1000, 4097];
    for (let i = 0; i < 200; i++) lengths.push(Math.floor(Math.random() * 700));
    for (const n of lengths) {
        const data = randomBytes(n);
        assert.equal(toHex(sha256(u8(data))), createHash("sha256").update(data).digest("hex"), `length ${n}`);
    }
});

test("HMAC matches node:crypto for random keys (0..200 bytes) and messages", () => {
    for (let i = 0; i < 300; i++) {
        const key = randomBytes(Math.floor(Math.random() * 200));
        const msg = randomBytes(Math.floor(Math.random() * 600));
        assert.equal(toHex(hmacSha256(u8(key), u8(msg))), createHmac("sha256", key).update(msg).digest("hex"));
    }
});

test("UTF-8 encoding is byte-identical to Node/TextEncoder, including emoji and lone surrogates", () => {
    const samples = ["", "plain ascii", "héllo wörld", "§a colour", "日本語テキスト", "😀 emoji 🎮", "\ud800 lone high", "lone low \udc00", "end high \ud83d", "\u007f\u0080߿ࠀ￿"];
    for (let i = 0; i < 200; i++) {
        let s = "";
        for (let j = 0; j < 40; j++) s += String.fromCharCode(Math.floor(Math.random() * 0x10000));
        samples.push(s);
    }
    const te = new TextEncoder();
    for (const s of samples) {
        assert.deepEqual([...utf8Encode(s)], [...te.encode(s)], JSON.stringify(s));
        assert.deepEqual([...utf8Encode(s)], [...Buffer.from(s, "utf8")]);
    }
});

test("signRequest / signReply equal Node's HMAC over the labelled strings, with a UTF-8 secret", () => {
    const secret = "tést-secret-0123456789abcdef-0123456789abcdef-✓";
    const body = JSON.stringify({ server: "main", seq: 7, events: [{ type: "chat", text: "hi ✓ 😀" }], acks: [] });
    const time = "1759500000000";
    const nonce = "0123456789abcdef";
    const reqNonce = "fedcba9876543210";
    const node = (text) => createHmac("sha256", secret).update(text).digest("hex");
    assert.equal(signRequest(secret, time, nonce, body), node(`sgreq\n${time}\n${nonce}\n${body}`));
    assert.equal(signReply(secret, time, nonce, reqNonce, body), node(`sgres\n${time}\n${nonce}\n${reqNonce}\n${body}`));
    assert.equal(hmacHex(utf8Encode(secret), `sgreq\n${time}\n${nonce}\n${body}`), node(`sgreq\n${time}\n${nonce}\n${body}`));
    assert.equal(`${REQUEST_LABEL}/${REPLY_LABEL}`, "sgreq/sgres");
});

test("a request signature is never a valid reply signature (no reflection), and a reply is tied to its request", () => {
    const secret = "0123456789abcdef0123456789abcdef";
    const body = '{"server":"main","seq":1,"events":[],"acks":[]}';
    const time = "1759500000000";
    const nonce = "0123456789abcdef";
    const asRequest = signRequest(secret, time, nonce, body);
    // An echo of the request carries (time, nonce, sig, body); as a reply it is checked against our own nonce.
    assert.notEqual(signReply(secret, time, nonce, nonce, body), asRequest);
    const forA = signReply(secret, time, "1111111111111111", "aaaaaaaaaaaaaaaa", body);
    assert.notEqual(signReply(secret, time, "1111111111111111", "bbbbbbbbbbbbbbbb", body), forA, "same reply for another request = different signature");
    // The old unlabelled format is no longer produced by either function.
    const legacy = createHmac("sha256", secret).update(`${time}\n${nonce}\n${body}`).digest("hex");
    assert.notEqual(asRequest, legacy);
});

test("safeEqualHex: equal, case-insensitive on the received side, rejects length/type mismatch", () => {
    const a = createHmac("sha256", "k").update("m").digest("hex");
    assert.equal(safeEqualHex(a, a), true);
    assert.equal(safeEqualHex(a, a.toUpperCase()), true);
    assert.equal(safeEqualHex(a, a.slice(0, 63) + (a[63] === "0" ? "1" : "0")), false);
    assert.equal(safeEqualHex(a, a.slice(1)), false);
    assert.equal(safeEqualHex(a, ""), false);
    assert.equal(safeEqualHex(a, undefined), false);
    assert.equal(safeEqualHex("", ""), false);
});

test("randomHex gives n lower-case hex chars", () => {
    for (const n of [1, 16, 31, 64]) assert.match(randomHex(n), new RegExp(`^[0-9a-f]{${n}}$`));
    const seen = new Set();
    for (let i = 0; i < 1000; i++) seen.add(randomHex(16));
    assert.equal(seen.size, 1000);
});

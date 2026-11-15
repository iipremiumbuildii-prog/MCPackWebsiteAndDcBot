// dist build text minifiers (tools/build/min_text.mjs): Bedrock JSON with comments -> compact strict
// JSON with the same tokens (key order, duplicate keys, number spellings, string values), manifest.json
// byte-for-byte, parse failures shipped unchanged with a warning, and .lang comment/blank line removal.
// Covers a seeded random corpus (pretty JSON with comments, trailing commas, BOM and escapes against
// its known compact form) and a cross-check against lib_text.stripLang on the real source en_US.lang,
// which tools/verify_dist.mjs requires the dist .lang to equal.
// Not covered: whether the game itself reads the result - that rests on strict JSON being a subset of
// what Bedrock accepts, and on vanilla en_US.lang shipping with no comment or blank lines.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { keepExact, minifyJsonText, minifyLang, minifyTextBuffer, tokenizeJson } from "../../tools/build/min_text.mjs";
import { stripLang } from "../../tools/build/lib_text.mjs";

// Runs fn with a recording warn callback; returns { out, warnings }.
function withWarn(fn) {
    const warnings = [];
    const out = fn((m) => warnings.push(m));
    return { out, warnings };
}
const json = (text, path = "x.json") => withWarn((warn) => minifyJsonText(text, path, { warn }));

test("comments, whitespace, trailing commas and a BOM go; comment-like text in strings stays", () => {
    const src = '﻿// header\n{\r\n\t"url": "http://a/*b*/c", /* block\n comment */ "list": [1, 2, 3,],\n\t"o": {"k": true,}, // tail\n}\n';
    const { out, warnings } = json(src);
    assert.equal(out, '{"url":"http://a/*b*/c","list":[1,2,3],"o":{"k":true}}');
    assert.deepEqual(warnings, []);
});

test("key order, duplicate keys and number spellings survive byte-for-byte", () => {
    const src = '{ "b": 1.0, "a": -0, "b": 1e3, "c": 0.50, "d": 2.5E-3, "big": 123456789012345678901234567890 }';
    assert.equal(json(src).out, '{"b":1.0,"a":-0,"b":1e3,"c":0.50,"d":2.5E-3,"big":123456789012345678901234567890}');
});

test("integer-like keys keep their place (JSON.stringify would move them first)", () => {
    // The real dist has this shape: a particle colour gradient.
    const src = '{ "gradient": { "0.0": "#D94B3127", "1": "#D9080808" } }';
    const out = json(src).out;
    assert.equal(out, '{"gradient":{"0.0":"#D94B3127","1":"#D9080808"}}');
    assert.notEqual(JSON.stringify(JSON.parse(src)), out, "the naive round trip really does reorder");
});

test("string escapes: shortest spelling with the same value, invisible characters stay escaped", () => {
    const cases = [
        ['"\\u00a7lGold"', '"§lGold"'],
        ['"a\\/b"', '"a/b"'],
        ['"\\u0041"', '"A"'],
        ['"\\ud83d\\ude00"', '"😀"'],
        ['"\\ue100"', '""'], // private use: Bedrock's glyph icons, written raw
        ['"\\u000a\\u0009\\u0008\\u000c\\u000d"', '"\\n\\t\\b\\f\\r"'],
        ['"\\u0022\\u005c"', '"\\"\\\\"'],
        ['"\\u0000\\u001F"', '"\\u0000\\u001F"'],
        ['"\\ud800x"', '"\\ud800x"'], // lone surrogate
        ['"\\u2028\\ufeff\\u007f\\u0085\\uffff"', '"\\u2028\\ufeff\\u007f\\u0085\\uffff"'],
        ['"tab\there"', '"tab\\there"'], // raw control character (lenient input) -> escaped
    ];
    for (const [src, want] of cases) {
        const { out, warnings } = json(`[${src}]`);
        assert.deepEqual(warnings, [], src);
        // A raw-tab source is 1 byte shorter than its strict form: the input comes back as-is.
        if (src.includes("\t")) {
            assert.equal(out, `[${src}]`, "never larger than the input");
            continue;
        }
        assert.equal(out, `[${want}]`, src);
        assert.deepEqual(JSON.parse(out), JSON.parse(`[${src}]`), src);
    }
});

test("manifest.json is returned byte-for-byte, wherever it is and however it is spelled", () => {
    const src = '{\n  // pack header\n  "format_version": 2,\n}\n';
    for (const path of ["manifest.json", "BP/manifest.json", "dist\\RP\\Manifest.JSON"]) {
        assert.equal(keepExact(path), true, path);
        assert.equal(json(src, path).out, src, path);
        const buf = Buffer.from(src);
        assert.equal(minifyTextBuffer(buf, path), buf, `${path}: same Buffer object`);
    }
    assert.equal(keepExact("RP/not_manifest.json"), false);
    assert.equal(json(src, "RP/not_manifest.json").out, '{"format_version":2}');
});

test("anything unreadable comes back unchanged, with one warning naming the file", () => {
    const bad = [
        ['{"a": "x', "unterminated string"],
        ["{/* x", "unterminated /* comment"],
        ["{'a': 1}", "not JSON"],
        ['{"a": NaN}', "not JSON"],
        ["{a: 1}", "not JSON"],
        ['{"a": 0x10}', "not JSON"],
        ['{"a": 01}', "not JSON"],
        ['{"a": 1.}', "not JSON"],
        ['{"a": "\\x"}', "bad escape"],
        ['{"a": "\\u12"}', "bad \\u escape"],
        ["[1 2]", "self-check"], // "[12]" parses, but it is one token where the source had two
        ["[true null]", "JSON"], // "[truenull]" fails the strict parse
        ["[1,,2]", "JSON"],
        ["[,]", "JSON"],
        ['{"a":1} {"b":2}', "JSON"],
        ["  // only a comment\n", "JSON"],
        ["", "JSON"],
    ];
    for (const [src, part] of bad) {
        const { out, warnings } = json(src, "RP/bad.json");
        assert.equal(out, src, JSON.stringify(src));
        assert.equal(warnings.length, 1, JSON.stringify(src));
        assert.ok(warnings[0].startsWith("RP/bad.json: ") && warnings[0].includes(part), `${JSON.stringify(src)} -> ${warnings[0]}`);
    }
});

test("already-compact input comes back as the identical string; a // comment may end at CR", () => {
    const compact = '{"a":[1,{"b":null}],"c":"§"}';
    assert.equal(json(compact).out, compact);
    assert.equal(json('{"a":1 // cr-only line end\r}').out, '{"a":1}');
    assert.equal(json("[1//x\n,2]").out, "[1,2]");
});

test("minifyTextBuffer: .json compacted, .lang stripped; .material, other files and bad UTF-8 untouched", () => {
    assert.equal(minifyTextBuffer(Buffer.from('{ "a" : [ 1 , 2 ] }\n'), "RP/x.json").toString(), '{"a":[1,2]}');
    assert.equal(minifyTextBuffer(Buffer.from("## c\na=b\n\n"), "RP/texts/en_US.lang").toString(), "a=b\n");
    // .material: verify_dist step (e) wants it byte-identical, so the buffer helper skips it...
    const mat = Buffer.from('{\n\t"materials": {\n\t\t"version": "1.0.0",\n\t\t"glass:entity": { "+states": [ "Blending" ] }\n\t}\n}\n');
    assert.equal(minifyTextBuffer(mat, "RP/materials/entity.material"), mat);
    // ...but it is plain Bedrock JSON, which minifyJsonText compacts when asked directly.
    assert.equal(json(mat.toString(), "RP/materials/entity.material").out, '{"materials":{"version":"1.0.0","glass:entity":{"+states":["Blending"]}}}');
    const js = Buffer.from("const a = 1;  // c\n");
    assert.equal(minifyTextBuffer(js, "BP/scripts/a.js"), js);
    const broken = Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x20, 0x22, 0xff, 0x22, 0x7d]); // {"a": "<FF>"}
    const { out, warnings } = withWarn((warn) => minifyTextBuffer(broken, "RP/x.json", { warn }));
    assert.equal(out, broken);
    assert.deepEqual(warnings, ["RP/x.json: not valid UTF-8 - left unchanged"]);
    const same = Buffer.from('{"a":1}');
    assert.equal(minifyTextBuffer(same, "RP/y.json"), same, "unchanged -> same Buffer object");
});

test("tokenizeJson exposes decoded string values and raw number spellings", () => {
    const toks = tokenizeJson('{"k\\u0041": 1.50}');
    assert.deepEqual(toks.map((t) => [t.t, t.t === "s" ? t.value : t.raw]), [["p", "{"], ["s", "kA"], ["p", ":"], ["n", "1.50"], ["p", "}"]]);
});

// ---------------------------------------------------------------------------------------------
// Seeded random corpus: each generated value has a "pretty" spelling (random whitespace, comments,
// trailing commas, escapes, BOM) and its known compact spelling.
// ---------------------------------------------------------------------------------------------
function mulberry32(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const rnd = mulberry32(20260927);
const pick = (list) => list[Math.floor(rnd() * list.length)];
// [pretty spellings..., compact spelling] of one character of string content.
const CHARS = [
    ["a", "a"], ["Z", "Z"], [" ", " "], ["/", "\\/", "/"], ["§", "\\u00a7", "§"], ["\\n", "\\u000a", "\\n"],
    ['\\"', "\\u0022", '\\"'], ["\\\\", "\\u005c", "\\\\"], ["\\u0001", "\\u0001"], ["😀", "\\ud83d\\ude00", "😀"],
    ["/*", "/*"], ["//", "//"], ["#", "#"], ["é", "\\u00E9", "é"],
];
const NUMBERS = ["0", "-0", "1", "1.0", "0.50", "1e3", "-2.5E-3", "3.14159", "123456789012345678901234567890", "-7"];
const KEYS = ["a", "b", "0", "1", "10", "0.0", "a", "é", "k/1", "minecraft:geometry"];
function gap() {
    let s = "";
    const n = Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) s += pick([" ", "\t", "\n", "\r\n", " // note\n", " /* c */ ", "/**/"]);
    return s;
}
function str(chars) {
    let pretty = '"';
    let compact = '"';
    for (const c of chars) {
        const spell = c.slice(0, Math.max(1, c.length - 1));
        pretty += pick(spell);
        compact += c[c.length - 1];
    }
    return [`${pretty}"`, `${compact}"`];
}
function randString() {
    const chars = Array.from({ length: Math.floor(rnd() * 6) }, () => pick(CHARS));
    return str(chars);
}
function value(depth) {
    const r = rnd();
    if (depth > 3 || r < 0.35) {
        const kind = pick(["n", "s", "l"]);
        if (kind === "n") {
            const n = pick(NUMBERS);
            return [n, n];
        }
        if (kind === "l") {
            const l = pick(["true", "false", "null"]);
            return [l, l];
        }
        return randString();
    }
    const isObj = r < 0.7;
    const n = Math.floor(rnd() * 4);
    const parts = [];
    for (let i = 0; i < n; i++) {
        const [pv, cv] = value(depth + 1);
        if (isObj) {
            const [pk, ck] = rnd() < 0.7 ? str([...pick(KEYS)].map((c) => CHARS.find((x) => x[x.length - 1] === c) ?? [c, c])) : randString();
            parts.push([`${gap()}${pk}${gap()}:${gap()}${pv}${gap()}`, `${ck}:${cv}`]);
        } else parts.push([`${gap()}${pv}${gap()}`, cv]);
    }
    const [o, c] = isObj ? ["{", "}"] : ["[", "]"];
    const trailing = parts.length && rnd() < 0.3 ? `,${gap()}` : "";
    return [`${o}${parts.map((p) => p[0]).join(",")}${trailing}${c}`, `${o}${parts.map((p) => p[1]).join(",")}${c}`];
}

test("random corpus: 400 pretty documents minify to their known compact form", () => {
    for (let k = 0; k < 400; k++) {
        const [pretty, compact] = value(0);
        const src = `${rnd() < 0.2 ? "﻿" : ""}${gap()}${pretty}${gap()}`;
        const { out, warnings } = json(src, `corpus/${k}.json`);
        const want = Buffer.byteLength(compact) < Buffer.byteLength(src) ? compact : src;
        assert.deepEqual(warnings, [], `#${k}: ${src}`);
        assert.equal(out, want, `#${k}: ${JSON.stringify(src)}`);
        JSON.parse(compact);
    }
});

// ---------------------------------------------------------------------------------------------
// .lang
// ---------------------------------------------------------------------------------------------
test("minifyLang drops ## comment lines and blank lines only; every other line kept byte-for-byte", () => {
    const src = [
        "## BEGIN genblocks (tools/make_genblocks.mjs)",
        "pack.name=SkyGen",
        "",
        "   ",
        "\t",
        "item.sg:a.name=Mount ", // trailing space is part of the value (vanilla has these)
        "item.sg:b.name=B\t## inline comment - the game strips it, kept as written",
        "  ## indented: not a comment line, kept",
        "#single=hash kept",
        "no equals sign kept",
        "tag=#hashtag and §cColour ",
        "pack.name=SkyGen duplicate",
        "## END genblocks",
        "",
    ].join("\r\n");
    assert.equal(
        minifyLang(src),
        [
            "pack.name=SkyGen",
            "item.sg:a.name=Mount ",
            "item.sg:b.name=B\t## inline comment - the game strips it, kept as written",
            "  ## indented: not a comment line, kept",
            "#single=hash kept",
            "no equals sign kept",
            "tag=#hashtag and §cColour ",
            "pack.name=SkyGen duplicate",
            "",
        ].join("\n"),
    );
});

test("minifyLang: BOM kept, no trailing newline in -> one out, all-comment file -> empty", () => {
    assert.equal(minifyLang("﻿## c\na=b"), "﻿a=b\n");
    assert.equal(minifyLang("a=b\nc=d"), "a=b\nc=d\n");
    assert.equal(minifyLang("## only\n\n"), "");
    assert.equal(minifyLang(""), "");
});

test("minifyLang equals lib_text.stripLang on the real source en_US.lang (verify_dist checks that)", () => {
    const file = new URL("../../RP/texts/en_US.lang", import.meta.url);
    if (!existsSync(file)) return;
    const text = readFileSync(file, "utf8");
    const out = minifyLang(text);
    assert.equal(out, stripLang(text));
    const entries = text.split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("##"));
    assert.deepEqual(out.split("\n").filter((l) => l.includes("=")), entries);
});

await run();

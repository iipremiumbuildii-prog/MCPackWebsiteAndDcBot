// Lossless text minifiers for the dist build: Bedrock JSON and .lang. Drop-in for lib_text's
// compactJson/stripLang (same output on every real pack file, manifest.json aside), but linear time:
// compactJson is quadratic on big files (36 s for crusader_chestplate.geo.json, 0.24 s here).
// Unit tests: harness/tests/scenario.build_text.test.mjs.
//
//   minifyJsonText(text, path?, { warn? })  -> string   compact strict JSON, or `text` unchanged
//   minifyLang(text)                         -> string   comment and blank lines dropped
//   minifyTextBuffer(buf, path, { warn? })   -> Buffer   .json / .lang by extension; the SAME Buffer
//                                                        object back whenever nothing changes
//   keepExact(path)                          -> boolean  files shipped byte-for-byte (manifest.json)
//   tokenizeJson(text)                       -> tokens   the lenient reader minifyJsonText uses
//
// .material files are JSON too and minifyJsonText compacts them, but minifyTextBuffer leaves them
// alone: tools/build/verify.mjs step (e) requires every non-.js/.json/.lang/.png file to be
// byte-identical to the source (and the only one, RP/materials/entity.material, would save 22 B zipped).
//
// Why tokens and not JSON.parse + JSON.stringify: a parse/stringify round trip moves integer-like keys
// to the front of their object (the real dist has one: a particle colour gradient written
// {"0.0": .., "1": ..} would come out {"1": .., "0.0": ..}), collapses duplicate keys, and respells
// numbers (1.0 -> 1 turns a float into an int for Bedrock's typed reader). Here only whitespace,
// comments, trailing commas and a leading BOM go, and string escapes are shortened where the decoded
// value is the same. Every result is checked: it must parse strictly AND re-tokenize to the same
// sequence (same key order, duplicates, number spellings, decoded string values) as the input.

const WS = " \t\n\r";
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const LITERAL = /true|false|null/y;
const SIMPLE_ESCAPES = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
const SHORT_OUT = { 8: "\\b", 9: "\\t", 10: "\\n", 12: "\\f", 13: "\\r", 34: '\\"', 92: "\\\\" };

function defaultWarn(message) {
    console.warn(`[min_text] ${message}`);
}

/** Files that ship byte-for-byte: every manifest.json (any folder, any case, / or \ separators). */
export function keepExact(path = "") {
    return /(^|[\\/])manifest\.json$/i.test(String(path));
}

// A code point that is written raw in the output (instead of as a \u escape) only when it is plainly
// visible text: no C0/C1 controls, DEL, lone surrogates, U+2028/2029, BOM or U+FFF0..FFFF specials.
function writableRaw(cp) {
    if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) return false;
    if (cp >= 0xd800 && cp <= 0xdfff) return false;
    if (cp === 0x2028 || cp === 0x2029 || cp === 0xfeff || (cp >= 0xfff0 && cp <= 0xffff)) return false;
    return true;
}

// Reads one string literal starting at s[i] === '"'. Returns { end, value, out }: `value` is the
// decoded string, `out` its shortest strict-JSON spelling with the same value. Raw control
// characters inside the string (lenient readers accept them) are escaped in `out`.
function readString(s, i) {
    let j = i + 1;
    let value = "";
    let out = '"';
    for (;;) {
        if (j >= s.length) throw new Error(`unterminated string at offset ${i}`);
        const c = s[j];
        if (c === '"') break;
        if (c !== "\\") {
            const code = c.charCodeAt(0);
            value += c;
            out += code < 0x20 ? SHORT_OUT[code] ?? `\\u${code.toString(16).padStart(4, "0")}` : c;
            j++;
            continue;
        }
        const e = s[j + 1];
        if (e in SIMPLE_ESCAPES) {
            value += SIMPLE_ESCAPES[e];
            out += e === "/" ? "/" : `\\${e}`;
            j += 2;
            continue;
        }
        if (e !== "u") throw new Error(`bad escape \\${e ?? ""} at offset ${j}`);
        const hex = s.slice(j + 2, j + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error(`bad \\u escape at offset ${j}`);
        const cp = parseInt(hex, 16);
        // A high surrogate escape followed by a low surrogate escape is one character.
        const next = cp >= 0xd800 && cp <= 0xdbff && s[j + 6] === "\\" && s[j + 7] === "u" ? s.slice(j + 8, j + 12) : "";
        const lo = /^[0-9a-fA-F]{4}$/.test(next) ? parseInt(next, 16) : -1;
        if (lo >= 0xdc00 && lo <= 0xdfff) {
            const pair = String.fromCharCode(cp, lo);
            value += pair;
            out += pair; // any valid pair is a visible supplementary-plane character (emoji, CJK ext.)
            j += 12;
            continue;
        }
        const ch = String.fromCharCode(cp);
        value += ch;
        if (SHORT_OUT[cp]) out += SHORT_OUT[cp];
        else if (writableRaw(cp)) out += ch;
        else out += s.slice(j, j + 6); // keep the escape as written
        j += 6;
    }
    return { end: j + 1, value, out: `${out}"` };
}

/**
 * Lenient Bedrock JSON -> tokens. Accepts // and block comments, trailing commas, a leading BOM and
 * raw control characters inside strings; rejects everything else that is not JSON (single quotes,
 * NaN/Infinity, hex, unquoted keys, stray characters). Token: { t, raw, out?, value? } where t is
 * "p" (punctuation), "s" (string), "n" (number) or "l" (true/false/null). Grammar is NOT checked
 * here - minifyJsonText checks it with a strict JSON.parse of the result.
 */
export function tokenizeJson(text) {
    const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const tokens = [];
    let i = 0;
    while (i < s.length) {
        const c = s[i];
        if (WS.includes(c)) {
            i++;
        } else if (c === "/" && s[i + 1] === "/") {
            while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++;
        } else if (c === "/" && s[i + 1] === "*") {
            const e = s.indexOf("*/", i + 2);
            if (e < 0) throw new Error(`unterminated /* comment at offset ${i}`);
            i = e + 2;
        } else if ("{}[]:,".includes(c)) {
            tokens.push({ t: "p", raw: c });
            i++;
        } else if (c === '"') {
            const r = readString(s, i);
            tokens.push({ t: "s", raw: s.slice(i, r.end), out: r.out, value: r.value });
            i = r.end;
        } else {
            NUMBER.lastIndex = LITERAL.lastIndex = i;
            const m = NUMBER.exec(s) ?? LITERAL.exec(s);
            // A number/literal must end at a delimiter, so "01", "1.", "truex" and "0x10" fail here.
            const after = m ? s[i + m[0].length] : undefined;
            if (!m || (after !== undefined && !WS.includes(after) && !"{}[]:,/".includes(after))) {
                throw new Error(`not JSON at offset ${i}: ${JSON.stringify(s.slice(i, i + 12))}`);
            }
            tokens.push({ t: /^[-\d]/.test(m[0]) ? "n" : "l", raw: m[0] });
            i += m[0].length;
        }
    }
    return tokens;
}

const same = (a, b) => a.t === b.t && (a.t === "s" ? a.value === b.value : a.raw === b.raw);
const endsValue = (tok) => tok && (tok.t !== "p" || tok.raw === "}" || tok.raw === "]");
const closes = (tok) => tok && (tok.raw === "}" || tok.raw === "]") && tok.t === "p";
// A trailing comma: one that follows a value and comes right before } or ]. "[,]" keeps its comma
// (and then fails the strict parse) - that is not a trailing comma, it is a broken file.
const trailingComma = (tok, k, all) => tok.t === "p" && tok.raw === "," && endsValue(all[k - 1]) && closes(all[k + 1]);

/**
 * Bedrock JSON (comments allowed) -> the shortest strict JSON with the same meaning to the game.
 * manifest.json comes back untouched. Anything that cannot be read, or whose result fails the
 * self-check, comes back untouched too, with a warning through `warn`. A result that would not be
 * smaller is not used (the input string itself is returned).
 */
export function minifyJsonText(text, path = "", { warn = defaultWarn } = {}) {
    if (keepExact(path)) return text;
    try {
        const tokens = tokenizeJson(text).filter((tok, k, all) => !trailingComma(tok, k, all));
        const out = tokens.map((tok) => (tok.t === "s" ? tok.out : tok.raw)).join("");
        JSON.parse(out); // strict grammar: brackets balance, no "1 2", no "[1,,2]", no empty file
        const again = tokenizeJson(out);
        if (again.length !== tokens.length || again.some((tok, k) => !same(tok, tokens[k]))) {
            throw new Error("self-check failed: the compact form does not re-read as the same tokens");
        }
        return Buffer.byteLength(out, "utf8") < Buffer.byteLength(text, "utf8") ? out : text;
    } catch (e) {
        warn(`${path || "(json)"}: ${e.message} - left unchanged`);
        return text;
    }
}

/**
 * .lang -> the same entries with full-line "##" comments and blank (spaces/tabs only) lines dropped
 * and CRLF turned into LF. Every other line is kept byte-for-byte and in order: inline "\t##"
 * comments, trailing spaces (vanilla has meaningful ones, e.g. "commands.inputpermission.mount=Mount "),
 * single-"#" lines, lines without "=" and duplicate keys. A leading BOM is kept. Vanilla en_US.lang
 * (1.26.52) itself ships with no comment or blank lines at all, so the output matches its format.
 */
export function minifyLang(text) {
    const bom = text.charCodeAt(0) === 0xfeff ? "﻿" : "";
    const kept = [];
    for (const raw of (bom ? text.slice(1) : text).split("\n")) {
        const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
        if (/^[ \t]*$/.test(line) || line.startsWith("##")) continue;
        kept.push(line);
    }
    return kept.length ? `${bom}${kept.join("\n")}\n` : bom;
}

/**
 * Build helper: minify one pack file by extension (.json, .lang); anything else - and every
 * manifest.json - is returned as the same Buffer. A file that is not valid UTF-8 is returned
 * unchanged (decoding it would lose bytes), with a warning.
 */
export function minifyTextBuffer(buf, path, { warn = defaultWarn } = {}) {
    const kind = /\.json$/i.test(path) ? "json" : /\.lang$/i.test(path) ? "lang" : "";
    if (!kind || keepExact(path)) return buf;
    const text = buf.toString("utf8");
    if (text.includes("�") && !Buffer.from(text, "utf8").equals(buf)) {
        warn(`${path}: not valid UTF-8 - left unchanged`);
        return buf;
    }
    const out = kind === "json" ? minifyJsonText(text, path, { warn }) : minifyLang(text);
    if (out === text) return buf;
    const data = Buffer.from(out, "utf8");
    return data.length < buf.length ? data : buf;
}

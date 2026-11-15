// Form text rules, shared by lib.mjs (checked after every test) and scenario.formtext.test.mjs.
//
// Forms are drawn dark (RP/ui): BP/scripts/core/ui.js swaps the colours that cannot be read there
// (§0/§8 -> §7, §1 -> §9, §4 -> §c, §5 -> §d). Every button line is written to fit BUTTON_BUDGET
// visible characters (colour codes do not count); in game only a line over 32 is cut, as a safety
// net for very long names.
//
// Two checks keep it that way:
//  - runtime: the server-ui mock records any unreadable colour, and any button line over the
//    budget, that reaches a form - whether fixed text or built from names and numbers. lib.mjs
//    run() fails the test that caused it.
//  - static: scanSources() reads every literal in a button / title / label position in
//    BP/scripts, so menus that no test opens are covered too.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BUTTON_BUDGET = 24; // must equal BUTTON_LINE_MAX in BP/scripts/core/ui.js
export const TITLE_BUDGET = 24; // fixed text of a form title
export const LABEL_BUDGET = 100; // one line of a modal label (labels wrap, so this only stops essays)

// Areas someone else is reworking right now: their problems are printed as notes and do not fail
// a test. Remove an entry once that area follows the rules.
export const ELSEWHERE = [];

const SCRIPTS = fileURLToPath(new URL("../../BP/scripts/", import.meta.url));

export function visibleLength(line) {
    return Array.from(String(line).replace(/§[\s\S]?/g, "")).length;
}

export function isElsewhere(rel) {
    return !!rel && ELSEWHERE.some((p) => rel === p || rel.startsWith(p));
}

// --- sources --------------------------------------------------------------------------------------
let sources = null;
export function scriptSources() {
    if (sources) return sources;
    sources = new Map();
    const walk = (dir) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) walk(p);
            else if (p.endsWith(".js")) sources.set(path.relative(SCRIPTS, p).replace(/\\/g, "/"), readFileSync(p, "utf8"));
        }
    };
    walk(SCRIPTS);
    return sources;
}

// The pack file a recorded problem came from: the first BP/scripts frame that is not core/ui.js.
export function callerOf(stack) {
    for (const raw of String(stack ?? "").split("\n")) {
        const m = /BP[\\/]scripts[\\/]([^?:)]+?\.js)(?:\?[^:)]*)?:(\d+)/.exec(raw);
        if (m && m[1].replace(/\\/g, "/") !== "core/ui.js") return { rel: m[1].replace(/\\/g, "/"), line: Number(m[2]) };
    }
    return null;
}

// Files whose source holds the longest plain piece of this text (at least 6 characters).
export function filesContaining(text) {
    const pieces = String(text)
        .split(/§[\s\S]?|\n/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 6)
        .sort((a, b) => b.length - a.length);
    for (const piece of pieces) {
        const hits = [...scriptSources()].filter(([, src]) => src.includes(piece)).map(([rel]) => rel);
        if (hits.length) return hits;
    }
    return [];
}

// A recorded problem belongs to an ELSEWHERE area when the form was built there, or when its text
// only appears in files there (a gens menu entry shown by menus.js, say).
export function ownedElsewhere(v) {
    if (isElsewhere(v.caller?.rel)) return true;
    const hits = filesContaining(v.text);
    return hits.length > 0 && hits.every(isElsewhere);
}

export function describe(v) {
    const at = v.caller ? `${v.caller.rel}:${v.caller.line}` : "(no pack frame)";
    const form = JSON.stringify(v.form ?? "");
    if (v.kind === "long") {
        return `${at} form ${form}: ${v.where} line is ${visibleLength(v.text)} characters, over ${BUTTON_BUDGET}: ${JSON.stringify(v.text)} - write it shorter`;
    }
    return `${at} form ${form}: ${v.code} (unreadable on a dark form) reached the ${v.where}: ${JSON.stringify(v.text)} - build forms with core/ui.js`;
}

// --- static scan ----------------------------------------------------------------------------------
const PUNCT = ["...", "===", "!==", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "**"];
const REGEX_AFTER = new Set(["return", "typeof", "in", "of", "new", "delete", "void", "throw", "case", "else", "yield", "await"]);
const unescape = (raw) =>
    raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g, (all, e) => {
        if (e.startsWith("u{")) return String.fromCodePoint(parseInt(e.slice(2, -1), 16));
        if (e[0] === "u" && e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
        if (e[0] === "x" && e.length === 3) return String.fromCharCode(parseInt(e.slice(1), 16));
        return { n: "\n", t: "\t", r: "\r", "\n": "" }[e] ?? e;
    });

// Tokens: { t: "str" | "tpl" | "id" | "num" | "punc" | "regex", v, line }; a "tpl" has
// parts: [{ s } | { expr: true }]. Enough JavaScript to find literals - not a parser.
export function tokenize(src) {
    const out = [];
    let i = 0;
    let line = 1;
    const readString = (q) => {
        const at = line;
        let raw = "";
        for (i++; i < src.length && src[i] !== q; i++) {
            if (src[i] === "\\") raw += src[i++];
            if (src[i] === "\n") line++;
            raw += src[i];
        }
        i++;
        return { t: "str", v: unescape(raw), line: at };
    };
    const readTemplate = () => {
        const at = line;
        const parts = [];
        let raw = "";
        for (i++; i < src.length && src[i] !== "`"; i++) {
            if (src[i] === "\\") raw += src[i++];
            else if (src[i] === "$" && src[i + 1] === "{") {
                parts.push({ s: unescape(raw) }, { expr: true });
                raw = "";
                i += 2;
                for (let depth = 1; i < src.length; ) {
                    const c = src[i];
                    if (c === "`") readTemplate();
                    else if (c === '"' || c === "'") readString(c);
                    else {
                        if (c === "{") depth++;
                        if (c === "}" && --depth === 0) break;
                        if (c === "\n") line++;
                        i++;
                    }
                }
                continue;
            }
            if (src[i] === "\n") line++;
            raw += src[i];
        }
        i++;
        parts.push({ s: unescape(raw) });
        return { t: "tpl", parts, line: at };
    };
    const regexAllowed = () => {
        const p = out[out.length - 1];
        if (!p) return true;
        if (p.t === "id") return REGEX_AFTER.has(p.v);
        if (p.t === "punc") return ![")", "]", "}"].includes(p.v);
        return false;
    };
    while (i < src.length) {
        const c = src[i];
        if (c === "\n") {
            line++;
            i++;
        } else if (/\s/.test(c)) i++;
        else if (src.startsWith("//", i)) while (i < src.length && src[i] !== "\n") i++;
        else if (src.startsWith("/*", i)) {
            const end = src.indexOf("*/", i + 2);
            const stop = end < 0 ? src.length : end + 2;
            line += (src.slice(i, stop).match(/\n/g) ?? []).length;
            i = stop;
        } else if (c === '"' || c === "'") out.push(readString(c));
        else if (c === "`") out.push(readTemplate());
        else if (/[A-Za-z_$]/.test(c)) {
            const m = /^[\w$]+/.exec(src.slice(i, i + 80));
            out.push({ t: "id", v: m[0], line });
            i += m[0].length;
        } else if (/[0-9]/.test(c)) {
            const m = /^[\w.]+/.exec(src.slice(i, i + 80));
            out.push({ t: "num", v: m[0], line });
            i += m[0].length;
        } else if (c === "/" && regexAllowed()) {
            let j = i + 1;
            for (let cls = false; j < src.length && src[j] !== "\n"; j++) {
                if (src[j] === "\\") j++;
                else if (src[j] === "[") cls = true;
                else if (src[j] === "]") cls = false;
                else if (src[j] === "/" && !cls) break;
            }
            for (j++; /[a-z]/.test(src[j] ?? ""); ) j++;
            out.push({ t: "regex", v: src.slice(i, j), line });
            i = j;
        } else {
            const p = PUNCT.find((x) => src.startsWith(x, i)) ?? c;
            out.push({ t: "punc", v: p, line });
            i += p.length;
        }
    }
    return out;
}

const OPEN = new Set(["(", "[", "{"]);
const CLOSE = new Set([")", "]", "}"]);

// The tokens of one expression from index k up to a depth-0 , ; ) ] }
function expressionAt(toks, k) {
    const out = [];
    for (let depth = 0; k < toks.length; k++) {
        const t = toks[k];
        if (t.t === "punc" && depth === 0 && [",", ";", ")", "]", "}"].includes(t.v)) break;
        if (t.t === "punc" && OPEN.has(t.v)) depth++;
        if (t.t === "punc" && CLOSE.has(t.v)) depth--;
        out.push(t);
    }
    return out;
}

function topLevel(toks, pred) {
    for (let i = 0, depth = 0; i < toks.length; i++) {
        const t = toks[i];
        if (t.t !== "punc") continue;
        if (OPEN.has(t.v)) depth++;
        else if (CLOSE.has(t.v)) depth--;
        else if (depth === 0 && pred(t.v)) return i;
    }
    return -1;
}

// Every text an expression can produce: ternary branches and ||/?? sides are separate texts.
function branches(toks) {
    const q = topLevel(toks, (v) => v === "?");
    if (q >= 0) {
        const rest = toks.slice(q + 1);
        let nest = 0;
        const colon = topLevel(rest, (v) => (v === "?" ? (nest++, false) : v === ":" && nest-- === 0));
        if (colon >= 0) return [...branches(rest.slice(0, colon)), ...branches(rest.slice(colon + 1))];
    }
    const or = topLevel(toks, (v) => v === "||" || v === "??");
    if (or >= 0) return [...branches(toks.slice(0, or)), ...branches(toks.slice(or + 1))];
    return [toks];
}

const DYN = "\u0001"; // a ${...} or non-literal operand; counted as one character
// One branch as text (DYN for anything that is not a literal), or null when it has no literal.
function textOf(toks) {
    while (toks.length > 1 && toks[0].v === "(" && toks[toks.length - 1].v === ")") toks = toks.slice(1, -1);
    let s = "";
    let literal = false;
    let inOperand = false;
    for (let i = 0, depth = 0; i < toks.length; i++) {
        const t = toks[i];
        if (t.t === "punc" && depth === 0 && t.v === "+") {
            inOperand = false;
            continue;
        }
        if (t.t === "punc" && OPEN.has(t.v)) depth++;
        if (t.t === "punc" && CLOSE.has(t.v)) depth--;
        if (inOperand) continue;
        inOperand = true;
        if (t.t === "str" && depth === 0) s += t.v;
        else if (t.t === "tpl" && depth === 0) s += t.parts.map((p) => (p.expr ? DYN : p.s)).join("");
        else {
            s += DYN;
            continue;
        }
        literal = true;
    }
    return literal ? s : null;
}

const BUTTON_ROLES = new Set(["text", "closeText", "submit", "yes", "no"]);
const budgetOf = (role) => (BUTTON_ROLES.has(role) ? BUTTON_BUDGET : role === "title" ? TITLE_BUDGET : LABEL_BUDGET);

// Every literal line in a form-text position whose fixed part is over its budget:
// [{ rel, line, role, text, length, budget, elsewhere }]. A source line holding "formtext-ok" in
// a comment is skipped (for a `text:`/`title:`/`label:` key that is not form text at all).
export function scanSources() {
    const found = [];
    for (const [rel, src] of scriptSources()) {
        const srcLines = src.split("\n");
        const toks = tokenize(src);
        const take = (role, expr) => {
            for (const b of branches(expr)) {
                const text = textOf(b);
                if (text === null) continue;
                const at = b[0]?.line ?? 0;
                if (/formtext-ok/.test(srcLines[at - 1] ?? "")) continue;
                for (const piece of text.split("\n")) {
                    const length = visibleLength(piece);
                    if (length <= budgetOf(role)) continue;
                    found.push({ rel, line: at, role, text: piece.replaceAll(DYN, "${}"), length, budget: budgetOf(role), elsewhere: isElsewhere(rel) });
                }
            }
        };
        for (let k = 1; k < toks.length - 1; k++) {
            const t = toks[k];
            if (t.t !== "id") continue;
            if (/BUTTONS$/.test(t.v) && toks[k + 1].v === "=" && ["{", "["].includes(toks[k + 2]?.v)) {
                // a table of button texts (ADMIN_BUTTONS = {...}, MENU_BUTTONS = [...]): every literal in it
                for (let j = k + 3, depth = 1; j < toks.length && depth > 0; j++) {
                    const u = toks[j];
                    if (u.t === "punc" && OPEN.has(u.v)) depth++;
                    else if (u.t === "punc" && CLOSE.has(u.v)) depth--;
                    else if (u.t === "str" || u.t === "tpl") take("text", [u]);
                }
            } else if (["text", "closeText", "title", "label", "submit"].includes(t.v) && toks[k + 1].v === ":" && ["{", ","].includes(toks[k - 1].v)) {
                take(t.v, expressionAt(toks, k + 2));
            } else if (t.v === "confirm" && toks[k + 1].v === "(" && toks[k - 1].v !== ".") {
                // confirm(player, title, body, yes, no)
                const args = [];
                for (let j = k + 2; args.length < 5 && j < toks.length; ) {
                    const e = expressionAt(toks, j);
                    args.push(e);
                    j += e.length;
                    if (toks[j]?.v !== ",") break;
                    j++;
                }
                if (args[1]) take("title", args[1]);
                if (args[3]) take("yes", args[3]);
                if (args[4]) take("no", args[4]);
            }
        }
    }
    return found;
}

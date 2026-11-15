// anticheat/chat_rules.js - the pure half of the chat checks (anticheat/chat.js is the event half).
// No imports, no game objects: every function takes plain values, so the tests call them directly.
// Each rule errs on the side of letting an honest message through - the thresholds that decide
// live in the checks' settings (Admin > Players & Staff > Anti-Cheat > Chat).

// Full-width and other look-alike forms read as their plain letters ("ｈｉ" = "hi"), so they
// cannot dodge a rule. NFKC exists in every engine the game ships; the fallback is only a guard.
function plainForm(text) {
    const s = String(text ?? "");
    try {
        return s.normalize("NFKC");
    } catch {
        return s;
    }
}

// --- repeats ---------------------------------------------------------------------------------------

// Two messages are "the same" when they read the same: case, punctuation, spacing, stretched letters
// and full-width letters do not matter ("Hello!!", "hello", "h e l l o o o" are one message), so a
// spammer cannot dodge the repeat check by adding a dot. Letters of every script count, not just a-z.
export function repeatKey(text) {
    return plainForm(text)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "")
        .replace(/(.)\1+/gu, "$1");
}

// Whether a line is worth counting as a repeat at all: `minLetters` letters or digits AS TYPED
// ("good" is 4, "so good" 6) and at least two words. One-word reactions ("nice", "lmao", "hahaha",
// "noooo") repeat in honest chat - a third "nice" for a third crate opening is not spam - and the
// spam rate check still stops a flood of them. (A script without spaces, like Chinese, reads as one
// word: never counted, which only errs on the lenient side.)
export function repeatCounts(text, minLetters) {
    const t = plainForm(text);
    const letters = t.replace(/[^\p{L}\p{N}]/gu, "").length;
    const words = t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return words >= 2 && letters >= Math.max(1, Number(minLetters) || 0);
}

// --- caps --------------------------------------------------------------------------------------------

// { letters, upper }: letters that HAVE a case (a digit or a CJK character has none and counts for
// neither), and how many of those are capitals.
export function capsInfo(text) {
    let letters = 0;
    let upper = 0;
    for (const ch of String(text ?? "")) {
        const lo = ch.toLowerCase();
        const up = ch.toUpperCase();
        if (lo === up) continue;
        letters++;
        if (ch === up) upper++;
    }
    return { letters, upper };
}

// Percent of capitals, or -1 when the message has fewer than `minLetters` cased letters (short
// shouts like "GG", "LOL", "OMG" are never caps spam).
export function capsPercent(text, minLetters) {
    const { letters, upper } = capsInfo(text);
    if (letters < Math.max(1, minLetters)) return -1;
    return Math.round((upper * 100) / letters);
}

// --- links and advertising ---------------------------------------------------------------------------

// Endings that are a link on their own: "hypixel.net", "discord.gg", "free.xyz".
export const STRONG_TLDS = new Set("com net org gg xyz tv co uk ru cc tk ml ga cf gq biz info ly".split(" "));

// Endings that are also everyday words - English, or Spanish / Portuguese / Italian ("de", "es", "eu",
// "io") - which a phone's period-for-space slip produces all the time: "have.fun", "anyone.online",
// "no.one", "a.pro", "gracias.de", "oi.eu", "tell.me". Such a host is a link only with more to show
// for it: http(s):// or www., a path or a port right after ("x.games/vote", "x.fun:19132"), or three
// parts of 2+ characters ("play.cool.games", "mc.example.me").
export const WORD_TLDS = new Set(
    (
        "one fun live top shop store games pro link app dev host space club network cloud tech online site website ink " +
        "io me us eu de es ca fr nl pl au br"
    ).split(" "),
);

// Any other ending ("so", "to", "it", "what") is a link only with a port: "ok.so" or "go.to" typed
// without a space must never block a message, but "play.server.to:19132" is an address.
const ZERO_WIDTH = /[­​-‏⁠-⁤﻿]/g;
const DOT_WORD = new RegExp(`(\\S)\\s+dot\\s+(?=(?:${[...STRONG_TLDS].join("|")})(?![a-z0-9-]))`, "g");

// The usual ways to write a dot so a filter misses it: "(dot)", "[dot]", "{.}", "x dot net", "x .net",
// "x . net", the ideographic dot, full-width letters, and invisible characters inside the host. " dot "
// only counts before a strong ending ("the red dot top right" stays words). A space BEFORE a dot is
// never ordinary punctuation, so "x .net" and "x . net" are hosts.
function undisguise(text) {
    return plainForm(text)
        .toLowerCase()
        .replace(ZERO_WIDTH, "")
        .replace(/[。｡]/g, ".")
        .replace(/\s*[([{]\s*(?:dot|\.)\s*[)\]}]\s*/g, ".")
        .replace(DOT_WORD, "$1.")
        .replace(/([a-z0-9])\s+\.\s*(?=[a-z0-9])/g, "$1.");
}

function allowed(host, allow) {
    for (const raw of allow ?? []) {
        const a = String(raw ?? "")
            .trim()
            .toLowerCase()
            .replace(/^https?:\/\//, "")
            .replace(/^www\./, "")
            .replace(/\/.*$/, "");
        if (!a) continue;
        if (host === a || host.endsWith(`.${a}`)) return true;
    }
    return false;
}

const SCHEME = /\b(?:https?:\/\/|www\.)([a-z0-9-]+(?:\.[a-z0-9-]+)*)/g;
const HOST = /(?:^|[^a-z0-9.-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}))(?![a-z0-9-])/g;
// Four numbers. Not after a letter ("v1.26.52.1") and never a part with a leading zero: real
// addresses are never padded, while money written with dots is ("1.000.000.000") and so are build
// numbers ("1.21.50.07").
const IPV4 = /(?:^|[^0-9.a-z])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![0-9]|\.[0-9])/g;

// Is this host (matched by HOST; `after` = the text right after it) an address?
function isLinkHost(host, tld, after) {
    if (STRONG_TLDS.has(tld)) return true;
    if (/^:\d{2,5}(?!\d)/.test(after)) return true; // a port: "x.fun:19132", "play.server.to:19132"
    if (!WORD_TLDS.has(tld)) return false;
    if (/^\/\S/.test(after)) return true; // a path: "cool.games/vote"
    const parts = host.split(".");
    return parts.length >= 3 && parts.every((p) => p.length >= 2); // "play.cool.games", not "e.g.so"
}

// The first web link, domain or server address in `text` that is not on the allow list, or "" for
// none. `ips` false lets IPv4 addresses through.
export function findLink(text, allow = [], ips = true) {
    const t = undisguise(text);
    for (const m of t.matchAll(SCHEME)) {
        const host = m[1].replace(/^www\./, "");
        if (!allowed(host, allow)) return m[0].slice(0, 40);
    }
    for (const m of t.matchAll(HOST)) {
        const host = m[1].replace(/^www\./, "");
        const end = m.index + m[0].length;
        if (isLinkHost(host, m[2], t.slice(end, end + 8)) && !allowed(host, allow)) return host.slice(0, 40);
    }
    if (ips) {
        for (const m of t.matchAll(IPV4)) {
            const raw = m.slice(1, 5);
            if (raw.some((p) => /^0\d/.test(p))) continue;
            const parts = raw.map(Number);
            if (parts.every((n) => n <= 255) && parts[0] > 0) {
                const ip = parts.join(".");
                if (!allowed(ip, allow)) return ip;
            }
        }
    }
    return "";
}

// Cleans what an admin typed into a list of hosts ("https://www.Example.com/x" -> "example.com").
export function cleanHost(raw) {
    return String(raw ?? "")
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/[/:].*$/, "")
        .replace(/[^a-z0-9.-]/g, "")
        .replace(/^\.+|\.+$/g, "")
        .slice(0, 60);
}

// --- mentions ----------------------------------------------------------------------------------------

function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// How many DIFFERENT names from `names` (the online players, minus the sender) appear in `text` as
// whole words, with or without "@". Names shorter than 3 characters are skipped: they would match
// ordinary words.
export function countMentions(text, names) {
    const t = String(text ?? "").toLowerCase();
    const seen = new Set();
    for (const raw of names ?? []) {
        const n = String(raw ?? "").toLowerCase();
        if (n.length < 3 || seen.has(n)) continue;
        const re = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escapeRe(n)}(?![\\p{L}\\p{N}_])`, "u");
        if (re.test(t)) seen.add(n);
    }
    return seen.size;
}

// --- names -------------------------------------------------------------------------------------------

// What is wrong with a player name, or "" when nothing is. Xbox gamertags are letters, digits and
// single spaces (a modern one can carry a "#1234" suffix, an Xbox split-screen guest reads
// "Name (1)", and letters of any script are fine), so a name with formatting codes, line breaks or
// symbols came from a modified client or a proxy.
//   opts = { maxLength, strict (odd characters), others: names of the OTHER online players }
// HIDDEN: control characters, zero-width and other blank-looking characters (soft hyphen, the
// grapheme joiner, Hangul fillers, the braille blank, Khmer / Mongolian invisibles), line / paragraph
// separators, text-direction overrides and the byte-order mark (built from code points so the source
// stays plain ASCII). Hangul fillers count as letters and the joiner as a mark, so only this list
// catches a name that LOOKS empty or like another player's.
const HIDDEN_RANGES = [
    [0x00, 0x1f],
    [0x7f, 0x9f],
    [0xad, 0xad],
    [0x34f, 0x34f],
    [0x115f, 0x1160],
    [0x17b4, 0x17b5],
    [0x180e, 0x180e],
    [0x200b, 0x200f],
    [0x2028, 0x202e],
    [0x2060, 0x206f],
    [0x2800, 0x2800],
    [0x3164, 0x3164],
    [0xfeff, 0xfeff],
    [0xffa0, 0xffa0],
];
const HIDDEN = new RegExp(`[${HIDDEN_RANGES.map(([a, b]) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`).join("")}]`, "u");
const GUEST = / \(\d\)$/; // an Xbox split-screen guest: "Jordan (1)"

// How a name reads for "is it a copy": case, spaces and full-width forms do not matter.
const nameKey = (n) => plainForm(n).toLowerCase().replace(/\s+/g, "");

export function nameProblem(name, opts = {}) {
    const n = typeof name === "string" ? name : "";
    if (!n.trim()) return "empty name";
    if (n.includes("§")) return "formatting codes";
    if (HIDDEN.test(n)) return "hidden characters";
    if (n !== n.trim()) return "space at the start or end";
    if (/\s{2,}/.test(n)) return "double space";
    const max = Number(opts.maxLength) || 0;
    if (max > 0 && [...n].length > max) return `too long (${[...n].length} chars)`;
    if (opts.strict !== false) {
        const odd = n.replace(GUEST, "").match(/[^\p{L}\p{M}\p{N} _#-]/u);
        if (odd) return `odd character "${odd[0]}"`;
    }
    const key = nameKey(n);
    for (const other of opts.others ?? []) {
        if (nameKey(String(other ?? "")) === key) return "same name as an online player";
    }
    return "";
}

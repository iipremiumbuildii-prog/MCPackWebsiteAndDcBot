// JSON and .lang minification for the dist build.

const WORDISH = /[A-Za-z0-9.+\-]/;

// Lenient JSON (vanilla JSON-UI style: // and /* */ comments, trailing commas, a UTF-8 BOM) ->
// compact strict JSON. This works on TOKENS, not on a parsed tree, on purpose: key order,
// duplicate keys and number spellings (1.0, 1e3, -0) all survive byte-for-byte - only whitespace,
// comments and trailing commas are dropped. Throws on anything it cannot tokenize; the caller then
// ships the file untouched.
export function compactJson(text) {
    const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const n = s.length;
    let out = "";
    let i = 0;
    let pendingSpace = false; // whitespace/comment seen since the last emitted token
    while (i < n) {
        const c = s[i];
        if (c === " " || c === "\t" || c === "\n" || c === "\r") {
            pendingSpace = true;
            i++;
            continue;
        }
        if (c === "/" && s[i + 1] === "/") {
            const e = s.indexOf("\n", i);
            i = e < 0 ? n : e;
            pendingSpace = true;
            continue;
        }
        if (c === "/" && s[i + 1] === "*") {
            const e = s.indexOf("*/", i + 2);
            if (e < 0) throw new Error(`unterminated /* comment at offset ${i}`);
            i = e + 2;
            pendingSpace = true;
            continue;
        }
        // Two bare words that were only separated by whitespace (invalid JSON such as `1 2`) keep a
        // space, so the strict parse afterwards fails loudly instead of silently reading `12`.
        if (pendingSpace && out && WORDISH.test(out[out.length - 1]) && WORDISH.test(c)) out += " ";
        pendingSpace = false;
        if (c === '"') {
            let j = i + 1;
            while (j < n && s[j] !== '"') j += s[j] === "\\" ? 2 : 1;
            if (j >= n) throw new Error(`unterminated string at offset ${i}`);
            out += s.slice(i, j + 1);
            i = j + 1;
            continue;
        }
        if (c === "}" || c === "]") {
            if (out.endsWith(",")) out = out.slice(0, -1); // trailing comma
            out += c;
            i++;
            continue;
        }
        if (c === "'") throw new Error(`single-quoted string at offset ${i} (not JSON)`);
        out += c;
        i++;
    }
    JSON.parse(out); // strict parse must succeed, or the caller falls back to the source bytes
    return out;
}

// .lang: drop full-line "##" comments (incl. the generator's "## BEGIN/END genblocks" markers - the
// SOURCE keeps them) and blank lines. Every other line is kept byte-for-byte, in order - including
// any inline "\t##" comment, which the game itself strips. LF line endings, trailing newline.
export function stripLang(text) {
    const kept = text.split(/\r?\n/).filter((line) => line.trim() !== "" && !line.startsWith("##"));
    return kept.join("\n") + "\n";
}

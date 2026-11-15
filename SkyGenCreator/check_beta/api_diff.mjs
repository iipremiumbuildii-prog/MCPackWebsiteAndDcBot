// API surface diff: @minecraft/server 2.1.0 (check/node_modules) -> 2.11.0-beta (check_beta/node_modules),
// same for server-ui 2.0.0 -> 2.3.0-beta. Reports, for everything that exists in the OLD typings:
//   - classes/interfaces/members that are gone in the new typings
//   - member signatures that changed (whitespace-normalised)
//   - privilege changes (read-only/restricted-execution, early-execution)
//   - enum members that vanished or changed value
// and marks each finding USED when the member name appears in BP/scripts (a text search - a hint,
// not proof; tsc in check_beta.mjs is the proof for type-level breaks).
// Usage (from ROOT): node check_beta/api_diff.mjs [--used-only]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

function parse(path) {
    const text = readFileSync(path, "utf8");
    const decls = new Map(); // "Class" -> { kind, members: Map(name -> {sig, noRO, early, beta}) }
    const enums = new Map(); // enum -> Map(member -> value)
    let depth = 0;
    let inComment = false;
    let doc = "";
    let current = null; // { name, kind }
    let pendingSig = null; // multi-line member being collected
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        // Comments: keep the doc text of the block right above the next declaration.
        if (inComment) {
            doc += " " + line;
            if (line.includes("*/")) inComment = false;
            continue;
        }
        if (line.startsWith("/*")) {
            doc = line;
            if (!line.includes("*/")) inComment = true;
            continue;
        }
        if (line.startsWith("//")) continue;
        if (pendingSig) {
            pendingSig.sig += " " + line;
            if (/;\s*$/.test(line) && balanced(pendingSig.sig)) {
                finish(pendingSig);
                pendingSig = null;
            }
            continue;
        }
        if (depth === 0) {
            const m = /^export (?:declare )?(class|interface|enum|type) (\w+)/.exec(line);
            if (m) {
                current = { name: m[2], kind: m[1] };
                if (m[1] === "enum") enums.set(m[2], new Map());
                else if (m[1] !== "type") decls.set(m[2], { kind: m[1], beta: /@beta/.test(doc), members: new Map() });
            }
        } else if (depth === 1 && current) {
            if (current.kind === "enum") {
                const em = /^(\w+)\s*=\s*(.+?),?$/.exec(line);
                if (em) enums.get(current.name).set(em[1], em[2]);
            } else if (current.kind !== "type") {
                const mm = /^(?:static\s+)?(?:readonly\s+)?(\[Symbol\.iterator\]|\w+)\??\s*[(:<]/.exec(line);
                if (mm && !line.startsWith("private constructor")) {
                    const entry = { cls: current.name, name: mm[1], sig: line, doc };
                    if (/;\s*$/.test(line) && balanced(line)) finish(entry);
                    else pendingSig = entry;
                }
            }
        }
        for (const ch of line) {
            if (ch === "{") depth++;
            else if (ch === "}") depth--;
        }
        if (depth === 0) current = null;
        doc = "";
    }
    function balanced(s) {
        let n = 0;
        for (const ch of s) {
            if (ch === "(" || ch === "{" || ch === "[") n++;
            else if (ch === ")" || ch === "}" || ch === "]") n--;
        }
        return n === 0;
    }
    function finish(e) {
        const d = decls.get(e.cls);
        if (!d) return;
        const sig = e.sig.replace(/\s+/g, " ").replace(/,\s*\)/g, ")").replace(/\(\s+/g, "(").trim();
        const noRO = /read-only mode|no-restricted-execution|restricted-execution-read-only/.test(e.doc) && !/callbacks are executed/.test(e.doc);
        const early = /early-execution/.test(e.doc);
        const key = d.members.has(e.name) ? `${e.name}#${d.members.size}` : e.name; // overloads
        d.members.set(key, { sig, noRO, early, beta: /@beta/.test(e.doc) });
    }
    return { decls, enums };
}

function scriptsText() {
    const out = [];
    const walk = (dir) => {
        for (const n of readdirSync(dir)) {
            const p = join(dir, n);
            if (statSync(p).isDirectory()) walk(p);
            else if (n.endsWith(".js")) out.push(readFileSync(p, "utf8"));
        }
    };
    walk(join(ROOT, "BP", "scripts"));
    return out.join("\n");
}

const src = scriptsText();
const used = (name) => new RegExp(`\\b${name.replace(/[^\w]/g, "")}\\b`).test(src);
const usedOnly = process.argv.includes("--used-only");

function diff(label, oldPath, newPath) {
    const a = parse(oldPath);
    const b = parse(newPath);
    const rows = [];
    const add = (name, text) => {
        const u = used(name);
        if (!usedOnly || u) rows.push(`${u ? "USED  " : "      "}${text}`);
    };
    for (const [cls, d] of a.decls) {
        const nd = b.decls.get(cls);
        if (!nd) {
            add(cls, `${cls}: ${d.kind} REMOVED`);
            continue;
        }
        if (nd.beta && !d.beta) add(cls, `${cls}: now marked @beta`);
        for (const [key, m] of d.members) {
            const name = key.split("#")[0];
            const nm = nd.members.get(key);
            if (!nm) {
                add(name, `${cls}.${name}: REMOVED (was: ${m.sig})`);
                continue;
            }
            if (nm.sig !== m.sig) add(name, `${cls}.${name}: signature\n          old: ${m.sig}\n          new: ${nm.sig}`);
            if (nm.noRO !== m.noRO) add(name, `${cls}.${name}: read-only/restricted ${m.noRO ? "forbidden" : "allowed"} -> ${nm.noRO ? "FORBIDDEN" : "allowed"}`);
            if (nm.early !== m.early) add(name, `${cls}.${name}: early-execution ${m.early ? "allowed" : "not allowed"} -> ${nm.early ? "allowed" : "NOT ALLOWED"}`);
            if (nm.beta && !m.beta) add(name, `${cls}.${name}: now marked @beta`);
        }
    }
    for (const [en, members] of a.enums) {
        const nb = b.enums.get(en);
        if (!nb) {
            add(en, `enum ${en}: REMOVED`);
            continue;
        }
        for (const [k, v] of members) {
            if (!nb.has(k)) add(k, `enum ${en}.${k}: REMOVED (was ${v})`);
            else if (nb.get(k) !== v) add(k, `enum ${en}.${k}: value ${v} -> ${nb.get(k)}`);
        }
    }
    console.log(`\n=== ${label}: ${rows.length} findings${usedOnly ? " (USED only)" : ""} ===`);
    for (const r of rows) console.log(r);
}

diff(
    "@minecraft/server 2.1.0 -> 2.11.0-beta.1.26.51-stable",
    join(ROOT, "check", "node_modules", "@minecraft", "server", "index.d.ts"),
    join(HERE, "node_modules", "@minecraft", "server", "index.d.ts"),
);
diff(
    "@minecraft/server-ui 2.0.0 -> 2.3.0-beta.1.26.51-stable",
    join(ROOT, "check", "node_modules", "@minecraft", "server-ui", "index.d.ts"),
    join(HERE, "node_modules", "@minecraft", "server-ui", "index.d.ts"),
);

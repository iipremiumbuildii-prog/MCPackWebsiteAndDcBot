// Turns a real @minecraft/server(-ui) index.d.ts into the comment-stripped, marker-annotated form the
// harness mock reads (harness/mock/typings.mjs):
//   /*NO-READONLY*/ above a function that "can't be called in read-only mode" (2.1.0 wording) or
//                   "can't be called in restricted-execution mode" (@privilege no-restricted-execution,
//                   the 2.11.0-beta wording)
//   /*EARLY-OK*/    above a function that "can be called in early-execution mode"
// Validate first: node check_beta/make_mock_typings.mjs --selftest   (2.1.0 in -> must equal ../typings/api-server-2.1.0.d.ts)
// Then:           node check_beta/make_mock_typings.mjs               (writes check_beta/api-server-2.11.0-beta.d.ts, api-ui-2.3.0-beta.d.ts)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

export function convert(text) {
    const out = [];
    let inDoc = false;
    let doc = "";
    let headerDone = false;
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!headerDone) {
            // keep the licence header (the leading // lines and the /* ... */ copyright block) as is
            if (line.startsWith("import ")) headerDone = true;
            else {
                if (line.startsWith("//") || line.startsWith("/*") || line.startsWith("*") || line === "") {
                    if (line !== "" && !line.startsWith("/**")) out.push(raw.replace(/\s+$/, ""));
                    continue;
                }
                headerDone = true;
            }
        }
        if (inDoc) {
            doc += " " + line;
            if (line.includes("*/")) inDoc = false;
            continue;
        }
        if (line.startsWith("/**") || line.startsWith("/*")) {
            doc = line;
            inDoc = !line.includes("*/");
            continue;
        }
        if (line.startsWith("//") || line === "") continue;
        const indent = raw.match(/^\s*/)[0];
        const isFn = /^(?:static\s+)?(?:\[Symbol\.iterator\]|\w+)\s*(?:<[^(]*)?\(/.test(line);
        if (doc && isFn) {
            // One marker per member (typings.mjs keeps only the last one): EARLY-OK wins, as in the
            // hand-made 2.1.0 file - subscribe()/unsubscribe() carry both notes there.
            if (/function can be called in early-execution mode/.test(doc)) out.push(`${indent}/*EARLY-OK*/`);
            else if (/can't be called in (read-only|restricted-execution) mode/.test(doc)) out.push(`${indent}/*NO-READONLY*/`);
        }
        doc = "";
        out.push(raw.replace(/\s+$/, ""));
    }
    while (out.length && out[out.length - 1] === "") out.pop();
    return out.join("\n");
}

const SRV = (dir) => join(dir, "node_modules", "@minecraft", "server", "index.d.ts");
const UI = (dir) => join(dir, "node_modules", "@minecraft", "server-ui", "index.d.ts");

if (process.argv.includes("--selftest")) {
    const typings = join(ROOT, "..", "typings");
    for (const [src, ref] of [
        [SRV(join(ROOT, "check")), join(typings, "api-server-2.1.0.d.ts")],
        [UI(join(ROOT, "check")), join(typings, "api-ui-2.0.0.d.ts")],
    ]) {
        const mine = convert(readFileSync(src, "utf8")).split("\n");
        const theirs = readFileSync(ref, "utf8").replace(/\r/g, "").split("\n");
        let diffs = 0;
        for (let i = 0; i < Math.max(mine.length, theirs.length); i++) {
            if (mine[i] !== theirs[i]) {
                if (diffs < 8) console.log(`line ${i + 1}\n  mine:   ${mine[i]}\n  theirs: ${theirs[i]}`);
                diffs++;
            }
        }
        console.log(`${ref}: ${diffs} differing lines (${mine.length} vs ${theirs.length})`);
    }
} else {
    writeFileSync(join(HERE, "api-server-2.11.0-beta.d.ts"), convert(readFileSync(SRV(HERE), "utf8")));
    writeFileSync(join(HERE, "api-ui-2.3.0-beta.d.ts"), convert(readFileSync(UI(HERE), "utf8")));
    console.log("wrote check_beta/api-server-2.11.0-beta.d.ts and check_beta/api-ui-2.3.0-beta.d.ts");
    // What the mock would see differently if it were pointed at the beta file.
    const { parseTypings } = await import("../harness/mock/typings.mjs");
    const a = parseTypings(join(ROOT, "..", "typings", "api-server-2.1.0.d.ts"));
    const b = parseTypings(join(HERE, "api-server-2.11.0-beta.d.ts"));
    const setDiff = (x, y) => [...x].filter((k) => !y.has(k)).sort();
    for (const holder of a.eventHolders.keys()) {
        const ea = a.eventHolders.get(holder);
        const eb = b.eventHolders.get(holder) ?? new Map();
        console.log(`${holder}: gone ${JSON.stringify(setDiff(ea.keys(), eb))} new ${JSON.stringify(setDiff(eb.keys(), ea))}`);
    }
    console.log(`NO-READONLY no longer: ${JSON.stringify(setDiff(a.noReadonly, b.noReadonly))}`);
    console.log(`EARLY-OK no longer: ${JSON.stringify(setDiff(a.earlyOk, b.earlyOk))}`);
    const enumChanges = [];
    for (const [name, members] of a.enums) {
        const nb = b.enums.get(name);
        for (const [k, v] of members) if (!nb || nb.get(k) !== v) enumChanges.push(`${name}.${k}`);
    }
    console.log(`enum members gone/changed: ${JSON.stringify(enumChanges)}`);
}

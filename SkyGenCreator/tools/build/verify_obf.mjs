// Verifies dist_obf/ (tools/build/obfuscate.mjs) against the frozen source snapshot it was built
// from (dist_obf_meta/src) - the same kind of checks verify_dist makes for dist/. Entry point:
// tools/verify_obf.mjs. Exit code 0 only when every hard check passes.
//
//   node tools/verify_obf.mjs                    all checks
//   node tools/verify_obf.mjs --skip-tests       everything but the harness runs
//   node tools/verify_obf.mjs --require-fresh    also FAIL if BP/RP changed since the normal build
//   node tools/verify_obf.mjs --tests boot core  only these harness files (names without .test.mjs)
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parse as acornParse } from "acorn";
import { decodePNG } from "../img.mjs";
import { ADDON_FOLDERS, PACKS, ROOT, kb, pct, sha1, walk } from "./lib_fs.mjs";
import { CONTROL, PARSE_OPTS, scanModule, syntaxFeatures } from "./lib_js.mjs";
import { keepExact, minifyLang } from "./min_text.mjs";
import { OBF, OBF_DIST_REPORT, OBF_REPORT, OBF_SNAPSHOT, browserWords, dynamicCodeCalls, eagerLogicalWrappers, isScript } from "./obfuscate.mjs";
import { runObfSuite } from "./obf_tests.mjs";
import { unzip, zip as packZip } from "./pack_opt.mjs";

const jsonc = createRequire(import.meta.url)("jsonc-parser");
const args = process.argv.slice(2);
const SKIP_TESTS = args.includes("--skip-tests");
const REQUIRE_FRESH = args.includes("--require-fresh");
const ONLY = args.includes("--tests") ? args.slice(args.indexOf("--tests") + 1).filter((a) => !a.startsWith("--")) : [];

// Syntax the obfuscator's own runtime helpers need even when the source never used it: the base64
// string-array decoder (bitwise operators, ES1) and string-array lookups as computed class-member /
// object keys (ES2015). All far older than the ES2020+ the game's QuickJS already runs from source.
// Anything else new in dist_obf fails.
const ALLOWED_NEW_SYNTAX = new Set([
    "UnaryExpression:~",
    "BinaryExpression:&",
    "BinaryExpression:|",
    "BinaryExpression:^",
    "BinaryExpression:<<",
    "BinaryExpression:>>",
    "BinaryExpression:>>>",
    "AssignmentExpression:&=",
    "AssignmentExpression:|=",
    "MethodDefinition:computed",
    "MethodDefinition:static:computed",
    "PropertyDefinition:computed",
    "PropertyDefinition:static:computed",
    "Property:init:computed",
    "Property:init:method:computed",
    "Property:get:method:computed",
    "Property:set:method:computed",
]);

const failures = [];
const notes = [];
const fail = (msg) => failures.push(msg);
const section = (t) => console.log(`\n=== ${t} ===`);

if (!existsSync(OBF_REPORT) || !existsSync(OBF_DIST_REPORT) || !existsSync(join(OBF, "BP", "manifest.json"))) {
    console.error("no obfuscated build found - run node tools/build_obf.mjs first");
    process.exit(2);
}
const obfReport = JSON.parse(readFileSync(OBF_REPORT, "utf8"));
const distReport = JSON.parse(readFileSync(OBF_DIST_REPORT, "utf8"));
console.log(`verifying the obfuscated build of ${obfReport.builtAt} (from the normal build of ${obfReport.fromBuild}; ${obfReport.engine})`);
if (obfReport.fromBuild !== distReport.builtAt) fail(`dist_obf_meta reports disagree: obf_report says build ${obfReport.fromBuild}, dist_build_report is ${distReport.builtAt}`);

const list = (base) => new Set(walk(base).sort());
const snap = {};
const obf = {};
for (const pack of PACKS) {
    snap[pack] = list(join(OBF_SNAPSHOT, pack));
    obf[pack] = list(join(OBF, pack));
}
const read = (base, pack, rel) => readFileSync(join(base, pack, rel));

// ---------------------------------------------------------------------------------------------
section("freshness (BP/RP now vs the source the normal build read)");
const stale = [];
for (const pack of PACKS) {
    const now = new Set(walk(join(ROOT, pack), join(ROOT, pack), [], () => {}));
    for (const rel of now) {
        const key = `${pack}/${rel}`;
        let h;
        try {
            h = sha1(read(ROOT, pack, rel));
        } catch {
            continue;
        }
        if (!distReport.sourceHashes[key]) stale.push(`added   ${key}`);
        else if (distReport.sourceHashes[key] !== h) stale.push(`changed ${key}`);
    }
    for (const key of Object.keys(distReport.sourceHashes)) if (key.startsWith(`${pack}/`) && !now.has(key.slice(3))) stale.push(`removed ${key}`);
}
for (const [key, h] of Object.entries(distReport.sourceHashes)) {
    const [pack, ...rest] = key.split("/");
    const rel = rest.join("/");
    if (!snap[pack]?.has(rel) || sha1(read(OBF_SNAPSHOT, pack, rel)) !== h) fail(`frozen snapshot dist_obf_meta/src/${key} is missing or changed`);
}
if (!stale.length) console.log("fresh: BP/RP are byte-identical to the snapshot the build read");
else {
    console.log(`${stale.length} source file(s) changed since the normal build (other tools are editing) - dist_obf reflects the snapshot:`);
    for (const s of stale.slice(0, 15)) console.log(`  ${s}`);
    if (stale.length > 15) console.log(`  ... ${stale.length - 15} more`);
    if (REQUIRE_FRESH) fail(`dist_obf is stale: ${stale.length} source file(s) changed since the normal build - rebuild both`);
    else notes.push(`${stale.length} source files changed after the build (checks below use the frozen snapshot)`);
}

// ---------------------------------------------------------------------------------------------
section("(e) file list: snapshot vs dist_obf");
const excluded = new Map(distReport.excluded.map((e) => [e.path, e.reason]));
for (const pack of PACKS) {
    for (const rel of snap[pack]) {
        const key = `${pack}/${rel}`;
        if (!obf[pack].has(rel) && !excluded.has(key)) fail(`${key} is missing from dist_obf and was not an intended exclusion of the normal build`);
        if (obf[pack].has(rel) && excluded.has(key)) fail(`${key} was excluded by the normal build but is in dist_obf`);
    }
    for (const rel of obf[pack]) {
        if (!snap[pack].has(rel)) fail(`dist_obf/${pack}/${rel} has no source file`);
        if (!obfReport.files[`${pack}/${rel}`]) fail(`dist_obf/${pack}/${rel} is not in the obfuscation report`);
    }
}
for (const key of Object.keys(obfReport.files)) if (!obf[key.slice(0, 2)].has(key.slice(3))) fail(`${key} is in the obfuscation report but not in dist_obf`);
console.log(`snapshot ${snap.BP.size + snap.RP.size} files, dist_obf ${obf.BP.size + obf.RP.size} files (same names as dist), normal-build exclusions ${excluded.size}`);

// ---------------------------------------------------------------------------------------------
section("(a) every obfuscated script: ES2022 module, same exports/imports/order, no eval, no new globals");
const jsFiles = [...obf.BP].filter((r) => r.endsWith(".js"));
let jsOk = 0;
let obfuscated = 0;
const srcFeatures = new Set();
for (const rel of snap.BP) if (rel.endsWith(".js") && !excluded.has(`BP/${rel}`)) {
    try {
        for (const f of syntaxFeatures(read(OBF_SNAPSHOT, "BP", rel).toString("utf8"))) srcFeatures.add(f);
    } catch {
        /* a source file that does not parse is reported by the normal build */
    }
}
const obfFeatures = new Map();
const importOrder = (src) => {
    const seen = [];
    for (const n of acornParse(src, PARSE_OPTS).body) if (n.source && !seen.includes(n.source.value)) seen.push(n.source.value);
    return seen;
};
for (const rel of jsFiles) {
    const key = `BP/${rel}`;
    const buf = read(OBF, "BP", rel);
    const o = buf.toString("utf8");
    const s = read(OBF_SNAPSHOT, "BP", rel).toString("utf8");
    const rec = obfReport.files[key];
    if (isScript("BP", rel)) {
        if (rec?.action !== "obfuscated") fail(`${key}: not obfuscated (report action ${rec?.action})`);
        else if (rec.sha1 !== sha1(buf)) fail(`${key}: changed since obfuscation`);
        else if (rec.distSha1 === rec.sha1) fail(`${key}: identical to the minified dist file - not obfuscated`);
        else obfuscated++;
        if (obfReport.banner && !o.startsWith(`${obfReport.banner}\n`)) fail(`${key}: author banner missing`);
    }
    try {
        const so = scanModule(o);
        const ss = scanModule(s);
        if (!isDeepStrictEqual(so.exports, ss.exports)) fail(`${key}: export names differ\n    src: ${ss.exports}\n    obf: ${so.exports}`);
        if (!isDeepStrictEqual([...so.imports].sort(), [...ss.imports].sort())) fail(`${key}: import specifiers differ\n    src: ${ss.imports}\n    obf: ${so.imports}`);
        if (so.computedImports !== ss.computedImports) fail(`${key}: computed import() count ${ss.computedImports} -> ${so.computedImports}`);
        if (!isDeepStrictEqual(importOrder(o), importOrder(s))) fail(`${key}: static import ORDER differs (module evaluation order)`);
        if (CONTROL.test(o)) fail(`${key}: raw control byte in the obfuscated script`);
        const dynO = dynamicCodeCalls(o);
        const dynS = dynamicCodeCalls(s);
        if (dynO.length > dynS.length) fail(`${key}: code-from-string call(s) the game refuses: source ${dynS.join(",") || "none"}, obf ${dynO.join(",")}`);
        const gained = [...browserWords(o)].filter((w) => !browserWords(s).has(w));
        if (gained.length) fail(`${key}: uses browser global(s) the source does not: ${gained.join(", ")}`);
        const eagerO = eagerLogicalWrappers(o);
        const eagerS = eagerLogicalWrappers(s);
        if (eagerO > eagerS) fail(`${key}: ${eagerO - eagerS} (a,b)=>a&&b / || / ?? wrapper(s) the source does not have - a short-circuit became eager (control-flow flattening)`);
        for (const f of syntaxFeatures(o)) if (!obfFeatures.has(f)) obfFeatures.set(f, rel);
        jsOk++;
    } catch (e) {
        fail(`${key}: acorn cannot parse it as an ES2022 module: ${e.message}`);
    }
}
function nodeCheck(src) {
    return new Promise((resolve) => {
        const c = spawn(process.execPath, ["--check", "--input-type=module"], { stdio: ["pipe", "ignore", "pipe"] });
        let err = "";
        c.stderr.on("data", (x) => (err += x));
        c.on("close", (code) => resolve({ code, err }));
        c.stdin.end(src);
    });
}
const checkQueue = [...jsFiles];
let v8Ok = 0;
await Promise.all(
    Array.from({ length: Math.max(2, Math.min(8, availableParallelism())) }, async () => {
        while (checkQueue.length) {
            const rel = checkQueue.shift();
            const r = await nodeCheck(read(OBF, "BP", rel));
            if (r.code === 0) v8Ok++;
            else fail(`BP/${rel}: node --check failed: ${r.err.split("\n").slice(0, 4).join(" | ")}`);
        }
    }),
);
const newSyntax = [...obfFeatures].filter(([f]) => !srcFeatures.has(f));
const allowedNew = newSyntax.filter(([f]) => ALLOWED_NEW_SYNTAX.has(f));
for (const [f, rel] of newSyntax.filter(([x]) => !ALLOWED_NEW_SYNTAX.has(x))) fail(`syntax "${f}" appears in dist_obf (first in BP/${rel}) but nowhere in the source - not proven on the game's QuickJS`);
console.log(`${obfuscated}/${jsFiles.filter((r) => isScript("BP", r)).length} BP scripts obfuscated (none left as plain minified code)`);
console.log(`${jsOk}/${jsFiles.length} parse with acorn (ES2022, module) with identical exports, imports, import() count and import order`);
console.log(`${v8Ok}/${jsFiles.length} pass node --check --input-type=module`);
console.log(`no eval / Function / .constructor() call, no browser global and no eager &&/||/?? wrapper the source did not already have`);
console.log(`${obfFeatures.size} syntax features used; new vs source: ${allowedNew.length ? allowedNew.map(([f]) => f).join(", ") : "none"} (allowed: obfuscator runtime, ES1/ES2015)${newSyntax.length > allowedNew.length ? `; ${newSyntax.length - allowedNew.length} NOT allowed` : ""}`);
if (obfReport.banner) console.log(`author banner on every script: ${obfReport.banner}`);

// ---------------------------------------------------------------------------------------------
section("(c) everything else: byte copies of dist, same data as the source");
let copied = 0;
let jsonOk = 0;
let langOk = 0;
let pngOk = 0;
for (const pack of PACKS) {
    for (const rel of obf[pack]) {
        if (isScript(pack, rel)) continue;
        const key = `${pack}/${rel}`;
        const d = read(OBF, pack, rel);
        const s = read(OBF_SNAPSHOT, pack, rel);
        const rec = obfReport.files[key];
        if (rec?.action !== "copied" || rec.sha1 !== sha1(d)) fail(`${key}: not the byte copy of dist the obfuscation step recorded`);
        else copied++;
        if (keepExact(rel) && !d.equals(s)) fail(`${key}: manifest.json must ship byte-for-byte as the source`);
        if (rel.endsWith(".json")) {
            let dv;
            try {
                dv = JSON.parse(d.toString("utf8"));
            } catch (e) {
                fail(`${key}: does not parse strictly: ${e.message}`);
                continue;
            }
            const sv = jsonc.parse(s.toString("utf8").replace(/^﻿/, ""), [], { allowTrailingComma: true, disallowComments: false });
            if (!isDeepStrictEqual(sv, dv)) fail(`${key}: not the same data as the source`);
            else jsonOk++;
        } else if (rel.endsWith(".lang")) {
            if (d.toString("utf8") !== minifyLang(s.toString("utf8"))) fail(`${key}: .lang lines differ from the source's`);
            else langOk++;
        } else if (rel.toLowerCase().endsWith(".png")) {
            if (d.equals(s)) pngOk++;
            else {
                try {
                    const a = decodePNG(s);
                    const b = decodePNG(d);
                    if (a.w !== b.w || a.h !== b.h || Buffer.compare(Buffer.from(a.px), Buffer.from(b.px)) !== 0) throw new Error("pixels differ");
                    pngOk++;
                } catch (e) {
                    fail(`${key}: ${e.message}`);
                }
            }
        } else if (!/\.js$/i.test(rel) && !d.equals(s)) fail(`${key}: copied file differs from the source`);
    }
}
console.log(`${copied} non-script files are byte copies of dist: ${jsonOk} JSON equal the source data, ${langOk} .lang keep every entry, ${pngOk} PNGs same pixels, the rest byte-identical`);

// ---------------------------------------------------------------------------------------------
section("(f) sizes");
const z = obfReport.sizes;
const row = (label, a, b) => console.log(`${label.padEnd(26)}${kb(a).padStart(11)} -> ${kb(b).padStart(11)} (${pct(a, b)})`);
console.log(`${"".padEnd(26)}${"source".padStart(11)}    ${"dist".padStart(11)}    ${"dist_obf".padStart(11)}`);
for (const [label, pick] of [
    ["BP scripts raw", (x) => x.scripts],
    ["BP raw", (x) => x.raw.BP],
    ["RP raw", (x) => x.raw.RP],
    ["BP zipped", (x) => x.zipped.BP],
    ["RP zipped", (x) => x.zipped.RP],
    [".mcaddon zipped (zlib 9)", (x) => x.zipped.mcaddon],
]) {
    console.log(`${label.padEnd(26)}${kb(pick(z.source)).padStart(11)}    ${kb(pick(z.dist)).padStart(11)}    ${kb(pick(z.obf)).padStart(11)}`);
}
row("obf vs normal, BP scripts", z.dist.scripts, z.obf.scripts);
row("obf vs normal, .mcaddon", z.dist.zipped.mcaddon, z.obf.zipped.mcaddon);
{
    const entries = PACKS.flatMap((pack) => [...obf[pack]].sort().map((rel) => ({ name: `${ADDON_FOLDERS[pack]}/${rel}`, data: read(OBF, pack, rel) })));
    const st = {};
    const buf = packZip(entries, { sevenZip: false, stats: st });
    const back = unzip(buf);
    if (back.length !== entries.length || back.some((e, i) => e.name !== entries[i].name || !e.data.equals(entries[i].data))) fail(".mcaddon writer (pack_opt): an entry did not read back identical");
    console.log(`.mcaddon with install.mjs's writer (pack_opt, zlib only): ${kb(buf.length)} (${st.stored} stored, ${st.zlib} deflated; build_obf adds 7-Zip's deflate)`);
}
console.log(`obfuscation time: ${(obfReport.ms / 1000).toFixed(1)} s for ${obfReport.scripts} scripts`);

// ---------------------------------------------------------------------------------------------
if (!SKIP_TESTS) {
    section("(b) harness: boot_smoke + every test file, unminified source snapshot vs obfuscated");
    const rows = await runObfSuite({ only: ONLY });
    const mism = rows.filter((r) => !r.match);
    for (const r of rows.filter((x) => x.match && x.unstable.length)) notes.push(`${r.file}: line(s) that differ between two runs of the SAME code were ignored: ${r.unstable.join(" | ")}`);
    for (const r of mism) fail(`harness ${r.file}: snapshot ${r.snapshot} vs obf ${r.obf} - results differ\n    ${r.diff}`);
    for (const r of rows) for (const f of r.fallback) notes.push(`${r.file}: ${f}`);
    const bothFail = rows.filter((r) => r.match && r.snapshot !== 0);
    const textOnly = rows.filter((r) => r.match && !r.outputMatch && !r.unstable.length);
    const okLines = rows.reduce((a, r) => a + r.passed, 0);
    console.log(`\n${rows.length - mism.length}/${rows.length} identical results (exit status, every ok/not ok line and everything else printed - timings and stack frames normalized); ${okLines} "ok" verdicts in the source run`);
    const boot = rows.find((r) => r.file === "boot_smoke.mjs");
    if (boot) console.log(`boot_smoke.mjs: ${boot.match ? "identical output" : "MISMATCH"} (exit ${boot.snapshot} source, ${boot.obf} obfuscated)`);
    if (bothFail.length) {
        console.log(`failing in BOTH runs (in-progress work elsewhere, not caused by obfuscation): ${bothFail.length}`);
        for (const r of bothFail) console.log(`  ${r.file}: ${r.failing.join(" | ") || `exit ${r.snapshot}`}`);
    }
    if (textOnly.length) {
        console.log("same results; only the error detail of a test failing in both runs differs (it names renamed locals):");
        for (const r of textOnly) console.log(`  ${r.file} ${r.diff}`);
    }
    const tS = rows.reduce((a, r) => a + r.msSnapshot, 0);
    const tO = rows.reduce((a, r) => a + r.msObf, 0);
    console.log(`wall time, all files: source ${(tS / 1000).toFixed(1)} s, obfuscated ${(tO / 1000).toFixed(1)} s (x${(tO / tS).toFixed(2)}; process start + module load + test work, shared worker pool)`);
    const slow = rows.filter((r) => r.msSnapshot > 500).sort((a, b) => b.msObf / b.msSnapshot - a.msObf / a.msSnapshot).slice(0, 5);
    if (slow.length) console.log(`largest slowdowns: ${slow.map((r) => `${r.file.replace("harness/tests/", "")} x${(r.msObf / r.msSnapshot).toFixed(2)}`).join(", ")}`);
}

// ---------------------------------------------------------------------------------------------
section("result");
for (const n of notes) console.log(`note: ${n}`);
if (failures.length) {
    console.log(`\nFAILED - ${failures.length} problem(s):`);
    for (const f of failures) console.log(`  ${f}`);
    process.exitCode = 1;
} else console.log("\nPASS - dist_obf is safe to package");

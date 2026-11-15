// Verifies dist/ against the source snapshot the build read (dist_meta/src). Entry point:
// tools/verify_dist.mjs. Exit code 0 only when every hard check passes.
//
//   node tools/verify_dist.mjs                   all checks (a-f)
//   node tools/verify_dist.mjs --skip-tests      everything but the harness runs (b)
//   node tools/verify_dist.mjs --require-fresh   also FAIL if BP/RP changed since the build (install uses this)
//   node tools/verify_dist.mjs --tests boot core only these harness files (names without .test.mjs)
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { decodePNG } from "../img.mjs";
import { ADDON_FOLDERS, DIST, PACKS, REPORT, ROOT, SNAPSHOT, kb, pct, sha1, walk, zippedSizes } from "./lib_fs.mjs";
import { CONTROL, PARSE_OPTS, scanModule, syntaxFeatures } from "./lib_js.mjs";
import { keepExact, minifyLang } from "./min_text.mjs";
import { unzip, zip as packZip } from "./pack_opt.mjs";
import { ALLOWED_TYPES } from "./png_cache.mjs";
import { decodeRgba } from "./png_opt.mjs";
import { runSuite } from "./lib_tests.mjs";
import { parse as acornParse } from "acorn";

const jsonc = createRequire(import.meta.url)("jsonc-parser");
const args = process.argv.slice(2);
const SKIP_TESTS = args.includes("--skip-tests");
const REQUIRE_FRESH = args.includes("--require-fresh");
const ONLY = args.includes("--tests") ? args.slice(args.indexOf("--tests") + 1).filter((a) => !a.startsWith("--")) : [];

const failures = [];
const notes = [];
const fail = (msg) => failures.push(msg);
const section = (t) => console.log(`\n=== ${t} ===`);

if (!existsSync(REPORT) || !existsSync(join(DIST, "BP", "manifest.json"))) {
    console.error("no build found - run node tools/build_dist.mjs first");
    process.exit(2);
}
const report = JSON.parse(readFileSync(REPORT, "utf8"));
console.log(`verifying the build of ${report.builtAt} (scripts: ${report.jsMode ?? "full"})`);
if (report.dryRun) {
    console.error("the last build was a --dry-run - run node tools/build_dist.mjs");
    process.exit(2);
}
const list = (base) => new Set(walk(base).sort());
const snap = {};
const dist = {};
for (const pack of PACKS) {
    snap[pack] = list(join(SNAPSHOT, pack));
    dist[pack] = list(join(DIST, pack));
}
const read = (base, pack, rel) => readFileSync(join(base, pack, rel));

// ---------------------------------------------------------------------------------------------
section("freshness (BP/RP now vs what the build read)");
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
        if (!report.sourceHashes[key]) stale.push(`added   ${key}`);
        else if (report.sourceHashes[key] !== h) stale.push(`changed ${key}`);
    }
    for (const key of Object.keys(report.sourceHashes)) if (key.startsWith(`${pack}/`) && !now.has(key.slice(3))) stale.push(`removed ${key}`);
}
if (!stale.length) console.log("fresh: BP/RP are byte-identical to the build's snapshot");
else {
    console.log(`${stale.length} source file(s) changed since the build (other tools are editing) - dist reflects the snapshot:`);
    for (const s of stale.slice(0, 15)) console.log(`  ${s}`);
    if (stale.length > 15) console.log(`  ... ${stale.length - 15} more`);
    if (REQUIRE_FRESH) fail(`dist is stale: ${stale.length} source file(s) changed since the build - rebuild`);
    else notes.push(`${stale.length} source files changed after the build (checks below use the build's snapshot)`);
}

// ---------------------------------------------------------------------------------------------
section("(e) file list: snapshot vs dist");
const excluded = new Map(report.excluded.map((e) => [e.path, e.reason]));
for (const pack of PACKS) {
    for (const rel of snap[pack]) {
        const key = `${pack}/${rel}`;
        if (!dist[pack].has(rel) && !excluded.has(key)) fail(`${key} is missing from dist and was not an intended exclusion`);
        if (dist[pack].has(rel) && excluded.has(key)) fail(`${key} was meant to be excluded but is in dist`);
    }
    for (const rel of dist[pack]) if (!snap[pack].has(rel)) fail(`dist/${pack}/${rel} has no source file`);
}
console.log(`snapshot ${snap.BP.size + snap.RP.size} files, dist ${dist.BP.size + dist.RP.size} files, intended exclusions ${excluded.size}`);
for (const [p, why] of excluded) console.log(`  excluded ${p} - ${why}`);

// ---------------------------------------------------------------------------------------------
section("(a) every dist script parses as an ES2022 module; exports/imports unchanged");
const jsFiles = [...dist.BP].filter((r) => r.endsWith(".js"));
let jsOk = 0;
const srcFeatures = new Set();
const distFeatures = new Map(); // feature -> first dist file using it
function importOrder(src) {
    const seen = [];
    for (const n of acornParse(src, PARSE_OPTS).body) {
        if (n.source && !seen.includes(n.source.value)) seen.push(n.source.value);
    }
    return seen;
}
for (const rel of jsFiles) {
    const d = read(DIST, "BP", rel).toString("utf8");
    const s = read(SNAPSHOT, "BP", rel).toString("utf8");
    try {
        const ds = scanModule(d);
        const ss = scanModule(s);
        if (!isDeepStrictEqual(ds.exports, ss.exports)) fail(`BP/${rel}: export names differ\n    src:  ${ss.exports}\n    dist: ${ds.exports}`);
        if (!isDeepStrictEqual([...ds.imports].sort(), [...ss.imports].sort())) fail(`BP/${rel}: import specifiers differ\n    src:  ${ss.imports}\n    dist: ${ds.imports}`);
        if (!isDeepStrictEqual(importOrder(d), importOrder(s))) fail(`BP/${rel}: static import ORDER differs (module evaluation order)`);
        if (CONTROL.test(d)) fail(`BP/${rel}: raw control byte in the minified script`);
        for (const f of syntaxFeatures(s)) srcFeatures.add(f);
        for (const f of syntaxFeatures(d)) if (!distFeatures.has(f)) distFeatures.set(f, rel);
        jsOk++;
    } catch (e) {
        fail(`BP/${rel}: acorn cannot parse the dist file as an ES2022 module: ${e.message}`);
    }
}
// Second opinion from V8 itself: node --check on each file's text as a module.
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
            const r = await nodeCheck(read(DIST, "BP", rel));
            if (r.code === 0) v8Ok++;
            else fail(`BP/${rel}: node --check failed: ${r.err.split("\n").slice(0, 4).join(" | ")}`);
        }
    }),
);
const newSyntax = [...distFeatures].filter(([f]) => !srcFeatures.has(f));
for (const [f, rel] of newSyntax) fail(`syntax "${f}" appears in dist (first in BP/${rel}) but nowhere in the source - not proven on the game's QuickJS`);
console.log(`${jsOk}/${jsFiles.length} parse with acorn (ES2022, module) with identical exports, imports and import order`);
console.log(`${distFeatures.size} syntax features used by dist, ${newSyntax.length} of them absent from the source (the source is what already runs in game)`);
console.log(`${v8Ok}/${jsFiles.length} pass node --check --input-type=module`);

// ---------------------------------------------------------------------------------------------
section("(c) JSON and .lang");
let jsonOk = 0;
let jsonCount = 0;
for (const pack of PACKS) {
    for (const rel of dist[pack]) {
        if (!rel.endsWith(".json")) continue;
        jsonCount++;
        if (keepExact(rel) && !read(DIST, pack, rel).equals(read(SNAPSHOT, pack, rel))) fail(`${pack}/${rel}: manifest.json must ship byte-for-byte as the source`);
        const dText = read(DIST, pack, rel).toString("utf8");
        const sText = read(SNAPSHOT, pack, rel).toString("utf8").replace(/^﻿/, "");
        let dv;
        try {
            dv = JSON.parse(dText);
        } catch (e) {
            fail(`${pack}/${rel}: dist JSON does not parse strictly: ${e.message}`);
            continue;
        }
        const errors = [];
        const sv = jsonc.parse(sText, errors, { allowTrailingComma: true, disallowComments: false });
        if (errors.length) notes.push(`${pack}/${rel}: jsonc-parser reports ${errors.length} problem(s) in the SOURCE (error code ${errors[0].error} at ${errors[0].offset})`);
        if (!isDeepStrictEqual(sv, dv)) fail(`${pack}/${rel}: dist JSON is not the same data as the source (jsonc-parser reading of the source)`);
        else jsonOk++;
        if (CONTROL.test(dText)) notes.push(`${pack}/${rel}: raw control byte (present in the source too)`);
    }
    for (const rel of dist[pack]) {
        if (!rel.endsWith(".lang")) continue;
        const d = read(DIST, pack, rel).toString("utf8");
        const s = read(SNAPSHOT, pack, rel).toString("utf8");
        const want = s.split(/\r?\n/).filter((l) => l.trim() !== "" && !l.startsWith("##"));
        const got = d.split("\n").filter((l, i, a) => i < a.length - 1 || l !== "");
        if (!isDeepStrictEqual(want, got) || d !== minifyLang(s)) fail(`${pack}/${rel}: .lang lines differ from the source's non-comment lines`);
        else console.log(`${pack}/${rel}: ${got.length} entries kept in order, ${s.split(/\r?\n/).length - got.length} comment/blank lines dropped`);
    }
}
console.log(`${jsonOk}/${jsonCount} JSON files parse strictly and equal the source data`);

// ---------------------------------------------------------------------------------------------
section("(d) PNG pixels");
let pngOk = 0;
let pngCount = 0;
for (const pack of PACKS) {
    for (const rel of dist[pack]) {
        if (!rel.toLowerCase().endsWith(".png")) continue;
        pngCount++;
        const d = read(DIST, pack, rel);
        const s = read(SNAPSHOT, pack, rel);
        if (d.equals(s)) {
            pngOk++;
            continue;
        }
        try {
            // Two independent decoders (tools/img.mjs and png_opt's strict one, which also checks
            // every CRC and honours tRNS for all colour types) must both give the source's pixels.
            const a = decodePNG(s);
            const b = decodePNG(d);
            if (a.w !== b.w || a.h !== b.h) throw new Error(`size ${a.w}x${a.h} -> ${b.w}x${b.h}`);
            if (Buffer.compare(Buffer.from(a.px), Buffer.from(b.px)) !== 0) throw new Error("decodePNG pixels differ");
            const ra = decodeRgba(s);
            const rb = decodeRgba(d);
            if (Buffer.compare(Buffer.from(ra.px), Buffer.from(rb.px)) !== 0) throw new Error("decodeRgba pixels differ");
            if (Buffer.compare(Buffer.from(ra.px), Buffer.from(a.px)) !== 0) throw new Error("the two decoders disagree on the source");
            // Colour type/depth: the source's own, or one the game's texture path is known to load.
            const same = rb.info.ctype === ra.info.ctype && rb.info.depth === ra.info.depth;
            if (!same && !ALLOWED_TYPES[rb.info.ctype]?.includes(rb.info.depth)) throw new Error(`colour type ${rb.info.ctype} depth ${rb.info.depth} is not one the game's texture loader is known to take`);
            if (rb.info.interlace) throw new Error("interlaced output");
            if (rb.chunks.some((c) => !["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(c.type))) throw new Error("unexpected chunk kept");
            if (d.length > s.length) throw new Error(`larger than the source (${s.length} -> ${d.length} B)`);
            pngOk++;
        } catch (e) {
            fail(`${pack}/${rel}: ${e.message}`);
        }
    }
}
console.log(`${pngOk}/${pngCount} PNGs: identical pixels (tools/img.mjs decodePNG and png_opt decodeRgba), allowed colour types, no extra chunks, never larger`);

// Everything else must be byte-identical.
for (const pack of PACKS) {
    for (const rel of dist[pack]) {
        if (/\.(js|json|lang|png)$/i.test(rel)) continue;
        if (!read(DIST, pack, rel).equals(read(SNAPSHOT, pack, rel))) fail(`${pack}/${rel}: copied file differs from the source`);
    }
}

// ---------------------------------------------------------------------------------------------
section("(f) sizes (raw and zipped the way install.mjs builds the .mcaddon)");
const bytes = (base, set, pack) => new Map([...set[pack]].map((rel) => [rel, read(base, pack, rel)]));
const before = { BP: bytes(SNAPSHOT, snap, "BP"), RP: bytes(SNAPSHOT, snap, "RP") };
const after = { BP: bytes(DIST, dist, "BP"), RP: bytes(DIST, dist, "RP") };
const zb = zippedSizes(before);
const za = zippedSizes(after);
const sum = (m) => [...m.values()].reduce((a, b) => a + b.length, 0);
for (const pack of PACKS) {
    console.log(`${pack}  raw ${kb(sum(before[pack]))} -> ${kb(sum(after[pack]))} (${pct(sum(before[pack]), sum(after[pack]))})   zipped ${kb(zb[pack])} -> ${kb(za[pack])} (${pct(zb[pack], za[pack])})`);
}
console.log(`.mcaddon  ${kb(zb.mcaddon)} -> ${kb(za.mcaddon)} (${pct(zb.mcaddon, za.mcaddon)})   (above: plain zlib-9 zip, the old writer)`);
// install.mjs now zips with pack_opt (best zlib variant per entry, stored when deflate does not help,
// plus 7-Zip's deflate at install time). zlib-only here to stay quick; the archive is read back strictly.
{
    const entries = PACKS.flatMap((pack) => [...after[pack]].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([rel, data]) => ({ name: `${ADDON_FOLDERS[pack]}/${rel}`, data })));
    const st = {};
    const buf = packZip(entries, { sevenZip: false, stats: st });
    const back = unzip(buf);
    if (back.length !== entries.length || back.some((e, i) => e.name !== entries[i].name || !e.data.equals(entries[i].data))) fail(".mcaddon writer (pack_opt): an entry did not read back identical");
    console.log(`.mcaddon with install.mjs's writer (pack_opt, zlib only): ${kb(buf.length)} (${st.stored} stored, ${st.zlib} deflated; 7-Zip at install time saves about 30 KB more)`);
}

// ---------------------------------------------------------------------------------------------
if (!SKIP_TESTS) {
    section("(b) harness: boot_smoke + every test file, unminified snapshot vs minified dist");
    const rows = await runSuite({ only: ONLY });
    const mism = rows.filter((r) => !r.match);
    const textOnly = rows.filter((r) => r.match && !r.outputMatch && !r.unstable.length);
    for (const r of rows.filter((x) => x.match && x.unstable.length)) {
        notes.push(`${r.file}: line(s) that differ between two runs of the SAME code were ignored: ${r.unstable.join(" | ")}`);
    }
    const bothFail = rows.filter((r) => r.match && r.snapshot !== 0);
    const liveDiff = rows.filter((r) => !r.liveMatchesSnapshot);
    for (const r of mism) fail(`harness ${r.file}: snapshot ${r.snapshot} vs dist ${r.dist} - results differ\n    ${r.diff}`);
    for (const r of rows) for (const f of r.fallback) notes.push(`${r.file}: ${f}`);
    console.log(`\n${rows.length - mism.length}/${rows.length} identical results (exit status, every ok/not ok line and everything else printed - timings and stack frames normalized)`);
    if (bothFail.length) {
        console.log(`failing in BOTH runs (in-progress work elsewhere, not caused by minification): ${bothFail.length}`);
        for (const r of bothFail) console.log(`  ${r.file}: ${r.failing.join(" | ") || `exit ${r.snapshot}`}`);
    }
    if (textOnly.length) {
        console.log(`same results; only the error detail of a test failing in both runs differs (expected: it names minified locals):`);
        for (const r of textOnly) console.log(`  ${r.file} ${r.diff}`);
    }
    if (liveDiff.length) console.log(`info: live BP/scripts printed something different from the snapshot for ${liveDiff.length} file(s) (source edited since the build, or run-to-run noise): ${liveDiff.map((r) => r.file.replace("harness/tests/", "")).join(", ")}`);
}

// ---------------------------------------------------------------------------------------------
section("result");
for (const n of notes) console.log(`note: ${n}`);
if (failures.length) {
    console.log(`\nFAILED - ${failures.length} problem(s):`);
    for (const f of failures) console.log(`  ${f}`);
    process.exitCode = 1;
} else console.log("\nPASS - dist is safe to install");

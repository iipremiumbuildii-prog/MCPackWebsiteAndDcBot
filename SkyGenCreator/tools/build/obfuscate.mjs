// Obfuscated variant of the dist build: dist/ (terser output) -> dist_obf/, where every
// BP/scripts/**/*.js is run through javascript-obfuscator and every other file is a byte copy of
// dist/ (JSON, .lang, PNGs, both manifests, the whole RP - already minified by the normal build).
// File names and folders never change (the game loads by path). The result is NOT an encrypted
// pack (those only load when a server supplies the key): it loads everywhere a normal pack does.
// Entry point: tools/build_obf.mjs.
//
// Offline only: JavaScriptObfuscator.obfuscate() is the local engine. obfuscatePro() and the vm* /
// parseHtml / optionsPreset options send code to the obfuscator.io cloud - they are refused here.
//
// Side products (never shipped): dist_obf_meta/src = a frozen copy of the source snapshot the
// normal build read (dist_meta/src), dist_obf_meta/dist_build_report.json = that build's report,
// dist_obf_meta/obf_report.json = what this step did. verify_obf compares against these, so a
// later rebuild of dist/ or dist_meta/ cannot change what is being verified.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse } from "acorn";
import { full } from "acorn-walk";
import { DIST, PACKS, REPORT, ROOT, SNAPSHOT, sha1, walk, zippedSizes } from "./lib_fs.mjs";
import { PARSE_OPTS, escapeControlBytes } from "./lib_js.mjs";

const require = createRequire(import.meta.url);
const JavaScriptObfuscator = require("javascript-obfuscator");
const jsonc = require("jsonc-parser");
export const ENGINE = `javascript-obfuscator ${require("javascript-obfuscator/package.json").version}`;

export const OBF = join(ROOT, "dist_obf");
export const OBF_META = join(ROOT, "dist_obf_meta");
export const OBF_SNAPSHOT = join(OBF_META, "src");
export const OBF_DIST_REPORT = join(OBF_META, "dist_build_report.json");
export const OBF_REPORT = join(OBF_META, "obf_report.json");
export const OBF_ADDON = join(ROOT, "SkyGenCreator_obfuscated.mcaddon");

// Settings for ES modules on the game's QuickJS:
//  - renameGlobals:false  module-scope names (every import and export binding) keep their names;
//                         only locals are renamed (nothing in BP/scripts reads fn.name or
//                         Function#toString - see lib_js.mjs); properties are never renamed.
//  - target browser-no-eval  the runtime helpers never use eval / Function (the game refuses both
//                         without the script_eval capability). verify_obf checks the AST for it.
//  - stringArray, base64, rotate + shuffle + index shift, threshold 1: every string literal (UI
//                         text, ids, the credits text) is moved into an encoded array and decoded
//                         at runtime by a self-contained decoder (no atob / browser globals).
//  - reservedStrings      relative module paths ("./x.js", "../y/z.js") stay literal: import("...")
//                         and the path strings wizard.js hands to import(path) keep working.
//  - controlFlowFlattening OFF (forbidden): in 5.8.0 it rewrites `a && {k: a.x}` / `a || {...}` as
//                         a call storage.f(a, {k: a.x}), which evaluates the right side EAGERLY - the
//                         short-circuit is lost and a.x throws when a is undefined. Its safety check
//                         only rejects calls and computed members inside the object, so plain a.x,
//                         new, ++ and assignments slip through. Caught by the harness in
//                         world/zonewand.js getZoneSelection (15 test files failed); verify_obf also
//                         rejects any such (a,b)=>a&&b wrapper the source did not have.
//  - deadCodeInjection 0.2: unreachable copies of other blocks behind always-true string checks.
//  - no selfDefending / debugProtection / domainLock / disableConsoleOutput: nothing that changes
//    behaviour, fights debugging or hides errors from the content log.
//  - seed: fixed, so the same dist gives the same dist_obf (reproducible, diffable builds).
export const OBF_OPTS = Object.freeze({
    target: "browser-no-eval",
    compact: true,
    seed: 4949,
    sourceMap: false,
    log: false,
    renameGlobals: false,
    renameProperties: false,
    identifierNamesGenerator: "hexadecimal",
    stringArray: true,
    stringArrayEncoding: ["base64"],
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayIndexShift: true,
    stringArrayThreshold: 1,
    stringArrayWrappersCount: 1,
    stringArrayWrappersType: "variable",
    stringArrayCallsTransform: false,
    reservedStrings: ["^\\.{1,2}/.*\\.js$"],
    splitStrings: false,
    controlFlowFlattening: false,
    controlFlowFlatteningThreshold: 0,
    deadCodeInjection: true,
    deadCodeInjectionThreshold: 0.2,
    numbersToExpressions: false,
    simplify: true,
    transformObjectKeys: false,
    unicodeEscapeSequence: false,
    selfDefending: false,
    debugProtection: false,
    debugProtectionInterval: 0,
    disableConsoleOutput: false,
    domainLock: [],
});

// --light: no dead code either (smaller, faster; names and strings still scrambled).
export const OBF_OPTS_LIGHT = Object.freeze({ ...OBF_OPTS, deadCodeInjection: false, deadCodeInjectionThreshold: 0 });

// Options only the obfuscator.io cloud service handles, and options that change behaviour.
const CLOUD_ONLY = /^(vm[A-Z]|vmObfuscation$|parseHtml$|optionsPreset$)/;
const FORBIDDEN_ON = ["selfDefending", "debugProtection", "disableConsoleOutput", "renameGlobals", "controlFlowFlattening", "transformObjectKeys", "stringArrayCallsTransform"];

export function checkOptions(opts) {
    const cloud = Object.keys(opts).filter((k) => CLOUD_ONLY.test(k));
    if (cloud.length) throw new Error(`obfuscate: cloud-only option(s) ${cloud.join(", ")} - this build runs offline only`);
    const on = FORBIDDEN_ON.filter((k) => opts[k]);
    if (on.length) throw new Error(`obfuscate: ${on.join(", ")} must stay off (changes behaviour: eager evaluation, anti-debug, or renamed import/export bindings)`);
    if (opts.domainLock?.length) throw new Error("obfuscate: domainLock must stay empty");
    if (opts.target !== "browser-no-eval") throw new Error("obfuscate: target must be browser-no-eval (the game has no eval/Function)");
}

// One module's text -> obfuscated text (raw control bytes re-escaped, as the terser step does).
export function obfuscateModule(src, opts = OBF_OPTS) {
    checkOptions(opts);
    const code = JavaScriptObfuscator.obfuscate(src, opts).getObfuscatedCode();
    return escapeControlBytes(code).code;
}

// Code-from-string calls the game refuses without the script_eval capability: eval(...),
// Function(...) / new Function(...), and x.constructor(...) (the "{}.constructor('return this')"
// global-object trick). -> one entry per call site.
export function dynamicCodeCalls(src) {
    const found = [];
    full(parse(src, PARSE_OPTS), (n) => {
        if (n.type !== "CallExpression" && n.type !== "NewExpression") return;
        const c = n.callee;
        if (c.type === "Identifier" && (c.name === "eval" || c.name === "Function")) found.push(c.name);
        else if (c.type === "MemberExpression" && !c.computed && c.property.name === "constructor") found.push("constructor()");
        else if (c.type === "MemberExpression" && c.computed && c.property.type === "Literal" && c.property.value === "constructor") found.push("constructor()");
    });
    return found;
}

// Two-parameter functions whose whole body is `return p1 && p2` (or ||, ??): the control-flow
// storage wrappers that make a short-circuit eager. -> how many the text contains.
export function eagerLogicalWrappers(src) {
    let n = 0;
    full(parse(src, PARSE_OPTS), (f) => {
        if (f.type !== "FunctionExpression" && f.type !== "ArrowFunctionExpression" && f.type !== "FunctionDeclaration") return;
        if (f.params.length !== 2 || !f.params.every((p) => p.type === "Identifier")) return;
        const body = f.body.type === "BlockStatement" ? (f.body.body.length === 1 && f.body.body[0].type === "ReturnStatement" ? f.body.body[0].argument : null) : f.body;
        if (body?.type !== "LogicalExpression" || body.left.type !== "Identifier" || body.right.type !== "Identifier") return;
        const names = f.params.map((p) => p.name);
        if (names.includes(body.left.name) && names.includes(body.right.name) && body.left.name !== body.right.name) n++;
    });
    return n;
}

// Browser-only globals: the game's QuickJS has none of them, so the transform must never add one.
export const BROWSER_GLOBALS = ["atob", "btoa", "window", "document", "navigator", "self", "WebAssembly", "requestAnimationFrame"];
export const browserWords = (text) => new Set(BROWSER_GLOBALS.filter((w) => new RegExp(`\\b${w}\\b`).test(text)));

// "made by ..." from the BP manifest's metadata.authors (the credits) - one comment line at the top
// of each obfuscated script, so the author stays readable in the scrambled files.
export function authorBanner(manifestBuf) {
    const m = jsonc.parse(manifestBuf.toString("utf8").replace(/^﻿/, ""), [], { allowTrailingComma: true });
    const clean = (s) => String(s).replace(/\*\//g, "* /").replace(/[\x00-\x1f\x7f]/g, " ").trim();
    const authors = (Array.isArray(m?.metadata?.authors) ? m.metadata.authors : []).map(clean).filter(Boolean);
    if (!authors.length) return { authors, text: "" };
    const name = clean(m?.header?.name ?? "SkyGen Creator");
    return { authors, text: `/* ${name} - made by ${authors.join(", ")} */\n` };
}

export const isScript = (pack, rel) => pack === "BP" && rel.startsWith("scripts/") && rel.endsWith(".js");

function readTree(base) {
    const out = {};
    for (const pack of PACKS) {
        const root = join(base, pack);
        out[pack] = new Map(existsSync(root) ? walk(root).sort().map((rel) => [rel, readFileSync(join(root, rel))]) : []);
    }
    return out;
}

function wipe(dir) {
    const ok = dir === OBF || dir === OBF_META;
    if (!ok || !dir.startsWith(ROOT)) throw new Error(`refusing to wipe ${dir}`);
    rmSync(dir, { recursive: true, force: true });
}

function writeTree(base, tree) {
    for (const pack of PACKS) {
        for (const [rel, data] of tree[pack]) {
            const p = join(base, pack, rel);
            mkdirSync(dirname(p), { recursive: true });
            writeFileSync(p, data);
        }
    }
}

// dist/ + dist_meta/ -> dist_obf/ + dist_obf_meta/. Throws, writing nothing, when there is no
// finished normal build, when dist/ and dist_meta/ are not from the same build, or when any script
// cannot be obfuscated (no silent fallback to an unobfuscated file).
export function buildObf({ opts = OBF_OPTS, banner = true, log = console.log } = {}) {
    if (!existsSync(REPORT) || !existsSync(join(DIST, "BP", "manifest.json"))) {
        throw new Error("no normal build found - run node install.mjs (or node tools/build_dist.mjs) first");
    }
    const reportBuf = readFileSync(REPORT);
    const report = JSON.parse(reportBuf.toString("utf8"));
    if (report.dryRun) throw new Error("the last normal build was a --dry-run - run node tools/build_dist.mjs");
    const dist = readTree(DIST);
    const snap = readTree(SNAPSHOT);

    // Coherence: every dist file is in the build report with the same size, every snapshot file has
    // the hash the report recorded - i.e. nobody rebuilt dist/ while this step was reading it.
    const problems = [];
    const distKeys = new Set();
    for (const pack of PACKS) {
        for (const [rel, data] of dist[pack]) {
            const key = `${pack}/${rel}`;
            distKeys.add(key);
            const f = report.files?.[key];
            if (!f) problems.push(`dist/${key} is not in the build report`);
            else if (f.after !== data.length) problems.push(`dist/${key} is ${data.length} B, the build report says ${f.after} B`);
        }
        for (const [rel, data] of snap[pack]) {
            if (report.sourceHashes?.[`${pack}/${rel}`] !== sha1(data)) problems.push(`dist_meta/src/${pack}/${rel} does not match the build report's hash`);
        }
    }
    for (const key of Object.keys(report.files ?? {})) if (!distKeys.has(key)) problems.push(`${key} is in the build report but not in dist/`);
    const snapCount = snap.BP.size + snap.RP.size;
    const hashCount = Object.keys(report.sourceHashes ?? {}).length;
    if (snapCount !== hashCount) problems.push(`the snapshot has ${snapCount} files, the build report lists ${hashCount}`);
    if (problems.length) {
        throw new Error(`dist/ and dist_meta/ are not one finished build (another build running?) - rerun the normal build:\n  ${problems.slice(0, 12).join("\n  ")}`);
    }

    checkOptions(opts);
    const { authors, text: bannerText } = banner ? authorBanner(dist.BP.get("manifest.json")) : { authors: [], text: "" };
    const out = { BP: new Map(), RP: new Map() };
    const files = {};
    const total = [...dist.BP.keys()].filter((rel) => isScript("BP", rel)).length;
    const t0 = Date.now();
    let n = 0;
    for (const pack of PACKS) {
        for (const [rel, data] of dist[pack]) {
            const key = `${pack}/${rel}`;
            if (!isScript(pack, rel)) {
                out[pack].set(rel, data);
                files[key] = { action: "copied", bytes: data.length, sha1: sha1(data) };
                continue;
            }
            let code;
            try {
                code = bannerText + obfuscateModule(data.toString("utf8"), opts);
            } catch (e) {
                throw new Error(`${key}: javascript-obfuscator failed - nothing written: ${e.message}`);
            }
            const buf = Buffer.from(code, "utf8");
            out[pack].set(rel, buf);
            files[key] = { action: "obfuscated", before: data.length, after: buf.length, distSha1: sha1(data), sha1: sha1(buf) };
            if (++n % 50 === 0) log(`  obfuscated ${n}/${total} scripts (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
        }
    }
    const ms = Date.now() - t0;

    const raw = (tree) => Object.fromEntries(PACKS.map((p) => [p, [...tree[p].values()].reduce((a, b) => a + b.length, 0)]));
    const scripts = (tree) => [...tree.BP].filter(([rel]) => isScript("BP", rel)).reduce((a, [, b]) => a + b.length, 0);
    const obfReport = {
        builtAt: new Date().toISOString(),
        fromBuild: report.builtAt,
        engine: `${ENGINE} (local obfuscate(), offline)`,
        options: opts,
        banner: bannerText.trim() || null,
        authors,
        scripts: n,
        ms,
        sizes: {
            source: { raw: raw(snap), scripts: scripts(snap), zipped: zippedSizes(snap) },
            dist: { raw: raw(dist), scripts: scripts(dist), zipped: zippedSizes(dist) },
            obf: { raw: raw(out), scripts: scripts(out), zipped: zippedSizes(out) },
        },
        files,
    };

    wipe(OBF);
    wipe(OBF_META);
    writeTree(OBF, out);
    writeTree(OBF_SNAPSHOT, snap);
    writeFileSync(OBF_DIST_REPORT, reportBuf);
    writeFileSync(OBF_REPORT, JSON.stringify(obfReport, null, 1));
    return obfReport;
}

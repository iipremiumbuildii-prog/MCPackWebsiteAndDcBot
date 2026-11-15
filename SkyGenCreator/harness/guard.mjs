#!/usr/bin/env node
// Static ship-guard over ROOT/BP + ROOT/RP. Run with: node harness/guard.mjs
//
// NOTE on the "typescript parser" the spec asked for: the `typescript` package actually installed
// in ROOT/check/node_modules is TypeScript 7 (the native/Go rewrite) - its npm package no longer
// exposes the classic ts.createSourceFile()/Program API, only a scanner/token-level AST layer and an
// IPC client that talks to a native binary for full type-checking. Reimplementing a parser on top of
// the bare scanner was out of scope for this harness's budget, so this file uses a regex/text scan
// instead. It is intentionally conservative: it is good at "this file/export does not exist at all"
// and "this line uses a name that isn't part of the real API", not at deep semantic analysis. Full
// type correctness is still check.sh's job (it links against the real @minecraft/server typings).
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BP = path.join(ROOT, "BP");
const RP = path.join(ROOT, "RP");

let problems = 0;
function fail(msg) {
    problems++;
    console.log(`FAIL  ${msg}`);
}
function warn(msg) {
    console.log(`WARN  ${msg}`);
}

function walk(dir, filter) {
    const out = [];
    let entries;
    try {
        entries = readdirSync(dir, { withFileTypes: true });
    } catch {
        return out;
    }
    for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...walk(p, filter));
        else if (!filter || filter(p)) out.push(p);
    }
    return out;
}
function rel(p) {
    return path.relative(ROOT, p).replace(/\\/g, "/");
}

// --- 1. every .js under BP passes node --check, stays under 500 lines, and avoids dead API names ---
const jsFiles = walk(BP, (p) => p.endsWith(".js"));
const DEAD_API = [
    [/\.itemUseOn\b/, "itemUseOn is not a real before/after event on @minecraft/server 2.1.0"],
    [/\.worldInitialize\b/, "worldInitialize does not exist on @minecraft/server 2.1.0"],
    [/\.isValid\(\)/, "isValid is a property, not a method - drop the ()"],
];
for (const file of jsFiles) {
    const text = readFileSync(file, "utf8");
    const lines = text.split(/\r?\n/);
    if (lines.length > 500) fail(`${rel(file)}: ${lines.length} lines (limit 500)`);
    try {
        execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
    } catch (e) {
        fail(`${rel(file)}: node --check failed:\n${e.stderr?.toString().trim() || e.message}`);
    }
    lines.forEach((line, i) => {
        for (const [re, why, allowed] of DEAD_API) {
            if (allowed?.includes(rel(file))) continue;
            if (re.test(line)) fail(`${rel(file)}:${i + 1}: ${why}\n      ${line.trim()}`);
        }
    });
}

// --- 2. relative imports resolve, and named imports exist as exports of their target -----------------
function parseExports(text) {
    const names = new Set();
    let hasDefault = false;
    for (const m of text.matchAll(/^export\s+(?:async\s+)?function\*?\s+(\w+)/gm)) names.add(m[1]);
    for (const m of text.matchAll(/^export\s+class\s+(\w+)/gm)) names.add(m[1]);
    for (const m of text.matchAll(/^export\s+const\s+(\w+)/gm)) names.add(m[1]);
    for (const m of text.matchAll(/^export\s+let\s+(\w+)/gm)) names.add(m[1]);
    // export const { a, b } = ... / export const [a, b] = ...  (destructuring at top level)
    for (const m of text.matchAll(/^export\s+const\s*\{([^}]+)\}/gm)) {
        for (const part of m[1].split(",")) {
            const n = part.split(":").pop().trim();
            if (n) names.add(n);
        }
    }
    for (const m of text.matchAll(/^export\s+\{([^}]+)\}/gm)) {
        for (const part of m[1].split(",")) {
            const piece = part.trim();
            if (!piece) continue;
            const asMatch = /(\w+)\s+as\s+(\w+)/.exec(piece);
            names.add(asMatch ? asMatch[2] : piece);
        }
    }
    if (/^export\s+default\b/m.test(text)) hasDefault = true;
    return { names, hasDefault };
}
function parseImports(text) {
    const out = [];
    // import { a, b as c } from "spec";  (also matches multi-line import lists)
    for (const m of text.matchAll(/import\s+\{([^}]*)\}\s+from\s+["']([^"']+)["']/gs)) {
        const names = m[1]
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => {
                const asMatch = /(\w+)\s+as\s+\w+/.exec(s);
                return asMatch ? asMatch[1] : s;
            });
        out.push({ names, spec: m[2], default: false });
    }
    // import Default, { a } from "spec";  or  import Default from "spec";
    for (const m of text.matchAll(/import\s+(\w+)\s*(?:,\s*\{[^}]*\})?\s+from\s+["']([^"']+)["']/g)) {
        out.push({ names: [], spec: m[2], default: true, defaultName: m[1] });
    }
    return out;
}
const exportCache = new Map();
function exportsOf(absPath) {
    if (exportCache.has(absPath)) return exportCache.get(absPath);
    let result = null;
    try {
        result = parseExports(readFileSync(absPath, "utf8"));
    } catch {
        result = null;
    }
    exportCache.set(absPath, result);
    return result;
}
for (const file of jsFiles) {
    const text = readFileSync(file, "utf8");
    for (const imp of parseImports(text)) {
        if (!imp.spec.startsWith(".")) continue; // bare specifier (@minecraft/*) - not ours to resolve
        const target = path.resolve(path.dirname(file), imp.spec);
        if (!statSync(target, { throwIfNoEntry: false })) {
            fail(`${rel(file)}: imports "${imp.spec}" which does not exist (resolved ${rel(target)})`);
            continue;
        }
        const exp = exportsOf(target);
        if (!exp) continue; // unreadable target already reported elsewhere
        if (imp.default && !exp.hasDefault) fail(`${rel(file)}: imports a default export from "${imp.spec}", which has none`);
        for (const name of imp.names) {
            if (!exp.names.has(name)) fail(`${rel(file)}: imports "${name}" from "${imp.spec}", which does not export it`);
        }
    }
}

// --- 3. every JSON parses, no BOM ------------------------------------------------------------------
const jsonFiles = [...walk(BP, (p) => p.endsWith(".json")), ...walk(RP, (p) => p.endsWith(".json"))];
for (const file of jsonFiles) {
    const buf = readFileSync(file);
    if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) fail(`${rel(file)}: has a UTF-8 BOM`);
    try {
        JSON.parse(buf.toString("utf8"));
    } catch (e) {
        fail(`${rel(file)}: invalid JSON - ${e.message}`);
    }
}

// --- 4. manifests: UUIDs, BP<->RP dependency match, script entry exists, API versions --------------
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function readManifest(p) {
    try {
        return JSON.parse(readFileSync(p, "utf8"));
    } catch {
        return null;
    }
}
const bpManifest = readManifest(path.join(BP, "manifest.json"));
const rpManifest = readManifest(path.join(RP, "manifest.json"));

function checkManifest(name, manifest, dir) {
    if (!manifest) {
        fail(`${name}/manifest.json missing or invalid JSON`);
        return null;
    }
    const uuids = [manifest.header?.uuid, ...(manifest.modules ?? []).map((m) => m.uuid)];
    for (const u of uuids) {
        if (!u || !UUID_RE.test(u)) fail(`${name}/manifest.json: "${u}" is not a valid UUID`);
    }
    const seen = new Set();
    for (const u of uuids) {
        if (seen.has(u)) fail(`${name}/manifest.json: uuid "${u}" is duplicated inside the manifest`);
        seen.add(u);
    }
    for (const dep of manifest.dependencies ?? []) {
        if (dep.uuid && !UUID_RE.test(dep.uuid)) fail(`${name}/manifest.json: dependency uuid "${dep.uuid}" is not a valid UUID`);
    }
    const scriptModule = (manifest.modules ?? []).find((m) => m.type === "script");
    if (scriptModule) {
        const entryPath = path.join(dir, scriptModule.entry ?? "");
        if (!scriptModule.entry || !statSync(entryPath, { throwIfNoEntry: false })) {
            fail(`${name}/manifest.json: script entry "${scriptModule.entry}" does not exist`);
        }
        const serverDep = (manifest.dependencies ?? []).find((d) => d.module_name === "@minecraft/server");
        const uiDep = (manifest.dependencies ?? []).find((d) => d.module_name === "@minecraft/server-ui");
        if (serverDep?.version !== "2.11.0-beta") fail(`${name}/manifest.json: @minecraft/server dependency is "${serverDep?.version}", expected "2.11.0-beta" (the beta for game 1.26.50/51)`);
        if (uiDep?.version !== "2.3.0-beta") fail(`${name}/manifest.json: @minecraft/server-ui dependency is "${uiDep?.version}", expected "2.3.0-beta" (pairs with server 2.11.0-beta)`);
    }
    return manifest;
}
checkManifest("BP", bpManifest, BP);
checkManifest("RP", rpManifest, RP);
if (bpManifest && rpManifest) {
    const bpToRp = (bpManifest.dependencies ?? []).find((d) => d.uuid === rpManifest.header?.uuid);
    if (!bpToRp) fail(`BP/manifest.json does not declare a dependency on RP's uuid (${rpManifest.header?.uuid})`);
    else if (JSON.stringify(bpToRp.version) !== JSON.stringify(rpManifest.header?.version)) {
        fail(`BP->RP dependency version ${JSON.stringify(bpToRp.version)} does not match RP header version ${JSON.stringify(rpManifest.header?.version)}`);
    }
    const rpToBp = (rpManifest.dependencies ?? []).find((d) => d.uuid === bpManifest.header?.uuid);
    if (!rpToBp) fail(`RP/manifest.json does not declare a dependency on BP's uuid (${bpManifest.header?.uuid})`);
    else if (JSON.stringify(rpToBp.version) !== JSON.stringify(bpManifest.header?.version)) {
        fail(`RP->BP dependency version ${JSON.stringify(rpToBp.version)} does not match BP header version ${JSON.stringify(bpManifest.header?.version)}`);
    }
}

// --- 5. every "sg:<id>" naming an item/entity exists in BP/items or BP/entities ----------------------
function scanDefinedIds(dir, kind) {
    const ids = new Set();
    for (const file of walk(dir, (p) => p.endsWith(".json"))) {
        try {
            const json = JSON.parse(readFileSync(file, "utf8"));
            const id = json?.[kind]?.description?.identifier;
            if (id) ids.add(id);
        } catch {
            // already reported as invalid JSON above
        }
    }
    return ids;
}
const definedItems = scanDefinedIds(path.join(BP, "items"), "minecraft:item");
const definedEntities = scanDefinedIds(path.join(BP, "entities"), "minecraft:entity");
const knownIds = new Set([...definedItems, ...definedEntities]);

const SG_ID_CONTEXT = [
    /new\s+ItemStack\(\s*["'](sg:[\w]+)["']/g,
    /typeId\s*===\s*["'](sg:[\w]+)["']/g,
    /spawnEntity\(\s*["'](sg:[\w]+)["']/g,
    /\bid:\s*["'](sg:[\w]+)["']/g,
];
const unknownRefs = new Map(); // id -> [ "file:line", ... ]
for (const file of jsFiles) {
    const text = readFileSync(file, "utf8");
    const lines = text.split(/\r?\n/);
    for (const re of SG_ID_CONTEXT) {
        for (const m of text.matchAll(re)) {
            const id = m[1];
            if (knownIds.has(id)) continue;
            const upTo = text.slice(0, m.index);
            const lineNo = upTo.split(/\r?\n/).length;
            const where = `${rel(file)}:${lineNo}`;
            if (!unknownRefs.has(id)) unknownRefs.set(id, []);
            unknownRefs.get(id).push(where);
        }
    }
}
for (const [id, sites] of unknownRefs) {
    warn(`"${id}" is referenced as an item/entity but is not defined in BP/items or BP/entities (${sites.join(", ")})`);
}

// --- summary -----------------------------------------------------------------------------------
console.log(`\nguard: ${jsFiles.length} scripts, ${jsonFiles.length} JSON files, ${problems} problem(s), ${unknownRefs.size} unresolved sg: id(s) (warning only).`);
process.exit(problems > 0 ? 1 : 0);

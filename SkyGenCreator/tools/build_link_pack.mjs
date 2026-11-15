#!/usr/bin/env node
// Builds the "SkyGen Discord Link" behavior pack (project root):
//   SkyGenDiscordLink.mcpack   - the pack itself (files at the top of the archive)
//   SkyGenDiscordLink_BDS.zip  - the same files inside a "SkyGenDiscordLink/" folder: upload it into the
//                                server's behavior_packs/ and extract it there (BDS loads only unzipped
//                                folders, never .mcpack files) -> behavior_packs/SkyGenDiscordLink/manifest.json
// Only manifest.json, pack_icon.png and scripts/**/*.js are packed (never check/, test/, tools/).
//
//   node tools/build_link_pack.mjs                 validate, run the link pack tests + tsc check, build
//   node tools/build_link_pack.mjs --skip-tests    validate and build only
//   node tools/build_link_pack.mjs --check         validate (and test) only, write nothing
//   node tools/build_link_pack.mjs --out <file>    write the .mcpack somewhere else (the BDS zip goes next to it)
//
// Validation (any failure = no .mcpack): manifest shape + fresh UUIDs (not SkyGen's), the three
// module dependencies, version.js in step with the manifest, every script parses as an ES module,
// imports resolve inside the pack or to a declared @minecraft module, files < 500 lines, and no
// secret-looking strings in what ships. The pack must never carry bridge_secret - that lives in the
// server's config/<script module uuid>/variables.json.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sha1, walk, zip } from "./build/lib_fs.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PACK = join(ROOT, "link_pack");
const args = process.argv.slice(2);
const outArg = args.indexOf("--out");
const OUT = outArg >= 0 ? args[outArg + 1] : join(ROOT, "SkyGenDiscordLink.mcpack");
const OUT_BDS = OUT.replace(/(\.mcpack)?$/i, "_BDS.zip");
const BDS_FOLDER = "SkyGenDiscordLink";
const CHECK_ONLY = args.includes("--check");
const SKIP_TESTS = args.includes("--skip-tests");
const REQUIRED_DEPS = { "@minecraft/server": "2.11.0-beta", "@minecraft/server-net": "1.0.0-beta", "@minecraft/server-admin": "1.0.0-beta" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const errors = [];
const fail = (msg) => errors.push(msg);

function readJson(path) {
    try {
        return JSON.parse(readFileSync(path, "utf8"));
    } catch (e) {
        fail(`${path}: ${e.message}`);
        return null;
    }
}

function uuidsOf(manifest) {
    if (!manifest) return [];
    return [manifest.header?.uuid, ...(manifest.modules ?? []).map((m) => m.uuid)].filter(Boolean);
}

// --- manifest -----------------------------------------------------------------------------------
const manifest = readJson(join(PACK, "manifest.json"));
let scriptModule;
if (manifest) {
    const h = manifest.header ?? {};
    if (manifest.format_version !== 2) fail("manifest: format_version must be 2");
    if (!Array.isArray(h.version) || h.version.length !== 3 || !h.version.every(Number.isInteger)) fail("manifest: header.version must be [x, y, z]");
    if (!Array.isArray(h.min_engine_version) || h.min_engine_version.length !== 3) fail("manifest: header.min_engine_version must be [x, y, z]");
    scriptModule = (manifest.modules ?? []).find((m) => m.type === "script");
    if (!scriptModule) fail("manifest: no script module");
    else if (!existsSync(join(PACK, scriptModule.entry ?? ""))) fail(`manifest: entry ${scriptModule.entry} does not exist`);
    const ids = uuidsOf(manifest);
    for (const id of ids) if (!UUID_RE.test(id)) fail(`manifest: "${id}" is not a lower-case UUID`);
    if (new Set(ids).size !== ids.length) fail("manifest: UUIDs must all differ");
    const skygen = [...uuidsOf(readJson(join(ROOT, "BP", "manifest.json"))), ...uuidsOf(readJson(join(ROOT, "RP", "manifest.json")))];
    for (const id of ids) if (skygen.includes(id)) fail(`manifest: UUID ${id} is also used by SkyGen Creator - the link pack needs its own`);
    const deps = Object.fromEntries((manifest.dependencies ?? []).filter((d) => d.module_name).map((d) => [d.module_name, d.version]));
    for (const [name, version] of Object.entries(REQUIRED_DEPS)) {
        if (deps[name] !== version) fail(`manifest: dependency ${name} must be "${version}" (is ${JSON.stringify(deps[name])})`);
    }
    const mainMin = readJson(join(ROOT, "BP", "manifest.json"))?.header?.min_engine_version;
    if (mainMin && JSON.stringify(mainMin) !== JSON.stringify(h.min_engine_version)) fail(`manifest: min_engine_version ${JSON.stringify(h.min_engine_version)} differs from SkyGen's ${JSON.stringify(mainMin)}`);
}

// --- version.js in step ---------------------------------------------------------------------------
const versionSrc = readFileSync(join(PACK, "scripts", "version.js"), "utf8");
const versionJs = /VERSION = "([^"]+)"/.exec(versionSrc)?.[1];
const moduleJs = /SCRIPT_MODULE_UUID = "([^"]+)"/.exec(versionSrc)?.[1];
if (manifest && versionJs !== manifest.header.version.join(".")) fail(`scripts/version.js VERSION "${versionJs}" != manifest ${manifest.header.version.join(".")}`);
if (scriptModule && moduleJs !== scriptModule.uuid) fail(`scripts/version.js SCRIPT_MODULE_UUID "${moduleJs}" != manifest script module ${scriptModule.uuid}`);

// --- scripts ------------------------------------------------------------------------------------
const scripts = walk(join(PACK, "scripts")).filter((f) => f.endsWith(".js")).map((f) => `scripts/${f}`).sort();
const declared = new Set(Object.keys(REQUIRED_DEPS));
let acorn = null;
const acornPath = join(ROOT, "tools", "build", "node_modules", "acorn", "dist", "acorn.mjs");
if (existsSync(acornPath)) acorn = await import(pathToFileURL(acornPath).href);
else console.warn("WARN acorn not installed (cd tools/build && npm install) - scripts not parsed");
for (const rel of scripts) {
    const src = readFileSync(join(PACK, rel), "utf8");
    const lines = src.split("\n").length;
    if (lines >= 500) fail(`${rel}: ${lines} lines (project limit is < 500)`);
    if (/\b[0-9a-f]{40,}\b/i.test(src)) fail(`${rel}: contains a long hex string - a pasted secret? Secrets belong in the server's variables.json`);
    if (/bridge_secret"\s*:\s*"[^"<]{8,}"/.test(src)) fail(`${rel}: contains a bridge_secret value`);
    if (!acorn) continue;
    let ast;
    try {
        ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" });
    } catch (e) {
        fail(`${rel}: does not parse (${e.message})`);
        continue;
    }
    for (const node of ast.body) {
        if (!["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(node.type) || !node.source) continue;
        const spec = node.source.value;
        if (spec.startsWith(".")) {
            const target = posix.normalize(posix.join(posix.dirname(rel), spec));
            if (!scripts.includes(target)) fail(`${rel}: imports ${spec} which is not in the pack`);
        } else if (!declared.has(spec)) fail(`${rel}: imports "${spec}" which is not a manifest dependency`);
    }
}
if (!existsSync(join(PACK, "pack_icon.png"))) fail("pack_icon.png missing (node link_pack/tools/make_icon.mjs)");

if (errors.length) {
    console.error(`link pack NOT built - ${errors.length} problem(s):\n  ${errors.join("\n  ")}`);
    process.exit(1);
}
console.log(`validated: manifest, ${scripts.length} scripts, imports, sizes, no secrets`);

// --- tests + type check ---------------------------------------------------------------------------
if (!SKIP_TESTS) {
    const t = spawnSync(process.execPath, ["link_pack/test/run.mjs"], { cwd: ROOT, encoding: "utf8" });
    const summary = (t.stdout ?? "").trim().split("\n").at(-1);
    if (t.status !== 0) {
        console.error(`${t.stdout}${t.stderr}\nlink pack NOT built - tests failed`);
        process.exit(1);
    }
    console.log(summary);
    if (existsSync(join(PACK, "check", "node_modules"))) {
        const c = spawnSync("sh", ["link_pack/check/check.sh"], { cwd: ROOT, encoding: "utf8" });
        if (c.error) console.warn(`WARN tsc check skipped (${c.error.message})`);
        else if (c.status !== 0) {
            console.error(`${c.stdout}${c.stderr}\nlink pack NOT built - type check failed`);
            process.exit(1);
        } else console.log(c.stdout.trim().split("\n")[0]);
    } else console.warn("WARN tsc check skipped (cd link_pack/check && npm install --legacy-peer-deps)");
}

if (CHECK_ONLY) process.exit(0);

// --- zip ----------------------------------------------------------------------------------------
const files = ["manifest.json", "pack_icon.png", ...scripts];
const entries = files.map((name) => ({ name, data: readFileSync(join(PACK, name)) }));
const buf = zip(entries);
writeFileSync(OUT, buf);
console.log(`wrote ${OUT}: ${files.length} files, ${(buf.length / 1024).toFixed(1)} KB, sha1 ${sha1(buf)}`);
const bds = zip(entries.map((e) => ({ name: `${BDS_FOLDER}/${e.name}`, data: e.data })));
writeFileSync(OUT_BDS, bds);
console.log(`wrote ${OUT_BDS}: the same ${files.length} files inside ${BDS_FOLDER}/, ${(bds.length / 1024).toFixed(1)} KB`);
console.log(
    [
        "BDS install:",
        `  1. upload ${posix.basename(OUT_BDS.replace(/\\/g, "/"))} into the server's behavior_packs/ and extract it there -> behavior_packs/${BDS_FOLDER}/manifest.json`,
        `  2. add { "pack_id": "${manifest.header.uuid}", "version": [${manifest.header.version.join(", ")}] } to the world's world_behavior_packs.json (next to SkyGen Creator's entry)`,
        `  3. config/${scriptModule.uuid}/permissions.json + variables.json (see discord-bot/README.md)`,
    ].join("\n"),
);

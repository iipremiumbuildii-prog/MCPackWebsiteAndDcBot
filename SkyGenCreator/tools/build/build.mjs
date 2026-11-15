// Size-optimised build: ROOT/BP + ROOT/RP -> ROOT/dist/BP + ROOT/dist/RP (fresh every run).
// The source packs stay human-readable and are never modified. Entry point: tools/build_dist.mjs.
//
//   node tools/build_dist.mjs              build dist/ and dist_meta/ (maps + build_report.json)
//   node tools/build_dist.mjs --dry-run    only print what would be minified/excluded, write nothing
//   node tools/build_dist.mjs --no-maps    skip the source maps
//   node tools/build_dist.mjs --js-strip   scripts: comments/whitespace only (no compress/renaming)
//   node tools/build_dist.mjs --prune-scripts  also DROP scripts unreachable from the manifest entry
//                                          (default: only listed under "reported, NOT excluded")
//   node tools/build_dist.mjs --no-png-cache   re-optimise every PNG (ignore dist_cache/png)
//
// Per file type: .js terser (lib_js); .json/.lang min_text (manifest.json ships byte-for-byte);
// .png png_opt behind a content-hash cache in dist_cache/png (png_cache); files the game never
// reads are dropped (the JUNK list below plus pack_opt's wider list, unless a shipped file names them).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { DIST, META, PACKS, REPORT, ROOT, SNAPSHOT, kb, pct, sha1, walk, zippedSizes } from "./lib_fs.mjs";
import { ANNOTATION, minifyModule, scanModule } from "./lib_js.mjs";
import { keepExact, minifyJsonText, minifyTextBuffer } from "./min_text.mjs";
import { unusedReportFromFiles } from "./pack_opt.mjs";
import { pngCache } from "./png_cache.mjs";

const DRY = process.argv.includes("--dry-run");
const MAPS = !process.argv.includes("--no-maps");
const JS_STRIP = process.argv.includes("--js-strip");
const PRUNE_SCRIPTS = process.argv.includes("--prune-scripts");
const PNG = pngCache({ enabled: !DRY && !process.argv.includes("--no-png-cache") });
const quiet = { warn: () => {} };

// Files the game never reads, whatever folder they are in: docs, editor/backup/OS junk, maps,
// TypeScript sources and npm metadata.
const JUNK = [
    [/(^|\/)readme[^/]*$/i, "readme"],
    [/\.(md|markdown|txt|log)$/i, "documentation/log"],
    [/\.map$/i, "source map"],
    [/(\.bak|\.orig|\.tmp|\.swp|~)$/i, "editor/backup file"],
    [/\.(psd|xcf|kra|ase|aseprite|bbmodel|blend|pdn)$/i, "art source file"],
    [/(^|\/)(\.ds_store|thumbs\.db|desktop\.ini)$/i, "OS metadata"],
    [/(^|\/)(\.git[^/]*|\.vscode|\.idea|node_modules)(\/|$)/i, "VCS/editor/npm folder"],
    [/(^|\/)(package(-lock)?\.json|tsconfig\.json|jsconfig\.json)$/i, "npm/TypeScript config"],
    [/\.(ts|mts|cts)$/i, "TypeScript source (the game runs .js)"],
];

function junkReason(rel) {
    for (const [re, why] of JUNK) if (re.test(rel)) return why;
    return undefined;
}

// ---------------------------------------------------------------------------------------------
// 1. Snapshot the source (each file read ONCE - other tools may be editing while this runs).
// ---------------------------------------------------------------------------------------------
const src = {};
const hashes = {};
const warnings = [];
const gone = (what) => warnings.push(`${what}: vanished while the build was reading it (another tool is editing) - not in this build`);
for (const pack of PACKS) {
    src[pack] = new Map();
    for (const rel of walk(join(ROOT, pack), join(ROOT, pack), [], (r) => gone(`${pack}/${r}`)).sort()) {
        let data;
        try {
            data = readFileSync(join(ROOT, pack, rel));
        } catch (e) {
            if (e.code !== "ENOENT") throw e;
            gone(`${pack}/${rel}`);
            continue;
        }
        src[pack].set(rel, data);
        hashes[`${pack}/${rel}`] = sha1(data);
    }
}
if (!src.BP.has("manifest.json") || !src.RP.has("manifest.json")) throw new Error("BP/RP manifest.json missing");

// ---------------------------------------------------------------------------------------------
// 2. Script graph: everything reachable from the manifest's script entry.
// ---------------------------------------------------------------------------------------------
const manifest = JSON.parse(minifyJsonText(src.BP.get("manifest.json").toString("utf8"), "", quiet));
const entries = manifest.modules.filter((m) => m.type === "script" && m.entry).map((m) => m.entry);
const scans = new Map(); // BP-relative path -> scanModule result
const scanErrors = [];
for (const [rel, data] of src.BP) {
    if (!rel.endsWith(".js") || junkReason(rel)) continue;
    try {
        scans.set(rel, scanModule(data.toString("utf8")));
    } catch (e) {
        scanErrors.push(`${rel}: ${e.message}`);
    }
}
// Case-insensitive, like the Windows file system the game runs on here.
const byLower = new Map([...src.BP.keys()].map((k) => [k.toLowerCase(), k]));
const reachable = new Set();
const missingImports = [];
const queue = [...entries];
while (queue.length) {
    const rel = queue.pop();
    if (reachable.has(rel)) continue;
    reachable.add(rel);
    const s = scans.get(rel);
    if (!s) continue;
    for (const spec of [...s.imports, ...s.softRefs]) {
        if (!spec.startsWith(".")) continue; // @minecraft/* - provided by the game
        const target = byLower.get(posix.normalize(posix.join(posix.dirname(rel), spec)).toLowerCase());
        if (target) queue.push(target);
        else if (s.imports.includes(spec)) missingImports.push(`${rel} -> ${spec}`);
    }
}
const computed = [...scans].filter(([, s]) => s.computedImports).map(([rel, s]) => `${rel} (${s.computedImports})`);
// A script that could not be scanned has unknown imports, so nothing may be pruned as unreachable.
const pruneScripts = scanErrors.length === 0;

// ---------------------------------------------------------------------------------------------
// 3. Texture references (report only - nothing is pruned on this basis, see below).
// ---------------------------------------------------------------------------------------------
const refStrings = new Set();
for (const s of scans.values()) for (const t of s.strings) refStrings.add(t);
const collect = (v) => {
    if (typeof v === "string") refStrings.add(v);
    else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) refStrings.add(k), collect(x);
};
for (const pack of PACKS) {
    for (const [rel, data] of src[pack]) {
        if (!rel.endsWith(".json")) continue;
        try {
            collect(JSON.parse(minifyJsonText(data.toString("utf8"), "", quiet)));
        } catch {
            /* reported by the JSON step */
        }
    }
}
const scriptTexturePaths = [...refStrings].filter((t) => /(^|[^a-z_])textures\//.test(t)).sort();
const texturePrefixes = scriptTexturePaths.map((t) => t.replace(/^.*?(textures\/)/, "$1").replace(/\.(png|tga|jpg)$/i, ""));
const reported = [];
for (const [rel] of src.RP) {
    if (!/^textures\/.*\.(png|tga|jpg)$/i.test(rel)) continue;
    const key = rel.replace(/\.(png|tga|jpg)$/i, "");
    if (key.startsWith("textures/ui/")) continue; // vanilla UI overrides: the game loads them by path
    const used = refStrings.has(key) || refStrings.has(rel) || texturePrefixes.some((p) => p && key.startsWith(p));
    if (!used) reported.push({ path: `RP/${rel}`, reason: "no JSON or script string names this path (could still override a vanilla texture of the same name) - KEPT" });
}

// ---------------------------------------------------------------------------------------------
// 4. Decide + transform every file.
// ---------------------------------------------------------------------------------------------
const files = {}; // "BP/rel" -> { action, before, after, note? }
const excluded = [];
warnings.push(...scanErrors.map((e) => `JS scan failed (file shipped unminified): ${e}`));
const out = { BP: new Map(), RP: new Map() };
const maps = new Map();

for (const pack of PACKS) {
    for (const [rel, data] of src[pack]) {
        const key = `${pack}/${rel}`;
        const junk = junkReason(rel);
        if (junk) {
            excluded.push({ path: key, reason: junk, bytes: data.length });
            continue;
        }
        if (pack === "BP" && rel.endsWith(".js") && rel.startsWith("scripts/") && scans.size && !reachable.has(rel)) {
            // A computed import() (wizard.js has one) could still reach it, so by default this is
            // only reported; --prune-scripts drops it once someone has checked the list.
            const reason = "script not reachable from the manifest entry (no static/dynamic import or relative-path string names it)";
            if (pruneScripts && PRUNE_SCRIPTS) {
                excluded.push({ path: key, reason, bytes: data.length });
                continue;
            }
            reported.push({ path: key, reason: `${reason} - KEPT (use --prune-scripts to drop)` });
        }
        let result = data;
        let action = "copied";
        let note;
        try {
            if (rel.endsWith(".js") && scans.has(rel)) {
                if (ANNOTATION.test(data.toString("utf8"))) warnings.push(`${key}: contains a terser comment annotation (/*@__PURE__*/ etc.) - terser WILL act on it; check it is intended`);
                if (!DRY) {
                    const { code, map, controlFixed, controlLeft } = await minifyModule(`BP/${rel}`, data.toString("utf8"), MAPS, JS_STRIP);
                    result = Buffer.from(code, "utf8");
                    if (map) maps.set(`BP/${rel}.map`, map);
                    if (controlFixed) note = `${controlFixed} literal(s) re-escaped (raw control bytes from terser)`;
                    if (controlLeft) warnings.push(`${key}: ${controlLeft} raw control byte(s) left in a tagged template - check by hand`);
                }
                action = "minified";
            } else if (/\.(json|lang)$/i.test(rel)) {
                result = minifyTextBuffer(data, key, { warn: (m) => warnings.push(m) });
                action = result === data ? "copied" : /\.lang$/i.test(rel) ? "stripped" : "compacted";
                if (keepExact(rel)) note = "manifest.json ships byte-for-byte";
            } else if (/\.png$/i.test(rel)) {
                const r = DRY ? { data, note: "dry run" } : PNG.optimise(data);
                result = r.data;
                action = r.data === data ? "copied" : "recompressed";
                note = r.data === data ? r.note : undefined;
            }
        } catch (e) {
            result = data;
            action = "copied";
            note = `transform failed, shipped as-is: ${e.message}`;
            warnings.push(`${key}: ${note}`);
        }
        if (result.length > data.length) (result = data), (action = "copied"), (note = "transform was larger");
        out[pack].set(rel, result);
        files[key] = { action, before: data.length, after: result.length, ...(note ? { note } : {}) };
    }
}

// 4b. Files the game never reads that JUNK does not cover (pack_opt's list: previews, textures or
// sounds in the BP, scripts in the RP, dev folders ...). Dropped only when no shipped JSON, script,
// .lang, .material or .mcfunction names them; name-matched ones are kept and reported.
const neverRead = unusedReportFromFiles(out);
for (const u of neverRead.unused) {
    const pack = u.path.slice(0, 2);
    const rel = u.path.slice(3);
    out[pack].delete(rel);
    delete files[u.path];
    excluded.push({ path: u.path, reason: `never read by the game: ${u.reason}`, bytes: src[pack].get(rel).length });
}
for (const r of neverRead.referenced) reported.push({ path: r.path, reason: `looks unused (${r.reason}) but a shipped file names it - KEPT` });

// ---------------------------------------------------------------------------------------------
// 5. Write dist/ and dist_meta/ (both wiped first; nothing else is touched).
// ---------------------------------------------------------------------------------------------
function wipe(dir) {
    if (!dir.startsWith(ROOT) || dir === ROOT) throw new Error(`refusing to wipe ${dir}`);
    rmSync(dir, { recursive: true, force: true });
}
if (!DRY) {
    wipe(DIST);
    wipe(META);
    for (const pack of PACKS) {
        for (const [rel, data] of out[pack]) {
            const p = join(DIST, pack, rel);
            mkdirSync(dirname(p), { recursive: true });
            writeFileSync(p, data);
        }
        for (const [rel, data] of src[pack]) {
            const p = join(SNAPSHOT, pack, rel);
            mkdirSync(dirname(p), { recursive: true });
            writeFileSync(p, data);
        }
    }
    for (const [rel, map] of maps) {
        const p = join(META, "maps", rel);
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, typeof map === "string" ? map : JSON.stringify(map));
    }
}

// ---------------------------------------------------------------------------------------------
// 6. Report.
// ---------------------------------------------------------------------------------------------
const groups = {};
const group = (key) => {
    const parts = key.split("/");
    if (parts.length <= 2) return `${parts[0]}/(pack root)`;
    if (parts[1] === "textures" && parts.length > 3) return parts.slice(0, 3).join("/");
    return parts.slice(0, 2).join("/");
};
for (const pack of PACKS) {
    for (const [rel, data] of src[pack]) {
        const g = (groups[group(`${pack}/${rel}`)] ??= { files: 0, before: 0, after: 0, excluded: 0 });
        g.files++;
        g.before += data.length;
        if (out[pack].has(rel)) g.after += out[pack].get(rel).length;
        else g.excluded++;
    }
}
const rawTotals = {};
for (const pack of PACKS) {
    rawTotals[pack] = {
        before: [...src[pack].values()].reduce((a, b) => a + b.length, 0),
        after: [...out[pack].values()].reduce((a, b) => a + b.length, 0),
    };
}
const zipped = { before: zippedSizes(src), after: zippedSizes(out) };

const report = {
    builtAt: new Date().toISOString(),
    dryRun: DRY,
    jsMode: JS_STRIP ? "strip (comments/whitespace only)" : "full (terser compress + mangle)",
    entries,
    reachableScripts: reachable.size,
    computedDynamicImports: computed,
    pngCache: PNG.stats,
    missingImports,
    scriptTextureStrings: scriptTexturePaths,
    excluded,
    reportedNotExcluded: reported,
    warnings,
    groups,
    rawTotals,
    zipped,
    files,
    sourceHashes: hashes,
};
if (!DRY) {
    mkdirSync(META, { recursive: true });
    writeFileSync(REPORT, JSON.stringify(report, null, 1));
}

const pad = (s, n) => String(s).padEnd(n);
const padl = (s, n) => String(s).padStart(n);
console.log(`\n${DRY ? "DRY RUN - nothing written" : `dist written to ${DIST}`}`);
console.log(`scripts: ${report.jsMode}; entry ${entries.join(", ")}; ${reachable.size} of ${scans.size} scripts reachable`);
if (!DRY) console.log(`PNGs: ${PNG.stats.hits} from dist_cache/png, ${PNG.stats.misses} optimised now${PNG.stats.rejected ? `, ${PNG.stats.rejected} cached result(s) failed the re-check and were redone` : ""}`);
if (computed.length) console.log(`computed dynamic import() in: ${computed.join(", ")} (relative-path string literals in the pack are treated as import edges)`);
if (missingImports.length) console.log(`WARNING imports of files that do not exist: ${missingImports.join("; ")}`);
console.log(`\n${pad("folder", 28)}${padl("files", 6)}${padl("before", 12)}${padl("after", 12)}${padl("change", 9)}`);
for (const [g, v] of Object.entries(groups).sort()) {
    console.log(`${pad(g, 28)}${padl(v.files, 6)}${padl(kb(v.before), 12)}${padl(kb(v.after), 12)}${padl(pct(v.before, v.after), 9)}${v.excluded ? `  (${v.excluded} excluded)` : ""}`);
}
console.log("");
for (const pack of PACKS) {
    const r = rawTotals[pack];
    console.log(`${pack} raw    ${kb(r.before)} -> ${kb(r.after)} (${pct(r.before, r.after)})`);
    console.log(`${pack} zipped ${kb(zipped.before[pack])} -> ${kb(zipped.after[pack])} (${pct(zipped.before[pack], zipped.after[pack])})`);
}
console.log(`.mcaddon zipped ${kb(zipped.before.mcaddon)} -> ${kb(zipped.after.mcaddon)} (${pct(zipped.before.mcaddon, zipped.after.mcaddon)})`);
console.log(`\nexcluded (${excluded.length}):`);
for (const e of excluded) console.log(`  ${e.path}  - ${e.reason}`);
console.log(`\nreported, NOT excluded (${reported.length}):`);
for (const e of reported) console.log(`  ${e.path}  - ${e.reason}`);
console.log(`\n"textures/" strings in scripts/JSON (all kept): ${scriptTexturePaths.length}`);
if (warnings.length) {
    console.log(`\nwarnings (${warnings.length}):`);
    for (const w of warnings) console.log(`  ${w}`);
}
if (!DRY && !existsSync(join(DIST, "BP", "manifest.json"))) {
    console.error("dist/BP/manifest.json missing - build failed");
    process.exitCode = 1;
}

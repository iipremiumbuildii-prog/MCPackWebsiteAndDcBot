#!/usr/bin/env node
// Pack optimiser for what players download (the .mcaddon and the two packs inside it).
//
//  listUnusedFiles(distRoot)  files in dist/BP + dist/RP the game never reads: docs, logs, source
//                             maps, backups, art sources, previews/contact sheets, tool/test
//                             folders, textures in the BP, scripts in the RP ... A file that any
//                             JSON/script/lang in dist names (full path, bare file name or a folder
//                             prefix a script builds paths from) is NEVER listed, and neither are
//                             textures/ui/* (vanilla UI overrides the game loads by path).
//  zip(entries, opts)         the .mcaddon writer at maximum compression. Same format install.mjs
//                             writes today (forward-slash UTF-8 names, fixed 1980 DOS date, no
//                             extra fields, no data descriptors), but per entry it keeps the
//                             smallest of: zlib level 9 (install.mjs's exact setting), level 9 with
//                             memLevel 9 / filtered / fixed-Huffman, optionally 7-Zip's
//                             15-pass deflate (inflated and compared byte-for-byte before it is
//                             used) - and STORES the entry when no deflate is smaller than the file.
//                             So it is never larger than install.mjs's writer on the same entries.
//  unzip(buf)                 strict reader: checks every local header against the central
//                             directory, the layout, sizes and CRC-32. buildMcaddon() runs it on
//                             every archive and compares each entry with its source bytes.
//  addonEntries / buildMcaddon  dist/ -> entries with install.mjs's folder names -> archive.
//
// CLI (writes nothing unless --out is given; never touches dist/, BP/, RP/ or the real .mcaddon):
//   node tools/build/pack_opt.mjs [--dist <dir>] [--no-7z] [--out <file.mcaddon>]
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { constants, crc32, deflateRawSync, inflateRawSync } from "node:zlib";
// lib_fs's zip is byte-for-byte install.mjs's writer - the CLI's "today" baseline.
import { ADDON_FOLDERS, DIST, PACKS, zip as installZip, walk } from "./lib_fs.mjs";

// ---------------------------------------------------------------------------------------------
// 1. Files the game never reads.
// ---------------------------------------------------------------------------------------------
// [pattern on the pack-relative path, reason]. Checked anywhere in either pack.
const NEVER_READ = [
    [/(^|\/)(\.git[^/]*|\.svn|\.hg|\.vscode|\.idea|node_modules|__MACOSX)(\/|$)/i, "VCS/editor/npm folder"],
    [/(^|\/)(\.ds_store|thumbs\.db|desktop\.ini|\._[^/]*)$/i, "OS metadata"],
    [/(^|\/)(readme|license|licence|changelog)(\.[^/]*)?$/i, "readme/licence/changelog"],
    [/\.(md|markdown|txt|log|rtf|pdf|docx?|odt|html?|css|csv|tsv)$/i, "document/log"],
    [/\.map$/i, "source map"],
    [/(\.bak|\.orig|\.tmp|\.temp|\.swp|\.old|~)$/i, "editor/backup file"],
    [/\.(psd|xcf|kra|ase|aseprite|bbmodel|blend\d*|pdn|svg|ai|gif|webp|bmp|tiff?|ico)$/i, "art source / image format the game does not load"],
    [/\.(ts|mts|cts|tsx|py|sh|bat|cmd|ps1|cjs)$/i, "tool/source script (the game runs .js only)"],
    [/\.(zip|7z|rar|gz|mcpack|mcaddon|mcworld|mctemplate|exe|dll)$/i, "archive/binary"],
    [/(^|\/)(package(-lock)?\.json|tsconfig\.json|jsconfig\.json|\.eslintrc[^/]*|\.prettierrc[^/]*|\.editorconfig|build_report\.json)$/i, "npm/tool config or build report"],
];
// A top-level folder with one of these names is not one the game loads.
const DEV_DIRS = /^(tools?|tests?|docs?|documentation|backups?|old|unused|wip|previews?|screenshots?|renders?|src|sources?|art|raw|scratch|te?mp|dist_meta|build|out|examples?)$/i;
const IMAGE = /\.(png|tga|jpe?g)$/i;
// Tool output images: previews, contact sheets, before/after renders, "x - Copy.png".
const DEV_IMAGE = /(^|[ _.-])(preview|previews|contact[ _-]?sheet|sheet|screenshot|thumbnail|mockup|draft|wip|before|after|backup|copy)([ _.-]|$)/i;
// Files whose text counts as a reference.
const REFERRER = /\.(json|js|mjs|lang|material|mcfunction)$/i;

function neverReadReason(pack, rel) {
    for (const [re, why] of NEVER_READ) if (re.test(rel)) return why;
    const parts = rel.split("/");
    if (parts.length > 1 && DEV_DIRS.test(parts[0])) return `"${parts[0]}/" is not a folder the game loads`;
    const lower = rel.toLowerCase();
    if (pack === "BP") {
        if (/\.m?js$/.test(lower) && !lower.startsWith("scripts/")) return "script outside BP/scripts (the game loads scripts from there only)";
        if (/\.(png|tga|jpe?g|ogg|wav|fsb)$/.test(lower) && !/^pack_icon\.(png|jpe?g)$/.test(lower)) return "texture/sound in the behaviour pack (only pack_icon is read there)";
    } else if (/\.(m?js|mcfunction|mcstructure)$/.test(lower)) {
        return "script/function/structure in the resource pack (never loaded there)";
    }
    const base = parts[parts.length - 1];
    if (IMAGE.test(base) && DEV_IMAGE.test(base.replace(IMAGE, "")) && !lower.startsWith("textures/ui/") && !/^pack_icon\./.test(lower)) {
        return "preview/contact-sheet style image";
    }
    return undefined;
}

// Every path-like token in the text: the last path segment of each (so "textures/items/x",
// "../x", "x" and "x.png" all name x.png) and every folder prefix ("textures/ui/" + name).
function indexReferences(texts) {
    const names = new Set();
    const prefixes = new Set();
    for (const text of texts) {
        const norm = text.replace(/\\/g, "/").toLowerCase();
        for (let tok of norm.match(/[^\s"'`,;:()[\]{}<>|=+*?!#&^%$@~]+/g) ?? []) {
            tok = tok.replace(/\/+/g, "/").replace(/^(\.{1,2}\/)+|^\//, "");
            if (!tok) continue;
            if (tok.endsWith("/")) {
                if (tok.length > 1) prefixes.add(tok);
                continue;
            }
            names.add(tok.slice(tok.lastIndexOf("/") + 1).replace(/\.+$/, ""));
        }
    }
    return { names, prefixes: [...prefixes] };
}

function isReferenced(rel, { names, prefixes }) {
    const lower = rel.toLowerCase();
    const segs = lower.split("/");
    const base = segs[segs.length - 1];
    const firstStem = base.split(".")[0];
    const lastStem = base.includes(".") ? base.slice(0, base.lastIndexOf(".")) : base;
    if (names.has(base) || names.has(firstStem) || names.has(lastStem)) return true;
    for (let i = 1; i < segs.length; i++) {
        const dir = `${segs.slice(0, i).join("/")}/`;
        if (prefixes.some((p) => p === dir || p.endsWith(`/${dir}`))) return true;
    }
    return false;
}

// { unused: [{ path, reason, bytes }], referenced: [...same, kept because something names them] }
export function unusedReport(distRoot = DIST) {
    const packFiles = {};
    for (const pack of PACKS) {
        const root = join(distRoot, pack);
        packFiles[pack] = new Map(existsSync(root) ? walk(root).map((rel) => [rel, () => readFileSync(join(root, rel))]) : []);
    }
    return unusedReportFromFiles(packFiles);
}

// Same report from in-memory packs: { BP: Map(rel -> Buffer | () => Buffer), RP: ... } (what the
// dist build holds before it writes anything).
export function unusedReportFromFiles(packFiles) {
    const files = [];
    for (const pack of PACKS) {
        for (const [rel, data] of packFiles[pack] ?? []) files.push({ pack, rel, path: `${pack}/${rel}`, reason: neverReadReason(pack, rel), data });
    }
    const bytesOf = (f) => (typeof f.data === "function" ? f.data() : f.data);
    const texts = files.filter((f) => !f.reason && REFERRER.test(f.rel)).map((f) => bytesOf(f).toString("utf8"));
    const refs = indexReferences(texts);
    const unused = [];
    const referenced = [];
    for (const f of files.filter((x) => x.reason).sort((a, b) => (a.path < b.path ? -1 : 1))) {
        const row = { path: f.path, reason: f.reason, bytes: bytesOf(f).length };
        (isReferenced(f.rel, refs) ? referenced : unused).push(row);
    }
    return { unused, referenced };
}

export function listUnusedFiles(distRoot = DIST) {
    return unusedReport(distRoot).unused;
}

// ---------------------------------------------------------------------------------------------
// 2. Zip writer (maximum compression) and strict reader.
// ---------------------------------------------------------------------------------------------
const DOS_TIME = 0;
const DOS_DATE = 0x0021; // 1980-01-01 00:00, fixed so the archive is reproducible (as install.mjs)
const UTF8_NAMES = 0x0800;
// install.mjs's own setting first, so no entry can come out larger than it does today.
const ZLIB_VARIANTS = [
    { level: 9 },
    { level: 9, memLevel: 9 },
    { level: 9, memLevel: 9, strategy: constants.Z_FILTERED },
    { level: 9, memLevel: 9, strategy: constants.Z_FIXED },
];

export function find7z() {
    for (const p of [process.env.SKYGEN_7Z, "C:/Program Files/7-Zip/7z.exe", "C:/Program Files (x86)/7-Zip/7z.exe"]) {
        if (p && existsSync(p)) return p;
    }
    return null;
}

function checkNames(entries) {
    const seen = new Set();
    for (const { name, data } of entries) {
        if (typeof name !== "string" || !name || name.includes("\\") || name.startsWith("/") || name.endsWith("/") || name.split("/").some((s) => !s || s === "." || s === "..")) {
            throw new Error(`zip: bad entry name ${JSON.stringify(name)} (forward slashes, relative, no empty/./.. segments)`);
        }
        const key = name.toLowerCase(); // Windows/phones: names differing only in case collide
        if (seen.has(key)) throw new Error(`zip: duplicate entry name ${name}`);
        seen.add(key);
        if (!Buffer.isBuffer(data)) throw new Error(`zip: ${name}: data must be a Buffer`);
        if (data.length > 0xfffffffe) throw new Error(`zip: ${name}: too large for a non-zip64 archive`);
    }
    if (entries.length > 0xffff) throw new Error("zip: more than 65535 entries needs zip64");
}

// Raw central-directory walk -> Map(name -> { method, flags, body }) without inflating.
function rawEntries(buf) {
    const eocd = findEocd(buf);
    const count = buf.readUInt16LE(eocd + 10);
    let at = buf.readUInt32LE(eocd + 16);
    const out = new Map();
    for (let i = 0; i < count; i++) {
        if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error(`zip: central header ${i} has a bad signature`);
        const nlen = buf.readUInt16LE(at + 28);
        const name = buf.toString("utf8", at + 46, at + 46 + nlen);
        const off = buf.readUInt32LE(at + 42);
        const csize = buf.readUInt32LE(at + 20);
        if (buf.readUInt32LE(off) !== 0x04034b50) throw new Error(`zip: ${name}: bad local header signature`);
        const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
        out.set(name, { method: buf.readUInt16LE(at + 10), flags: buf.readUInt16LE(at + 8), body: buf.subarray(start, start + csize) });
        at += 46 + nlen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    }
    return out;
}

// 7-Zip's strongest plain deflate (15 passes, 258-byte matches) over every entry in ONE run. Only
// its raw deflate bodies are reused, inside our own headers; each is inflated and compared with
// the source bytes first. Files go in as f0, f1 ... so no pack name ever reaches a command line.
function sevenZipBodies(entries, exe) {
    const bodies = new Map();
    if (!exe) return { bodies, note: "7-Zip not found - zlib only" };
    const dir = mkdtempSync(join(tmpdir(), "skygen-7z-"));
    try {
        const names = entries.map((_, i) => `f${i}`);
        entries.forEach((e, i) => writeFileSync(join(dir, names[i]), e.data));
        writeFileSync(join(dir, "list.txt"), `${names.join("\n")}\n`);
        const args = ["a", "-tzip", "-mm=Deflate", "-mx=9", "-mfb=258", "-mpass=15", "-mmt=on", "-y", "-bd", "-bso0", "-bsp0", "out.zip", "@list.txt"];
        const r = spawnSync(exe, args, { cwd: dir, encoding: "utf8", windowsHide: true, timeout: 30 * 60 * 1000, maxBuffer: 1 << 26 });
        if (r.status !== 0) return { bodies, note: `7-Zip failed (${r.error?.message ?? `exit ${r.status}`}) - zlib only` };
        const got = rawEntries(readFileSync(join(dir, "out.zip")));
        let rejected = 0;
        entries.forEach((e, i) => {
            const g = got.get(names[i]);
            if (!g || g.method !== 8) return;
            let same = false;
            try {
                same = inflateRawSync(g.body).equals(e.data);
            } catch {
                same = false;
            }
            if (same) bodies.set(i, Buffer.from(g.body));
            else rejected++;
        });
        return { bodies, note: `7-Zip deflate for ${bodies.size}/${entries.length} entries${rejected ? `, ${rejected} rejected (did not inflate to the source)` : ""}` };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

// entries: [{ name: "SkyGenCreator_RP/textures/x.png", data: Buffer }], written in the given order.
// opts.sevenZip: false (default) | true (find 7z.exe; zlib only if absent) | path to 7z.exe
// opts.store:    true (default) - store an entry uncompressed when no deflate is smaller
// opts.stats:    object filled with { entries, raw, bodies, headers, bytes, stored, zlib, sevenZip, note }
export function zip(entries, { sevenZip = false, store = true, stats } = {}) {
    checkNames(entries);
    const seven = sevenZip ? sevenZipBodies(entries, typeof sevenZip === "string" ? sevenZip : find7z()) : { bodies: new Map(), note: "7-Zip off" };
    const parts = [];
    const central = [];
    const st = { entries: entries.length, raw: 0, bodies: 0, headers: 0, bytes: 0, stored: 0, zlib: 0, sevenZip: 0, note: seven.note };
    let offset = 0;
    entries.forEach(({ name, data }, i) => {
        let body = null;
        for (const v of ZLIB_VARIANTS) {
            const b = deflateRawSync(data, v);
            if (!body || b.length < body.length) body = b;
        }
        let how = "zlib";
        const s = seven.bodies.get(i);
        if (s && s.length < body.length) (body = s), (how = "sevenZip");
        let method = 8;
        if (store && body.length >= data.length) (body = data), (method = 0), (how = "stored");
        st[how]++;
        const version = method === 8 ? 20 : 10;
        const nameBuf = Buffer.from(name, "utf8");
        const crc = crc32(data);
        const head = Buffer.alloc(30);
        head.writeUInt32LE(0x04034b50, 0);
        head.writeUInt16LE(version, 4);
        head.writeUInt16LE(UTF8_NAMES, 6);
        head.writeUInt16LE(method, 8);
        head.writeUInt16LE(DOS_TIME, 10);
        head.writeUInt16LE(DOS_DATE, 12);
        head.writeUInt32LE(crc, 14);
        head.writeUInt32LE(body.length, 18);
        head.writeUInt32LE(data.length, 22);
        head.writeUInt16LE(nameBuf.length, 26);
        parts.push(head, nameBuf, body);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0);
        cen.writeUInt16LE(20, 4); // made by: MS-DOS host, spec 2.0 (external attributes 0 = plain file)
        cen.writeUInt16LE(version, 6);
        cen.writeUInt16LE(UTF8_NAMES, 8);
        cen.writeUInt16LE(method, 10);
        cen.writeUInt16LE(DOS_TIME, 12);
        cen.writeUInt16LE(DOS_DATE, 14);
        cen.writeUInt32LE(crc, 16);
        cen.writeUInt32LE(body.length, 20);
        cen.writeUInt32LE(data.length, 24);
        cen.writeUInt16LE(nameBuf.length, 28);
        cen.writeUInt32LE(offset, 42);
        central.push(cen, nameBuf);
        offset += head.length + nameBuf.length + body.length;
        if (offset > 0xffffffff) throw new Error("zip: archive over 4 GB needs zip64");
        st.raw += data.length;
        st.bodies += body.length;
        st.headers += 76 + 2 * nameBuf.length;
    });
    const cenBuf = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(cenBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    const out = Buffer.concat([...parts, cenBuf, end]);
    st.headers += 22;
    st.bytes = out.length;
    if (stats) Object.assign(stats, st);
    return out;
}

function findEocd(buf) {
    for (let at = buf.length - 22; at >= Math.max(0, buf.length - 22 - 0xffff); at--) {
        if (buf.readUInt32LE(at) === 0x06054b50 && at + 22 + buf.readUInt16LE(at + 20) === buf.length) return at;
    }
    throw new Error("zip: no end-of-central-directory record");
}

// Strict reader for archives this module writes: [{ name, data, method }]. Throws on anything a
// picky importer could trip over - a local header that disagrees with the central directory, gaps
// or overlaps, data descriptors, unknown methods, wrong sizes or CRC.
export function unzip(buf) {
    const eocd = findEocd(buf);
    const count = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOff = buf.readUInt32LE(eocd + 16);
    if (buf.readUInt16LE(eocd + 4) || buf.readUInt16LE(eocd + 6) || buf.readUInt16LE(eocd + 8) !== count) throw new Error("zip: multi-disk archive");
    if (cdOff + cdSize !== eocd) throw new Error("zip: central directory does not end at the end record");
    const out = [];
    let at = cdOff;
    let next = 0;
    for (let i = 0; i < count; i++) {
        if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error(`zip: central header ${i} has a bad signature`);
        const flags = buf.readUInt16LE(at + 8);
        const method = buf.readUInt16LE(at + 10);
        const crc = buf.readUInt32LE(at + 16);
        const csize = buf.readUInt32LE(at + 20);
        const usize = buf.readUInt32LE(at + 24);
        const nlen = buf.readUInt16LE(at + 28);
        const name = buf.toString("utf8", at + 46, at + 46 + nlen);
        const off = buf.readUInt32LE(at + 42);
        if (off !== next) throw new Error(`zip: ${name}: local header at ${off}, expected ${next}`);
        if (flags & 0x0009) throw new Error(`zip: ${name}: encrypted or uses a data descriptor`);
        if (buf.readUInt32LE(off) !== 0x04034b50) throw new Error(`zip: ${name}: bad local header signature`);
        // local/central offsets of: flags, method, time, date (16-bit); CRC, sizes (32-bit)
        const same = [[6, 8], [8, 10], [10, 12], [12, 14], [14, 16], [18, 20], [22, 24]].every(([l, c]) => (l < 14 ? buf.readUInt16LE(off + l) === buf.readUInt16LE(at + c) : buf.readUInt32LE(off + l) === buf.readUInt32LE(at + c)));
        const lnlen = buf.readUInt16LE(off + 26);
        if (!same || lnlen !== nlen || buf.toString("utf8", off + 30, off + 30 + lnlen) !== name) throw new Error(`zip: ${name}: local header disagrees with the central directory`);
        const start = off + 30 + lnlen + buf.readUInt16LE(off + 28);
        const body = buf.subarray(start, start + csize);
        if (body.length !== csize) throw new Error(`zip: ${name}: truncated`);
        let data;
        if (method === 0) data = Buffer.from(body);
        else if (method === 8) data = inflateRawSync(body);
        else throw new Error(`zip: ${name}: compression method ${method} (only 0 and 8 import everywhere)`);
        if (data.length !== usize || crc32(data) !== crc) throw new Error(`zip: ${name}: size or CRC-32 mismatch`);
        out.push({ name, data, method });
        next = start + csize;
        at += 46 + nlen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    }
    if (next !== cdOff) throw new Error("zip: bytes between the last entry and the central directory");
    return out;
}

// dist/BP + dist/RP -> entries under install.mjs's folder names, sorted (reproducible).
// opts.exclude: pack paths ("RP/x.png") to leave out, e.g. listUnusedFiles(dist).map((u) => u.path)
export function addonEntries(distRoot = DIST, { folders = ADDON_FOLDERS, exclude = [] } = {}) {
    const skip = new Set(exclude);
    const entries = [];
    for (const pack of PACKS) {
        const root = join(distRoot, pack);
        if (!existsSync(join(root, "manifest.json"))) throw new Error(`${root}: no manifest.json`);
        for (const rel of walk(root).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
            if (!skip.has(`${pack}/${rel}`)) entries.push({ name: `${folders[pack]}/${rel}`, data: readFileSync(join(root, rel)) });
        }
    }
    return entries;
}

// Build, self-check (every entry read back and compared with its source) and optionally write.
export function buildMcaddon(distRoot = DIST, { out, folders, exclude, sevenZip = true, store = true } = {}) {
    const entries = addonEntries(distRoot, { folders, exclude });
    const stats = {};
    const buffer = zip(entries, { sevenZip, store, stats });
    const back = unzip(buffer);
    if (back.length !== entries.length || back.some((e, i) => e.name !== entries[i].name || !e.data.equals(entries[i].data))) {
        throw new Error("mcaddon self-check failed: an entry did not read back identical - nothing written");
    }
    if (out) writeFileSync(out, buffer);
    return { buffer, stats };
}

// ---------------------------------------------------------------------------------------------
// CLI: measure on a real dist.
// ---------------------------------------------------------------------------------------------
async function cli() {
    const arg = (flag) => {
        const i = process.argv.indexOf(flag);
        return i > 0 ? process.argv[i + 1] : undefined;
    };
    const dist = resolve(arg("--dist") ?? DIST);
    const kb = (n) => `${(n / 1024).toFixed(1)}K`;
    const { unused, referenced } = unusedReport(dist);
    console.log(`never-read files in ${dist}: ${unused.length}`);
    for (const u of unused) console.log(`  ${u.path}  ${u.bytes} B - ${u.reason}`);
    if (referenced.length) console.log(`name-matched but referenced by a JSON/script, kept: ${referenced.map((r) => r.path).join(", ")}`);
    const entries = addonEntries(dist);
    const t0 = Date.now();
    const legacy = installZip(entries).length;
    const rows = [["install.mjs writer today (zlib 9)", legacy, Date.now() - t0, ""]];
    const run = (label, opts, list = entries) => {
        const t = Date.now();
        const stats = {};
        const buf = zip(list, { ...opts, stats });
        unzip(buf);
        rows.push([label, buf.length, Date.now() - t, `stored ${stats.stored}, zlib ${stats.zlib}, 7z ${stats.sevenZip}; ${stats.note}`]);
        return buf;
    };
    run("pack_opt, zlib only", { sevenZip: false });
    const best = run("pack_opt + 7-Zip", { sevenZip: !process.argv.includes("--no-7z") });
    const short = addonEntries(dist, { folders: { BP: "BP", RP: "RP" } });
    run('  same, folders "BP/" "RP/" (reference only)', { sevenZip: !process.argv.includes("--no-7z") }, short);
    console.log(`\n${entries.length} files, ${kb(entries.reduce((a, e) => a + e.data.length, 0))} raw`);
    for (const [label, bytes, ms, note] of rows) {
        console.log(`${label.padEnd(46)}${kb(bytes).padStart(10)}${(bytes === legacy ? "" : `${kb(bytes - legacy)}`).padStart(10)}${`${(ms / 1000).toFixed(1)}s`.padStart(8)}  ${note}`);
    }
    const out = arg("--out");
    if (out) {
        if (/SkyGenCreator\.mcaddon$/i.test(out)) throw new Error("--out: install.mjs owns SkyGenCreator.mcaddon - write somewhere else");
        writeFileSync(out, best);
        console.log(`wrote ${out}`);
    }
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) await cli();

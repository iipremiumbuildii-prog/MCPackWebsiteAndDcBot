// .mcaddon packing (tools/build/pack_opt.mjs). The max-compression zip writer is read back by an
// independent minimal reader written HERE (its own end-record/central/local parsing, its own
// CRC-32 table - nothing shared with the writer): every entry byte-identical, in order; incompressible
// and empty entries stored, the rest deflated; the header fields install.mjs's archives already
// import with; never larger than install.mjs's writer (lib_fs zip); reproducible; bad names refused;
// 7-Zip's deflate used only when it inflates back to the source, zlib when 7-Zip is missing. The
// strict self-check reader (unzip) rejects corrupt archives. listUnusedFiles on a fixture dist lists
// docs, tool folders, previews/contact sheets, BP textures and RP scripts, and never lists a file
// that a JSON/script in that dist names (full path, bare name, case-insensitive, folder prefix a
// script builds paths from) or a textures/ui override.
// Not covered: whether Minecraft itself imports the archive (7-Zip and .NET read the real one; a
// phone import is the last word), and the real dist - run node tools/build/pack_opt.mjs for that.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { test, run } from "./lib.mjs";
import { buildMcaddon, find7z, listUnusedFiles, unusedReport, unzip, zip } from "../../tools/build/pack_opt.mjs";
import { zip as installZip } from "../../tools/build/lib_fs.mjs";

// ---- independent minimal reader ----------------------------------------------------------------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
function crc32(buf) {
    let c = 0xffffffff;
    for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function readZip(buf) {
    const e = buf.length - 22; // no archive comment is ever written
    assert.equal(buf.readUInt32LE(e), 0x06054b50, "end record at the very end");
    const count = buf.readUInt16LE(e + 10);
    const cdOff = buf.readUInt32LE(e + 16);
    assert.equal(cdOff + buf.readUInt32LE(e + 12), e, "central directory right before the end record");
    const out = [];
    let at = cdOff;
    for (let i = 0; i < count; i++) {
        assert.equal(buf.readUInt32LE(at), 0x02014b50);
        const nlen = buf.readUInt16LE(at + 28);
        const c = {
            made: buf.readUInt16LE(at + 4), need: buf.readUInt16LE(at + 6), flags: buf.readUInt16LE(at + 8), method: buf.readUInt16LE(at + 10),
            time: buf.readUInt16LE(at + 12), date: buf.readUInt16LE(at + 14), crc: buf.readUInt32LE(at + 16), csize: buf.readUInt32LE(at + 20),
            usize: buf.readUInt32LE(at + 24), extra: buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32), attrs: buf.readUInt32LE(at + 38),
            off: buf.readUInt32LE(at + 42), name: buf.toString("utf8", at + 46, at + 46 + nlen),
        };
        const o = c.off;
        assert.equal(buf.readUInt32LE(o), 0x04034b50, `${c.name}: local header`);
        const local = [buf.readUInt16LE(o + 4), buf.readUInt16LE(o + 6), buf.readUInt16LE(o + 8), buf.readUInt16LE(o + 10), buf.readUInt16LE(o + 12), buf.readUInt32LE(o + 14), buf.readUInt32LE(o + 18), buf.readUInt32LE(o + 22)];
        assert.deepEqual(local, [c.need, c.flags, c.method, c.time, c.date, c.crc, c.csize, c.usize], `${c.name}: local header = central`);
        const lnlen = buf.readUInt16LE(o + 26);
        const lextra = buf.readUInt16LE(o + 28);
        assert.equal(buf.toString("utf8", o + 30, o + 30 + lnlen), c.name);
        const body = buf.subarray(o + 30 + lnlen + lextra, o + 30 + lnlen + lextra + c.csize);
        const data = c.method === 0 ? Buffer.from(body) : c.method === 8 ? inflateRawSync(body) : assert.fail(`${c.name}: method ${c.method}`);
        assert.equal(data.length, c.usize, `${c.name}: size`);
        assert.equal(crc32(data), c.crc, `${c.name}: CRC-32`);
        out.push({ ...c, lextra, end: o + 30 + lnlen + lextra + c.csize, data });
        at += 46 + nlen + c.extra;
    }
    return out;
}

// ---- fixtures ----------------------------------------------------------------------------------
// Incompressible but reproducible bytes (a SHA-256 chain), standing in for PNG/OGG data.
const noise = (n, tag) => Buffer.concat(Array.from({ length: Math.ceil(n / 32) }, (_, i) => createHash("sha256").update(`${tag}:${i}`).digest())).subarray(0, n);
const ENTRIES = [
    ["SkyGenCreator_BP/manifest.json", Buffer.from('{"format_version":2,"header":{"name":"SkyGen","uuid":"a","version":[1,0,0]},"modules":[]}')],
    ["SkyGenCreator_BP/scripts/main.js", Buffer.from('import{world as w}from"@minecraft/server";'.repeat(40))],
    ["SkyGenCreator_RP/empty.json", Buffer.alloc(0)],
    ["SkyGenCreator_RP/models/entity/big.geo.json", Buffer.from('{"origin":[0,0,0],"size":[1,1,1],"uv":{"north":{"uv":[0,0],"uv_size":[1,1]}}},'.repeat(3000))],
    ["SkyGenCreator_RP/sounds/spell.ogg", noise(5000, "ogg")],
    ["SkyGenCreator_RP/texts/café.lang", Buffer.from("item.sg:wand.name=Wand\n".repeat(20))],
    ["SkyGenCreator_RP/textures/blocks/noise.png", noise(3000, "png")],
    ["SkyGenCreator_RP/textures/ui/a_1.png", Buffer.from([1])],
].map(([name, data]) => ({ name, data }));

const TMP = mkdtempSync(join(tmpdir(), "skygen-packtest-"));
function put(root, rel, text) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text);
}
// A dist with real game files, never-read files and name-matched files something references.
const DIST = join(TMP, "dist");
const FILES = {
    "BP/manifest.json": '{"format_version":2,"modules":[{"type":"script","entry":"scripts/main.js"}]}',
    "BP/pack_icon.png": "png",
    "BP/scripts/main.js": 'const g="textures/gallery/"+id;const r=`textures/renders/${k}_x`;const s="Textures/Items/Wand_Preview";',
    "BP/README.md": "# SkyGen",
    "BP/scripts/notes.txt": "todo",
    "BP/scripts/util.ts": "export {}",
    "BP/textures/stray.png": "png",
    "BP/tools/gen.json": '{"out":"textures/blocks/contact_sheet"}',
    "RP/manifest.json": '{"format_version":2}',
    "RP/pack_icon.png": "png",
    "RP/textures/item_texture.json": '{"texture_data":{"sword":{"textures":"textures/items/sword_preview"}}}',
    "RP/textures/items/sword_preview.png": "png",
    "RP/textures/items/wand_preview.png": "png",
    "RP/textures/blocks/contact_sheet.png": "png",
    "RP/textures/blocks/lamp_before.png": "png",
    "RP/textures/blocks/lamp_before.texture_set.json": '{"minecraft:texture_set":{"color":"lamp_before"}}',
    "RP/textures/gallery/shot_preview.png": "png",
    "RP/textures/renders/a_after.png": "png",
    "RP/textures/ui/player_preview_border.png": "png",
    "RP/scripts/helper.js": "export {}",
    "RP/docs/design.md": "design",
    "RP/models/entity/boss.bbmodel": "{}",
    "RP/texts/en_US.lang": "item.sg:wand.name=Wand",
};
for (const [rel, text] of Object.entries(FILES)) put(DIST, rel, text);

// ---- zip writer --------------------------------------------------------------------------------
test("round trip: an independent reader gets every entry back byte-identical, in order, CRC-32 checked", () => {
    const back = readZip(zip(ENTRIES));
    assert.deepEqual(back.map((e) => e.name), ENTRIES.map((e) => e.name));
    back.forEach((e, i) => assert.ok(e.data.equals(ENTRIES[i].data), e.name));
});

test("format: stored when deflate does not help (empty files too), deflated otherwise; the header fields install.mjs's archives import with", () => {
    const buf = zip(ENTRIES);
    const back = readZip(buf);
    const method = Object.fromEntries(back.map((e) => [e.name.split("/").pop(), e.method]));
    assert.deepEqual(method, { "manifest.json": 8, "main.js": 8, "empty.json": 0, "big.geo.json": 8, "spell.ogg": 0, "café.lang": 8, "noise.png": 0, "a_1.png": 0 });
    for (const e of back) {
        assert.equal(e.need, e.method === 8 ? 20 : 10, `${e.name}: version needed`);
        assert.equal(e.made, 20);
        assert.equal(e.flags, 0x0800, `${e.name}: UTF-8 names, no data descriptor, not encrypted`);
        assert.deepEqual([e.time, e.date], [0, 0x21], "fixed 1980-01-01 00:00");
        assert.equal(e.extra + e.lextra, 0, "no extra fields or comments");
        assert.equal(e.attrs, 0);
        if (e.method === 0) assert.equal(e.csize, e.usize);
    }
    // No padding, gaps or overlaps: entries back to back, then the central directory, then the end.
    back.forEach((e, i) => assert.equal(e.off, i ? back[i - 1].end : 0));
    const names = back.reduce((a, e) => a + Buffer.byteLength(e.name), 0);
    assert.equal(buf.length, back.reduce((a, e) => a + e.csize, 0) + 76 * back.length + 2 * names + 22);
});

test("never larger than install.mjs's writer, entry by entry and in total; same bytes every run", () => {
    const stats = {};
    const ours = zip(ENTRIES, { stats });
    const today = installZip(ENTRIES);
    assert.ok(ours.length < today.length, `${ours.length} < ${today.length}`);
    const a = readZip(ours);
    const b = readZip(today);
    a.forEach((e, i) => assert.ok(e.csize <= b[i].csize, `${e.name}: ${e.csize} <= ${b[i].csize}`));
    assert.equal(stats.bytes, ours.length);
    assert.deepEqual([stats.entries, stats.stored, stats.zlib, stats.sevenZip], [8, 4, 4, 0]);
    assert.ok(zip(ENTRIES).equals(ours), "reproducible");
    assert.ok(readZip(zip(ENTRIES, { store: false })).every((e) => e.method === 8), "store: false deflates everything");
});

test("bad entry names are refused (backslash, absolute, '..', empty segment, folder, case-only duplicate)", () => {
    const d = Buffer.from("x");
    for (const name of ["BP\\a.json", "/BP/a.json", "BP/../a.json", "BP//a.json", "BP/", "./a", ""]) {
        assert.throws(() => zip([{ name, data: d }]), /bad entry name/, JSON.stringify(name));
    }
    assert.throws(() => zip([{ name: "BP/A.json", data: d }, { name: "BP/a.json", data: d }]), /duplicate/);
    assert.throws(() => zip([{ name: "BP/a.json", data: "text" }]), /Buffer/);
});

test("the strict self-check reader accepts ours and rejects a flipped byte, a disagreeing local header, a truncated file", () => {
    const buf = zip(ENTRIES);
    const back = unzip(buf);
    assert.deepEqual(back.map((e) => [e.name, e.data.length]), ENTRIES.map((e) => [e.name, e.data.length]));
    const r = readZip(buf);
    const stored = r.find((e) => e.name.endsWith("noise.png"));
    const flip = Buffer.from(buf);
    flip[stored.end - 1] ^= 0xff;
    assert.throws(() => unzip(flip), /CRC-32/);
    const deflated = r.find((e) => e.name.endsWith("big.geo.json"));
    const flip2 = Buffer.from(buf);
    flip2[deflated.end - 40] ^= 0x55;
    assert.throws(() => unzip(flip2));
    const local = Buffer.from(buf);
    local.writeUInt32LE((local.readUInt32LE(deflated.off + 14) ^ 1) >>> 0, deflated.off + 14);
    assert.throws(() => unzip(local), /disagrees/);
    assert.throws(() => unzip(buf.subarray(0, buf.length - 5)), /end-of-central-directory/);
    assert.throws(() => unzip(Buffer.concat([buf.subarray(0, 10), Buffer.alloc(1), buf.subarray(10)])));
});

test("7-Zip's deflate (when installed) is used only after it inflates back to the source; without 7-Zip, zlib", () => {
    const missing = {};
    const fallback = zip(ENTRIES, { sevenZip: join(TMP, "no-such-7z.exe"), stats: missing });
    assert.match(missing.note, /7-Zip failed .* zlib only/);
    assert.ok(fallback.equals(zip(ENTRIES)), "a failed 7-Zip run changes nothing");
    if (!find7z()) return;
    const stats = {};
    const buf = zip(ENTRIES, { sevenZip: true, stats });
    assert.match(stats.note, /^7-Zip deflate for \d+\/8 entries$/);
    const back = readZip(buf);
    back.forEach((e, i) => assert.ok(e.data.equals(ENTRIES[i].data), e.name));
    assert.ok(buf.length <= zip(ENTRIES).length);
});

// ---- dist -> .mcaddon, never-read files --------------------------------------------------------
const UNUSED = [
    ["BP/README.md", "readme/licence/changelog"],
    ["BP/scripts/notes.txt", "document/log"],
    ["BP/scripts/util.ts", "tool/source script (the game runs .js only)"],
    ["BP/textures/stray.png", "texture/sound in the behaviour pack (only pack_icon is read there)"],
    ["BP/tools/gen.json", '"tools/" is not a folder the game loads'],
    ["RP/docs/design.md", "document/log"],
    ["RP/models/entity/boss.bbmodel", "art source / image format the game does not load"],
    ["RP/scripts/helper.js", "script/function/structure in the resource pack (never loaded there)"],
    ["RP/textures/blocks/contact_sheet.png", "preview/contact-sheet style image"],
];

test("listUnusedFiles lists docs, tool folders, art sources, contact sheets, BP textures and RP scripts", () => {
    const list = listUnusedFiles(DIST);
    assert.deepEqual(list.map((u) => [u.path, u.reason]), UNUSED);
    for (const u of list) assert.equal(u.bytes, Buffer.byteLength(FILES[u.path]), u.path);
});

test("listUnusedFiles never lists a file a JSON/script in dist names; a reference from a never-read file does not count", () => {
    const { unused, referenced } = unusedReport(DIST);
    // Path without extension, bare texture_set name, case-insensitive path, folder prefixes built
    // by string concatenation and by a template literal.
    assert.deepEqual(referenced.map((r) => r.path), [
        "RP/textures/blocks/lamp_before.png",
        "RP/textures/gallery/shot_preview.png",
        "RP/textures/items/sword_preview.png",
        "RP/textures/items/wand_preview.png",
        "RP/textures/renders/a_after.png",
    ]);
    // Independent check: no JSON/script that is itself shipped mentions a listed file's name at all.
    const listed = new Set(unused.map((u) => u.path));
    const referrers = Object.entries(FILES).filter(([p]) => /\.(json|js)$/.test(p) && !listed.has(p)).map(([, t]) => t.toLowerCase());
    for (const u of unused) {
        const stem = u.path.split("/").pop().split(".")[0].toLowerCase();
        assert.ok(!referrers.some((t) => t.includes(stem)), `${u.path} is named by a shipped JSON/script`);
    }
    // BP/tools/gen.json names contact_sheet, but it is never read itself.
    assert.ok(listed.has("RP/textures/blocks/contact_sheet.png"));
    assert.ok(!listed.has("RP/textures/ui/player_preview_border.png"), "textures/ui: vanilla UI override, loaded by path");
    assert.ok(!listed.has("BP/pack_icon.png") && !listed.has("RP/pack_icon.png"));
});

test("buildMcaddon: dist -> install.mjs folder names, sorted, self-checked; exclude leaves the listed files out", () => {
    const all = readZip(buildMcaddon(DIST, { sevenZip: false }).buffer);
    const want = Object.keys(FILES).map((p) => p.replace(/^BP\//, "SkyGenCreator_BP/").replace(/^RP\//, "SkyGenCreator_RP/")).sort((a, b) => (a < b ? -1 : 1));
    assert.deepEqual(all.map((e) => e.name), want);
    for (const e of all) assert.equal(e.data.toString(), FILES[e.name.replace(/^SkyGenCreator_(BP|RP)\//, "$1/")], e.name);
    const out = join(TMP, "x.mcaddon");
    const { stats } = buildMcaddon(DIST, { sevenZip: false, out, exclude: listUnusedFiles(DIST).map((u) => u.path) });
    assert.equal(stats.entries, want.length - UNUSED.length);
    const slim = readZip(buildMcaddon(DIST, { sevenZip: false, exclude: UNUSED.map(([p]) => p) }).buffer).map((e) => e.name);
    assert.ok(!slim.includes("SkyGenCreator_RP/textures/blocks/contact_sheet.png") && slim.includes("SkyGenCreator_RP/textures/items/sword_preview.png"));
    assert.throws(() => buildMcaddon(join(TMP, "nowhere"), { sevenZip: false }), /no manifest\.json/);
});

await run();
rmSync(TMP, { recursive: true, force: true });

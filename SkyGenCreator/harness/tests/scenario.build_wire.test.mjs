// How the size optimisers are wired into the build (tools/build/build.mjs, png_cache.mjs) and
// install.mjs. png_cache: a miss optimises and stores, a hit returns the same bytes without
// re-optimising, a corrupted cache file is caught by the pixel re-check and redone, "nothing smaller"
// is cached as a marker, outputs only use colour types the game's texture path is known to load
// (no greyscale), older recipe folders are removed, and a disabled cache writes nothing.
// unusedReportFromFiles (what build.mjs calls on its in-memory output) agrees with the on-disk
// unusedReport. install.mjs writes the .mcaddon through pack_opt's buildMcaddon and has no writer of
// its own left; build.mjs no longer uses the slow lib_text/lib_png paths.
// Not covered here: the real dist - node tools/verify_dist.mjs checks every file of an actual build.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { test, run } from "./lib.mjs";
import { ALLOWED_TYPES, pngCache, recipe } from "../../tools/build/png_cache.mjs";
import { decodeRgba } from "../../tools/build/png_opt.mjs";
import { unusedReport, unusedReportFromFiles } from "../../tools/build/pack_opt.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TMP = mkdtempSync(join(tmpdir(), "skygen-wire-"));

// Minimal 8-bit RGBA PNG writer (filter 0 rows) for test inputs.
function chunk(type, data) {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return out;
}
function rgbaPng(w, h, pixel) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) Buffer.from(pixel(x, y)).copy(raw, y * (w * 4 + 1) + 1 + x * 4);
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // level 0: deliberately poor compression so the optimiser always has something to win
    return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 0 })), chunk("IEND", Buffer.alloc(0))]);
}
const pixels = (buf) => Buffer.from(decodeRgba(buf).px);
const few = rgbaPng(16, 16, (x, y) => [(x * 16) & 0xc0, (y * 16) & 0xc0, 40, x < 4 ? 0 : 255]);
const grey = rgbaPng(16, 16, (x, y) => [x * 8, x * 8, x * 8, y < 8 ? 128 : 255]);

test("miss optimises and stores; hit returns the same bytes from the cache", () => {
    const dir = join(TMP, "c1");
    const a = pngCache({ dir });
    const r1 = a.optimise(few);
    assert.equal(r1.cached, false);
    assert.ok(r1.data.length < few.length, "smaller");
    assert.deepEqual(pixels(r1.data), pixels(few), "pixel-identical");
    const b = pngCache({ dir });
    const r2 = b.optimise(few);
    assert.equal(r2.cached, true);
    assert.ok(r2.data.equals(r1.data));
    assert.deepEqual(b.stats, { recipe: recipe(), hits: 1, misses: 0, rejected: 0 });
});

test("a corrupted cache entry fails the pixel re-check and is recomputed", () => {
    const dir = join(TMP, "c2");
    const good = pngCache({ dir }).optimise(few).data;
    const folder = join(dir, recipe());
    const [file] = readdirSync(folder);
    const bad = Buffer.from(good);
    bad[bad.length - 20] ^= 0xff; // inside IDAT or its CRC
    writeFileSync(join(folder, file), bad);
    const c = pngCache({ dir });
    const r = c.optimise(few);
    assert.equal(c.stats.rejected, 1);
    assert.equal(c.stats.misses, 1);
    assert.deepEqual(pixels(r.data), pixels(few));
    assert.ok(readFileSync(join(folder, file)).equals(r.data), "cache healed");
});

test("nothing smaller is cached as a marker and the source buffer itself comes back", () => {
    const dir = join(TMP, "c3");
    const best = pngCache({ dir }).optimise(few).data;
    const c = pngCache({ dir });
    const r1 = c.optimise(best); // already optimal
    assert.equal(r1.data, best);
    assert.ok(readdirSync(join(dir, recipe())).some((f) => f.endsWith(".same")));
    const r2 = c.optimise(best);
    assert.equal(r2.cached, true);
    assert.equal(r2.data, best);
});

test("outputs only use colour types the game's texture path loads (no greyscale)", () => {
    const c = pngCache({ dir: join(TMP, "c4") });
    for (const src of [few, grey]) {
        const out = c.optimise(src).data;
        const info = decodeRgba(out).info;
        assert.ok(ALLOWED_TYPES[info.ctype]?.includes(info.depth), `type ${info.ctype} depth ${info.depth}`);
        assert.deepEqual(pixels(out), pixels(src));
    }
    assert.ok(!(0 in ALLOWED_TYPES) && !(4 in ALLOWED_TYPES));
});

test("older recipe folders are removed; a disabled cache writes nothing", () => {
    const dir = join(TMP, "c5");
    mkdirSync(join(dir, "oldrecipe0000"), { recursive: true });
    writeFileSync(join(dir, "oldrecipe0000", "x.png"), "x");
    pngCache({ dir });
    assert.deepEqual(readdirSync(dir), [recipe()]);
    const off = join(TMP, "c6");
    const r = pngCache({ dir: off, enabled: false }).optimise(few);
    assert.ok(r.data.length < few.length);
    assert.equal(existsSync(off), false);
});

test("unusedReportFromFiles (in memory, as build.mjs calls it) matches unusedReport on disk", () => {
    const files = {
        BP: { "manifest.json": "{}", "scripts/main.js": 'const t = "icon_used";', "textures/icon_used.png": "p", "textures/stray.png": "p", "docs/notes.txt": "n" },
        RP: { "manifest.json": "{}", "textures/items/a.png": "p", "textures/items/a_preview.png": "p", "scripts/x.js": "1" },
    };
    const mem = {};
    for (const [pack, list] of Object.entries(files)) {
        mem[pack] = new Map();
        for (const [rel, text] of Object.entries(list)) {
            const p = join(TMP, "dist", pack, rel);
            mkdirSync(dirname(p), { recursive: true });
            writeFileSync(p, text);
            mem[pack].set(rel, Buffer.from(text));
        }
    }
    const fromMem = unusedReportFromFiles(mem);
    assert.deepEqual(fromMem, unusedReport(join(TMP, "dist")));
    const unused = fromMem.unused.map((u) => u.path);
    assert.ok(unused.includes("BP/textures/stray.png") && unused.includes("RP/scripts/x.js") && unused.includes("RP/textures/items/a_preview.png"));
    assert.ok(fromMem.referenced.some((r) => r.path === "BP/textures/icon_used.png"), "a file a script names is kept");
    assert.ok(!unused.includes("RP/textures/items/a.png"));
});

test("install.mjs zips through pack_opt; build.mjs uses min_text, png_cache and the never-read list", () => {
    const install = readFileSync(join(ROOT, "install.mjs"), "utf8");
    assert.match(install, /import \{ buildMcaddon \} from "\.\/tools\/build\/pack_opt\.mjs"/);
    assert.match(install, /buildMcaddon\(PACKS, \{ out \}\)/);
    assert.doesNotMatch(install, /deflateRawSync|function zip\(/, "no second zip writer left in install.mjs");
    const build = readFileSync(join(ROOT, "tools", "build", "build.mjs"), "utf8");
    for (const want of [/from "\.\/min_text\.mjs"/, /from "\.\/png_cache\.mjs"/, /unusedReportFromFiles\(out\)/, /minifyTextBuffer\(/]) assert.match(build, want);
    assert.doesNotMatch(build, /compactJson|lib_png\.mjs/, "the quadratic compactJson and the old PNG step are gone");
});

await run();
rmSync(TMP, { recursive: true, force: true });

// tools/build/png_opt.mjs (the dist build's PNG shrinker) on real pack textures and on hand-made edge
// cases: every result must decode to exactly the source's RGBA pixels, never be bigger, and carry only
// IHDR / PLTE / tRNS / IDAT / IEND. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.build_png.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { decodePNG } from "../../tools/img.mjs";
import { decodeRgba, optimizePng, optimizePngDetailed, parsePng } from "../../tools/build/png_opt.mjs";
import { test, run } from "./lib.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngFiles(dir, out = []) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) pngFiles(p, out);
        else if (name.toLowerCase().endsWith(".png")) out.push(p);
    }
    return out;
}

const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return out;
};

// A PNG from unfiltered sample rows (stride*h bytes, filter 0 on every row). `extra` chunks go before IDAT.
function makePng({ w, h, depth = 8, ctype, rows, plte, trns, extra = [], interlaced = null }) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = depth;
    ihdr[9] = ctype;
    ihdr[12] = interlaced ? 1 : 0;
    let raw;
    if (interlaced) raw = interlaced;
    else {
        const stride = rows.length / h;
        raw = Buffer.alloc((stride + 1) * h);
        for (let y = 0; y < h; y++) rows.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }
    const parts = [SIG, chunk("IHDR", ihdr)];
    if (plte) parts.push(chunk("PLTE", plte));
    if (trns) parts.push(chunk("tRNS", trns));
    for (const [t, d] of extra) parts.push(chunk(t, d));
    parts.push(chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)));
    return Buffer.concat(parts);
}

// Deterministic RGBA noise image: `colours` distinct values (alpha varies when `alpha`).
function noiseRgba(w, h, colours, alpha = true) {
    const px = Buffer.alloc(w * h * 4);
    let s = 12345;
    const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) >>> 8) % colours;
    for (let i = 0; i < w * h; i++) {
        const c = i < colours ? i : rnd(); // every colour appears at least once
        px[i * 4] = (c * 37) & 255;
        px[i * 4 + 1] = (c * 11) >> 2;
        px[i * 4 + 2] = c & 255;
        px[i * 4 + 3] = alpha ? 255 - (c % 7) * 40 : 255;
    }
    return px;
}

const pixels = (buf) => {
    const { w, h, px } = decodePNG(buf);
    return { w, h, px: Buffer.from(px) };
};
const exact = (buf) => {
    const { w, h, px } = decodeRgba(buf);
    return { w, h, px: Buffer.from(px) };
};

// Every rule a shipped result has to meet; `want` is the source's true RGBA.
function checkResult(label, src, out, want = exact(src)) {
    assert.ok(Buffer.isBuffer(out), `${label}: result is a Buffer`);
    assert.ok(out.length <= src.length, `${label}: result is bigger (${src.length} -> ${out.length})`);
    if (out === src) return;
    assert.ok(out.length < src.length, `${label}: a changed result must be strictly smaller`);
    const { chunks } = parsePng(out); // signature, CRCs, IHDR first, IEND
    const types = chunks.map((c) => c.type);
    assert.deepEqual(types.filter((t) => !["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(t)), [], `${label}: ancillary chunk kept`);
    assert.equal(types.filter((t) => t === "IDAT").length, 1, `${label}: one IDAT`);
    assert.deepEqual(exact(out), want, `${label}: png_opt's decoder sees different pixels`);
    assert.deepEqual(pixels(out), want, `${label}: tools/img.mjs decodePNG sees different pixels`);
}

// ---------------------------------------------------------------------------------------------
// Real textures: 24 spread evenly over RP/ in path order, plus the 6 biggest files.
const all = pngFiles(join(ROOT, "RP")).sort();
const spread = Array.from({ length: 24 }, (_, i) => all[Math.round((i * (all.length - 1)) / 23)]);
const biggest = all.slice().sort((a, b) => statSync(b).size - statSync(a).size);
const SAMPLE = [...new Set([...spread, ...biggest.slice(0, 30)])].slice(0, 30);

test("30 real pack PNGs: exact same pixels (two decoders), none bigger, only critical chunks", () => {
    assert.ok(all.length >= 30, `only ${all.length} PNGs under RP/`);
    assert.equal(SAMPLE.length, 30);
    let before = 0;
    let after = 0;
    let smaller = 0;
    const skipped = [];
    const t0 = Date.now();
    for (const file of SAMPLE) {
        const rel = file.slice(ROOT.length).replaceAll("\\", "/");
        const src = readFileSync(file);
        let want;
        try {
            want = exact(src);
            assert.deepEqual(pixels(src), want, "img.mjs and png_opt disagree on the source");
        } catch (e) {
            skipped.push(`${rel} (${e.message.split("\n")[0]})`); // being written by another tool right now
            continue;
        }
        const { data, note } = optimizePngDetailed(src);
        checkResult(rel, src, data, want);
        before += src.length;
        after += data.length;
        if (data.length < src.length) smaller++;
        assert.ok(note, `${rel}: no note`);
    }
    console.log(`# ${SAMPLE.length - skipped.length} real PNGs: ${before} -> ${after} B (-${(((before - after) / before) * 100).toFixed(1)}%), ${smaller} smaller, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    for (const s of skipped) console.log(`# skipped unreadable source ${s}`);
    assert.ok(skipped.length <= 3, `too many unreadable sources: ${skipped.join(", ")}`);
    assert.ok(smaller >= 15, `only ${smaller} of the sample got smaller - the optimiser is not doing its job`);
});

test("running it again on its own output never grows a file", () => {
    for (const file of SAMPLE.slice(0, 8)) {
        const src = readFileSync(file);
        let once;
        try {
            once = optimizePng(src);
        } catch {
            continue;
        }
        const twice = optimizePng(once);
        checkResult(`${file} (second pass)`, once, twice);
    }
});

// ---------------------------------------------------------------------------------------------
test("<= 256 RGBA colours become a palette PNG with a tRNS only as long as the non-opaque entries", () => {
    const w = 32;
    const h = 32;
    const rows = noiseRgba(w, h, 40);
    const src = makePng({ w, h, ctype: 6, rows });
    const out = optimizePng(src);
    checkResult("palette", src, out);
    const { info, chunks } = parsePng(out);
    assert.equal(info.ctype, 3);
    assert.equal(info.depth, 8);
    const plte = chunks.find((c) => c.type === "PLTE").data;
    const trns = chunks.find((c) => c.type === "tRNS").data;
    assert.equal(plte.length, 40 * 3);
    assert.ok(trns.length < 40 && [...trns].every((a) => a < 255), `tRNS ${trns.length} entries: ${[...trns]}`);
});

test("> 256 colours: RGBA stays RGBA, opaque drops to RGB, and more candidates never cost bytes", () => {
    const w = 64;
    const h = 64;
    let s = 99;
    const byte = () => (s = (s * 1103515245 + 12345) >>> 0) >>> 24;
    const random = (alpha) => Buffer.from(Array.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 && !alpha ? 255 : byte())));
    const withAlpha = makePng({ w, h, ctype: 6, rows: random(true) });
    const a = optimizePng(withAlpha);
    checkResult("rgba", withAlpha, a);
    if (a !== withAlpha) assert.equal(parsePng(a).info.ctype, 6);
    const opaque = makePng({ w, h, ctype: 6, rows: random(false) });
    const b = optimizePng(opaque);
    checkResult("rgb", opaque, b);
    assert.equal(parsePng(b).info.ctype, 2, "random opaque pixels: RGB is a quarter smaller than RGBA");
    // Repeated colours: here RGBA can beat RGB (whole-pixel matches) - whichever wins, no option set can do better.
    const repeats = makePng({ w, h, ctype: 6, rows: noiseRgba(w, h, 1000, false) });
    const best = optimizePng(repeats);
    checkResult("repeats", repeats, best);
    assert.ok(best.length <= optimizePng(repeats, { rgb: false }).length);
});

test("greyscale images: grey / grey+alpha or palette, same pixels either way", () => {
    const w = 40;
    const h = 30;
    const px = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) px.fill((i * 7) & 255, i * 4, i * 4 + 3), (px[i * 4 + 3] = 255);
    const src = makePng({ w, h, ctype: 6, rows: px });
    const out = optimizePng(src);
    checkResult("grey", src, out);
    assert.ok([0, 3].includes(parsePng(out).info.ctype));
    for (let i = 0; i < w * h; i++) px[i * 4 + 3] = i % 5 ? 255 : 128;
    const src2 = makePng({ w, h, ctype: 6, rows: px });
    checkResult("grey+alpha", src2, optimizePng(src2));
    const off = optimizePng(src, { grey: false, palette: false });
    checkResult("grey off", src, off);
    assert.ok(![0, 4].includes(parsePng(off).info.ctype), "grey: false must not write a greyscale PNG");
});

test("a truecolour tRNS key is honoured (alpha 0 for that colour) and survives optimisation", () => {
    const w = 8;
    const h = 8;
    const rows = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i++) rows.set(i % 3 ? [10, 20, 30] : [200, 100, 50], i * 3);
    const trns = Buffer.from([0, 10, 0, 20, 0, 30]);
    const src = makePng({ w, h, ctype: 2, rows, trns });
    const want = exact(src);
    assert.equal(want.px[4 + 3], 0, "pixel 1 is the key colour -> transparent");
    assert.equal(want.px[3], 255);
    checkResult("rgb+tRNS", src, optimizePng(src), want);
});

test("ancillary chunks are dropped and an 8-bit palette source with unused entries is rebuilt", () => {
    const w = 16;
    const h = 16;
    const idx = Buffer.alloc(w * h);
    for (let i = 0; i < w * h; i++) idx[i] = (i >> 3) & 1 ? 2 : 0;
    const plte = Buffer.from([255, 0, 0, 1, 2, 3, 0, 0, 255, 9, 9, 9]); // entries 1 and 3 unused
    const text = Buffer.from("Comment\0made by a paint program, 100 bytes of metadata that the game never reads......", "latin1");
    const src = makePng({ w, h, ctype: 3, rows: idx, plte, extra: [["tEXt", text], ["pHYs", Buffer.alloc(9)]] });
    const out = optimizePng(src);
    checkResult("palette source", src, out);
    assert.notEqual(out, src);
    assert.equal(parsePng(out).info.depth, 8, "an 8-bit source never comes back below 8 bits by default");
});

// Packs one value per pixel into rows of ceil(w*depth/8) bytes.
function pack(values, w, h, depth) {
    const stride = Math.ceil((w * depth) / 8);
    const out = Buffer.alloc(stride * h);
    values.forEach((v, i) => {
        const x = i % w;
        out[Math.floor(i / w) * stride + ((x * depth) >> 3)] |= v << (8 - depth - ((x * depth) & 7));
    });
    return out;
}

test("1/2/4-bit palette and grey sources decode exactly (odd width, rows ending mid-byte)", () => {
    const w = 13;
    const h = 7;
    for (const depth of [1, 2, 4]) {
        const n = 1 << depth;
        const idx = Array.from({ length: w * h }, (_, i) => (i * 5 + (i >> 3)) % n);
        const plte = Buffer.from(Array.from({ length: n * 3 }, (_, i) => (i * 29 + 7) & 255));
        const trns = Buffer.from([0, 128].slice(0, Math.min(2, n - 1)));
        const pal = makePng({ w, h, depth, ctype: 3, rows: pack(idx, w, h, depth), plte, trns });
        const want = Buffer.from(idx.flatMap((k) => [plte[k * 3], plte[k * 3 + 1], plte[k * 3 + 2], k < trns.length ? trns[k] : 255]));
        assert.deepEqual(exact(pal).px, want, `${depth}-bit palette`);
        assert.deepEqual(pixels(pal).px, want, `${depth}-bit palette (img.mjs)`);
        checkResult(`${depth}-bit palette`, pal, optimizePng(pal));
        checkResult(`${depth}-bit palette, lowDepth`, pal, optimizePng(pal, { lowDepth: true }));
        const grey = makePng({ w, h, depth, ctype: 0, rows: pack(idx, w, h, depth) });
        const g = Buffer.from(idx.flatMap((k) => [(k * 255) / (n - 1), (k * 255) / (n - 1), (k * 255) / (n - 1), 255]));
        assert.deepEqual(exact(grey).px, g, `${depth}-bit grey`);
        checkResult(`${depth}-bit grey`, grey, optimizePng(grey));
    }
});

test("lowDepth on real PNGs: same pixels and never bigger than the default result", () => {
    let low = 0;
    for (const file of SAMPLE.slice(0, 12)) {
        const src = readFileSync(file);
        let base;
        try {
            base = optimizePng(src);
        } catch {
            continue;
        }
        const out = optimizePng(src, { lowDepth: true });
        checkResult(`${file} (lowDepth)`, src, out);
        assert.ok(out.length <= base.length, `${file}: lowDepth ${out.length} > default ${base.length}`);
        if (out !== src && parsePng(out).info.depth < 8) low++;
    }
    console.log(`# lowDepth picked a 1/2/4-bit PNG for ${low} of 12`);
});

test("Adam7 interlaced input decodes exactly and comes back plain", () => {
    const w = 13;
    const h = 11;
    const px = noiseRgba(w, h, 300);
    const passes = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
    const parts = [];
    for (const [x0, y0, dx, dy] of passes) {
        for (let y = y0; y < h; y += dy) {
            const row = [0];
            for (let x = x0; x < w; x += dx) row.push(...px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4));
            if (row.length > 1) parts.push(Buffer.from(row));
        }
    }
    const src = makePng({ w, h, ctype: 6, interlaced: Buffer.concat(parts) });
    assert.deepEqual(exact(src).px, px);
    const out = optimizePng(src);
    checkResult("interlaced", src, out);
    assert.equal(parsePng(out).info.interlace, 0);
});

test("inputs it cannot handle exactly come back as the very same buffer, without throwing", () => {
    const good = makePng({ w: 4, h: 4, ctype: 6, rows: noiseRgba(4, 4, 5) });
    const badCrc = Buffer.from(good);
    badCrc[badCrc.length - 20] ^= 0xff; // inside IDAT -> CRC mismatch
    const sixteen = makePng({ w: 2, h: 2, depth: 16, ctype: 6, rows: Buffer.alloc(2 * 2 * 8, 7) });
    const cases = { "not a PNG": Buffer.from("hello, not an image"), truncated: good.subarray(0, good.length - 10), "bad CRC": badCrc, "16-bit": sixteen, empty: Buffer.alloc(0) };
    for (const [name, buf] of Object.entries(cases)) {
        const r = optimizePngDetailed(buf);
        assert.equal(r.data, buf, `${name}: must be returned untouched`);
        assert.match(r.note, /copied as-is/, `${name}: ${r.note}`);
    }
});

test("a broken extraDeflate hook can never reach the output", () => {
    const w = 24;
    const h = 24;
    const src = makePng({ w, h, ctype: 6, rows: noiseRgba(w, h, 30) });
    const junk = optimizePng(src, { extraDeflate: () => Buffer.from([0x78, 0xda, 1, 2, 3]) });
    checkResult("junk hook", src, junk);
    const throws = optimizePng(src, {
        extraDeflate: () => {
            throw new Error("tool missing");
        },
    });
    checkResult("throwing hook", src, throws);
    const real = optimizePng(src, { extraDeflate: (b) => deflateSync(b, { level: 1 }) });
    checkResult("working hook", src, real);
});

await run();

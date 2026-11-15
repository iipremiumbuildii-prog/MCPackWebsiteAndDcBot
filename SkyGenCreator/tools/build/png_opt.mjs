// tools/build/png_opt.mjs - lossless PNG shrinker for the dist build: pixel-identical, never bigger.
//
//   import { optimizePng, optimizePngDetailed } from "./png_opt.mjs";
//   const smaller = optimizePng(buf);                   // Buffer (the input itself if nothing smaller verified)
//   const { data, note } = optimizePngDetailed(buf);    // same, plus what was done (build report shape)
//
// Per image it builds candidates and keeps the smallest one that decodes to exactly the same RGBA:
//   - colour type: palette (type 3, PLTE + tRNS) when there are <= 256 distinct RGBA values; grey (0) or
//     grey+alpha (4) when every pixel has r = g = b; RGB (2) when every pixel is opaque; RGBA (6) always.
//     Bit depth 8. With { lowDepth: true } also 1/2/4-bit palette and grey.
//   - palette order: non-opaque colours first (shortest tRNS), then by frequency / first use / value /
//     brightness.
//   - scanline filters: the five fixed filters and per-row minimum sum of |bytes|. { greedy: true } adds,
//     for images up to 32 KB of samples, a per-row pick scored by deflating the row after the last 16 KB
//     chosen (off by default: on the pack's 746 PNGs it saved 0.1 KB for about 60 s more).
//   - deflate: zlib level 9, memLevel 9, strategies default / filtered / RLE / Huffman-only. Variants over
//     64 KB of samples are screened with one deflate per filter first; only the best `finalists` (3) get
//     the full search. { extraDeflate: fn } (filtered bytes -> zlib stream) is also tried on the best one.
//   - chunks: IHDR, PLTE, tRNS, one IDAT, IEND. Text, time, gamma, colour profile etc. are dropped.
// Every candidate is decoded again, by this file's own decoder AND by tools/img.mjs decodePNG (the one
// verify_dist uses), and both must give the original's exact RGBA bytes, or the next smaller candidate is
// tried. Inputs not handled exactly (16-bit samples, animated PNG, bad CRC, broken data) come back unchanged.
//
// Why lowDepth is off by default: the game install ships 8-bit palette PNGs through the normal texture
// path (skin_packs/vanilla, renderer/caustics.png); 1/2/4-bit ones only appear under gui/dist (the HTML UI).
import { constants, crc32, deflateSync, inflateSync } from "node:zlib";
import { decodePNG } from "../img.mjs";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
const STRATEGIES = [constants.Z_DEFAULT_STRATEGY, constants.Z_FILTERED, constants.Z_RLE, constants.Z_HUFFMAN_ONLY];
const GREEDY_CONTEXT = 16384; // bytes of already-chosen filtered data the greedy filter pick deflates with
const GREEDY_MAX = 1 << 15; // no greedy pass above this many raw bytes (seconds per big image, no gain seen)
const FULL_BELOW = 1 << 16; // variants up to this many raw bytes always get the full search

export const DEFAULTS = Object.freeze({ palette: true, grey: true, rgb: true, lowDepth: false, greedy: false, finalists: 3, extraDeflate: null });

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

// Chunks of a PNG, strictly: signature, IHDR first, CRCs checked, IEND present, known colour type/depth.
export function parsePng(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error("not a PNG");
    const chunks = [];
    let at = 8;
    let ended = false;
    while (at + 12 <= buf.length) {
        const len = buf.readUInt32BE(at);
        if (at + 12 + len > buf.length) throw new Error("truncated chunk");
        const type = buf.toString("latin1", at + 4, at + 8);
        const data = buf.subarray(at + 8, at + 8 + len);
        if ((crc32(buf.subarray(at + 4, at + 8 + len)) >>> 0) !== buf.readUInt32BE(at + 8 + len)) throw new Error(`bad CRC in ${type}`);
        chunks.push({ type, data });
        at += 12 + len;
        if (type === "IEND") {
            ended = true;
            break;
        }
    }
    if (!ended) throw new Error("no IEND");
    const ihdr = chunks[0]?.type === "IHDR" ? chunks[0].data : null;
    if (!ihdr || ihdr.length !== 13) throw new Error("bad IHDR");
    const info = { w: ihdr.readUInt32BE(0), h: ihdr.readUInt32BE(4), depth: ihdr[8], ctype: ihdr[9], interlace: ihdr[12] };
    if (!info.w || !info.h) throw new Error("empty image");
    if (!DEPTHS[info.ctype]?.includes(info.depth)) throw new Error(`colour type ${info.ctype} / depth ${info.depth}`);
    if (ihdr[10] !== 0 || ihdr[11] !== 0 || info.interlace > 1) throw new Error("unknown compression/filter/interlace method");
    if (!chunks.some((c) => c.type === "IDAT")) throw new Error("no IDAT");
    return { chunks, info };
}

function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// Undo the filters of `ph` rows of `stride` bytes starting at raw[pos].
function unfilter(raw, pos, stride, ph, bpp) {
    const rows = Buffer.alloc(stride * ph);
    for (let y = 0; y < ph; y++) {
        const f = raw[pos + y * (stride + 1)];
        if (f > 4) throw new Error(`bad filter type ${f}`);
        const src = pos + y * (stride + 1) + 1;
        const cur = y * stride;
        const prev = cur - stride;
        for (let i = 0; i < stride; i++) {
            const a = i >= bpp ? rows[cur + i - bpp] : 0;
            const b = y ? rows[prev + i] : 0;
            const c = y && i >= bpp ? rows[prev + i - bpp] : 0;
            let v = raw[src + i];
            if (f === 1) v += a;
            else if (f === 2) v += b;
            else if (f === 3) v += (a + b) >> 1;
            else if (f === 4) v += paeth(a, b, c);
            rows[cur + i] = v & 0xff;
        }
    }
    return rows;
}

// Exact RGBA decode of any PNG with <= 8-bit samples, plain or Adam7, tRNS honoured for every colour type.
// -> { w, h, px: Uint8Array (w*h*4), info, chunks }. Throws on anything it cannot decode exactly.
export function decodeRgba(buf) {
    const { chunks, info } = parsePng(buf);
    const { w, h, depth, ctype, interlace } = info;
    if (depth === 16) throw new Error("16-bit samples");
    if (chunks.some((c) => c.type === "acTL")) throw new Error("animated PNG");
    const plte = chunks.find((c) => c.type === "PLTE")?.data;
    const trns = chunks.find((c) => c.type === "tRNS")?.data;
    if (ctype === 3 && (!plte || !plte.length || plte.length % 3 || plte.length / 3 > 1 << depth)) throw new Error("bad PLTE");
    if (trns && ((ctype === 0 && trns.length !== 2) || (ctype === 2 && trns.length !== 6) || ctype === 4 || ctype === 6)) throw new Error("bad tRNS");
    if (trns && ctype === 3 && trns.length > plte.length / 3) throw new Error("tRNS longer than PLTE");
    const ch = CHANNELS[ctype];
    const bpp = Math.max(1, (ch * depth) >> 3);
    const max = (1 << depth) - 1;
    const scale = 255 / max; // 1, 17, 85 or 255: exact integers
    const key = trns && ctype === 0 ? [trns.readUInt16BE(0)] : trns && ctype === 2 ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)] : null;
    const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)));
    const px = new Uint8Array(w * h * 4);
    let pos = 0;
    for (const [x0, y0, dx, dy] of interlace ? ADAM7 : [[0, 0, 1, 1]]) {
        const pw = Math.ceil((w - x0) / dx);
        const ph = Math.ceil((h - y0) / dy);
        if (pw <= 0 || ph <= 0) continue;
        const stride = Math.ceil((pw * ch * depth) / 8);
        if (pos + (stride + 1) * ph > raw.length) throw new Error("short image data");
        const rows = unfilter(raw, pos, stride, ph, bpp);
        pos += (stride + 1) * ph;
        const sample = (row, k) => (depth === 8 ? rows[row + k] : (rows[row + ((k * depth) >> 3)] >> (8 - depth - ((k * depth) & 7))) & max);
        for (let py = 0; py < ph; py++) {
            const row = py * stride;
            for (let qx = 0; qx < pw; qx++) {
                const o = ((y0 + py * dy) * w + x0 + qx * dx) * 4;
                if (ctype === 3) {
                    const i = sample(row, qx);
                    if (i * 3 >= plte.length) throw new Error("palette index out of range");
                    px[o] = plte[i * 3];
                    px[o + 1] = plte[i * 3 + 1];
                    px[o + 2] = plte[i * 3 + 2];
                    px[o + 3] = trns && i < trns.length ? trns[i] : 255;
                } else if (ctype === 0) {
                    const v = sample(row, qx);
                    px[o] = px[o + 1] = px[o + 2] = v * scale;
                    px[o + 3] = key && v === key[0] ? 0 : 255;
                } else if (ctype === 4) {
                    px[o] = px[o + 1] = px[o + 2] = sample(row, qx * 2);
                    px[o + 3] = sample(row, qx * 2 + 1);
                } else {
                    const r = sample(row, qx * ch);
                    const g = sample(row, qx * ch + 1);
                    const b = sample(row, qx * ch + 2);
                    px[o] = r;
                    px[o + 1] = g;
                    px[o + 2] = b;
                    px[o + 3] = ctype === 6 ? sample(row, qx * 4 + 3) : key && r === key[0] && g === key[1] && b === key[2] ? 0 : 255;
                }
            }
        }
    }
    return { w, h, px, info, chunks };
}

// ---------------------------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------------------------

function pngChunk(type, data) {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return out;
}

function assemble({ w, h, depth, ctype, plte, trns }, idat) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = depth;
    ihdr[9] = ctype;
    const parts = [SIG, pngChunk("IHDR", ihdr)];
    if (plte) parts.push(pngChunk("PLTE", plte));
    if (trns) parts.push(pngChunk("tRNS", trns));
    parts.push(pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0)));
    return Buffer.concat(parts);
}

// Unfiltered sample rows (stride*h) for 8-bit channels picked from RGBA (e.g. [0,1,2] = RGB, [0,3] = grey+alpha).
function channelRows(px, n, pick) {
    const out = Buffer.alloc(n * pick.length);
    for (let i = 0, o = 0; i < n; i++) for (const c of pick) out[o++] = px[i * 4 + c];
    return out;
}

// Packs one value (< 2^depth) per pixel into rows of ceil(w*depth/8) bytes.
function packRows(values, w, h, depth) {
    if (depth === 8) return Buffer.from(values.buffer, values.byteOffset, values.length);
    const stride = Math.ceil((w * depth) / 8);
    const out = Buffer.alloc(stride * h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const bit = x * depth;
            out[y * stride + (bit >> 3)] |= values[y * w + x] << (8 - depth - (bit & 7));
        }
    }
    return out;
}

// Five fixed-filter streams (filter byte + stride bytes per row) of the same rows.
function fixedStreams(rows, stride, h, bpp) {
    const out = [];
    for (let f = 0; f < 5; f++) {
        const s = Buffer.alloc((stride + 1) * h);
        for (let y = 0; y < h; y++) {
            const o = y * (stride + 1);
            const cur = y * stride;
            const prev = cur - stride;
            s[o] = f;
            for (let i = 0; i < stride; i++) {
                const x = rows[cur + i];
                const a = i >= bpp ? rows[cur + i - bpp] : 0;
                const b = y ? rows[prev + i] : 0;
                const c = y && i >= bpp ? rows[prev + i - bpp] : 0;
                s[o + 1 + i] = (f === 0 ? x : f === 1 ? x - a : f === 2 ? x - b : f === 3 ? x - ((a + b) >> 1) : x - paeth(a, b, c)) & 0xff;
            }
        }
        out.push(s);
    }
    return out;
}

// Per row, the fixed filter with the smallest sum of |signed bytes| (the libpng heuristic).
function minSumStream(fixed, stride, h) {
    const out = Buffer.alloc((stride + 1) * h);
    for (let y = 0; y < h; y++) {
        const o = y * (stride + 1);
        let best = 0;
        let bestScore = Infinity;
        for (let f = 0; f < 5; f++) {
            let score = 0;
            for (let i = o + 1; i < o + 1 + stride; i++) score += fixed[f][i] < 128 ? fixed[f][i] : 256 - fixed[f][i];
            if (score < bestScore) (bestScore = score), (best = f);
        }
        fixed[best].copy(out, o, o, o + stride + 1);
    }
    return out;
}

// Per row, the fixed filter whose row deflates smallest after the last GREEDY_CONTEXT bytes chosen so far.
function greedyStream(fixed, stride, h) {
    const n = stride + 1;
    const out = Buffer.alloc(n * h);
    const scratch = Buffer.alloc(Math.min(GREEDY_CONTEXT, n * h) + n);
    for (let y = 0; y < h; y++) {
        const o = y * n;
        const from = Math.max(0, o - GREEDY_CONTEXT);
        out.copy(scratch, 0, from, o);
        let best = 0;
        let bestLen = Infinity;
        for (let f = 0; f < 5; f++) {
            fixed[f].copy(scratch, o - from, o, o + n);
            const len = deflateSync(scratch.subarray(0, o - from + n), { level: 9, memLevel: 9 }).length;
            if (len < bestLen) (bestLen = len), (best = f);
        }
        fixed[best].copy(out, o, o, o + n);
    }
    return out;
}

function smallestDeflate(stream) {
    let best = null;
    for (const strategy of STRATEGIES) {
        const d = deflateSync(stream, { level: 9, memLevel: 9, windowBits: 15, strategy });
        if (!best || d.length < best.length) best = d;
    }
    return best;
}

// ---------------------------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------------------------

const colourKey = (px, i) => ((px[i] << 24) | (px[i + 1] << 16) | (px[i + 2] << 8) | px[i + 3]) >>> 0;

// Raw (unfiltered) image variants: { label, w, h, depth, ctype, plte?, trns?, rows, stride, bpp }.
function variants({ w, h, px }, o) {
    const n = w * h;
    const out = [];
    const add = (label, depth, ctype, rows, extra = {}) => {
        const stride = Math.ceil((w * CHANNELS[ctype] * depth) / 8);
        out.push({ label, w, h, depth, ctype, rows, stride, bpp: Math.max(1, (CHANNELS[ctype] * depth) >> 3), ...extra });
    };
    let opaque = true;
    let grey = true;
    const count = new Map();
    const first = new Map();
    for (let i = 0; i < n; i++) {
        const p = i * 4;
        if (px[p + 3] !== 255) opaque = false;
        if (px[p] !== px[p + 1] || px[p] !== px[p + 2]) grey = false;
        if (count.size <= 256) {
            const k = colourKey(px, p);
            const c = count.get(k);
            if (c === undefined) count.set(k, 1), first.set(k, i);
            else count.set(k, c + 1);
        }
    }
    const depthsFor = (levels) => (o.lowDepth ? [...new Set([[1, 2, 4, 8].find((d) => levels <= 1 << d), 8])] : [8]);

    add("rgba", 8, 6, Buffer.from(px.buffer, px.byteOffset, n * 4));
    if (o.rgb && opaque && !grey) add("rgb", 8, 2, channelRows(px, n, [0, 1, 2]));
    if (o.grey && grey && !opaque) add("grey+alpha", 8, 4, channelRows(px, n, [0, 3]));
    if (o.grey && grey && opaque) {
        const g = channelRows(px, n, [0]);
        add("grey", 8, 0, g);
        for (const d of o.lowDepth ? [1, 2, 4] : []) {
            const s = 255 / ((1 << d) - 1);
            if (g.every((v) => v % s === 0)) add(`grey ${d}-bit`, d, 0, packRows(g.map((v) => v / s), w, h, d));
        }
    }
    if (o.palette && count.size <= 256) {
        const colours = [...count.keys()];
        const lum = (k) => 299 * (k >>> 24) + 587 * ((k >>> 16) & 255) + 114 * ((k >>> 8) & 255);
        const see = (a, b) => ((a & 255) === 255) - ((b & 255) === 255); // non-opaque first
        const orders = [
            ["by use", (a, b) => see(a, b) || count.get(b) - count.get(a) || first.get(a) - first.get(b)],
            ["by first use", (a, b) => see(a, b) || first.get(a) - first.get(b)],
            ["by value", (a, b) => see(a, b) || a - b],
            ["by brightness", (a, b) => see(a, b) || lum(a) - lum(b) || a - b],
        ];
        const seen = new Set();
        for (const [name, cmp] of orders) {
            const order = colours.slice().sort(cmp);
            const sig = order.join(",");
            if (seen.has(sig)) continue;
            seen.add(sig);
            const index = new Map(order.map((k, i) => [k, i]));
            const idx = new Uint8Array(n);
            for (let i = 0; i < n; i++) idx[i] = index.get(colourKey(px, i * 4));
            const plte = Buffer.alloc(order.length * 3);
            order.forEach((k, i) => ((plte[i * 3] = k >>> 24), (plte[i * 3 + 1] = (k >>> 16) & 255), (plte[i * 3 + 2] = (k >>> 8) & 255)));
            const alphas = order.map((k) => k & 255).filter((a, i, all) => all.slice(i).some((v) => v !== 255));
            const trns = alphas.length ? Buffer.from(alphas) : undefined;
            for (const d of depthsFor(order.length)) add(`palette ${order.length} ${name}${d < 8 ? ` ${d}-bit` : ""}`, d, 3, packRows(idx, w, h, d), { plte, trns });
        }
    }
    return out;
}

// Smallest zlib stream from the given filtered streams of one variant -> { idat, stream }.
function compress(streams) {
    let best = null;
    for (const s of streams) {
        const d = smallestDeflate(s);
        if (!best || d.length < best.idat.length) best = { idat: d, stream: s };
    }
    return best;
}

const same = (a, b) => a.w === b.w && a.h === b.h && Buffer.compare(Buffer.from(a.px.buffer, a.px.byteOffset, a.px.length), Buffer.from(b.px.buffer, b.px.byteOffset, b.px.length)) === 0;

// Both decoders must reproduce the original's exact RGBA.
function verified(png, want) {
    try {
        return same(decodeRgba(png), want) && same(decodePNG(png), want);
    } catch {
        return false;
    }
}

// -> { data, note }. data is the input buffer itself unless a smaller, verified PNG was found.
export function optimizePngDetailed(buf, options = {}) {
    const o = { ...DEFAULTS, ...options };
    let img;
    try {
        img = decodeRgba(buf);
    } catch (e) {
        return { data: buf, note: `copied as-is (${e.message})` };
    }
    const tried = [];
    // The original's own critical chunks and IDAT, just without ancillary chunks.
    const keep = img.chunks.filter((c) => c.type === "IHDR" || c.type === "PLTE" || c.type === "tRNS" || c.type === "IDAT");
    const stripped = Buffer.concat([SIG, ...keep.filter((c) => c.type !== "IDAT").map((c) => pngChunk(c.type, c.data)), pngChunk("IDAT", Buffer.concat(keep.filter((c) => c.type === "IDAT").map((c) => c.data))), pngChunk("IEND", Buffer.alloc(0))]);
    tried.push({ label: "ancillary chunks dropped", png: stripped });
    // Screen every big variant with one deflate per filtered stream; the full search (all strategies,
    // greedy filters) runs on the `finalists` best ones plus every small one.
    const scored = [];
    for (const v of variants(img, o)) {
        const fixed = fixedStreams(v.rows, v.stride, v.h, v.bpp);
        const streams = [...fixed, minSumStream(fixed, v.stride, v.h)];
        let quick = 0;
        if (v.rows.length > FULL_BELOW) {
            quick = Infinity;
            for (const s of streams) quick = Math.min(quick, deflateSync(s, { level: 9, memLevel: 9 }).length);
        }
        scored.push({ v, fixed, streams, quick });
    }
    scored.sort((a, b) => a.quick - b.quick);
    for (const s of scored.filter((s, i) => i < o.finalists || s.v.rows.length <= FULL_BELOW)) {
        let best = compress(s.streams);
        if (o.greedy && s.v.rows.length <= GREEDY_MAX) {
            const g = compress([greedyStream(s.fixed, s.v.stride, s.v.h)]);
            if (g.idat.length < best.idat.length) best = g;
        }
        tried.push({ label: s.v.label, png: assemble(s.v, best.idat), v: s.v, stream: best.stream });
    }
    tried.sort((a, b) => a.png.length - b.png.length);
    // An optional stronger compressor (e.g. zopfli / 7-Zip through a wrapper) gets the best stream only.
    const top = tried.find((t) => t.v);
    if (o.extraDeflate && top) {
        try {
            const idat = o.extraDeflate(top.stream);
            if (Buffer.isBuffer(idat)) tried.push({ label: `${top.label}, extraDeflate`, png: assemble(top.v, idat) });
            tried.sort((a, b) => a.png.length - b.png.length);
        } catch {
            // the built-in result stands
        }
    }
    for (const t of tried) {
        if (t.png.length >= buf.length) break;
        if (verified(t.png, img)) return { data: t.png, note: `${t.label}: ${buf.length} -> ${t.png.length} B` };
    }
    return { data: buf, note: "original already smallest" };
}

// Buffer -> Buffer, pixel-identical and never larger (the same buffer object when nothing better verified).
export function optimizePng(buf, options) {
    return optimizePngDetailed(buf, options).data;
}

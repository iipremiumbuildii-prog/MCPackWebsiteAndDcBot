// Lossless PNG recompression for the dist build. The colour type, bit depth, dimensions, palette,
// tRNS and every sample byte stay exactly as they are - only the scanline filters, the deflate
// stream and ancillary chunks change. (Palette/greyscale conversion is deliberately NOT done: it
// would be pixel-exact, but whether every Bedrock platform's loader handles those colour types is
// unverified, so RGBA stays RGBA.)
import { constants, crc32, deflateSync, inflateSync } from "node:zlib";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
// Chunks that change what the pixels are. Everything else ancillary (tEXt, tIME, pHYs, gAMA, sRGB,
// iCCP, ...) is metadata the game never reads and is dropped. PLTE is kept when present, including
// the optional "suggested palette" on truecolour images.
const KEEP = new Set(["IHDR", "PLTE", "tRNS"]);

export function readChunks(buf) {
    if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error("not a PNG");
    const chunks = [];
    let at = 8;
    while (at + 12 <= buf.length) {
        const len = buf.readUInt32BE(at);
        const type = buf.toString("ascii", at + 4, at + 8);
        chunks.push({ type, data: buf.subarray(at + 8, at + 8 + len) });
        at += 12 + len;
        if (type === "IEND") break;
    }
    const ihdr = chunks.find((c) => c.type === "IHDR")?.data;
    if (!ihdr) throw new Error("no IHDR");
    const info = { w: ihdr.readUInt32BE(0), h: ihdr.readUInt32BE(4), depth: ihdr[8], ctype: ihdr[9], interlace: ihdr[12] };
    return { chunks, info };
}

function geometry({ w, depth, ctype }) {
    const ch = CHANNELS[ctype];
    if (!ch) throw new Error(`bad colour type ${ctype}`);
    return { stride: Math.ceil((w * ch * depth) / 8), bpp: Math.max(1, (ch * depth) >> 3) };
}

function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// Exact unfiltered sample bytes (stride * h) of a non-interlaced PNG. Also used by verify_dist.
export function rawRows(buf) {
    const { chunks, info } = readChunks(buf);
    if (info.interlace) throw new Error("interlaced");
    const { stride, bpp } = geometry(info);
    const data = inflateSync(Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)));
    if (data.length < (stride + 1) * info.h) throw new Error("short IDAT");
    const rows = Buffer.alloc(stride * info.h);
    for (let y = 0; y < info.h; y++) {
        const f = data[y * (stride + 1)];
        if (f > 4) throw new Error(`bad filter ${f}`);
        const src = y * (stride + 1) + 1;
        const cur = y * stride;
        const prev = cur - stride;
        for (let i = 0; i < stride; i++) {
            const a = i >= bpp ? rows[cur + i - bpp] : 0;
            const b = y ? rows[prev + i] : 0;
            const c = y && i >= bpp ? rows[prev + i - bpp] : 0;
            let v = data[src + i];
            if (f === 1) v += a;
            else if (f === 2) v += b;
            else if (f === 3) v += (a + b) >> 1;
            else if (f === 4) v += paeth(a, b, c);
            rows[cur + i] = v & 0xff;
        }
    }
    return { info, rows, chunks };
}

// One filtered scanline (filter byte + stride bytes).
function filterRow(rows, y, stride, bpp, f) {
    const out = Buffer.alloc(stride + 1);
    out[0] = f;
    const cur = y * stride;
    const prev = cur - stride;
    for (let i = 0; i < stride; i++) {
        const x = rows[cur + i];
        const a = i >= bpp ? rows[cur + i - bpp] : 0;
        const b = y ? rows[prev + i] : 0;
        const c = y && i >= bpp ? rows[prev + i - bpp] : 0;
        let v = x;
        if (f === 1) v = x - a;
        else if (f === 2) v = x - b;
        else if (f === 3) v = x - ((a + b) >> 1);
        else if (f === 4) v = x - paeth(a, b, c);
        out[i + 1] = v & 0xff;
    }
    return out;
}

const ZOPTS = [
    { level: 9, memLevel: 9, strategy: constants.Z_DEFAULT_STRATEGY },
    { level: 9, memLevel: 9, strategy: constants.Z_FILTERED },
    { level: 9, memLevel: 9, strategy: constants.Z_RLE },
    { level: 9, memLevel: 9, strategy: constants.Z_HUFFMAN_ONLY },
];

function bestDeflate(raw) {
    let best;
    for (const o of ZOPTS) {
        const d = deflateSync(raw, o);
        if (!best || d.length < best.length) best = d;
    }
    return best;
}

// Candidate filtered streams: each fixed filter, the classic minimum-sum-of-absolute-differences
// heuristic, and a greedy pass that picks, row by row, the filter that deflates smallest so far.
function candidates(rows, { h }, stride, bpp) {
    const out = [];
    for (let f = 0; f <= 4; f++) {
        out.push(Buffer.concat(Array.from({ length: h }, (_, y) => filterRow(rows, y, stride, bpp, f))));
    }
    const minsum = [];
    for (let y = 0; y < h; y++) {
        let best;
        let bestScore = Infinity;
        for (let f = 0; f <= 4; f++) {
            const r = filterRow(rows, y, stride, bpp, f);
            let score = 0;
            for (let i = 1; i < r.length; i++) score += r[i] < 128 ? r[i] : 256 - r[i];
            if (score < bestScore) (bestScore = score), (best = r);
        }
        minsum.push(best);
    }
    out.push(Buffer.concat(minsum));
    if (stride * h <= 1 << 18) {
        const greedy = [];
        for (let y = 0; y < h; y++) {
            let best;
            let bestLen = Infinity;
            for (let f = 0; f <= 4; f++) {
                const r = filterRow(rows, y, stride, bpp, f);
                const len = deflateSync(Buffer.concat([...greedy, r]), ZOPTS[0]).length;
                if (len < bestLen) (bestLen = len), (best = r);
            }
            greedy.push(best);
        }
        out.push(Buffer.concat(greedy));
    }
    return out;
}

function chunk(type, data) {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
}

function assemble(chunks, idat) {
    const keep = chunks.filter((c) => KEEP.has(c.type)).map((c) => chunk(c.type, c.data));
    return Buffer.concat([SIG, ...keep, chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

// -> { data, note }. data is never larger than the input; anything unusual ships untouched.
export function optimizePng(buf) {
    let parsed;
    try {
        parsed = readChunks(buf);
    } catch (e) {
        return { data: buf, note: `copied as-is (${e.message})` };
    }
    const { chunks, info } = parsed;
    if (info.interlace) return { data: buf, note: "copied as-is (interlaced)" };
    if (chunks.some((c) => c.type === "acTL")) return { data: buf, note: "copied as-is (animated PNG)" };
    const { rows } = rawRows(buf);
    const { stride, bpp } = geometry(info);
    let best = buf;
    const originalIdat = Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data));
    const stripped = assemble(chunks, originalIdat);
    if (stripped.length < best.length) best = stripped;
    for (const raw of candidates(rows, info, stride, bpp)) {
        const png = assemble(chunks, bestDeflate(raw));
        if (png.length < best.length) best = png;
    }
    return { data: best, note: best === buf ? "original already smallest" : "recompressed" };
}

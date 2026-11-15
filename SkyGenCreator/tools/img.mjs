// tools/img.mjs - just enough image code for the asset generators, no dependencies:
// PNG decode (all colour types, bit depths 1-8 and 16, plain or Adam7 interlaced), TGA decode (types 2/3/10/11,
// 8/24/32 bit), PNG encode (8-bit RGBA). Images are { w, h, px: Uint8Array RGBA }.
import { deflateSync, inflateSync } from "node:zlib";

const CRC = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
});
function crc32(buf) {
    let c = -1;
    for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
}

export function decodePNG(buf) {
    if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
    let at = 8;
    let w, h, depth, ctype, interlace;
    let palette;
    let trns;
    const idat = [];
    while (at < buf.length) {
        const len = buf.readUInt32BE(at);
        const type = buf.toString("ascii", at + 4, at + 8);
        const data = buf.subarray(at + 8, at + 8 + len);
        if (type === "IHDR") {
            w = data.readUInt32BE(0);
            h = data.readUInt32BE(4);
            depth = data[8];
            ctype = data[9];
            interlace = data[12];
        } else if (type === "PLTE") palette = data;
        else if (type === "tRNS") trns = data;
        else if (type === "IDAT") idat.push(data);
        else if (type === "IEND") break;
        at += 12 + len;
    }
    const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
    const bpp = Math.max(1, (channels * depth) >> 3); // bytes per pixel for filtering
    const raw = inflateSync(Buffer.concat(idat));
    // Undo the per-row filters of a (sub)image of `ph` rows of `stride` bytes starting at raw[at].
    const unfilter = (at, stride, ph) => {
        const rows = Buffer.alloc(stride * ph);
        for (let y = 0; y < ph; y++) {
            const f = raw[at + y * (stride + 1)];
            const src = raw.subarray(at + y * (stride + 1) + 1, at + (y + 1) * (stride + 1));
            const cur = rows.subarray(y * stride, (y + 1) * stride);
            const prev = y ? rows.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
            for (let i = 0; i < stride; i++) {
                const a = i >= bpp ? cur[i - bpp] : 0;
                const b = prev[i];
                const c = i >= bpp ? prev[i - bpp] : 0;
                let v = src[i];
                if (f === 1) v += a;
                else if (f === 2) v += b;
                else if (f === 3) v += (a + b) >> 1;
                else if (f === 4) {
                    const p = a + b - c;
                    const pa = Math.abs(p - a);
                    const pb = Math.abs(p - b);
                    const pc = Math.abs(p - c);
                    v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
                }
                cur[i] = v & 0xff;
            }
        }
        return rows;
    };
    // Adam7: seven sub-images (x0, y0, dx, dy); a plain PNG is one pass covering every pixel.
    const PASSES = interlace ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]];
    const px = new Uint8Array(w * h * 4);
    const sample = (row, idx) => {
        // idx-th sample of `depth` bits in the row, scaled to 0-255 (16 bit: high byte)
        if (depth === 8) return row[idx];
        if (depth === 16) return row[idx * 2];
        const per = 8 / depth;
        const byte = row[Math.floor(idx / per)];
        const shift = 8 - depth * ((idx % per) + 1);
        const v = (byte >> shift) & ((1 << depth) - 1);
        return ctype === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1));
    };
    let pos = 0;
    for (const [x0, y0, dx, dy] of PASSES) {
        const pw = Math.ceil((w - x0) / dx);
        const ph = Math.ceil((h - y0) / dy);
        if (pw <= 0 || ph <= 0) continue;
        const stride = Math.ceil((pw * channels * depth) / 8);
        const rows = unfilter(pos, stride, ph);
        pos += (stride + 1) * ph;
        for (let py = 0; py < ph; py++) {
            const row = rows.subarray(py * stride, (py + 1) * stride);
            for (let qx = 0; qx < pw; qx++) {
                const o = ((y0 + py * dy) * w + x0 + qx * dx) * 4;
                if (ctype === 3) {
                    const i = sample(row, qx);
                    px[o] = palette[i * 3];
                    px[o + 1] = palette[i * 3 + 1];
                    px[o + 2] = palette[i * 3 + 2];
                    px[o + 3] = trns && i < trns.length ? trns[i] : 255;
                } else if (ctype === 0 || ctype === 4) {
                    const g = sample(row, qx * channels);
                    px[o] = px[o + 1] = px[o + 2] = g;
                    px[o + 3] = ctype === 4 ? sample(row, qx * channels + 1) : 255;
                } else {
                    px[o] = sample(row, qx * channels);
                    px[o + 1] = sample(row, qx * channels + 1);
                    px[o + 2] = sample(row, qx * channels + 2);
                    px[o + 3] = ctype === 6 ? sample(row, qx * channels + 3) : 255;
                }
            }
        }
    }
    return { w, h, px };
}

export function decodeTGA(buf) {
    const idLen = buf[0];
    const type = buf[2];
    const w = buf.readUInt16LE(12);
    const h = buf.readUInt16LE(14);
    const bits = buf[16];
    const desc = buf[17];
    if (![2, 3, 10, 11].includes(type)) throw new Error(`TGA type ${type} not supported`);
    const bytes = bits >> 3;
    const px = new Uint8Array(w * h * 4);
    let at = 18 + idLen;
    const put = (i, src) => {
        const o = i * 4;
        if (bytes === 1) {
            px[o] = px[o + 1] = px[o + 2] = buf[src];
            px[o + 3] = 255;
        } else {
            px[o] = buf[src + 2];
            px[o + 1] = buf[src + 1];
            px[o + 2] = buf[src];
            px[o + 3] = bytes === 4 ? buf[src + 3] : 255;
        }
    };
    const n = w * h;
    if (type === 2 || type === 3) {
        for (let i = 0; i < n; i++, at += bytes) put(i, at);
    } else {
        let i = 0;
        while (i < n) {
            const head = buf[at++];
            const count = (head & 0x7f) + 1;
            if (head & 0x80) {
                for (let k = 0; k < count; k++) put(i++, at);
                at += bytes;
            } else {
                for (let k = 0; k < count; k++, at += bytes) put(i++, at);
            }
        }
    }
    // Bit 5 of the descriptor: origin at the top. Without it rows are stored bottom-up.
    if (!(desc & 0x20)) {
        const row = w * 4;
        const tmp = new Uint8Array(row);
        for (let y = 0; y < h >> 1; y++) {
            const a = y * row;
            const b = (h - 1 - y) * row;
            tmp.set(px.subarray(a, a + row));
            px.copyWithin(a, b, b + row);
            px.set(tmp, b);
        }
    }
    return { w, h, px };
}

export function decodeImage(buf, name = "") {
    return /\.tga$/i.test(name) ? decodeTGA(buf) : decodePNG(buf);
}

export function encodePNG({ w, h, px }) {
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) {
        raw[y * (w * 4 + 1)] = 0;
        Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
    }
    const chunk = (type, data) => {
        const head = Buffer.alloc(8);
        head.writeUInt32BE(data.length, 0);
        head.write(type, 4, "ascii");
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
        return Buffer.concat([head, data, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// The first square frame of an animated strip (flipbook textures are a vertical strip of frames).
export function firstFrame(img) {
    if (img.h <= img.w) return img;
    return { w: img.w, h: img.w, px: img.px.slice(0, img.w * img.w * 4) };
}

export function blank(w, h) {
    return { w, h, px: new Uint8Array(w * h * 4) };
}

// A w x h image filled with one RGBA colour.
export function filled(w, h, rgba) {
    const img = blank(w, h);
    for (let i = 0; i < w * h; i++) img.px.set(rgba, i * 4);
    return img;
}

export function copyImage(img) {
    return { w: img.w, h: img.h, px: new Uint8Array(img.px) };
}

// RGBA of the pixel at (x, y) (a view - copy it before writing the same image).
export function pixel(img, x, y) {
    const o = (y * img.w + x) * 4;
    return img.px.subarray(o, o + 4);
}

export function setPixel(img, x, y, rgba) {
    img.px.set(rgba, (y * img.w + x) * 4);
}

// Alpha-composites `src` over `dst` at (x, y), 1:1. `mask(dx, dy)` may exclude destination pixels.
// The result keeps dst's alpha where src is transparent and is opaque where src covers it.
export function over(dst, src, x = 0, y = 0, mask) {
    for (let sy = 0; sy < src.h; sy++) {
        for (let sx = 0; sx < src.w; sx++) {
            const dx = x + sx;
            const dy = y + sy;
            if (dx < 0 || dy < 0 || dx >= dst.w || dy >= dst.h) continue;
            if (mask && !mask(dx, dy)) continue;
            const s = (sy * src.w + sx) * 4;
            const d = (dy * dst.w + dx) * 4;
            const a = src.px[s + 3] / 255;
            if (a === 0) continue;
            const da = dst.px[d + 3] / 255;
            const oa = a + da * (1 - a);
            for (let k = 0; k < 3; k++) dst.px[d + k] = Math.round((src.px[s + k] * a + dst.px[d + k] * da * (1 - a)) / oa);
            dst.px[d + 3] = Math.round(oa * 255);
        }
    }
}

// Nearest-neighbour copy of `src` into `dst` at (x, y), scaled by an integer factor.
export function blit(dst, src, x, y, scale = 1) {
    for (let sy = 0; sy < src.h * scale; sy++) {
        for (let sx = 0; sx < src.w * scale; sx++) {
            const dx = x + sx;
            const dy = y + sy;
            if (dx < 0 || dy < 0 || dx >= dst.w || dy >= dst.h) continue;
            const s = ((Math.floor(sy / scale) * src.w) + Math.floor(sx / scale)) * 4;
            const d = (dy * dst.w + dx) * 4;
            dst.px[d] = src.px[s];
            dst.px[d + 1] = src.px[s + 1];
            dst.px[d + 2] = src.px[s + 2];
            dst.px[d + 3] = src.px[s + 3];
        }
    }
}

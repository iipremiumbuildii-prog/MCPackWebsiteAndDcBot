// Minimal dependency-free PNG decoder/encoder (node:zlib only).
// decodePng(buf) -> { width, height, data: Uint8Array RGBA8, info }
// encodePng({ width, height, data }) -> Buffer (RGBA8, non-interlaced)
import zlib from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function unfilter(raw, off, w, h, bpp, rowBytes) {
  // returns { out: Uint8Array(h*rowBytes), used: bytes consumed }
  const out = new Uint8Array(h * rowBytes);
  let p = off;
  for (let y = 0; y < h; y++) {
    const ft = raw[p++];
    const ro = y * rowBytes;
    const po = ro - rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const v = raw[p++];
      const a = x >= bpp ? out[ro + x - bpp] : 0;
      const b = y > 0 ? out[po + x] : 0;
      const c = y > 0 && x >= bpp ? out[po + x - bpp] : 0;
      let r;
      switch (ft) {
        case 0: r = v; break;
        case 1: r = v + a; break;
        case 2: r = v + b; break;
        case 3: r = v + ((a + b) >> 1); break;
        case 4: r = v + paeth(a, b, c); break;
        default: throw new Error('bad PNG filter type ' + ft);
      }
      out[ro + x] = r & 0xff;
    }
  }
  return { out, used: p - off };
}

function expandToRGBA(px, w, h, ihdr, plte, trns, rowBytes) {
  const { bitDepth, colorType } = ihdr;
  const ch = CHANNELS[colorType];
  const rgba = new Uint8Array(w * h * 4);
  const maxv = (1 << bitDepth) - 1;
  for (let y = 0; y < h; y++) {
    const ro = y * rowBytes;
    for (let x = 0; x < w; x++) {
      const samples = [];
      for (let c = 0; c < ch; c++) {
        let s;
        if (bitDepth === 8) s = px[ro + x * ch + c];
        else if (bitDepth === 16) {
          const i = ro + (x * ch + c) * 2;
          s = (px[i] << 8) | px[i + 1];
        } else {
          const bitIndex = (x * ch + c) * bitDepth;
          const byte = px[ro + (bitIndex >> 3)];
          const shift = 8 - bitDepth - (bitIndex & 7);
          s = (byte >> shift) & maxv;
        }
        samples.push(s);
      }
      const to8 = (s) => (bitDepth === 16 ? s >> 8 : bitDepth === 8 ? s : Math.round((s * 255) / maxv));
      let r, g, b, a = 255;
      if (colorType === 3) {
        const idx = samples[0];
        r = plte[idx * 3]; g = plte[idx * 3 + 1]; b = plte[idx * 3 + 2];
        if (trns && idx < trns.length) a = trns[idx];
      } else if (colorType === 0) {
        r = g = b = to8(samples[0]);
        if (trns && trns.length >= 2 && samples[0] === ((trns[0] << 8) | trns[1])) a = 0;
      } else if (colorType === 4) {
        r = g = b = to8(samples[0]); a = to8(samples[1]);
      } else if (colorType === 2) {
        r = to8(samples[0]); g = to8(samples[1]); b = to8(samples[2]);
        if (trns && trns.length >= 6 &&
          samples[0] === ((trns[0] << 8) | trns[1]) &&
          samples[1] === ((trns[2] << 8) | trns[3]) &&
          samples[2] === ((trns[4] << 8) | trns[5])) a = 0;
      } else {
        r = to8(samples[0]); g = to8(samples[1]); b = to8(samples[2]); a = to8(samples[3]);
      }
      const o = (y * w + x) * 4;
      rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = a;
    }
  }
  return rgba;
}

export function decodePng(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG (bad signature)');
  let p = 8;
  let ihdr = null, plte = null, trns = null;
  const idat = [];
  let sawEnd = false;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    const crc = buf.readUInt32BE(p + 8 + len);
    const calc = crc32(buf.subarray(p + 4, p + 8 + len));
    if (crc !== calc) throw new Error('CRC mismatch in chunk ' + type);
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0), height: data.readUInt32BE(4),
        bitDepth: data[8], colorType: data[9], compression: data[10], filter: data[11], interlace: data[12],
      };
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') { sawEnd = true; break; }
    p += 12 + len;
  }
  if (!ihdr) throw new Error('missing IHDR');
  if (!sawEnd) throw new Error('missing IEND');
  if (!(ihdr.colorType in CHANNELS)) throw new Error('bad color type ' + ihdr.colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const { width: W, height: H, bitDepth } = ihdr;
  const ch = CHANNELS[ihdr.colorType];
  const bpp = Math.max(1, (ch * bitDepth) >> 3);
  const rgba = new Uint8Array(W * H * 4);
  if (ihdr.interlace === 0) {
    const rowBytes = Math.ceil((W * ch * bitDepth) / 8);
    const { out } = unfilter(raw, 0, W, H, bpp, rowBytes);
    rgba.set(expandToRGBA(out, W, H, ihdr, plte, trns, rowBytes));
  } else {
    const passes = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
    let off = 0;
    for (const [x0, y0, dx, dy] of passes) {
      const pw = Math.ceil((W - x0) / dx), ph = Math.ceil((H - y0) / dy);
      if (pw <= 0 || ph <= 0) continue;
      const rowBytes = Math.ceil((pw * ch * bitDepth) / 8);
      const { out, used } = unfilter(raw, off, pw, ph, bpp, rowBytes);
      off += used;
      const sub = expandToRGBA(out, pw, ph, ihdr, plte, trns, rowBytes);
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
        const s = (y * pw + x) * 4, d = ((y0 + y * dy) * W + (x0 + x * dx)) * 4;
        rgba[d] = sub[s]; rgba[d + 1] = sub[s + 1]; rgba[d + 2] = sub[s + 2]; rgba[d + 3] = sub[s + 3];
      }
    }
  }
  return { width: W, height: H, data: rgba, info: ihdr };
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePng({ width, height, data }) {
  if (data.length !== width * height * 4) throw new Error('encodePng: data length mismatch');
  const rowBytes = width * 4;
  const raw = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (rowBytes + 1)] = 0; // filter: none (simple + robust)
    Buffer.from(data.buffer, data.byteOffset + y * rowBytes, rowBytes).copy(raw, y * (rowBytes + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function newImage(width, height, rgba = [0, 0, 0, 0]) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set(rgba, i * 4);
  return { width, height, data };
}

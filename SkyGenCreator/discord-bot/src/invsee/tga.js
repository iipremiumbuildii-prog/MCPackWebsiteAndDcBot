// A small TGA decoder: some Minecraft textures are .tga (leather armour, grass sides) and the canvas library
// only reads PNG/JPEG/WebP. Handles what the game ships: true colour (24/32 bit) and greyscale, plain or
// run-length encoded, either row order. -> { width, height, data: RGBA bytes } or null for anything else.

export function decodeTga(buf) {
  if (!buf || buf.length < 18) return null;
  const idLen = buf[0];
  const mapType = buf[1];
  const type = buf[2];
  const width = buf.readUInt16LE(12);
  const height = buf.readUInt16LE(14);
  const bpp = buf[16];
  const desc = buf[17];
  if (mapType !== 0 || ![2, 3, 10, 11].includes(type) || !width || !height || width * height > 4096 * 4096) return null;
  const grey = type === 3 || type === 11;
  const bytes = bpp / 8;
  if (grey ? ![1, 2].includes(bytes) : ![3, 4].includes(bytes)) return null;
  const rle = type >= 10;
  const topDown = (desc & 0x20) !== 0;
  const total = width * height;
  const px = new Uint8ClampedArray(total * 4);
  let at = 18 + idLen;
  let n = 0;

  const put = (i, o) => {
    if (grey) {
      px[o] = px[o + 1] = px[o + 2] = buf[i];
      px[o + 3] = bytes === 2 ? buf[i + 1] : 255;
    } else {
      px[o] = buf[i + 2];
      px[o + 1] = buf[i + 1];
      px[o + 2] = buf[i];
      px[o + 3] = bytes === 4 ? buf[i + 3] : 255;
    }
  };
  // pixel number n (file order) -> its RGBA offset in the output (rows flipped for bottom-up files)
  const dest = (k) => {
    const row = Math.floor(k / width);
    const y = topDown ? row : height - 1 - row;
    return (y * width + (k % width)) * 4;
  };

  while (n < total) {
    if (!rle) {
      if (at + bytes > buf.length) return null;
      put(at, dest(n++));
      at += bytes;
      continue;
    }
    if (at >= buf.length) return null;
    const head = buf[at++];
    const count = (head & 0x7f) + 1;
    if (head & 0x80) {
      if (at + bytes > buf.length) return null;
      for (let k = 0; k < count && n < total; k++) put(at, dest(n++));
      at += bytes;
    } else {
      for (let k = 0; k < count && n < total; k++) {
        if (at + bytes > buf.length) return null;
        put(at, dest(n++));
        at += bytes;
      }
    }
  }
  return { width, height, data: px };
}

/** Encodes RGBA pixels as an uncompressed, top-down 32-bit TGA (tests). */
export function encodeTga(width, height, rgba) {
  const out = Buffer.alloc(18 + width * height * 4);
  out[2] = 2;
  out.writeUInt16LE(width, 12);
  out.writeUInt16LE(height, 14);
  out[16] = 32;
  out[17] = 0x28; // top-down, 8 alpha bits
  for (let i = 0; i < width * height; i++) {
    out[18 + i * 4] = rgba[i * 4 + 2];
    out[19 + i * 4] = rgba[i * 4 + 1];
    out[20 + i * 4] = rgba[i * 4];
    out[21 + i * 4] = rgba[i * 4 + 3];
  }
  return out;
}

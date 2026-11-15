// Reads Minecraft's .brarchive bundles (Bedrock 1.26 packs its resource files this way) straight from the
// game install, without unpacking anything to disk. Layout: u64 magic 0x267052A0B125277D, u32 entry count,
// u32 version, then `count` entries of 256 bytes (u8 name length, the name, ... u32 offset at +248, u32 size
// at +252), then the data; offsets count from the end of the entry table.
// Only the entry table is read up front; an entry's bytes are read when it is asked for.

import fs from "node:fs";

const MAGIC = 0x267052a0b125277dn;
const ENTRY = 256;
const MAX_ENTRIES = 200_000;

/** -> [{ name, offset, size }] (offset absolute in the file), or null when `file` is not a brarchive. */
export function readTable(file) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const head = Buffer.alloc(16);
    if (fs.readSync(fd, head, 0, 16, 0) !== 16 || head.readBigUInt64LE(0) !== MAGIC) return null;
    const count = head.readUInt32LE(8);
    if (count > MAX_ENTRIES) return null;
    const table = Buffer.alloc(count * ENTRY);
    if (count && fs.readSync(fd, table, 0, table.length, 16) !== table.length) return null;
    const base = 16 + count * ENTRY;
    const size = fs.fstatSync(fd).size;
    const out = [];
    for (let i = 0; i < count; i++) {
      const at = i * ENTRY;
      const len = Math.min(table[at], 247);
      const name = table.toString("utf8", at + 1, at + 1 + len).replace(/\\/g, "/");
      const offset = base + table.readUInt32LE(at + 248);
      const bytes = table.readUInt32LE(at + 252);
      if (!name || offset + bytes > size) continue;
      out.push({ name, offset, size: bytes });
    }
    return out;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** The bytes of one entry from readTable (a Buffer), or null when the file can't be read. */
export function readEntry(file, entry) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(entry.size);
    const n = fs.readSync(fd, buf, 0, entry.size, entry.offset);
    return n === entry.size ? buf : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** Builds a brarchive (tests: a fake game install). entries = [{ name, data: Buffer | string }]. */
export function buildArchive(entries) {
  const head = Buffer.alloc(16);
  head.writeBigUInt64LE(MAGIC, 0);
  head.writeUInt32LE(entries.length, 8);
  head.writeUInt32LE(1, 12);
  const table = Buffer.alloc(entries.length * ENTRY);
  const blobs = [];
  let offset = 0;
  entries.forEach((e, i) => {
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(String(e.data));
    const name = Buffer.from(e.name, "utf8");
    table[i * ENTRY] = name.length;
    name.copy(table, i * ENTRY + 1);
    table.writeUInt32LE(offset, i * ENTRY + 248);
    table.writeUInt32LE(data.length, i * ENTRY + 252);
    blobs.push(data);
    offset += data.length;
  });
  return Buffer.concat([head, table, ...blobs]);
}

// Shared paths, directory walking, hashing and the .mcaddon-style zip writer for the dist build.
import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const DIST = join(ROOT, "dist");
// Build side-products that must never ship: the exact source bytes the build read (SNAPSHOT - the
// packs are edited by other tools while builds run, so verify compares against these, not against
// whatever BP/RP hold by then), source maps and the build report.
export const META = join(ROOT, "dist_meta");
export const SNAPSHOT = join(META, "src");
export const REPORT = join(META, "build_report.json");
export const PACKS = ["BP", "RP"];
// Folder names inside the .mcaddon - the same names install.mjs uses.
export const ADDON_FOLDERS = { BP: "SkyGenCreator_BP", RP: "SkyGenCreator_RP" };

// Every file under dir, as forward-slash paths relative to base. An entry that disappears while
// walking (another tool deleting it) is skipped and reported through onGone.
export function walk(dir, base = dir, out = [], onGone = () => {}) {
    let names;
    try {
        names = readdirSync(dir);
    } catch (e) {
        if (e.code !== "ENOENT") throw e;
        onGone(relative(base, dir).replaceAll("\\", "/"));
        return out;
    }
    for (const name of names) {
        const p = join(dir, name);
        let isDir;
        try {
            isDir = statSync(p).isDirectory();
        } catch (e) {
            if (e.code !== "ENOENT") throw e;
            onGone(relative(base, p).replaceAll("\\", "/"));
            continue;
        }
        if (isDir) walk(p, base, out, onGone);
        else out.push(relative(base, p).replaceAll("\\", "/"));
    }
    return out;
}

export function sha1(buf) {
    return createHash("sha1").update(buf).digest("hex");
}

// Minimal zip writer, byte-for-byte the same format as install.mjs's (deflate level 9, fixed DOS
// date, forward-slash names) so the zipped sizes reported here are what players really download.
export function zip(entries) {
    const parts = [];
    const central = [];
    let offset = 0;
    for (const { name, data } of entries) {
        const nameBuf = Buffer.from(name, "utf8");
        const body = deflateRawSync(data, { level: 9 });
        const crc = crc32(data);
        const head = Buffer.alloc(30);
        head.writeUInt32LE(0x04034b50, 0);
        head.writeUInt16LE(20, 4);
        head.writeUInt16LE(0x0800, 6);
        head.writeUInt16LE(8, 8);
        head.writeUInt32LE(0x00210000, 10);
        head.writeUInt32LE(crc, 14);
        head.writeUInt32LE(body.length, 18);
        head.writeUInt32LE(data.length, 22);
        head.writeUInt16LE(nameBuf.length, 26);
        parts.push(head, nameBuf, body);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0);
        cen.writeUInt16LE(20, 4);
        cen.writeUInt16LE(20, 6);
        cen.writeUInt16LE(0x0800, 8);
        cen.writeUInt16LE(8, 10);
        cen.writeUInt32LE(0x00210000, 12);
        cen.writeUInt32LE(crc, 16);
        cen.writeUInt32LE(body.length, 20);
        cen.writeUInt32LE(data.length, 24);
        cen.writeUInt16LE(nameBuf.length, 28);
        cen.writeUInt32LE(offset, 42);
        central.push(cen, nameBuf);
        offset += head.length + nameBuf.length + body.length;
    }
    const cenBuf = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(cenBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...parts, cenBuf, end]);
}

// { BP: Map(rel -> Buffer), RP: ... } -> zipped byte counts per pack and for the whole .mcaddon.
export function zippedSizes(packFiles) {
    const all = [];
    const out = {};
    for (const pack of PACKS) {
        const entries = [...packFiles[pack]].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([rel, data]) => ({ name: `${ADDON_FOLDERS[pack]}/${rel}`, data }));
        out[pack] = zip(entries).length;
        all.push(...entries);
    }
    out.mcaddon = zip(all).length;
    return out;
}

export function kb(n) {
    return `${(n / 1024).toFixed(1)} KB`;
}

export function pct(before, after) {
    return before ? `${(((after - before) / before) * 100).toFixed(1)}%` : "n/a";
}

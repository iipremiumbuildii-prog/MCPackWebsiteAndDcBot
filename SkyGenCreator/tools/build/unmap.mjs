// Turns a content-log position in an INSTALLED (minified) script back into the readable source.
//   node tools/build/unmap.mjs gens/mine.js 12        every source line generated line 12 came from
//   node tools/build/unmap.mjs gens/mine.js 12 340    the exact source position of line 12, column 340
// Paths are relative to BP/scripts. Uses dist_meta/maps from the LAST build, so it is only right for
// the build that is installed. Lines and columns are 1-based, as the content log prints them.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { META } from "./lib_fs.mjs";

const [file, lineArg, colArg] = process.argv.slice(2);
if (!file || !lineArg) {
    console.error("usage: node tools/build/unmap.mjs <path under BP/scripts> <line> [column]");
    process.exit(2);
}
const mapPath = join(META, "maps", "BP", "scripts", `${file.replace(/\\/g, "/").replace(/^\/+/, "")}.map`);
if (!existsSync(mapPath)) {
    console.error(`no source map at ${mapPath} - run node tools/build_dist.mjs (maps are on by default)`);
    process.exit(1);
}
const map = JSON.parse(readFileSync(mapPath, "utf8"));
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function vlq(seg) {
    const out = [];
    let value = 0;
    let shift = 0;
    for (const ch of seg) {
        const d = B64.indexOf(ch);
        value += (d & 31) << shift;
        if (d & 32) shift += 5;
        else {
            out.push(value & 1 ? -(value >>> 1) : value >>> 1);
            value = 0;
            shift = 0;
        }
    }
    return out;
}
// Decode every mapping: [genLine(1-based), genCol(1-based), srcIndex, srcLine(1-based), srcCol(1-based)]
const rows = [];
let src = 0;
let sLine = 0;
let sCol = 0;
map.mappings.split(";").forEach((lineStr, gl) => {
    let gCol = 0;
    for (const seg of lineStr.split(",")) {
        if (!seg) continue;
        const v = vlq(seg);
        gCol += v[0];
        if (v.length >= 4) {
            src += v[1];
            sLine += v[2];
            sCol += v[3];
            rows.push([gl + 1, gCol + 1, src, sLine + 1, sCol + 1]);
        }
    }
});
const line = Number(lineArg);
const col = colArg ? Number(colArg) : undefined;
let hits = rows.filter((r) => r[0] === line);
if (col !== undefined) {
    const before = hits.filter((r) => r[1] <= col);
    hits = before.length ? [before[before.length - 1]] : hits.slice(0, 1);
}
if (!hits.length) {
    console.log(`no mapping for ${file}:${line}`);
    process.exit(1);
}
const text = (i) => (map.sourcesContent?.[i] ?? "").split("\n");
const seen = new Set();
for (const [, , si, l, c] of hits) {
    const key = `${si}:${l}`;
    if (seen.has(key)) continue;
    seen.add(key);
    console.log(`${map.sources[si]}:${l}:${c}  ${(text(si)[l - 1] ?? "").trim()}`);
}

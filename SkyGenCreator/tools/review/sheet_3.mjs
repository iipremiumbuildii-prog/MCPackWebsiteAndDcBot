// Review helper (slice 3): contact sheets of the gen tops next to the vanilla textures they stand for.
//   node tools/review/sheet_3.mjs [sliceIndex=2]
// Writes tools/review/sheet_3_p<N>.png (21 gens per part: 3 per row). Each cell, left to right:
//   [our top 6x] [vanilla block "up" face 6x] [vanilla product item icon 6x (blank if none)], index above.
// Also prints automatic checks: top missing / not 16x16 / magenta / near-blank / identical to another gen's top
// (across ALL gens), terrain_texture key + file, block JSON up texture.
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { decodePNG, encodePNG, filled, blit, setPixel } from "../img.mjs";
import { loadVanilla, facesOf, readTerrain, readItem } from "../genblock_lib.mjs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 2);
const slice = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const vdir = new URL("../vanilla/merged/", root);
const v = loadVanilla(decodeURIComponent(vdir.pathname.replace(/^\/([A-Za-z]:)/, "$1")));
const byId = new Map(DEFAULT_GEN_TYPES.map((g) => [g.id, g]));
const terrain = JSON.parse(readFileSync(new URL("RP/textures/terrain_texture.json", root), "utf8")).texture_data;

// 3x5 digit font
const DIG = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111"];
function drawNum(img, n, x, y, s, rgba) {
    const str = String(n);
    for (let i = 0; i < str.length; i++) {
        const g = DIG[+str[i]];
        for (let k = 0; k < 15; k++) if (g[k] === "1") for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) setPixel(img, x + i * 4 * s + (k % 3) * s + dx, y + Math.floor(k / 3) * s + dy, rgba);
    }
}

const topOf = (id) => {
    const f = new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root);
    return existsSync(f) ? decodePNG(readFileSync(f)) : undefined;
};

// hashes of every gen top, for duplicates
const hashes = new Map();
for (const f of readdirSync(new URL("RP/textures/blocks/sg_gen/", root))) {
    if (!f.endsWith("_top.png")) continue;
    const img = decodePNG(readFileSync(new URL(`RP/textures/blocks/sg_gen/${f}`, root)));
    const h = createHash("sha1").update(img.px).digest("hex");
    hashes.set(h, [...(hashes.get(h) ?? []), f.replace(/_top\.png$/, "")]);
}

const S = 6;
const T = 16 * S;
const CELL_W = 3 * T + 2 * 4 + 24;
const CELL_H = T + 26;
const PER_ROW = 3;
const PER_PART = 21;
const report = [];
for (let part = 0; part * PER_PART < slice.length; part++) {
    const ids = slice.slice(part * PER_PART, (part + 1) * PER_PART);
    const rows = Math.ceil(ids.length / PER_ROW);
    const img = filled(PER_ROW * CELL_W + 8, rows * CELL_H + 8, [40, 40, 48, 255]);
    ids.forEach((id, i) => {
        const idx = part * PER_PART + i;
        const x0 = 8 + (i % PER_ROW) * CELL_W;
        const y0 = 4 + Math.floor(i / PER_ROW) * CELL_H;
        drawNum(img, idx, x0, y0, 3, [255, 230, 90, 255]);
        const g = byId.get(id);
        const top = topOf(id);
        if (top) blit(img, top, x0, y0 + 20, S);
        const faces = g ? facesOf(v, g.block) : undefined;
        let bref = faces ? readTerrain(v, faces.up) : undefined;
        if (bref && (bref.w !== 16 || bref.h !== 16)) bref = undefined;
        const ch = filled(T, T, [90, 90, 100, 255]);
        blit(img, ch, x0 + T + 4, y0 + 20, 1);
        if (bref) blit(img, bref, x0 + T + 4, y0 + 20, S);
        const pid = String(g?.product ?? "").replace(/^minecraft:/, "");
        let iref = readItem(v, pid);
        if (iref && (iref.w > 32 || iref.h > 32)) iref = undefined;
        blit(img, filled(T, T, [139, 139, 139, 255]), x0 + 2 * T + 8, y0 + 20, 1);
        if (iref) blit(img, iref, x0 + 2 * T + 8, y0 + 20, iref.w === 16 ? S : Math.max(1, Math.floor(T / iref.w)));
        // automatic checks
        const probs = [];
        if (!top) probs.push("top missing");
        else {
            if (top.w !== 16 || top.h !== 16) probs.push(`top is ${top.w}x${top.h}`);
            let mag = 0;
            let transparent = 0;
            const cols = new Set();
            for (let p = 0; p < top.px.length; p += 4) {
                const [r, gg, b, a] = top.px.subarray(p, p + 4);
                if (r > 240 && gg < 20 && b > 240) mag++;
                if (a < 255) transparent++;
                cols.add((r << 16) | (gg << 8) | b);
            }
            if (mag) probs.push(`${mag} magenta px`);
            if (transparent) probs.push(`${transparent} non-opaque px (render_method opaque)`);
            if (cols.size < 8) probs.push(`only ${cols.size} colours`);
            const h = createHash("sha1").update(top.px).digest("hex");
            const same = (hashes.get(h) ?? []).filter((x) => x !== id);
            if (same.length) probs.push(`identical top to: ${same.join(",")}`);
        }
        const key = `sg_gen_${id}_top`;
        const te = terrain[key];
        if (!te) probs.push(`terrain_texture key ${key} missing`);
        else if (te.textures !== `textures/blocks/sg_gen/${id}_top`) probs.push(`terrain key points at ${JSON.stringify(te.textures)}`);
        const bj = new URL(`BP/blocks/genblocks/${id}.json`, root);
        if (!existsSync(bj)) probs.push("block json missing");
        else {
            const mi = JSON.parse(readFileSync(bj, "utf8"))["minecraft:block"].components["minecraft:material_instances"];
            if (mi?.up?.texture !== key) probs.push(`block up texture = ${mi?.up?.texture}`);
            if (mi?.["*"]?.texture !== "sg_gen_machine") probs.push(`block side texture = ${mi?.["*"]?.texture}`);
        }
        if (!bref) probs.push("(no vanilla block up-face ref)");
        report.push(`${idx} ${id}: ${probs.join("; ") || "auto-ok"}`);
    });
    const out = new URL(`tools/review/sheet_${SLICE + 1}_p${part + 1}.png`, root);
    writeFileSync(out, encodePNG(img));
}
console.log(report.join("\n"));

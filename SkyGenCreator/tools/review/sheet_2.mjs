// Review contact sheet for one slice: each gen's top at 6x, with the vanilla block face (north, 3x)
// and the vanilla item icon of its product (3x, when the item atlas has one) beside it, labelled with
// the gen's index in the slice. Writes tools/review/sheet_<n>_<part>.png (24 gens per part).
// Usage: node tools/review/sheet_2.mjs [sliceIndex=1]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { decodePNG, encodePNG, blit, filled } from "../img.mjs";
import { loadVanilla, facesOf, readTerrain, readItem } from "../genblock_lib.mjs";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 1);
const VAN = "C:/Users/Jordan/AppData/Local/Temp/claude/C--Users-Jordan-AppData-Roaming-Minecraft-Bedrock-Users-Shared-games-com-mojang/ef4fe26d-9b3e-4894-93d5-a952e35e34b6/scratchpad/vanilla/merged";
const v = loadVanilla(VAN);
const ids = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const types = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));

// 3x5 digits
const FONT = {
    0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001",
    5: "111100111001111", 6: "111100111101111", 7: "111001001001001", 8: "111101111101111", 9: "111101111001111",
};
function text(img, str, x, y, s = 2, rgba = [255, 255, 255, 255]) {
    for (const ch of String(str)) {
        const g = FONT[ch];
        if (g) for (let i = 0; i < 15; i++) if (g[i] === "1") blit(img, filled(1, 1, rgba), x + (i % 3) * s, y + Math.floor(i / 3) * s, s);
        x += 4 * s;
    }
}
const short = (id) => String(id ?? "").replace(/^minecraft:/, "");
const ITEM_ALIAS = { oak_sign: "sign", bed: "bed#0", spruce_door: "door_spruce", birch_door: "door_birch", jungle_door: "door_jungle", acacia_door: "door_acacia", dark_oak_door: "door_darkoak" };
function vanillaItem(product) {
    const p = short(product);
    for (const k of [ITEM_ALIAS[p], p].filter(Boolean)) {
        try {
            const img = readItem(v, k);
            if (img) return img;
        } catch {}
    }
    return undefined;
}
function vanillaFace(block) {
    const f = facesOf(v, block);
    if (!f) return undefined;
    try {
        return readTerrain(v, f.north);
    } catch {
        return undefined;
    }
}

const COLS = 6, PER = 24, CW = 162, CH = 122;
for (let part = 0; part * PER < ids.length; part++) {
    const chunk = ids.slice(part * PER, (part + 1) * PER);
    const rows = Math.ceil(chunk.length / COLS);
    const img = filled(COLS * CW, rows * CH, [40, 44, 60, 255]);
    chunk.forEach((id, k) => {
        const i = part * PER + k;
        const x = (k % COLS) * CW + 4, y = Math.floor(k / COLS) * CH + 2;
        text(img, i, x, y);
        const t = types.get(id);
        const file = new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root);
        if (existsSync(file)) blit(img, decodePNG(readFileSync(file)), x, y + 14, 6);
        else blit(img, filled(16, 16, [255, 0, 255, 255]), x, y + 14, 6);
        const it = vanillaItem(t?.product);
        if (it) blit(img, it.w > 16 ? it : it, x + 100, y + 14, Math.max(1, Math.floor(48 / it.w)));
        const face = vanillaFace(t?.block);
        if (face) blit(img, face, x + 100, y + 64, Math.max(1, Math.floor(48 / face.w)));
    });
    const out = new URL(`tools/review/sheet_${SLICE + 1}_${part}.png`, root);
    writeFileSync(out, encodePNG(img));
    console.log("wrote", out.pathname);
}

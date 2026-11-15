// Writes the Class Forge's Upgrade Dust items (BOSSES_CONTRACT.md) from BP/scripts/classes/data.js, one
// per class, so they always follow the class list:
//   BP/items/class_dust_<id>.json               sg:dust_<id>, "<class colour><Class> Dust", stack 64, items tab
//   RP/textures/items/class_dust/dust_<id>.png  16x16 pixel art: a small shaded pile of glowing dust in
//                                               the class colour, a soft glow and a few sparkles above it
//   RP/textures/item_texture.json               the "sg_dust_<id>" keys (every other key untouched)
// Idempotent: a file is only written when its content changes. Files and atlas keys of a class no longer
// in data.js are removed (only the sg_dust_* / class_dust_* ones). Lore ("Class Forge upgrades",
// "<Class> only") is set on the stacks by classes/forge.js dustStack - an item JSON has no lore.
// Run from ROOT after data.js changes:
//   node tools/gen_class_dust.mjs [--preview <file.png>]   (the preview: all icons at 12x, for a look)
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { blank, encodePNG, filled, blit, over, setPixel } from "./img.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ITEMS = join(ROOT, "BP/items");
const ICON_DIR = join(ROOT, "RP/textures/items/class_dust");
const ATLAS = join(ROOT, "RP/textures/item_texture.json");
const { CLASSES } = await import(pathToFileURL(join(ROOT, "BP/scripts/classes/data.js")).href);

// The chat colours of the § codes the classes use (Minecraft's own values, gold warmed a little).
const CODE_RGB = {
    0: [0, 0, 0], 1: [0, 0, 170], 2: [0, 170, 0], 3: [0, 170, 170], 4: [170, 0, 0], 5: [170, 0, 170],
    6: [255, 176, 20], 7: [178, 178, 190], 8: [85, 85, 85], 9: [85, 85, 255], a: [85, 255, 85], b: [85, 255, 255],
    c: [255, 85, 85], d: [255, 85, 255], e: [255, 255, 85], f: [255, 255, 255],
};
const SHADOW = [34, 16, 52]; // shading leans cool (purple-dark), highlights warm-white
const LIGHT = [255, 252, 232];

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgba = (rgb, a = 255) => [...rgb, a];

// The pile: the top row of each column x (the base is row 14), a rounded mound 12 wide and 6 tall
// with a little peak left of centre.
const TOP = { 2: 13, 3: 12, 4: 11, 5: 10, 6: 10, 7: 9, 8: 9, 9: 10, 10: 10, 11: 11, 12: 12, 13: 13 };
const BASE = 14;
const inPile = (x, y) => TOP[x] !== undefined && y >= TOP[x] && y <= BASE;

// A fixed per-pixel hash, so every class's pile has the same grain (only the colours differ).
function hash(x, y) {
    let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function dustIcon(rgb) {
    const tone = [
        mix(rgb, SHADOW, 0.7), // 0 outline
        mix(rgb, SHADOW, 0.42), // 1 shade
        mix(rgb, SHADOW, 0.15), // 2 mid
        mix(rgb, LIGHT, 0.3), // 3 lit
        mix(rgb, LIGHT, 0.72), // 4 glint
    ];
    const img = blank(16, 16);
    // glow: the class colour, faint, around the top and sides of the pile
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            if (inPile(x, y) || y > BASE) continue;
            let d = 9;
            for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) if (inPile(px, py)) d = Math.min(d, Math.hypot(px - x, py - y));
            // it rises off the pile: nothing spreads along the ground at its foot
            if (d <= 1 && y < BASE - 1) setPixel(img, x, y, rgba(mix(rgb, LIGHT, 0.2), 96));
            else if (d <= 2.3 && y < BASE - 3) setPixel(img, x, y, rgba(rgb, 44));
        }
    }
    // the pile, lit from the top left
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            if (!inPile(x, y)) continue;
            const edgeSide = !inPile(x - 1, y) || !inPile(x + 1, y);
            const surface = !inPile(x, y - 1);
            let t;
            if (y === BASE) t = 0;
            else if (surface) t = x <= 8 ? 3 : 2;
            else if (edgeSide) t = x < 8 ? 1 : 0;
            else {
                const depth = y - TOP[x]; // rows under the surface
                const side = (x - 7.5) / 6; // -1 left (lit) .. 1 right (shade)
                const v = 2.6 - depth * 0.35 - side * 0.9 + (hash(x, y) - 0.5) * 0.9;
                t = Math.max(1, Math.min(3, Math.round(v)));
            }
            setPixel(img, x, y, rgba(tone[t]));
        }
    }
    // grains: glints on the lit slope, a few dark specks lower right
    for (const [x, y] of [[4, 12], [6, 11], [7, 10], [5, 13], [8, 12]]) setPixel(img, x, y, rgba(tone[4]));
    for (const [x, y] of [[10, 12], [11, 13], [9, 13]]) setPixel(img, x, y, rgba(tone[1]));
    // sparkles rising from it: a plus with a white-hot centre, and two single motes
    const spark = (x, y, arm) => {
        setPixel(img, x, y, rgba(tone[4]));
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) setPixel(img, x + dx, y + dy, rgba(mix(rgb, LIGHT, 0.35), arm));
    };
    spark(4, 5, 200);
    spark(11, 3, 150);
    setPixel(img, 13, 7, rgba(tone[3], 220));
    setPixel(img, 8, 5, rgba(tone[3], 170));
    setPixel(img, 2, 9, rgba(rgb, 120));
    return img;
}

function colourOf(c) {
    const code = /^§([0-9a-f])/i.exec(c.color ?? "")?.[1]?.toLowerCase();
    return CODE_RGB[code] ?? CODE_RGB.f;
}

function itemJson(c) {
    return {
        format_version: "1.21.60",
        "minecraft:item": {
            description: { identifier: `sg:dust_${c.id}`, menu_category: { category: "items" } },
            components: {
                "minecraft:icon": { textures: { default: `sg_dust_${c.id}` } },
                "minecraft:display_name": { value: `${c.color}${c.name} Dust` },
                "minecraft:max_stack_size": 64,
            },
        },
    };
}

function writeIfChanged(path, data) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (existsSync(path) && readFileSync(path).equals(buf)) return false;
    writeFileSync(path, buf);
    console.log(`wrote ${path.slice(ROOT.length).replaceAll("\\", "/")}`);
    return true;
}

mkdirSync(ICON_DIR, { recursive: true });
const ids = new Set(CLASSES.map((c) => c.id));
const icons = [];
for (const c of CLASSES) {
    const img = dustIcon(colourOf(c));
    icons.push(img);
    writeIfChanged(join(ICON_DIR, `dust_${c.id}.png`), encodePNG(img));
    writeIfChanged(join(ITEMS, `class_dust_${c.id}.json`), `${JSON.stringify(itemJson(c), null, 2)}\n`);
}
// Classes that are gone: their dust files go too.
for (const name of readdirSync(ITEMS)) {
    const m = /^class_dust_([a-z_]+)\.json$/.exec(name);
    if (m && !ids.has(m[1])) {
        unlinkSync(join(ITEMS, name));
        console.log(`removed BP/items/${name}`);
    }
}
for (const name of readdirSync(ICON_DIR)) {
    const m = /^dust_([a-z_]+)\.png$/.exec(name);
    if (m && !ids.has(m[1])) {
        unlinkSync(join(ICON_DIR, name));
        console.log(`removed RP/textures/items/class_dust/${name}`);
    }
}

// Atlas: set our keys, drop our stale ones, leave every other key as it is and where it is.
const atlasText = readFileSync(ATLAS, "utf8");
const atlas = JSON.parse(atlasText);
for (const key of Object.keys(atlas.texture_data)) {
    const m = /^sg_dust_([a-z_]+)$/.exec(key);
    if (m && !ids.has(m[1])) delete atlas.texture_data[key];
}
for (const c of CLASSES) atlas.texture_data[`sg_dust_${c.id}`] = { textures: `textures/items/class_dust/dust_${c.id}` };
const next = `${JSON.stringify(atlas, null, 2)}\n`;
if (next !== atlasText) {
    writeFileSync(ATLAS, next);
    console.log("updated RP/textures/item_texture.json");
}

// --preview <file>: every icon at 12x on a dark and a light tile, side by side.
const at = process.argv.indexOf("--preview");
if (at > 0 && process.argv[at + 1]) {
    const S = 12;
    const sheet = filled(icons.length * (16 * S + 8) + 8, 2 * (16 * S + 8) + 8, [255, 255, 255, 255]);
    icons.forEach((img, i) => {
        for (const [row, bg] of [[0, [48, 44, 56, 255]], [1, [198, 198, 198, 255]]]) {
            const tile = filled(16 * S, 16 * S, bg);
            const big = blank(16 * S, 16 * S);
            blit(big, img, 0, 0, S);
            over(tile, big);
            blit(sheet, tile, 8 + i * (16 * S + 8), 8 + row * (16 * S + 8));
        }
    });
    writeFileSync(process.argv[at + 1], encodePNG(sheet));
    console.log(`preview: ${process.argv[at + 1]}`);
}
console.log(`${CLASSES.length} classes: ${CLASSES.length} dust items and icons.`);

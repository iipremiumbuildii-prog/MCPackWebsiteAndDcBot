// tools/genblock_lib.mjs - reads the vanilla textures for the gen blocks (tools/make_genblocks.mjs and
// tools/verify_genblocks.mjs). Every gen block looks exactly like the vanilla block it is a generator of:
// its six faces are that block's own vanilla textures (facesOf, readTerrain - coloured as the atlas says,
// first variation, first frame), made 16x16 (to16); a block with no usable block texture wears its vanilla
// item icon. Reads the MERGED view of the game's stacked packs: scratchpad vanilla/layer.mjs for
// blocks.json, terrain_texture.json and textures/blocks, vanilla/layer_items.mjs for item_texture.json
// and textures/items.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { blank, decodeImage, firstFrame, pixel, setPixel, copyImage } from "./img.mjs";

export function loadVanilla(dir) {
    const itemsFile = join(dir, "item_texture.json");
    return {
        dir,
        blocks: JSON.parse(readFileSync(join(dir, "blocks.json"), "utf8")),
        terrain: JSON.parse(readFileSync(join(dir, "terrain_texture.json"), "utf8")).texture_data,
        items: existsSync(itemsFile) ? JSON.parse(readFileSync(itemsFile, "utf8")).texture_data : {},
    };
}

// Block ids whose blocks.json entry still uses an older key. The old camelCase keys (seaLantern,
// tripWire...) are also found by name: sea_lantern -> "sealantern" = "seaLantern" squashed.
const BLOCKS_JSON_KEY = { grass_block: "grass" };
const squash = (s) => s.toLowerCase().replace(/_/g, "");
const camelKeys = new WeakMap(); // v.blocks -> Map(squashed camelCase key -> key)

export function blockEntry(v, blockId) {
    const id = String(blockId).replace(/^minecraft:/, "");
    const direct = v.blocks[id] ?? v.blocks[BLOCKS_JSON_KEY[id]];
    if (direct) return direct;
    let keys = camelKeys.get(v.blocks);
    if (!keys) camelKeys.set(v.blocks, (keys = new Map(Object.keys(v.blocks).filter((k) => /[A-Z]/.test(k)).map((k) => [squash(k), k]))));
    const old = keys.get(squash(id));
    return old ? v.blocks[old] : undefined;
}

/** The sound vanilla's blocks.json gives a block (undefined when it lists none: the game's default, stone). */
export function vanillaSound(v, blockId) {
    return blockEntry(v, blockId)?.sound;
}

// blocks.json "textures" -> { up, down, north, south, east, west } short names (side fills the four).
// Falls back to a texture short name equal to the id when blocks.json has no usable entry.
export function facesOf(v, blockId) {
    const id = String(blockId).replace(/^minecraft:/, "");
    const e = blockEntry(v, id);
    // "carried" textures are the pre-coloured inventory look (grass is grey until the biome tints it).
    const t = e?.carried_textures ?? e?.textures ?? (v.terrain[id] ? id : undefined);
    if (!t) return undefined;
    if (typeof t === "string") return { up: t, down: t, north: t, south: t, east: t, west: t };
    const side = t.side ?? t.north ?? t.up;
    return {
        up: t.up ?? side,
        down: t.down ?? side,
        north: t.north ?? side,
        south: t.south ?? side,
        east: t.east ?? side,
        west: t.west ?? side,
    };
}

// One variation of an atlas entry: { path, tint, overlay } (tint_color / overlay_color when present).
function atlasEntry(atlas, name, index = 0) {
    const e = atlas[name];
    if (!e) return undefined;
    let t = e.textures;
    if (Array.isArray(t)) t = t[Math.min(index, t.length - 1)];
    if (typeof t === "string") return { path: t };
    if (t && typeof t === "object" && typeof t.path === "string") return { path: t.path, tint: t.tint_color, overlay: t.overlay_color };
    return undefined;
}

// "name" or "name#index" -> texture path, from the terrain atlas (or `atlas`, e.g. v.items).
export function pathOf(v, spec, atlas = v.terrain) {
    const [name, idx] = String(spec).split("#");
    return atlasEntry(atlas, name, Number(idx ?? 0))?.path;
}

export function readTexture(v, path) {
    for (const ext of [".png", ".tga"]) {
        const file = join(v.dir, path + ext);
        if (existsSync(file)) return firstFrame(decodeImage(readFileSync(file), file));
    }
    return undefined;
}

const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16));

// tint_color multiplies the whole texture; overlay_color multiplies only the pixels the texture's
// alpha marks as overlay (grass_side: alpha 0 = dirt, else the grey grass edge) and makes it opaque.
function applyColour(img, { tint, overlay }) {
    if (!img || (!tint && !overlay)) return img;
    const out = copyImage(img);
    const c = hexRGB(tint ?? overlay);
    for (let i = 0; i < out.px.length; i += 4) {
        if (tint) {
            for (let k = 0; k < 3; k++) out.px[i + k] = Math.round((out.px[i + k] * c[k]) / 255);
        } else {
            const a = out.px[i + 3] / 255;
            for (let k = 0; k < 3; k++) out.px[i + k] = Math.round(out.px[i + k] * (1 - a) + ((out.px[i + k] * c[k]) / 255) * a);
            out.px[i + 3] = 255;
        }
    }
    return out;
}

// "name" or "name#index" (a variation) from the terrain atlas, coloured as the atlas says.
export function readTerrain(v, spec) {
    const [name, idx] = String(spec).split("#");
    const e = atlasEntry(v.terrain, name, Number(idx ?? 0));
    return e && applyColour(readTexture(v, e.path), e);
}

// "name" or "name#index" from the item atlas.
export function readItem(v, spec) {
    const [name, idx] = String(spec).split("#");
    const e = atlasEntry(v.items, name, Number(idx ?? 0));
    return e && applyColour(readTexture(v, e.path), e);
}

// A texture multiplied by one colour (greyscale water, biome-grey leaves...).
export function tinted(img, hex) {
    return applyColour(img, { tint: hex });
}

// A w x h box of `img` sampled to n x n at pixel centres, floor((d + 0.5) * w / n) (nearest).
export function cropScale(img, x, y, w, h, n = 16) {
    const o = { w: n, h: n, px: new Uint8Array(n * n * 4) };
    for (let dy = 0; dy < n; dy++) {
        for (let dx = 0; dx < n; dx++) {
            const s = ((y + Math.floor(((dy + 0.5) * h) / n)) * img.w + x + Math.floor(((dx + 0.5) * w) / n)) * 4;
            o.px.set(img.px.subarray(s, s + 4), (dy * n + dx) * 4);
        }
    }
    return o;
}

// --- what kind of picture a texture is ----------------------------------------------------------

export function alphaStats(img) {
    let opaque = 0;
    let clear = 0;
    let partial = 0;
    for (let i = 3; i < img.px.length; i += 4) {
        if (img.px[i] === 255) opaque++;
        else if (img.px[i] === 0) clear++;
        else partial++;
    }
    const n = img.w * img.h;
    return { opaque: opaque / n, clear: clear / n, partial: partial / n };
}

// "block" (opaque, or nearly: leaves), "glass" (mostly see-through colour) or "sprite" (an icon).
export function classify(img) {
    const s = alphaStats(img);
    if (s.opaque + s.partial >= 0.999 && s.partial < 0.25) return "block";
    if (s.partial >= 0.25) return "glass";
    if (s.opaque >= 0.8) return "block";
    return "sprite";
}

// --- colour -----------------------------------------------------------------------------------------

export function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l];
}

// The colour a texture is known by: the mean of its most colourful pixels when it has any (the gems
// in an ore, the green on grass), otherwise its plain mean colour. Used for the block's map colour.
export function signatureColor(images) {
    const px = [];
    for (const img of images) {
        for (let i = 0; i < img.px.length; i += 4) {
            if (img.px[i + 3] < 128) continue;
            const [, s, l] = rgbToHsl(img.px[i], img.px[i + 1], img.px[i + 2]);
            px.push({ r: img.px[i], g: img.px[i + 1], b: img.px[i + 2], s: s * Math.min(1, 4 * l * (1 - l)) });
        }
    }
    if (!px.length) return [128, 128, 128];
    const mean = (list) => [0, 1, 2].map((k) => list.reduce((a, p) => a + [p.r, p.g, p.b][k], 0) / list.length);
    const colourful = px.filter((p) => p.s > 0.35);
    if (colourful.length >= Math.max(4, px.length * 0.04)) return mean(colourful);
    return mean(px);
}

export const hexOf = (rgb) => "#" + rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");

// --- the 16x16 face ---------------------------------------------------------------------------------

// Any texture -> 16x16: a non-square one keeps its top-left square (the first frame of a strip), then it
// is sampled to 16x16 at pixel centres (nearest: a 32x32 texture keeps every other pixel).
export function to16(img) {
    const n = Math.min(img.w, img.h);
    if (img.w === 16 && img.h === 16) return img;
    return cropScale(img, 0, 0, n, n, 16);
}

// How a face must be drawn: "opaque" (every pixel solid), "alpha_test" (only fully clear or fully solid
// pixels: doors, leaves, flowers) or "blend" (partly see-through pixels: stained glass, ice, honey).
export function renderMethodOf(img) {
    const s = alphaStats(img);
    if (s.partial > 0) return "blend";
    return s.clear > 0 ? "alpha_test" : "opaque";
}

// One render_method for a whole block (Bedrock may mis-render a block whose faces differ): the most
// permissive its faces need - blend over alpha_test over opaque (a solid face looks the same either way).
const RENDER_ORDER = ["opaque", "alpha_test", "blend"];
export const blockRenderMethod = (methods) => methods.reduce((a, b) => (RENDER_ORDER.indexOf(b) > RENDER_ORDER.indexOf(a) ? b : a), "opaque");

// True when a face would show nothing (every pixel fully clear).
export const isClear = (img) => alphaStats(img).clear === 1;

// The number of magenta pixels (the game's "missing texture" colour) in an image.
export function magentaCount(img) {
    let n = 0;
    for (let i = 0; i < img.px.length; i += 4) if (img.px[i + 3] > 0 && img.px[i] > 240 && img.px[i + 1] < 16 && img.px[i + 2] > 240) n++;
    return n;
}

// The same picture, pixel for pixel.
export const samePixels = (a, b) => !!a && !!b && a.w === b.w && a.h === b.h && Buffer.compare(Buffer.from(a.px), Buffer.from(b.px)) === 0;

// --- preview ----------------------------------------------------------------------------------------

/**
 * A 2:1 isometric cube: `top` on top, `side` on the two visible sides (shaded like the game's
 * default lighting). S = screen pixels per texel. Transparent background; see-through texels stay see-through.
 */
export function isoCube(top, side, S = 2) {
    const W = Math.ceil(32 * S) + 2;
    const H = Math.ceil(32 * S) + 2;
    const o = blank(W, H);
    const cx = W / 2;
    const put = (sx, sy, c, f) => c[3] && setPixel(o, sx, sy, [c[0] * f, c[1] * f, c[2] * f, c[3]].map(Math.round));
    for (let sy = 0; sy < H; sy++) {
        for (let sx = 0; sx < W; sx++) {
            const X = (sx + 0.5 - cx) / S;
            const Y = (sy + 0.5) / S;
            const u = (X + 2 * Y) / 2;
            const w = (2 * Y - X) / 2;
            if (u >= 0 && u < 16 && w >= 0 && w < 16) {
                put(sx, sy, pixel(top, Math.floor(u), Math.floor(w)), 1);
            } else if (X < 0) {
                const a = 16 + X;
                const t = Y - (a + 16) / 2;
                if (a >= 0 && a < 16 && t >= 0 && t < 16) put(sx, sy, pixel(side, Math.floor(a), Math.floor(t)), 0.8);
            } else {
                const b = X;
                const t = Y - (32 - b) / 2;
                if (b >= 0 && b < 16 && t >= 0 && t < 16) put(sx, sy, pixel(side, Math.floor(b), Math.floor(t)), 0.62);
            }
        }
    }
    return o;
}

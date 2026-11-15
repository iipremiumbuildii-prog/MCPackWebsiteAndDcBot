// PNG step of the dist build: png_opt.mjs (lossless, pixel-identical, never bigger) behind a
// content-hash cache, so a rebuild only pays for PNGs that changed.
//
//   dist_cache/png/<recipe>/<sha1 of the source PNG>.png    the optimised bytes
//   dist_cache/png/<recipe>/<sha1 of the source PNG>.same   marker: nothing smaller verified, ship the source
//
// <recipe> is a hash of png_opt.mjs, tools/img.mjs and the options below, so changing the optimiser or
// its options starts a fresh folder (older recipe folders are deleted). A cache hit is not trusted
// blindly: the cached file is decoded again (both decoders) and must give the source's exact RGBA,
// or it is recomputed. dist_cache/ is a build side-product, never shipped.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG } from "../img.mjs";
import { ROOT, sha1 } from "./lib_fs.mjs";
import { DEFAULTS, decodeRgba, optimizePngDetailed } from "./png_opt.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const PNG_CACHE = join(ROOT, "dist_cache", "png");

// Output colour types are limited to ones the game's own texture path ships (checked in the 1.26.52
// install): 8-bit RGBA, 8-bit RGB (ray_tracing/look_up_tables.png, pack icons) and 8-bit palette with
// tRNS (skin_packs/vanilla/*.png, renderer/caustics.png). Greyscale and 1/2/4-bit only appear under
// gui/dist (the HTML UI), so they are off: { grey: false } costs about 0.7 KB of download.
export const PNG_OPTIONS = Object.freeze({ grey: false, lowDepth: false });
export const ALLOWED_TYPES = Object.freeze({ 2: [8], 3: [8], 6: [8] }); // colour type -> bit depths

export function recipe() {
    const h = createHash("sha1");
    for (const f of [join(HERE, "png_opt.mjs"), join(HERE, "..", "img.mjs")]) h.update(readFileSync(f));
    h.update(JSON.stringify({ ...DEFAULTS, ...PNG_OPTIONS, extraDeflate: null }));
    return h.digest("hex").slice(0, 12);
}

const samePixels = (a, b) => a.w === b.w && a.h === b.h && Buffer.from(a.px.buffer, a.px.byteOffset, a.px.length).equals(Buffer.from(b.px.buffer, b.px.byteOffset, b.px.length));

// Cached output must decode (both decoders) to the source's pixels and use an allowed colour type.
function stillGood(cached, src) {
    try {
        const want = decodeRgba(src);
        const got = decodeRgba(cached);
        if (!ALLOWED_TYPES[got.info.ctype]?.includes(got.info.depth)) return false;
        return cached.length < src.length && samePixels(want, got) && samePixels(want, decodePNG(cached));
    } catch {
        return false;
    }
}

function writeAtomic(path, data) {
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, data);
    renameSync(tmp, path);
}

// -> optimise(buf) => { data, note, cached }, plus stats { hits, misses, rejected }.
export function pngCache({ dir = PNG_CACHE, enabled = true } = {}) {
    const id = recipe();
    const folder = join(dir, id);
    const stats = { recipe: id, hits: 0, misses: 0, rejected: 0 };
    if (enabled) {
        mkdirSync(folder, { recursive: true });
        for (const old of readdirSync(dir)) if (old !== id) rmSync(join(dir, old), { recursive: true, force: true });
    }
    function optimise(buf) {
        const key = sha1(buf);
        const png = join(folder, `${key}.png`);
        const same = join(folder, `${key}.same`);
        if (enabled && existsSync(same)) {
            stats.hits++;
            return { data: buf, note: "original already smallest (cached)", cached: true };
        }
        if (enabled && existsSync(png)) {
            const data = readFileSync(png);
            if (stillGood(data, buf)) {
                stats.hits++;
                return { data, note: undefined, cached: true };
            }
            stats.rejected++;
        }
        stats.misses++;
        const r = optimizePngDetailed(buf, PNG_OPTIONS);
        if (enabled) {
            if (r.data === buf) writeAtomic(same, Buffer.alloc(0));
            else writeAtomic(png, r.data);
        }
        return { ...r, cached: false };
    }
    return { optimise, stats };
}

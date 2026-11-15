// tools/review/artscan_1.mjs - READ-ONLY, all gens: tops drawn from an ITEM icon that is not the item the
// gen drops (e.g. a crop gen whose top shows the produce while it drops seeds), art.product that
// disagrees with the roster, and clear-glass style tops that are mostly bare slot plate.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { decodePNG } from "../img.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const art = JSON.parse(readFileSync(join(root, "tools/genblocks_art.json"), "utf8"));
const items = JSON.parse(readFileSync(join(root, "..", "vanilla", "merged", "item_texture.json"), "utf8")).texture_data;
const pathOfItem = (spec) => {
    const [name, idx] = spec.split("#");
    let t = items[name]?.textures;
    if (Array.isArray(t)) t = t[Math.min(Number(idx ?? 0), t.length - 1)];
    return typeof t === "string" ? t : t?.path;
};
// item_texture keys -> the item ids they are the icon of, by path basename heuristics
for (const t of DEFAULT_GEN_TYPES) {
    const a = art[t.id];
    const drop = GEN_DROPS[t.id]?.item ?? t.product;
    const short = drop.replace(/^minecraft:/, "");
    const notes = [];
    if (!a) notes.push("NO ART ENTRY");
    else {
        if (a.product && a.product !== t.product) notes.push(`art.product=${a.product} roster=${t.product}`);
        const m = /^item:([^|]+)/.exec(a.source ?? "");
        if (m) {
            const key = m[1];
            const p = pathOfItem(key) ?? "?";
            const base = p.split("/").pop();
            const k0 = key.split("#")[0];
            const match = k0 === short || base === short || base.includes(short) || short.includes(base) || short.includes(k0) || k0.includes(short);
            if (!match) notes.push(`top from item:${key} (${base}) but drops ${short}`);
        }
    }
    const f = join(root, "RP/textures/blocks/sg_gen", `${t.id}_top.png`);
    if (existsSync(f)) {
        const img = decodePNG(readFileSync(f));
        let plate = 0;
        for (let y = 2; y < 14; y++)
            for (let x = 2; x < 14; x++) {
                const i = (y * 16 + x) * 4;
                if (img.px[i] === 0x8b && img.px[i + 1] === 0x8b && img.px[i + 2] === 0x8b) plate++;
            }
        if (plate > 0.9 * 144) notes.push(`top is ${plate}/144 bare slot grey`);
    } else notes.push("NO TOP FILE");
    if (notes.length) console.log(`${t.id.padEnd(28)} ${notes.join("; ")}`);
}

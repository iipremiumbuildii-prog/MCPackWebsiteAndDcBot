// tools/review/gather_1.mjs - READ-ONLY: collects everything about the gens of review slice 1 (index 0)
// into tools/review/data_1.json and prints a compact table. Usage: node tools/review/gather_1.mjs [sliceIndex]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { requiredTool, toolFor } from "../../BP/scripts/gens/tools.js";
import { DEFAULT_PRICES } from "../../BP/scripts/eco/price_table.js";
import { decodePNG } from "../img.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const sliceIdx = Number(process.argv[2] ?? 0);
const slice = JSON.parse(readFileSync(join(here, "slices.json"), "utf8"))[sliceIdx];

let vd = {};
try {
    vd = await import("../../check/node_modules/@minecraft/vanilla-data/lib/index.js");
} catch (e) {
    console.log("vanilla-data not importable:", e.message);
}
const itemIds = new Set(Object.values(vd.MinecraftItemTypes ?? {}));
const blockIds = new Set(Object.values(vd.MinecraftBlockTypes ?? {}));

const lang = new Map();
for (const line of readFileSync(join(root, "RP/texts/en_US.lang"), "utf8").split(/\r?\n/)) {
    const m = /^([^#=][^=]*)=(.*)$/.exec(line);
    if (m) lang.set(m[1].trim(), m[2].replace(/\t#.*$/, "").trim());
}
const terrain = JSON.parse(readFileSync(join(root, "RP/textures/terrain_texture.json"), "utf8")).texture_data;
const art = JSON.parse(readFileSync(join(root, "tools/genblocks_art.json"), "utf8"));
const catalog = new Map();
for (const f of ["catalog_a.json", "catalog_b.json"]) {
    for (const e of JSON.parse(readFileSync(join(root, "tools/usg", f), "utf8"))) catalog.set(e.usg, e);
}
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));

// who else makes the same item
const makers = new Map();
for (const t of DEFAULT_GEN_TYPES) {
    const it = GEN_DROPS[t.id]?.item ?? t.product;
    if (!makers.has(it)) makers.set(it, []);
    makers.get(it).push(t.id);
}

// top-texture hashes across ALL gens for duplicate detection
const topHash = new Map();
for (const t of DEFAULT_GEN_TYPES) {
    const f = join(root, "RP/textures/blocks/sg_gen", `${t.id}_top.png`);
    if (existsSync(f)) topHash.set(t.id, readFileSync(f).toString("base64"));
}
const pxHash = (id) => {
    const f = join(root, "RP/textures/blocks/sg_gen", `${id}_top.png`);
    if (!existsSync(f)) return undefined;
    const img = decodePNG(readFileSync(f));
    return Buffer.from(img.px).toString("base64");
};
const pxHashes = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, pxHash(t.id)]));

const out = [];
for (const id of slice) {
    const t = byId.get(id);
    const d = GEN_DROPS[id];
    const bj = join(root, "BP/blocks/genblocks", `${id}.json`);
    const block = existsSync(bj) ? JSON.parse(readFileSync(bj, "utf8"))["minecraft:block"] : undefined;
    const comps = block?.components ?? {};
    const tags = Object.keys(comps).filter((k) => k.startsWith("tag:"));
    const mi = comps["minecraft:material_instances"] ?? {};
    const upTex = mi.up?.texture;
    const upPath = terrain[upTex]?.textures;
    const topFile = join(root, "RP/textures/blocks/sg_gen", `${id}_top.png`);
    let img;
    let stats = {};
    if (existsSync(topFile)) {
        img = decodePNG(readFileSync(topFile));
        let transp = 0;
        let magenta = 0;
        let black = 0;
        const colours = new Set();
        for (let i = 0; i < img.px.length; i += 4) {
            const [r, g, b, a] = img.px.subarray(i, i + 4);
            if (a < 255) transp++;
            if (r > 200 && g < 60 && b > 200) magenta++;
            if (r + g + b < 30) black++;
            colours.add((r << 16) | (g << 8) | b);
        }
        stats = { w: img.w, h: img.h, transp, magenta, black, colours: colours.size };
    }
    const dupTops = [...pxHashes].filter(([o, h]) => o !== id && h && h === pxHashes.get(id)).map(([o]) => o);
    const need = toolFor(t?.block);
    const req = requiredTool(t?.block);
    const cat = catalog.get(t?.usg);
    out.push({
        id,
        name: t?.name,
        lang: lang.get(`tile.sg:genblock_${id}.name`),
        rarity: t?.rarity,
        block: t?.block,
        product: t?.product,
        productAmount: t?.productAmount,
        hardness: t?.hardness,
        price: t?.price,
        valuePerBreak: t?.valuePerBreak,
        rung: t?.rung,
        legacy: !!t?.legacy,
        usg: t?.usg,
        usgBroken: t?.usgBroken,
        drop: d,
        dropItemValid: itemIds.size ? itemIds.has(d?.item) : undefined,
        blockValid: blockIds.size ? blockIds.has(t?.block) : undefined,
        sellPrice: DEFAULT_PRICES[d?.item],
        sameItemGens: (makers.get(d?.item) ?? []).filter((o) => o !== id),
        toolFor: need,
        requiredTool: req,
        json: block
            ? {
                  identifier: block.description?.identifier,
                  seconds: comps["minecraft:destructible_by_mining"]?.seconds_to_destroy,
                  tags,
                  light: comps["minecraft:light_emission"],
                  upTex,
                  upPath,
                  sideTex: mi["*"]?.texture,
                  loot: comps["minecraft:loot"],
              }
            : null,
        top: stats,
        topFileExists: existsSync(topFile),
        topPathMatches: upPath === `textures/blocks/sg_gen/${id}_top`,
        dupTops,
        art: art[id],
        catalog: cat ? { fn: cat.fn, command: cat.command, name: cat.name, block: cat.block, item: cat.item, kind: cat.kind, proposal: cat.proposal, notes: cat.notes } : null,
    });
}
writeFileSync(join(here, `data_${sliceIdx + 1}.json`), JSON.stringify(out, null, 1) + "\n");

const tl = (n) => (n ? `${n.kind}${n.tier > 1 ? n.tier : ""}` : "-");
for (const [i, r] of out.entries()) {
    const flags = [];
    if (r.lang !== `${r.name} Generator`) flags.push(`LANG:${r.lang}`);
    if (r.catalog && r.catalog.name !== r.name) flags.push(`CATNAME:${r.catalog.name}`);
    if (r.catalog && r.catalog.item !== r.drop?.item) flags.push(`CATITEM:${r.catalog.item}`);
    if (r.catalog && r.catalog.block !== r.block) flags.push(`CATBLOCK:${r.catalog.block}`);
    if (r.drop?.item !== r.product) flags.push("DROP!=PRODUCT");
    if (r.dropItemValid === false) flags.push("ITEM-NOT-VANILLA");
    if (r.blockValid === false) flags.push("BLOCK-NOT-VANILLA");
    if (r.json?.seconds !== r.hardness) flags.push(`SEC:${r.json?.seconds}`);
    if (!r.topFileExists || !r.topPathMatches) flags.push("TOPFILE");
    if (r.top.transp || r.top.magenta) flags.push(`PX t${r.top.transp} m${r.top.magenta}`);
    if (r.dupTops.length) flags.push(`DUPTOP:${r.dupTops.join(",")}`);
    if (r.sameItemGens.length) flags.push(`SAMEITEM:${r.sameItemGens.join(",")}`);
    if (r.sellPrice === undefined) flags.push("NOPRICE");
    console.log(
        `${String(i).padStart(2)} ${r.id.padEnd(22)} ${String(r.name).padEnd(22)} ${r.rarity?.padEnd(9)} ${String(r.drop?.item).replace("minecraft:", "").padEnd(22)} ${r.drop?.min}-${r.drop?.max}${r.drop?.fortune ? "F" : ""} h${r.hardness} s${r.json?.seconds} ${tl(r.toolFor)}/${tl(r.requiredTool)} tag:${r.json?.tags.map((x) => x.replace("tag:minecraft:is_", "").replace("_item_destructible", "")).join(",") || "-"} L${r.json?.light ?? 0} $${r.sellPrice} art:${r.art?.kind}:${r.art?.source} ${flags.join(" ")}`,
    );
}
console.log(`vanilla-data items: ${itemIds.size}, blocks: ${blockIds.size}`);

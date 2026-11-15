// Review slice 2 (index 1): dump every fact per gen into tools/review/dump_2.json (read-only helper).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { toolFor, requiredTool } from "../../BP/scripts/gens/tools.js";
import { DEFAULT_PRICES } from "../../BP/scripts/eco/price_table.js";

const root = new URL("../../", import.meta.url);
const R = (p) => readFileSync(new URL(p, root), "utf8");
const SLICE = Number(process.argv[2] ?? 1);
const slices = JSON.parse(R("tools/review/slices.json"));
const ids = slices[SLICE];
const cat = [...JSON.parse(R("tools/usg/catalog_a.json")), ...JSON.parse(R("tools/usg/catalog_b.json"))];
const byUsg = new Map(cat.map((c) => [c.usg, c]));
const art = JSON.parse(R("tools/genblocks_art.json"));
const lang = new Map(
    R("RP/texts/en_US.lang")
        .split(/\r?\n/)
        .filter((l) => l.includes("="))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const types = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const productCount = new Map();
for (const d of Object.values(GEN_DROPS)) productCount.set(d.item, (productCount.get(d.item) ?? 0) + 1);

const out = [];
for (const id of ids) {
    const t = types.get(id);
    const d = GEN_DROPS[id];
    const bpath = `BP/blocks/genblocks/${id}.json`;
    let bj = null;
    if (existsSync(new URL(bpath, root))) bj = JSON.parse(R(bpath));
    const comps = bj?.["minecraft:block"]?.components ?? {};
    const tags = Object.keys(comps).filter((k) => k.startsWith("tag:"));
    const c = t?.usg ? byUsg.get(t.usg) : undefined;
    const blockId = t?.block;
    out.push({
        id,
        name: t?.name,
        lang: lang.get(`tile.sg:genblock_${id}.name`),
        rarity: t?.rarity,
        rung: t?.rung,
        legacy: !!t?.legacy,
        price: t?.price,
        ladderPrice: t?.ladderPrice,
        block: blockId,
        product: t?.product,
        productAmount: t?.productAmount,
        hardness: t?.hardness,
        vpb: t?.valuePerBreak,
        sell: DEFAULT_PRICES[t?.product],
        usg: t?.usg,
        usgBroken: t?.usgBroken,
        drop: d,
        dropShared: d ? productCount.get(d.item) : undefined,
        toolFor: toolFor(blockId),
        required: requiredTool(blockId),
        bj_secs: comps["minecraft:destructible_by_mining"]?.seconds_to_destroy,
        bj_light: comps["minecraft:light_emission"],
        bj_tags: tags.map((x) => x.slice(4)),
        bj_mat: comps["minecraft:material_instances"],
        bj_id: bj?.["minecraft:block"]?.description?.identifier,
        top: existsSync(new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root)),
        cat: c ? { fn: c.fn, command: c.command, name: c.name, block: c.block, item: c.item, kind: c.kind, notes: c.notes, proposal: c.proposal } : null,
        art: art[id],
    });
}
writeFileSync(new URL(`tools/review/dump_${SLICE + 1}.json`, root), JSON.stringify(out, null, 1));
console.log(out.length, "gens dumped");

// Review slice 4 (index 3): dump every gen's data in one table -> tools/review/dump_4.json + stdout
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { toolFor, requiredTool } from "../../BP/scripts/gens/tools.js";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 3);
const slices = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"));
const ids = slices[SLICE];
const byId = new Map(DEFAULT_GEN_TYPES.map((t) => [t.id, t]));
const catA = JSON.parse(readFileSync(new URL("tools/usg/catalog_a.json", root), "utf8"));
const catB = JSON.parse(readFileSync(new URL("tools/usg/catalog_b.json", root), "utf8"));
const cat = new Map([...catA, ...catB].map((c) => [c.usg, c]));
const art = JSON.parse(readFileSync(new URL("tools/genblocks_art.json", root), "utf8"));
const lang = readFileSync(new URL("RP/texts/en_US.lang", root), "utf8");
const langMap = new Map();
for (const line of lang.split(/\r?\n/)) {
    const m = line.match(/^([^=#]+)=(.*)$/);
    if (m) langMap.set(m[1].trim(), m[2].replace(/\s+#.*$/, "").trim());
}
const out = [];
for (const id of ids) {
    const t = byId.get(id);
    const d = GEN_DROPS[id];
    let bj;
    const bpath = new URL(`BP/blocks/genblocks/${id}.json`, root);
    if (existsSync(bpath)) bj = JSON.parse(readFileSync(bpath, "utf8"));
    const comps = bj?.["minecraft:block"]?.components ?? {};
    const tags = Object.keys(comps).filter((k) => k.startsWith("tag:")).map((k) => k.slice(4));
    const blk = t?.block;
    const tf = toolFor(blk);
    const rt = requiredTool(blk);
    const c = t?.usg ? cat.get(t.usg) : undefined;
    const row = {
        id,
        name: t?.name,
        rarity: t?.rarity,
        mode: t?.mode,
        block: blk,
        product: t?.product,
        productAmount: t?.productAmount,
        hardness: t?.hardness,
        price: t?.price,
        ladderPrice: t?.ladderPrice,
        vpb: t?.valuePerBreak,
        rung: t?.rung,
        legacy: t?.legacy,
        usg: t?.usg,
        usgBroken: t?.usgBroken,
        drop: d ? `${d.item} ${d.min}-${d.max}${d.fortune ? " F:" + d.fortune : ""}${d.block !== blk ? " dropblock=" + d.block : ""}` : "NO DROP",
        toolFor: tf ? `${tf.kind}${tf.tier > 1 ? tf.tier : ""}` : "-",
        required: rt ? `${rt.kind}${rt.tier > 1 ? rt.tier : ""}` : "-",
        std: comps["minecraft:destructible_by_mining"]?.seconds_to_destroy,
        light: comps["minecraft:light_emission"],
        tags: tags.join(","),
        mat: JSON.stringify(comps["minecraft:material_instances"]?.up?.texture ?? null),
        lang: langMap.get(`tile.sg:genblock_${id}.name`),
        art: art[id] ? `${art[id].kind} ${art[id].source}` : "NO ART",
        catName: c?.name,
        catBlock: c?.block,
        catItem: c?.item,
        catCmd: c?.command,
        catNotes: c?.notes,
        topExists: existsSync(new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root)),
    };
    out.push(row);
}
writeFileSync(new URL(`tools/review/dump_${SLICE + 1}.json`, root), JSON.stringify(out, null, 1));
for (const r of out) {
    console.log(
        `${r.id} | ${r.name} | ${r.rarity} r${r.rung}${r.legacy ? " LEGACY" : ""} $${r.price} vpb${r.vpb} | blk=${r.block} prod=${r.product}x${r.productAmount ?? 1} | drop=${r.drop} | tool=${r.toolFor} req=${r.required} hard=${r.hardness} std=${r.std} tags=${r.tags} light=${JSON.stringify(r.light)} | lang=${r.lang} | art=${r.art} top=${r.topExists} | cat=${r.catName} / ${r.catBlock} / ${r.catItem} / ${r.catCmd}${r.catNotes ? " / " + r.catNotes : ""}`
    );
}

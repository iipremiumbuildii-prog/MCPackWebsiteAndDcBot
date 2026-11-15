// Review helper (slice 3): dumps every data point for each gen of slices.json[2] into tools/review/dump_3.json
// and prints a compact table. Read-only on the pack.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { DEFAULT_GEN_TYPES } from "../../BP/scripts/gens/defaults.js";
import { GEN_DROPS } from "../../BP/scripts/gens/drops.js";
import { toolFor, requiredTool } from "../../BP/scripts/gens/tools.js";
import { DEFAULT_PRICES } from "../../BP/scripts/eco/price_table.js";

const root = new URL("../../", import.meta.url);
const SLICE = Number(process.argv[2] ?? 2);
const slice = JSON.parse(readFileSync(new URL("tools/review/slices.json", root), "utf8"))[SLICE];
const cat = [
    ...JSON.parse(readFileSync(new URL("tools/usg/catalog_a.json", root), "utf8")),
    ...JSON.parse(readFileSync(new URL("tools/usg/catalog_b.json", root), "utf8")),
];
const catBy = new Map(cat.map((c) => [c.usg, c]));
const art = JSON.parse(readFileSync(new URL("tools/genblocks_art.json", root), "utf8"));
const lang = readFileSync(new URL("RP/texts/en_US.lang", root), "utf8");
const langName = (id) => {
    const m = lang.match(new RegExp(`^tile\\.sg:genblock_${id}\\.name=(.*)$`, "m"));
    return m ? m[1].trim() : undefined;
};
const byId = new Map(DEFAULT_GEN_TYPES.map((g) => [g.id, g]));
// how many gens give each item
const itemCount = new Map();
for (const [id, d] of Object.entries(GEN_DROPS)) itemCount.set(d.item, [...(itemCount.get(d.item) ?? []), id]);

const out = [];
for (const id of slice) {
    const g = byId.get(id);
    const d = GEN_DROPS[id];
    const bpath = new URL(`BP/blocks/genblocks/${id}.json`, root);
    let blk;
    if (existsSync(bpath)) {
        const j = JSON.parse(readFileSync(bpath, "utf8"));
        const c = j["minecraft:block"].components;
        blk = {
            ident: j["minecraft:block"].description.identifier,
            secs: c["minecraft:destructible_by_mining"]?.seconds_to_destroy,
            tags: Object.keys(c).filter((k) => k.startsWith("tag:")).map((k) => k.slice(4).replace("minecraft:", "")),
            light: c["minecraft:light_emission"],
            up: c["minecraft:material_instances"]?.up?.texture,
            side: c["minecraft:material_instances"]?.["*"]?.texture,
            loot: c["minecraft:loot"],
        };
    }
    const topPath = new URL(`RP/textures/blocks/sg_gen/${id}_top.png`, root);
    const need = toolFor(g?.block ?? "");
    const req = requiredTool(g?.block ?? "");
    const c = catBy.get(g?.usg);
    out.push({
        id,
        name: g?.name,
        lang: langName(id),
        rarity: g?.rarity,
        rung: g?.rung,
        legacy: !!g?.legacy,
        block: g?.block,
        product: g?.product,
        productAmount: g?.productAmount,
        hardness: g?.hardness,
        price: g?.price,
        ladderPrice: g?.ladderPrice,
        vpb: g?.valuePerBreak,
        usg: g?.usg,
        usgBroken: g?.usgBroken,
        drop: d,
        dropShared: d ? (itemCount.get(d.item) ?? []).filter((x) => x !== id) : undefined,
        sell: d ? DEFAULT_PRICES[d.item] : undefined,
        toolFor: need ? `${need.kind}${need.tier > 1 ? "/" + need.tier : ""}` : "-",
        required: req ? `${req.kind}${req.tier > 1 ? "/" + req.tier : ""}` : "-",
        blk,
        top: existsSync(topPath),
        cat: c ? { name: c.name, block: c.block, item: c.item, command: c.command, kind: c.kind, notes: c.notes, proposal: c.proposal } : undefined,
        art: art[id],
    });
}
writeFileSync(new URL(`tools/review/dump_${SLICE + 1}.json`, root), JSON.stringify(out, null, 1));
for (const r of out) {
    console.log(
        [
            r.id,
            r.name,
            r.lang,
            r.rarity + "#" + r.rung + (r.legacy ? "L" : ""),
            r.block,
            r.product + (r.productAmount ? "x" + r.productAmount : ""),
            "drop=" + (r.drop ? `${r.drop.item} ${r.drop.min}-${r.drop.max}${r.drop.fortune ? " F:" + r.drop.fortune : ""}` : "NONE"),
            r.dropShared?.length ? "SHARED:" + r.dropShared.join(",") : "",
            "h=" + r.hardness,
            "secs=" + r.blk?.secs,
            "tags=" + (r.blk?.tags ?? []).join(","),
            "tool=" + r.toolFor,
            "req=" + r.required,
            "light=" + (r.blk?.light ?? ""),
            "price=" + r.price + (r.ladderPrice ? "/lp" + r.ladderPrice : ""),
            "vpb=" + r.vpb,
            "sell=" + r.sell,
            r.top ? "" : "NO_TOP",
            "cat=" + (r.cat ? `${r.cat.name}|${r.cat.block}|${r.cat.item}|${r.cat.command}` : "NONE"),
            r.cat?.notes ? "notes=" + r.cat.notes : "",
            "art=" + (r.art ? `${r.art.kind}:${r.art.source}` : "NONE"),
        ]
            .filter(Boolean)
            .join(" | "),
    );
}

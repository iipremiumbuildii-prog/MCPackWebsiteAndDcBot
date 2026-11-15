// Prints tools/review/dump_2.json one compact line per gen (read-only helper).
import { readFileSync } from "node:fs";
const n = process.argv[2] ?? "2";
const rows = JSON.parse(readFileSync(new URL(`./dump_${n}.json`, import.meta.url), "utf8"));
const s = (x) => (x === undefined ? "-" : typeof x === "object" ? JSON.stringify(x) : String(x));
rows.forEach((r, i) => {
    const d = r.drop ?? {};
    const tf = r.toolFor ? `${r.toolFor.kind}${r.toolFor.tier}` : "none";
    const rq = r.required ? `${r.required.kind}${r.required.tier}` : "none";
    const mat = r.bj_mat ? Object.entries(r.bj_mat).map(([k, v]) => `${k}:${v.texture}/${v.render_method ?? ""}`).join(",") : "-";
    console.log(
        `${i} ${r.id} | ${r.name} | lang=${r.lang} | ${r.rarity} r${r.rung}${r.legacy ? " LEGACY" : ""} $${r.price}${r.ladderPrice ? "/lp" + r.ladderPrice : ""} | blk=${s(r.block)} prod=${s(r.product)}x${s(r.productAmount)} | drop=${s(d.item)} ${d.min}-${d.max}${d.fortune ? " F:" + d.fortune : ""} shared=${r.dropShared} | hard=${r.hardness} secs=${r.bj_secs} tags=${r.bj_tags.join(",")} light=${s(r.bj_light)} | tool=${tf} req=${rq} | sell=${r.sell} vpb=${r.vpb} | top=${r.top} ${mat} | id=${r.bj_id}`,
    );
    console.log(`   cat: ${r.cat ? `${r.cat.name} | ${r.cat.command} | blk=${r.cat.block} item=${r.cat.item} kind=${r.cat.kind}${r.cat.notes ? " | notes: " + r.cat.notes : ""}${r.cat.proposal ? " | prop: " + s(r.cat.proposal) : ""}` : "NONE (" + r.usg + ")"}${r.usgBroken ? " usgBroken" : ""}`);
    console.log(`   art: ${s(r.art)}`);
});

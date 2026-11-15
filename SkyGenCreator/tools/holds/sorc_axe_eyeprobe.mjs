// tools/holds/sorc_axe_eyeprobe.mjs - read-only probe: distance from candidate first-person eye positions (binding
// space) to the nearest cube of the scythe (battleaxe numbers, the reported clip), the battleaxe (renders fine) and
// the axe (current file). A candidate eye that the scythe reaches but the battleaxe does not is consistent with the
// owner's report.
import { loadGeo, loadAnim, points, fmt } from "./bbox.mjs";

const refGeo = loadGeo("RP/models/entity/attachable/crusader_battleaxe.geo.json");
const scyGeo = loadGeo("RP/models/entity/sorc/sorc_scythe.geo.json");
const axeGeo = loadGeo("RP/models/entity/sorc/sorc_axe.geo.json");
const refFp = loadAnim("RP/animations/attachables/crusader_battleaxe.animation.json", "animation.crusader_battleaxe.first_person_hold");
const axeFp = loadAnim("RP/animations/sorc/sorc_axe.animation.json", "animation.sg_sorc_axe.first_person_hold");

// oriented boxes from the 8 corners points() emits per cube
function boxes(pts) {
    const out = [];
    for (let k = 0; k < pts.length; k += 8) {
        const c0 = pts[k];
        const e = [pts[k + 1], pts[k + 2], pts[k + 4]].map((c) => c.map((v, i) => v - c0[i]));
        out.push({ c0, e, e2: e.map((v) => v[0] * v[0] + v[1] * v[1] + v[2] * v[2] || 1e-12) });
    }
    return out;
}
function dist(p, bs) {
    let best = Infinity;
    for (const b of bs) {
        const d = p.map((v, i) => v - b.c0[i]);
        const q = [...b.c0];
        for (let i = 0; i < 3; i++) {
            const t = Math.min(1, Math.max(0, (d[0] * b.e[i][0] + d[1] * b.e[i][1] + d[2] * b.e[i][2]) / b.e2[i]));
            for (let j = 0; j < 3; j++) q[j] += t * b.e[i][j];
        }
        best = Math.min(best, Math.hypot(...p.map((v, i) => v - q[i])));
    }
    return best;
}
const scy = boxes(points(scyGeo, { root_item: refFp.root_item }).pts);
const ref = boxes(points(refGeo, refFp).pts);
const axe = boxes(points(axeGeo, axeFp).pts);
const axeRaw = boxes(points(axeGeo, { sorc_axe: refFp.root_item }).pts);
const eyes = {
    "stand-in eye": [-13.85, 34.29, -13.34],
    "stand-in eye, X mirrored": [13.85, 34.29, -13.34],
    "stand-in eye, Z mirrored": [-13.85, 34.29, 13.34],
    "stand-in eye, XZ mirrored": [13.85, 34.29, 13.34],
};
for (const [n, p] of Object.entries(eyes)) {
    console.log(`${n.padEnd(28)} ${fmt(p)}  scythe ${dist(p, scy).toFixed(2)}  battleaxe ${dist(p, ref).toFixed(2)}  axe(current) ${dist(p, axe).toFixed(2)}  axe(battleaxe numbers only) ${dist(p, axeRaw).toFixed(2)}`);
}

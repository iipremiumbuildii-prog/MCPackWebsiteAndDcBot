// tools/holds/km_staff3_render.mjs - first-person preview sheet for sg:km_staff3 in the stand-in rig of
// tools/sorcery/render_bow.mjs (vanilla first_person.empty_hand arm, rightitem offset [0,0,-1], eye [0,EYE_Y,0]
// looking +Z, fov 70). km_staff3 is a legacy attachable (root "rightitem", no binding), drawn under the frame
// readings of tools/holds/km_staff3_fp.mjs; crusader_spear (bound) is the reference.
//   node tools/holds/km_staff3_render.mjs [eyeY] [scale]   -> tools/holds/km_staff3_fp.png
// Panels: crusader_spear | km_staff3 PIVOT (used) | km_staff3 MODEL | km_staff3 ORIGIN; second row the same at the
// worst attack-swing frame (a = 0.8). With [scale] an extra row shows the PIVOT reading with that root scale.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, decodePNG, encodePNG } from "../img.mjs";
import { attachablePose, geoTriangles, armMatrix, handAttach, holderEnv, colorBox, render, chain, T } from "../sorcery/render_bow.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => readFileSync(path.join(ROOT, rel));
const json = (rel) => JSON.parse(read(rel).toString("utf8"));
const eyeY = Number(process.argv[2] ?? 27.6);
const scale = process.argv[3] !== undefined ? Number(process.argv[3]) : null;
// optional 4th argument: a candidate first-person rightitem {rotation, position} (JSON) drawn in the extra row
const candidate = process.argv[4] ? JSON.parse(process.argv[4]) : null;

const sin = (d) => Math.sin((d * Math.PI) / 180);
function armAt(a) {
    const pos = [13.5, -10, 12], rot = [95, -45, 115];
    if (a > 0) {
        const s1 = sin(a * 112), s2 = sin((1 - a) * (1 - a) * 280);
        pos[0] += Math.min(999, Math.max(-7, -15.5 * s1)) * s1;
        pos[1] += sin((1 - a) * (1 - a) * 200) * 7.5 - a * 15;
        pos[2] += sin(a * 120) * 1.75;
        rot[0] += s2 * -60; rot[1] += s2 * 40; rot[2] += s2 * 20;
    }
    return armMatrix({ pos, rot });
}
const ITEM = T(0, 0, -1); // animation.player.first_person.empty_hand: rightitem [0,0,-1]

// ---- inputs (render tools work in the Blockbench frame = native X mirrored) ----------------------------------
function load(attRel, geoRel, animRel) {
    const att = json(attRel);
    const d = att["minecraft:attachable"].description;
    const geo = json(geoRel)["minecraft:geometry"].find((g) => g.description.identifier === d.geometry.default);
    const tex = decodePNG(read(`RP/${d.textures.default}.png`));
    // pre_animation only feeds the charge variable (unused by the hold); skip it
    const plain = { "minecraft:attachable": { description: { ...d, scripts: { animate: d.scripts.animate } } } };
    const pose = attachablePose(plain, json(animRel).animations, holderEnv(-1, true));
    return { geo, tex, pose };
}
const spear = load("RP/attachables/crusader_spear.attachable.json", "RP/models/entity/attachable/crusader_spear.geo.json", "RP/animations/attachables/crusader_spear.animation.json");
const staff = load("RP/attachables/km_staff3.json", "RP/models/entity/km/km_staff3.geo.json", "RP/animations/km/km_staff3.animation.json");
const piv = staff.geo.bones.find((b) => !b.parent).pivot; // native [0,12,-1] -> BB [0,12,-1]
const pivBB = [-piv[0], piv[1], piv[2]];
// camera <- km model space (BB frame), per reading
const READ = {
    PIVOT: (arm) => chain(arm, ITEM, T(6, 15, 1), T(-pivBB[0], -pivBB[1], -pivBB[2])),
    MODEL: (arm) => chain(arm, ITEM),
    ORIGIN: (arm) => chain(arm, ITEM, T(6, 15, 1)),
};

function spearTris(arm) {
    const out = [];
    geoTriangles(spear.geo, spear.tex, spear.pose, null, chain(handAttach(arm), T(0, 24, 0), ITEM, T(0, -24, 0)), out);
    colorBox(arm, [4, 12, -2], [8, 24, 2], [214, 168, 132], out);
    return out;
}
function staffTris(arm, reading, s = 1, cand = null) {
    const base = cand ? { rot: cand.rotation, pos: cand.position } : staff.pose.rightitem;
    const pose = { ...staff.pose, rightitem: { ...staff.pose.rightitem, ...base, scale: [s, s, s] } };
    const out = [];
    geoTriangles(staff.geo, staff.tex, pose, READ[reading](arm), null, out);
    colorBox(arm, [4, 12, -2], [8, 24, 2], [214, 168, 132], out);
    return out;
}

const rows = [
    [0, [["crusader_spear", (arm) => spearTris(arm)], ...["PIVOT", "MODEL", "ORIGIN"].map((r) => [`km_staff3 ${r}`, (arm) => staffTris(arm, r)])]],
    [0.8, [["crusader_spear swing", (arm) => spearTris(arm)], ...["PIVOT", "MODEL", "ORIGIN"].map((r) => [`km_staff3 ${r} swing`, (arm) => staffTris(arm, r)])]],
];
if (scale !== null) rows.push([0, [["crusader_spear", (arm) => spearTris(arm)], [`km_staff3 PIVOT x${scale}${candidate ? " cand" : ""}`, (arm) => staffTris(arm, "PIVOT", scale, candidate)], ["crusader_spear swing", () => spearTris(armAt(0.8))], [`km_staff3 PIVOT x${scale}${candidate ? " cand" : ""} swing`, () => staffTris(armAt(0.8), "PIVOT", scale, candidate)]]]);

const [PW, PH] = [384, 216];
const img = blank((PW + 4) * 4 + 4, (PH + 4) * rows.length + 4);
for (let i = 0; i < img.w * img.h; i++) img.px.set([16, 18, 24, 255], i * 4);
const cam = { eye: [0, eyeY, 0], forward: [0, 0, 1], fov: 70 };
rows.forEach(([a, panels], r) => {
    panels.forEach(([label, make], c) => {
        const tris = make(armAt(a));
        render(img, [4 + c * (PW + 4), 4 + r * (PH + 4), PW, PH], tris, cam, [128, 176, 222, 255]);
        const d = tris.filter((t) => !t.color).flatMap((t) => t.p.map((q) => Math.hypot(q[0], q[1] - eyeY, q[2])));
        const z = tris.filter((t) => !t.color).flatMap((t) => t.p.map((q) => q[2]));
        const cut = tris.filter((t) => !t.color && t.p.some((q) => q[2] < 0.5)).length;
        console.log(`row ${r + 1} ${label.padEnd(30)} nearest depth ${Math.min(...z).toFixed(2).padStart(6)}, nearest eye distance ${Math.min(...d).toFixed(2).padStart(6)}, triangles through the near plane ${cut}`);
    });
});
writeFileSync(path.join(ROOT, "tools/holds/km_staff3_fp.png"), encodePNG(img));
console.log(`wrote tools/holds/km_staff3_fp.png (eye [0, ${eyeY}, 0])`);

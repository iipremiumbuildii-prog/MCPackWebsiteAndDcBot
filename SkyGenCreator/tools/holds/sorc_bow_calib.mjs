// tools/holds/sorc_bow_calib.mjs - first-person contact sheet in the stand-in rig of tools/sorcery/render_bow.mjs,
// with the game's own main-hand shield (a vanilla attachable, read from the installed game) as calibration:
// in game that shield fills a big part of the lower right, so the rig is only trustworthy if it does here.
// Panels: vanilla shield, crusader sword / battleaxe / spear, sg:sorc_scythe, sg:sorc_bow idle and full draw.
// Run: node tools/holds/sorc_bow_calib.mjs [eyeY] [eyeZ]   -> tools/holds/sorc_bow_calib.png
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, decodePNG, encodePNG } from "../img.mjs";
import { readArchive } from "../brarchive.mjs";
import { attachablePose, geoTriangles, armMatrix, handAttach, holderEnv, colorBox, render, chain, T } from "../sorcery/render_bow.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => readFileSync(path.join(ROOT, rel));
const json = (rel) => JSON.parse(read(rel).toString("utf8"));
const RP = "C:/Program Files/WindowsApps/Microsoft.MinecraftUWP_1.26.5203.0_x64__8wekyb3d8bbwe/data/resource_packs";

const eyeY = Number(process.argv[2] ?? 27.6);
const eyeZ = Number(process.argv[3] ?? 0);
const ITEM_OFFSET = T(0, 0, -1); // animation.player.first_person.empty_hand moves rightitem by [0, 0, -1]
const arm = armMatrix({ pos: [13.5, -10, 12], rot: [95, -45, 115] });
const attach = chain(handAttach(arm), T(0, 24, 0), ITEM_OFFSET, T(0, -24, 0));

function panel(label, geo, tex, pose) {
    const tris = [];
    geoTriangles(geo, tex, pose, null, attach, tris);
    colorBox(arm, [4, 12, -2], [8, 24, 2], [214, 168, 132], tris);
    return { label, tris };
}
function fromAttachable(attRel, geoRel, animRel, ticks) {
    const att = json(attRel);
    const geo = json(geoRel)["minecraft:geometry"][0];
    const tex = decodePNG(read(`RP/${att["minecraft:attachable"].description.textures.default}.png`));
    return [geo, tex, attachablePose(att, json(animRel).animations, holderEnv(ticks, true))];
}

const grey = { w: 1, h: 1, px: new Uint8Array([150, 150, 160, 255]) };
const shieldGeo = JSON.parse(readArchive(`${RP}/vanilla/__brarchive/models/entity.brarchive`).get("shield.geo.json").toString("utf8"))["minecraft:geometry"][0];
const panels = [
    panel("vanilla shield", shieldGeo, grey, { shield: { rot: [91, 65, -43], pos: [5.3, 26, 0.4], scale: [1, 1, 1] } }),
    ...["sword", "battleaxe", "spear"].map((n) => panel(`crusader_${n}`, ...fromAttachable(`RP/attachables/crusader_${n}.attachable.json`, `RP/models/entity/attachable/crusader_${n}.geo.json`, `RP/animations/attachables/crusader_${n}.animation.json`, -1))),
    panel("sorc_scythe", ...fromAttachable("RP/attachables/sorc_scythe.json", "RP/models/entity/sorc/sorc_scythe.geo.json", "RP/animations/sorc/sorc_scythe.animation.json", -1)),
    panel("sorc_bow idle", ...fromAttachable("RP/attachables/sorc_bow.json", "RP/models/entity/sorc/sorc_bow.geo.json", "RP/animations/sorc/sorc_bow.animation.json", -1)),
    panel("sorc_bow full draw", ...fromAttachable("RP/attachables/sorc_bow.json", "RP/models/entity/sorc/sorc_bow.geo.json", "RP/animations/sorc/sorc_bow.animation.json", 30)),
];
const [PW, PH] = [384, 216];
const img = blank(PW * 2 + 12, (PH + 4) * 4 + 4);
for (let i = 0; i < img.w * img.h; i++) img.px.set([16, 18, 24, 255], i * 4);
const cam = { eye: [0, eyeY, eyeZ], forward: [0, 0, 1], fov: 70 };
panels.forEach((p, k) => {
    render(img, [4 + (k % 2) * (PW + 4), 4 + Math.floor(k / 2) * (PH + 4), PW, PH], p.tris, cam, [128, 176, 222, 255]);
    const d = p.tris.flatMap((t) => t.p.map((q) => q[2] - eyeZ));
    console.log(`${p.label.padEnd(20)} depth ${Math.min(...d).toFixed(2)}..${Math.max(...d).toFixed(2)}`);
});
writeFileSync(path.join(ROOT, "tools/holds/sorc_bow_calib.png"), encodePNG(img));
console.log(`wrote tools/holds/sorc_bow_calib.png (eye [0, ${eyeY}, ${eyeZ}])`);

// Sheet 2: what the owner's screenshot would need. Rows: battleaxe, scythe, bow (idle). Columns: as rigged;
// hold animation not applied (root at rest on the locator); root not bound (hangs from the model origin,
// hold animation applied). A failure mode that turns the scythe into a centred column must leave the
// battleaxe fine, or it is not the explanation.
const rows = [
    ["crusader_battleaxe", fromAttachable("RP/attachables/crusader_battleaxe.attachable.json", "RP/models/entity/attachable/crusader_battleaxe.geo.json", "RP/animations/attachables/crusader_battleaxe.animation.json", -1)],
    ["sorc_scythe", fromAttachable("RP/attachables/sorc_scythe.json", "RP/models/entity/sorc/sorc_scythe.geo.json", "RP/animations/sorc/sorc_scythe.animation.json", -1)],
    ["sorc_bow", fromAttachable("RP/attachables/sorc_bow.json", "RP/models/entity/sorc/sorc_bow.geo.json", "RP/animations/sorc/sorc_bow.animation.json", -1)],
];
const img2 = blank((PW + 4) * 3 + 4, (PH + 4) * 3 + 4);
for (let i = 0; i < img2.w * img2.h; i++) img2.px.set([16, 18, 24, 255], i * 4);
rows.forEach(([name, [geo, tex, pose]], r) => {
    const unbound = { ...geo, bones: geo.bones.map((b) => ({ ...b, binding: undefined })) };
    const rootName = geo.bones.find((b) => b.binding).name.toLowerCase();
    const still = Object.fromEntries(Object.entries(pose).filter(([k]) => k !== rootName));
    [[geo, pose, attach], [geo, still, attach], [unbound, pose, null]].forEach(([g, p, a], c) => {
        const tris = [];
        geoTriangles(g, tex, p, chain(T(0, 0, 0)), a, tris);
        colorBox(arm, [4, 12, -2], [8, 24, 2], [214, 168, 132], tris);
        render(img2, [4 + c * (PW + 4), 4 + r * (PH + 4), PW, PH], tris, cam, [128, 176, 222, 255]);
        const d = tris.flatMap((t) => t.p.map((q) => q[2] - eyeZ));
        const cut = tris.filter((t) => t.p.some((q) => q[2] - eyeZ < 0.5)).length;
        console.log(`${name.padEnd(20)} ${["as rigged", "no hold anim", "unbound"][c].padEnd(13)} depth ${Math.min(...d).toFixed(2)}..${Math.max(...d).toFixed(2)}  triangles through the near plane ${cut}`);
    });
});
writeFileSync(path.join(ROOT, "tools/holds/sorc_bow_calib2.png"), encodePNG(img2));
console.log("wrote tools/holds/sorc_bow_calib2.png");

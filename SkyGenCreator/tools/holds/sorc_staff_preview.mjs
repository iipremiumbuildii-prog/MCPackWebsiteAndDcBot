// tools/holds/sorc_staff_preview.mjs - first-person (and third-person) preview strip for sg:sorc_staff hold candidates,
// rendered with tools/sorcery/render_axe.mjs's stand-in player (it is only run, never edited).
// Row 1: crusader_spear (reference), then the staff with each candidate first-person "staff" bone; row 2: the same
// candidates' third-person panels. Candidate animation files go to ../holds_tmp (outside the pack).
//   node tools/holds/sorc_staff_preview.mjs [out.png] ['<staff bone json>' ...]
//   (no candidates = the current file only)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { blank, decodePNG, encodePNG } from "../img.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TMP = path.join(ROOT, "..", "holds_tmp");
mkdirSync(TMP, { recursive: true });
const at = (rel) => path.join(ROOT, rel);
const out = process.argv[2] && process.argv[2].endsWith(".png") ? process.argv[2] : "tools/holds/sorc_staff_fp.png";
const cands = process.argv.slice(2).filter((a) => a.trim().startsWith("{")).map((a) => JSON.parse(a));

const ANIM = "RP/animations/sorc/sorc_staff.animation.json";
const base = JSON.parse(readFileSync(at(ANIM), "utf8"));
function renderSheet(k, geo, tex, anim, prefix) {
    const png = path.join(TMP, `sorc_staff_prev_${k}.png`);
    execFileSync(process.execPath, [at("tools/sorcery/render_axe.mjs"), "--geo", at(geo), "--tex", at(tex), "--anim", anim, "--prefix", prefix, "--icon", path.join(TMP, "none.png"), "--out", png], { stdio: "pipe" });
    return decodePNG(readFileSync(png));
}
const jobs = [["crusader_spear", renderSheet("ref", "RP/models/entity/attachable/crusader_spear.geo.json", "RP/textures/entity/attachable/crusader/crusader_spear.png", at("RP/animations/attachables/crusader_spear.animation.json"), "animation.crusader_spear")]];
const list = cands.length ? cands : [base.animations["animation.sg_sorc_staff.first_person_hold"].bones.staff];
list.forEach((bone, k) => {
    const a = JSON.parse(JSON.stringify(base));
    a.animations["animation.sg_sorc_staff.first_person_hold"].bones.staff = bone;
    const f = path.join(TMP, `sorc_staff_cand_${k}.animation.json`);
    writeFileSync(f, JSON.stringify(a, null, "\t"));
    jobs.push([`staff ${JSON.stringify(bone)}`, renderSheet(k, "RP/models/entity/sorc/sorc_staff.geo.json", "RP/textures/sorc/sorc_staff.png", f, "animation.sg_sorc_staff")]);
});

// render_axe sheet: first-person panel 384x216 at (0,256), third-person 384x256 at (384,256)
const FW = 384, FH = 216, TW = 384, TH = 256;
const img = blank(jobs.length * (FW + 4) + 4, FH + TH + 12);
for (let i = 0; i < img.w * img.h; i++) img.px.set([16, 18, 24, 255], i * 4);
const crop = (src, sx, sy, w, h, dx, dy) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const s = ((sy + j) * src.w + sx + i) * 4;
        img.px.set(src.px.subarray(s, s + 4), ((dy + j) * img.w + dx + i) * 4);
    }
};
jobs.forEach(([label, sheet], k) => {
    crop(sheet, 0, 256, FW, FH, 4 + k * (FW + 4), 4);
    crop(sheet, 384, 256, TW, TH, 4 + k * (FW + 4), FH + 8);
    console.log(`column ${k + 1}: ${label}`);
});
writeFileSync(at(out), encodePNG(img));
console.log(`wrote ${out}`);

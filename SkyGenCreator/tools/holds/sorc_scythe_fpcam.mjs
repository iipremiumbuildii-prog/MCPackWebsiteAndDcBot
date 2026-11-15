// tools/holds/sorc_scythe_fpcam.mjs - first-person ray-cast views of sg:sorc_scythe (read-only on the pack).
// A ray caster (not the rasteriser of render_bow.mjs) because the camera may sit INSIDE the model: faces are
// clipped at the eye, both sides are drawn (entity_alphatest has culling off), alpha-tested, and lit per face
// direction roughly like Bedrock entities (up 1.0, north/south 0.8, east/west 0.6, down 0.5).
// Uses tools/sorcery/render_bow.mjs for the Bedrock geometry/animation maths (Blockbench frame: x mirrored).
//
//   node tools/holds/sorc_scythe_fpcam.mjs shot            the owner's-screenshot hypothesis: root bone NOT bound
//        and NOT animated (drawn on the player's centre line, camera-aligned), eye (0, 22.55, 0) in model units,
//        game viewport 1915x1006, vertical FOV 70 -> tools/holds/sorc_scythe_fp_shot.png (next to the screenshot)
//   node tools/holds/sorc_scythe_fpcam.mjs rig [anim.json] the stand-in rig of sorc_bow_calib.mjs (vanilla empty
//        hand arm, bound root on rightItem with the -24 quirk, hold animation applied) for the scythe and the
//        Crusader battleaxe -> tools/holds/sorc_scythe_fp_rig.png
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { blank, decodePNG, encodePNG } from "../img.mjs";
import { attachablePose, geoTriangles, armMatrix, handAttach, holderEnv, colorBox, chain, T, I4 } from "../sorcery/render_bow.mjs";
import { ROOT } from "./bbox.mjs";

const read = (rel) => readFileSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel));
const json = (rel) => JSON.parse(read(rel).toString("utf8"));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };

function load(attRel, geoRel, animRel, animOverride) {
    const att = json(attRel);
    const geo = json(geoRel)["minecraft:geometry"][0];
    const tex = decodePNG(read(`RP/${att["minecraft:attachable"].description.textures.default}.png`));
    const anims = animOverride ? json(animOverride).animations : json(animRel).animations;
    return { att, geo, tex, pose: attachablePose(att, anims, holderEnv(-1, true)) };
}

/** Ray-cast tris into img rect. cam: { eye, forward, up, fov (vertical deg) } in the Blockbench frame. */
function raycast(img, [rx, ry, rw, rh], tris, cam, bg, near = 0.05) {
    const fwd = norm(cam.forward), right = norm(cross(fwd, cam.up ?? [0, 1, 0])), up = cross(right, fwd);
    const f = rh / 2 / Math.tan(((cam.fov ?? 70) * Math.PI) / 360);
    const prep = tris.map((t) => {
        const e1 = sub(t.p[1], t.p[0]), e2 = sub(t.p[2], t.p[0]);
        const n = norm(cross(e1, e2));
        // Bedrock-ish face light from the (Blockbench-frame) normal
        const a = n.map(Math.abs);
        const light = a[1] >= a[0] && a[1] >= a[2] ? (n[1] > 0 ? 1.0 : 0.5) : a[2] >= a[0] ? 0.8 : 0.6;
        return { ...t, e1, e2, light };
    });
    for (let y = 0; y < rh; y++)
        for (let x = 0; x < rw; x++) {
            const sx = (x + 0.5 - rw / 2) / f, sy = (rh / 2 - (y + 0.5)) / f;
            const d = norm([0, 1, 2].map((i) => fwd[i] + sx * right[i] + sy * up[i]));
            let best = Infinity, rgb = null;
            for (const t of prep) {
                const pv = cross(d, t.e2);
                const det = dot(t.e1, pv);
                if (Math.abs(det) < 1e-12) continue;
                const tv = sub(cam.eye, t.p[0]);
                const u = dot(tv, pv) / det;
                if (u < 0 || u > 1) continue;
                const qv = cross(tv, t.e1);
                const v = dot(d, qv) / det;
                if (v < 0 || u + v > 1) continue;
                const dist = dot(t.e2, qv) / det;
                if (dist < near || dist >= best) continue;
                let c = t.color;
                if (!c) {
                    const w0 = 1 - u - v;
                    const tu = w0 * t.uv[0][0] + u * t.uv[1][0] + v * t.uv[2][0];
                    const tt = w0 * t.uv[0][1] + u * t.uv[1][1] + v * t.uv[2][1];
                    const px = Math.min(t.tex.w - 1, Math.max(0, Math.floor((tu / t.tw) * t.tex.w)));
                    const py = Math.min(t.tex.h - 1, Math.max(0, Math.floor((tt / t.th) * t.tex.h)));
                    const o = (py * t.tex.w + px) * 4;
                    if (t.tex.px[o + 3] < 128) continue;
                    c = [t.tex.px[o], t.tex.px[o + 1], t.tex.px[o + 2]];
                }
                best = dist;
                rgb = c.map((k) => Math.min(255, k * t.light));
            }
            img.px.set(rgb ? [...rgb, 255] : bg, ((ry + y) * img.w + rx + x) * 4);
        }
}

const mode = process.argv[2] ?? "shot";
const SKY = [128, 176, 222, 255];
if (mode === "shot") {
    const S = load("RP/attachables/sorc_scythe.json", "RP/models/entity/sorc/sorc_scythe.geo.json", "RP/animations/sorc/sorc_scythe.animation.json");
    const unbound = { ...S.geo, bones: S.geo.bones.map((b) => ({ ...b, binding: undefined })) };
    const still = Object.fromEntries(Object.entries(S.pose).filter(([k]) => k !== "root_item"));
    const tris = [];
    geoTriangles(unbound, S.tex, still, I4(), null, tris);
    const eyeY = Number(process.argv[3] ?? 22.55);
    const [W, H] = [958, 503]; // the owner's 1915x1006 game viewport at half size
    const img = blank(W, H);
    raycast(img, [0, 0, W, H], tris, { eye: [0, eyeY, 0], forward: [0, 0, -1], fov: 70 }, SKY);
    writeFileSync(path.join(ROOT, "tools/holds/sorc_scythe_fp_shot.png"), encodePNG(img));
    console.log(`wrote tools/holds/sorc_scythe_fp_shot.png (${W}x${H}, eye y ${eyeY}, unbound + no root animation)`);
    // optional: the owner's screenshot (viewport = everything under the 23 px title bar) at half size, above the render
    if (process.argv[4]) {
        const shot = decodePNG(read(process.argv[4]));
        const both = blank(W, H * 2 + 4);
        for (let i = 0; i < both.w * both.h; i++) both.px.set([255, 0, 255, 255], i * 4);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const sx = Math.min(shot.w - 1, x * 2), sy = Math.min(shot.h - 1, 23 + y * 2);
                both.px.set(shot.px.subarray((sy * shot.w + sx) * 4, (sy * shot.w + sx) * 4 + 4), (y * W + x) * 4);
                both.px.set(img.px.subarray((y * W + x) * 4, (y * W + x) * 4 + 4), ((y + H + 4) * W + x) * 4);
            }
        writeFileSync(path.join(ROOT, "tools/holds/sorc_scythe_fp_shot_vs.png"), encodePNG(both));
        console.log("wrote tools/holds/sorc_scythe_fp_shot_vs.png (top: owner's screenshot, bottom: the hypothesis)");
    }
} else {
    const animOverride = process.argv[3];
    const arm = armMatrix({ pos: [13.5, -10, 12], rot: [95, -45, 115] });
    const attach = chain(handAttach(arm), T(0, 24, 0), T(0, 0, -1), T(0, -24, 0));
    const panels = [
        ["crusader_battleaxe", load("RP/attachables/crusader_battleaxe.attachable.json", "RP/models/entity/attachable/crusader_battleaxe.geo.json", "RP/animations/attachables/crusader_battleaxe.animation.json")],
        ["sorc_scythe", load("RP/attachables/sorc_scythe.json", "RP/models/entity/sorc/sorc_scythe.geo.json", "RP/animations/sorc/sorc_scythe.animation.json", animOverride)],
    ];
    const [PW, PH] = [480, 252];
    const img = blank(PW * panels.length + 4 * (panels.length + 1), PH + 8);
    for (let i = 0; i < img.w * img.h; i++) img.px.set([16, 18, 24, 255], i * 4);
    panels.forEach(([name, P], k) => {
        const tris = [];
        geoTriangles(P.geo, P.tex, P.pose, I4(), attach, tris);
        colorBox(arm, [4, 12, -2], [8, 24, 2], [214, 168, 132], tris);
        raycast(img, [4 + k * (PW + 4), 4, PW, PH], tris, { eye: [0, 27.6, 0], forward: [0, 0, 1], fov: 70 }, SKY);
        const d = tris.filter((t) => !t.color).flatMap((t) => t.p.map((q) => Math.hypot(q[0], q[1] - 27.6, q[2])));
        console.log(`${name.padEnd(20)} nearest item point to the eye ${Math.min(...d).toFixed(2)} units`);
    });
    const out = path.join(ROOT, "tools/holds/sorc_scythe_fp_rig.png");
    writeFileSync(out, encodePNG(img));
    console.log(`wrote ${path.relative(ROOT, out)}`);
}

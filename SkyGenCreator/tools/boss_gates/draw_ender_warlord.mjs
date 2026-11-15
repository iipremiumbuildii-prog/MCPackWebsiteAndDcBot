// tools/boss_gates/draw_ender_warlord.mjs - generates the Gate of the Ender Warlord art in one go, so geometry UVs,
// painted atlas, animated bone names and particle locators can never drift apart:
//   RP/models/entity/boss_gates/ender_warlord.geo.json      geometry.sg_gate_ender_warlord (the gate) and
//                                                            geometry.sg_gate_ender_warlord_portal (the void plane)
//   RP/textures/boss_gates/ender_warlord.png                 the 256x256 atlas (emissive alpha, see the lib)
//   RP/textures/boss_gates/ender_warlord_portal.png          the tileable 64x64 void (scrolled by uv_anim)
//   RP/textures/boss_gates/ender_warlord_fx.png              the 32x32 particle sheet
//   RP/animations/boss_gates/ender_warlord.animation.json    idle: swirls, blinking eyes, crown, eye pulse
//   RP/animation_controllers/boss_gates/ender_warlord.animation_controllers.json   the always-on particles
//   RP/particles/boss_gates/ender_warlord_*.json             (ender_warlord_fx.mjs)
// Hand-written (checked by render_ender_warlord.mjs): RP/entity/boss_gates/ender_warlord.entity.json,
// RP/render_controllers/boss_gates/ender_warlord.render_controllers.json, BP/entities/boss_gates/ender_warlord.json.
// Run: node tools/boss_gates/draw_ender_warlord.mjs   then   node tools/boss_gates/render_ender_warlord.mjs
import { encodePNG } from "../img.mjs";
import { blankImg, pack, buildGeometry, fmt, write, collect, FILES } from "./ender_warlord_lib.mjs";
import { PAINTERS } from "./ender_warlord_paint.mjs";
import { SPRITES, drawPortal, drawFxSheet } from "./ender_warlord_sprites.mjs";
import { BONES, PARTS, VOID, CROWN, PORTAL_EYES } from "./ender_warlord_parts.mjs";
import { FX, FX_PLAY } from "./ender_warlord_fx.mjs";

const TEX = 256;

// ------------------------------------------------------------------ geometry + atlas
const requests = new Map();
const { faces } = collect(PARTS, PAINTERS, SPRITES, requests);
const used = pack(requests, TEX, TEX);
const tex = blankImg(TEX, TEX);
for (const r of requests.values()) r.paint(tex, r.u, r.v);
const gate = buildGeometry({ id: "geometry.sg_gate_ender_warlord", bones: BONES, faces, requests, tex: TEX, bounds: [10, 9, [0, 3.6, 0]] });
const voidGeo = {
    description: { identifier: "geometry.sg_gate_ender_warlord_portal", texture_width: VOID.tex[0], texture_height: VOID.tex[1], visible_bounds_width: 6, visible_bounds_height: 6, visible_bounds_offset: [0, 2, 0] },
    bones: [
        {
            name: "void",
            pivot: VOID.c,
            cubes: [{ origin: [VOID.c[0] - VOID.w / 2, VOID.c[1] - VOID.h / 2, VOID.c[2]], size: [VOID.w, VOID.h, 0], uv: { north: { uv: [0, 0], uv_size: [VOID.tex[0], VOID.h] } } }],
        },
    ],
};
write(FILES.geo, fmt({ format_version: "1.16.0", "minecraft:geometry": [gate, voidGeo] }) + "\n");
write(FILES.tex, encodePNG(tex));
write(FILES.portal, encodePNG(drawPortal(VOID.tex[0])));
write(FILES.fx, encodePNG(drawFxSheet()));
const cubes = gate.bones.reduce(function (n, b) { return n + (b.cubes?.length ?? 0); }, 0);
console.log(`  geometry.sg_gate_ender_warlord: ${cubes} cubes, ${gate.bones.length} bones; ${requests.size} painted rects, atlas rows used ${used} of ${TEX}`);

// ------------------------------------------------------------------ idle animation (all Molang on q.life_time)
const T = "q.life_time";
const bones = {
    // the two swirls turn against each other and breathe
    swirl_a: { rotation: [0, 0, `${T} * 42`], scale: `1 + math.sin(${T} * 95) * 0.035` },
    swirl_b: { rotation: [0, 0, `${T} * -66`], scale: `1 + math.sin(${T} * 70 + 60) * 0.05` },
    // the Enderman eyes flare (a slow pulse, the slit widening)
    eye_l: { scale: [`1 + math.sin(${T} * 120) * 0.03`, `1 + math.max(0, math.sin(${T} * 120)) * 0.35`, 1] },
    eye_r: { scale: [`1 + math.sin(${T} * 120) * 0.03`, `1 + math.max(0, math.sin(${T} * 120)) * 0.35`, 1] },
    // the crown sways; every Eye of Ender bobs and looks about on its own phase
    crown: { position: [0, `math.sin(${T} * 55) * 0.8`, 0], rotation: [0, `math.sin(${T} * 18) * 5`, 0] },
};
for (const [i] of CROWN.entries()) {
    const ph = i * 72;
    bones[`ceye_${i}`] = {
        position: [0, `math.sin(${T} * 95 + ${ph}) * 1.3`, 0],
        rotation: [`math.sin(${T} * 47 + ${ph}) * 12`, `math.sin(${T} * 31 + ${ph * 1.3}) * 22`, 0],
    };
}
// the tiny portal eyes drift and blink (each on its own rhythm: |sin| near 0 closes the lid)
for (const [i] of PORTAL_EYES.entries()) {
    const f = 23 + ((i * 7) % 11) * 2.3;
    const ph = (i * 53) % 180;
    bones[`peye_${i}`] = {
        position: [`math.sin(${T} * ${30 + i * 7} + ${ph}) * 0.7`, `math.cos(${T} * ${25 + i * 5} + ${ph}) * 0.5`, 0],
        scale: [1, `math.clamp(math.abs(math.sin(${T} * ${f.toFixed(1)} + ${ph})) * 8, 0.1, 1)`, 1],
    };
}
const anim = { format_version: "1.8.0", animations: { "animation.sg_gate_ender_warlord.idle": { loop: true, animation_length: 10, bones } } };
write(FILES.anim, JSON.stringify(anim, null, "\t") + "\n");

// ------------------------------------------------------------------ always-on particles
const ctrl = {
    format_version: "1.10.0",
    animation_controllers: {
        "controller.animation.sg_gate_ender_warlord.fx": {
            initial_state: "default",
            states: {
                default: {
                    particle_effects: FX_PLAY.map(function ([effect, locator]) { return { effect, locator }; }),
                },
            },
        },
    },
};
write(FILES.ctrl, JSON.stringify(ctrl, null, "\t") + "\n");
for (const def of Object.values(FX)) {
    const id = def.particle_effect.description.identifier.replace("sg:", "");
    write(`RP/particles/boss_gates/${id}.json`, JSON.stringify(def, null, "\t") + "\n");
}

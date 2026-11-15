// tools/boss_gates/draw_wraith.mjs - generates the Gate of the Hollow Wraith (sg:gate_wraith) in one go, so the
// geometry UVs and the painted atlas can never drift apart:
//   RP/models/entity/boss_gates/wraith.geo.json   geometry.sg_gate_wraith (the gate) + geometry.sg_gate_wraith_portal
//   RP/textures/boss_gates/wraith.png             the 256x256 atlas (emissive alpha)
//   RP/textures/boss_gates/wraith_portal.png      the portal flipbook (21 frames, played by uv_anim)
//   RP/textures/boss_gates/wraith_fx.png          the particle sprite sheet
//   RP/particles/boss_gates/wraith_*.json         the particles
//   RP/entity, render_controllers, animations, animation_controllers /boss_gates/wraith*.json
//   BP/entities/boss_gates/wraith.json            the unkillable, inert gate entity
// Shapes: wraith_gate_parts.mjs; painters: wraith_gate_paint.mjs + wraith_gate_sprites.mjs; particles:
// wraith_gate_fx.mjs; JSON: wraith_gate_json.mjs.
// Run: node tools/boss_gates/draw_wraith.mjs   then   node tools/boss_gates/render_wraith.mjs
import { encodePNG } from "../img.mjs";
import { blankImg, collectRequests, pack, buildGeometry, cullHidden, fmt, write } from "./wraith_gate_lib.mjs";
import { BONES, STATIC_BONES, GATE_PARTS, PORTAL, PORTAL_BONES } from "./wraith_gate_parts.mjs";
import { PAINTERS } from "./wraith_gate_paint.mjs";
import { SPRITES, drawPortal, PORTAL_TEX } from "./wraith_gate_sprites.mjs";
import { FX, drawFxSheet } from "./wraith_gate_fx.mjs";
import { FILES, GEO_ID, PORTAL_GEO_ID, clientEntity, renderControllers, animations, controllers, behaviourEntity } from "./wraith_gate_json.mjs";

const TEX = 256;
const culled = cullHidden(GATE_PARTS, STATIC_BONES);
const requests = new Map();
const collected = collectRequests(GATE_PARTS, PAINTERS, SPRITES, requests);
const used = pack(requests, TEX, TEX);
const tex = blankImg(TEX, TEX);
for (const r of requests.values()) r.paint(tex, r.u, r.v);

// bounds: 6 blocks wide (spires), 7.1 tall (crown); the portal geometry shares them
const BOUNDS = [8, 8, [0, 3.6, 0]];
const gate = buildGeometry({ id: GEO_ID, bones: BONES, faces: collected.faces, requests, texW: TEX, texH: TEX, bounds: BOUNDS });
const portal = {
    description: { identifier: PORTAL_GEO_ID, texture_width: PORTAL_TEX, texture_height: PORTAL_TEX, visible_bounds_width: 8, visible_bounds_height: 8, visible_bounds_offset: [0, 3.6, 0] },
    bones: [
        {
            ...PORTAL_BONES[0],
            cubes: [
                {
                    origin: [PORTAL.c[0] - PORTAL.w / 2, PORTAL.c[1] - PORTAL.h / 2, PORTAL.c[2]],
                    size: [PORTAL.w, PORTAL.h, 0],
                    uv: { north: { uv: [0, 0], uv_size: [PORTAL.w, PORTAL.h] } },
                },
            ],
        },
    ],
};
write(FILES.geo, fmt({ format_version: "1.16.0", "minecraft:geometry": [gate, portal] }) + "\n");
write(FILES.tex, encodePNG(tex));
write(FILES.portalTex, encodePNG(drawPortal()));
write(FILES.fxTex, encodePNG(drawFxSheet()));
for (const def of Object.values(FX)) write(FILES.particle(def.particle_effect.description.identifier), JSON.stringify(def, null, "\t") + "\n");
const json = function (v) {
    return JSON.stringify(v, null, "\t") + "\n";
};
write(FILES.client, json(clientEntity()));
write(FILES.render, json(renderControllers()));
write(FILES.anim, json(animations()));
write(FILES.ctrl, json(controllers()));
write(FILES.bp, json(behaviourEntity()));

const cubes = gate.bones.reduce(function (n, b) {
    return n + (b.cubes?.length ?? 0);
}, 0);
console.log(`${GEO_ID}: ${cubes} cubes, ${gate.bones.length} bones, ${culled} hidden faces culled`);
console.log(`${requests.size} painted rects, atlas rows used ${used} of ${TEX}`);

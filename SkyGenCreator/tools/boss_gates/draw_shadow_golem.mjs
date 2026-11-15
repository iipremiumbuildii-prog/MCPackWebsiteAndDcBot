// tools/boss_gates/draw_shadow_golem.mjs - generates the Gate of the Shadow Golem (sg:gate_shadow_golem) in one go,
// so the geometry UVs, the painted atlas and the JSON around them never drift apart:
//   RP/models/entity/boss_gates/shadow_golem.geo.json                  geometry.sg_gate_shadow_golem
//   RP/textures/boss_gates/shadow_golem.png                            the 256x256 atlas (emissive alpha)
//   RP/textures/boss_gates/shadow_golem_fx.png                         the particle sprite sheet
//   RP/particles/boss_gates/shadow_golem_*.json                        sg:gate_shadow_golem_* particles
//   RP/entity/boss_gates/shadow_golem.entity.json                      the client entity
//   RP/animations/boss_gates/shadow_golem.animation.json               the idle animation
//   RP/animation_controllers/boss_gates/shadow_golem.animation_controllers.json   the ambient particle emitters
//   BP/entities/boss_gates/shadow_golem.json                           the unkillable behaviour entity
// Parts: shadow_golem_parts.mjs; painters: shadow_golem_paint.mjs + shadow_golem_sprites.mjs; particles:
// shadow_golem_fx.mjs; entity JSON: shadow_golem_entities.mjs.
// Run: node tools/boss_gates/draw_shadow_golem.mjs   then   node tools/boss_gates/render_shadow_golem.mjs
import { encodePNG } from "../img.mjs";
import { blankImg, collectRequests, pack, buildGeometry, fmt, write } from "./shadow_golem_lib.mjs";
import { PAINTERS } from "./shadow_golem_paint.mjs";
import { SPRITES } from "./shadow_golem_sprites.mjs";
import { BONES, PARTS } from "./shadow_golem_parts.mjs";
import { FX, FX_TEXTURE, drawFxSheet } from "./shadow_golem_fx.mjs";
import { ID, GEO_ID, TEX, ANIMATION_FILE, CONTROLLER_FILE, BEHAVIOUR_FILE, clientEntity } from "./shadow_golem_entities.mjs";

export const TEX_SIZE = 256;
export const FILES = {
    geo: "RP/models/entity/boss_gates/shadow_golem.geo.json",
    tex: `RP/${TEX}.png`,
    fx: `RP/${FX_TEXTURE}.png`,
    client: "RP/entity/boss_gates/shadow_golem.entity.json",
    anim: "RP/animations/boss_gates/shadow_golem.animation.json",
    ctrl: "RP/animation_controllers/boss_gates/shadow_golem.animation_controllers.json",
    bp: "BP/entities/boss_gates/shadow_golem.json",
    particle: function (name) {
        return `RP/particles/boss_gates/shadow_golem_${name}.json`;
    },
};

if (process.argv[1] && process.argv[1].endsWith("draw_shadow_golem.mjs")) {
    const { requests, faces } = collectRequests(PARTS, PAINTERS, SPRITES);
    const used = pack(requests, TEX_SIZE, TEX_SIZE);
    const tex = blankImg(TEX_SIZE, TEX_SIZE);
    for (const r of requests.values()) r.paint(tex, r.u, r.v);
    const g = buildGeometry({ id: GEO_ID, bones: BONES, faces, requests, tex: TEX_SIZE, bounds: [8, 8, [0, 3.5, 0]] });
    write(FILES.geo, fmt({ format_version: "1.16.0", "minecraft:geometry": [g] }) + "\n");
    write(FILES.tex, encodePNG(tex));
    const cubes = g.bones.reduce(function (n, b) {
        return n + (b.cubes?.length ?? 0);
    }, 0);
    console.log(`  ${GEO_ID}: ${cubes} cubes, ${g.bones.length} bones, ${requests.size} painted rects, atlas rows used ${used} of ${TEX_SIZE}`);

    const fxIds = {};
    for (const [name, def] of Object.entries(FX)) {
        fxIds[name] = def.particle_effect.description.identifier;
        write(FILES.particle(name), JSON.stringify(def, null, "\t") + "\n");
    }
    write(FILES.fx, encodePNG(drawFxSheet()));
    write(FILES.client, JSON.stringify(clientEntity(fxIds), null, "\t") + "\n");
    write(FILES.anim, JSON.stringify(ANIMATION_FILE, null, "\t") + "\n");
    write(FILES.ctrl, JSON.stringify(CONTROLLER_FILE, null, "\t") + "\n");
    write(FILES.bp, JSON.stringify(BEHAVIOUR_FILE, null, "\t") + "\n");
    console.log(`${ID}: done`);
}

// tools/bosses_new/draw_wraith.mjs - generates the Hollow Wraith boss art in one go, so the geometry UVs and
// the painted atlas can never drift apart:
//   RP/models/entity/bosses_new/wraith.geo.json        geometry.sg_wraith        (the boss, sg:boss_wraith)
//   RP/models/entity/bosses_new/wraith_shade.geo.json  geometry.sg_wraith_shade  (sg:hollow_shade)
//   RP/models/entity/bosses_new/wraith_bolt.geo.json   geometry.sg_wraith_bolt   (sg:wraith_bolt)
//   RP/textures/bosses_new/wraith.png                  the shared 256x256 atlas (emissive alpha, see wraith_lib)
//   RP/textures/items/bosses_new/summon_wraith.png     the 32x32 icon of sg:summon_wraith
// The parts live in wraith_parts(_minions).mjs, the painters in wraith_paint.mjs + wraith_sprites.mjs, the icon
// in wraith_icon.mjs; the particles and their sprite sheet come from wraith_fx.mjs (run separately).
// Run: node tools/bosses_new/draw_wraith.mjs   then   node tools/bosses_new/render_wraith.mjs
import { encodePNG } from "../img.mjs";
import { blankImg, collectRequests, pack, buildGeometry, fmt, write } from "./wraith_lib.mjs";
import { PAINTERS, SPRITES } from "./wraith_paint.mjs";
import { BOSS_BONES, BOSS_PARTS, SHADE_BONES, SHADE_PARTS, BOLT_BONES, BOLT_PARTS } from "./wraith_parts.mjs";
import { drawIcon } from "./wraith_icon.mjs";

const TEX = 256;
export const MODELS = [
    { id: "geometry.sg_wraith", file: "RP/models/entity/bosses_new/wraith.geo.json", bones: BOSS_BONES, parts: BOSS_PARTS, bounds: [8, 7, [0, 3, 0]] },
    { id: "geometry.sg_wraith_shade", file: "RP/models/entity/bosses_new/wraith_shade.geo.json", bones: SHADE_BONES, parts: SHADE_PARTS, bounds: [2, 2, [0, 0.6, 0]] },
    { id: "geometry.sg_wraith_bolt", file: "RP/models/entity/bosses_new/wraith_bolt.geo.json", bones: BOLT_BONES, parts: BOLT_PARTS, bounds: [1.5, 1.5, [0, 0.2, 0]] },
];
export const TEXTURE = "RP/textures/bosses_new/wraith.png";
export const ICON = "RP/textures/items/bosses_new/summon_wraith.png";

// one request map for all three models: they share the atlas
const requests = new Map();
for (const m of MODELS) m.collected = collectRequests(m.parts, PAINTERS, SPRITES, requests);
const used = pack(requests, TEX, TEX);
const tex = blankImg(TEX, TEX);
for (const r of requests.values()) r.paint(tex, r.u, r.v);

for (const m of MODELS) {
    const g = buildGeometry({ id: m.id, bones: m.bones, faces: m.collected.faces, requests, tex: TEX, bounds: m.bounds });
    write(m.file, fmt({ format_version: "1.16.0", "minecraft:geometry": [g] }) + "\n");
    const cubes = g.bones.reduce(function (n, b) {
        return n + (b.cubes?.length ?? 0);
    }, 0);
    console.log(`  ${m.id}: ${cubes} cubes, ${g.bones.length} bones`);
}
write(TEXTURE, encodePNG(tex));
write(ICON, encodePNG(drawIcon()));
console.log(`${requests.size} painted rects, atlas rows used ${used} of ${TEX}`);

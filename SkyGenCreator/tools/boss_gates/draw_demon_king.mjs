// tools/boss_gates/draw_demon_king.mjs - generates the Gate of the Demon King (sg:gate_demon_king) in one go, so
// the geometry UVs, the painted atlas frames, the client/behaviour entities, animations and particles never drift:
//   RP/models/entity/boss_gates/demon_king.geo.json            geometry.sg_gate_demon_king
//   RP/textures/boss_gates/demon_king.png + demon_king_f1..f5  the 256x256 atlas, one per flipbook frame
//   RP/textures/boss_gates/demon_king_fx.png                   the particle sprite sheet
//   RP/entity/boss_gates/demon_king.entity.json                client entity (emissive-alpha material)
//   RP/render_controllers/boss_gates/demon_king.render_controllers.json   the texture flipbook
//   RP/animations/boss_gates/demon_king.animation.json         idle: portal swirl, eye, breathing jaw, chains
//   RP/animation_controllers/boss_gates/demon_king.animation_controllers.json   the ambient particles
//   RP/particles/boss_gates/demon_king_*.json                  embers, haze, eye, sparks, burst, burst_smoke
//   BP/entities/boss_gates/demon_king.json                     the unkillable, immovable, interactable gate
// Run: node tools/boss_gates/draw_demon_king.mjs   then   node tools/boss_gates/render_demon_king.mjs
import { encodePNG } from "../img.mjs";
import { blankImg, buildGeometry, fmt, write } from "../bosses_new/wraith_lib.mjs";
import { BONES, PARTS, PORTAL_CENTRE } from "./demon_king_parts.mjs";
import { PAINTERS, SPRITES, setFrame, NF } from "./demon_king_paint.mjs";
import { FX, drawFxSheet, FX_TEXTURE } from "./demon_king_fx.mjs";

export const ID = "sg:gate_demon_king";
export const GEO_ID = "geometry.sg_gate_demon_king";
export const TEX = 256;
export const FILES = {
    geo: "RP/models/entity/boss_gates/demon_king.geo.json",
    tex: "RP/textures/boss_gates/demon_king",
    client: "RP/entity/boss_gates/demon_king.entity.json",
    rc: "RP/render_controllers/boss_gates/demon_king.render_controllers.json",
    anim: "RP/animations/boss_gates/demon_king.animation.json",
    ctrl: "RP/animation_controllers/boss_gates/demon_king.animation_controllers.json",
    bp: "BP/entities/boss_gates/demon_king.json",
};
// BP boxes (blocks). The collision box is square (Bedrock boxes do not turn with the entity): it covers the
// plinth's depth and the maw between the pillars, up to the head beam, so players walk up to the gate and bump
// into it but cannot walk through; the hit box also covers the roof and crest so any click on the gate counts.
export const COLLISION = { width: 4, height: 4.25 };
export const HITBOX = { width: 4.4, height: 7, pivot: [0, 3.5, 0] };

const FACES = ["north", "south", "east", "west", "up", "down"];
const FACE_DIMS = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
const texels = function (v) {
    return Math.max(1, Math.ceil(v - 1e-6));
};

/** Face requests (identical paints share one rect). Supports `hide` (faces with no uv) and `dens`. */
export function collect(parts, painters, sprites) {
    const requests = new Map();
    const faces = [];
    for (const part of parts) {
        const out = {};
        const share = part.share ?? part.name;
        if (part.plane) {
            const tw = part.tw ?? texels(part.w);
            const th = part.th ?? texels(part.h);
            const key = `sprite:${part.sprite}:${share}:${tw}x${th}`;
            const paint = sprites[part.sprite];
            if (!paint) throw new Error(`no sprite painter ${part.sprite}`);
            const draw = part.flip
                ? function (img, x, y) {
                      const tmp = blankImg(tw, th);
                      paint(tmp, 0, 0, tw, th, part);
                      for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) img.px.set(tmp.px.subarray((j * tw + i) * 4, (j * tw + i) * 4 + 4), ((y + j) * img.w + x + tw - 1 - i) * 4);
                  }
                : function (img, x, y) {
                      paint(img, x, y, tw, th, part);
                  };
            requests.set(key, { w: tw, h: th, paint: draw });
            out[{ x: "north", z: "east", y: "up" }[part.plane]] = key;
        } else {
            for (const face of FACES) {
                if (part.hide?.includes(face)) continue;
                const dens = typeof part.dens === "object" ? part.dens[face] ?? 1 : part.dens ?? 1;
                const [fw, fh] = FACE_DIMS[face].map(function (axis) {
                    return texels(part.s[axis] * dens);
                });
                const key = `${part.mat}:${part.look ?? ""}:${share}:${face}:${fw}x${fh}`;
                const paint = painters[part.mat];
                if (!paint) throw new Error(`no painter ${part.mat}`);
                requests.set(key, { w: fw, h: fh, paint: function (img, x, y) { paint(img, x, y, fw, fh, face, part); } });
                out[face] = key;
            }
        }
        faces.push({ part, faces: out });
    }
    return { requests, faces };
}

/**
 * Skyline bottom-left packer (tallest first): each rect goes where its top edge lands lowest. Sets r.u / r.v and
 * returns the rows used; throws when the atlas overflows. Packs far tighter than a shelf packer for these mixed
 * strips (the atlas runs near full).
 */
export function packSkyline(requests, W, H) {
    const order = [...requests.values()].sort(function (a, b) {
        return b.h - a.h || b.w - a.w;
    });
    let sky = [{ x: 0, y: 0, w: W }];
    let top = 0;
    for (const r of order) {
        let best = null;
        for (let i = 0; i < sky.length; i++) {
            if (W < sky[i].x + r.w) break;
            // the rect spans segments i.. until its width is covered; it rests on the highest of them
            let y = 0;
            let covered = 0;
            for (let j = i; j < sky.length && covered < r.w; j++) {
                y = Math.max(y, sky[j].y);
                covered += sky[j].w;
            }
            if (!best || y < best.y || (y === best.y && sky[i].x < best.x)) best = { x: sky[i].x, y };
        }
        if (!best || H < best.y + r.h) throw new Error(`atlas overflow at ${r.w}x${r.h}`);
        r.u = best.x;
        r.v = best.y;
        top = Math.max(top, best.y + r.h);
        // raise the skyline under the rect
        const next = [];
        for (const s of sky) {
            const a = s.x;
            const b = s.x + s.w;
            if (b <= best.x || best.x + r.w <= a) next.push(s);
            else {
                if (a < best.x) next.push({ x: a, y: s.y, w: best.x - a });
                if (best.x + r.w < b) next.push({ x: best.x + r.w, y: s.y, w: b - best.x - r.w });
            }
        }
        next.push({ x: best.x, y: best.y + r.h, w: r.w });
        next.sort(function (p, q) {
            return p.x - q.x;
        });
        sky = [];
        for (const s of next) {
            const last = sky[sky.length - 1];
            if (last && last.y === s.y && last.x + last.w === s.x) last.w += s.w;
            else sky.push({ ...s });
        }
    }
    return top;
}

export function build() {
    const { requests, faces } = collect(PARTS, PAINTERS, SPRITES);
    const used = packSkyline(requests, TEX, TEX);
    const frames = [];
    for (let f = 0; f < NF; f++) {
        setFrame(f);
        const img = blankImg(TEX, TEX);
        for (const r of requests.values()) r.paint(img, r.u, r.v);
        frames.push(img);
    }
    setFrame(0);
    const geo = buildGeometry({ id: GEO_ID, bones: BONES, faces, requests, tex: TEX, bounds: [8, 8, [0, 3.6, 0]] });
    return { geo, frames, used, rects: requests.size };
}

const frameTex = function (f) {
    return f === 0 ? FILES.tex : `${FILES.tex}_f${f}`;
};
const texKey = function (f) {
    return f === 0 ? "default" : `f${f}`;
};

export const ANIMATIONS = {
    format_version: "1.8.0",
    animations: {
        "animation.sg_gate_demon_king.idle": {
            loop: true,
            bones: {
                // the portal: a wide red spiral turning slowly, a tight orange one against it, a throbbing core
                swirl_a: { rotation: [0, 0, "q.life_time * 38"] },
                swirl_b: { rotation: [0, 0, "q.life_time * -72"] },
                core: { rotation: [0, 0, "q.life_time * 120"], scale: "1 + math.sin(q.life_time * 200) * 0.08" },
                // the maw breathes: the upper jaw lifts and settles
                jaw: { position: [0, "0.45 + math.sin(q.life_time * 50) * 0.45", 0] },
                // the burning eye throbs; its slit pupil wanders
                eye: { scale: "1 + math.sin(q.life_time * 160) * 0.05" },
                pupil: { position: ["math.sin(q.life_time * 35) * 1.1 + math.sin(q.life_time * 91) * 0.35", "math.sin(q.life_time * 57) * 0.4", 0] },
                // the lantern chains sway
                chain_p: { rotation: ["math.sin(q.life_time * 48) * 2.5", 0, "math.sin(q.life_time * 33) * 3.5"] },
                chain_n: { rotation: ["math.sin(q.life_time * 48 + 70) * 2.5", 0, "math.sin(q.life_time * 33 + 120) * 3.5"] },
            },
        },
    },
};
export const CONTROLLERS = {
    format_version: "1.10.0",
    animation_controllers: {
        "controller.animation.sg_gate_demon_king.fx": {
            initial_state: "burning",
            states: {
                burning: {
                    particle_effects: [
                        { effect: "embers", locator: "portal_loc" },
                        { effect: "haze", locator: "maw_loc" },
                        { effect: "eye", locator: "eye_loc" },
                        { effect: "sparks", locator: "lantern_p_loc" },
                        { effect: "sparks", locator: "lantern_n_loc" },
                    ],
                },
            },
        },
    },
};
export const RENDER = {
    format_version: "1.8.0",
    render_controllers: {
        "controller.render.sg_gate_demon_king": {
            arrays: { textures: { "Array.frames": Array.from({ length: NF }, function (_, f) { return `Texture.${texKey(f)}`; }) } },
            geometry: "Geometry.default",
            materials: [{ "*": "Material.default" }],
            // the atlas flipbook: the lava boils, the maw's light pulses, the eye throbs, the lanterns flicker
            textures: [`Array.frames[math.mod(math.floor(q.life_time * 6), ${NF})]`],
        },
    },
};
export const CLIENT = {
    format_version: "1.10.0",
    "minecraft:client_entity": {
        description: {
            identifier: ID,
            materials: { default: "entity_emissive_alpha" },
            textures: Object.fromEntries(Array.from({ length: NF }, function (_, f) { return [texKey(f), frameTex(f).replace(/^RP\//, "")]; })),
            geometry: { default: GEO_ID },
            render_controllers: ["controller.render.sg_gate_demon_king"],
            animations: { idle: "animation.sg_gate_demon_king.idle", fx: "controller.animation.sg_gate_demon_king.fx" },
            scripts: { animate: ["idle", "fx"] },
            particle_effects: Object.fromEntries(["embers", "haze", "eye", "sparks"].map(function (k) { return [k, FX[k].particle_effect.description.identifier]; })),
        },
    },
};
export const BEHAVIOUR = {
    format_version: "1.26.0",
    "minecraft:entity": {
        description: { identifier: ID, is_spawnable: false, is_summonable: true },
        components: {
            "minecraft:type_family": { family: ["sg_boss_gate", "inanimate"] },
            "minecraft:collision_box": { width: COLLISION.width, height: COLLISION.height },
            "minecraft:custom_hit_test": { hitboxes: [{ width: HITBOX.width, height: HITBOX.height, pivot: HITBOX.pivot }] },
            // solid to players and mobs (like a shulker or a boat): walk up to it, stand on it, never through it
            "minecraft:is_collidable": {},
            "minecraft:health": { value: 1000, max: 1000 },
            "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage: "no" }] },
            "minecraft:fire_immune": {},
            "minecraft:knockback_resistance": { value: 1 },
            "minecraft:pushable": { is_pushable: false, is_pushable_by_piston: false },
            "minecraft:physics": { has_gravity: false },
            "minecraft:persistent": {},
            // a script turning the gate (setRotation / teleport with a facing) turns the model at once
            "minecraft:body_rotation_always_follows_head": {},
            "minecraft:conditional_bandwidth_optimization": {},
            // gives touch players an "Open Gate" button; the menu itself is the script's (playerInteractWithEntity)
            "minecraft:interact": {
                interactions: [{ on_interact: { filters: { test: "is_family", subject: "other", value: "player" }, event: "sg:gate_interact", target: "self" }, swing: true, interact_text: "Open Gate" }],
            },
        },
        events: { "sg:gate_interact": {} },
    },
};

if (process.argv[1] && process.argv[1].endsWith("draw_demon_king.mjs")) {
    const { geo, frames, used, rects } = build();
    write(FILES.geo, fmt({ format_version: "1.16.0", "minecraft:geometry": [geo] }) + "\n");
    frames.forEach(function (img, f) {
        write(`${frameTex(f)}.png`, encodePNG(img));
    });
    write(`RP/${FX_TEXTURE}.png`, encodePNG(drawFxSheet()));
    for (const [short, def] of Object.entries(FX)) write(`RP/particles/boss_gates/demon_king_${short}.json`, JSON.stringify(def, null, "\t") + "\n");
    write(FILES.client, JSON.stringify(CLIENT, null, "\t") + "\n");
    write(FILES.rc, JSON.stringify(RENDER, null, "\t") + "\n");
    write(FILES.anim, JSON.stringify(ANIMATIONS, null, "\t") + "\n");
    write(FILES.ctrl, JSON.stringify(CONTROLLERS, null, "\t") + "\n");
    write(FILES.bp, JSON.stringify(BEHAVIOUR, null, "\t") + "\n");
    const cubes = geo.bones.reduce(function (n, b) {
        return n + (b.cubes?.length ?? 0);
    }, 0);
    console.log(`${GEO_ID}: ${cubes} cubes, ${geo.bones.length} bones; ${rects} painted rects, atlas rows used ${used} of ${TEX}; ${NF} frames`);
    console.log(`portal centre (model px): ${PORTAL_CENTRE.join(", ")}`);
}

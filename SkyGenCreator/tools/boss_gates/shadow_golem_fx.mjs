// tools/boss_gates/shadow_golem_fx.mjs - the Gate of the Shadow Golem's particles (RP/particles/boss_gates/
// shadow_golem_*.json) and their sprite sheet (RP/textures/boss_gates/shadow_golem_fx.png, 64x64).
// Every effect is orientation-free (spheres, or discs lying in the ground plane), so it looks the same whichever
// way the gate faces. No particle is lit by the world, so the glowing ones glow at night.
//   ambient (the client entity's fx controller): smoke  - black-teal smoke curling out of the portal (blend)
//                                               runes  - glowing runes drifting slowly out of the portal
//                                               motes  - teal motes rising from the cracked ground
//                                               dust   - grit trickling from the cracked lintel
//                                               eyes   - wisps rising off the rune eyes
//   for the gate script when a boss is summoned out of the portal (spawnParticle at the portal centre):
//                                               surge, surge_runes - a burst of teal smoke and runes
import { blankImg, put, clamp, h3, fbm, GLYPHS } from "./shadow_golem_lib.mjs";

export const FX_SIZE = 64;
export const FX_TEXTURE = "textures/boss_gates/shadow_golem_fx";
const AGE = "v.particle_age / v.particle_lifetime";

function flip(u, v, cell, frames, opts = {}) {
    return {
        texture_width: FX_SIZE,
        texture_height: FX_SIZE,
        flipbook: { base_UV: [u, v], size_UV: [cell, cell], step_UV: [cell, 0], frames_per_second: opts.fps ?? 8, max_frame: frames, stretch_to_lifetime: opts.stretch ?? false, loop: opts.loop ?? true },
    };
}
function billboard(size, uv) {
    return { size: [size, size], facing_camera_mode: "rotate_xyz", uv };
}
function effect(id, material, components) {
    return { format_version: "1.10.0", particle_effect: { description: { identifier: `sg:gate_shadow_golem_${id}`, basic_render_parameters: { material, texture: FX_TEXTURE } }, components } };
}
function fade(stops) {
    return { color: { interpolant: AGE, gradient: stops } };
}
const SMOKE = flip(0, 0, 16, 4, { stretch: true, loop: false });
const SPARK = flip(0, 24, 8, 4, { stretch: true, loop: false });
const RUNE = { texture_width: FX_SIZE, texture_height: FX_SIZE, uv: ["math.floor(v.particle_random_3 * 8) * 8", 16], uv_size: [8, 8] };

// short name (the client entity's key) -> definition; colours are #AARRGGBB
export const FX = {
    smoke: effect("smoke", "particles_blend", {
        "minecraft:emitter_rate_steady": { spawn_rate: 5, max_particles: 18 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_sphere": { radius: 0.85, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "2.2 + v.particle_random_1 * 1.2" },
        "minecraft:particle_initial_speed": 0.14,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.32, 0], linear_drag_coefficient: 0.9 },
        "minecraft:particle_appearance_billboard": billboard(`0.18 + ${AGE} * 0.5`, SMOKE),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00102A2C", "0.2": "#D0122C30", "0.6": "#900A1C20", "1.0": "#00050C0E" }),
    }),
    runes: effect("runes", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 1.8, max_particles: 8 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_sphere": { radius: 1.0, surface_only: true, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "3 + v.particle_random_1 * 1.5" },
        "minecraft:particle_initial_speed": 0.08,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.1, 0], linear_drag_coefficient: 0.6 },
        "minecraft:particle_appearance_billboard": billboard(0.12, RUNE),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#0030E0C0", "0.2": "#FF70FFE0", "0.75": "#C030D0B0", "1.0": "#0020A090" }),
    }),
    motes: effect("motes", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 5, max_particles: 16 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_disc": { radius: 2.4, plane_normal: "y", direction: [0, 1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.8 + v.particle_random_1 * 1.0" },
        "minecraft:particle_initial_speed": 0.15,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.35, 0], linear_drag_coefficient: 0.8 },
        "minecraft:particle_appearance_billboard": billboard(`0.05 - ${AGE} * 0.02`, SPARK),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#0060FFD8", "0.15": "#FF80FFE6", "0.7": "#D030C8A8", "1.0": "#00108060" }),
    }),
    dust: effect("dust", "particles_alpha", {
        "minecraft:emitter_rate_steady": { spawn_rate: 0.8, max_particles: 4 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_disc": { radius: 2.0, plane_normal: "y", direction: [0, -1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: 1.1 },
        "minecraft:particle_initial_speed": 0,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, -7, 0] },
        "minecraft:particle_motion_collision": { coefficient_of_restitution: 0.1, collision_drag: 6, collision_radius: 0.03 },
        "minecraft:particle_appearance_billboard": billboard(0.035, { texture_width: FX_SIZE, texture_height: FX_SIZE, uv: ["32 + math.floor(v.particle_random_2 * 4) * 8", 24], uv_size: [8, 8] }),
    }),
    eyes: effect("eyes", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 2.5, max_particles: 5 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_sphere": { radius: 0.12, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.9 + v.particle_random_1 * 0.4" },
        "minecraft:particle_initial_speed": 0.05,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.45, 0], linear_drag_coefficient: 1.0 },
        "minecraft:particle_appearance_billboard": billboard(`0.06 - ${AGE} * 0.035`, SPARK),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFB0FFEE", "0.4": "#E050F0D0", "1.0": "#0010806A" }),
    }),
    surge: effect("surge", "particles_add", {
        "minecraft:emitter_rate_instant": { num_particles: 70 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_sphere": { radius: 0.4, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.0 + v.particle_random_1 * 0.8" },
        "minecraft:particle_initial_speed": "2.5 + v.particle_random_2 * 3",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.6, 0], linear_drag_coefficient: 2.4 },
        "minecraft:particle_appearance_billboard": billboard(`0.3 - ${AGE} * 0.2`, SMOKE),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFA0FFE8", "0.3": "#E040D8B8", "1.0": "#00103030" }),
    }),
    surge_runes: effect("surge_runes", "particles_add", {
        "minecraft:emitter_rate_instant": { num_particles: 16 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_sphere": { radius: 0.6, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.6 + v.particle_random_1 * 0.6" },
        "minecraft:particle_initial_speed": 1.3,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.3, 0], linear_drag_coefficient: 1.2 },
        "minecraft:particle_appearance_billboard": billboard(0.13, RUNE),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFB0FFEE", "0.6": "#D040E0C0", "1.0": "#0020A090" }),
    }),
};

// ------------------------------------------------------------------ the sprite sheet
// row 0-15: four smoke puffs 16x16 (dense -> wispy); row 16-23: eight runes; row 24-31: spark frames (x 0-31) and
// grit bits (x 32-63). Sprites are white / grey so the tint gradients colour them; alpha carries softness.
export function drawFxSheet() {
    const img = blankImg(FX_SIZE, FX_SIZE);
    for (let f = 0; f < 4; f++) {
        const R = 4 + f * 1.3;
        for (let j = 0; j < 16; j++) {
            for (let i = 0; i < 16; i++) {
                const d = Math.hypot(i - 7.5, j - 7.5);
                const n = fbm(i / 3 + f * 5, j / 3, f, 81);
                const v = 1 - d / R + (n - 0.5) * (0.6 + f * 0.25);
                if (v <= 0 || 7 < d) continue;
                const a = clamp(Math.round(v * (330 - f * 50)), 30, 255);
                const g = clamp(Math.round(170 + v * 90), 0, 255);
                put(img, f * 16 + i, j, [g, g, g], f === 3 && h3(i, j, 0, 5) < 0.3 ? 0 : a);
            }
        }
    }
    for (let k = 0; k < 8; k++) {
        for (let v = 0; v < 7; v++) {
            for (let u = -1; u < 6; u++) {
                if (GLYPHS[k](u, v)) put(img, k * 8 + 1 + u, 16 + v, [255, 255, 255], 255);
                else if (u >= 0 && (GLYPHS[k](u - 1, v) || GLYPHS[k](u + 1, v))) put(img, k * 8 + 1 + u, 16 + v, [200, 200, 200], 90);
            }
        }
    }
    const SPARKS = [[[3, 1, 255], [3, 2, 255], [1, 3, 255], [2, 3, 255], [3, 3, 255], [4, 3, 255], [5, 3, 255], [3, 4, 255], [3, 5, 255], [2, 2, 120], [4, 4, 120], [2, 4, 120], [4, 2, 120]], [[3, 2, 255], [2, 3, 255], [3, 3, 255], [4, 3, 255], [3, 4, 255]], [[3, 3, 255], [4, 3, 200], [3, 4, 200], [4, 4, 160]], [[3, 3, 220]]];
    SPARKS.forEach(function (pts, f) {
        for (const [u, v, a] of pts) put(img, f * 8 + u, 24 + v, [255, 255, 255], a);
    });
    const GRIT = [[[3, 3], [4, 3], [3, 4]], [[3, 3], [4, 4]], [[2, 3], [3, 3], [4, 3], [3, 4]], [[4, 4], [3, 4]]];
    GRIT.forEach(function (pts, f) {
        for (const [u, v] of pts) put(img, 32 + f * 8 + u, 24 + v, u === 3 ? [150, 142, 128] : [104, 98, 90], 255);
    });
    return img;
}

// tools/boss_gates/wraith_gate_fx.mjs - the particles of the Gate of the Hollow Wraith: RP/particles/boss_gates/
// wraith_*.json and their 64x64 sprite sheet RP/textures/boss_gates/wraith_fx.png. No particle is lit by the world,
// so they glow at night; particles_add ones are additive light.
//   always on (controller.animation.sg_gate_wraith.fx): soul wisps rising out of the maw (portal_loc), motes
//   spiralling into the portal (portal_loc, in the portal's plane), violet mist rolling off the dais (base_loc),
//   cyan twinkles round the crown and the spire tips (crown_loc, tip_r_loc, tip_l_loc).
//   on demand: sg:gate_wraith_burst - a burst of souls for the moment the boss steps out of the portal (the boss
//   system spawns it at the portal centre with dimension.spawnParticle).
import { blankImg, put } from "./wraith_gate_lib.mjs";

export const FX_TEXTURE = "textures/boss_gates/wraith_fx";
export const FX_SIZE = 64;
const AGE = "v.particle_age / v.particle_lifetime";

function flip(col, row, frames, opts = {}) {
    return {
        texture_width: FX_SIZE,
        texture_height: FX_SIZE,
        flipbook: {
            base_UV: [col * 8, row * 8],
            size_UV: [8, 8],
            step_UV: [8, 0],
            frames_per_second: opts.fps ?? 8,
            max_frame: frames,
            stretch_to_lifetime: opts.stretch ?? false,
            loop: opts.loop ?? true,
        },
    };
}
function billboard(size, uv) {
    return { size: [size, size], facing_camera_mode: "rotate_xyz", uv };
}
function effect(id, material, components) {
    return {
        format_version: "1.10.0",
        particle_effect: { description: { identifier: `sg:${id}`, basic_render_parameters: { material, texture: FX_TEXTURE } }, components },
    };
}
function fade(stops) {
    return { color: { interpolant: AGE, gradient: stops } };
}

// short name (client entity key) -> definition; colours are #AARRGGBB
export const FX = {
    wisps: effect("gate_wraith_wisps", "particles_add", {
        "minecraft:emitter_local_space": { position: true, rotation: true },
        "minecraft:emitter_rate_steady": { spawn_rate: 5, max_particles: 14 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_disc": { radius: 0.8, plane_normal: "z", direction: [0, 1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "2.0 + v.particle_random_1 * 1.2" },
        "minecraft:particle_initial_speed": 0.2,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.55, 0], linear_drag_coefficient: 1.1 },
        "minecraft:particle_appearance_billboard": billboard(`0.16 - ${AGE} * 0.07`, flip(0, 2, 4, { fps: 6 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00A0F0FF", "0.15": "#FFB8F4FF", "0.55": "#E0B48CF0", "1.0": "#00703CC0" }),
    }),
    swirl: effect("gate_wraith_swirl", "particles_add", {
        "minecraft:emitter_local_space": { position: true, rotation: true },
        "minecraft:emitter_rate_steady": { spawn_rate: 5, max_particles: 12 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": { max_lifetime: 2.4 },
        "minecraft:particle_motion_parametric": {
            relative_position: [
                `math.cos(v.particle_random_1 * 360 + v.particle_age * 160) * (1 - ${AGE}) * 0.85`,
                `math.sin(v.particle_random_1 * 360 + v.particle_age * 160) * (1 - ${AGE}) * 1.55`,
                0,
            ],
        },
        "minecraft:particle_appearance_billboard": billboard(`0.07 + (1 - ${AGE}) * 0.05`, flip(4, 1, 2, { fps: 6 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00B070FF", "0.2": "#FFC090FF", "0.75": "#FF70E8FF", "1.0": "#80FFFFFF" }),
    }),
    mist: effect("gate_wraith_mist", "particles_blend", {
        "minecraft:emitter_rate_steady": { spawn_rate: 5, max_particles: 16 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_disc": { radius: 1.8, plane_normal: "y", surface_only: true, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "2.2 + v.particle_random_1 * 1.0" },
        "minecraft:particle_initial_speed": 0.22,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, -0.12, 0], linear_drag_coefficient: 0.7 },
        "minecraft:particle_appearance_billboard": billboard(`0.22 + ${AGE} * 0.34`, flip(0, 0, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00A078D8", "0.25": "#A0845AB8", "1.0": "#00402868" }),
    }),
    sparkle: effect("gate_wraith_sparkle", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 5, max_particles: 8 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_sphere": { radius: 0.65, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.5 + v.particle_random_1 * 0.4" },
        "minecraft:particle_initial_speed": 0.06,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard(0.09, flip(0, 1, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": { color: ["v.particle_random_2 < 0.6 ? 0.55 : 0.9", "v.particle_random_2 < 0.6 ? 0.95 : 0.8", 1, 1] },
    }),
    burst: effect("gate_wraith_burst", "particles_add", {
        "minecraft:emitter_rate_instant": { num_particles: 60 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_sphere": { radius: 0.4, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.0 + v.particle_random_1 * 0.9" },
        "minecraft:particle_initial_speed": "2.2 + v.particle_random_2 * 2.6",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.8, 0], linear_drag_coefficient: 2.2 },
        "minecraft:particle_appearance_billboard": billboard(`0.2 - ${AGE} * 0.1`, flip(4, 0, 4, { fps: 12 })),
        "minecraft:particle_appearance_tinting": { color: ["v.particle_random_3 < 0.5 ? 0.45 : 0.72", "v.particle_random_3 < 0.5 ? 0.92 : 0.46", 1, `1 - ${AGE}`] },
    }),
};

// ------------------------------------------------------------------ sprite sheet (8x8 cells, grey = tinted)
// row 0: 0-3 mist puff (dense -> dispersing), 4-7 soul flame; row 1: 0-3 sparkle, 4-5 mote;
// row 2: 0-3 soul wisp (a little ghost flame with a trailing tail, swaying)
const W = [255, 255, 255];
const G1 = [205, 205, 205];
const G2 = [150, 150, 150];
const KEY = { "#": [W, 255], "o": [G1, 255], "+": [G2, 255] };
const CELLS = [
    [0, 0, ["........", "..+oo+..", ".+o##o+.", ".o####o.", ".o####o.", ".+o##o+.", "..+oo+..", "........"]],
    [1, 0, [".+o++o+.", "+o####o+", "o######o", "o#####o+", "+o####o.", ".+o+oo+.", "..+..+..", "........"]],
    [2, 0, ["..+..+..", ".+o++o+.", "+o+##+o.", ".o#oo#o+", "+o+##+o.", ".+o++o..", "..+..+..", "........"]],
    [3, 0, ["........", ".+...+..", "...o....", "+.....+.", "....o...", ".+.....+", "...+....", "........"]],
    [4, 0, ["........", "........", "...+....", "...o....", "..o#o...", "..###...", "...o....", "........"]],
    [5, 0, ["...+....", "...o....", "..o#o...", "..o#o+..", ".o###o..", ".o###o..", "..o#o...", "...+...."]],
    [6, 0, ["....+...", "...o+...", "...#o...", "..o#o...", "..###o..", ".o###o..", "..o#o...", "...+...."]],
    [7, 0, ["........", "..+.....", "...o....", "...o+...", "..o#o...", "..o#o...", "...o....", "........"]],
    [0, 1, ["........", "........", "........", "...#....", "........", "........", "........", "........"]],
    [1, 1, ["........", "........", "...o....", "..o#o...", "...o....", "........", "........", "........"]],
    [2, 1, ["...o....", "...o....", ".o.o.o..", "oo###oo.", ".o.o.o..", "...o....", "...o....", "........"]],
    [3, 1, ["........", "...o....", "...o....", ".oo#oo..", "...o....", "...o....", "........", "........"]],
    [4, 1, ["........", "........", "...o....", "..o##o..", "..o##o..", "...o....", "........", "........"]],
    [5, 1, ["........", "........", "...o....", "..o#o...", "...o....", "........", "........", "........"]],
    [0, 2, ["..o##o..", ".o####o.", ".o#o#o#.", ".o####o.", "..o###o.", "...o##+.", "....o+..", ".....+.."]],
    [1, 2, ["..o##o..", ".o####o.", ".#o#o#o.", ".o####o.", ".o###o..", ".+##o...", "..+o....", "..+....."]],
    [2, 2, ["........", "..o##o..", ".o####o.", ".o#o#o#.", ".o####o.", "..o##o+.", "...+o...", "....+..."]],
    [3, 2, ["........", "..o##o..", ".o####o.", ".#o#o#o.", ".o####o.", ".+o##o..", "...o+...", "...+...."]],
];
export function drawFxSheet() {
    const img = blankImg(FX_SIZE, FX_SIZE);
    for (const [col, row, rows] of CELLS) {
        for (const [y, line] of rows.entries()) {
            for (const [x, ch] of [...line].entries()) {
                const k = KEY[ch];
                if (k) put(img, col * 8 + x, row * 8 + y, k[0], k[1]);
            }
        }
    }
    return img;
}

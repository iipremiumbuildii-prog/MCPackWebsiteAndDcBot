// tools/boss_gates/demon_king_fx.mjs - the particles of the Gate of the Demon King and their 64x64 sprite sheet
// (RP/textures/boss_gates/demon_king_fx.png). Written by draw_demon_king.mjs; previewed by render_demon_king.mjs
// through the pack's particle simulator. No particle is lit by the world, so the fire reads at night.
//   always on (client entity fx controller): embers drifting out of the portal (portal_loc), a slow dark heat
//   haze over the maw (maw_loc), flames licking up from the burning eye (eye_loc), sparks over both lanterns.
//   on demand (scripts: dimension.spawnParticle at the portal centre): sg:gate_demon_king_burst (a blast of fire
//   when the boss is summoned out of the portal) and sg:gate_demon_king_burst_smoke (the black smoke after it).
// Sheet cells (8x8, grey-scale, tinted by the particle colour): row 0: ember dot (0), spark star (1);
// row 1: flame flipbook (4 frames); row 2: smoke puff flipbook (4 frames).
import { blankImg, put } from "../bosses_new/wraith_lib.mjs";

export const FX_SIZE = 64;
export const FX_TEXTURE = "textures/boss_gates/demon_king_fx";
const AGE = "v.particle_age / v.particle_lifetime";
const W = [255, 255, 255];
const G1 = [205, 205, 205];
const G2 = [150, 150, 150];

function cell(img, col, row, rows) {
    const key = { "#": W, o: G1, "+": G2 };
    for (const [y, line] of rows.entries()) for (const [x, ch] of [...line].entries()) if (key[ch]) put(img, col * 8 + x, row * 8 + y, key[ch], 255);
}
export function drawFxSheet() {
    const img = blankImg(FX_SIZE, FX_SIZE);
    cell(img, 0, 0, ["+o+", "o#o", "+o+"]); // ember: uv [0,0] 3x3
    cell(img, 1, 0, ["..+..", "..o..", "+o#o+", "..o..", "..+.."]); // spark: uv [8,0] 5x5
    const FLAMES = [
        ["........", "...+....", "...o....", "..o#o...", "..o#o...", ".o###o..", "..o#o...", "...+...."],
        ["....+...", "...o....", "...#o...", "..o#o...", ".o###o..", ".o###o..", "..o#o...", "...+...."],
        ["...+....", "...o+...", "..o#....", "..o#o...", "..###o..", ".o###o..", "..o#o...", "........"],
        ["........", "........", "...+....", "...o....", "..o#+...", "..o#o...", "...o....", "........"],
    ];
    FLAMES.forEach(function (rows, i) {
        cell(img, i, 1, rows);
    });
    const PUFFS = [
        ["........", "..+oo+..", ".+o##o+.", ".o####o.", ".o####o.", ".+o##o+.", "..+oo+..", "........"],
        [".+o++o+.", "+o####o+", "o######o", "o#####o+", "+o####o.", ".+o+oo+.", "..+..+..", "........"],
        ["..+..+..", ".+o++o+.", "+o+##+o.", ".o#oo#o+", "+o+##+o.", ".+o++o..", "..+..+..", "........"],
        ["........", ".+...+..", "...o....", "+.....+.", "....o...", ".+.....+", "...+....", "........"],
    ];
    PUFFS.forEach(function (rows, i) {
        cell(img, i, 2, rows);
    });
    return img;
}

function uvAt(u, v, w, h) {
    return { texture_width: FX_SIZE, texture_height: FX_SIZE, uv: [u, v], uv_size: [w, h] };
}
function flip(row, frames, opts = {}) {
    return {
        texture_width: FX_SIZE,
        texture_height: FX_SIZE,
        flipbook: { base_UV: [0, row * 8], size_UV: [8, 8], step_UV: [8, 0], frames_per_second: opts.fps ?? 8, max_frame: frames, stretch_to_lifetime: opts.stretch ?? false, loop: opts.loop ?? true },
    };
}
function billboard(size, uv) {
    return { size: [size, size], facing_camera_mode: "rotate_xyz", uv };
}
function effect(id, material, components) {
    return { format_version: "1.10.0", particle_effect: { description: { identifier: `sg:gate_demon_king_${id}`, basic_render_parameters: { material, texture: FX_TEXTURE } }, components } };
}
function fade(stops) {
    return { color: { interpolant: AGE, gradient: stops } };
}
const LOOP = { "minecraft:emitter_lifetime_looping": { active_time: 1 } };

// short name -> definition (file RP/particles/boss_gates/demon_king_<short>.json)
export const FX = {
    // embers drifting out of the portal and rising (a sphere: the drift does not depend on the gate's facing)
    embers: effect("embers", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 7, max_particles: 26 },
        ...LOOP,
        "minecraft:emitter_shape_sphere": { radius: 0.9, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.6 + v.particle_random_1 * 1.4" },
        "minecraft:particle_initial_speed": "0.3 + v.particle_random_2 * 0.5",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.8, 0], linear_drag_coefficient: 0.7 },
        "minecraft:particle_appearance_billboard": billboard(`0.07 * (0.7 + v.particle_random_4 * 0.6) * (1 - math.pow(${AGE}, 3))`, uvAt(0, 0, 3, 3)),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFFFF0C0", "0.18": "#FFFFC040", "0.55": "#FFFF6A14", "0.85": "#FFC02008", "1.0": "#00601008" }),
    }),
    // a slow dark heat haze curling up over the maw
    haze: effect("haze", "particles_blend", {
        "minecraft:emitter_rate_steady": { spawn_rate: 2.5, max_particles: 10 },
        ...LOOP,
        "minecraft:emitter_shape_sphere": { radius: 0.6, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "2.6 + v.particle_random_1 * 1.2" },
        "minecraft:particle_initial_speed": 0.12,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.3, 0], linear_drag_coefficient: 0.5 },
        "minecraft:particle_appearance_billboard": billboard(`0.22 + ${AGE} * 0.38`, flip(2, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00300A08", "0.2": "#90401010", "0.7": "#60200A0A", "1.0": "#00100606" }),
    }),
    // flames licking up from the burning eye
    eye: effect("eye", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 6, max_particles: 8 },
        ...LOOP,
        "minecraft:emitter_shape_sphere": { radius: 0.1, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.55 + v.particle_random_1 * 0.35" },
        "minecraft:particle_initial_speed": 0.1,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 1.4, 0], linear_drag_coefficient: 1.2 },
        "minecraft:particle_appearance_billboard": billboard(`0.1 - ${AGE} * 0.05`, flip(1, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFFFE890", "0.3": "#FFFF9A30", "0.7": "#E0E03C0C", "1.0": "#00801008" }),
    }),
    // sparks jumping out of the lanterns
    sparks: effect("sparks", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 2.2, max_particles: 6 },
        ...LOOP,
        "minecraft:emitter_shape_sphere": { radius: 0.12, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.8 + v.particle_random_1 * 0.6" },
        "minecraft:particle_initial_speed": "0.2 + v.particle_random_2 * 0.3",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 1.0, 0], linear_drag_coefficient: 0.9 },
        "minecraft:particle_appearance_billboard": billboard(`0.045 * (1 - ${AGE})`, uvAt(0, 0, 3, 3)),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFFFE0A0", "0.4": "#FFFF8A20", "1.0": "#00A02008" }),
    }),
    // summon: a blast of fire out of the portal (scripts spawn it at the portal centre)
    burst: effect("burst", "particles_add", {
        "minecraft:emitter_rate_instant": { num_particles: 80 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_sphere": { radius: 0.6, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.9 + v.particle_random_1 * 0.9" },
        "minecraft:particle_initial_speed": "2.5 + v.particle_random_2 * 3.5",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 1.6, 0], linear_drag_coefficient: 2.4 },
        "minecraft:particle_appearance_billboard": billboard(`0.22 - ${AGE} * 0.14`, flip(1, 4, { fps: 10 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFFFF4D0", "0.15": "#FFFFB040", "0.5": "#F0F04810", "1.0": "#00601008" }),
    }),
    // summon: the black smoke rolling out after the blast
    burst_smoke: effect("burst_smoke", "particles_blend", {
        "minecraft:emitter_rate_instant": { num_particles: 26 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_sphere": { radius: 0.8, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.8 + v.particle_random_1 * 1.2" },
        "minecraft:particle_initial_speed": "1 + v.particle_random_2 * 1.4",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.6, 0], linear_drag_coefficient: 1.6 },
        "minecraft:particle_appearance_billboard": billboard(`0.3 + ${AGE} * 0.5`, flip(2, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#E0200808", "0.5": "#A0180606", "1.0": "#00100404" }),
    }),
};

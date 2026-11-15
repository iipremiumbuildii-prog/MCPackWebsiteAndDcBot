// tools/boss_gates/ender_warlord_fx.mjs - the Gate of the Ender Warlord's ambient particles
// (RP/particles/boss_gates/ender_warlord_*.json, sprite sheet RP/textures/boss_gates/ender_warlord_fx.png).
// None is lit by the world, so they glow at night. All play forever from the client entity's fx controller:
//   motes  (portal_loc)  violet portal specks sucked INTO the maw from a ring round it (the vanilla portal feel)
//   fall   (maw_loc)     pale end-rod sparks drifting DOWN through the opening from the upper fangs
//   wisps  (eyes_loc)    magenta Enderman specks peeling off the eyes and spiralling up
//   crown  (crown_loc)   End-teal glints twinkling round the floating Eyes of Ender
//   rods   (spire_*_loc) white end-rod sparkles wandering off the two spire tips
// The emitters use local position AND rotation, so the ring and the boxes turn with the gate.
export const FX_TEXTURE = "textures/boss_gates/ender_warlord_fx";
const SHEET = 32;
const AGE = "v.particle_age / v.particle_lifetime";

function flip(col, row, frames, opts = {}) {
    return {
        texture_width: SHEET,
        texture_height: SHEET,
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
const LOCAL = { "minecraft:emitter_local_space": { position: true, rotation: true } };
const LOOP = { "minecraft:emitter_lifetime_looping": { active_time: 1 } };

// short name (the client entity's particle_effects key) -> definition; file = RP/particles/boss_gates/<id>.json
export const FX = {
    motes: effect("ender_warlord_motes", "particles_add", {
        ...LOCAL,
        "minecraft:emitter_rate_steady": { spawn_rate: 16, max_particles: 28 },
        ...LOOP,
        "minecraft:emitter_shape_disc": { radius: 2.1, plane_normal: "z", surface_only: true, direction: "inwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.0 + v.particle_random_1 * 0.6" },
        "minecraft:particle_initial_speed": "1.1 + v.particle_random_2 * 0.5",
        "minecraft:particle_motion_dynamic": { linear_drag_coefficient: 0.4 },
        "minecraft:particle_appearance_billboard": billboard("0.07 + v.particle_random_3 * 0.05", flip(0, 0, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": {
            color: ["0.55 + v.particle_random_4 * 0.4", "0.2 + v.particle_random_4 * 0.25", "0.95", `1 - ${AGE} * 0.6`],
        },
    }),
    fall: effect("ender_warlord_fall", "particles_add", {
        ...LOCAL,
        "minecraft:emitter_rate_steady": { spawn_rate: 6, max_particles: 16 },
        ...LOOP,
        "minecraft:emitter_shape_box": { half_dimensions: [1.3, 0.05, 0.3], direction: [0, -1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "2.2 + v.particle_random_1 * 1.0" },
        "minecraft:particle_initial_speed": 0.15,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, -0.35, 0], linear_drag_coefficient: 0.9 },
        "minecraft:particle_appearance_billboard": billboard(`0.09 - ${AGE} * 0.04`, flip(0, 1, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": {
            color: { interpolant: AGE, gradient: { "0.0": "#00FFFFFF", "0.1": "#FFFFF6FF", "0.6": "#E0D8B0FF", "1.0": "#00A060E0" } },
        },
    }),
    wisps: effect("ender_warlord_wisps", "particles_add", {
        ...LOCAL,
        "minecraft:emitter_rate_steady": { spawn_rate: 7, max_particles: 14 },
        ...LOOP,
        "minecraft:emitter_shape_box": { half_dimensions: [1.2, 0.12, 0.05], direction: [0, 1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.2 + v.particle_random_1 * 0.8" },
        "minecraft:particle_initial_speed": 0.2,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.45, 0], linear_drag_coefficient: 1.0 },
        "minecraft:particle_appearance_billboard": billboard("0.06 + v.particle_random_2 * 0.04", flip(0, 0, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": {
            color: { interpolant: AGE, gradient: { "0.0": "#00E079FA", "0.15": "#FFE079FA", "0.7": "#D0CC00FA", "1.0": "#00700090" } },
        },
    }),
    crown: effect("ender_warlord_crown", "particles_add", {
        ...LOCAL,
        "minecraft:emitter_rate_steady": { spawn_rate: 5, max_particles: 10 },
        ...LOOP,
        "minecraft:emitter_shape_box": { half_dimensions: [1.8, 0.35, 0.3], direction: [0, 1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.7 + v.particle_random_1 * 0.5" },
        "minecraft:particle_initial_speed": 0.12,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard("0.08 + v.particle_random_2 * 0.04", flip(0, 2, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": {
            color: ["v.particle_random_3 < 0.6 ? 0.55 : 0.85", "v.particle_random_3 < 0.6 ? 1.0 : 0.95", "v.particle_random_3 < 0.6 ? 0.8 : 0.5", 1],
        },
    }),
    rods: effect("ender_warlord_rods", "particles_add", {
        ...LOCAL,
        "minecraft:emitter_rate_steady": { spawn_rate: 2.5, max_particles: 6 },
        ...LOOP,
        "minecraft:emitter_shape_sphere": { radius: 0.2, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.6 + v.particle_random_1 * 1.2" },
        "minecraft:particle_initial_speed": "0.2 + v.particle_random_2 * 0.2",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.08, 0], linear_drag_coefficient: 0.6 },
        "minecraft:particle_appearance_billboard": billboard(`0.1 - ${AGE} * 0.05`, flip(0, 1, 4, { fps: 5 })),
        "minecraft:particle_appearance_tinting": {
            color: { interpolant: AGE, gradient: { "0.0": "#FFFFFFFF", "0.7": "#FFF2E6FF", "1.0": "#00E0C8FF" } },
        },
    }),
};
/** Where each effect plays: [effect key, locator]. */
export const FX_PLAY = [
    ["motes", "portal_loc"],
    ["fall", "maw_loc"],
    ["wisps", "eyes_loc"],
    ["crown", "crown_loc"],
    ["rods", "spire_l_loc"],
    ["rods", "spire_r_loc"],
];

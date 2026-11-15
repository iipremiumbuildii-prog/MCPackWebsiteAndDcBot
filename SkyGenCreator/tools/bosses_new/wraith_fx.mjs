// tools/bosses_new/wraith_fx.mjs - the Hollow Wraith's particle effects: writes RP/particles/bosses_new/wraith_*.json
// and their sprite sheet RP/textures/bosses_new/wraith_fx.png (wraith_fx_sheet.mjs). No particle is lit by the
// world (no particle_appearance_lighting), so they glow at night; particles_add ones are additive light.
// Where they play (client entities + animation controllers, see RP/entity/bosses_new/wraith*.entity.json):
//   always on (controller fx state): mist trail (mist_loc), rising soul wisps (aura_loc), crystal sparkles round the
//   Eclipse (eclipse_loc), four motes orbiting her (heart_loc); volley: energy drawn into both hands; summon: a ring
//   of violet flame and rising runes; death: a burst of souls and falling obsidian shards; the shade: a mist trail;
//   the bolt: a spark trail.
// Run: node tools/bosses_new/wraith_fx.mjs     (render_wraith.mjs previews them with wraith_fxsim.mjs)
import { encodePNG } from "../img.mjs";
import { write } from "./wraith_lib.mjs";
import { drawFxSheet, FX_SIZE } from "./wraith_fx_sheet.mjs";

export const FX_TEXTURE = "textures/bosses_new/wraith_fx";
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

// the effects: short name -> [file id, definition]
export const FX = {
    // violet mist pouring off the gown's hem; world space, so it trails behind her as she flies
    mist: effect("wraith_mist", "particles_blend", {
        "minecraft:emitter_rate_steady": { spawn_rate: 10, max_particles: 30 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_disc": { radius: 0.6, plane_normal: "y", direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.6 + v.particle_random_1 * 0.8" },
        "minecraft:particle_initial_speed": 0.35,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, -0.3, 0], linear_drag_coefficient: 0.8 },
        "minecraft:particle_appearance_billboard": billboard(`0.2 + ${AGE} * 0.32`, flip(0, 0, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#E88E52E6", "0.5": "#C06A3CB8", "1.0": "#00401C78" }),
    }),
    // violet soul wisps rising round her body (cyan is kept for her eyes and heart)
    wisps: effect("wraith_wisps", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 8, max_particles: 18 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_disc": { radius: 1.1, plane_normal: "y", surface_only: true, direction: [0, 1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.1 + v.particle_random_1 * 0.7" },
        "minecraft:particle_initial_speed": 0.2,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 1.0, 0], linear_drag_coefficient: 1.2 },
        "minecraft:particle_appearance_billboard": billboard(`0.15 - ${AGE} * 0.06`, flip(4, 0, 4, { fps: 10 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00E8D0FF", "0.15": "#FFD8B0FF", "0.6": "#D09A60F0", "1.0": "#00502090" }),
    }),
    // twinkles round the Eclipse and the crown
    sparkle: effect("wraith_sparkle", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 8, max_particles: 10 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_sphere": { radius: 1.1, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.5 + v.particle_random_1 * 0.4" },
        "minecraft:particle_initial_speed": 0.05,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard(0.1, flip(0, 1, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": { color: ["v.particle_random_2 < 0.5 ? 0.86 : 0.7", "v.particle_random_2 < 0.5 ? 0.76 : 0.44", 1, 1] },
    }),
    // four motes orbiting her chest (local space: the orbit follows her)
    motes: effect("wraith_motes", "particles_add", {
        "minecraft:emitter_local_space": { position: true, rotation: false },
        "minecraft:emitter_rate_steady": { spawn_rate: 1.4, max_particles: 4 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_point": {},
        "minecraft:particle_lifetime_expression": { max_lifetime: 3 },
        "minecraft:particle_motion_parametric": {
            relative_position: [
                "math.sin(v.particle_age * 120 + v.particle_random_1 * 360) * 1.5",
                "math.sin(v.particle_age * 170 + v.particle_random_2 * 360) * 0.3 + v.particle_random_3 * 0.8 - 0.5",
                "math.cos(v.particle_age * 120 + v.particle_random_1 * 360) * 1.5",
            ],
        },
        "minecraft:particle_appearance_billboard": billboard(0.11, flip(4, 1, 2, { fps: 6 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00E0C8FF", "0.12": "#FFE0C8FF", "0.85": "#FFB080FF", "1.0": "#00B080FF" }),
    }),
    // volley: soul light drawn into her hands while she charges
    charge: effect("wraith_charge", "particles_add", {
        "minecraft:emitter_local_space": { position: true, rotation: false },
        "minecraft:emitter_rate_steady": { spawn_rate: 30, max_particles: 16 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_sphere": { radius: 0.85, surface_only: true, direction: "inwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: 0.38 },
        "minecraft:particle_initial_speed": 2.2,
        "minecraft:particle_motion_dynamic": {},
        "minecraft:particle_appearance_billboard": billboard(`0.05 + ${AGE} * 0.04`, flip(4, 1, 2, { fps: 12 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#40A060F0", "0.7": "#FFD8B8FF", "1.0": "#FFFFFFFF" }),
    }),
    // summon: a ring of violet flame rising round her
    ring: effect("wraith_summon_ring", "particles_add", {
        "minecraft:emitter_rate_instant": { num_particles: 44 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_disc": { radius: 2.3, plane_normal: "y", surface_only: true, direction: [0, 1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.0 + v.particle_random_1 * 0.6" },
        "minecraft:particle_initial_speed": 0.5,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 1.8, 0], linear_drag_coefficient: 1.0 },
        "minecraft:particle_appearance_billboard": billboard(`0.18 - ${AGE} * 0.06`, flip(4, 0, 4, { fps: 10 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFD0A0FF", "0.3": "#FFA066F0", "1.0": "#004A1C90" }),
    }),
    // summon: Hollow runes rising on a ring
    runes: effect("wraith_runes", "particles_add", {
        "minecraft:emitter_rate_instant": { num_particles: 10 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_disc": { radius: 1.6, plane_normal: "y", surface_only: true, direction: [0, 1, 0] },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.6 + v.particle_random_1 * 0.5" },
        "minecraft:particle_initial_speed": 0.25,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.35, 0] },
        "minecraft:particle_appearance_billboard": billboard(0.15, { texture_width: FX_SIZE, texture_height: FX_SIZE, uv: ["math.floor(v.particle_random_3 * 8) * 8", 16], uv_size: [8, 8] }),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#00C8A0FF", "0.2": "#FFE2C8FF", "0.7": "#FFA066F0", "1.0": "#00A066F0" }),
    }),
    // death: a burst of souls
    burst: effect("wraith_burst", "particles_add", {
        "minecraft:emitter_rate_instant": { num_particles: 70 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_sphere": { radius: 0.4, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.2 + v.particle_random_1 * 1.0" },
        "minecraft:particle_initial_speed": "2.5 + v.particle_random_2 * 3",
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, 0.9, 0], linear_drag_coefficient: 2.2 },
        "minecraft:particle_appearance_billboard": billboard(`0.16 - ${AGE} * 0.08`, flip(4, 0, 4, { fps: 12 })),
        "minecraft:particle_appearance_tinting": {
            color: ["v.particle_random_3 < 0.5 ? 0.9 : 0.7", "v.particle_random_3 < 0.5 ? 0.82 : 0.45", 1, `1 - ${AGE}`],
        },
    }),
    // death: the Eclipse shatters into obsidian shards that tumble to the ground
    shards: effect("wraith_shards", "particles_alpha", {
        "minecraft:emitter_rate_instant": { num_particles: 18 },
        "minecraft:emitter_lifetime_once": { active_time: 0.1 },
        "minecraft:emitter_shape_sphere": { radius: 0.9, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "1.4 + v.particle_random_1 * 0.6" },
        "minecraft:particle_initial_speed": "3 + v.particle_random_2 * 2",
        "minecraft:particle_initial_spin": { rotation: "v.particle_random_1 * 360", rotation_rate: 400 },
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, -9, 0], linear_drag_coefficient: 0.6 },
        "minecraft:particle_motion_collision": { coefficient_of_restitution: 0.25, collision_drag: 4, collision_radius: 0.06 },
        "minecraft:particle_appearance_billboard": billboard(0.11, { texture_width: FX_SIZE, texture_height: FX_SIZE, uv: ["math.floor(v.particle_random_4 * 4) * 8", 24], uv_size: [8, 8] }),
    }),
    // the Hollow Shade's mist trail
    shade_trail: effect("wraith_shade_trail", "particles_blend", {
        "minecraft:emitter_rate_steady": { spawn_rate: 8, max_particles: 12 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_disc": { radius: 0.18, plane_normal: "y", direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.9 + v.particle_random_1 * 0.4" },
        "minecraft:particle_initial_speed": 0.15,
        "minecraft:particle_motion_dynamic": { linear_acceleration: [0, -0.25, 0], linear_drag_coefficient: 1.0 },
        "minecraft:particle_appearance_billboard": billboard(`0.1 + ${AGE} * 0.16`, flip(0, 0, 4, { stretch: true, loop: false })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#B07A3AD0", "1.0": "#00301460" }),
    }),
    // the spectral bolt's spark trail
    bolt_trail: effect("wraith_bolt_trail", "particles_add", {
        "minecraft:emitter_rate_steady": { spawn_rate: 45, max_particles: 24 },
        "minecraft:emitter_lifetime_looping": { active_time: 1 },
        "minecraft:emitter_shape_sphere": { radius: 0.08, direction: "outwards" },
        "minecraft:particle_lifetime_expression": { max_lifetime: "0.3 + v.particle_random_1 * 0.15" },
        "minecraft:particle_initial_speed": 0.2,
        "minecraft:particle_motion_dynamic": { linear_drag_coefficient: 1.5 },
        "minecraft:particle_appearance_billboard": billboard(`0.13 * (1 - ${AGE})`, flip(6, 1, 2, { fps: 12 })),
        "minecraft:particle_appearance_tinting": fade({ "0.0": "#FFD8FFFF", "0.3": "#FF7CF0FF", "1.0": "#80A060F0" }),
    }),
};

if (process.argv[1] && process.argv[1].endsWith("wraith_fx.mjs")) {
    for (const def of Object.values(FX)) {
        const id = def.particle_effect.description.identifier.slice(3);
        write(`RP/particles/bosses_new/${id}.json`, JSON.stringify(def, null, "\t") + "\n");
    }
    write(`RP/${FX_TEXTURE}.png`, encodePNG(drawFxSheet()));
}

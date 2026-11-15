// tools/boss_gates/wraith_gate_json.mjs - the pack JSON of the Gate of the Hollow Wraith (sg:gate_wraith):
// client entity, render controllers (the gate + the flipbook portal), the idle animation, the fx controller and
// the behaviour entity. The gate is unkillable and inert: every damage cause is cancelled, it has no AI, no
// movement, no gravity, cannot be pushed, knocked back, burnt, named or leashed, and never despawns; players
// bump into its collision box (is_collidable) and the boss system's script opens the gate menu on interaction.
import { FX, FX_TEXTURE } from "./wraith_gate_fx.mjs";
import { portalUvAnim } from "./wraith_gate_sprites.mjs";

export const ID = "sg:gate_wraith";
export const GEO_ID = "geometry.sg_gate_wraith";
export const PORTAL_GEO_ID = "geometry.sg_gate_wraith_portal";
export const FILES = {
    geo: "RP/models/entity/boss_gates/wraith.geo.json",
    tex: "RP/textures/boss_gates/wraith.png",
    portalTex: "RP/textures/boss_gates/wraith_portal.png",
    fxTex: `RP/${FX_TEXTURE}.png`,
    client: "RP/entity/boss_gates/wraith.entity.json",
    render: "RP/render_controllers/boss_gates/wraith.render_controllers.json",
    anim: "RP/animations/boss_gates/wraith.animation.json",
    ctrl: "RP/animation_controllers/boss_gates/wraith.animation_controllers.json",
    bp: "BP/entities/boss_gates/wraith.json",
    particle: function (id) {
        return `RP/particles/boss_gates/${id.replace(/^sg:gate_/, "")}.json`;
    },
};
// the collision box (blocks): the dais is 4.25 x 3.25 blocks, the solid gate 4 x 1.1; a 3.5 square keeps
// players on the dais' outer step, out of the portal and the piers
export const COLLISION = { width: 3.5, height: 5.5 };
export const HIT = { width: 4, height: 6.5, pivot: [0, 3.25, 0] };

export function clientEntity() {
    const particle_effects = {};
    for (const [k, def] of Object.entries(FX)) particle_effects[k] = def.particle_effect.description.identifier;
    return {
        format_version: "1.10.0",
        "minecraft:client_entity": {
            description: {
                identifier: ID,
                materials: { default: "entity_emissive_alpha" },
                textures: { default: "textures/boss_gates/wraith", portal: "textures/boss_gates/wraith_portal" },
                geometry: { default: GEO_ID, portal: PORTAL_GEO_ID },
                render_controllers: ["controller.render.sg_gate_wraith", "controller.render.sg_gate_wraith_portal"],
                animations: { idle: "animation.sg_gate_wraith.idle", fx: "controller.animation.sg_gate_wraith.fx" },
                scripts: { animate: ["idle", "fx"] },
                particle_effects,
            },
        },
    };
}

export function renderControllers() {
    return {
        format_version: "1.8.0",
        render_controllers: {
            "controller.render.sg_gate_wraith": {
                geometry: "Geometry.default",
                materials: [{ "*": "Material.default" }],
                textures: ["Texture.default"],
            },
            "controller.render.sg_gate_wraith_portal": {
                geometry: "Geometry.portal",
                materials: [{ "*": "Material.default" }],
                textures: ["Texture.portal"],
                uv_anim: portalUvAnim(),
                overlay_color: { r: 0.55, g: 0.95, b: 1.0, a: "0.07 + math.sin(q.life_time * 110) * 0.07" },
                ignore_lighting: true,
            },
        },
    };
}

const T = "q.life_time";
export function animations() {
    const eyeScale = `1 + math.sin(${T} * 200) * 0.08`;
    const eye = {
        position: [`math.clamp(math.sin(${T} * 23) * 4, -1, 1) * 0.45`, 0, 0],
        scale: [eyeScale, `math.mod(${T}, 6.5) < 0.16 ? 0.1 : ${eyeScale}`, 1],
    };
    return {
        format_version: "1.8.0",
        animations: {
            "animation.sg_gate_wraith.idle": {
                loop: true,
                animation_length: 8,
                bones: {
                    crown: { rotation: [0, `${T} * 24`, 0], position: [0, `math.sin(${T} * 70) * 1.1`, 0] },
                    crown_core: { rotation: [0, `${T} * -60`, 0], scale: `1 + math.sin(${T} * 160) * 0.07` },
                    spire_r: { position: [0, `math.sin(${T} * 55) * 1.0`, 0], rotation: [0, 0, `math.sin(${T} * 40) * 0.8`] },
                    spire_l: { position: [0, `math.sin(${T} * 55 + 140) * 1.0`, 0], rotation: [0, 0, `math.sin(${T} * 40 + 100) * -0.8`] },
                    banner_r: { rotation: [`-2 + math.sin(${T} * 75) * 1.6 + math.sin(${T} * 131) * 0.6`, 0, `math.sin(${T} * 57) * 1.4`] },
                    banner_l: { rotation: [`-2 + math.sin(${T} * 75 + 120) * 1.6 + math.sin(${T} * 131 + 40) * 0.6`, 0, `math.sin(${T} * 57 + 80) * 1.4`] },
                    ring_a: { rotation: [0, 0, `${T} * -45`] },
                    ring_b: { rotation: [0, 0, `${T} * 70`], scale: `1 + math.sin(${T} * 120) * 0.08` },
                    maw: { scale: `1 + math.sin(${T} * 95) * 0.015` },
                    eye_r: eye,
                    eye_l: eye,
                },
            },
        },
    };
}

export function controllers() {
    return {
        format_version: "1.10.0",
        animation_controllers: {
            "controller.animation.sg_gate_wraith.fx": {
                initial_state: "default",
                states: {
                    default: {
                        particle_effects: [
                            { effect: "wisps", locator: "portal_loc" },
                            { effect: "swirl", locator: "portal_loc" },
                            { effect: "mist", locator: "base_loc" },
                            { effect: "sparkle", locator: "crown_loc" },
                            { effect: "sparkle", locator: "tip_r_loc" },
                            { effect: "sparkle", locator: "tip_l_loc" },
                        ],
                    },
                },
            },
        },
    };
}

export function behaviourEntity() {
    return {
        format_version: "1.26.0",
        "minecraft:entity": {
            description: { identifier: ID, is_spawnable: false, is_summonable: true, is_experimental: false },
            components: {
                "minecraft:type_family": { family: ["sg_boss_gate", "inanimate"] },
                "minecraft:collision_box": { width: COLLISION.width, height: COLLISION.height },
                "minecraft:is_collidable": {},
                "minecraft:custom_hit_test": { hitboxes: [{ width: HIT.width, height: HIT.height, pivot: HIT.pivot }] },
                "minecraft:health": { value: 100, max: 100 },
                "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage: "no" }] },
                "minecraft:knockback_resistance": { value: 1.0 },
                "minecraft:pushable": { is_pushable: false, is_pushable_by_piston: false },
                "minecraft:physics": { has_gravity: false, has_collision: true },
                "minecraft:fire_immune": {},
                "minecraft:persistent": {},
                "minecraft:breathable": { breathes_air: true, breathes_water: true, breathes_lava: true, suffocate_time: 0, total_supply: 15 },
                "minecraft:conditional_bandwidth_optimization": {},
                // gives touch / controller players an "Open the Gate" button; the script's
                // world.beforeEvents.playerInteractWithEntity opens the menu (no JSON event fires)
                "minecraft:interact": {
                    interactions: [
                        {
                            on_interact: { filters: { all_of: [{ test: "is_family", subject: "other", value: "player" }] } },
                            interact_text: "Open the Gate",
                            swing: true,
                        },
                    ],
                },
            },
            events: {},
        },
    };
}

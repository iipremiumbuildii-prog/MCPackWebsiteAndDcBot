// tools/boss_gates/shadow_golem_entities.mjs - the JSON around the Gate of the Shadow Golem's art: the client
// entity, the idle animation, the fx animation controller and the behaviour entity sg:gate_shadow_golem.
// The gate is an unkillable, immovable, AI-less prop: every damage cause is cancelled, it has no gravity, cannot be
// pushed or knocked back, never despawns, is not fire-affected, players collide with it (is_collidable), it snaps to
// the four block axes, and it is not nameable. What interacting does is handled by the gate script; the interact
// component only gives touch players an "Open Gate" button (its event does nothing).
export const ID = "sg:gate_shadow_golem";
export const GEO_ID = "geometry.sg_gate_shadow_golem";
export const TEX = "textures/boss_gates/shadow_golem";
export const ANIM = "animation.sg_gate_shadow_golem.idle";
export const CTRL = "controller.animation.sg_gate_shadow_golem.fx";
export const COLLISION = { width: 5, height: 5.5 };
// the hit box players aim at: the whole sculpture, horns and crystal included (centred, so the facing does not matter)
export const HITBOX = { width: 5.8, height: 7.2, pivot: [0, 3.6, 0] };

// ------------------------------------------------------------------ idle animation (Molang on q.life_time)
const lt = function (k, phase = 0) {
    return `math.sin(q.life_time * ${k}${phase ? ` + ${phase}` : ""})`;
};
export const IDLE = {
    loop: true,
    bones: {
        // the portal: two smoke swirls turning against each other, a pulsing core, runes drifting round slowly
        swirl_a: { rotation: [0, 0, "q.life_time * 38"], scale: `1 + ${lt(95)} * 0.035` },
        swirl_b: { rotation: [0, 0, "-q.life_time * 62"], scale: `1 + ${lt(70, 90)} * 0.05` },
        core: { rotation: [0, 0, "q.life_time * -20"], scale: `1 + ${lt(160)} * 0.14` },
        rune_ring: { rotation: [0, 0, "q.life_time * 11"] },
        portal: { scale: `1 + ${lt(45)} * 0.012` },
        // the rune eyes pulse, out of step with each other
        eye_l: { scale: `1 + ${lt(120)} * 0.07` },
        eye_r: { scale: `1 + ${lt(120, 50)} * 0.07` },
        // chains swing (the snapped one more), vines stir
        chain_l: { rotation: [`${lt(47)} * 1.4`, 0, `${lt(36)} * 2.2`] },
        chain_r: { rotation: [`${lt(53, 40)} * 2.2`, 0, `${lt(41, 60)} * 5`] },
        vine_1: { rotation: [`${lt(40)} * 4`, 0, `${lt(31)} * 2`] },
        vine_2: { rotation: [`${lt(44, 30)} * 4`, 0, 0] },
        vine_3: { rotation: [`${lt(50, 70)} * 5`, 0, 0] },
        // the rebirth crystal bobs and turns, its shards orbit it; loose rubble drifts towards the portal
        crystal: { position: [0, `${lt(70)} * 1.0`, 0], rotation: [0, "q.life_time * 24", 0] },
        crystal_orbit: { rotation: [0, "q.life_time * 55", 0] },
        pebble_a: { position: [0, `${lt(80)} * 1.2`, 0], rotation: [`q.life_time * 20`, `q.life_time * 14`, 0] },
        pebble_b: { position: [0, `${lt(65, 120)} * 1.4`, 0], rotation: [0, `q.life_time * -18`, `q.life_time * 12`] },
        pebble_c: { position: [0, `${lt(90, 200)} * 0.9`, 0], rotation: [`q.life_time * -25`, 0, `q.life_time * 16`] },
    },
};
export const ANIMATION_FILE = { format_version: "1.8.0", animations: { [ANIM]: IDLE } };

// ------------------------------------------------------------------ fx controller: the ambient emitters, started once
export const EMITTERS = [
    ["smoke", "portal_loc"],
    ["runes", "portal_loc"],
    ["motes", "base_loc"],
    ["dust", "lintel_loc"],
    ["eyes", "eye_l_loc"],
    ["eyes", "eye_r_loc"],
];
export const CONTROLLER_FILE = {
    format_version: "1.10.0",
    animation_controllers: {
        [CTRL]: {
            initial_state: "default",
            states: {
                default: {
                    particle_effects: EMITTERS.map(function ([effect, locator]) {
                        return { effect, locator };
                    }),
                },
            },
        },
    },
};

// ------------------------------------------------------------------ client entity
export function clientEntity(fxIds) {
    return {
        format_version: "1.10.0",
        "minecraft:client_entity": {
            description: {
                identifier: ID,
                materials: { default: "entity_emissive_alpha" },
                textures: { default: TEX },
                geometry: { default: GEO_ID },
                render_controllers: ["controller.render.default"],
                animations: { idle: ANIM, fx: CTRL },
                scripts: { animate: ["idle", "fx"] },
                particle_effects: Object.fromEntries(
                    [...new Set(EMITTERS.map(function (e) { return e[0]; }))].map(function (k) {
                        return [k, fxIds[k]];
                    }),
                ),
            },
        },
    };
}

// ------------------------------------------------------------------ behaviour entity (format 1.26.0, vanilla shapes)
export const BEHAVIOUR_FILE = {
    format_version: "1.26.0",
    "minecraft:entity": {
        description: { identifier: ID, is_spawnable: false, is_summonable: true },
        components: {
            "minecraft:type_family": { family: ["sg_boss_gate", "inanimate"] },
            "minecraft:health": { value: 1000, max: 1000 },
            "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage: "no" }] },
            "minecraft:collision_box": COLLISION,
            "minecraft:is_collidable": {},
            "minecraft:custom_hit_test": { hitboxes: [HITBOX] },
            "minecraft:physics": { has_gravity: false },
            "minecraft:knockback_resistance": { value: 1 },
            "minecraft:pushable": { is_pushable: false, is_pushable_by_piston: false },
            "minecraft:persistent": {},
            "minecraft:fire_immune": {},
            "minecraft:rotation_axis_aligned": {},
            "minecraft:loot": { table: "loot_tables/empty.json" },
            "minecraft:conditional_bandwidth_optimization": {},
            "minecraft:interact": {
                interactions: [{ on_interact: { event: "sg:gate_touched", target: "self" }, swing: true, interact_text: "Open Gate" }],
            },
        },
        events: { "sg:gate_touched": {} },
    },
};

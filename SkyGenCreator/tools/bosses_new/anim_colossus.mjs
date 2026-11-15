// tools/bosses_new/anim_colossus.mjs - writes every animation of the Seedstone Colossus, its death prop and its thrown
// shard, from the compact keyframe tables below (keyframes get catmull-rom smoothing so the heavy moves ease in and
// out), into two files the game loads side by side (each stays under 500 lines):
//   RP/animations/bosses_new/colossus.animation.json        idle, look, fx, flex, walk, attack, throw, blast, shard_*
//   RP/animations/bosses_new/colossus_heavy.animation.json  the set pieces: slam, rise, death
// Keyframes are written in time order (JavaScript would put whole-number keys like "4" before "3.6").
// Run: node tools/bosses_new/anim_colossus.mjs   (render_colossus.mjs previews poses sampled from the output)
//
// Raw Bedrock animation signs (checked in the preview): a hanging limb swings FORWARD with negative X, an upright
// bone (chest, head) leans FORWARD with positive X, the jaw opens with positive X, a knee bends with positive X.
// The chest's furnace maw opens with maw_upper NEGATIVE X (the fanged upper jaw swings up and out, hinged under its
// brow) and maw_lower POSITIVE X (the lower jaw swings down and out, hinged on the sill); about -70 / +60 is wide open.
// Timing contracts with the behaviour file (BP/entities/bosses_new/colossus.json):
//   attack 1.25 s, hit at 0.69 s  = minecraft:behavior.delayed_attack attack_duration 1.25, hit_delay_pct 0.55
//   slam   2.0 s, impact at 1.15 s = the slam group's knockback_roar duration 2.0, attack_time 1.15
//   rise   3.2 s                   = the intro group's timer 3.2
//   throw  3.6 s hold              = the throw group's timer 3.6 (its ranged_attack fires; blast plays per shot)
//   death  4.0 s                   = sg:colossus_death despawns after 4.2 s
// Particle short names are mapped to effects in the client entities (colossus*.entity.json); the sg:colossus_* ones
// are written by colossus_fx.mjs. Emitters fired from a looping timeline are "once" emitters as long as the loop, so
// they never stack up.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUT = "RP/animations/bosses_new/colossus.animation.json";
const OUT_HEAVY = "RP/animations/bosses_new/colossus_heavy.animation.json";
const HEAVY = ["slam", "rise", "death"];

// { t: [x, y, z] } -> Bedrock keyframes with catmull-rom easing, sorted by time
function k(frames) {
    const out = {};
    const sorted = Object.entries(frames).sort(([a], [b]) => Number(a) - Number(b));
    for (const [t, v] of sorted) out[Number(t).toFixed(2)] = { post: v, lerp_mode: "catmullrom" };
    return out;
}
// the same table for a left bone and its mirrored right twin (Y and Z rotations flip)
function pair(bones, name, frames, channel = "rotation") {
    bones[`${name}_l`] = { ...bones[`${name}_l`], [channel]: k(frames) };
    const mirrored = Object.fromEntries(Object.entries(frames).map(([t, [x, y, z]]) => [t, channel === "rotation" ? [x, -y, -z] : [-x, y, z]]));
    bones[`${name}_r`] = { ...bones[`${name}_r`], [channel]: k(mirrored) };
}
const zero = [0, 0, 0];
const one = [1, 1, 1];
const both = (effect, loc) => [{ effect, locator: `${loc}_l` }, { effect, locator: `${loc}_r` }];

const A = {};

// ---------------------------------------------------------------- idle: breathing, heartbeat, circling shards
// The chest heaves on a slow breath (3.3 s) and the furnace maw parts a crack on every intake, the core beats twice
// per breath, the shards bob out of step.
const breath = (ph = 0) => `math.sin(q.life_time * 110${ph ? ` + ${ph}` : ""})`;
A["animation.sg_colossus.idle"] = {
    loop: true,
    bones: {
        waist: { position: [0, `${breath()} * 0.4`, 0] },
        chest: { rotation: [`${breath()} * 2.2`, "math.sin(q.life_time * 40) * 1.5", 0] },
        head: { rotation: [`${breath(70)} * -2`, "math.sin(q.life_time * 33) * 6", "math.sin(q.life_time * 21) * 2"] },
        jaw: { rotation: ["math.max(0, math.sin(q.life_time * 50)) * 3", 0, 0] },
        arm_l: { rotation: [`${breath(40)} * 2.4`, 0, `${breath()} * -2.2`] },
        arm_r: { rotation: [`${breath(40)} * 2.4`, 0, `${breath()} * 2.2`] },
        forearm_l: { rotation: [`-6 + ${breath(90)} * 2.5`, 0, 0] },
        forearm_r: { rotation: [`-6 + ${breath(90)} * 2.5`, 0, 0] },
        ridge: { rotation: [`${breath(20)} * 0.8`, 0, 0] },
        core: { scale: "1 + math.sin(q.life_time * 240) * 0.05 + math.pow(math.max(0, math.sin(q.life_time * 218)), 14) * 0.22" },
        maw_upper: { rotation: [`math.max(0, ${breath()}) * -6`, 0, 0] },
        maw_lower: { rotation: [`math.max(0, ${breath()}) * 5`, 0, 0] },
        orbit_l: { rotation: [0, "q.life_time * 50", 0], position: [0, "math.sin(q.life_time * 95) * 0.8", 0] },
        orbit_r: { rotation: [0, "q.life_time * -50", 0], position: [0, "math.sin(q.life_time * 95 + 180) * 0.8", 0] },
    },
};

// the head follows its target (added on top of everything else)
A["animation.sg_colossus.look"] = {
    loop: true,
    bones: { head: { rotation: ["math.clamp(q.target_x_rotation, -20, 20) * 0.7", "math.clamp(q.target_y_rotation, -40, 40) * 0.7", 0] } },
};

// ambient effects, fired every 2.4 s by emitters that live 2.4 s: embers off the heart, smoke and sparks out of the
// chimneys, ore motes circling the body, glints running over the crystal ridge and the crown
A["animation.sg_colossus.fx"] = {
    loop: true,
    animation_length: 2.4,
    particle_effects: {
        "0.0": [
            { effect: "embers", locator: "core" },
            ...both("smoke", "vent"),
            ...both("vent_sparks", "vent"),
            { effect: "motes", locator: "aura" },
            { effect: "glints", locator: "ridge_top" },
            { effect: "crown_glints", locator: "crown" },
        ],
    },
};

// standing still it sometimes rolls its shoulders, cracks its neck, clenches its fists and huffs sparks, the chest maw
// gaping as it huffs (7.2 s loop, played by the action controller's default state while it is not walking)
{
    const b = {};
    b.chest = { rotation: k({ 0: zero, 3.6: zero, 4.0: [-7, 9, 0], 4.4: [-6, -9, 0], 4.8: [3, 0, 0], 5.3: zero, 7.2: zero }) };
    b.head = { rotation: k({ 0: zero, 3.8: zero, 4.05: [0, -8, 14], 4.35: [0, -8, -12], 4.7: [4, 0, 0], 5.1: zero, 7.2: zero }) };
    pair(b, "arm", { 0: zero, 3.6: zero, 4.0: [-12, 0, -14], 4.8: [-4, 0, -4], 5.3: zero, 7.2: zero });
    pair(b, "forearm", { 0: zero, 3.6: zero, 4.0: [-30, 0, 0], 4.8: [-24, 0, 0], 5.3: zero, 7.2: zero });
    b.jaw = { rotation: k({ 0: zero, 4.0: zero, 4.2: [16, 0, 0], 4.7: zero, 7.2: zero }) };
    b.core = { scale: k({ 0: one, 3.9: one, 4.2: [1.35, 1.35, 1.35], 4.8: one, 7.2: one }) };
    b.maw_upper = { rotation: k({ 0: zero, 3.95: zero, 4.2: [-24, 0, 0], 4.6: [-18, 0, 0], 5.0: zero, 7.2: zero }) };
    b.maw_lower = { rotation: k({ 0: zero, 3.95: zero, 4.2: [20, 0, 0], 4.6: [15, 0, 0], 5.0: zero, 7.2: zero }) };
    A["animation.sg_colossus.flex"] = {
        loop: true,
        animation_length: 7.2,
        bones: b,
        sound_effects: { "4.20": { effect: "huff" } },
        particle_effects: { "4.2": [...both("vent_sparks", "vent"), { effect: "embers", locator: "mouth" }, { effect: "embers", locator: "maw" }] },
    };
}

// ---------------------------------------------------------------- walk: heavy stomping stride (1.6 s, two steps)
{
    const b = {};
    b.root = { position: k({ 0: [0, -1.8, 0], 0.4: [0, 0.3, 0], 0.8: [0, -1.8, 0], 1.2: [0, 0.3, 0], 1.6: [0, -1.8, 0] }) };
    b.leg_l = { rotation: k({ 0: [-22, 0, 0], 0.4: [0, 0, 0], 0.8: [22, 0, 0], 1.2: [0, 0, 0], 1.6: [-22, 0, 0] }) };
    b.shin_l = { rotation: k({ 0: [4, 0, 0], 0.4: [2, 0, 0], 0.8: [12, 0, 0], 1.2: [40, 0, 0], 1.6: [4, 0, 0] }) };
    b.leg_r = { rotation: k({ 0: [22, 0, 0], 0.4: [0, 0, 0], 0.8: [-22, 0, 0], 1.2: [0, 0, 0], 1.6: [22, 0, 0] }) };
    b.shin_r = { rotation: k({ 0: [12, 0, 0], 0.4: [40, 0, 0], 0.8: [4, 0, 0], 1.2: [2, 0, 0], 1.6: [12, 0, 0] }) };
    b.waist = { rotation: k({ 0: [0, 6, 3], 0.8: [0, -6, -3], 1.6: [0, 6, 3] }) };
    b.chest = { rotation: k({ 0: [7, -8, -2], 0.1: [9, -8, -2], 0.8: [7, 8, 2], 0.9: [9, 8, 2], 1.6: [7, -8, -2] }) };
    b.head = { rotation: k({ 0: [-5, 5, 0], 0.8: [-5, -5, 0], 1.6: [-5, 5, 0] }) };
    b.arm_l = { rotation: k({ 0: [20, 0, 0], 0.8: [-26, 0, 0], 1.6: [20, 0, 0] }) };
    b.arm_r = { rotation: k({ 0: [-26, 0, 0], 0.8: [20, 0, 0], 1.6: [-26, 0, 0] }) };
    b.forearm_l = { rotation: k({ 0: zero, 0.8: [-20, 0, 0], 1.6: zero }) };
    b.forearm_r = { rotation: k({ 0: [-20, 0, 0], 0.8: zero, 1.6: [-20, 0, 0] }) };
    A["animation.sg_colossus.walk"] = {
        loop: true,
        animation_length: 1.6,
        bones: b,
        sound_effects: { "0.0": { effect: "step" }, "0.8": { effect: "step" } },
        particle_effects: { "0.0": [{ effect: "step", locator: "foot_l" }], "0.8": [{ effect: "step", locator: "foot_r" }] },
    };
}

// ---------------------------------------------------------------- attack: double-fist hammer blow (1.25 s)
{
    const b = {};
    pair(b, "arm", { 0: zero, 0.45: [-165, 0, 14], 0.6: [-100, 0, 0], 0.69: [-30, 0, -6], 0.85: [-34, 0, -6], 1.25: zero });
    pair(b, "forearm", { 0: zero, 0.45: [-35, 0, 0], 0.69: zero, 1.25: zero });
    pair(b, "leg", { 0: zero, 0.45: [4, 0, 0], 0.69: [-12, 0, -4], 1.25: zero });
    pair(b, "shin", { 0: zero, 0.69: [16, 0, 0], 1.25: zero });
    b.root = { position: k({ 0: zero, 0.45: [0, 0.8, 0], 0.69: [0, -1.4, 0], 1.25: zero }) };
    b.chest = { rotation: k({ 0: zero, 0.45: [-20, 0, 0], 0.62: [10, 0, 0], 0.69: [30, 0, 0], 0.85: [27, 0, 0], 1.25: zero }) };
    b.waist = { position: k({ 0: zero, 0.45: [0, 1.4, 0], 0.69: [0, -3.4, 0], 0.85: [0, -2.8, 0], 1.25: zero }) };
    b.head = { rotation: k({ 0: zero, 0.45: [-16, 0, 0], 0.69: [-20, 0, 0], 1.25: zero }) };
    b.jaw = { rotation: k({ 0: zero, 0.45: [26, 0, 0], 0.69: [10, 0, 0], 1.25: zero }) };
    b.core = { scale: k({ 0: one, 0.45: [1.3, 1.3, 1.3], 0.69: [1.5, 1.5, 1.5], 0.85: one, 1.25: one }) };
    A["animation.sg_colossus.attack"] = {
        loop: false,
        animation_length: 1.25,
        bones: b,
        sound_effects: { "0.30": { effect: "swing" }, "0.69": { effect: "smash" } },
        particle_effects: { "0.69": [...both("impact", "fist"), ...both("dust_burst", "fist")] },
    };
}

// ---------------------------------------------------------------- slam: the ground-shaking shockwave (2.0 s)
{
    const b = {};
    pair(b, "arm", { 0: zero, 0.5: [-35, 0, -40], 0.9: [-175, 0, 12], 1.05: [-100, 0, 0], 1.15: [-12, 0, -8], 1.5: [-16, 0, -8], 2: zero });
    pair(b, "forearm", { 0: zero, 0.5: [-35, 0, 0], 0.9: [-12, 0, 0], 1.15: zero, 2: zero });
    pair(b, "leg", { 0: zero, 0.5: [-25, 0, -4], 0.9: [-5, 0, 0], 1.15: [-28, 0, -6], 1.5: [-25, 0, -6], 2: zero });
    pair(b, "shin", { 0: zero, 0.5: [40, 0, 0], 0.9: [5, 0, 0], 1.15: [45, 0, 0], 1.5: [40, 0, 0], 2: zero });
    b.root = { position: k({ 0: zero, 0.5: [0, -3.5, 0], 0.9: [0, 2.5, 0], 1.15: [0, -4.5, 0], 1.5: [0, -3.5, 0], 2: zero }) };
    b.chest = { rotation: k({ 0: zero, 0.5: [22, 0, 0], 0.9: [-24, 0, 0], 1.05: [15, 0, 0], 1.15: [36, 0, 0], 1.5: [30, 0, 0], 2: zero }) };
    b.ridge = { rotation: k({ 0: zero, 1.1: zero, 1.2: [-6, 0, 3], 1.3: [4, 0, -3], 1.42: [-2, 0, 1], 1.55: zero, 2: zero }) };
    b.head = { rotation: k({ 0: zero, 0.5: [-28, 0, 0], 0.9: [-32, 0, 0], 1.15: [-18, 0, 0], 2: zero }) };
    b.jaw = { rotation: k({ 0: zero, 0.5: [30, 0, 0], 0.9: [34, 0, 0], 1.15: [12, 0, 0], 2: zero }) };
    b.core = { scale: k({ 0: one, 0.5: [1.4, 1.4, 1.4], 0.9: [1.7, 1.7, 1.7], 1.15: [1.3, 1.3, 1.3], 2: one }) };
    A["animation.sg_colossus.slam"] = {
        loop: false,
        animation_length: 2.0,
        bones: b,
        sound_effects: { "0.40": { effect: "roar" }, "1.15": { effect: "boom" } },
        particle_effects: {
            "0.50": [{ effect: "core_flare", locator: "core" }],
            "0.90": [...both("vent_sparks", "vent")],
            "1.15": [{ effect: "shock" }, { effect: "ring", locator: "ground" }, { effect: "shockwave", locator: "ground" }, { effect: "debris", locator: "ground" }, { effect: "slam_dust", locator: "ground" }, ...both("impact", "fist")],
        },
    };
}

// ---------------------------------------------------------------- throw: the chest cannon (held while sg:state is "throw")
// It straightens out of its hunch so the furnace maw faces its target, flings its arms back, drops its chin to glare
// down at its target over the maw, swings its circling chunks out behind its shoulders (clear of the line of fire) and
// holds the maw half open - the fang tips still framing the burning throat, the heart pulsing - for the whole 3.6 s
// throw window. The fireballs come from the behaviour's ranged_attack at its own interval:
// BP/scripts/bosses/colossus_shots.js moves each one to the maw (its MUZZLE is measured from THIS hold pose -
// tools/bosses_new/colossus_muzzle.mjs, checked by a test) and bumps sg:shot, which plays `blast` below through
// controller.animation.sg_colossus.blast: only then does the maw snap wide.
const THROW_HOLD = 0.4;
const opening = `math.min(1, q.anim_time / ${THROW_HOLD})`;
{
    const b = {};
    const hold = (pose) => k({ 0: zero, [THROW_HOLD]: pose });
    b.chest = { rotation: hold([-15, 0, 0]) };
    b.head = { rotation: hold([18, 0, 0]) };
    b.jaw = { rotation: hold([-3, 0, 0]) }; // near shut on its rest snarl: no glowing roof of the mouth under the glare
    pair(b, "arm", { 0: zero, [THROW_HOLD]: [30, 0, -34] });
    pair(b, "forearm", { 0: zero, [THROW_HOLD]: [-40, 0, 0] });
    pair(b, "leg", { 0: zero, [THROW_HOLD]: [0, 0, -5] });
    pair(b, "orbit", { 0: zero, [THROW_HOLD]: [4, 4, 12] }, "position");
    b.maw_upper = { rotation: [`${opening} * (-35 + math.sin(q.anim_time * 540) * 3)`, 0, 0] };
    b.maw_lower = { rotation: [`${opening} * (28 - math.sin(q.anim_time * 540) * 2)`, 0, 0] };
    b.core = { scale: `1 + ${opening} * (0.1 + math.sin(q.anim_time * 720) * 0.06)` };
    A["animation.sg_colossus.throw"] = {
        loop: "hold_on_last_frame",
        animation_length: 3.6,
        bones: b,
        sound_effects: { "0.30": { effect: "huff" } },
        particle_effects: { "0.0": [{ effect: "core_flare", locator: "core" }], "0.35": [{ effect: "embers", locator: "maw" }], "2.0": [{ effect: "embers", locator: "maw" }] },
    };
}

// ---------------------------------------------------------------- blast: one fireball leaves the maw (0.5 s, additive)
// Played on top of `throw` each time sg:shot changes: the chest kicks back, the maw snaps from half open to wide open
// (about -72 / +60 with the hold) and stays gaping while the fire leaves, the heart flares, a flash at the mouth (the
// cone of fire along the shot is spawned by the script, which knows where the shot goes). The shot is already at the
// maw at t = 0.
{
    const b = {};
    b.chest = { rotation: k({ 0: zero, 0.05: [-8, 0, 0], 0.22: [3, 0, 0], 0.5: zero }) };
    b.waist = { position: k({ 0: zero, 0.05: [0, 0, 1.6], 0.5: zero }) };
    b.head = { rotation: k({ 0: zero, 0.06: [-4, 0, 0], 0.5: zero }) };
    b.jaw = { rotation: k({ 0: zero, 0.06: [6, 0, 0], 0.4: zero }) };
    b.maw_upper = { rotation: k({ 0: zero, 0.04: [-37, 0, 0], 0.26: [-32, 0, 0], 0.45: zero }) };
    b.maw_lower = { rotation: k({ 0: zero, 0.04: [32, 0, 0], 0.26: [28, 0, 0], 0.45: zero }) };
    b.core = { scale: k({ 0: one, 0.03: [1.2, 1.2, 1.2], 0.4: one }) };
    pair(b, "arm", { 0: zero, 0.06: [6, 0, -8], 0.5: zero });
    A["animation.sg_colossus.blast"] = {
        loop: false,
        animation_length: 0.5,
        bones: b,
        sound_effects: { "0.0": { effect: "blast" } },
        particle_effects: { "0.0": [{ effect: "muzzle", locator: "maw" }] },
    };
}

// ---------------------------------------------------------------- rise: bursts out of the ground when summoned (3.2 s)
{
    const b = {};
    b.root = {
        position: k({ 0: [0, -46, 0], 0.8: [0, -30, 0], 1.5: [0, -8, 0], 1.9: zero, 3.2: zero }),
        rotation: k({ 0: [25, 0, 0], 1.5: [12, 0, 0], 1.9: zero, 3.2: zero }),
    };
    pair(b, "arm", { 0: [-150, 0, 10], 0.8: [-120, 0, 0], 1.5: [-60, 0, 0], 1.9: [-30, 0, -40], 2.6: [-30, 0, -40], 3.2: zero });
    pair(b, "leg", { 0: zero, 1.5: [-30, 0, 0], 1.9: zero, 3.2: zero });
    pair(b, "shin", { 0: zero, 1.5: [40, 0, 0], 1.9: zero, 3.2: zero });
    b.chest = { rotation: k({ 0: [20, 0, 0], 1.5: [15, 0, 0], 1.9: [-20, 0, 0], 2.6: [-18, 0, 0], 3.2: zero }) };
    b.head = { rotation: k({ 0: zero, 1.5: zero, 1.9: [-30, 0, 0], 2.6: [-28, 0, 0], 3.2: zero }) };
    b.jaw = { rotation: k({ 0: zero, 1.5: [5, 0, 0], 1.9: [34, 0, 0], 2.6: [32, 0, 0], 3.2: zero }) };
    b.core = { scale: k({ 0: [0.4, 0.4, 0.4], 1.9: [1.8, 1.8, 1.8], 2.6: [1.5, 1.5, 1.5], 3.2: one }) };
    A["animation.sg_colossus.rise"] = {
        loop: false,
        animation_length: 3.2,
        bones: b,
        sound_effects: { "0.0": { effect: "boom" }, "1.9": { effect: "roar" } },
        particle_effects: {
            "0.0": [{ effect: "dust_burst" }, { effect: "debris" }],
            "0.5": [{ effect: "debris" }],
            "1.0": [{ effect: "dust_burst" }, { effect: "debris" }],
            "1.5": [{ effect: "debris" }],
            "1.9": [{ effect: "shock" }, { effect: "ring" }, { effect: "shockwave" }, { effect: "slam_dust" }, { effect: "core_flare", locator: "core" }, ...both("vent_sparks", "vent")],
        },
    };
}

// ---------------------------------------------------------------- death (played by sg:colossus_death, 4.0 s)
// It staggers, drops to its knees, the heart flickers and bursts, the crystal ridge shatters, it crumbles away.
{
    const b = {};
    b.root = {
        position: k({ 0: zero, 0.35: zero, 1.2: [0, -11, 0], 2.6: [0, -11, 0], 3.4: [0, -16, 0], 4: [0, -16, 0] }),
        scale: k({ 0: one, 3.6: one, 3.95: [0.05, 0.05, 0.05], 4: [0.01, 0.01, 0.01] }),
    };
    pair(b, "leg", { 0: zero, 0.35: [6, 0, 0], 1.2: [-10, 0, -5], 4: [-10, 0, -5] });
    pair(b, "shin", { 0: zero, 1.2: [90, 0, 0], 4: [90, 0, 0] });
    pair(b, "arm", { 0: zero, 0.35: [-35, 0, -25], 1.2: [-30, 0, -8], 2.6: [-30, 0, -8], 2.8: [-20, 0, -50], 4: [-20, 0, -60] });
    pair(b, "arm", { 0: zero, 2.6: zero, 2.8: [0, -6, 0], 4: [0, -10, 0] }, "position");
    b.chest = { rotation: k({ 0: zero, 0.35: [-16, 0, 0], 1.2: [28, 0, 0], 2.6: [30, 0, 0], 2.8: [40, 0, 0], 3.4: [55, 0, 0], 4: [58, 0, 0] }) };
    b.head = {
        rotation: k({ 0: zero, 0.35: [-24, 0, 0], 1.2: [18, 0, 0], 2.6: [20, 0, 0], 2.8: [50, 0, 15], 4: [60, 0, 20] }),
        position: k({ 0: zero, 2.6: zero, 2.8: [0, -4, -2], 4: [0, -6, -3] }),
    };
    b.jaw = { rotation: k({ 0: zero, 0.35: [32, 0, 0], 1.2: [10, 0, 0], 2.8: [35, 0, 0], 4: [35, 0, 0] }) };
    b.core = {
        scale: k({ 0: one, 0.35: [1.5, 1.5, 1.5], 1.2: one, 2: [1.8, 1.8, 1.8], 2.15: [0.6, 0.6, 0.6], 2.3: [2, 2, 2], 2.45: [0.5, 0.5, 0.5], 2.6: [2.2, 2.2, 2.2], 2.8: [2.4, 2.4, 2.4], 3.5: [2.6, 2.6, 2.6], 3.6: [0, 0, 0] }),
    };
    b.ridge = { scale: k({ 0: one, 3.5: one, 3.6: [1.25, 1.25, 1.25], 3.7: [0, 0, 0], 4: [0, 0, 0] }), rotation: k({ 0: zero, 2.6: zero, 2.7: [-5, 0, 4], 2.8: [4, 0, -4], 2.9: zero, 4: zero }) };
    pair(b, "orbit", { 0: zero, 1.2: [0, -8, 0], 2.8: [0, -24, 0], 4: [0, -40, 0] }, "position");
    A["animation.sg_colossus.death"] = {
        loop: false,
        animation_length: 4.0,
        bones: b,
        sound_effects: { "0.0": { effect: "death" }, "1.2": { effect: "smash" }, "2.6": { effect: "boom" }, "3.6": { effect: "boom" } },
        particle_effects: {
            "0.35": [{ effect: "core_flare", locator: "core" }],
            "1.2": [{ effect: "dust_burst" }],
            "2.0": [{ effect: "core_flare", locator: "core" }],
            "2.3": [{ effect: "embers", locator: "core" }],
            "2.6": [{ effect: "core_flare", locator: "core" }, { effect: "debris" }],
            "3.6": [{ effect: "core_flare", locator: "core" }, { effect: "glints", locator: "ridge_top" }, { effect: "ring" }, { effect: "shockwave" }, { effect: "debris" }, { effect: "slam_dust" }, { effect: "shock" }],
        },
    };
}

// ---------------------------------------------------------------- the fireball tumbles, trailing flame and smoke
A["animation.sg_colossus.shard_spin"] = {
    loop: true,
    bones: { shard: { rotation: ["q.life_time * 540", "q.life_time * 270", 0] } },
};
A["animation.sg_colossus.shard_fx"] = { loop: true, animation_length: 0.5, particle_effects: { "0.0": [{ effect: "trail", locator: "trail" }, { effect: "smoke", locator: "trail" }] } };

// compact: anything that fits in 240 characters stays on one line (a channel, a keyframe, a particle list)
function fmt(v, ind = "") {
    const one = JSON.stringify(v);
    if (one.length <= 240 || typeof v !== "object" || v === null) return one;
    const n = `${ind}\t`;
    if (Array.isArray(v)) return `[\n${v.map((x) => n + fmt(x, n)).join(",\n")}\n${ind}]`;
    return `{\n${Object.entries(v).map(([k, x]) => `${n}${JSON.stringify(k)}: ${fmt(x, n)}`).join(",\n")}\n${ind}}`;
}
const heavy = (name) => HEAVY.some((h) => name === `animation.sg_colossus.${h}`);
for (const [rel, pick] of [[OUT, (n) => !heavy(n)], [OUT_HEAVY, heavy]]) {
    const file = path.join(ROOT, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    const anims = Object.fromEntries(Object.entries(A).filter(([n]) => pick(n)));
    const text = fmt({ format_version: "1.8.0", animations: anims }) + "\n";
    writeFileSync(file, text);
    console.log(`wrote ${rel}: ${Object.keys(anims).length} animations, ${text.split("\n").length - 1} lines`);
}

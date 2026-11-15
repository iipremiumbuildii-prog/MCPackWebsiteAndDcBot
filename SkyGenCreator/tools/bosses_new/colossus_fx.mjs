// tools/bosses_new/colossus_fx.mjs - the Seedstone Colossus's own particle effects: one compact spec per effect,
// turned into RP/particles/bosses_new/colossus_<id>.json (identifier sg:colossus_<id>) and into preview particles by
// colossus_fx_sim.mjs from the SAME numbers, plus the 64x32 pixel-art sprite sheet they all share
// (RP/textures/bosses_new/colossus_fx.png). Written by draw_colossus.mjs (writeFx).
//
// Pixel scale: one sprite texel = 1/16 block, like the model (billboard sizes are half-extents: w texels -> w/32).
// Every effect uses particles_blend (crisp opaque pixels that can still fade out). Effects without `lit` ignore the
// light level (embers, sparks, crystal glints read at night); smoke, dust and debris are lit.
// Nothing here touches blocks: particles only (no fire, no explosions, no block damage).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { blank, encodePNG } from "../img.mjs";
import { S, put } from "./colossus_paint.mjs";

export const FX_TEX = { w: 64, h: 64, path: "textures/bosses_new/colossus_fx" };
// [u, v, w, h] of each sprite; flipbooks are 8 frames of 8x8 in a row; `ring` is the 32x32 slam shockwave ring
export const SPRITES = { ember_s: [0, 0, 2, 2], ember_m: [3, 0, 3, 3], ember_l: [7, 0, 4, 4], twinkle: [12, 0, 5, 5], mote: [18, 0, 3, 3], chip: [24, 0, 3, 3], chip_l: [28, 0, 4, 4], flash: [33, 0, 7, 7], ring: [0, 32, 32, 32] };
// the shockwave ring's radius (blocks) over its life k = age / lifetime: fast out, easing to a stop
export const RING = { r0: 0.7, r1: 4.6, life: 0.6 };
export const ringRadius = (k) => RING.r0 + (RING.r1 - RING.r0) * (1 - (1 - k) ** 2);
const RING_MOLANG = `(${RING.r0} + ${(RING.r1 - RING.r0).toFixed(2)} * (1 - math.pow(1 - v.particle_age / v.particle_lifetime, 2)))`;
export const FLIPBOOKS = { smoke: { base: [0, 8], size: [8, 8], step: [8, 0], frames: 8 }, dust: { base: [0, 16], size: [8, 8], step: [8, 0], frames: 8 } };

// colour ramps over the particle's life: [t, "#AARRGGBB"] (the pack's particles use this hex order)
const EMBER = [[0, "#FFFFF4C0"], [0.2, "#FFFFC43C"], [0.55, "#FFFF6E14"], [0.85, "#FFB42408"], [1, "#00501006"]];
const SPARK = [[0, "#FFFFFFE0"], [0.3, "#FFFFC850"], [0.7, "#FFFF6A12"], [1, "#00902006"]];
const SMOKE = [[0, "#E0FFA048"], [0.12, "#D8584E54"], [0.6, "#A83C383E"], [1, "#00282630"]];
const DUST = [[0, "#D8A89C90"], [0.5, "#A0807468"], [1, "#00504840"]];
const TEAL = [[0, "#FFF0FFFC"], [0.5, "#FF7AF2E6"], [1, "#6020B8C0"]];
const GOLD = [[0, "#FFFFFFF0"], [0.5, "#FFFFD060"], [1, "#60FF7A1C"]];
const WAVE = [[0, "#FFFFF0A0"], [0.25, "#FFFFA02C"], [0.6, "#E0D8480C"], [1, "#00401008"]];
const RINGC = [[0, "#FFFFFFE8"], [0.3, "#FFFFD27A"], [0.7, "#C0FF8A24"], [1, "#00B0400C"]];
const WHITE = [[0, "#FFFFFFFF"], [0.8, "#FFFFFFFF"], [1, "#00FFFFFF"]];
// fire that burns out into smoke: white-hot for a blink, orange by 10% of its life, through red and ember brown into
// grey smoke (the chest's blast cone and the fireball's trail)
const FIRE = [[0, "#FFFFE878"], [0.1, "#FFFF8C1E"], [0.28, "#FFE0380A"], [0.48, "#F09A220C"], [0.66, "#D85A4440"], [1, "#00403C3C"]];
const TRAIL_SMOKE = [[0, "#F0FF8A22"], [0.15, "#E0C23C12"], [0.4, "#C05A4A44"], [1, "#00383434"]];
// the muzzle flash: white, gone to orange within a tenth of its (very short) life
const FLASH = [[0, "#FFFFFFF4"], [0.1, "#FFFFE08C"], [0.45, "#F0FF8A24"], [1, "#00D0400C"]];
// seed-light colours for the orbiting motes: diamond teal, ice white, forge gold
const ORE_MOTES = [[0.36, 1, 0.94], [0.84, 1, 0.98], [1, 0.84, 0.28]];

// ---------------------------------------------------------------- the effects
// rate: { steady, max } or { instant }; active: emitter seconds; shape: point | sphere | disc | box (+ offset, dir:
// "outwards" or [x, y, z] with `spread` jitter); life/speed: [min, max]; accel: blocks/s^2; drag: linear drag;
// size: { px (sprite scale), mode: shrink | pop | grow | const, vary }; orbit: parametric ring instead of motion.
export const FX = [
    // ambient (the looping fx animation fires these every 2.4 s, each active 2.4 s, so they never stop or stack)
    { id: "embers", sprite: "ember_m", rate: { steady: 9, max: 28 }, active: 2.4, shape: { kind: "sphere", radius: 0.25, dir: "outwards" },
        life: [1.0, 1.9], speed: [0.25, 0.8], accel: [0, 1.2, 0], drag: 1.3, size: { px: 1, mode: "shrink", vary: 0.5 }, colors: EMBER },
    { id: "smoke", flipbook: "smoke", rate: { steady: 4, max: 14 }, active: 2.4, shape: { kind: "point", dir: [0, 1, 0], spread: 0.25 },
        life: [1.8, 2.8], speed: [0.9, 1.4], accel: [0.15, 0.35, 0.1], drag: 0.7, size: { px: 1.4, mode: "grow", vary: 0.4 }, colors: SMOKE, lit: true },
    { id: "vent_sparks", sprite: "ember_s", rate: { steady: 3, max: 8 }, active: 2.4, shape: { kind: "point", dir: [0, 1, 0], spread: 0.45 },
        life: [0.6, 1.1], speed: [2.4, 3.6], accel: [0, -6, 0], drag: 0.4, size: { px: 1, mode: "shrink", vary: 0.3 }, colors: SPARK },
    { id: "motes", sprite: "mote", rate: { steady: 4, max: 10 }, active: 2.4, local: true, shape: { kind: "point" },
        life: [2.4, 2.4], orbit: { r: [1.7, 2.5], h: [-1.2, 1.6], speed: 70, bob: 0.25 }, size: { px: 1, mode: "pop", vary: 0.4 }, palette: ORE_MOTES },
    { id: "glints", sprite: "twinkle", rate: { steady: 4, max: 8 }, active: 2.4, shape: { kind: "box", half: [0.55, 0.45, 0.3], dir: [0, 1, 0] },
        life: [0.35, 0.6], speed: [0, 0.05], accel: [0, 0, 0], drag: 0, size: { px: 1, mode: "pop", vary: 0.3 }, colors: TEAL },
    { id: "crown_glints", sprite: "twinkle", rate: { steady: 2.5, max: 6 }, active: 2.4, shape: { kind: "box", half: [0.3, 0.2, 0.2], dir: [0, 1, 0] },
        life: [0.3, 0.5], speed: [0, 0.05], accel: [0, 0, 0], drag: 0, size: { px: 0.8, mode: "pop", vary: 0.3 }, colors: GOLD },
    // footsteps (walk), fist impacts (attack), the slam, the rise and the death
    { id: "step", flipbook: "dust", rate: { instant: 9 }, shape: { kind: "disc", radius: 0.45, surface: true, dir: "outwards", offset: [0, 0.1, 0] },
        life: [0.6, 1.0], speed: [1.4, 2.6], accel: [0, 0.4, 0], drag: 3.5, size: { px: 1, mode: "grow", vary: 0.5 }, colors: DUST, lit: true },
    { id: "impact", sprite: "ember_m", rate: { instant: 18 }, shape: { kind: "sphere", radius: 0.3, dir: "outwards", offset: [0, 0.2, 0] },
        life: [0.35, 0.8], speed: [3, 6.5], accel: [0, -9, 0], drag: 1.2, size: { px: 1, mode: "shrink", vary: 0.5 }, colors: SPARK, collide: true },
    { id: "dust_burst", flipbook: "dust", rate: { instant: 14 }, shape: { kind: "disc", radius: 0.6, surface: true, dir: "outwards", offset: [0, 0.2, 0] },
        life: [0.8, 1.4], speed: [2.5, 4.5], accel: [0, 0.6, 0], drag: 2.8, size: { px: 1.8, mode: "grow", vary: 0.5 }, colors: DUST, lit: true },
    // the slam's shockwave: one thin flat ring lying on the ground (bright outer edge), expanding fast and easing to a
    // stop, with a crown of sparks riding exactly on its edge (the sparks alone still read as a ring)
    { id: "ring", sprite: "ring", rate: { instant: 1 }, shape: { kind: "point", offset: [0, 0.12, 0] }, flat: true,
        life: [RING.life, RING.life], speed: [0, 0], accel: [0, 0, 0], drag: 0, size: { expr: `${RING_MOLANG} * 1.032`, sim: (k) => ringRadius(k) * 1.032 }, colors: RINGC },
    { id: "shockwave", sprite: "ember_m", rate: { instant: 72 }, shape: { kind: "point", offset: [0, 0.15, 0] }, ring: true,
        life: [RING.life, RING.life], speed: [0, 0], accel: [0, 0, 0], drag: 0, size: { px: 1.2, mode: "shrink", vary: 0.3 }, colors: WAVE },
    { id: "slam_dust", flipbook: "dust", rate: { instant: 24 }, shape: { kind: "disc", radius: 0.8, surface: true, dir: "outwards", offset: [0, 0.2, 0] },
        life: [0.9, 1.5], speed: [5, 7.5], accel: [0, 0.5, 0], drag: 3.2, size: { px: 2.2, mode: "grow", vary: 0.5 }, colors: DUST, lit: true },
    { id: "debris", sprite: "chip_l", rate: { instant: 14 }, shape: { kind: "disc", radius: 0.9, dir: [0, 1, 0], spread: 0.7, offset: [0, 0.2, 0] },
        life: [1.0, 1.6], speed: [4.5, 7.5], accel: [0, -16, 0], drag: 0.3, size: { px: 1, mode: "const", vary: 0.5 }, colors: WHITE, lit: true, collide: true },
    { id: "core_flare", sprite: "ember_l", rate: { instant: 26 }, shape: { kind: "sphere", radius: 0.3, dir: "outwards" },
        life: [0.5, 1.1], speed: [2.5, 5], accel: [0, 1.5, 0], drag: 2.2, size: { px: 1, mode: "shrink", vary: 0.5 }, colors: EMBER },
    // a fireball leaving the chest maw (the blast animation, at the `maw` locator): a short flash that barely moves
    { id: "muzzle", sprite: "flash", rate: { instant: 3 }, shape: { kind: "sphere", radius: 0.06, dir: "outwards" },
        life: [0.1, 0.18], speed: [0.1, 0.4], accel: [0, 0, 0], drag: 6, size: { px: 2.4, mode: "shrink", vary: 0.3 }, colors: FLASH },
    // ... and the fire it spits after the fireball: a cone of flame puffs along the shot, burning out into smoke. Spawned
    // by BP/scripts/bosses/colossus_shots.js at the maw with v.aim = the unit launch direction (dir "aim": a world-space
    // direction handed in through a Molang variable, so the cone points wherever the shot really goes)
    { id: "blast_cone", flipbook: "smoke", rate: { instant: 14 }, shape: { kind: "point", dir: "aim", spread: 0.28 },
        life: [0.35, 0.7], speed: [4, 9], accel: [0, 1.2, 0], drag: 4.5, size: { px: 1.1, mode: "grow", vary: 0.5 }, colors: FIRE },
    // the fireball's trail (world space: it stays behind): flame embers and a smoke tail that rises off them
    { id: "shard_trail", sprite: "ember_l", rate: { steady: 40, max: 30 }, active: 0.5, shape: { kind: "sphere", radius: 0.14, dir: "outwards" },
        life: [0.25, 0.55], speed: [0.1, 0.5], accel: [0, 0.8, 0], drag: 1.5, size: { px: 1.4, mode: "shrink", vary: 0.5 }, colors: FIRE },
    { id: "shard_smoke", flipbook: "smoke", rate: { steady: 14, max: 16 }, active: 0.5, shape: { kind: "sphere", radius: 0.1, dir: "outwards" },
        life: [0.6, 1.0], speed: [0.05, 0.2], accel: [0, 0.9, 0], drag: 1.5, size: { px: 1, mode: "grow", vary: 0.4 }, colors: TRAIL_SMOKE },
];
export const fxId = (id) => `sg:colossus_${id}`;

// ---------------------------------------------------------------- spec -> Bedrock particle JSON
const r3 = (v) => Math.round(v * 1000) / 1000;
const range = ([a, b], rnd) => (a === b ? a : `${r3(a)} + ${rnd} * ${r3(b - a)}`);
const jitter = (v, s) => (s ? `${r3(v)} + math.random(-${r3(s)}, ${r3(s)})` : v);

/** Half-extent of one particle as Molang (size.px scales the sprite; vary adds per-particle spread). */
export function sizeExpr(spec) {
    if (spec.size.expr) return spec.size.expr;
    const [, , w] = spec.flipbook ? [0, 0, FLIPBOOKS[spec.flipbook].size[0]] : SPRITES[spec.sprite];
    const base = r3((w / 32) * spec.size.px);
    const v = spec.size.vary ? `(${r3(1 - spec.size.vary / 2)} + v.particle_random_4 * ${r3(spec.size.vary)})` : "1";
    const t = "(v.particle_age / v.particle_lifetime)";
    const curve = { shrink: `(1 - math.pow(${t}, 3))`, pop: `math.sin(180 * ${t})`, grow: `(0.55 + 0.75 * ${t})`, const: "1" }[spec.size.mode];
    return `${base} * ${v} * ${curve}`;
}

export function particleJson(spec) {
    const c = {};
    if (spec.local) c["minecraft:emitter_local_space"] = { position: true, rotation: true };
    if (spec.rate.instant) c["minecraft:emitter_rate_instant"] = { num_particles: spec.rate.instant };
    else c["minecraft:emitter_rate_steady"] = { spawn_rate: spec.rate.steady, max_particles: spec.rate.max };
    c["minecraft:emitter_lifetime_once"] = { active_time: spec.active ?? 0.05 };
    const sh = spec.shape;
    // dir "aim": the world direction a script hands in (MolangVariableMap.setVector3("variable.aim", unit vector)),
    // jittered on every axis into a cone
    const aimed = ["x", "y", "z"].map((k) => `v.aim.${k} + math.random(-${r3(sh.spread ?? 0)}, ${r3(sh.spread ?? 0)})`);
    const dir = sh.dir === undefined ? undefined : sh.dir === "outwards" ? "outwards" : sh.dir === "aim" ? aimed : [jitter(sh.dir[0], sh.spread), sh.dir[1], jitter(sh.dir[2], sh.spread)];
    const common = { offset: sh.offset ?? [0, 0, 0], ...(dir === undefined ? {} : { direction: dir }) };
    if (sh.kind === "point") c["minecraft:emitter_shape_point"] = common;
    if (sh.kind === "sphere") c["minecraft:emitter_shape_sphere"] = { ...common, radius: sh.radius, surface_only: !!sh.surface };
    if (sh.kind === "disc") c["minecraft:emitter_shape_disc"] = { ...common, radius: sh.radius, plane_normal: [0, 1, 0], surface_only: !!sh.surface };
    if (sh.kind === "box") c["minecraft:emitter_shape_box"] = { ...common, half_dimensions: sh.half, surface_only: !!sh.surface };
    c["minecraft:particle_lifetime_expression"] = { max_lifetime: range(spec.life, "v.particle_random_1") };
    if (spec.orbit) {
        // a ring round the emitter: radius from random_2, height from random_1, start angle from random_4
        const o = spec.orbit;
        const ang = `(v.particle_random_4 * 360 + v.particle_age * ${o.speed})`;
        const rad = range(o.r, "v.particle_random_2");
        c["minecraft:particle_initial_speed"] = 0;
        c["minecraft:particle_motion_parametric"] = {
            relative_position: [`math.cos(${ang}) * (${rad})`, `${range(o.h, "v.particle_random_1")} + math.sin(v.particle_age * 150 + v.particle_random_2 * 360) * ${o.bob}`, `math.sin(${ang}) * (${rad})`],
        };
    } else if (spec.ring) {
        // riding the shockwave ring's edge: angle from random_4, a small hop as it goes
        const ang = "(v.particle_random_4 * 360)";
        c["minecraft:particle_initial_speed"] = 0;
        c["minecraft:particle_motion_parametric"] = {
            relative_position: [`math.cos(${ang}) * ${RING_MOLANG}`, "math.sin(180 * v.particle_age / v.particle_lifetime) * 0.3", `math.sin(${ang}) * ${RING_MOLANG}`],
        };
    } else {
        c["minecraft:particle_initial_speed"] = range(spec.speed, "v.particle_random_2");
        c["minecraft:particle_motion_dynamic"] = { linear_acceleration: spec.accel, linear_drag_coefficient: spec.drag };
    }
    if (spec.collide) c["minecraft:particle_motion_collision"] = { collision_drag: 6, coefficient_of_restitution: 0.25, collision_radius: 0.06 };
    const size = sizeExpr(spec);
    let uv;
    if (spec.flipbook) {
        const f = FLIPBOOKS[spec.flipbook];
        uv = { texture_width: FX_TEX.w, texture_height: FX_TEX.h, flipbook: { base_UV: f.base, size_UV: f.size, step_UV: f.step, max_frame: f.frames, stretch_to_lifetime: true, loop: false } };
    } else {
        const [u, v, w, h] = SPRITES[spec.sprite];
        uv = { texture_width: FX_TEX.w, texture_height: FX_TEX.h, uv: [u, v], uv_size: [w, h] };
    }
    // a flat effect lies in the emitter's XZ plane (the ground under the Colossus), every other one faces the camera
    c["minecraft:particle_appearance_billboard"] = { size: [size, size], facing_camera_mode: spec.flat ? "emitter_transform_xz" : "lookat_xyz", uv };
    if (spec.palette) {
        const pick = (i) => `v.particle_random_3 < 0.34 ? ${spec.palette[0][i]} : (v.particle_random_3 < 0.67 ? ${spec.palette[1][i]} : ${spec.palette[2][i]})`;
        c["minecraft:particle_appearance_tinting"] = { color: [pick(0), pick(1), pick(2), 1] };
    } else {
        c["minecraft:particle_appearance_tinting"] = { color: { interpolant: "v.particle_age / v.particle_lifetime", gradient: Object.fromEntries(spec.colors.map(([t, hex]) => [t.toFixed(2), hex])) } };
    }
    if (spec.lit) c["minecraft:particle_appearance_lighting"] = {};
    return {
        format_version: "1.10.0",
        particle_effect: { description: { identifier: fxId(spec.id), basic_render_parameters: { material: "particles_blend", texture: FX_TEX.path } }, components: c },
    };
}

// ---------------------------------------------------------------- the sprite sheet (white sprites, tinted per effect)
export function drawFxTexture() {
    const img = blank(FX_TEX.w, FX_TEX.h);
    const W = [255, 255, 255];
    const L = [214, 214, 214];
    const M = [168, 168, 168];
    const sprite = (x0, y0, rows) => rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && put(img, x0 + x, y0 + y, ch === "W" ? W : ch === "L" ? L : M)));
    sprite(0, 0, ["WW", "WL"]);
    sprite(3, 0, [".L.", "LWL", ".L."]);
    sprite(7, 0, [".LL.", "LWWL", "LWWM", ".LM."]);
    sprite(12, 0, ["..L..", "..W..", "LWWWL", "..W..", "..L.."]);
    sprite(18, 0, ["LWL", "WWW", "LWM"]);
    // the muzzle flash: an eight-pointed burst round a solid core
    sprite(33, 0, ["M..L..M", ".L.W.L.", "..WWW..", "LWWWWWL", "..WWW..", ".L.W.L.", "M..L..M"]);
    // rock chips keep their own stone colours (tinted white)
    const chip = (x0, rows) => rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && put(img, x0 + x, y, S[Number(ch)])));
    chip(24, ["76.", "654", ".42"]);
    chip(28, [".76.", "7654", "6543", ".32."]);
    // the shockwave ring (32x32 at 0,32): a crisp bright outer edge, a lighter band inside it, a dithered trailing edge
    for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
            const d = Math.hypot(x - 15.5, y - 15.5);
            if (d > 15.6) continue;
            if (d >= 14.4) put(img, x, 32 + y, W);
            else if (d >= 13.2) put(img, x, 32 + y, L);
            else if (d >= 12 && (x + y) % 2 === 0) put(img, x, 32 + y, M);
            else if (d >= 10.8 && (x * 3 + y * 5) % 7 === 0) put(img, x, 32 + y, M, 150);
        }
    }
    // smoke and dust puffs: 8 frames growing from a tight knot to a loose cloud, lit from the top left, dithered edge
    for (const [row, soft] of [[8, 0], [16, 1]]) {
        for (let f = 0; f < 8; f++) {
            const r = 1.6 + f * 0.33;
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const dx = x - 3.5;
                    const dy = y - 3.5;
                    const d = Math.hypot(dx, dy * (soft ? 1.15 : 1));
                    const edge = d > r - 0.9;
                    if (d > r || (edge && (x + y + f) % 2 === 0) || (f >= 6 && (x * 3 + y * 5 + f) % 7 === 0)) continue;
                    const lit = dx + dy < -1.5 ? W : dx + dy > 1.5 ? M : L;
                    put(img, f * 8 + x, row + y, lit, f >= 6 && edge ? 150 : 255);
                }
            }
        }
    }
    return img;
}

/** Writes every effect file and the sprite sheet under `root`; returns the written paths. */
export function writeFx(root) {
    const out = [];
    const dir = path.join(root, "RP/particles/bosses_new");
    mkdirSync(dir, { recursive: true });
    for (const spec of FX) {
        const rel = `RP/particles/bosses_new/colossus_${spec.id}.json`;
        writeFileSync(path.join(root, rel), JSON.stringify(particleJson(spec), null, "\t") + "\n");
        out.push(rel);
    }
    const tex = `RP/${FX_TEX.path}.png`;
    writeFileSync(path.join(root, tex), encodePNG(drawFxTexture()));
    out.push(tex);
    return out;
}

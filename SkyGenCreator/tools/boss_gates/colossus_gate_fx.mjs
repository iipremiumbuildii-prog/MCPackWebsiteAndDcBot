// tools/boss_gates/colossus_gate_fx.mjs - the Colossus gate's particles: one compact spec per effect, written to
// RP/particles/boss_gates/colossus_<id>.json (identifier sg:gate_colossus_<id>) AND replayed for the previews by
// simulate() from the SAME numbers; plus their 64x32 sprite sheet RP/textures/boss_gates/colossus_fx.png.
//
// Direction-free on purpose: the gate can face any way, so every world-space effect moves radially or vertically
// (smoke and embers rise, sparks spray from a small sphere and fall); the only local-space effect (the swirl) orbits in
// the portal plane (the emitter's own x/y plane), so it turns with the gate. Particles only, nothing touches blocks.
// Every effect uses particles_blend (crisp pixels that fade out); `lit` ones (smoke) follow the light level.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { blank, encodePNG } from "../img.mjs";

export const FX_TEX = { w: 64, h: 32, path: "textures/boss_gates/colossus_fx" };
export const SPRITES = { ember_s: [0, 0, 2, 2], ember_m: [3, 0, 3, 3], ember_l: [7, 0, 4, 4], twinkle: [12, 0, 5, 5], flash: [18, 0, 7, 7] };
export const FLIPBOOKS = { smoke: { base: [0, 8], size: [8, 8], step: [8, 0], frames: 8 } };
export const fxId = (id) => `sg:gate_colossus_${id}`;

// colour ramps over the particle's life: [t, "#AARRGGBB"]
const EMBER = [[0, "#FFFFF4C0"], [0.2, "#FFFFC43C"], [0.55, "#FFFF6E14"], [0.85, "#FFB42408"], [1, "#00501006"]];
const SPARK = [[0, "#FFFFFFE8"], [0.25, "#FFFFD060"], [0.7, "#FFFF6A12"], [1, "#00902006"]];
const SMOKE = [[0, "#E0FF9A40"], [0.1, "#E0625650"], [0.55, "#B8403C40"], [1, "#00302C30"]];
const BELCH = [[0, "#F0FFB050"], [0.08, "#F04A4040"], [0.5, "#D0322E32"], [1, "#00242226"]];
const GOLD = [[0, "#FFFFFFF0"], [0.4, "#FFFFD878"], [1, "#00FF7A1C"]];
const FLASH = [[0, "#FFFFFFFF"], [0.12, "#FFFFE890"], [0.5, "#F0FF8A24"], [1, "#00D0400C"]];

// rate: { steady, max } or { instant }; active: emitter seconds; shape: point | sphere (+ offset, dir: "outwards" or
// [x, y, z] with `spread` jitter on x/z); life/speed: [min, max]; accel: blocks/s^2; drag: linear drag;
// size: { px (sprite scale), mode: shrink | pop | grow | const, vary }; spiral: in-plane orbit shrinking to the centre.
export const FX = [
    // chimneys: a steady plume and, once a loop per chimney, a belch of dark puffs as the rain cap jumps
    { id: "smoke", flipbook: "smoke", rate: { steady: 3.5, max: 14 }, active: 2.4, shape: { kind: "point", dir: [0, 1, 0], spread: 0.3 },
        life: [2.2, 3.2], speed: [0.8, 1.3], accel: [0.12, 0.28, 0.06], drag: 0.6, size: { px: 1.6, mode: "grow", vary: 0.4 }, colors: SMOKE, lit: true },
    { id: "belch", flipbook: "smoke", rate: { instant: 7 }, shape: { kind: "sphere", radius: 0.15, dir: [0, 1, 0], spread: 0.5 },
        life: [1.8, 2.6], speed: [1.6, 2.8], accel: [0.1, 0.2, 0.05], drag: 1.1, size: { px: 2.3, mode: "grow", vary: 0.4 }, colors: BELCH, lit: true },
    { id: "flue_sparks", sprite: "ember_s", rate: { steady: 2.5, max: 7 }, active: 2.4, shape: { kind: "point", dir: [0, 1, 0], spread: 0.5 },
        life: [0.7, 1.2], speed: [2, 3.4], accel: [0, -5, 0], drag: 0.4, size: { px: 1, mode: "shrink", vary: 0.3 }, colors: SPARK },
    // the maw: sparks spat out of the portal that fall and skitter, embers rising off the lip, a spiral of motes
    { id: "sparks", sprite: "ember_s", rate: { steady: 7, max: 16 }, active: 2.4, shape: { kind: "sphere", radius: 0.2, dir: "outwards" },
        life: [0.6, 1.1], speed: [1.6, 3.2], accel: [0, -7, 0], drag: 0.5, size: { px: 1.1, mode: "shrink", vary: 0.4 }, colors: SPARK, collide: true },
    { id: "embers", sprite: "ember_m", rate: { steady: 5, max: 14 }, active: 2.4, shape: { kind: "sphere", radius: 0.55, dir: "outwards" },
        life: [1.2, 2.2], speed: [0.15, 0.5], accel: [0, 1.0, 0], drag: 1.2, size: { px: 1, mode: "shrink", vary: 0.5 }, colors: EMBER },
    { id: "swirl", sprite: "twinkle", rate: { steady: 7, max: 12 }, active: 2.4, local: true, shape: { kind: "point" },
        life: [1.1, 1.5], spiral: { r: [0.85, 1.15], speed: 240 }, size: { px: 0.8, mode: "pop", vary: 0.4 }, colors: GOLD },
    { id: "bubbles", sprite: "ember_s", rate: { steady: 3, max: 6 }, active: 2.4, shape: { kind: "sphere", radius: 0.22, dir: [0, 1, 0], spread: 0.6 },
        life: [0.35, 0.6], speed: [0.6, 1.1], accel: [0, -4, 0], drag: 0.3, size: { px: 1, mode: "pop", vary: 0.3 }, colors: SPARK },
    // the summon: NOT in the idle loop - the gate script spawns sg:gate_colossus_burst (and _burst_smoke) at the portal
    // centre when the boss is called out of the gate
    { id: "burst", sprite: "ember_l", rate: { instant: 70 }, shape: { kind: "sphere", radius: 0.4, dir: "outwards" },
        life: [0.6, 1.4], speed: [3, 7], accel: [0, -6, 0], drag: 1.3, size: { px: 1.2, mode: "shrink", vary: 0.5 }, colors: FLASH, collide: true },
    { id: "burst_smoke", flipbook: "smoke", rate: { instant: 18 }, shape: { kind: "sphere", radius: 0.6, dir: "outwards" },
        life: [1.2, 2.2], speed: [1.5, 3.5], accel: [0, 0.8, 0], drag: 2.2, size: { px: 2.6, mode: "grow", vary: 0.5 }, colors: BELCH, lit: true },
];

// ---------------------------------------------------------------- spec -> Bedrock particle JSON
const r3 = (v) => Math.round(v * 1000) / 1000;
const range = ([a, b], rnd) => (a === b ? a : `${r3(a)} + ${rnd} * ${r3(b - a)}`);
const jitter = (v, s) => (s ? `${r3(v)} + math.random(-${r3(s)}, ${r3(s)})` : v);
const spriteW = (spec) => (spec.flipbook ? FLIPBOOKS[spec.flipbook].size[0] : SPRITES[spec.sprite][2]);

function sizeExpr(spec) {
    const base = r3((spriteW(spec) / 32) * spec.size.px);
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
    const dir = sh.dir === undefined ? undefined : sh.dir === "outwards" ? "outwards" : [jitter(sh.dir[0], sh.spread), sh.dir[1], jitter(sh.dir[2], sh.spread)];
    const common = { offset: sh.offset ?? [0, 0, 0], ...(dir === undefined ? {} : { direction: dir }) };
    if (sh.kind === "point") c["minecraft:emitter_shape_point"] = common;
    if (sh.kind === "sphere") c["minecraft:emitter_shape_sphere"] = { ...common, radius: sh.radius, surface_only: false };
    c["minecraft:particle_lifetime_expression"] = { max_lifetime: range(spec.life, "v.particle_random_1") };
    if (spec.spiral) {
        // in the emitter's x/y plane (the portal face), winding in to the centre over the particle's life
        const s = spec.spiral;
        const ang = `(v.particle_random_3 * 360 + v.particle_age * ${s.speed})`;
        const rad = `(${range(s.r, "v.particle_random_2")}) * (1 - v.particle_age / v.particle_lifetime)`;
        c["minecraft:particle_initial_speed"] = 0;
        c["minecraft:particle_motion_parametric"] = { relative_position: [`math.cos(${ang}) * ${rad}`, `math.sin(${ang}) * ${rad}`, 0] };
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
    c["minecraft:particle_appearance_billboard"] = { size: [size, size], facing_camera_mode: "lookat_xyz", uv };
    c["minecraft:particle_appearance_tinting"] = { color: { interpolant: "v.particle_age / v.particle_lifetime", gradient: Object.fromEntries(spec.colors.map(([t, hex]) => [t.toFixed(2), hex])) } };
    if (spec.lit) c["minecraft:particle_appearance_lighting"] = {};
    return {
        format_version: "1.10.0",
        particle_effect: { description: { identifier: fxId(spec.id), basic_render_parameters: { material: "particles_blend", texture: FX_TEX.path } }, components: c },
    };
}

// ---------------------------------------------------------------- the sprite sheet (white, tinted per effect)
export function drawFxTexture() {
    const img = blank(FX_TEX.w, FX_TEX.h);
    const put = (x, y, v, a = 255) => img.px.set([v, v, v, a], (y * img.w + x) * 4);
    const sprite = (x0, y0, rows) => rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && put(x0 + x, y0 + y, ch === "W" ? 255 : ch === "L" ? 214 : 168)));
    sprite(0, 0, ["WW", "WL"]);
    sprite(3, 0, [".L.", "LWL", ".L."]);
    sprite(7, 0, [".LL.", "LWWL", "LWWM", ".LM."]);
    sprite(12, 0, ["..L..", "..W..", "LWWWL", "..W..", "..L.."]);
    sprite(18, 0, ["M..L..M", ".L.W.L.", "..WWW..", "LWWWWWL", "..WWW..", ".L.W.L.", "M..L..M"]);
    // smoke puffs: 8 frames from a tight knot to a loose ragged cloud, lit from the top left
    for (let f = 0; f < 8; f++) {
        const r = 1.7 + f * 0.33;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const dx = x - 3.5;
                const dy = y - 3.5;
                const d = Math.hypot(dx, dy * 1.1);
                const edge = d > r - 0.9;
                if (d > r || (edge && (x + y + f) % 2 === 0) || (f >= 5 && (x * 3 + y * 5 + f) % 7 === 0)) continue;
                put(f * 8 + x, 8 + y, dx + dy < -1.5 ? 255 : dx + dy > 1.5 ? 168 : 214, f >= 6 && edge ? 150 : 255);
            }
        }
    }
    return img;
}

export function writeFx(root) {
    const out = [];
    mkdirSync(path.join(root, "RP/particles/boss_gates"), { recursive: true });
    for (const spec of FX) {
        const rel = `RP/particles/boss_gates/colossus_${spec.id}.json`;
        writeFileSync(path.join(root, rel), JSON.stringify(particleJson(spec), null, "\t") + "\n");
        out.push(rel);
    }
    const tex = `RP/${FX_TEX.path}.png`;
    mkdirSync(path.dirname(path.join(root, tex)), { recursive: true });
    writeFileSync(path.join(root, tex), encodePNG(drawFxTexture()));
    out.push(tex);
    return out;
}

// ---------------------------------------------------------------- preview replay (same numbers)
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function hashStr(str) {
    let h = 2166136261;
    for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
}
const U = 16; // renderer units per block (the model scale is already in the locator positions)
const hexRGBA = (h) => [3, 5, 7, 1].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
function gradient(stops, t) {
    let i = 0;
    while (i < stops.length - 2 && stops[i + 1][0] < t) i++;
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    const k = Math.max(0, Math.min(1, (t - t0) / Math.max(1e-6, t1 - t0)));
    const a = hexRGBA(c0);
    const b = hexRGBA(c1);
    return a.map((v, j) => v + (b[j] - v) * k);
}
const lerp = ([a, b], r) => a + (b - a) * r;
const norm = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
};
const curve = (mode, k) => ({ shrink: 1 - k ** 3, pop: Math.sin(Math.PI * k), grow: 0.55 + 0.75 * k, const: 1 })[mode];

/** Live particles of effect `id` whose emitter fired `t` s ago at renderer point `at` (units, the portal plane is x/y). */
export function simulate(id, at, t, { seed = 1, groundY = 0, tex } = {}) {
    const spec = FX.find((s) => s.id === id);
    const rnd = rng(hashStr(`${id}:${seed}`));
    const births = [];
    if (spec.rate.instant) for (let i = 0; i < spec.rate.instant; i++) births.push(0);
    else for (let k = 0; k / spec.rate.steady < Math.min(spec.active, t); k++) births.push(k / spec.rate.steady);
    const out = [];
    for (const born of births) {
        const [r1, r2, r3v, r4] = [rnd(), rnd(), rnd(), rnd()];
        const sh = spec.shape;
        let pos = [0, 0, 0];
        if (sh.kind === "sphere") pos = norm([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]).map((x) => x * sh.radius * Math.cbrt(rnd()));
        let dir = [0, 0, 0];
        if (sh.dir === "outwards") dir = norm(pos);
        else if (sh.dir) dir = norm([sh.dir[0] + (rnd() * 2 - 1) * (sh.spread ?? 0), sh.dir[1], sh.dir[2] + (rnd() * 2 - 1) * (sh.spread ?? 0)]);
        const life = lerp(spec.life, r1);
        const age = t - born;
        if (age < 0 || age > life) continue;
        let p;
        if (spec.spiral) {
            const a = ((r3v * 360 + age * spec.spiral.speed) * Math.PI) / 180;
            const rad = lerp(spec.spiral.r, r2) * (1 - age / life);
            p = [Math.cos(a) * rad, Math.sin(a) * rad, 0];
        } else {
            const v0 = dir.map((x) => x * lerp(spec.speed, r2));
            const k = spec.drag;
            p = v0.map((v, i) => {
                const acc = spec.accel[i];
                if (!k) return v * age + 0.5 * acc * age * age;
                return (acc / k) * age + ((v - acc / k) * (1 - Math.exp(-k * age))) / k;
            });
            p = p.map((x, i) => x + pos[i]);
        }
        const world = [at[0] + p[0] * U, at[1] + p[1] * U, at[2] + p[2] * U];
        if (spec.collide) world[1] = Math.max(world[1], groundY + 0.5);
        const kf = age / life;
        const vary = spec.size.vary ? 1 - spec.size.vary / 2 + r4 * spec.size.vary : 1;
        const half = (spriteW(spec) / 32) * spec.size.px * vary * curve(spec.size.mode, kf) * U;
        let uv;
        if (spec.flipbook) {
            const f = FLIPBOOKS[spec.flipbook];
            const fr = Math.min(f.frames - 1, Math.floor(kf * f.frames));
            uv = [f.base[0] + f.step[0] * fr, f.base[1] + f.step[1] * fr, f.size[0], f.size[1]];
        } else uv = SPRITES[spec.sprite];
        out.push({ p: world, half, uv, tint: gradient(spec.colors, kf), tex, lit: !!spec.lit });
    }
    return out;
}

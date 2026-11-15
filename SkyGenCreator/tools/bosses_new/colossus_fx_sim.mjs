// tools/bosses_new/colossus_fx_sim.mjs - preview particles for render_colossus.mjs: replays the Colossus's own
// particle effects (colossus_fx.mjs specs, the same numbers the RP/particles files are written from) at the locators
// the animation timelines name, so the preview shows where embers, smoke, motes and shockwaves really come out.
// Deterministic (seeded); positions follow the closed form of Bedrock's linear drag: v' = a - k v.
import { FLIPBOOKS, FX, SPRITES, fxId, ringRadius } from "./colossus_fx.mjs";
import { hash, rng } from "./colossus_paint.mjs";
import { locatorPos } from "./colossus_render_lib.mjs";

const U = 16; // model units per block
const hexRGBA = (h) => [3, 5, 7, 1].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); // "#AARRGGBB" -> [r, g, b, a]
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
const sizeCurve = (mode, k) => ({ shrink: 1 - k ** 3, pop: Math.sin(Math.PI * k), grow: 0.55 + 0.75 * k, const: 1 })[mode];

/**
 * The live particles of effect `id` (short spec id) whose emitter fired `t` seconds ago at model point `at`
 * (Blockbench space, model units). `groundY` (model units) stops colliding particles at the floor. `aim` is the
 * direction a script hands a dir "aim" effect (v.aim), in Blockbench space.
 */
export function simulate(id, at, t, { seed = 1, groundY = 0, tex, aim = [0, 0, -1] } = {}) {
    const spec = FX.find((s) => s.id === id);
    if (!spec) throw new Error(`no colossus effect ${id}`);
    const rnd = rng(hash(`${id}:${seed}`));
    const births = [];
    if (spec.rate.instant) for (let i = 0; i < spec.rate.instant; i++) births.push(0);
    else for (let k = 0; k / spec.rate.steady < Math.min(spec.active, t); k++) births.push(k / spec.rate.steady);
    const out = [];
    for (const born of births) {
        const [r1, r2, r3, r4] = [rnd(), rnd(), rnd(), rnd()];
        const sh = spec.shape;
        // spawn point and direction on the emitter shape
        let pos = [0, 0, 0];
        const ang = rnd() * Math.PI * 2;
        if (sh.kind === "sphere") {
            const d = norm([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
            pos = d.map((x) => x * sh.radius * (sh.surface ? 1 : Math.cbrt(rnd())));
        } else if (sh.kind === "disc") pos = [Math.cos(ang) * sh.radius * (sh.surface ? 1 : Math.sqrt(rnd())), 0, Math.sin(ang) * sh.radius * (sh.surface ? 1 : Math.sqrt(rnd()))];
        else if (sh.kind === "box") pos = sh.half.map((hh) => (rnd() * 2 - 1) * hh);
        const off = sh.offset ?? [0, 0, 0];
        let dir = [0, 0, 0];
        if (sh.dir === "outwards") dir = norm(sh.kind === "disc" ? [pos[0], 0, pos[2]] : pos);
        else if (sh.dir === "aim") dir = norm(norm(aim).map((v) => v + (rnd() * 2 - 1) * (sh.spread ?? 0)));
        else if (sh.dir) dir = norm([sh.dir[0] + (rnd() * 2 - 1) * (sh.spread ?? 0), sh.dir[1], sh.dir[2] + (rnd() * 2 - 1) * (sh.spread ?? 0)]);
        const life = lerp(spec.life, r1);
        const age = t - born;
        if (age < 0 || age > life) continue;
        let p;
        if (spec.ring) {
            const a = r4 * Math.PI * 2;
            const R = ringRadius(age / life);
            p = [Math.cos(a) * R + off[0], Math.sin((Math.PI * age) / life) * 0.3 + off[1], Math.sin(a) * R + off[2]];
        } else if (spec.orbit) {
            const o = spec.orbit;
            const a = ((r4 * 360 + age * o.speed) * Math.PI) / 180;
            const rad = lerp(o.r, r2);
            p = [Math.cos(a) * rad, lerp(o.h, r1) + Math.sin(((age * 150 + r2 * 360) * Math.PI) / 180) * o.bob, Math.sin(a) * rad];
        } else {
            const v0 = dir.map((x) => x * lerp(spec.speed, r2));
            const k = spec.drag;
            p = v0.map((v, i) => {
                const a = spec.accel[i];
                if (!k) return v * age + 0.5 * a * age * age;
                return (a / k) * age + ((v - a / k) * (1 - Math.exp(-k * age))) / k;
            });
            p = p.map((x, i) => x + pos[i] + off[i]);
        }
        const world = [at[0] + p[0] * U, at[1] + p[1] * U, at[2] + p[2] * U];
        if (spec.collide) world[1] = Math.max(world[1], groundY + 0.5);
        const kf = age / life;
        const [, , w] = spec.flipbook ? [0, 0, FLIPBOOKS[spec.flipbook].size[0]] : SPRITES[spec.sprite];
        const vary = spec.size.vary ? 1 - spec.size.vary / 2 + r4 * spec.size.vary : 1;
        const half = spec.size.sim ? spec.size.sim(kf) * U : (w / 32) * spec.size.px * vary * sizeCurve(spec.size.mode, kf) * U;
        let uv;
        if (spec.flipbook) {
            const f = FLIPBOOKS[spec.flipbook];
            const fr = Math.min(f.frames - 1, Math.floor(kf * f.frames));
            uv = [f.base[0] + f.step[0] * fr, f.base[1] + f.step[1] * fr, f.size[0], f.size[1]];
        } else uv = SPRITES[spec.sprite];
        const tint = spec.palette ? [...spec.palette[r3 < 0.34 ? 0 : r3 < 0.67 ? 1 : 2], 1] : gradient(spec.colors, kf);
        out.push({ p: world, half, uv, tint, tex, lit: !!spec.lit, flat: !!spec.flat });
    }
    return out;
}

/**
 * Every Colossus particle alive in a preview pose: `list` is the posed animation list ([{ anim, t }]); each timeline
 * event of the current loop (and the previous one, for long-lived particles) that names one of our own effects in
 * `effects` (the client entity's particle_effects map) is replayed at its locator. `spawned` adds effects a script
 * spawns: [{ id (short spec id), locator, offset? (world model units), since (seconds ago), aim? }].
 */
export function fxSprites({ g, pose, root, list, effects, tex, groundY = 0, spawned = [] }) {
    const out = [];
    for (const [i, s] of spawned.entries()) {
        const loc = locatorPos(g, s.locator, pose, root);
        if (!loc) throw new Error(`spawned ${s.id}: locator ${s.locator} not in the geometry`);
        const at = loc.map((v, k) => v + (s.offset?.[k] ?? 0));
        out.push(...simulate(s.id, at, s.since, { seed: hash(`spawned:${s.id}:${i}`), groundY, tex, aim: s.aim }));
    }
    const ours = new Map(FX.map((s) => [fxId(s.id), s.id]));
    for (const { anim, t } of list) {
        if (!anim?.particle_effects) continue;
        const len = anim.animation_length ?? 0;
        // a looping timeline fired in this cycle and (once it has looped) the previous one
        const cycles = anim.loop && len ? (t >= len ? [t % len, (t % len) + len] : [t]) : [Math.min(t, len || t)];
        for (const [time, events] of Object.entries(anim.particle_effects)) {
            for (const [ci, c] of cycles.entries()) {
                const since = c - Number(time);
                if (since < 0) continue;
                for (const e of [events].flat()) {
                    const id = ours.get(effects?.[e.effect]);
                    if (!id) continue;
                    const at = e.locator ? locatorPos(g, e.locator, pose, root) : [0, 0, 0];
                    if (!at) throw new Error(`effect ${e.effect}: locator ${e.locator} not in the geometry`);
                    out.push(...simulate(id, at, since, { seed: hash(`${time}:${e.effect}:${e.locator}:${ci}`), groundY, tex }));
                }
            }
        }
    }
    return out;
}

// tools/boss_gates/ender_warlord_fxsim.mjs - steps the particle JSON subset ender_warlord_fx.mjs writes, for the
// previews (render_ender_warlord.mjs): steady / instant rates, point / sphere / disc (any plane normal) / box
// shapes, inwards / outwards / vector directions, Molang lifetime, speed, size and colour, dynamic motion and
// flipbooks. Output feeds tools/bosses_new/wraith_fxsim.mjs particleOverlay (camera-facing sprites, depth-tested).
import { rng } from "../bosses_new/wraith_lib.mjs";

const DT = 1 / 30;
function compile(expr) {
    if (typeof expr === "number") return function () { return expr; };
    const src = String(expr)
        .replace(/math\.sin\(/g, "SIN(")
        .replace(/math\.cos\(/g, "COS(")
        .replace(/math\.(abs|min|max|pow|sqrt|floor)\(/g, "Math.$1(")
        .replace(/v(ariable)?\.particle_age/g, "E.age")
        .replace(/v(ariable)?\.particle_lifetime/g, "E.life")
        .replace(/v(ariable)?\.particle_random_([1-4])/g, "E.r$2");
    const fn = new Function("E", "SIN", "COS", `return (${src});`);
    const sin = function (d) { return Math.sin((d * Math.PI) / 180); };
    const cos = function (d) { return Math.cos((d * Math.PI) / 180); };
    return function (E) { return fn(E, sin, cos); };
}
function vec(arr) {
    const f = arr.map(compile);
    return function (E) { return f.map(function (g) { return g(E); }); };
}
function hex(s) {
    const n = parseInt(s.slice(1), 16);
    return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255, (n >>> 24) & 255].map(function (v) { return v / 255; });
}
function colourOf(tint) {
    if (!tint) return function () { return [1, 1, 1, 1]; };
    if (Array.isArray(tint.color)) return vec(tint.color);
    const stops = Object.entries(tint.color.gradient).map(function ([k, v]) { return [Number(k), hex(v)]; }).sort(function (a, b) { return a[0] - b[0]; });
    const at = compile(tint.color.interpolant);
    return function (E) {
        const t = at(E);
        if (t <= stops[0][0]) return stops[0][1];
        for (let i = 1; i < stops.length; i++) {
            if (t <= stops[i][0]) {
                const f = (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
                return stops[i][1].map(function (v, j) { return stops[i - 1][1][j] + (v - stops[i - 1][1][j]) * f; });
            }
        }
        return stops[stops.length - 1][1];
    };
}
const norm = function (v) {
    const l = Math.hypot(...v) || 1;
    return v.map(function (x) { return x / l; });
};
/** Two unit vectors spanning the plane with normal n. */
function basis(n) {
    const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm([a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]]);
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    return [u, v];
}

/** Simulates one effect for `seconds`; returns { material, particles: [{ pos (blocks), size, uv, colour }] }. */
export function simulate(def, seconds, seed = 1) {
    const c = def.particle_effect.components;
    const material = def.particle_effect.description.basic_render_parameters.material;
    const R = rng(seed);
    const life = compile(c["minecraft:particle_lifetime_expression"]?.max_lifetime ?? 1);
    const speed = compile(c["minecraft:particle_initial_speed"] ?? 0);
    const dyn = c["minecraft:particle_motion_dynamic"];
    const acc = dyn?.linear_acceleration ?? [0, 0, 0];
    const drag = dyn?.linear_drag_coefficient ?? 0;
    const bb = c["minecraft:particle_appearance_billboard"];
    const sizeF = compile(bb.size[0]);
    const colour = colourOf(c["minecraft:particle_appearance_tinting"]);
    const steady = c["minecraft:emitter_rate_steady"];
    const instant = c["minecraft:emitter_rate_instant"];
    const sphere = c["minecraft:emitter_shape_sphere"];
    const disc = c["minecraft:emitter_shape_disc"];
    const box = c["minecraft:emitter_shape_box"];
    const shape = sphere ?? disc ?? box;
    function spawn() {
        const E = { r1: R(), r2: R(), r3: R(), r4: R(), age: 0 };
        E.life = life(E);
        let pos = [0, 0, 0];
        let out = [0, 1, 0];
        if (sphere) {
            const d = norm([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]);
            const r = sphere.surface_only ? sphere.radius : sphere.radius * Math.cbrt(R());
            pos = d.map(function (v) { return v * r; });
            out = d;
        } else if (disc) {
            const pn = disc.plane_normal ?? "y";
            const n = Array.isArray(pn) ? norm(pn) : { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[pn];
            const [u, v] = basis(n);
            const a = R() * Math.PI * 2;
            const r = disc.surface_only ? disc.radius : disc.radius * Math.sqrt(R());
            out = [0, 1, 2].map(function (k) { return Math.cos(a) * u[k] + Math.sin(a) * v[k]; });
            pos = out.map(function (x) { return x * r; });
        } else if (box) {
            const hd = box.half_dimensions;
            pos = hd.map(function (h) { return (R() * 2 - 1) * h; });
            out = norm(pos);
        }
        let dir = out;
        if (shape?.direction === "inwards") dir = out.map(function (v) { return -v; });
        else if (Array.isArray(shape?.direction)) dir = norm(shape.direction);
        const s = speed(E);
        E.pos = pos;
        E.vel = dir.map(function (v) { return v * s; });
        return E;
    }
    const live = [];
    const total = steady ? Math.max(seconds, 4) : seconds;
    let owed = 0;
    if (instant) for (let i = 0; i < instant.num_particles; i++) live.push(spawn());
    for (let t = 0; t < total; t += DT) {
        if (steady) {
            owed += steady.spawn_rate * DT;
            while (1 <= owed) {
                owed -= 1;
                if (live.length < steady.max_particles) live.push(spawn());
            }
        }
        for (let i = live.length - 1; 0 <= i; i--) {
            const p = live[i];
            p.age += DT;
            if (p.life <= p.age) {
                live.splice(i, 1);
                continue;
            }
            for (let k = 0; k < 3; k++) {
                p.vel[k] += (acc[k] - drag * p.vel[k]) * DT;
                p.pos[k] += p.vel[k] * DT;
            }
        }
    }
    return {
        material,
        particles: live.map(function (p) {
            const f = bb.uv.flipbook;
            let frame = f.stretch_to_lifetime ? Math.floor((p.age / p.life) * f.max_frame) : Math.floor(p.age * f.frames_per_second);
            frame = f.loop ? frame % f.max_frame : Math.min(frame, f.max_frame - 1);
            const uv = [f.base_UV[0] + f.step_UV[0] * frame, f.base_UV[1] + f.step_UV[1] * frame, ...f.size_UV];
            return { pos: p.pos, size: sizeF(p), uv, colour: colour(p) };
        }),
    };
}

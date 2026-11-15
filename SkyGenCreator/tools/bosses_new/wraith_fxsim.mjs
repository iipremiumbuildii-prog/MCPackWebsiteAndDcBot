// tools/bosses_new/wraith_fxsim.mjs - a small simulator for the particle JSON subset wraith_fx.mjs writes, so
// render_wraith.mjs can draw the effects over the model. It reads the SAME definitions (emitter rate / lifetime /
// shape, initial speed, dynamic + parametric motion, billboard size, flipbook or Molang uv, colour gradient or
// expressions) and steps them at 30 fps; `overlay` draws the result as camera-facing sprites with depth test
// against the rendered model (additive, blended or alpha-tested like the Bedrock materials).
import { rng } from "./wraith_lib.mjs";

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
function norm(v) {
    const l = Math.hypot(...v) || 1;
    return v.map(function (x) { return x / l; });
}

/**
 * Simulates one effect for `seconds` (instant emitters: `seconds` after their burst) and returns the live
 * particles: { pos: [x, y, z] in blocks relative to the emitter, size (half extent, blocks), uv: [u, v, w, h],
 * colour: [r, g, b, a] 0..1 }, plus the effect's material.
 */
export function simulate(def, seconds, seed = 1) {
    const c = def.particle_effect.components;
    const material = def.particle_effect.description.basic_render_parameters.material;
    const R = rng(seed);
    const life = compile(c["minecraft:particle_lifetime_expression"]?.max_lifetime ?? 1);
    const speed = compile(c["minecraft:particle_initial_speed"] ?? 0);
    const dyn = c["minecraft:particle_motion_dynamic"];
    const acc = dyn?.linear_acceleration ?? [0, 0, 0];
    const drag = dyn?.linear_drag_coefficient ?? 0;
    const para = c["minecraft:particle_motion_parametric"]?.relative_position;
    const paraF = para ? vec(para) : null;
    const bb = c["minecraft:particle_appearance_billboard"];
    const sizeF = compile(bb.size[0]);
    const uvDef = bb.uv;
    const uvF = uvDef.uv ? vec(uvDef.uv) : null;
    const colour = colourOf(c["minecraft:particle_appearance_tinting"]);
    const steady = c["minecraft:emitter_rate_steady"];
    const instant = c["minecraft:emitter_rate_instant"];
    const sphere = c["minecraft:emitter_shape_sphere"];
    const disc = c["minecraft:emitter_shape_disc"];
    function spawn() {
        const E = { r1: R(), r2: R(), r3: R(), r4: R(), age: 0 };
        E.life = life(E);
        let pos = [0, 0, 0];
        let out = [0, 1, 0];
        const shape = sphere ?? disc;
        if (sphere) {
            const d = norm([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]);
            const r = sphere.surface_only ? sphere.radius : sphere.radius * Math.cbrt(R());
            pos = d.map(function (v) { return v * r; });
            out = d;
        } else if (disc) {
            const a = R() * Math.PI * 2;
            const r = disc.surface_only ? disc.radius : disc.radius * Math.sqrt(R());
            pos = [Math.cos(a) * r, 0, Math.sin(a) * r];
            out = [Math.cos(a), 0, Math.sin(a)];
        }
        let dir = out;
        if (shape?.direction === "inwards") dir = out.map(function (v) { return -v; });
        else if (Array.isArray(shape?.direction)) dir = norm(shape.direction);
        const s = speed(E);
        E.pos = pos;
        E.vel = dir.map(function (v) { return v * s; });
        E.origin = pos;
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
            const pos = paraF ? paraF(p) : p.pos;
            let uv;
            if (uvF) uv = [...uvF(p), ...uvDef.uv_size];
            else {
                const f = uvDef.flipbook;
                let frame = f.stretch_to_lifetime ? Math.floor((p.age / p.life) * f.max_frame) : Math.floor(p.age * f.frames_per_second);
                frame = f.loop ? frame % f.max_frame : Math.min(frame, f.max_frame - 1);
                uv = [f.base_UV[0] + f.step_UV[0] * frame, f.base_UV[1] + f.step_UV[1] * frame, ...f.size_UV];
            }
            return { pos, size: sizeF(p), uv, colour: colour(p) };
        }),
    };
}

/**
 * An overlay for wraith_raster.renderPanel: draws simulated particles emitted at `origin` (Bedrock model px).
 * `list`: [{ sim (from simulate), origin }]. Sprites face the camera; `sheet` is the decoded fx texture.
 */
export function particleOverlay(list, sheet) {
    return function ({ img, zbuf, toScreen, w, h, scale }) {
        for (const { sim, origin } of list) {
            for (const p of sim.particles) {
                // particle offsets are in blocks; model px = blocks * 16 (particles ignore the entity's scale)
                const at = [origin[0] + p.pos[0] * 16, origin[1] + p.pos[1] * 16, origin[2] + p.pos[2] * 16];
                const [sx, sy, sz] = toScreen(at);
                const half = p.size * 16 * scale;
                const [u0, v0, uw, vh] = p.uv;
                const x0 = Math.round(sx - half);
                const y0 = Math.round(sy - half);
                const n = Math.max(1, Math.round(half * 2));
                for (let j = 0; j < n; j++) {
                    for (let i = 0; i < n; i++) {
                        const x = x0 + i;
                        const y = y0 + j;
                        if (x < 0 || y < 0 || w <= x || h <= y) continue;
                        if (zbuf[y * w + x] <= sz) continue;
                        const tu = Math.floor(u0 + (i / n) * uw);
                        const tv = Math.floor(v0 + (j / n) * vh);
                        const o = (tv * sheet.w + tu) * 4;
                        const ta = sheet.px[o + 3] / 255;
                        if (ta === 0) continue;
                        const a = ta * p.colour[3];
                        const src = [0, 1, 2].map(function (k) { return sheet.px[o + k] * p.colour[k]; });
                        const d = (y * w + x) * 4;
                        if (sim.material === "particles_alpha") {
                            if (a < 0.5) continue;
                            img.px.set(src.map(Math.round), d);
                        } else if (sim.material === "particles_add") {
                            for (let k = 0; k < 3; k++) img.px[d + k] = Math.min(255, Math.round(img.px[d + k] + src[k] * a));
                        } else {
                            for (let k = 0; k < 3; k++) img.px[d + k] = Math.round(img.px[d + k] * (1 - a) + src[k] * a);
                        }
                    }
                }
            }
        }
    };
}

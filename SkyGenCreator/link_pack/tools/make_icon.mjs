#!/usr/bin/env node
// Draws link_pack/pack_icon.png (128x128): two interlocked chain links on a Discord-blurple tile.
// Signed-distance shapes, 4x4 supersampled. Usage: node link_pack/tools/make_icon.mjs
import { writeFileSync } from "node:fs";
import { encodePNG } from "../../tools/img.mjs";

const N = 128;
const SS = 4;
const c = { x: 64, y: 64 };
const u = { x: Math.SQRT1_2, y: -Math.SQRT1_2 }; // link axis: bottom-left -> top-right
const v = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
const OFFSET = 17;
const HALF = 13;
const R = 15;
const T = 9;
const OUTLINE = 3;

const dot = (a, b) => a.x * b.x + a.y * b.y;
function capsuleDist(p, center) {
    const d = { x: p.x - center.x, y: p.y - center.y };
    const along = Math.max(-HALF, Math.min(HALF, dot(d, u)));
    const q = { x: d.x - along * u.x, y: d.y - along * u.y };
    return Math.hypot(q.x, q.y);
}
const ring = (p, center, thick) => Math.abs(capsuleDist(p, center) - R) <= thick / 2;
const A = { x: c.x - OFFSET * u.x, y: c.y - OFFSET * u.y };
const B = { x: c.x + OFFSET * u.x, y: c.y + OFFSET * u.y };

function inTile(p) {
    const r = 22;
    const qx = Math.max(Math.abs(p.x - 64) - (64 - r), 0);
    const qy = Math.max(Math.abs(p.y - 64) - (64 - r), 0);
    return Math.hypot(qx, qy) <= r;
}

// Colour of one sample point (premultiplied-free RGBA, alpha 0 outside the tile).
function sample(p) {
    if (!inTile(p)) return [0, 0, 0, 0];
    const t = p.y / N;
    let col = [109 - 38 * t, 120 - 38 * t, 247 - 51 * t, 255]; // #6D78F7 -> #4752C4
    // A sits on top on one side of the axis, B on the other: the links look interlocked.
    const aOnTop = dot({ x: p.x - c.x, y: p.y - c.y }, v) > 0;
    const order = aOnTop ? [B, A] : [A, B];
    for (const link of order) {
        if (ring(p, link, T + OUTLINE * 2)) col = [38, 42, 110, 255];
        if (ring(p, link, T)) col = link === A ? [255, 255, 255, 255] : [235, 238, 255, 255];
    }
    return col;
}

const px = new Uint8Array(N * N * 4);
for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
        const acc = [0, 0, 0, 0];
        for (let sy = 0; sy < SS; sy++) {
            for (let sx = 0; sx < SS; sx++) {
                const s = sample({ x: x + (sx + 0.5) / SS, y: y + (sy + 0.5) / SS });
                acc[0] += s[0] * s[3];
                acc[1] += s[1] * s[3];
                acc[2] += s[2] * s[3];
                acc[3] += s[3];
            }
        }
        const o = (y * N + x) * 4;
        const a = acc[3] / (SS * SS);
        px[o] = acc[3] ? Math.round(acc[0] / acc[3]) : 0;
        px[o + 1] = acc[3] ? Math.round(acc[1] / acc[3]) : 0;
        px[o + 2] = acc[3] ? Math.round(acc[2] / acc[3]) : 0;
        px[o + 3] = Math.round(a);
    }
}
const out = new URL("../pack_icon.png", import.meta.url);
writeFileSync(out, encodePNG({ w: N, h: N, px }));
console.log(`wrote ${out.pathname}`);

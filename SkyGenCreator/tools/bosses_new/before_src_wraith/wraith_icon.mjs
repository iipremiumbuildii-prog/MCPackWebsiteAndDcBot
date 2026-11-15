// tools/bosses_new/wraith_icon.mjs - the 32x32 icon of the Summon Hollow Wraith item: her hooded, masked head
// under the crown of obsidian crystals, cyan eyes and tear, on a tattered, silver-trimmed mantle.
// A plain item texture: every drawn pixel is opaque (no emissive alpha code here).
import { P, rng, hash, blankImg, put, ramp } from "./wraith_lib.mjs";

const N = 32;
const CLOTH = [P.k0, P.v0, P.v1, P.v2, P.v3, P.v4];

export function drawIcon() {
    const img = blankImg(N, N);
    const body = new Uint8Array(N * N);
    const light = [];
    function plot(x, y, c) {
        if (x < 0 || y < 0 || N <= x || N <= y) return;
        put(img, x, y, c);
        body[y * N + x] = 1;
    }
    function lamp(x, y, c) {
        light.push([x, y, c]);
    }
    const R = rng(hash("icon"));

    // ---- crown crystals (behind the hood): [centre x, top y, bottom y, lean]
    const crystals = [[16, 1, 9, 0], [11, 3, 9, -1], [21, 3, 9, 1], [6, 7, 12, -1], [26, 7, 12, 1]];
    for (const [cx, top, bottom, lean] of crystals) {
        for (let y = top; y <= bottom; y++) {
            const t = (y - top) / Math.max(1, bottom - top);
            const shift = Math.round(lean * (1 - t) * 1.5);
            const half = t < 0.25 ? 0 : 1;
            for (let dx = -half; dx <= half; dx++) {
                const c = dx < 0 ? P.x3 : dx === 0 ? P.x2 : P.x1;
                plot(cx + dx + shift, y, c);
            }
            if (y === top) lamp(cx + shift, y, P.c3);
            else if (y === top + 1) lamp(cx + shift, y, P.c2);
        }
    }
    // ---- the halo ring behind the hood
    for (let x = 3; x <= 28; x++) {
        const dy = Math.sqrt(Math.max(0, 1 - Math.pow((x - 15.5) / 12.5, 2))) * 2.2;
        for (const y of [Math.round(10 - dy), Math.round(10 + dy * 0.6)]) {
            if (x < 10 || 21 < x) lamp(x, y, (x % 3 === 0) ? P.g3 : P.g2);
        }
    }
    // ---- mantle (shoulders) with a ragged bottom and a silver trim
    const mantleTop = 24;
    for (let x = 2; x <= 29; x++) {
        const edge = Math.min(x - 2, 29 - x);
        const top = mantleTop + Math.max(0, 3 - edge);
        const len = 31 - Math.floor(R() * 3);
        for (let y = top; y <= len; y++) {
            const lv = 3.0 - (y - top) * 0.35 + (x < 16 ? 0.4 : -0.3) + Math.sin(x * 1.3) * 0.5;
            plot(x, y, y === top ? (x % 2 === 0 ? P.s2 : P.s1) : ramp(CLOTH, lv, x, y));
        }
        if (len === 31 && x % 4 === 1) lamp(x, 31, P.g2);
    }
    // ---- hood: a pointed cowl
    for (let y = 5; y <= 27; y++) {
        const hw = y < 8 ? 1 + (y - 5) * 1.2 : Math.min(10.5, 4.6 + (y - 8) * 0.75);
        for (let x = 0; x < N; x++) {
            const d = x - 15.5;
            if (hw + 0.01 < Math.abs(d)) continue;
            let lv = 3.0 - Math.abs(d) / hw * 0.8 + (d < 0 ? 0.6 : -0.5) + (y - 5) * -0.03;
            if (Math.abs(d) + 1 > hw && d < 0) lv += 0.9; // lit left rim
            if (Math.abs(d) + 1 > hw && 0 < d) lv -= 0.7;
            plot(x, y, ramp(CLOTH, lv, x, y));
        }
    }
    // ---- the opening: deep shadow lined with violet light
    for (let y = 10; y <= 27; y++) {
        for (let x = 0; x < N; x++) {
            const e = Math.pow((x - 15.5) / 6.6, 2) + Math.pow((y - 19) / 8.6, 2);
            if (e < 0.72) plot(x, y, P.k0);
            else if (e < 1) plot(x, y, P.v0);
            if (0.72 <= e && e < 0.95 && y < 24) lamp(x, y, P.g0);
        }
    }
    // ---- the mask
    for (let y = 12; y <= 25; y++) {
        for (let x = 0; x < N; x++) {
            const dy = (y - 18) / (y < 18 ? 6 : 7.2);
            const hw = 4.6 * Math.sqrt(Math.max(0, 1 - dy * dy)) * (y < 21 ? 1 : 1 - (y - 21) * 0.13);
            const d = x - 15.5;
            if (hw < Math.abs(d)) continue;
            let c = d < -2 ? P.m4 : d < 1 ? P.m3 : d < 3 ? P.m2 : P.m1;
            if (y === 25 || hw - 1 < Math.abs(d) && 22 < y) c = P.m1;
            plot(x, y, c);
        }
    }
    // cracks
    for (const [x, y] of [[16, 12], [16, 13], [15, 14], [15, 15], [14, 16], [18, 22], [19, 23]]) plot(x, y, P.m0);
    // eyes: slanted cyan slits, and a glowing tear
    for (const [x, y, c] of [[12, 17, P.c2], [13, 17, P.c3], [14, 18, P.c1], [13, 18, P.c2], [19, 17, P.c2], [18, 17, P.c3], [17, 18, P.c1], [18, 18, P.c2]]) lamp(x, y, c);
    for (const [x, y, c] of [[18, 19, P.c1], [18, 20, P.c1], [19, 21, P.c0]]) lamp(x, y, c);
    // brow shadow over the eyes
    for (const x of [12, 13, 18, 19]) plot(x, 16, P.m2);
    // brooch
    lamp(15, 28, P.c2);
    lamp(16, 28, P.c3);

    // ---- outline everything drawn so far, then lay the light on top unoutlined
    const OUT = [6, 3, 12];
    const isBody = function (x, y) {
        return 0 <= x && 0 <= y && x < N && y < N && body[y * N + x] === 1;
    };
    const edge = [];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            if (!isBody(x, y) && (isBody(x + 1, y) || isBody(x - 1, y) || isBody(x, y + 1) || isBody(x, y - 1))) edge.push([x, y]);
        }
    }
    for (const [x, y] of edge) put(img, x, y, OUT);
    for (const [x, y, c] of light) {
        if (0 <= x && 0 <= y && x < N && y < N) put(img, x, y, c);
    }
    return img;
}

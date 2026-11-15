// tools/bosses_new/wraith_icon.mjs - the 32x32 icon of the Summon Hollow Wraith item: her pointed cowl and pale
// mask with two slanted cyan slits, framed by the Hollow Eclipse (obsidian ring, violet corona, eight spikes), on a
// tattered mantle - the same read as the model.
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

    // ---- the Hollow Eclipse behind the hood: a solid obsidian ring, a violet corona inside, eight even spikes
    const EC = [15.5, 13.5];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const dx = x - EC[0];
            const dy = y - EC[1];
            const r = Math.hypot(dx, dy);
            const ang = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
            const off = Math.abs((ang / (2 * Math.PI)) * 8 - Math.round((ang / (2 * Math.PI)) * 8));
            if (9.4 <= r && r < 10.6) lamp(x, y, r < 10 ? P.g2 : P.g3);
            else if (10.6 <= r && r < 12.6) plot(x, y, dx + dy < -3 ? P.x3 : P.x1);
            else if (12.6 <= r && r < 15.6 && off < 0.16 * (15.6 - r) / 3 + 0.03) {
                if (r > 14.6) lamp(x, y, P.g3);
                else plot(x, y, dx + dy < 0 ? P.x3 : P.x0);
            }
        }
    }
    // ---- mantle (shoulders) with a ragged bottom, a dark top edge (no trim stripe)
    const mantleTop = 24;
    for (let x = 2; x <= 29; x++) {
        const edge = Math.min(x - 2, 29 - x);
        const top = mantleTop + Math.max(0, 3 - edge);
        const len = 31 - Math.floor(R() * 3);
        for (let y = top; y <= len; y++) {
            const lv = 3.0 - (y - top) * 0.35 + (x < 16 ? 0.4 : -0.3) + Math.sin(x * 1.3) * 0.5;
            plot(x, y, y === top ? P.v3 : ramp(CLOTH, lv, x, y));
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
    // one thin crack down the right cheek
    for (const [x, y] of [[19, 19], [19, 20], [20, 21], [20, 22]]) plot(x, y, P.m0);
    // eyes: two narrow cyan slits slanting down toward the nose (the only cyan on her, with the heart)
    for (const [x, y, c] of [[11, 16, P.c1], [12, 16, P.c2], [13, 17, P.c3], [14, 17, P.c2], [20, 16, P.c1], [19, 16, P.c2], [18, 17, P.c3], [17, 17, P.c2]]) lamp(x, y, c);
    // brow shadow over the eyes
    for (const x of [11, 12, 13, 18, 19, 20]) plot(x, 15, P.m2);
    // a violet brooch
    lamp(15, 28, P.g2);
    lamp(16, 28, P.g3);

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

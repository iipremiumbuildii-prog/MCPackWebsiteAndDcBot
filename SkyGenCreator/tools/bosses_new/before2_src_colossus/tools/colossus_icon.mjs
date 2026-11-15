// tools/bosses_new/colossus_icon.mjs - the 32x32 icon of sg:summon_colossus ("Summon Seedstone Colossus"):
// the Colossus's own head, front on - seedstone skull under a heavy iron brow, two white-hot eyes, a molten mouth
// with an underbite and two tusks, thick bronze bull horns that sweep out and curl up to glowing points (the peak of
// the silhouette, like the model) - over its iron pauldrons, with teal seed crystals behind the shoulders. It must
// read as the boss (not a block) even at 16 px: the horns are the shape, the eyes the brightest thing on it.
// Icon texels are always opaque (the emissive alpha trick is for the entity texture only). Used by draw_colossus.mjs.
import { blank } from "../img.mjs";
import { B, C, G, I, S, hash, put, rng } from "./colossus_paint.mjs";

const N = 32;
const OUT = [14, 11, 20];

export function drawIcon() {
    const img = blank(N, N);
    const body = new Uint8Array(N * N);
    const rnd = rng(hash("icon:colossus-head"));
    const set = (x, y, c) => {
        if (x < 0 || y < 0 || x >= N || y >= N) return;
        put(img, x, y, c);
        body[y * N + x] = 1;
    };
    const stone = (x, y, base) => {
        let l = base + (rnd() - 0.5) * 0.9;
        if ((y - 11) % 4 === 0 || (x + (Math.floor((y - 11) / 4) % 2 ? 2 : 0)) % 5 === 0) l -= 1.6; // masonry joints
        set(x, y, S[Math.max(1, Math.min(8, Math.round(l)))]);
    };

    // teal seed crystals erupting behind the shoulders (drawn first: the pauldrons cover their roots)
    const seed = (x, top, base, lean) => {
        for (let y = top; y < base; y++) {
            const dx = Math.round((base - y) * lean);
            const t = (y - top) / Math.max(1, base - top - 1);
            set(x + dx, y, C[y === top ? 7 : t < 0.3 ? 6 : 4]);
            set(x + dx + 1, y, C[y === top ? 6 : t < 0.3 ? 5 : 3]);
        }
    };
    seed(3, 13, 20, -0.25);
    seed(27, 13, 20, 0.25);
    seed(6, 15, 20, -0.15);
    seed(24, 15, 20, 0.15);

    // pauldrons (iron, bronze rim) and the chest between them, with the molten core showing at the bottom
    for (let y = 21; y < 32; y++) for (let x = 9; x < 23; x++) stone(x, y, 4.2 - (y - 21) * 0.12);
    for (const [cx, cy, l] of [[15, 29, 7], [16, 29, 7], [15, 30, 6], [16, 30, 6], [14, 29, 5], [17, 29, 5], [15, 28, 5], [16, 28, 5], [14, 30, 4], [17, 30, 4], [15, 31, 4], [16, 31, 4]]) set(cx, cy, G[l]);
    for (let x = 13; x < 19; x++) set(x, 27, B[4]);
    for (const side of [-1, 1]) {
        // i = 0 is the outer edge: the plate slopes down and rounds off toward it
        for (let i = 0; i < 11; i++) {
            const x = side < 0 ? i : 31 - i;
            const top = 18 + Math.round((10 - i) * 0.4) + (i === 0 ? 1 : 0);
            for (let y = top; y < 28; y++) {
                const r = y - top;
                const shade = r === 0 ? 7 : r === 1 ? 6 : r < 4 ? 5 : r < 6 ? 4 : 3;
                set(x, y, I[i === 0 ? Math.min(shade, 4) : shade]);
            }
            set(x, 28, B[i % 2 ? 3 : 5]); // bronze rim
            if (i > 0) set(x, 29, B[1]);
        }
    }

    // the skull: stone, darker toward the jaw
    for (let y = 9; y < 23; y++) {
        const half = y < 11 ? 5 : y > 19 ? 5 : 6;
        for (let x = 16 - half; x < 16 + half; x++) stone(x, y, 5.6 - (y - 9) * 0.16);
    }
    // the iron brow, one row brighter on top
    for (let x = 8; x < 24; x++) {
        set(x, 12, I[7]);
        set(x, 13, I[5]);
        set(x, 14, I[3]);
    }
    // the eye sockets in the brow's shadow, and the white-hot eyes (slanted: angry)
    for (let x = 10; x < 22; x++) {
        set(x, 15, S[1]);
        set(x, 16, S[1]);
    }
    const eyes = [[10, 15, 5], [11, 15, 7], [12, 15, 6], [11, 16, 5], [12, 16, 7], [13, 16, 6]];
    for (const [x, y, l] of eyes) {
        set(x, y, G[l]);
        set(31 - x, y, G[l]);
    }
    for (const x of [12, 13, 18, 19]) set(x, 17, S[2]);
    // iron cheek plates
    for (let y = 15; y < 21; y++) {
        set(9, y, I[4]);
        set(22, y, I[4]);
        set(10, y, I[5]);
        set(21, y, I[5]);
    }
    // the underbite jaw: a molten mouth, stone teeth, and two pale bronze tusks rising past the upper lip
    for (let x = 12; x < 20; x++) {
        set(x, 19, G[x % 2 ? 4 : 5]);
        set(x, 20, x % 2 ? G[3] : S[6]);
        set(x, 21, S[3]);
    }
    for (const [x, y, s] of [[12, 18, 6], [12, 19, 5], [12, 20, 4]]) {
        set(x, y, B[s]);
        set(31 - x, y, B[s]);
    }

    // thick bronze bull horns: out of the brow, sweeping outward, then curling up to a glowing point
    // [x, y, bronze shade | "g" glow]; lit on top and outside, dark underneath
    const HORN = [
        [8, 11, 5], [8, 12, 4], [7, 11, 5], [7, 12, 3], [6, 10, 5], [6, 11, 3], [5, 10, 5], [5, 11, 2], [4, 9, 5], [4, 10, 3],
        [3, 8, 5], [3, 9, 3], [2, 7, 5], [3, 7, 4], [2, 6, 5], [3, 6, 3], [2, 5, 5], [3, 5, 3], [3, 4, 5], [4, 4, 3],
        [3, 3, 4], [4, 3, "g3"], [4, 2, "g5"],
    ];
    for (const [x, y, s] of HORN) {
        const c = typeof s === "string" ? G[Number(s.slice(1))] : B[s];
        set(x, y, c);
        set(31 - x, y, c);
    }

    // outline
    const isBody = (x, y) => x >= 0 && y >= 0 && x < N && y < N && body[y * N + x] === 1;
    const edge = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!isBody(x, y) && (isBody(x + 1, y) || isBody(x - 1, y) || isBody(x, y + 1) || isBody(x, y - 1))) edge.push([x, y]);
    for (const [x, y] of edge) put(img, x, y, OUT);

    // embers drifting up off the horn points
    for (const [x, y, c] of [[6, 0, G[4]], [26, 1, G[5]], [16, 7, G[3]]]) put(img, x, y, c);
    return img;
}

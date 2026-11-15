// tools/bosses_new/colossus_icon.mjs - the 32x32 icon of sg:summon_colossus ("Summon Seedstone Colossus"):
// the Colossus's own head, front on, like the model - a dark seedstone skull under a heavy V brow of iron, two slit
// eyes burning white at the nose and red at the temples, skull nose holes, a molten mouth of jagged teeth with two
// ivory tusks curling out, charred horns that sweep out and up and hook in to ember points (the peak of the
// silhouette) - over spiked iron pauldrons, with the fanged furnace maw glowing in the chest below. It must read as
// the boss (not a block) even at 16 px: the horns and spikes are the shape, the eyes and the maw the brightest things.
// Icon texels are always opaque (the emissive alpha trick is for the entity texture only). Used by draw_colossus.mjs.
import { blank } from "../img.mjs";
import { B, G, I, K, S, hash, put, rng } from "./colossus_paint.mjs";

const N = 32;
const OUT = [10, 8, 15];

export function drawIcon() {
    const img = blank(N, N);
    const body = new Uint8Array(N * N);
    const rnd = rng(hash("icon:colossus-head"));
    const set = (x, y, c) => {
        if (x < 0 || y < 0 || x >= N || y >= N) return;
        put(img, x, y, c);
        body[y * N + x] = 1;
    };
    // both halves at once: the icon is symmetric
    const pair = (x, y, c) => {
        set(x, y, c);
        set(31 - x, y, c);
    };
    const stone = (x, y, base) => {
        let l = base + (rnd() - 0.5) * 0.9;
        if ((y - 11) % 5 === 0 || (x + (Math.floor((y - 11) / 5) % 2 ? 3 : 0)) % 6 === 0) l -= 1.8; // slab joints
        set(x, y, S[Math.max(1, Math.min(8, Math.round(l)))]);
    };

    // stepped iron spikes rising off the pauldrons (drawn first: the pauldrons cover their roots) - a tall one leaning
    // out, a short one inside it; lit on the left edge, a cold glint on the point
    for (let y = 12; y < 21; y++) {
        const x = 4 - Math.floor((20 - y) / 4);
        pair(x, y, y === 12 ? I[8] : I[7]);
        if (y >= 14) pair(x + 1, y, y === 14 ? I[6] : I[4]);
    }
    for (let y = 16; y < 21; y++) {
        pair(8, y, y === 16 ? I[8] : I[6]);
        if (y >= 17) pair(7, y, I[4]);
    }

    // pauldrons (iron, bronze rim) and the chest between them
    for (let y = 21; y < 32; y++) for (let x = 9; x < 23; x++) stone(x, y, 4 - (y - 21) * 0.14);
    for (let i = 0; i < 11; i++) {
        // i = 0 is the outer edge: the plate slopes down and rounds off toward it
        const top = 18 + Math.round((10 - i) * 0.4) + (i === 0 ? 1 : 0);
        for (let y = top; y < 28; y++) {
            const r = y - top;
            const shade = r === 0 ? 7 : r === 1 ? 5 : r < 4 ? 4 : r < 6 ? 3 : 2;
            pair(i, y, I[i === 0 ? Math.min(shade, 4) : shade]);
        }
        pair(i, 28, B[i % 2 ? 3 : 4]); // bronze rim
        if (i > 0) pair(i, 29, B[1]);
    }

    // the furnace maw in the chest: an angry V of iron over a molten pit, a white-hot heart, two black fangs with
    // red-hot points biting down over it
    for (let x = 11; x < 16; x++) {
        const y = x < 13 ? 24 : x < 15 ? 25 : 26;
        pair(x, y, I[6]);
        pair(x, y + 1, I[3]);
    }
    for (let y = 27; y < 32; y++) {
        for (let x = 13; x < 16; x++) {
            const d = Math.abs(x - 15.5) + Math.abs(y - 29.5);
            pair(x, y, G[d < 1 ? 7 : d < 2 ? 6 : d < 3 ? 4 : 2]);
        }
    }
    pair(14, 26, I[1]);
    pair(14, 27, I[1]);
    pair(14, 28, I[2]);
    pair(14, 29, G[3]);
    pair(13, 31, I[1]);
    pair(13, 30, G[3]);

    // the skull: dark seedstone, darker toward the jaw
    for (let y = 8; y < 23; y++) {
        const half = y < 10 ? 5 : y > 20 ? 5 : 6;
        for (let x = 16 - half; x < 16 + half; x++) stone(x, y, 4.3 - (y - 8) * 0.15);
    }
    // the V brow: high at the temples, dipping to the nose; a cold-lit top edge over a dark underside
    const browTop = (x) => (x < 10 ? 10 : x < 12 ? 11 : x < 14 ? 12 : 13);
    for (let x = 8; x < 16; x++) {
        const y = browTop(x);
        pair(x, y, I[7]);
        pair(x, y + 1, I[3]);
    }
    // black sockets under it and the slit eyes: red at the temple, white-hot at the nose
    const EYE = [3, 5, 6, 7, 7];
    for (let x = 10; x < 15; x++) {
        const y = browTop(x) + 2;
        pair(x, y, G[EYE[x - 10]]);
        pair(x, y + 1, S[0]);
    }
    pair(9, 12, S[0]);
    // the nose: a lit bony bridge and two black holes at its foot
    pair(15, 15, S[5]);
    pair(15, 16, S[4]);
    pair(15, 17, OUT);
    // iron cheek plates
    for (let y = 15; y < 21; y++) {
        pair(9, y, I[3]);
        pair(10, y, I[5]);
    }
    // the mouth: a black lip over jagged teeth (long, short, gap) with the throat's glow between them, a heavy jaw
    for (let x = 11; x < 16; x++) {
        const k = (x - 11) % 3;
        pair(x, 18, S[0]);
        pair(x, 19, k === 2 ? G[5] : K[8]);
        pair(x, 20, k === 0 ? K[7] : G[k === 1 ? 4 : 3]);
        pair(x, 21, S[2]);
    }
    // ivory tusks curling up and out past the lip
    for (const [x, y, s] of [[12, 21, 6], [12, 20, 7], [11, 19, 8], [11, 18, 8], [10, 17, 8]]) pair(x, y, K[s]);

    // charred horns: out of the brow's corners, sweeping out, up, and hooking in to an ember point
    // [x, y, horn shade | "g" glow]; lit on top and outside, dark underneath, with a dark growth ring now and then
    const HORN = [
        [8, 10, 4], [8, 11, 2], [7, 10, 5], [7, 11, 2], [6, 9, 5], [6, 10, 3], [5, 9, 3], [5, 10, 1], [4, 8, 5], [4, 9, 2],
        [3, 7, 6], [3, 8, 3], [2, 6, 6], [3, 6, 3], [2, 5, 4], [3, 5, 2], [2, 4, 7], [3, 4, 4], [2, 3, 7], [3, 3, 5],
        [3, 2, 7], [4, 2, 6], [4, 1, "g4"], [5, 1, "g6"],
    ];
    for (const [x, y, s] of HORN) pair(x, y, typeof s === "string" ? G[Number(s.slice(1))] : K[s]);

    // outline
    const isBody = (x, y) => x >= 0 && y >= 0 && x < N && y < N && body[y * N + x] === 1;
    const edge = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!isBody(x, y) && (isBody(x + 1, y) || isBody(x - 1, y) || isBody(x, y + 1) || isBody(x, y - 1))) edge.push([x, y]);
    for (const [x, y] of edge) put(img, x, y, OUT);

    // embers drifting up off the horn points
    for (const [x, y, c] of [[7, 0, G[4]], [25, 0, G[5]], [16, 6, G[3]]]) put(img, x, y, c);
    return img;
}

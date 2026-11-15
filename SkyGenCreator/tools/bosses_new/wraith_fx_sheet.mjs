// tools/bosses_new/wraith_fx_sheet.mjs - the 64x64 pixel-art sprite sheet of the Hollow Wraith's particles
// (RP/textures/bosses_new/wraith_fx.png), 8x8 cells. Grey-scale cells are tinted by the particle colour; the
// shard cells are pre-coloured (drawn with particles_alpha). Cell map (column, row):
//   row 0: 0-3 mist puff (dense -> dispersing), 4-7 soul flame (flickering)
//   row 1: 0-3 sparkle (dot -> star -> plus), 4-5 mote, 6-7 spark
//   row 2: 0-7 Hollow runes
//   row 3: 0-3 obsidian shards (coloured)
import { P, blankImg, put } from "./wraith_lib.mjs";

export const FX_SIZE = 64;
export const CELL = 8;
const W = [255, 255, 255];
const G1 = [200, 200, 200];
const G2 = [140, 140, 140];

function cell(img, col, row, rows, key) {
    for (const [y, line] of rows.entries()) {
        for (const [x, ch] of [...line].entries()) {
            const k = key[ch];
            if (k) put(img, col * CELL + x, row * CELL + y, k[0], k[1]);
        }
    }
}
// the mist puffs are crisp pixel art: every texel opaque (three greys), the thinning done by dropping texels
const PUFF = { "#": [W, 255], "o": [G1, 255], "+": [G2, 255] }; // "." is always empty
const PUFFS = [
    ["........", "..+oo+..", ".+o##o+.", ".o####o.", ".o####o.", ".+o##o+.", "..+oo+..", "........"],
    [".+o++o+.", "+o####o+", "o######o", "o#####o+", "+o####o.", ".+o+oo+.", "..+..+..", "........"],
    ["..+..+..", ".+o++o+.", "+o+##+o.", ".o#oo#o+", "+o+##+o.", ".+o++o..", "..+..+..", "........"],
    ["........", ".+...+..", "...o....", "+.....+.", "....o...", ".+.....+", "...+....", "........"],
];
const FLAME = { "#": [W, 255], "o": [G1, 255], "+": [G2, 200] };
const FLAMES = [
    ["........", "........", "...+....", "...o....", "..o#o...", "..###...", "...o....", "........"],
    ["...+....", "...o....", "..o#o...", "..o#o+..", ".o###o..", ".o###o..", "..o#o...", "...+...."],
    ["....+...", "...o+...", "...#o...", "..o#o...", "..###o..", ".o###o..", "..o#o...", "...+...."],
    ["........", "..+.....", "...o....", "...o+...", "..o#o...", "..o#o...", "...o....", "........"],
];
const STAR = { "#": [W, 255], "o": [G1, 255], "+": [G2, 255] };
const SPARKLES = [
    ["........", "........", "........", "...#....", "........", "........", "........", "........"],
    ["........", "........", "...o....", "..o#o...", "...o....", "........", "........", "........"],
    ["...o....", "...o....", ".o.o.o..", "oo###oo.", ".o.o.o..", "...o....", "...o....", "........"],
    ["........", "...o....", "...o....", ".oo#oo..", "...o....", "...o....", "........", "........"],
];
const MOTES = [
    ["........", "........", "...o....", "..o##o..", "..o##o..", "...o....", "........", "........"],
    ["........", "........", "...o....", "..o#o...", "...o....", "........", "........", "........"],
];
const SPARKS = [
    ["........", "........", "...o....", "..o#o...", ".o###o..", "..o#o...", "...o....", "........"],
    ["........", "........", "........", "..o#....", "..##o...", "........", "........", "........"],
];
// eight Hollow runes (one-pixel strokes)
const RUNE = { "#": [W, 255] };
const RUNES = [
    ["........", ".#...#..", ".##.##..", ".#.#.#..", ".#...#..", ".#...#..", "........", "........"],
    ["........", "..###...", ".#...#..", "..###...", "...#....", "..###...", "........", "........"],
    ["........", ".#####..", "...#....", "..#.#...", ".#...#..", ".#...#..", "........", "........"],
    ["........", "...#....", "..#.#...", ".#.#.#..", "..#.#...", "...#....", "........", "........"],
    ["........", ".#...#..", "..#.#...", "...#....", "..#.#...", ".#.#.#..", "........", "........"],
    ["........", ".##.##..", ".#...#..", ".#.#.#..", ".#...#..", ".##.##..", "........", "........"],
    ["........", "...#....", ".#####..", "...#....", "..#.#...", ".#...#..", "........", "........"],
    ["........", ".#.#.#..", ".#.#.#..", ".#####..", "...#....", "..###...", "........", "........"],
];
// obsidian shards with a violet glint (pre-coloured, alpha-tested)
const SHARD = { "k": [P.x0, 255], "x": [P.x1, 255], "l": [P.x3, 255], "c": [P.g2, 255], "w": [P.g3, 255] };
const SHARDS = [
    ["........", "....w...", "...cl...", "...xl...", "..kxx...", "..kx....", "...k....", "........"],
    ["........", "........", ".wc.....", "..lxx...", "...xxk..", "....kk..", "........", "........"],
    ["........", "...c....", "..clx...", "..xxxk..", "...xk...", "........", "........", "........"],
    ["........", "........", "...wl...", "..cxxk..", "...xk...", "....k...", "........", "........"],
];

export function drawFxSheet() {
    const img = blankImg(FX_SIZE, FX_SIZE);
    PUFFS.forEach(function (r, i) { cell(img, i, 0, r, PUFF); });
    FLAMES.forEach(function (r, i) { cell(img, 4 + i, 0, r, FLAME); });
    SPARKLES.forEach(function (r, i) { cell(img, i, 1, r, STAR); });
    MOTES.forEach(function (r, i) { cell(img, 4 + i, 1, r, STAR); });
    SPARKS.forEach(function (r, i) { cell(img, 6 + i, 1, r, STAR); });
    RUNES.forEach(function (r, i) { cell(img, i, 2, r, RUNE); });
    SHARDS.forEach(function (r, i) { cell(img, i, 3, r, SHARD); });
    return img;
}

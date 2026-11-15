// fogdome/palette.js - the colours a fog dome can take, and its size limits. Shared with
// tools/fog_dome/make.mjs (the entity's property defaults, the tint strength) and tools/fog_dome/render.mjs.
//
// The dome's texture is the Demon King's smoke puff, baked with its own shading (thick smoke dark,
// thin wisps light - tools/fog_dome/fog.mjs). The render controller tints it towards the colour
// listed here at TINT strength, so what shows is TINT x the colour + (1 - TINT) x the shading: the
// colour, with smoke-like light and dark in it. The dome is unlit (like the boss's smoke), so the
// colours are kept deep - a bright one would glow at night.
// `name` is what the colour list says, `short` what fits on a button next to a dome's number.
export const COLORS = [
    { key: "black", name: "Black (boss fog)", short: "Black", rgb: [6, 6, 8] },
    { key: "original", name: "Smoke grey", short: "Grey", rgb: [104, 104, 108] },
    { key: "white", name: "White", short: "White", rgb: [220, 220, 226] },
    { key: "red", name: "Red", short: "Red", rgb: [168, 22, 22] },
    { key: "dark_red", name: "Dark red", short: "Dark red", rgb: [86, 6, 10] },
    { key: "orange", name: "Orange", short: "Orange", rgb: [206, 96, 20] },
    { key: "yellow", name: "Yellow", short: "Yellow", rgb: [204, 172, 32] },
    { key: "green", name: "Green", short: "Green", rgb: [34, 128, 44] },
    { key: "cyan", name: "Cyan", short: "Cyan", rgb: [22, 136, 156] },
    { key: "blue", name: "Blue", short: "Blue", rgb: [40, 50, 150] },
    { key: "purple", name: "Purple", short: "Purple", rgb: [110, 40, 180] },
    { key: "pink", name: "Pink", short: "Pink", rgb: [200, 84, 150] },
];

// How strongly the colour replaces the texture's own shading (the render controller's overlay alpha).
export const TINT = 0.75;

// The palette colour with exactly these channels (a dome someone summoned by hand), else undefined.
export function colorByRgb(rgb) {
    return COLORS.find((c) => c.rgb.every((v, i) => v === rgb[i]));
}

export const DEFAULT_COLOR = "black";
export const MIN_RADIUS = 4;
export const MAX_RADIUS = 64;
export const DEFAULT_RADIUS = 16;
export const MAX_DOMES = 16;

export function colorOf(key) {
    return COLORS.find((c) => c.key === key) ?? COLORS.find((c) => c.key === DEFAULT_COLOR);
}

export function colorIndex(key) {
    const i = COLORS.findIndex((c) => c.key === key);
    return i < 0 ? 0 : i;
}

export function clampRadius(r) {
    const n = Math.round(Number(r));
    if (!Number.isFinite(n)) return DEFAULT_RADIUS;
    return Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, n));
}

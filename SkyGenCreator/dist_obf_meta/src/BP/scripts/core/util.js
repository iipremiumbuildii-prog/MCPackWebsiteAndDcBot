// Small pure helpers shared by every module. Nothing in here touches the world.

export const DIM_IDS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

export function dimIndex(dimOrId) {
    const id = typeof dimOrId === "string" ? dimOrId : dimOrId.id;
    const i = DIM_IDS.indexOf(id);
    return i < 0 ? 0 : i;
}

export function floorVec(v) {
    return { x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) };
}

export function addVec(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function minVec(a, b) {
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) };
}

export function maxVec(a, b) {
    return { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) };
}

export function vecStr(v) {
    return `${v.x}, ${v.y}, ${v.z}`;
}

// "d,x,y,z" key used for anything stored by block position.
export function posKey(dimOrId, v) {
    return `${dimIndex(dimOrId)},${v.x},${v.y},${v.z}`;
}

export function parsePosKey(key) {
    const p = key.split(",");
    return { dimId: DIM_IDS[+p[0]] ?? DIM_IDS[0], pos: { x: +p[1], y: +p[2], z: +p[3] } };
}

const FACE_OFFSET = {
    Up: { x: 0, y: 1, z: 0 },
    Down: { x: 0, y: -1, z: 0 },
    North: { x: 0, y: 0, z: -1 },
    South: { x: 0, y: 0, z: 1 },
    West: { x: -1, y: 0, z: 0 },
    East: { x: 1, y: 0, z: 0 },
};

export function faceOffset(face) {
    return FACE_OFFSET[face] ?? FACE_OFFSET.Up;
}

// Cardinal direction the player is looking along, including up/down when pitched steeply.
export function lookDirection(player) {
    const rot = player.getRotation();
    if (rot.x < -60) return { x: 0, y: 1, z: 0 };
    if (rot.x > 60) return { x: 0, y: -1, z: 0 };
    const yaw = ((rot.y % 360) + 360) % 360;
    if (yaw >= 315 || yaw < 45) return { x: 0, y: 0, z: 1 };
    if (yaw < 135) return { x: -1, y: 0, z: 0 };
    if (yaw < 225) return { x: 0, y: 0, z: -1 };
    return { x: 1, y: 0, z: 0 };
}

const SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp"];

// 1234567 -> "1.23M"
export function compact(n) {
    if (!Number.isFinite(n)) return "0";
    const sign = n < 0 ? "-" : "";
    let v = Math.abs(n);
    let i = 0;
    while (v >= 1000 && i < SUFFIXES.length - 1) {
        v /= 1000;
        i++;
    }
    const text = i === 0 ? String(Math.floor(v)) : v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0);
    return sign + text + SUFFIXES[i];
}

// 1234567 -> "1,234,567"
export function commas(n) {
    return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// ---------------------------------------------------------------------------------------------
// Money has cents. An amount is a plain number of DOLLARS that is always a whole number of cents
// (12.4 is $12.40). Every amount is snapped to the cent (roundMoney) before it is stored or shown,
// so float noise like 0.1 + 0.2 = 0.30000000000000004 never reaches a balance or a screen. Old
// whole-dollar values are already whole cents, so nothing stored before cents needs converting.
// Cents stay exact while amount x 100 is below 2^53, hence the limit.
// ---------------------------------------------------------------------------------------------
export const MONEY_LIMIT = 9e13; // $90 trillion

// Whole cents, a half cent rounding away from zero. The nudge (far below a cent) makes 1.005,
// which floats store as 1.00499999..., round up the way it reads on paper.
export function toCents(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return NaN;
    const c = Math.abs(v) * 100;
    const r = Math.round(c + Math.min(c * 1e-12, 1e-6));
    return v < 0 ? -r : r;
}

// To the nearest cent: 3.2000000000000002 -> 3.2, 12.345 -> 12.35. NaN stays NaN.
export function roundMoney(n) {
    return toCents(n) / 100;
}

// DOWN to the cent (towards zero), for shares and interest that must never pay a fraction of a
// cent nobody earned: 370.3799 -> 370.37. The epsilon keeps 0.29 (28.999999999999996 cents) whole.
export function floorMoney(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return NaN;
    const c = Math.floor(Math.abs(v) * 100 + 1e-6);
    return (v < 0 ? -c : c) / 100;
}

// The number part of a money amount: "1,250" for whole dollars, "1,250.50" / "0.05" when there are
// cents (always two digits, never "1,250.5"), "3.42M" from a million up.
export function moneyNum(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "0";
    if (Math.abs(v) >= 1e6) return compact(v);
    const c = toCents(v);
    const abs = Math.abs(c);
    const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const cents = abs % 100;
    return (c < 0 ? "-" : "") + (cents ? `${whole}.${String(cents).padStart(2, "0")}` : whole);
}

const SUFFIX_DIGITS = { "": 0, k: 3, m: 6, b: 9, t: 12 };

// Typed money: "1500", "12.5", "0.05", "1,250.75", "$3.20", "1.5k", "2m", "3b", "1t", "-50".
// Returns dollars (a whole number of cents), or NaN for anything that is not a number or is more
// precise than a cent: "0.005" and "1.23456789k" are refused, never silently rounded. Trailing
// zeros do not count ("2.500" is $2.50). Negative amounts parse - every caller range-checks.
// Whole-number fields (item counts, uses, seconds) use parseCount below instead.
export function parseAmount(text) {
    const m = /^\s*(-?)\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d*))?\s*([kmbt]?)\s*$/i.exec(String(text ?? ""));
    if (!m) return NaN;
    const int = m[2].replace(/,/g, "");
    const frac = (m[3] ?? "").replace(/0+$/, "");
    if (!int && !/\d/.test(m[3] ?? "")) return NaN; // no digits at all ("", ".", "$", "k")
    const places = 2 + SUFFIX_DIGITS[m[4].toLowerCase()];
    if (frac.length > places) return NaN; // finer than a cent
    // Above MONEY_LIMIT the value is no longer exact to the cent, but it still comes back as a
    // (huge) number so callers can say "more than the economy can count" rather than "not a number".
    const cents = Number((int || "0") + frac.padEnd(places, "0"));
    if (!Number.isFinite(cents)) return NaN;
    const value = cents / 100;
    return m[1] && value > 0 ? -value : value;
}

// Counts (items, uses, keys, seconds, days): the same shorthand as parseAmount, floored to a whole
// number - "1.5k" is 1500, "2.7" is 2. NaN when it is not a number.
export function parseCount(text) {
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*([kmbt]?)\s*$/i.exec(String(text ?? ""));
    if (!m) return NaN;
    const mult = { "": 1, k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2].toLowerCase()];
    return Math.floor(parseFloat(m[1]) * mult);
}

export function duration(seconds) {
    seconds = Math.max(0, Math.floor(seconds));
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${s}s`;
    return `${s}s`;
}

// "minecraft:diamond_ore" -> "Diamond Ore"
export function prettyId(id) {
    const name = String(id).includes(":") ? String(id).split(":")[1] : String(id);
    return name
        .split("_")
        .filter(Boolean)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(" ");
}

export function withNamespace(id, ns = "minecraft") {
    id = String(id).trim().toLowerCase();
    return id.includes(":") ? id : `${ns}:${id}`;
}

export function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

// Fill "{key}" placeholders from a values object; unknown keys are left as they are.
export function template(text, values) {
    return String(text).replace(/\{(\w+)\}/g, (all, key) => (key in values ? String(values[key]) : all));
}

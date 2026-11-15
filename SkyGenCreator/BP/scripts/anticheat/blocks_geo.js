// anticheat/blocks_geo.js - pure geometry for the block checks (anticheat/blocks.js). No game access,
// so every function here is safe inside a read-only before-event and easy to test on its own.
//
// Blocks are unit cells named by their integer corner (Block.location). "eye" is
// Player.getHeadLocation(), "view" is Player.getViewDirection().

// Direction enum value -> the unit vector that face points along.
export const FACE = {
    Up: { x: 0, y: 1, z: 0 },
    Down: { x: 0, y: -1, z: 0 },
    North: { x: 0, y: 0, z: -1 },
    South: { x: 0, y: 0, z: 1 },
    East: { x: 1, y: 0, z: 0 },
    West: { x: -1, y: 0, z: 0 },
};

const DEG = 180 / Math.PI;
const HALF_DIAGONAL = Math.sqrt(3) / 2; // a unit block's centre-to-corner distance

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function sub(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function cell(loc) {
    return { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
}

/** Distance from point p to the nearest point of block b (0 when p is inside it). */
export function distToBlock(p, b) {
    const dx = Math.max(b.x - p.x, 0, p.x - (b.x + 1));
    const dy = Math.max(b.y - p.y, 0, p.y - (b.y + 1));
    const dz = Math.max(b.z - p.z, 0, p.z - (b.z + 1));
    return Math.hypot(dx, dy, dz);
}

/** Distance from point p to the centre of block b. */
export function distToCentre(p, b) {
    return Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y, b.z + 0.5 - p.z);
}

/** Angle in degrees between direction `dir` and the line from `from` to point `to` (0 when they coincide). */
export function angleTo(from, dir, to) {
    const v = sub(to, from);
    const lv = Math.hypot(v.x, v.y, v.z);
    const ld = Math.hypot(dir.x, dir.y, dir.z);
    if (lv < 1e-6 || ld < 1e-6) return 0;
    const cos = (v.x * dir.x + v.y * dir.y + v.z * dir.z) / (lv * ld);
    return Math.acos(clamp(cos, -1, 1)) * DEG;
}

/**
 * The smallest angle between the view and ANY part of block b: the angle to its centre minus the
 * block's angular radius (its half-diagonal seen from the eye). Errs low on purpose - a block the
 * player can see some corner of is never reported as off-screen.
 */
export function angleToBlock(eye, view, b) {
    const centre = { x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 };
    const d = distToCentre(eye, b);
    if (d <= HALF_DIAGONAL) return 0;
    return Math.max(0, angleTo(eye, view, centre) - Math.asin(HALF_DIAGONAL / d) * DEG);
}

const inUnit = (v) => v >= -0.01 && v <= 1.01;

/**
 * A place event's faceLocation as a position inside the clicked block (0..1 on each axis). The
 * typings say it is relative to the clicked block's north-west-bottom corner; an absolute world
 * point on that block is accepted too. Undefined when it is neither (missing or nonsense).
 */
export function relativeClick(support, faceLocation) {
    const f = faceLocation;
    if (!f || ![f.x, f.y, f.z].every(Number.isFinite)) return undefined;
    if (inUnit(f.x) && inUnit(f.y) && inUnit(f.z)) return { x: f.x, y: f.y, z: f.z };
    const r = sub(f, support);
    if (inUnit(r.x) && inUnit(r.y) && inUnit(r.z)) return r;
    return undefined;
}

/**
 * Is the clicked face turned away from the eyes? A face can only be clicked from in front of its
 * plane, so an eye more than `tol` behind that plane cannot have aimed at it. The plane is the
 * cell boundary, moved in to where the click landed for a shape smaller than its cell (a slab's
 * top, a fence post's side) - but never past the cell's middle, so a made-up click point cannot
 * drag the plane behind the player.
 */
export function faceHidden(eye, support, face, faceLocation, tol) {
    const n = FACE[face];
    if (!n) return false;
    const axis = n.x ? "x" : n.y ? "y" : "z";
    const sign = n[axis];
    let off = sign > 0 ? 1 : 0;
    const rel = relativeClick(support, faceLocation);
    if (rel) off = sign > 0 ? clamp(rel[axis], 0.5, 1) : clamp(rel[axis], 0, 0.5);
    return (eye[axis] - (support[axis] + off)) * sign < -tol;
}

/**
 * How far off the view (degrees) the click of a placement was: the exact click point when the
 * event gave a usable one, else the nearest part of the clicked block (angleToBlock).
 */
export function clickAngle(eye, view, support, faceLocation) {
    const rel = relativeClick(support, faceLocation);
    if (!rel) return angleToBlock(eye, view, support);
    const point = { x: support.x + rel.x, y: support.y + rel.y, z: support.z + rel.z };
    return angleTo(eye, view, point);
}

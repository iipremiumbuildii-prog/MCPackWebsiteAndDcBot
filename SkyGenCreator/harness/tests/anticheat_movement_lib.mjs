// Movement helpers shared by scenario.anticheat_movement*.test.mjs (the MOVEMENT checks,
// BP/scripts/anticheat/movement*.js). Every helper moves the mock player and runs one tick per
// position, the way the server samples a real player once a tick.
import { addPlayer, flagsFor, H, hurtAfter, move, setBlock, setCfg, ticks, vl } from "./anticheat_lib.mjs";

export const ID = {
    fly: "movement.fly",
    speed: "movement.speed",
    highjump: "movement.highjump",
    step: "movement.step",
    phase: "movement.phase",
    jesus: "movement.jesus",
    nofall: "movement.nofall",
};
export const ALL_IDS = Object.values(ID);

/** A flat floor of `type` at height y (players stand at y + 1). */
export function floor(x0, x1, z0, z1, y = 64, type = "minecraft:stone") {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) setBlock({ x, y, z }, type);
}

/** One server tick at `loc` with the given movement state ({ onGround, isInWater, ... }). */
export function at(p, loc, state = {}) {
    move(p, loc, state);
    ticks(1);
}

/** Stand still on the ground for n ticks (the tracker learns a safe spot within 5). */
export function stand(p, n = 8, loc = p.location) {
    const here = { ...loc };
    for (let i = 0; i < n; i++) at(p, here, { onGround: true });
}

/** A fresh survival player standing on a small floor at (0.5, 65, 0.5), tracked and with a safe spot. */
export function grounded(name = "P", opts = {}) {
    floor(-3, 3, -3, 3);
    const p = addPlayer(name, { location: { x: 0.5, y: 65, z: 0.5 }, ...opts });
    stand(p, 8, { x: 0.5, y: 65, z: 0.5 });
    return p;
}

/**
 * A vanilla jump from `base` (on the ground): 0.42 up, gravity 0.08 a tick, drag 0.98, until the feet
 * are back at base.y (or `land` ticks have passed). dx / dz: horizontal move per tick. -> last spot
 */
export function jump(p, base, { boost = 0.42, dx = 0, dz = 0, landY = base.y } = {}) {
    let { x, y, z } = base;
    let vy = boost;
    for (let t = 0; t < 200; t++) {
        y += vy;
        vy = (vy - 0.08) * 0.98;
        x += dx;
        z += dz;
        if (y <= landY && vy < 0) {
            at(p, { x, y: landY, z }, { onGround: true });
            return { x, y: landY, z };
        }
        at(p, { x, y, z }, { onGround: false });
    }
    return { x, y, z };
}

/** Rise or sink in a straight line: `n` ticks of (dx, dy, dz) a tick, airborne. -> last spot */
export function drift(p, from, n, { dx = 0, dy = 0, dz = 0, until } = {}) {
    let { x, y, z } = from;
    for (let i = 0; i < n; i++) {
        x += dx;
        y += dy;
        z += dz;
        at(p, { x, y, z }, { onGround: false });
        if (until?.()) break;
    }
    return { x, y, z };
}

/**
 * Free fall (vanilla gravity) from where the player is to the ground at `toY`. hurt: fire the fall
 * damage event on landing ("after" / "before" / false). -> ticks in the air
 */
export function fall(p, toY, { hurt = "after", damage } = {}) {
    let { x, y, z } = p.location;
    const fromY = y;
    let vy = 0;
    let t = 0;
    for (; t < 400; t++) {
        vy = (vy - 0.08) * 0.98;
        y += vy;
        if (y <= toY) break;
        at(p, { x, y, z }, { onGround: false });
    }
    move(p, { x, y: toY, z }, { onGround: true });
    const dmg = damage ?? Math.max(0, Math.floor(fromY - toY - 3));
    if (hurt === "after" && dmg > 0) hurtAfter(undefined, p, dmg, "fall");
    if (hurt === "before" && dmg > 0) {
        // A pack feature (a class's fall immunity) cancels it: the before event still fires.
        const ev = H.fireBefore("entityHurt", { hurtEntity: p, damage: dmg, damageSource: { cause: "fall" } });
        ev.cancel = true;
    }
    ticks(1);
    return t;
}

/** Walk in a straight line on the ground: n ticks of (dx, dz). -> last spot */
export function walk(p, from, n, { dx = 0, dz = 0, y = from.y, state = {}, until } = {}) {
    let { x, z } = from;
    for (let i = 0; i < n; i++) {
        x += dx;
        z += dz;
        at(p, { x, y, z }, { onGround: true, ...state });
        if (until?.()) break;
    }
    return { x, y, z };
}

export const near = (a, b, eps = 1e-6) => Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;
export const vlOf = (p, id) => vl(p, id);
export const totalVl = (p) => ALL_IDS.reduce((s, id) => s + vl(p, id), 0);
export const flagged = (p, id) => () => vl(p, id) > 0;
export const lastDetail = (id, p) => flagsFor(id, p)[0]?.d ?? "";
/** Every movement check on with this action (or off). */
export function actionAll(action) {
    for (const id of ALL_IDS) setCfg(id, action === "off" ? { on: false } : { on: true, action });
}

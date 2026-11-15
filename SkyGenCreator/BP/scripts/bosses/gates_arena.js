// bosses/gates_arena.js - each boss's SET ARENA (the owner: "it should teleport them to a set boss arena
// not just summon the boss"). One world Store ("boss_arenas"):
//   { v: 1, arenas: { [bossId]: { dim, spawn: { x, y, z, ry }, boss: { x, y, z, ry }, ret?: { dim, x, y, z, ry }, radius } } }
//   spawn   where challengers land (an admin stands there: "Set arena spawn here")
//   boss    where the boss's first fight form appears ("Set boss spawn here"), in the same dimension
//   ret     optional: where players go when the fight is over (unset: back in front of the gate they used)
//   radius  blocks around the boss spawn that count as "in the arena" (a challenger further out has left)
// Points are taken from where the admin stands (no typed coordinates); admins set them in
// Admin > Classes & PvP > Bosses > Boss Gates > <boss> > Arena (gates_arena_admin.js).
import { Store } from "../core/db.js";

export const RADIUS_DEFAULT = 40;
export const RADIUS_MIN = 8;
export const RADIUS_MAX = 160;

const store = new Store("boss_arenas", () => ({ v: 1, arenas: {} }));

function arenas() {
    const d = store.data;
    if (!d.arenas || typeof d.arenas !== "object") d.arenas = {};
    return d.arenas;
}

const num = (v) => typeof v === "number" && Number.isFinite(v);
const point = (p) => (p && num(p.x) && num(p.y) && num(p.z) ? { x: p.x, y: p.y, z: p.z, ry: num(p.ry) ? p.ry : 0 } : undefined);
const round = (v) => Math.round(v * 100) / 100;

function clampRadius(v) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, n)) : RADIUS_DEFAULT;
}

/** A boss's arena as saved (points may be missing): { dim, spawn?, boss?, ret?, radius }, or undefined. */
export function arenaOf(bossId) {
    const a = arenas()[bossId];
    if (!a || typeof a !== "object") return undefined;
    const ret = point(a.ret);
    return {
        dim: typeof a.dim === "string" ? a.dim : undefined,
        spawn: point(a.spawn),
        boss: point(a.boss),
        ret: ret && typeof a.ret.dim === "string" ? { ...ret, dim: a.ret.dim } : undefined,
        radius: clampRadius(a.radius ?? RADIUS_DEFAULT),
    };
}

/** The arena when it can be used (dimension, arena spawn and boss spawn all set), else undefined. */
export function readyArena(bossId) {
    const a = arenaOf(bossId);
    return a && a.dim && a.spawn && a.boss ? a : undefined;
}

/** What is still missing before a boss's arena works: [] when ready. */
export function arenaMissing(bossId) {
    const a = arenaOf(bossId);
    const out = [];
    if (!a?.spawn) out.push("the arena spawn");
    if (!a?.boss) out.push("the boss spawn");
    return out;
}

function snapshot(player) {
    const l = player.location;
    let ry = 0;
    try {
        ry = round(player.getRotation().y);
    } catch {
        ry = 0;
    }
    return { x: round(l.x), y: round(l.y), z: round(l.z), ry };
}

/**
 * Set one of a boss's arena points where `player` stands: which = "spawn" | "boss" | "ret".
 * The arena spawn and the boss spawn share one dimension: setting one in another dimension clears the
 * other (the note says so). Returns { ok, note? }.
 */
export function setArenaPoint(bossId, which, player) {
    const all = arenas();
    const a = all[bossId] && typeof all[bossId] === "object" ? all[bossId] : (all[bossId] = { radius: RADIUS_DEFAULT });
    const p = snapshot(player);
    const dimId = player.dimension.id;
    let note;
    if (which === "ret") {
        a.ret = { ...p, dim: dimId };
    } else if (which === "spawn" || which === "boss") {
        if (a.dim && a.dim !== dimId) {
            const other = which === "spawn" ? "boss" : "spawn";
            if (a[other]) note = `The ${other === "boss" ? "boss spawn" : "arena spawn"} was in another dimension and was cleared - set it again here.`;
            delete a[other];
        }
        a.dim = dimId;
        a[which] = p;
    } else return { ok: false };
    const now = arenaOf(bossId);
    if (!note && now.spawn && now.boss) {
        const d = Math.hypot(now.spawn.x - now.boss.x, now.spawn.z - now.boss.z);
        if (d > now.radius) note = `The arena spawn is ${Math.round(d)} blocks from the boss spawn, outside the ${now.radius}-block radius: raise the radius or move a point.`;
    }
    store.save();
    return { ok: true, note };
}

/** Change a boss's arena radius (clamped). Returns the new radius. */
export function setArenaRadius(bossId, radius) {
    const all = arenas();
    const a = all[bossId] && typeof all[bossId] === "object" ? all[bossId] : (all[bossId] = {});
    a.radius = clampRadius(radius);
    store.save();
    return a.radius;
}

/** Forget a boss's return point (players go back to the gate they used). */
export function clearReturn(bossId) {
    const a = arenas()[bossId];
    if (a) delete a.ret;
    store.save();
}

/** Forget a boss's whole arena. */
export function clearArena(bossId) {
    delete arenas()[bossId];
    store.save();
}

/** Every arena gone (tests; a world reset). */
export function clearArenas() {
    store.data.arenas = {};
    store.save();
}

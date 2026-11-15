// classes/zones.js - CLASS ZONES (BOSSES_CONTRACT.md): an admin gives each class a zone box and a
// teleport point. Only that class's members may teleport there, and a player of another class (or a
// classless one) who walks, flies or pearls in is put back outside - on a safe standing spot just past
// the nearest face of the box, never into blocks, the void or lava, with spawn as the last resort.
// Testers (classes/testers.js: Owner/Admin ranks and pack admins) are exempt from both.
//
// Nothing is typed: the box comes from the admin's Zone Wand selection (world/zonewand.js), with the
// WorldEdit selection as the fallback exactly like Protected Zones; the teleport point is where the
// admin stands, facing where they face. The screens live in zones_menu.js (re-exported below).
//
// Getting along with the pack's other teleports:
//   - member teleports go through world/warps.js requestTeleport (warm-up, combat block, duel block);
//   - the keep-out never touches a player in a duel (pvp/duels.js), watching a cutscene (cinema/),
//     frozen or spectating by staff (staff/control.js pins them) or in spectator mode;
//   - it never lands anyone inside a plot space (plots/ may send visitors to spawn from there) or
//     inside another class's zone, so two sweeps can never pass a player back and forth;
//   - class zones may not overlap each other (setZoneBox refuses).
import { GameMode, system, world } from "@minecraft/server";
import { acExempt } from "../anticheat/movement_exempt.js";
import { Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { err } from "../core/ui.js";
import { floorVec } from "../core/util.js";
import { suspendHud } from "../hud/hud.js";
import { isWatching } from "../cinema/play.js";
import { inDuel } from "../pvp/duels.js";
import { isFrozen, isSpectating } from "../staff/control.js";
import { listRegions } from "../world/regions.js";
import { getSpawn, requestTeleport, teleportToSpawn } from "../world/warps.js";
import { isPlotRegion } from "../world/zones.js";
import { classById } from "./data.js";
import { getClassId } from "./state.js";
import { isTester } from "./testers.js";

export { openClassZone, openClassZonesAdmin } from "./zones_menu.js";

export const ZONE_CHECK_TICKS = 10; // how often the keep-out looks (half a second)
export const NOTICE_TICKS = 60; // at most one chat notice per player every 3 s (the action bar shows every push)
export const STUCK_TICKS = 100; // a player with no way out is looked at again after 5 s, not every pass
export const OUT_STEPS = 3; // how far past the face the landing may be
export const LATERAL = 4; // how far along the face (either way) the landing may be
export const RISE = 6; // how far above the player's feet a landing may be
export const DROP = 6; // how far below

// { [classId]: { box?: { dim, min, max }, tp?: { dim, pos, rot } } } - min/max are inclusive block corners.
const store = new Store("class_zones", () => ({}));
const lastAllowed = new Map(); // player id -> { dim, x, y, z }: the last spot seen that they may stand on
const noticedAt = new Map(); // player id -> tick of the last chat notice
const stuckUntil = new Map(); // player id -> tick: no safe exit was found, wait before trying again

// ---------------------------------------------------------------------------------------------
// The stored zones
// ---------------------------------------------------------------------------------------------

/** The class's zone: { box?: { dim, min, max }, tp?: { dim, pos, rot } }, or undefined when nothing is set. */
export function classZoneOf(classId) {
    const z = store.data[classId];
    return z && (z.box || z.tp) ? z : undefined;
}

function entry(classId) {
    return (store.data[classId] ??= {});
}

export function holds(box, pos) {
    return (
        pos.x >= box.min.x && pos.x <= box.max.x &&
        pos.y >= box.min.y && pos.y <= box.max.y &&
        pos.z >= box.min.z && pos.z <= box.max.z
    );
}

function overlaps(a, b) {
    return (
        a.dim === b.dim &&
        a.min.x <= b.max.x && a.max.x >= b.min.x &&
        a.min.y <= b.max.y && a.max.y >= b.min.y &&
        a.min.z <= b.max.z && a.max.z >= b.min.z
    );
}

/** Every zone box: [{ id, dim, min, max }]. */
export function zoneBoxes() {
    const out = [];
    for (const [id, z] of Object.entries(store.data)) if (z?.box && classById(id)) out.push({ id, ...z.box });
    return out;
}

/** The class whose zone holds this block, or undefined. */
export function zoneClassAt(dimId, pos) {
    const p = floorVec(pos);
    return zoneBoxes().find((b) => b.dim === dimId && holds(b, p))?.id;
}

/** @returns {{ ok: boolean, error?: string }} */
export function setZoneBox(classId, dimId, a, b) {
    const c = classById(classId);
    if (!c) return { ok: false, error: `There is no class "${classId}".` };
    const box = {
        dim: dimId,
        min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) },
        max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) },
    };
    const clash = zoneBoxes().find((o) => o.id !== classId && overlaps(o, box));
    if (clash) return { ok: false, error: `That box overlaps the ${classById(clash.id).name} zone. Class zones cannot overlap - mark a different area.` };
    entry(classId).box = box;
    store.save();
    return { ok: true };
}

/** @returns {{ ok: boolean, error?: string }} */
export function setZoneTeleport(classId, dimId, pos, rot) {
    const c = classById(classId);
    if (!c) return { ok: false, error: `There is no class "${classId}".` };
    const other = zoneClassAt(dimId, pos);
    if (other && other !== classId) {
        return { ok: false, error: `This spot is inside the ${classById(other).name} zone - ${c.name} members would be pushed straight back out.` };
    }
    entry(classId).tp = { dim: dimId, pos: { x: pos.x, y: pos.y, z: pos.z }, rot: { x: rot?.x ?? 0, y: rot?.y ?? 0 } };
    store.save();
    return { ok: true };
}

export function clearClassZone(classId) {
    if (!store.data[classId]) return false;
    delete store.data[classId];
    store.save();
    return true;
}

// ---------------------------------------------------------------------------------------------
// Who may be where
// ---------------------------------------------------------------------------------------------

/** May this player go to (and stand in) this class's zone? Its members and testers. */
export function mayEnter(player, classId) {
    return isTester(player) || getClassId(player) === classId;
}

// States in which another module owns where the player is: moving them would fight it. A player on
// the death screen is left alone too - the respawn puts them somewhere else anyway.
function exempt(player) {
    try {
        if (player.getGameMode() === GameMode.Spectator) return true;
        const hp = player.getComponent("minecraft:health");
        if (hp && hp.currentValue <= 0) return true;
    } catch {
        return true; // nothing to read: the player is mid-leave
    }
    return inDuel(player) || isWatching(player) || isFrozen(player.id) || isSpectating(player);
}

// ---------------------------------------------------------------------------------------------
// Member teleport (warps.js rules: warm-up, combat block, no teleports in a duel; admins skip the wait)
// ---------------------------------------------------------------------------------------------

export function teleportToClassZone(player, classId) {
    const c = classById(classId);
    if (!c) return err(player, "That class does not exist.");
    if (!mayEnter(player, classId)) {
        const own = classById(getClassId(player));
        const why = own ? `you are ${own.color}${own.name}§c` : "you have no class yet";
        return err(player, `Only ${c.color}${c.name}§c members may go to the ${c.name} zone - ${why}.`);
    }
    const tp = classZoneOf(classId)?.tp;
    if (!tp) return err(player, `The ${c.name} zone has not been set up yet.`);
    return requestTeleport(player, tp, `the ${c.name} zone`);
}

// ---------------------------------------------------------------------------------------------
// Safe landing spots
// ---------------------------------------------------------------------------------------------

const OPEN =
    /^minecraft:(?:air|water|flowing_water|short_grass|tall_grass|grass|fern|large_fern|dead_bush|seagrass|tall_seagrass|dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z_]*tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|pink_petals|[a-z_]*torch|vine|glow_lichen|snow_layer|[a-z_]*carpet)$/;
const HAZARD =
    /^minecraft:(?:lava|flowing_lava|fire|soul_fire|magma|cactus|sweet_berry_bush|powder_snow|wither_rose|web|campfire|soul_campfire|pointed_dripstone|portal|end_portal|end_gateway)$/;

function cell(dimension, x, y, z) {
    const r = dimension.heightRange;
    if (y < r.min || y >= r.max) return undefined;
    try {
        return dimension.getBlock({ x, y, z });
    } catch {
        return undefined; // unloaded or outside the world: never a place to stand
    }
}

const open = (b) => !!b && !HAZARD.test(b.typeId) && (b.isAir || OPEN.test(b.typeId));
const ground = (b) => !!b && !b.isAir && !HAZARD.test(b.typeId) && (b.isLiquid || !OPEN.test(b.typeId));

// One column's blocks, each read at most once.
function column(dimension, x, z) {
    const seen = new Map();
    return (y) => {
        if (!seen.has(y)) seen.set(y, cell(dimension, x, y, z));
        return seen.get(y);
    };
}

const fits = (at, y) => open(at(y)) && open(at(y + 1)) && ground(at(y - 1));

/** Can a player stand with their feet in this block: two open cells and real ground (not lava, not the void) below. */
export function standable(dimension, pos) {
    const p = floorVec(pos);
    return fits(column(dimension, p.x, p.z), p.y);
}

// Offsets ordered nearest first: [out, along] pairs for a side face, [dx, dz] pairs for the roof/floor.
const SIDE = [];
for (let o = 1; o <= OUT_STEPS; o++) for (let l = -LATERAL; l <= LATERAL; l++) SIDE.push([o, l]);
SIDE.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2) || a[0] - b[0] || b[1] - a[1]);
const FLAT = [];
for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) FLAT.push([dx, dz]);
FLAT.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));
const HEIGHTS = [0];
for (let d = 1; d <= Math.max(RISE, DROP); d++) {
    if (d <= RISE) HEIGHTS.push(d);
    if (d <= DROP) HEIGHTS.push(-d);
}

/**
 * Safe feet positions just outside `box`, nearest face first (block-centred). `blocked(pos)` rules a
 * spot out (another zone, a plot space). Lazy: the caller stops at the first spot that works.
 * @param {(pos: { x: number, y: number, z: number }) => boolean} [blocked]
 */
export function* exitSpots(dimension, box, from, blocked = () => false) {
    const range = dimension.heightRange;
    const f = floorVec(from);
    const around = HEIGHTS.map((h) => f.y + h); // a side face: the player's own height first
    const stack = (n, start, step) => Array.from({ length: n }, (_, i) => start + i * step);
    // Each face: its distance, the column offsets to try, where offset (a, b) lands, the feet heights.
    const face = (d, offsets, colOf, ys) => ({ d, offsets, colOf, ys });
    const faces = [
        face(from.x - box.min.x, SIDE, (o, l) => [box.min.x - o, f.z + l], around),
        face(box.max.x + 1 - from.x, SIDE, (o, l) => [box.max.x + o, f.z + l], around),
        face(from.z - box.min.z, SIDE, (o, l) => [f.x + l, box.min.z - o], around),
        face(box.max.z + 1 - from.z, SIDE, (o, l) => [f.x + l, box.max.z + o], around),
    ];
    const onTop = (dx, dz) => [f.x + dx, f.z + dz];
    if (box.max.y + 2 < range.max) faces.push(face(box.max.y + 1 - from.y, FLAT, onTop, stack(RISE + 1, box.max.y + 1, 1)));
    if (box.min.y - 3 >= range.min) faces.push(face(from.y - box.min.y, FLAT, onTop, stack(DROP + 1, box.min.y - 2, -1)));
    faces.sort((p, q) => p.d - q.d);
    for (const side of faces) {
        for (const [a, b] of side.offsets) {
            const [x, z] = side.colOf(a, b);
            const at = column(dimension, x, z);
            for (const y of side.ys) {
                if (y - 1 < range.min || y + 1 >= range.max) continue;
                if (holds(box, { x, y, z }) || holds(box, { x, y: y + 1, z })) continue;
                if (!fits(at, y) || blocked({ x, y, z })) continue;
                yield { x: x + 0.5, y, z: z + 0.5 };
                break; // the nearest height in this column; the next column if the caller wants more
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------
// The keep-out
// ---------------------------------------------------------------------------------------------

function inPlotSpace(dimId, pos) {
    return listRegions(dimId).some((r) => isPlotRegion(r) && holds(r, pos));
}

function notice(player, classId, moved = true) {
    const c = classById(classId);
    try {
        suspendHud(player, 60); // the action-bar HUD would wipe the line within half a second
        player.onScreenDisplay.setActionBar(`§cOnly ${c.color}${c.name}§c members may enter here.`);
    } catch (e) {
        warnThrottled("classes.zones.actionbar", e);
    }
    const now = system.currentTick;
    if (now - (noticedAt.get(player.id) ?? -1e9) < NOTICE_TICKS) return;
    noticedAt.set(player.id, now);
    const tail = moved ? "you were moved back outside." : "there is no safe way out from here, so ask an admin.";
    err(player, `The ${c.color}${c.name}§c zone is for ${c.name} members only - ${tail}`);
}

function moveTo(player, dimension, spot) {
    try {
        acExempt(player, "move", 20); // pushed out of the zone: not a movement cheat
        return player.tryTeleport(spot, { dimension, checkForBlocks: true, keepVelocity: false });
    } catch (e) {
        warnThrottled("classes.zones.push", e);
        return false;
    }
}

function spawnPoint() {
    const s = getSpawn();
    if (s) return { dim: s.dim, pos: s.pos };
    try {
        return { dim: "minecraft:overworld", pos: world.getDefaultSpawnLocation() };
    } catch {
        return undefined;
    }
}

// Where pushOut() put the player: "face" (just outside the box), "last" (their last allowed spot),
// "spawn", or "stuck" (nowhere safe - they stay put and are looked at again after STUCK_TICKS).
function landOutside(player, box, boxes) {
    const dimension = player.dimension;
    const own = getClassId(player);
    const barred = (dimId, pos) => boxes.some((b) => b.dim === dimId && b.id !== own && holds(b, floorVec(pos)));
    const blocked = (pos) => barred(dimension.id, pos) || inPlotSpace(dimension.id, pos);
    for (const spot of exitSpots(dimension, box, player.location, blocked)) {
        if (moveTo(player, dimension, spot)) return "face";
    }
    const last = lastAllowed.get(player.id);
    if (last && last.dim === dimension.id && !blocked(last) && standable(dimension, last)) {
        const p = floorVec(last);
        if (moveTo(player, dimension, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 })) return "last";
    }
    const spawn = spawnPoint();
    if (spawn && !barred(spawn.dim, spawn.pos)) {
        try {
            teleportToSpawn(player);
            return "spawn";
        } catch (e) {
            warnThrottled("classes.zones.spawn", e);
        }
    }
    // Nowhere safe (spawn itself is inside the zone): leave them be rather than drop them anywhere.
    stuckUntil.set(player.id, system.currentTick + STUCK_TICKS);
    warnThrottled("classes.zones.stuck", new Error(`no safe spot outside the ${box.id} zone for ${player.name} (is spawn inside it?)`));
    return "stuck";
}

/** Put a player who may not be in `box` back outside it, with the notice. Exported for tests; the sweep calls it. */
export function pushOut(player, box, boxes = zoneBoxes()) {
    const where = landOutside(player, box, boxes);
    notice(player, box.id, where !== "stuck");
    return where;
}

function checkPlayer(player, boxes, now) {
    const dimId = player.dimension.id;
    const loc = player.location;
    const here = floorVec(loc);
    let box;
    let tester;
    for (const b of boxes) {
        if (b.dim !== dimId || !holds(b, here)) continue;
        tester ??= isTester(player);
        if (tester || getClassId(player) === b.id) continue;
        box = b;
        break;
    }
    if (!box) {
        lastAllowed.set(player.id, { dim: dimId, x: loc.x, y: loc.y, z: loc.z });
        return;
    }
    if ((stuckUntil.get(player.id) ?? -1) > now || exempt(player)) return;
    pushOut(player, box, boxes);
}

/** One pass over every online player. Exported so the tests can run it without waiting. */
export function keepOutPass() {
    const boxes = zoneBoxes();
    if (!boxes.length) return; // no zones: nothing to look at (a few number compares per player otherwise)
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            checkPlayer(player, boxes, now);
        } catch (e) {
            warnThrottled("classes.zones.keepOut", e);
        }
    }
}

let started = false;

/** classes/index.js init(): the keep-out sweep and its per-player memory. Safe to call twice. */
export function initClassZones() {
    if (started) return;
    started = true;
    every(ZONE_CHECK_TICKS, "classes.zones", keepOutPass);
    world.afterEvents.playerLeave.subscribe((ev) => {
        lastAllowed.delete(ev.playerId);
        noticedAt.delete(ev.playerId);
        stuckUntil.delete(ev.playerId);
    });
}

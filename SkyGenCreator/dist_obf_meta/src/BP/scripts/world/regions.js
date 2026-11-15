// world/regions.js — named cuboid regions: overlap resolution, ownership, and the flag store that
// protect.js (and other modules, via regionFlag) read from. No world access here beyond player
// gamemode checks, so every export is safe to call from anywhere, including before-events.
import { GameMode } from "@minecraft/server";
import { Store } from "../core/db.js";
import { isAdmin } from "../core/perm.js";
import { DIM_IDS, dimIndex, maxVec, minVec } from "../core/util.js";

const store = new Store("regions", () => ({ globalBuild: true, list: [] }));

// build/interact/containers/pvp/explosions/gens default to ALLOWED until an admin turns them off (a
// zone made through the Protected Zones menu turns build/explosions/gens off on creation).
// invincible is the one opt-in flag. `gens === false` stops players putting gen eggs down inside the
// region — see the "protect.gens" handler in protect.js; admins in public-gen mode are exempt.
// `containers` is a narrower `interact`: chests/barrels/furnaces only, so a spawn can keep its doors
// and buttons working while nobody can open the shop's storage.
const PERMISSIVE_FLAGS = ["build", "interact", "containers", "pvp", "explosions", "gens"];
export const BOOL_FLAGS = [...PERMISSIVE_FLAGS, "invincible"];
export const MESSAGE_FLAGS = ["enterMessage", "leaveMessage"];
export const ALL_FLAGS = [...BOOL_FLAGS, ...MESSAGE_FLAGS];

// Regions rarely change, so the per-dimension index is cached. Mutators edit the list in place
// (its reference never changes), so every one of them goes through touch(), which drops the cache.
let indexSrc;
let byDim = [];

function rebuildIndex() {
    indexSrc = store.data.list;
    byDim = DIM_IDS.map(() => []);
    for (const r of indexSrc) byDim[dimIndex(r.dim)].push(r);
}

function regionsIn(dimension) {
    if (store.data.list !== indexSrc) rebuildIndex();
    return byDim[dimIndex(dimension)] ?? [];
}

// Persist a change and invalidate the index so new or moved regions take effect immediately.
function touch() {
    indexSrc = undefined;
    store.save();
}

function volume(r) {
    return (r.max.x - r.min.x + 1) * (r.max.y - r.min.y + 1) * (r.max.z - r.min.z + 1);
}

function contains(r, pos) {
    return (
        pos.x >= r.min.x && pos.x <= r.max.x &&
        pos.y >= r.min.y && pos.y <= r.max.y &&
        pos.z >= r.min.z && pos.z <= r.max.z
    );
}

// Highest-priority region containing `pos` (bounding box early-out via the per-dimension index);
// ties go to the smaller (more specific) region. Called on every block break, so it stays cheap.
// `pos` is floored first, like plots.js plotAt(): a player's location is a float inside the block
// they stand on, and region bounds are whole blocks, so x 5.5 is block 5 - unfloored, a player on
// the last block row on a region's +x or +z side counted as outside it (and got the PvP rule of
// whatever zone was around it). Block positions are whole numbers already, so they are unchanged.
export function regionAt(dimension, pos) {
    const p = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
    let best;
    for (const r of regionsIn(dimension)) {
        if (!contains(r, p)) continue;
        if (!best || r.priority > best.priority || (r.priority === best.priority && volume(r) < volume(best))) best = r;
    }
    return best;
}

// Raw flag value at a position: undefined when there is no region, or the region never set it.
export function regionFlag(dimension, pos, flag) {
    return regionAt(dimension, pos)?.flags[flag];
}

// getGameMode() is readable inside a before event (it carries no /*NO-READONLY*/ in the 2.1.0
// typings), which is what lets canBuild/canInteract be the one answer for both the before-event
// chain and the after-event safety nets.
function bypasses(player, region) {
    if (isAdmin(player) && player.getGameMode() === GameMode.Creative) return true;
    return !!region && region.owners.includes(player.id);
}

export function canBuild(player, dimension, pos) {
    const r = regionAt(dimension, pos);
    if (bypasses(player, r)) return true;
    if (!r) return store.data.globalBuild;
    return r.flags.build !== false;
}

// May this player USE the block at `pos` (door, button, chest, lever...)? `container` says the block
// holds items, which the narrower `containers` flag covers on its own. Outside every region this is
// always true: globalBuild governs building, not using what is already there.
export function canInteract(player, dimension, pos, container = false) {
    const r = regionAt(dimension, pos);
    if (bypasses(player, r) || !r) return true;
    if (r.flags.interact === false) return false;
    return !(container && r.flags.containers === false);
}

export function getGlobalBuild() {
    return store.data.globalBuild;
}

export function setGlobalBuild(value) {
    store.data.globalBuild = !!value;
    touch();
}

export function listRegions(dimId) {
    return dimId ? store.data.list.filter((r) => r.dim === dimId) : store.data.list;
}

export function getRegion(name) {
    const key = String(name).toLowerCase();
    return store.data.list.find((r) => r.name.toLowerCase() === key);
}

export function createRegion(name, dimension, min, max) {
    if (!name || /\s/.test(name)) return { ok: false, error: "Region names cannot be empty or contain spaces." };
    if (getRegion(name)) return { ok: false, error: `A region named "${name}" already exists.` };
    const region = {
        name,
        dim: typeof dimension === "string" ? dimension : dimension.id,
        min: minVec(min, max),
        max: maxVec(min, max),
        priority: 0,
        flags: {},
        owners: [],
        ownerNames: [],
    };
    store.data.list.push(region);
    touch();
    return { ok: true, region };
}

export function redefineRegion(name, dimension, min, max) {
    const r = getRegion(name);
    if (!r) return { ok: false, error: `No region named "${name}".` };
    r.dim = typeof dimension === "string" ? dimension : dimension.id;
    r.min = minVec(min, max);
    r.max = maxVec(min, max);
    touch();
    return { ok: true, region: r };
}

export function deleteRegion(name) {
    const key = String(name).toLowerCase();
    const list = store.data.list;
    const i = list.findIndex((r) => r.name.toLowerCase() === key);
    if (i < 0) return false;
    list.splice(i, 1);
    touch();
    return true;
}

export function setFlag(name, flag, value) {
    const r = getRegion(name);
    if (!r) return { ok: false, error: `No region named "${name}".` };
    if (!ALL_FLAGS.includes(flag)) return { ok: false, error: `Unknown flag "${flag}". Options: ${ALL_FLAGS.join(", ")}` };
    if (value === undefined) delete r.flags[flag];
    else r.flags[flag] = value;
    touch();
    return { ok: true, region: r };
}

export function setPriority(name, priority) {
    const r = getRegion(name);
    if (!r) return { ok: false, error: `No region named "${name}".` };
    r.priority = Math.trunc(priority) || 0;
    touch();
    return { ok: true, region: r };
}

export function addOwner(name, playerId, playerName) {
    const r = getRegion(name);
    if (!r) return { ok: false, error: `No region named "${name}".` };
    if (!r.owners.includes(playerId)) {
        r.owners.push(playerId);
        r.ownerNames.push(playerName);
        touch();
    }
    return { ok: true, region: r };
}

export function removeOwner(name, playerId) {
    const r = getRegion(name);
    if (!r) return { ok: false, error: `No region named "${name}".` };
    const i = r.owners.indexOf(playerId);
    if (i >= 0) {
        r.owners.splice(i, 1);
        r.ownerNames.splice(i, 1);
        touch();
    }
    return { ok: true, region: r };
}

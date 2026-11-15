// plots/plots.js — the plot SPACES (slots): a fixed-size protected box at a fixed place that a
// player's portable plot can be loaded into. The build itself lives in plots/saves.js as a
// structure; nothing here ever touches blocks.
//
// A space IS a region: "plot_<id>" with build=false, plus the current holder and everyone they
// trust in the region's owners list — canBuild() already returns true for owners, and the gens
// module only ever consults canBuild, so gens keep working inside a plot for free. Space regions
// carry a higher priority than ordinary ones so a space carved out of a protected hub still wins.
import { Store } from "../core/db.js";
import { DIM_IDS, dimIndex, roundMoney } from "../core/util.js";
import {
    addOwner,
    createRegion,
    deleteRegion,
    getRegion,
    listRegions,
    redefineRegion,
    removeOwner,
    setFlag,
    setPriority,
} from "../world/regions.js";
import { areaBox, CELL, centredArea, clipToWorld, isCellSlot, levelOf } from "./cells.js";

const store = new Store("plots", () => ({ nextId: 1, list: [] }));
const cfgStore = new Store("plotcfg", () => ({}));

// Admin-editable module settings. Stored values are merged over these defaults, so a key added
// later appears in old worlds automatically (same pattern as core/settings.js).
export const CFG_DEFAULTS = {
    enabled: true,
    // x/z: the BASE build area of a fresh plot (6x6, centred in its 64x64 cell; upgrades grow it by
    // 2 a side, the last step 1 a side, up to exactly 64). A space can override it (slot.baseWidth). y is only the height of the old
    // fixed box (legacy spaces, old saves, the starter template). Locked once spaces exist.
    size: { x: 6, y: 15, z: 6 },
    layersBelowClick: 4, // the clicked block is ground level: 4 layers under it, 10 above
    gap: 4, // default road between spaces when filling an area
    defaultPrice: 0,
    autosaveSeconds: 120,
    autoLoadOnJoin: false,
    saveEntities: true,
    priority: 50, // above ordinary regions (0) so a space inside a protected hub still applies
    cornerBlock: "", // "" = do not mark space corners
    visitsEnabled: true, // server-wide: false = nobody may visit anybody's plot
    defaultVisitors: true, // a new plot allows visitors
    // (no defaultNoPvp any more: PvP is on on every open plot and off only while it is closed -
    // keys.js rulesOf; an old world's stored value is simply never read)
};

let cfgCache;

export function cfg() {
    if (!cfgCache) cfgCache = { ...CFG_DEFAULTS, ...cfgStore.data };
    return cfgCache;
}

export function setCfg(key, value) {
    cfg()[key] = value;
    cfgStore.data[key] = value;
    cfgStore.save();
}

/** The one plot size, as a fresh object (callers mutate their copies). */
export function plotSize() {
    const s = cfg().size ?? CFG_DEFAULTS.size;
    return { x: Math.max(1, Math.floor(s.x)), y: Math.max(1, Math.floor(s.y)), z: Math.max(1, Math.floor(s.z)) };
}

export function sameSize(a, b) {
    return !!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z;
}

export function sizeOfSlot(slot) {
    return { x: slot.max.x - slot.min.x + 1, y: slot.max.y - slot.min.y + 1, z: slot.max.z - slot.min.z + 1 };
}

export function sizeKey(size) {
    return `${size.x}x${size.y}x${size.z}`;
}

// ---------------------------------------------------------------------------------------------
// Lookup index
//
// plotAt() runs for every online player twice a second (the HUD and the entry notice), so spaces
// are bucketed per dimension and a per-dimension bounding box skips the scan entirely for anyone
// who is nowhere near one. The index is invalidated by an explicit dirty flag set in touch():
// comparing the list's identity cannot see an in-place mutation, so every mutator ends in touch().
// ---------------------------------------------------------------------------------------------

let indexDirty = true;
let byDim = [];
let byOwner = new Map();
let bounds = [];

function rebuildIndex() {
    byDim = DIM_IDS.map(() => []);
    bounds = DIM_IDS.map(() => undefined);
    byOwner = new Map();
    for (const slot of store.data.list) {
        const i = dimIndex(slot.dim);
        byDim[i].push(slot);
        const b = bounds[i];
        if (!b) {
            bounds[i] = { min: { ...slot.min }, max: { ...slot.max } };
        } else {
            for (const axis of ["x", "y", "z"]) {
                b.min[axis] = Math.min(b.min[axis], slot.min[axis]);
                b.max[axis] = Math.max(b.max[axis], slot.max[axis]);
            }
        }
        if (slot.ownerId) {
            const owned = byOwner.get(slot.ownerId);
            if (owned) owned.push(slot);
            else byOwner.set(slot.ownerId, [slot]);
        }
    }
    indexDirty = false;
}

/** Persist and invalidate. Call after ANY change to a space, including a field set in another file. */
export function touch() {
    indexDirty = true;
    store.save();
}

function fresh() {
    if (indexDirty) rebuildIndex();
}

export function inBox(box, pos) {
    return (
        pos.x >= box.min.x && pos.x <= box.max.x &&
        pos.y >= box.min.y && pos.y <= box.max.y &&
        pos.z >= box.min.z && pos.z <= box.max.z
    );
}

export function boxesOverlap(a, b) {
    return !(
        a.max.x < b.min.x || a.min.x > b.max.x ||
        a.max.y < b.min.y || a.min.y > b.max.y ||
        a.max.z < b.min.z || a.min.z > b.max.z
    );
}

export function plotsIn(dimension) {
    fresh();
    return byDim[dimIndex(dimension)] ?? [];
}

/** The space containing `pos`, or undefined. Spaces never overlap, so the first hit is the answer. */
export function plotAt(dimension, pos) {
    fresh();
    const i = dimIndex(dimension);
    const box = bounds[i];
    // player.location is a float inside the block it stands on, so floor before comparing
    const p = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
    if (!box || !inBox(box, p)) return undefined;
    for (const slot of byDim[i]) {
        if (inBox(slot, p)) return slot;
    }
    return undefined;
}

/**
 * Spaces held under this PLOT KEY (cross-module API; at most one). A key is a player id for a solo
 * plot, "team:<id>" for a team plot - see plots/keys.js; plotKeyOf() turns a player into theirs.
 */
export function getPlotsOf(key) {
    fresh();
    return [...(byOwner.get(key) ?? [])];
}

/** The one space the plot with this key is loaded into, or undefined. */
export function slotOf(key) {
    return getPlotsOf(key)[0];
}

export function listPlots() {
    return store.data.list;
}

/** Free spaces players may claim (an admin can switch claiming off per space). */
export function freePlots() {
    return store.data.list.filter((p) => !p.ownerId && !p.noClaim);
}

export function getPlot(id) {
    const n = Math.trunc(Number(id));
    if (!Number.isFinite(n)) return undefined;
    return store.data.list.find((p) => p.id === n);
}

// Display name only - the numeric id stays the key everywhere. Every area fill is one "field";
// a space made on its own joins field 1. assignFields() names spaces from before fields existed.
export function plotName(slot) {
    if (slot.label) return slot.label; // an admin renamed it
    if (slot.field && slot.num) return `Plots ${slot.field} #${slot.num}`;
    return `Space #${slot.id}`;
}

function nextNumIn(field) {
    let max = 0;
    for (const s of store.data.list) if (s.field === field && s.num > max) max = s.num;
    return max + 1;
}

/** A new field for one area fill. Field 1 is the one single spaces join. */
export function newField() {
    const used = store.data.list.reduce((n, s) => Math.max(n, s.field ?? 0), 0);
    const next = Math.max(store.data.nextField ?? 1, used + 1);
    store.data.nextField = next + 1;
    return next;
}

/** Spaces made before fields existed become "Plots 1 #k", numbered by id order. Idempotent. */
export function assignFields() {
    const bare = store.data.list.filter((s) => !s.field || !s.num).sort((a, b) => a.id - b.id);
    if (!bare.length) return 0;
    for (const s of bare) {
        s.field = 1;
        s.num = nextNumIn(1);
    }
    touch();
    return bare.length;
}

/** The id the next space will get (labels.js notices new spaces by it). */
export function nextPlotId() {
    return store.data.nextId;
}

export function isTrusted(slot, playerId) {
    return (slot.trusted ?? []).some((t) => t.id === playerId);
}

/** free | loaded | pending | busy is decided by jobs.js; this is the stored part. */
export function slotState(slot) {
    if (slot.pending) return "pending";
    return slot.ownerId ? "loaded" : "free";
}

// ---------------------------------------------------------------------------------------------
// Region plumbing
// ---------------------------------------------------------------------------------------------

// Who a plot key stands for, and its PvP rule, live in plots/keys.js (which needs teams, saves and
// this file). They are handed in at init() so this file imports none of them. The defaults are the
// pre-teams behaviour: the key IS the one player, and PvP is on (the plot counts as open).
let policy = {
    /** @param {string} key @returns {{ id: string, name?: string }[]} */
    members: (key) => [{ id: key, name: undefined }],
    /** @param {string} _key @returns {boolean | undefined} */
    noPvp: (_key) => undefined,
};

export function setSlotPolicy(p) {
    policy = { ...policy, ...p };
}

function applyRegionRules(slot) {
    setFlag(slot.region, "build", false);
    setPriority(slot.region, cfg().priority);
}

// A plot's PvP rule is the region's own pvp flag, so world/protect.js (weakness), world/combat.js
// (combat tag) and the class abilities enforce it exactly like a PvP-free zone. PvP is OFF only
// while the plot is closed (keys.js rulesOf); an open plot, and a free space, carry no pvp flag at
// all - PvP on. Returns true when the flag changed.
function writePvp(slot, region) {
    const off = slot.ownerId ? policy.noPvp(slot.ownerId) === true : false;
    const want = off ? false : undefined;
    if (region.flags.pvp === want) return false;
    setFlag(slot.region, "pvp", want);
    return true;
}

export function syncPvp(slot) {
    const region = getRegion(slot.region);
    return region ? writePvp(slot, region) : false;
}

// Every space's flag against its rule: a paid closing that ran out turns PvP back on (no restart),
// and a region an older version left at pvp:false is put right. plots/runtime.js runs it every
// second; one name lookup table per pass keeps it cheap with hundreds of spaces.
export function syncAllPvp() {
    const byName = new Map(listRegions().map((r) => [r.name.toLowerCase(), r]));
    let changed = 0;
    for (const slot of store.data.list) {
        const region = byName.get(String(slot.region).toLowerCase());
        if (region && writePvp(slot, region)) changed++;
    }
    return changed;
}

// Make the region's owner list match the plot's people (the holder, or every member of the team
// that holds it) + the trusted list, and its PvP flag match the plot's rule. canBuild() reads
// exactly this, so it is the single place that decides who may build in a space.
export function syncRegionOwners(slot) {
    const region = getRegion(slot.region);
    if (!region) return;
    syncPvp(slot);
    const wanted = new Map();
    if (slot.ownerId) {
        for (const m of policy.members(slot.ownerId)) wanted.set(m.id, m.name ?? slot.ownerName ?? "?");
    }
    for (const t of slot.trusted ?? []) wanted.set(t.id, t.name);
    for (const id of [...region.owners]) {
        if (!wanted.has(id)) removeOwner(slot.region, id);
    }
    for (const [id, name] of wanted) {
        if (!region.owners.includes(id)) addOwner(slot.region, id, name);
    }
}

// A player renamed themselves: the region keeps names in a parallel array, so re-add the entry.
export function renameRegionOwner(slot, playerId, name) {
    const region = getRegion(slot.region);
    if (!region || !region.owners.includes(playerId)) return;
    removeOwner(slot.region, playerId);
    addOwner(slot.region, playerId, name);
}

/**
 * A new space. `cell` ({ cell: {x, z}, groundY }) makes it a cell space - every space placed
 * since cells exist is one; min/max is then its starting build area.
 */
export function createPlot(dimId, min, max, price, field = 1, cell = undefined) {
    const id = store.data.nextId;
    const region = `plot_${id}`;
    if (getRegion(region)) deleteRegion(region); // leftover from a space removed by hand
    const res = createRegion(region, dimId, min, max);
    if (!res.ok) return { ok: false, error: res.error };
    store.data.nextId = id + 1;
    const slot = {
        id,
        field,
        num: nextNumIn(field),
        region,
        dim: typeof dimId === "string" ? dimId : dimId.id,
        min: { ...res.region.min },
        max: { ...res.region.max },
        price: Math.max(0, roundMoney(price ?? cfg().defaultPrice) || 0), // cents allowed
        trusted: [],
        clean: false, // nothing has been cleared/templated into it yet
    };
    if (cell) {
        slot.cell = { x: cell.cell.x, z: cell.cell.z };
        slot.groundY = cell.groundY;
        slot.level = 0;
        slot.legacy = false;
    }
    store.data.list.push(slot);
    applyRegionRules(slot);
    touch();
    return { ok: true, plot: slot };
}

export function deletePlot(slot) {
    const list = store.data.list;
    const i = list.indexOf(slot);
    if (i < 0) return false;
    list.splice(i, 1);
    deleteRegion(slot.region);
    touch();
    return true;
}

export function setPlotPrice(slot, price) {
    slot.price = Math.max(0, roundMoney(price) || 0);
    touch();
}

/** Hand the space to a player (the blocks are moved by jobs.js, not here). */
export function setHolder(slot, playerId, playerName, trusted, home) {
    slot.ownerId = playerId;
    slot.ownerName = playerName;
    slot.trusted = trusted ? trusted.map((t) => ({ id: t.id, name: t.name })) : [];
    slot.home = home ? { ...home } : undefined;
    slot.since = Date.now();
    slot.pending = false;
    slot.savedForUnload = false;
    slot.dirty = false;
    syncRegionOwners(slot);
    touch();
}

/** Free the space again. Only ever called after a successful save + clear. */
export function clearHolder(slot) {
    // A free space is back at the base width - once its blocks are restored: a space freed with
    // its build still standing (reset.js, chunks unloaded) keeps the wide area until restore.js
    // has cleared it, so the fallback clear reaches everything that was built.
    if (isCellSlot(slot) && slot.clean) setBuildArea(slot, baseArea(slot), 0);
    slot.ownerId = undefined;
    slot.ownerName = undefined;
    slot.trusted = [];
    slot.since = undefined;
    slot.home = undefined;
    slot.pending = false;
    slot.savedForUnload = false;
    slot.dirty = false;
    slot.lastSave = undefined;
    syncRegionOwners(slot);
    touch();
}

// An admin can delete a space's region with /rg delete, which would leave it silently
// unprotected — the worst possible outcome for a claim system. So the region is re-created
// instead of dropping the space: the holder keeps their build, and the admin can still delete the
// space itself through Admin > Plots > Spaces or /plotadmin delete.
export function reconcileRegions() {
    const known = new Set(listRegions().map((r) => r.name.toLowerCase()));
    let fixed = 0;
    for (const slot of store.data.list) {
        if (known.has(slot.region.toLowerCase())) continue;
        const res = createRegion(slot.region, slot.dim, slot.min, slot.max);
        if (!res.ok) continue;
        applyRegionRules(slot);
        syncRegionOwners(slot);
        fixed++;
    }
    if (fixed) console.warn(`[SkyGen] plots: re-created ${fixed} missing space region(s).`);
    return fixed;
}

// ---------------------------------------------------------------------------------------------
// Cells (cells.js has the geometry)
// ---------------------------------------------------------------------------------------------

/** A space's own base width (Admin > Plots > the plot's config), else the global one. */
export function baseWidthOf(slot) {
    const own = Math.floor(Number(slot?.baseWidth));
    const size = plotSize();
    return Number.isFinite(own) && own >= 1 && own <= CELL ? { x: own, z: own } : { x: size.x, z: size.z };
}

/** The base build area (of this space, or the global one), centred in a cell. */
export function baseArea(slot) {
    const w = baseWidthOf(slot);
    return centredArea(w.x, w.z);
}

/** An admin's per-space base width (undefined = follow the global one). A free space follows it. */
export function setBaseWidth(slot, width) {
    const w = Math.floor(Number(width));
    slot.baseWidth = Number.isFinite(w) && w >= 1 && w <= CELL ? w : undefined;
    if (isCellSlot(slot) && !slot.ownerId && !slot.reserved) setBuildArea(slot, baseArea(slot), 0);
    touch();
}

/** Admin: a space's own name ("" = back to "Plots <field> #<n>") and whether players may claim it. */
export function setPlotLabel(slot, label) {
    const clean = String(label ?? "").replace(/§./g, "").trim().slice(0, 20);
    slot.label = clean || undefined;
    touch();
}

export function setClaimable(slot, on) {
    slot.noClaim = on ? undefined : true;
    touch();
}

/**
 * Move a cell space's build area (and its region) to this area of its cell, at this upgrade level
 * (undefined = keep slot.level). The region's bottom follows the level: groundY-6-level, never
 * under the world floor (on low ground the ground stops there - cells.js).
 */
export function setBuildArea(slot, area, level) {
    if (level !== undefined) slot.level = levelOf(level);
    const ideal = areaBox(slot, area, slot.level);
    const box = clipToWorld(ideal, slot.dim) ?? ideal;
    slot.min = box.min;
    slot.max = box.max;
    if (getRegion(slot.region)) redefineRegion(slot.region, slot.dim, box.min, box.max);
    touch();
}

// world/zones.js — "Protected Zones": the model behind the friendly front end in zones_menu.js.
// A zone IS a region. Nothing here forks the protection engine: it only owns the protective
// defaults, the box maths and the player-facing wording, and then writes ordinary region flags
// that world/protect.js enforces exactly as it always has. /rg still edits the same records.
//
// Nothing in this file touches the world except through a dimension handed in by the caller, so
// every export is safe to call from anywhere.
import { warnThrottled } from "../core/events.js";
import { clamp, floorVec } from "../core/util.js";
import { createRegion, getRegion, listRegions, redefineRegion, setFlag } from "./regions.js";

// plots/ names its spaces "plot_<id>" and manages them from its own menu. They are regions, but
// they are not zones, and an owner scrolling a zone list does not want fifty of them in it.
const PLOT_PREFIX = "plot_";

export function isPlotRegion(region) {
    return region.name.startsWith(PLOT_PREFIX);
}

export function listZones() {
    return listRegions().filter((r) => !isPlotRegion(r));
}

export function countPlotRegions() {
    return listRegions().filter(isPlotRegion).length;
}

// The zones in one dimension. The Zone Wand outlines the nearby ones while it is held.
export function zonesIn(dimId) {
    return listRegions(dimId).filter((r) => !isPlotRegion(r));
}

function boxVolume(r) {
    return (r.max.x - r.min.x + 1) * (r.max.y - r.min.y + 1) * (r.max.z - r.min.z + 1);
}

function holds(r, pos) {
    return (
        pos.x >= r.min.x && pos.x <= r.max.x &&
        pos.y >= r.min.y && pos.y <= r.max.y &&
        pos.z >= r.min.z && pos.z <= r.max.z
    );
}

// The zone (never a plot space) at a block, by the rule regionAt() uses: highest priority first,
// then the smaller box. regionAt() itself is no good here - a plot space sitting inside a zone
// would win, and a sneak-tap with the Zone Wand must open the ZONE's menu.
export function zoneAt(dimension, pos) {
    let best;
    for (const r of zonesIn(dimension.id)) {
        if (!holds(r, pos)) continue;
        if (!best || r.priority > best.priority || (r.priority === best.priority && boxVolume(r) < boxVolume(best))) best = r;
    }
    return best;
}

// The Rules form, in the order it is shown. Every label is written for the person running the
// server, not for the flag it happens to set. `invert: true` means the toggle reads the opposite
// way round to the stored flag ("players can be hurt" is ON when `invincible` is not set).
//
// The two damage rules carry their own honesty note: world/protect.js enforces them with effects
// applied on a 10-tick sweep, which is a strong deterrent, not a hard cancellation.
export const ZONE_RULES = [
    { flag: "build", label: "Players can break and place blocks" },
    { flag: "interact", label: "Doors, buttons and levers work" },
    {
        flag: "containers",
        label: "Chests and other storage can be opened\n§7Turn this off on a spawn build so the doors still work but nobody empties the chests.",
    },
    {
        flag: "pvp",
        label: "PvP allowed\n§7Off applies a weakness effect twice a second — it discourages fights, it cannot truly block a hit.",
    },
    {
        flag: "invincible",
        label: "Players can be hurt here\n§7Off applies a resistance effect twice a second — it cannot stop fall, void, fire or drowning damage.",
        invert: true,
    },
    { flag: "explosions", label: "Explosions damage blocks" },
    { flag: "gens", label: "Players can place gens here" },
];

// What a brand-new zone starts as, in toggle terms: locked down for building, explosions and gens,
// while doors/chests keep working and the damage rules are left exactly as the world already is.
export const FRESH_RULES = {
    build: false,
    interact: true,
    containers: true,
    pvp: true,
    invincible: true,
    explosions: false,
    gens: false,
};

// Is this rule's toggle ON for this region? An unset flag means "allowed" in the region store, so
// an unset flag always reads as the permissive side of the toggle.
export function ruleOn(region, rule) {
    const value = region.flags[rule.flag];
    return rule.invert ? value !== true : value !== false;
}

// Write the six rule toggles back. A rule left ON is CLEARED rather than stored as `true`: the
// store already treats missing as allowed, and /rg info then lists only what this zone changes.
export function applyRules(name, values) {
    for (const rule of ZONE_RULES) {
        const on = !!values[rule.flag];
        if (rule.invert) setFlag(name, rule.flag, on ? undefined : true);
        else setFlag(name, rule.flag, on ? undefined : false);
    }
}

// One short line for a zone list row: what this zone actually stops.
export function blockedSummary(region) {
    const out = [];
    if (region.flags.build === false) out.push("no building");
    if (region.flags.interact === false) out.push("no doors or chests");
    else if (region.flags.containers === false) out.push("no opening chests");
    if (region.flags.pvp === false) out.push("no PvP");
    if (region.flags.invincible === true) out.push("no damage");
    if (region.flags.explosions === false) out.push("no explosions");
    if (region.flags.gens === false) out.push("no gens");
    return out.length ? out.join(" · ") : "nothing blocked yet";
}

// Two clicks on the ground mark out a flat slab. Stretching it over the whole column is what makes
// a zone behave the way an owner expects: nobody tunnels under the spawn or builds above it.
export function skyToVoid(dimension, min, max) {
    const range = dimension.heightRange;
    return { min: { ...min, y: range.min }, max: { ...max, y: range.max - 1 } };
}

export function isFullHeight(dimension, region) {
    const range = dimension.heightRange;
    return region.min.y <= range.min && region.max.y >= range.max - 1;
}

// "Around me": a square footprint of side 2r+1 centred on the admin. Without sky-to-void the box
// is a cube, so the slider means the same thing in every direction.
export function boxAround(dimension, location, radius) {
    const c = floorVec(location);
    const range = dimension.heightRange;
    const r = Math.max(1, Math.trunc(radius));
    return {
        min: { x: c.x - r, y: clamp(c.y - r, range.min, range.max - 1), z: c.z - r },
        max: { x: c.x + r, y: clamp(c.y + r, range.min, range.max - 1), z: c.z + r },
    };
}

// Region names cannot contain spaces, but an owner typing "main spawn" should get a zone, not a
// parser error: fold whitespace into underscores and let the caller report the name that was used.
export function cleanZoneName(text) {
    return String(text ?? "").trim().replace(/\s+/g, "_");
}

/**
 * Create a zone and protect it immediately.
 * @param {any} [rules] the six rule toggles, in Rules-form shape; defaults to FRESH_RULES.
 * @returns {{ ok: boolean, error?: string, region?: any, name?: string, renamed?: boolean }}
 */
export function createZone(name, dimension, min, max, rules = FRESH_RULES) {
    const clean = cleanZoneName(name);
    if (!clean) return { ok: false, error: "Give the zone a name first — an empty name cannot be saved." };
    if (getRegion(clean)) return { ok: false, error: `A zone called "${clean}" already exists. Pick a different name.` };
    const made = createRegion(clean, dimension, min, max);
    if (!made.ok) return made;
    applyRules(clean, rules);
    return { ok: true, region: made.region, name: clean, renamed: clean !== String(name ?? "").trim() };
}

// Where to put someone who asked to be taken to a region. A sky-to-void box's top is the build
// limit, so aiming at it would drop them out of the sky: land on the surface inside the region
// instead, and only fall back to the top of the box when the column says nothing useful.
// getTopmostBlock is /*NO-READONLY*/ - callers must be in a normal context, not a before event.
export function landingY(dimension, x, z, region) {
    const range = dimension.heightRange;
    try {
        const top = dimension.getTopmostBlock({ x, z });
        if (top) return clamp(top.location.y + 1, region.min.y, region.max.y);
    } catch (e) {
        warnThrottled("zones.teleport.topmost", e);
    }
    return clamp(region.max.y, range.min, range.max - 1);
}

// The middle of a region, at a height that is safe to arrive at.
export function landingSpot(dimension, region) {
    const x = Math.floor((region.min.x + region.max.x) / 2);
    const z = Math.floor((region.min.z + region.max.z) / 2);
    return { x: x + 0.5, y: landingY(dimension, x, z, region), z: z + 0.5 };
}

// Move a zone onto a new box. A zone that reached sky to void keeps doing so, because an owner
// re-marking a footprint on the ground is not asking for the air above it to be given back.
export function resizeZone(name, dimension, min, max, keepFullHeight) {
    const box = keepFullHeight ? skyToVoid(dimension, min, max) : { min, max };
    return redefineRegion(name, dimension, box.min, box.max);
}

// world/zonewand.js — the Zone Wand (sg:zone_wand). Protected Zones are marked out by clicking
// blocks, never by typing coordinates. Admins only: for anyone else it is an ordinary item and
// they play exactly as they would holding a stick.
//
//   left-click a block             corner 1
//   right-click a block            corner 2
//   sneak + right-click a block    inside a zone: that zone's menu · elsewhere: make a zone of the box
//   use in the air (sneak or not)  the Protected Zones menu
//
// The click wiring is the one proven in we/selection.js and plots/wand.js: the item cannot break
// blocks in creative (can_destroy_in_creative=false), so a creative left click only ever reaches us
// as entityHitBlock, and one left click can arrive twice (break + hit) - hence the dedupe.
//
// zones_menu.js imports this file for its side effects and hands its screens over through
// setZoneWandMenus(); importing the menus from here would make an import cycle.
import { ItemStack, system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every, onBreakBefore, onInteractBefore, onItemUseBefore, PRIORITY, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { flow, info, ok, sound } from "../core/ui.js";
import { clamp, floorVec, maxVec, minVec } from "../core/util.js";
import { suspendHud } from "../hud/hud.js";
import { zoneAt, zonesIn } from "./zones.js";

export const ZONE_WAND_ID = "sg:zone_wand";

export const ZONE_WAND_HELP =
    "§fLeft-click§7 a block for one corner, §fright-click§7 the opposite corner, then §fsneak + right-click§7 to make the zone. " +
    "§fSneak + right-click§7 inside a zone opens that zone; §fuse the wand in the air§7 for the Protected Zones menu.";

// ---------------------------------------------------------------------------------------------
// State. Memory only, like the WorldEdit selection: forgotten when the admin leaves.
// ---------------------------------------------------------------------------------------------

// playerId -> Map(dimId -> { a, b }). Keyed by dimension so a box marked in the overworld is
// never offered in the nether, and a trip through a portal does not wipe the overworld box.
const selections = new Map();
const fullHeight = new Map(); // playerId -> the admin's last "Protect from sky to void" answer
const lastPick = new Map(); // playerId -> { tick, key } - break + entityHitBlock can both fire
const lastTouch = new Map(); // playerId -> tick of the last right-click on a block

/** @type {Record<string, Function>} */
let screens = {};

// { main(player), zone(player, name), create(player, { dimension, min, max }) } from zones_menu.js
export function setZoneWandMenus(s) {
    screens = s;
}

function cornersOf(player, dimId = player.dimension.id) {
    return selections.get(player.id)?.get(dimId);
}

function boxOf(s) {
    if (!s?.a || !s?.b) return undefined;
    return { min: minVec(s.a, s.b), max: maxVec(s.a, s.b) };
}

/**
 * The admin's Zone Wand box in the dimension they are standing in: both corners set, integer
 * coordinates, min <= max on every axis.
 * @returns {{ dimension: any, min: any, max: any } | undefined}
 */
export function getZoneSelection(player) {
    const box = boxOf(cornersOf(player));
    return box && { dimension: player.dimension, min: box.min, max: box.max };
}

export function clearZoneSelection(player, dimId = player.dimension.id) {
    selections.get(player.id)?.delete(dimId);
}

// The preview shows what the create form will make, so it follows that form's "Protect from sky
// to void" toggle: on (the form's default) until the admin turns it off, and back on next session.
export function wantsFullHeight(player) {
    return fullHeight.get(player.id) ?? true;
}

export function rememberFullHeight(player, on) {
    fullHeight.set(player.id, !!on);
}

world.afterEvents.playerLeave.subscribe((ev) => {
    selections.delete(ev.playerId);
    fullHeight.delete(ev.playerId);
    lastPick.delete(ev.playerId);
    lastTouch.delete(ev.playerId);
});

// ---------------------------------------------------------------------------------------------
// Handing the wand over
// ---------------------------------------------------------------------------------------------

export function hasZoneWand(player) {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return false;
    for (let i = 0; i < container.size; i++) {
        if (container.getItem(i)?.typeId === ZONE_WAND_ID) return true;
    }
    return false;
}

export function giveZoneWand(player) {
    const stack = new ItemStack(ZONE_WAND_ID, 1);
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

// Returns true when a wand was actually handed over, so a help screen can say so.
export function giveZoneWandIfMissing(player) {
    if (hasZoneWand(player)) return false;
    giveZoneWand(player);
    return true;
}

command({ name: "zonewand", description: "Get the Zone Wand: click two corners to make a protected zone", permission: "admin" }, (ctx) => {
    giveZoneWand(ctx.player);
    ok(ctx.player, "Here is your §cZone Wand§a.");
    info(ctx.player, ZONE_WAND_HELP);
});

// ---------------------------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------------------------

// When the scoreboard is in action-bar mode its 10-tick refresh would wipe this within half a
// second; suspendHud() makes it stand aside for three (it is a no-op in title mode).
function actionBar(player, text) {
    try {
        suspendHud(player, 60);
        player.onScreenDisplay.setActionBar(text);
    } catch (e) {
        warnThrottled("zones.wand.actionbar", e);
    }
}

function sizeText(box) {
    return `${box.max.x - box.min.x + 1} x ${box.max.y - box.min.y + 1} x ${box.max.z - box.min.z + 1}`;
}

// dimId is the dimension of the block that was clicked, read in the event itself.
function setCorner(player, which, pos, dimId) {
    if (!player.isValid) return;
    let byDim = selections.get(player.id);
    if (!byDim) {
        byDim = new Map();
        selections.set(player.id, byDim);
    }
    const s = byDim.get(dimId) ?? { a: undefined, b: undefined };
    if (which === 1) s.a = pos;
    else s.b = pos;
    byDim.set(dimId, s);
    sound(player, "random.click", which === 1 ? 1 : 1.3);
    const box = boxOf(s);
    if (box) actionBar(player, `§aZone selection §f${sizeText(box)}§a - sneak + use the wand to make it a zone`);
    else if (which === 1) actionBar(player, "§eCorner 1 set§7 - right-click the opposite corner");
    else actionBar(player, "§eCorner 2 set§7 - left-click the opposite corner");
}

// Every screen goes through flow() so a player quitting mid-form cannot leak a rejection. A screen
// that was never wired up is a packaging bug: say so in the log rather than do nothing silently.
function openScreen(player, key, ...args) {
    const open = screens[key];
    if (!open) {
        warnThrottled("zones.wand.menus", new Error(`the Zone Wand's "${key}" screen is not wired up`));
        return;
    }
    flow(player, (p) => open(p, ...args));
}

function sneakTap(player, pos) {
    if (!player.isValid) return;
    const zone = zoneAt(player.dimension, pos);
    if (zone) return openScreen(player, "zone", zone.name);
    const sel = getZoneSelection(player);
    if (sel) return openScreen(player, "create", sel);
    actionBar(player, "§eMark the area first§7 - left-click one corner, right-click the opposite corner");
}

// One left click can arrive as playerBreakBlock AND entityHitBlock; only react to the first.
function debounced(player, pos) {
    const key = `${pos.x},${pos.y},${pos.z}`;
    const prev = lastPick.get(player.id);
    const now = system.currentTick;
    if (prev && prev.key === key && now - prev.tick < 6) return true;
    lastPick.set(player.id, { tick: now, key });
    return false;
}

// Reach is about 5 blocks in creative; 6 gives a little slack without swallowing air clicks.
function aimedAtBlock(player) {
    try {
        return !!player.getBlockFromViewDirection({ maxDistance: 6 })?.block;
    } catch {
        return false; // no block to report is the same answer as "not aimed at one"
    }
}

function holdingWand(player) {
    try {
        const container = player.getComponent("minecraft:inventory")?.container;
        return container?.getItem(player.selectedSlotIndex)?.typeId === ZONE_WAND_ID;
    } catch {
        return false; // a player mid-leave has no inventory to read; they are not holding anything
    }
}

// Survival-style breaking. In creative the item cannot break blocks, so this never fires there
// and the entityHitBlock subscription below does the work instead.
onBreakBefore(
    PRIORITY.WAND,
    (ev) => {
        if (ev.itemStack?.typeId !== ZONE_WAND_ID) return false;
        const player = ev.player;
        if (!isAdmin(player)) return false; // an ordinary item for everyone else: their break goes ahead
        ev.cancel = true; // the wand never breaks what it marks
        const pos = floorVec(ev.block.location);
        if (debounced(player, pos)) return true;
        const dimId = ev.block.dimension.id;
        system.run(() => setCorner(player, 1, pos, dimId));
        return true;
    },
    "zones.wand.break",
);

onInteractBefore(
    PRIORITY.WAND,
    (ev) => {
        if (ev.itemStack?.typeId !== ZONE_WAND_ID) return false;
        const player = ev.player;
        if (!isAdmin(player)) return false;
        ev.cancel = true; // marking a corner on a door or a chest must not also open it
        if (!ev.isFirstEvent) return true; // fires every tick while the button is held
        const pos = floorVec(ev.block.location);
        const dimId = ev.block.dimension.id;
        lastTouch.set(player.id, system.currentTick);
        const sneaking = player.isSneaking;
        system.run(() => (sneaking ? sneakTap(player, pos) : setCorner(player, 2, pos, dimId)));
        return true;
    },
    "zones.wand.interact",
);

onItemUseBefore(
    PRIORITY.WAND,
    (ev) => {
        if (ev.itemStack?.typeId !== ZONE_WAND_ID) return false;
        const player = ev.source;
        if (!isAdmin(player)) return false;
        ev.cancel = true;
        // "Use in the air": a tap aimed at a block is a corner or a sneak-tap, not the menu.
        // itemUse and playerInteractWithBlock can fire in either order for one tap, so check both
        // recent-click stamps and whether a block is actually within reach.
        const now = system.currentTick;
        if (now - (lastTouch.get(player.id) ?? -100) < 4) return true;
        if (now - (lastPick.get(player.id)?.tick ?? -100) < 4) return true;
        if (aimedAtBlock(player)) return true;
        system.run(() => player.isValid && openScreen(player, "main"));
        return true;
    },
    "zones.wand.itemUse",
);

// Creative left click. The wand cannot break blocks there, so this is the only signal we get.
world.afterEvents.entityHitBlock.subscribe((ev) => {
    try {
        const player = ev.damagingEntity;
        if (player?.typeId !== "minecraft:player") return;
        if (!holdingWand(player) || !isAdmin(player)) return;
        const pos = floorVec(ev.hitBlock.location);
        if (debounced(player, pos)) return;
        setCorner(player, 1, pos, ev.hitBlock.dimension.id);
    } catch (e) {
        warnThrottled("zones.wand.hitBlock", e);
    }
});

// ---------------------------------------------------------------------------------------------
// The preview: while an admin holds the wand, their box and the zones around them, in particles
// only they can see. Decoration only - a failure is logged, never thrown.
// ---------------------------------------------------------------------------------------------

const SELECTION_PARTICLE = "minecraft:endrod";
const ZONE_PARTICLE = "minecraft:villager_happy"; // a different, fainter mark for what exists already
export const SELECTION_PARTICLES = 150; // the admin's own box, per refresh
export const ZONE_PARTICLES = 48; // one nearby zone
export const NEARBY_PARTICLES = 144; // every nearby zone together
export const MAX_PARTICLES = SELECTION_PARTICLES + NEARBY_PARTICLES; // per admin, per refresh
const NEARBY_BLOCKS = 48;
// A sky-to-void column is 384 blocks tall. Spread 150 particles over all of it and every edge
// near the admin thins to nothing, so the posts are drawn this far above and below them instead.
const COLUMN_REACH = 24;

// Axis-aligned segments outlining a footprint: a ring at each height in `levels`, plus the four
// corner posts from yLo to yHi. lo/hi are world-space corners (a block box's max + 1).
function frame(lo, hi, levels, yLo, yHi) {
    const out = [];
    for (const y of levels) {
        for (const z of [lo.z, hi.z]) out.push({ x: lo.x, y, z, axis: "x", length: hi.x - lo.x });
        for (const x of [lo.x, hi.x]) out.push({ x, y, z: lo.z, axis: "z", length: hi.z - lo.z });
    }
    if (yHi > yLo) {
        for (const x of [lo.x, hi.x]) {
            for (const z of [lo.z, hi.z]) out.push({ x, y: yLo, z, axis: "y", length: yHi - yLo });
        }
    }
    return out;
}

function along(s, t) {
    /** @type {any} */
    const p = { x: s.x, y: s.y, z: s.z };
    p[s.axis] += t;
    return p;
}

// Evenly spaced points along the segments, never more than `cap`. Each segment keeps both of its
// ends (2 per segment are reserved for them), so even a thinned-out outline marks every corner.
export function framePoints(segments, cap) {
    if (!segments.length || cap < 1) return [];
    let total = 0;
    for (const s of segments) total += s.length;
    const step = Math.max(1, Math.ceil(total / Math.max(1, cap - 2 * segments.length)));
    const out = [];
    for (const s of segments) {
        for (let t = 0; t < s.length; t += step) out.push(along(s, t));
        out.push(along(s, s.length));
    }
    return out.length > cap ? out.slice(0, cap) : out;
}

function selectionFrame(player, s) {
    const box = boxOf(s);
    if (!box) {
        // One corner so far: mark that block so the admin can see where they started.
        const c = s.a ?? s.b;
        return frame(c, { x: c.x + 1, y: c.y + 1, z: c.z + 1 }, [c.y, c.y + 1], c.y, c.y + 1);
    }
    const lo = box.min;
    const hi = { x: box.max.x + 1, y: box.max.y + 1, z: box.max.z + 1 };
    if (!wantsFullHeight(player)) return frame(lo, hi, [lo.y, hi.y], lo.y, hi.y);
    // Sky to void: the rings stay on the layers that were clicked and the corner posts run up and
    // down past the admin, so it reads as a column without thinning the footprint away.
    const range = player.dimension.heightRange;
    const feet = Math.floor(player.location.y);
    const yLo = clamp(Math.min(feet - COLUMN_REACH, lo.y), range.min, range.max);
    const yHi = clamp(Math.max(feet + COLUMN_REACH, hi.y), range.min, range.max);
    return frame(lo, hi, [lo.y, hi.y], yLo, yHi);
}

// Only the slice of a zone near the admin; a ring at its floor/ceiling when those are in view,
// otherwise one ring at the admin's own height so the footprint still shows.
function zoneFrame(r, feet) {
    const lo = r.min;
    const hi = { x: r.max.x + 1, y: r.max.y + 1, z: r.max.z + 1 };
    const yLo = Math.max(lo.y, feet - COLUMN_REACH);
    const yHi = Math.min(hi.y, feet + COLUMN_REACH);
    const levels = [lo.y, hi.y].filter((y) => y >= yLo && y <= yHi);
    if (!levels.length) levels.push(clamp(feet, lo.y, hi.y));
    return frame(lo, hi, levels, yLo, yHi);
}

function gap(v, lo, hi) {
    return v < lo ? lo - v : v > hi ? v - hi : 0;
}

function nearbyZonePoints(player) {
    const loc = player.location;
    const near = [];
    for (const r of zonesIn(player.dimension.id)) {
        const d = Math.hypot(gap(loc.x, r.min.x, r.max.x + 1), gap(loc.y, r.min.y, r.max.y + 1), gap(loc.z, r.min.z, r.max.z + 1));
        if (d <= NEARBY_BLOCKS) near.push({ r, d });
    }
    near.sort((a, b) => a.d - b.d); // the closest zones get the particles when there are many
    const feet = Math.floor(loc.y);
    const out = [];
    for (const { r } of near) {
        const room = Math.min(ZONE_PARTICLES, NEARBY_PARTICLES - out.length);
        if (room < 8) break;
        out.push(...framePoints(zoneFrame(r, feet), room));
    }
    return out;
}

function spawnAll(player, id, points) {
    try {
        for (const p of points) player.spawnParticle(id, p);
    } catch (e) {
        warnThrottled(`zones.wand.particles(${id})`, e);
    }
}

function drawFor(player) {
    const s = cornersOf(player);
    if (s && (s.a || s.b)) spawnAll(player, SELECTION_PARTICLE, framePoints(selectionFrame(player, s), SELECTION_PARTICLES));
    spawnAll(player, ZONE_PARTICLE, nearbyZonePoints(player));
}

// Checked every refresh, so putting the wand away (or losing admin) stops the drawing at once.
every(10, "zones.wand.draw", () => {
    for (const player of world.getAllPlayers()) {
        if (!isAdmin(player) || !holdingWand(player)) continue;
        drawFor(player);
    }
});

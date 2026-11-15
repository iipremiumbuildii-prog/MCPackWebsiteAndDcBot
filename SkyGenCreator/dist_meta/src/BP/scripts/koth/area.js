// koth/area.js - how an admin marks out a hill or an AFK zone, and the protected zone it becomes.
// House rule (same as world/zones_menu.js): NOTHING asks for coordinates. An area is the Zone Wand
// box (two clicks) or a square "around me" from a radius slider.
//
// Every hill / AFK zone is also made an ordinary protected zone through world/zones.js, so the one
// protection engine enforces it and the owner can see and edit it under Protected Zones:
//   hill:     no building, no explosions, no gens, PvP ON, players can be hurt
//   AFK zone: no building, no explosions, no gens, PvP OFF, no damage (a safe zone)
// It gets priority 10, so a hill inside a PvP-off spawn zone really is PvP-on (regionAt() picks the
// highest priority first).
import { world } from "@minecraft/server";
import { menu, modal } from "../core/ui.js";
import { deleteRegion, getRegion, setPriority } from "../world/regions.js";
import { boxAround, cleanZoneName, createZone, FRESH_RULES, landingSpot } from "../world/zones.js";
import { clearZoneSelection, getZoneSelection, giveZoneWandIfMissing, ZONE_WAND_HELP } from "../world/zonewand.js";

export const HEADROOM = 3; // blocks above the clicked (floor) blocks that still count as "on" it
export const ZONE_PRIORITY = 10;
export const HILL_RULES = { ...FRESH_RULES, pvp: true, invincible: true }; // "can be hurt" ON
export const SAFE_RULES = { ...FRESH_RULES, pvp: false, invincible: false }; // no PvP, no damage

// The Zone Wand box, with standing room above it: both clicks are normally on the floor, and a
// player standing there has their feet one block higher.
export function wandArea(player) {
    const sel = getZoneSelection(player);
    if (!sel) return undefined;
    const top = sel.dimension.heightRange.max - 1;
    return { dimension: sel.dimension, min: sel.min, max: { ...sel.max, y: Math.min(top, sel.max.y + HEADROOM) }, fromWand: true };
}

export function aroundArea(player, radius) {
    const box = boxAround(player.dimension, player.location, radius);
    return { dimension: player.dimension, min: box.min, max: box.max, fromWand: false };
}

export function sizeText(area) {
    return `${area.max.x - area.min.x + 1} x ${area.max.z - area.min.z + 1}`;
}

function openWandHelp(player, what, back) {
    const gave = giveZoneWandIfMissing(player);
    return menu(player, {
        title: "No selection yet",
        body:
            `§7Hold the §cZone Wand§7. §fLeft-click§7 one corner of the ${what} and §fright-click§7 the opposite corner ` +
            "(click the floor blocks - the area covers them and 3 blocks of standing room above), then come back here.\n\n" +
            (gave ? "§aThe Zone Wand is in your inventory now.\n\n" : "§7You already have the Zone Wand.\n\n") +
            `§8${ZONE_WAND_HELP}`,
        buttons: [],
        back,
    });
}

/**
 * "Where is it?" - the Zone Wand box or a square around the admin. Calls done(area) with
 * { dimension, min, max, fromWand }; the caller decides what the area becomes.
 * @param {any} player
 * @param {{ what: string, radius: [number, number, number], back: Function, done: (area: any) => any }} opts
 */
export function pickArea(player, { what, radius, back, done }) {
    const again = () => pickArea(player, { what, radius, back, done });
    const sel = wandArea(player);
    return menu(player, {
        title: `Where is the ${what}?`,
        body: "§7Pick how to mark it out. You never have to type coordinates.",
        buttons: [
            {
                text: sel ? `From my wand selection\n§r§8${sizeText(sel)} blocks` : "From my wand selection\n§r§8two Zone Wand clicks",
                icon: "textures/ui/icon_recipe_construction",
                run: () => {
                    const area = wandArea(player);
                    return area ? done(area) : openWandHelp(player, what, again);
                },
            },
            {
                text: "Around me\n§r§8a square around you",
                icon: "textures/ui/op",
                run: async () => {
                    const res = await modal(player, {
                        title: `${what} around me`,
                        fields: [{ key: "radius", type: "slider", label: "How far out from you, in blocks", min: radius[0], max: radius[1], value: radius[2] }],
                    });
                    if (!res) return again();
                    return done(aroundArea(player, res.radius));
                },
            },
        ],
        back,
    });
}

// "koth_main_hill", "koth_main_hill_2"... - a region name that is free right now.
function freeZoneName(prefix, name) {
    const slug = String(name ?? "")
        .toLowerCase()
        .replace(/§./g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 20);
    const base = cleanZoneName(`${prefix}_${slug || "area"}`);
    if (!getRegion(base)) return base;
    for (let n = 2; n < 1000; n++) if (!getRegion(`${base}_${n}`)) return `${base}_${n}`;
    return `${base}_${Date.now() % 100000}`;
}

/** Make the protected zone for a new hill / AFK zone. @returns {{ ok: boolean, error?: string, name?: string }} */
export function protectArea(prefix, name, area, rules) {
    const zoneName = freeZoneName(prefix, name);
    const made = createZone(zoneName, area.dimension, area.min, area.max, rules);
    if (!made.ok) return { ok: false, error: made.error };
    setPriority(made.name, ZONE_PRIORITY);
    return { ok: true, name: made.name };
}

// The Zone Wand box is used up once something is made from it (as it is for a Protected Zone).
export function useUpWand(player, area) {
    if (area.fromWand) clearZoneSelection(player, area.dimension.id);
}

export function unprotect(zoneName) {
    if (zoneName && getRegion(zoneName)) deleteRegion(zoneName);
}

export function cleanName(raw, max = 24) {
    return String(raw ?? "")
        .replace(/[\r\n\t]+/g, " ")
        .replace(/§./g, "")
        .trim()
        .slice(0, max);
}

// "120, 64, -40 in the overworld" - where a hill / AFK zone is, for lists and the player view.
export function whereText(box) {
    const x = Math.floor((box.min.x + box.max.x) / 2);
    const z = Math.floor((box.min.z + box.max.z) / 2);
    return `${x}, ${box.min.y}, ${z} in the ${String(box.dim).replace("minecraft:", "").replace("_", " ")}`;
}

// A world/warps.js teleport destination in the middle of the box, on its floor. landingSpot() reads
// the column (getTopmostBlock), so this is called from a form button, never from a before event.
export function destOf(box) {
    const dimension = world.getDimension(box.dim);
    return { dim: box.dim, pos: landingSpot(dimension, box), rot: { x: 0, y: 0 } };
}

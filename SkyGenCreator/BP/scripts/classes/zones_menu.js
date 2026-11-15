// classes/zones_menu.js - the Class Zones screens (the model and the keep-out are in zones.js).
//   openClassZonesAdmin(player, back)  admins: the 7 classes and their zone status; per class: set the
//                                      box from the selection, set the teleport where you stand, clear.
//   openClassZone(player, back)        players: go to your class's zone (testers: any class's zone).
// House rule, as in Protected Zones: nothing asks for coordinates. The box is the Zone Wand selection
// (world/zonewand.js) or, failing that, the WorldEdit selection; the teleport point is where the admin
// stands, facing where they face.
import { world } from "@minecraft/server";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, info, menu, ok } from "../core/ui.js";
import { floorVec, prettyId } from "../core/util.js";
import { getSelection } from "../we/selection.js";
import { listRegions } from "../world/regions.js";
import { getSpawn } from "../world/warps.js";
import { isFullHeight, isPlotRegion, skyToVoid } from "../world/zones.js";
import { clearZoneSelection, getZoneSelection, giveZoneWandIfMissing } from "../world/zonewand.js";
import { CLASSES, classById } from "./data.js";
import { getClassId } from "./state.js";
import { isTester } from "./testers.js";
import { classZoneOf, clearClassZone, holds, setZoneBox, setZoneTeleport, standable, teleportToClassZone } from "./zones.js";

const WAND_ICON = "textures/ui/icon_recipe_construction";
const TP_ICON = "textures/ui/worldsIcon";

// The area an admin has marked: the Zone Wand's box first, the WorldEdit selection as the fallback
// (the same order as Protected Zones). `zoneWand` says the box is the Zone Wand's, used up once set.
function markedArea(player) {
    const own = getZoneSelection(player);
    if (own) return { ...own, zoneWand: true };
    const we = getSelection(player);
    return we && { ...we, zoneWand: false };
}

function sizeText(box) {
    return `${box.max.x - box.min.x + 1} x ${box.max.y - box.min.y + 1} x ${box.max.z - box.min.z + 1}`;
}

const place = (dimId) => prettyId(dimId);

/** One short status line for a class's button: what is set. */
export function zoneStatus(classId) {
    const z = classZoneOf(classId);
    if (z?.box && z?.tp) return "box + teleport";
    if (z?.box) return "box, no teleport";
    if (z?.tp) return "teleport, no box";
    return "not set";
}

function plotSpacesIn(box) {
    return listRegions(box.dim).filter(
        (r) => isPlotRegion(r) && r.min.x <= box.max.x && r.max.x >= box.min.x && r.min.y <= box.max.y && r.max.y >= box.min.y && r.min.z <= box.max.z && r.max.z >= box.min.z,
    ).length;
}

function spawnInside(box) {
    const s = getSpawn();
    return !!s && s.dim === box.dim && holds(box, floorVec(s.pos));
}

// What an admin should know about a zone that is set but may not do what they expect.
function cautions(z) {
    const out = [];
    if (z?.box && spawnInside(z.box)) out.push("Spawn is inside this box: players of other classes arriving at spawn are moved out.");
    if (z?.box && plotSpacesIn(z.box)) out.push(`This box overlaps ${plotSpacesIn(z.box)} plot space(s): their owners may be moved out of them.`);
    if (z?.box && z?.tp && !(z.tp.dim === z.box.dim && holds(z.box, floorVec(z.tp.pos)))) out.push("The teleport point is outside the box - members arrive outside it.");
    return out;
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

export function openClassZonesAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openClassZonesAdmin(player, back);
    const sel = markedArea(player);
    return menu(player, {
        title: "Class Zones",
        body:
            "§7Each class can have a zone. Only its members can teleport there, and players of other classes who walk in are " +
            "put back outside. Testers (Owner and Admin ranks) pass freely.\n" +
            "§7Mark the box with the §fZone Wand§7 (left-click one corner, right-click the opposite one) or the WorldEdit wand, " +
            "then pick the class.\n" +
            (sel ? `§7Your selection: §f${sizeText(sel)}§7 blocks.` : "§7You have no selection yet."),
        buttons: [
            ...CLASSES.map((c) => ({ text: `${c.color}${c.name}\n§7${zoneStatus(c.id)}`, run: () => openZoneEntry(player, c.id, again) })),
            {
                text: "Get Zone Wand",
                icon: WAND_ICON,
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    if (giveZoneWandIfMissing(player)) ok(player, "Here is your §cZone Wand§a.");
                    else info(player, "You already have a Zone Wand.");
                    return again();
                },
            },
        ],
        back,
    });
}

function entryBody(player, c, z) {
    const lines = [];
    const box = z?.box;
    lines.push(box ? `§7Box: §f${sizeText(box)}§7 blocks${fullHeight(box) ? ", sky to void" : ""}, ${place(box.dim)}` : "§7Box: §fnot set");
    const tp = z?.tp;
    lines.push(tp ? `§7Teleport: §f${Math.floor(tp.pos.x)} ${Math.floor(tp.pos.y)} ${Math.floor(tp.pos.z)}§7, ${place(tp.dim)}` : "§7Teleport: §fnot set");
    for (const line of cautions(z)) lines.push(`§e${line}`);
    const sel = markedArea(player);
    lines.push(sel ? `\n§7Your selection: §f${sizeText(sel)}§7 blocks.` : "\n§7Mark the box with the Zone Wand first, then set it here.");
    lines.push(`§7Only ${c.name} members (and testers) may teleport to or stand in this zone.`);
    return lines.join("\n");
}

function fullHeight(box) {
    try {
        return isFullHeight(world.getDimension(box.dim), box);
    } catch {
        return false; // a dimension id the game no longer knows: just do not say "sky to void"
    }
}

function openZoneEntry(player, classId, back) {
    const c = classById(classId);
    const again = () => openZoneEntry(player, classId, back);
    const z = classZoneOf(classId);
    return menu(player, {
        title: `${c.name} Zone`,
        body: entryBody(player, c, z),
        buttons: [
            { text: "Set box from selection", icon: WAND_ICON, run: () => setBoxFromSelection(player, classId, again) },
            { text: "Set teleport here", icon: TP_ICON, run: () => setTeleportHere(player, classId, again) },
            z?.tp && { text: "Teleport there", run: () => requireAdmin(player) && teleportToClassZone(player, classId) },
            z && { text: "§cClear zone", run: () => clearZone(player, classId, again) },
        ],
        back,
    });
}

async function setBoxFromSelection(player, classId, back) {
    if (!requireAdmin(player)) return undefined;
    const c = classById(classId);
    const sel = markedArea(player);
    if (!sel) {
        err(player, "Mark the box first: left-click one corner with the Zone Wand, right-click the opposite corner, then come back here.");
        if (giveZoneWandIfMissing(player)) info(player, "You were given a §cZone Wand§7. A WorldEdit wand selection works too.");
        return back();
    }
    let box = { min: sel.min, max: sel.max };
    if (!isFullHeight(sel.dimension, box)) {
        const pick = await menu(player, {
            title: "Zone Height",
            body:
                `§7Your selection: §f${sizeText(sel)}§7 blocks.\n` +
                "§fSky to void§7 keeps players of other classes out above and below it too - the usual choice, since two clicks " +
                "on the ground mark a box only one block tall.",
            buttons: [
                { text: "Sky to void", icon: TP_ICON, full: true },
                { text: "Exactly as marked", icon: WAND_ICON, full: false },
            ],
            back,
        });
        if (pick?.full === undefined) return undefined; // closed, or Back (already opened)
        if (!requireAdmin(player)) return undefined;
        if (pick.full) box = skyToVoid(sel.dimension, sel.min, sel.max);
    }
    const res = setZoneBox(classId, sel.dimension.id, box.min, box.max);
    if (!res.ok) {
        err(player, res.error);
        return back();
    }
    if (sel.zoneWand) clearZoneSelection(player, sel.dimension.id);
    ok(player, `The ${c.name} zone box is set: ${sizeText(box)} blocks.`);
    for (const line of cautions(classZoneOf(classId))) info(player, `§e${line}`);
    if (!classZoneOf(classId)?.tp) info(player, `Now stand where ${c.name} members should arrive and tap "Set teleport here".`);
    return back();
}

function setTeleportHere(player, classId, back) {
    if (!requireAdmin(player)) return undefined;
    const c = classById(classId);
    const res = setZoneTeleport(classId, player.dimension.id, player.location, player.getRotation());
    if (!res.ok) {
        err(player, res.error);
        return back();
    }
    ok(player, `${c.name} members now arrive here, facing the way you face.`);
    if (!standable(player.dimension, player.location)) info(player, "§eThere is no solid ground right under this spot - members may fall.");
    for (const line of cautions(classZoneOf(classId))) info(player, `§e${line}`);
    return back();
}

async function clearZone(player, classId, back) {
    const c = classById(classId);
    const yes = await confirm(
        player,
        `Clear ${c.name} Zone`,
        `Remove the ${c.name} zone's box and teleport point? Players of every class can walk in again.`,
        "Clear",
        "Cancel",
    );
    if (!yes) return back();
    if (!requireAdmin(player)) return undefined;
    clearClassZone(classId);
    ok(player, `The ${c.name} zone was cleared.`);
    return back();
}

// ---------------------------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------------------------

/** "Class Zone" (My Class): a member goes to their class's zone; a tester picks any class's zone. */
export function openClassZone(player, back) {
    if (isTester(player)) return openTesterZones(player, back);
    const id = getClassId(player);
    if (!id) {
        err(player, "You have no class yet. A class zone is only for that class's members - choose a class first.");
        return back?.();
    }
    const c = classById(id);
    if (!classZoneOf(id)?.tp) {
        err(player, `The ${c.name} zone has not been set up yet.`);
        return back?.();
    }
    return menu(player, {
        title: `${c.name} Zone`,
        body: `§7The ${c.color}${c.name}§7 zone is for ${c.name} members only - anyone else who walks in is put back outside.`,
        buttons: [{ text: "Teleport to the zone", icon: TP_ICON, run: () => teleportToClassZone(player, id) }],
        back,
    });
}

function openTesterZones(player, back) {
    return menu(player, {
        title: "Class Zones",
        body: "§7As a tester you may visit every class's zone.",
        buttons: CLASSES.map((c) => ({
            text: `${c.color}${c.name}\n§7${classZoneOf(c.id)?.tp ? "teleport" : "not set up"}`,
            run: () => teleportToClassZone(player, c.id),
        })),
        back,
    });
}

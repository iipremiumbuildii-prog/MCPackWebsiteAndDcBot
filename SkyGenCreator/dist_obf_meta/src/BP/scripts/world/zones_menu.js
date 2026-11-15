// world/zones_menu.js — the "Protected Zones" admin section. This replaces the old raw region
// manager in the admin panel: same regions, same protection engine, friendlier route in.
//
// House rule for every screen in this file: NOTHING asks for coordinates. An area is marked out
// with the Zone Wand (world/zonewand.js), the WorldEdit wand, a radius slider, or one world-wide
// switch. Names and enter/leave messages are the only things anyone types. /rg is still the
// advanced route.
import { system, world } from "@minecraft/server";
import { every, warnThrottled } from "../core/events.js";
import { BUTTON_LINE_MAX, confirm, err, info, menu, modal, ok, visibleLength } from "../core/ui.js";
import { vecStr } from "../core/util.js";
// we/selection.js owns the WorldEdit wand; outlinePoints() already caps itself, so a sky-to-void
// box costs the same handful of particles as a small one.
import { getSelection, outlinePoints } from "../we/selection.js";
import { addOwner, deleteRegion, getGlobalBuild, getRegion, removeOwner, setFlag, setGlobalBuild } from "./regions.js";
import {
    applyRules,
    blockedSummary,
    boxAround,
    countPlotRegions,
    createZone,
    FRESH_RULES,
    isFullHeight,
    landingSpot,
    listZones,
    resizeZone,
    ruleOn,
    skyToVoid,
    ZONE_RULES,
} from "./zones.js";
// Also imported for its side effects: the Zone Wand's click handlers, its preview and /zonewand.
import {
    clearZoneSelection,
    getZoneSelection,
    giveZoneWandIfMissing,
    rememberFullHeight,
    setZoneWandMenus,
    wantsFullHeight,
    ZONE_WAND_HELP,
} from "./zonewand.js";

const OUTLINE_PARTICLE = "minecraft:endrod";
const OUTLINE_TICKS = 300; // ~15 seconds
const DEFAULT_RADIUS = 30;

// playerId -> { min, max, dimId, until }. One box per admin; only they can see it.
const outlines = new Map();

function drawOutline(player, box) {
    try {
        for (const p of outlinePoints(box.min, box.max)) player.spawnParticle(OUTLINE_PARTICLE, p);
    } catch {
        // particle ids move between versions; the outline is decoration, so stop rather than spam
        outlines.delete(player.id);
    }
}

every(10, "zones.outline", () => {
    if (!outlines.size) return;
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        const box = outlines.get(player.id);
        if (!box) continue;
        if (box.until < now || box.dimId !== player.dimension.id) {
            outlines.delete(player.id);
            continue;
        }
        drawOutline(player, box);
    }
});

// The sweep above only ever looks at online players, so an admin who quits mid-outline would leave
// an entry that keeps the interval busy forever.
world.afterEvents.playerLeave.subscribe((ev) => outlines.delete(ev.playerId));

function dimensionOf(region) {
    try {
        return world.getDimension(region.dim);
    } catch (e) {
        warnThrottled("zones.dimension", e);
        return undefined;
    }
}

function boxSize(area) {
    return `${area.max.x - area.min.x + 1} x ${area.max.y - area.min.y + 1} x ${area.max.z - area.min.z + 1}`;
}

// The area an admin has marked: the Zone Wand's box first, the WorldEdit selection as the
// fallback, so a builder who already marked the spot with the WorldEdit wand need not click again.
// `zoneWand` says the box is the Zone Wand's, which is used up once a zone is made from it.
function markedArea(player) {
    const own = getZoneSelection(player);
    if (own) return { ...own, zoneWand: true };
    const we = getSelection(player);
    return we && { ...we, zoneWand: false };
}

// ---------------------------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------------------------

// A zone's button line: what it blocks when that fits on one line, otherwise how many things.
export function blockedLine(region) {
    const full = blockedSummary(region);
    return visibleLength(full) <= BUTTON_LINE_MAX ? full : `${full.split(" · ").length} things blocked`;
}

export function openZones(player, back) {
    const zones = listZones();
    const hidden = countPlotRegions();
    const wand = getZoneSelection(player);
    const body =
        `§7${zones.length} protected zone(s).\n` +
        `§7Outside every zone, building is currently §f${getGlobalBuild() ? "allowed" : "blocked"}§7.` +
        (hidden ? `\n§8${hidden} plot space(s) are hidden here — those belong to the Plots section.` : "") +
        (wand ? `\n§7Your Zone Wand selection: §f${boxSize(wand)}§7.` : "");
    return menu(player, {
        title: "Protected Zones",
        body,
        buttons: [
            wand && {
                text: "New zone from selection",
                icon: "textures/ui/color_plus",
                run: () => openZoneForm(player, wand, back, { zoneWand: true, retreat: () => openZones(player, back) }),
            },
            { text: "§aNew zone", icon: "textures/ui/color_plus", run: () => openNewZone(player, back) },
            ...zones.map((r) => ({ text: `${r.name}\n§r§8${blockedLine(r)}`, run: () => openZone(player, r.name, back) })),
        ],
        back,
    });
}

function openNewZone(player, back) {
    return menu(player, {
        title: "New Zone",
        body: "§7Pick how to mark out the area. You never have to type coordinates.",
        buttons: [
            {
                text: "From my wand selection\n§r§8two Zone Wand clicks",
                icon: "textures/ui/icon_recipe_construction",
                run: () => fromSelection(player, back),
            },
            { text: "Around me\n§r§8a square around you", icon: "textures/ui/op", run: () => aroundMe(player, back) },
            {
                text: "Whole world\n§r§8outside plots and zones",
                icon: "textures/ui/worldsIcon",
                run: () => openWholeWorld(player, back),
            },
        ],
        back: () => openZones(player, back),
    });
}

// ---------------------------------------------------------------------------------------------
// Making one
// ---------------------------------------------------------------------------------------------

function fromSelection(player, back) {
    const area = markedArea(player);
    if (!area) return openWandHelp(player, back);
    return openZoneForm(player, area, back, { zoneWand: area.zoneWand });
}

// The whole "you have no selection" story on one screen, wand included.
function openWandHelp(player, back) {
    const gave = giveZoneWandIfMissing(player);
    return menu(player, {
        title: "No selection yet",
        body:
            `§7Hold the §cZone Wand§7. ${ZONE_WAND_HELP}\n\n` +
            (gave ? "§aThe Zone Wand is in your inventory now.\n\n" : "§7You already have the Zone Wand.\n\n") +
            "§8Both clicks can be on the ground: leave §7Protect from sky to void§8 on and the zone still covers the air above and the ground below. " +
            "A WorldEdit wand selection works here too.",
        buttons: [],
        back: () => openNewZone(player, back),
    });
}

async function aroundMe(player, back) {
    const res = await modal(player, {
        title: "Zone Around Me",
        fields: [
            {
                key: "radius",
                type: "slider",
                label: "How far out from you, in blocks",
                min: 5,
                max: 250,
                value: DEFAULT_RADIUS,
            },
        ],
    });
    if (!res) return openNewZone(player, back);
    const box = boxAround(player.dimension, player.location, res.radius);
    return openZoneForm(player, { dimension: player.dimension, min: box.min, max: box.max }, back);
}

async function openWholeWorld(player, back) {
    const res = await modal(player, {
        title: "Whole World",
        fields: [
            {
                key: "allow",
                type: "toggle",
                // core/ui.js's modal has no body, so the warning rides on the label it belongs to.
                label:
                    "Players can build anywhere outside a zone\n" +
                    "§7Off: nobody can build except in their own plot or a zone they are allowed in.",
                value: getGlobalBuild(),
            },
        ],
    });
    if (!res) return openNewZone(player, back);
    setGlobalBuild(res.allow);
    ok(player, res.allow ? "Building outside zones is allowed again." : "Building outside plots and zones is now blocked everywhere.");
    return openZones(player, back);
}

function freshValue(rule) {
    return FRESH_RULES[rule.flag] !== false;
}

/**
 * The New Zone form. `area` is { dimension, min, max }.
 * opts.zoneWand: the area is the admin's Zone Wand box, which is used up once the zone exists.
 * opts.retreat:  where a cancel or a refused name goes (default: the New Zone screen).
 * opts.stay:     no follow-up screen - the wand's sneak-tap, where the admin is mid-build and the
 *                new zone is one sneak-tap away anyway.
 * @param {any} player
 * @param {{ dimension: any, min: any, max: any }} area
 * @param {Function | undefined} back
 * @param {{ zoneWand?: boolean, retreat?: Function, stay?: boolean }} [opts]
 */
async function openZoneForm(player, area, back, opts = {}) {
    const { dimension, min, max } = area;
    const retreat = opts.retreat ?? (() => openNewZone(player, back));
    const size = `${max.x - min.x + 1} x ${max.z - min.z + 1}`;
    const res = await modal(player, {
        title: "New Zone",
        fields: [
            { key: "name", type: "text", label: `Zone name §7(${size} blocks around ${vecStr(min)})`, placeholder: "spawn" },
            {
                key: "full",
                type: "toggle",
                label: "Protect from sky to void\n§7Leave this on unless you only want the layer you marked.",
                value: wantsFullHeight(player),
            },
            ...ZONE_RULES.map((r) => ({ key: r.flag, type: "toggle", label: r.label, value: freshValue(r) })),
        ],
    });
    if (!res) return retreat();
    // The Zone Wand's preview follows this answer, so the next box it draws is the shape it makes.
    rememberFullHeight(player, res.full);
    const box = res.full ? skyToVoid(dimension, min, max) : { min, max };
    const made = createZone(res.name, dimension, box.min, box.max, res);
    if (!made.ok) {
        err(player, made.error);
        return retreat();
    }
    if (opts.zoneWand) clearZoneSelection(player, dimension.id);
    if (made.renamed) info(player, `Spaces are not allowed in a zone name, so it was saved as §f${made.name}§7.`);
    ok(player, `Zone "${made.name}" is live: §f${blockedSummary(made.region)}§a.`);
    return opts.stay ? undefined : openZone(player, made.name, back);
}

// ---------------------------------------------------------------------------------------------
// One zone
// ---------------------------------------------------------------------------------------------

function openZone(player, name, back) {
    const region = getRegion(name);
    if (!region) {
        err(player, "That zone no longer exists.");
        return openZones(player, back);
    }
    const dimension = dimensionOf(region);
    const full = dimension ? isFullHeight(dimension, region) : false;
    const body =
        `§7Stops: §f${blockedSummary(region)}\n` +
        `§7Size: §f${region.max.x - region.min.x + 1} x ${region.max.z - region.min.z + 1}§7 in §f${region.dim.replace("minecraft:", "")}\n` +
        `§7Height: §f${full ? "sky to void" : `${region.min.y} to ${region.max.y}`}\n` +
        `§7Allowed to build: §f${region.ownerNames.join(", ") || "nobody except admins in creative"}\n` +
        "§8PvP and damage rules are kept up with effects twice a second, not a hard block — see Rules.";
    const again = () => openZone(player, name, back);
    return menu(player, {
        title: region.name,
        body,
        buttons: [
            { text: "Rules", icon: "textures/ui/gear", run: () => openRules(player, name, again) },
            { text: "Who can build here", icon: "textures/ui/permissions_op_crown", run: () => openAllowed(player, name, again) },
            { text: "Show outline", icon: "textures/ui/icon_recipe_construction", run: () => showOutline(player, region, again) },
            { text: "Teleport there", icon: "textures/ui/worldsIcon", run: () => teleportTo(player, region) },
            { text: "Resize to my selection", run: () => resizeToSelection(player, name, again) },
            { text: "§cDelete this zone", run: () => confirmDelete(player, name, back) },
        ],
        back: () => openZones(player, back),
    });
}

async function openRules(player, name, back) {
    const region = getRegion(name);
    if (!region) return back();
    const res = await modal(player, {
        title: `${region.name}: Rules`,
        fields: [
            ...ZONE_RULES.map((r) => ({ key: r.flag, type: "toggle", label: r.label, value: ruleOn(region, r) })),
            { key: "enterMessage", type: "text", label: "Message when entering §7(blank = none)", value: region.flags.enterMessage ?? "" },
            { key: "leaveMessage", type: "text", label: "Message when leaving §7(blank = none)", value: region.flags.leaveMessage ?? "" },
        ],
    });
    if (!res) return back();
    applyRules(name, res);
    setFlag(name, "enterMessage", res.enterMessage || undefined);
    setFlag(name, "leaveMessage", res.leaveMessage || undefined);
    ok(player, `Saved. This zone now stops: §f${blockedSummary(getRegion(name))}§a.`);
    return back();
}

function openAllowed(player, name, back) {
    const region = getRegion(name);
    if (!region) {
        err(player, "That zone no longer exists.");
        return back();
    }
    const online = world.getAllPlayers().filter((p) => !region.owners.includes(p.id));
    const again = () => openAllowed(player, name, back);
    return menu(player, {
        title: `${region.name}: Who can build`,
        body:
            (region.ownerNames.length ? `§7Allowed: §f${region.ownerNames.join(", ")}` : "§7Nobody is allowed to build here yet.") +
            "\n§8Admins in creative can always build. Everyone else obeys the rules above.",
        buttons: [
            ...region.owners.map((id, i) => ({
                text: `§cRemove ${region.ownerNames[i]}`,
                run: () => {
                    removeOwner(name, id);
                    return again();
                },
            })),
            ...online.map((p) => ({
                text: `§aAllow ${p.name}`,
                run: () => {
                    addOwner(name, p.id, p.name);
                    return again();
                },
            })),
        ],
        back,
    });
}

function showOutline(player, region, back) {
    if (region.dim !== player.dimension.id) {
        err(player, "That zone is in another dimension — teleport there first.");
        return back();
    }
    const box = { min: region.min, max: region.max, dimId: region.dim, until: system.currentTick + OUTLINE_TICKS };
    outlines.set(player.id, box);
    drawOutline(player, box);
    info(player, "Showing this zone's edges for about 15 seconds. Only you can see them.");
    return back();
}

function teleportTo(player, region) {
    const dimension = dimensionOf(region);
    if (!dimension) return err(player, "That zone's dimension is not available.");
    player.teleport(landingSpot(dimension, region), { dimension });
    ok(player, `Teleported to "${region.name}".`);
    return undefined;
}

async function resizeToSelection(player, name, back) {
    const region = getRegion(name);
    if (!region) return back();
    const area = markedArea(player);
    if (!area) {
        const gave = giveZoneWandIfMissing(player);
        err(
            player,
            "Mark the new area first: left-click one corner with the Zone Wand, right-click the opposite corner." +
                (gave ? " The wand is in your inventory now." : ""),
        );
        return back();
    }
    const dimension = dimensionOf(region);
    const keepFull = dimension ? isFullHeight(dimension, region) : false;
    const res = resizeZone(name, area.dimension, area.min, area.max, keepFull);
    if (!res.ok) err(player, res.error);
    else {
        if (area.zoneWand) clearZoneSelection(player, area.dimension.id);
        ok(player, keepFull ? "Zone moved onto your selection, still sky to void." : "Zone moved onto your selection.");
    }
    return back();
}

async function confirmDelete(player, name, back) {
    const yes = await confirm(player, "Delete Zone", `§7Delete "${name}"? Everything it protects can be built on again straight away.`);
    if (!yes) return openZone(player, name, back);
    deleteRegion(name);
    ok(player, `Zone "${name}" deleted.`);
    return openZones(player, back);
}

export const zonesAdminMenu = { text: "Protected Zones", icon: "textures/ui/worldsIcon", open: openZones };

// The Zone Wand's screens. Its sneak-tap "create" has nowhere sensible to go back to and no
// follow-up screen: the admin is standing in the world with the wand in hand.
setZoneWandMenus({
    main: (player) => openZones(player, undefined),
    zone: (player, name) => openZone(player, name, undefined),
    create: (player, area) => openZoneForm(player, area, undefined, { zoneWand: true, stay: true, retreat: () => undefined }),
});

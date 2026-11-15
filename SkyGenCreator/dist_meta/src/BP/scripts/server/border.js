// server/border.js - a square world border per dimension. The centre is set from where the admin
// stands (never typed coordinates) plus a radius; a player past the edge is put back where they last
// stood inside it, with a warning. Admins in creative or spectator bypass it. An ender pearl that
// lands outside is undone the tick after it lands.
import { GameMode, system, world } from "@minecraft/server";
import { acExempt } from "../anticheat/movement_exempt.js";
import { command } from "../core/cmd.js";
import { Store } from "../core/db.js";
import { every, safe } from "../core/events.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { commas, DIM_IDS, prettyId } from "../core/util.js";
import { intOr, oneLine } from "./common.js";

export const BORDER_DEFAULTS = { message: "§cYou have reached the edge of the world." };
const CHECK_TICKS = 10;
const MIN_RADIUS = 10;
const MAX_RADIUS = 1000000;
const WARN_EVERY = 60; // ticks between two chat warnings for the same player

// dims: { [dimensionId]: { on, cx, cz, r } } - cx/cz are the centre block's middle (x.5).
const store = new Store("server_border", () => ({ dims: {}, message: BORDER_DEFAULTS.message }));
const lastInside = new Map(); // player id -> { dim, x, y, z } - the last spot seen inside the border
const warnedAt = new Map(); // player id -> tick

export function getBorder(dimId) {
    const b = store.data.dims[dimId];
    return b?.on ? b : undefined;
}

export function setBorder(dimId, centre, radius, on = true) {
    const r = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, Math.floor(radius)));
    store.data.dims[dimId] = { on, cx: Math.floor(centre.x) + 0.5, cz: Math.floor(centre.z) + 0.5, r };
    store.save();
    return store.data.dims[dimId];
}

export function setBorderOn(dimId, on) {
    const b = store.data.dims[dimId];
    if (!b) return false;
    b.on = !!on;
    store.save();
    return true;
}

export function insideBorder(b, loc) {
    return Math.abs(loc.x - b.cx) <= b.r && Math.abs(loc.z - b.cz) <= b.r;
}

export function bypassesBorder(player) {
    const mode = player.getGameMode();
    return isAdmin(player) && (mode === GameMode.Creative || mode === GameMode.Spectator);
}

// Where to put a player who is outside: their last spot inside (same dimension, still inside after
// a border change), otherwise the nearest point a block and a half inside the edge at their height.
function safeSpot(player, b) {
    const last = lastInside.get(player.id);
    if (last && last.dim === player.dimension.id && insideBorder(b, last)) return { x: last.x, y: last.y, z: last.z };
    const pad = Math.min(1.5, b.r / 2);
    const clampAxis = (v, c) => Math.max(c - b.r + pad, Math.min(c + b.r - pad, v));
    const loc = player.location;
    return { x: clampAxis(loc.x, b.cx), y: loc.y, z: clampAxis(loc.z, b.cz) };
}

function warn(player, text, always = false) {
    player.onScreenDisplay.setActionBar(text);
    const t = system.currentTick;
    if (!always && t - (warnedAt.get(player.id) ?? -1000) < WARN_EVERY) return;
    warnedAt.set(player.id, t);
    err(player, text);
}

export function pushBack(player, b, text = store.data.message, always = false) {
    acExempt(player, "move", 20); // put back inside: not a movement cheat
    player.teleport(safeSpot(player, b), { dimension: player.dimension });
    warn(player, text || BORDER_DEFAULTS.message, always);
}

// One pass over every online player. Exported so the tests can run it without waiting.
export function checkBorders() {
    for (const player of world.getAllPlayers()) {
        const b = getBorder(player.dimension.id);
        const loc = player.location;
        if (!b || insideBorder(b, loc)) {
            lastInside.set(player.id, { dim: player.dimension.id, x: loc.x, y: loc.y, z: loc.z });
            continue;
        }
        if (bypassesBorder(player)) continue;
        pushBack(player, b);
    }
}

// The projectile event hands over an Entity; the Player object is found by id so its game mode can be read.
function onPearlLanded(ev) {
    const source = ev.source;
    if (!source || source.typeId !== "minecraft:player") return;
    let type;
    try {
        type = ev.projectile?.typeId;
    } catch {
        return; // the pearl entity is already gone - the 10-tick border check still catches the player
    }
    if (type !== "minecraft:ender_pearl") return;
    const b = getBorder(ev.dimension.id);
    if (!b || insideBorder(b, ev.location)) return;
    const player = world.getAllPlayers().find((p) => p.id === source.id);
    if (!player || bypassesBorder(player)) return;
    // One tick later, so this lands after vanilla's own pearl teleport rather than before it.
    system.runTimeout(
        safe("server.border.pearl", () => {
            if (!player.isValid) return;
            const now = getBorder(player.dimension.id);
            if (now) pushBack(player, now, "§cYour ender pearl landed outside the world border.", true);
        }),
        1,
    );
}

export function initBorder() {
    every(CHECK_TICKS, "server.border", checkBorders);
    world.afterEvents.projectileHitBlock.subscribe(safe("server.border.pearlBlock", onPearlLanded));
    world.afterEvents.projectileHitEntity.subscribe(safe("server.border.pearlEntity", onPearlLanded));
    world.afterEvents.playerLeave.subscribe((ev) => {
        lastInside.delete(ev.playerId);
        warnedAt.delete(ev.playerId);
    });
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

function describe(dimId) {
    const b = store.data.dims[dimId];
    if (!b) return `§f${prettyId(dimId)}§7: §8not set`;
    return (
        `§f${prettyId(dimId)}§7: ${b.on ? "§aon" : "§coff"}§7, radius §f${commas(b.r)}§7 around §f${Math.floor(b.cx)}, ${Math.floor(b.cz)}` +
        ` §8(${commas(b.r * 2 + 1)} x ${commas(b.r * 2 + 1)} blocks)`
    );
}

async function editDim(player, dimId, back) {
    const b = store.data.dims[dimId];
    const here = player.dimension.id === dimId;
    const res = await modal(player, {
        title: `Border: ${prettyId(dimId)}`,
        fields: [
            { key: "on", type: "toggle", label: "Border on", value: b?.on ?? true },
            { key: "radius", type: "text", label: `Radius in blocks from the centre (${MIN_RADIUS} or more)`, value: String(b?.r ?? 500) },
            here && { key: "centre", type: "toggle", label: "Move the centre to where I am standing now", value: !b },
            { key: "message", type: "text", label: "Warning shown when a player is pushed back", value: store.data.message },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const r = intOr(res.radius, NaN);
    if (!Number.isFinite(r) || r < MIN_RADIUS || r > MAX_RADIUS) return err(player, `The radius must be between ${MIN_RADIUS} and ${commas(MAX_RADIUS)}.`);
    if (!b && !res.centre) return err(player, `Stand in the ${prettyId(dimId)} and tick "move the centre" to place a new border.`);
    const centre = res.centre ? player.location : { x: b.cx, z: b.cz };
    setBorder(dimId, centre, r, !!res.on);
    store.data.message = oneLine(res.message, 200) || BORDER_DEFAULTS.message;
    store.save();
    ok(player, `Border saved. ${describe(dimId)}`);
    return back();
}

export function openBorderAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openBorderAdmin(player, back);
    return menu(player, {
        title: "World Border",
        body:
            `${DIM_IDS.map(describe).join("\n")}\n\n` +
            "§7Players past the edge are put back inside with a warning. Admins in creative or spectator pass freely. " +
            "Ender pearls that land outside are undone.\n§8Stand where the centre should be before editing a dimension.",
        buttons: DIM_IDS.map((id) => ({ text: `${prettyId(id)}\n§8${store.data.dims[id]?.on ? "on" : "off"}`, run: () => editDim(player, id, again) })),
        back,
    });
}

command(
    {
        name: "border",
        description: "World border for the dimension you are in (centre = where you stand)",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: ["set", "on", "off", "info"] },
            { name: "radius", type: "int", optional: true },
        ],
    },
    (ctx, action, radius) => {
        const dimId = ctx.player.dimension.id;
        if (action === "info") return ctx.reply(DIM_IDS.map(describe).join("\n"));
        if (action === "set") {
            if (radius === undefined || radius < MIN_RADIUS) return ctx.fail(`Usage: /border set <radius> (at least ${MIN_RADIUS}) - the centre is where you stand.`);
            setBorder(dimId, ctx.player.location, radius, true);
            return ok(ctx.player, `Border set. ${describe(dimId)}`);
        }
        if (!setBorderOn(dimId, action === "on")) return ctx.fail("There is no border in this dimension yet - use /border set <radius> first.");
        return ok(ctx.player, describe(dimId));
    },
);

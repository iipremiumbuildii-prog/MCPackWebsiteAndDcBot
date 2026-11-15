// fogdome/wand.js - the Fog Dome Wand (sg:fog_dome_wand) and the fog dome screens. Admins only.
//
//   use the wand (in the air, or on a block)  the Fog Domes menu:
//     Create a dome     centre = where you stand, or the block you looked at / clicked;
//                       size slider (radius 4-64) and colour list - nothing is typed
//     Change colour / Change size / Move here / Remove
//                       for the dome you look at (the first dome shell your view crosses - the one
//                       you stand in counts), shown only when there is one
//     All domes         every dome of the world, each with the same four changes
//   anyone else using it: a one-line notice, nothing else happens
//
// One tap aimed at a block can arrive as both itemUse and playerInteractWithBlock (either order),
// hence the short cooldown. A tap on a block with the wand does not open that block (a chest or
// door stays shut) - the wand is the tool there.
import { ItemStack, system, world } from "@minecraft/server";
import { onInteractBefore, onItemUseBefore, PRIORITY } from "../core/events.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, flow, menu, modal, ok } from "../core/ui.js";
import { COLORS, DEFAULT_COLOR, DEFAULT_RADIUS, MAX_RADIUS, MIN_RADIUS, colorIndex, colorOf } from "./palette.js";
import { createDome, domeInView, getDome, listDomes, removeDome, updateDome } from "./store.js";

export const WAND_ID = "sg:fog_dome_wand";
export const WAND_ICON = "textures/items/fog_dome_wand";
const USE_COOLDOWN = 8; // ticks
const NOTICE_EVERY = 60; // ticks between "admins only" notices to one player
const AIM_REACH = 64; // blocks: "the block I look at"

const lastUse = new Map(); // player id -> tick
const lastNotice = new Map();

const blockPos = (b) => ({ x: b.location.x, y: b.location.y, z: b.location.z });
const colourShort = (d) => colorOf(d.c).short;

function aimedBlock(player) {
    try {
        const hit = player.getBlockFromViewDirection({ maxDistance: AIM_REACH });
        return hit?.block ? blockPos(hit.block) : undefined;
    } catch {
        return undefined;
    }
}

function adminOnly(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

export function giveWand(player) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const stack = new ItemStack(WAND_ID, 1);
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

// --- screens --------------------------------------------------------------------------------------

// opts: { block?: {x,y,z} (a block the wand was used on), back?, giveWand? (the panel's copy) }
export function openDomeMenu(player, opts = {}) {
    if (!isAdmin(player)) return err(player, "Only admins can use the Fog Dome Wand.");
    const target = domeInView(player);
    const count = listDomes().length;
    const body = target
        ? `§7Looking at: §fdome #${target.id}\n§7Size: §f${target.r} blocks  §7Colour: §f${colorOf(target.c).name}`
        : "§7Look at a dome to change it, or make a new one.\n§7A dome is a ball of the Demon King's fog: only its shell, nothing inside.";
    return menu(player, {
        title: "Fog Domes",
        body: `${body}\n§7Domes in this world: §f${count}`,
        buttons: [
            { text: "§aCreate a dome\n§8pick size and colour", icon: WAND_ICON, run: adminOnly(player, () => createFlow(player, opts.block, () => openDomeMenu(player, opts))) },
            ...(target ? changeButtons(player, target.id) : []),
            count > 0 && { text: "All domes\n§8pick one to change", icon: "textures/ui/icon_map", run: adminOnly(player, () => openDomeList(player, () => openDomeMenu(player, opts))) },
            opts.giveWand && { text: "Get the wand\n§8Fog Dome Wand", icon: WAND_ICON, run: adminOnly(player, () => (giveWand(player), ok(player, "Gave you the Fog Dome Wand."))) },
        ],
        back: opts.back,
        closeText: opts.back ? undefined : "Close",
    });
}

function changeButtons(player, id) {
    const d = getDome(id);
    if (!d) return [];
    return [
        { text: `Change colour\n§8now ${colourShort(d)}`, icon: "textures/ui/text_color_paintbrush", run: adminOnly(player, () => colourFlow(player, id)) },
        { text: `Change size\n§8now ${d.r} blocks`, icon: "textures/ui/icon_expand", run: adminOnly(player, () => sizeFlow(player, id)) },
        { text: "Move here\n§8to where you stand", icon: "textures/ui/move", run: adminOnly(player, () => moveHere(player, id)) },
        { text: `§cRemove\n§8dome #${id}`, icon: "textures/ui/trash_default", run: adminOnly(player, () => removeFlow(player, id)) },
    ];
}

function where(player, d) {
    if (d.dim !== player.dimension.id) return d.dim.replace("minecraft:", "").replace("the_", "");
    return `${Math.round(Math.hypot(d.x - player.location.x, d.y - player.location.y, d.z - player.location.z))} away`;
}

export function openDomeList(player, back) {
    const list = listDomes();
    const again = () => openDomeList(player, back);
    return menu(player, {
        title: "All Fog Domes",
        body: list.length ? "§7Pick a dome to change it." : "§7There are no fog domes yet.",
        buttons: list.map((d) => ({
            text: `Dome #${d.id} - ${colourShort(d)}\n§8${d.r} blocks, ${where(player, d)}`,
            run: adminOnly(player, () => openDomeScreen(player, d.id, again)),
        })),
        back,
    });
}

export function openDomeScreen(player, id, back) {
    const d = getDome(id);
    if (!d) return err(player, "That fog dome is gone.");
    return menu(player, {
        title: `Fog Dome #${id}`,
        body:
            `§7Centre: §f${Math.floor(d.x)} ${Math.floor(d.y)} ${Math.floor(d.z)} §7(${d.dim.replace("minecraft:", "")})\n` +
            `§7Size: §f${d.r} blocks  §7Colour: §f${colorOf(d.c).name}`,
        buttons: changeButtons(player, id),
        back,
    });
}

// --- the changes ----------------------------------------------------------------------------------

async function createFlow(player, clicked, back) {
    const block = clicked ?? aimedBlock(player);
    const centres = ["Where I stand"];
    if (block) centres.push(`Block I look at (${block.x} ${block.y} ${block.z})`);
    const res = await modal(player, {
        title: "New Fog Dome",
        fields: [
            block && { key: "centre", type: "dropdown", label: "Centre", options: centres, value: clicked ? 1 : 0 },
            { key: "radius", type: "slider", label: "Size (radius in blocks)", min: MIN_RADIUS, max: MAX_RADIUS, step: 1, value: DEFAULT_RADIUS },
            { key: "color", type: "dropdown", label: "Colour", options: COLORS.map((c) => c.name), value: colorIndex(DEFAULT_COLOR) },
        ],
        submit: "Create",
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const onBlock = block && res.centre === 1;
    const location = onBlock ? { x: block.x + 0.5, y: block.y + 0.5, z: block.z + 0.5 } : player.location;
    const out = createDome({ dimId: player.dimension.id, location, radius: res.radius, color: COLORS[res.color]?.key });
    if (!out.ok) return err(player, out.error);
    return ok(player, `Fog dome #${out.dome.id} made: ${out.dome.r} blocks, ${colorOf(out.dome.c).name}.`);
}

async function colourFlow(player, id) {
    const d = getDome(id);
    if (!d) return err(player, "That fog dome is gone.");
    const res = await modal(player, {
        title: `Dome #${id} Colour`,
        fields: [{ key: "color", type: "dropdown", label: "Colour", options: COLORS.map((c) => c.name), value: colorIndex(d.c) }],
        submit: "Save",
    });
    if (!res || !requireAdmin(player)) return undefined;
    const out = updateDome(id, { color: COLORS[res.color]?.key });
    if (!out.ok) return err(player, out.error);
    return ok(player, `Dome #${id} is now ${colorOf(out.dome.c).name}.`);
}

async function sizeFlow(player, id) {
    const d = getDome(id);
    if (!d) return err(player, "That fog dome is gone.");
    const res = await modal(player, {
        title: `Dome #${id} Size`,
        fields: [{ key: "radius", type: "slider", label: "Size (radius in blocks)", min: MIN_RADIUS, max: MAX_RADIUS, step: 1, value: d.r }],
        submit: "Save",
    });
    if (!res || !requireAdmin(player)) return undefined;
    const out = updateDome(id, { radius: res.radius });
    if (!out.ok) return err(player, out.error);
    return ok(player, `Dome #${id} now has a ${out.dome.r}-block radius.`);
}

function moveHere(player, id) {
    const out = updateDome(id, { dimId: player.dimension.id, location: player.location });
    if (!out.ok) return err(player, out.error);
    return ok(player, `Dome #${id} moved to where you stand.`);
}

async function removeFlow(player, id) {
    const d = getDome(id);
    if (!d) return err(player, "That fog dome is gone.");
    const yes = await confirm(player, "Remove Fog Dome", `Remove dome #${id} (${d.r} blocks, ${colorOf(d.c).name})?`, "Remove", "Keep it");
    if (!yes || !requireAdmin(player)) return undefined;
    const out = removeDome(id);
    if (!out.ok) return err(player, out.error);
    return ok(player, `Dome #${id} removed.`);
}

// --- the item -------------------------------------------------------------------------------------

// Read-only context (before events): decide, then do the work next tick.
function use(player, block) {
    const now = system.currentTick;
    if (now - (lastUse.get(player.id) ?? -100) < USE_COOLDOWN) return;
    lastUse.set(player.id, now);
    system.run(() => {
        if (player.isValid) flow(player, (p) => openDomeMenu(p, { block }));
    });
}

function notice(player) {
    const now = system.currentTick;
    if (now - (lastNotice.get(player.id) ?? -1000) < NOTICE_EVERY) return;
    lastNotice.set(player.id, now);
    system.run(() => {
        if (player.isValid) err(player, "Only admins can use the Fog Dome Wand.");
    });
}

export function initWand() {
    onItemUseBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== WAND_ID) return false;
            if (isAdmin(ev.source)) use(ev.source);
            else notice(ev.source);
            return true;
        },
        "fogdome.wand.itemUse",
    );
    onInteractBefore(
        PRIORITY.WAND,
        (ev) => {
            if (ev.itemStack?.typeId !== WAND_ID) return false;
            if (!isAdmin(ev.player)) {
                if (ev.isFirstEvent) notice(ev.player);
                return false; // not an admin tool for them: the click carries on as normal
            }
            ev.cancel = true;
            if (ev.isFirstEvent) use(ev.player, blockPos(ev.block));
            return true;
        },
        "fogdome.wand.interact",
    );
    world.afterEvents.playerLeave.subscribe((ev) => {
        lastUse.delete(ev.playerId);
        lastNotice.delete(ev.playerId);
    });
}

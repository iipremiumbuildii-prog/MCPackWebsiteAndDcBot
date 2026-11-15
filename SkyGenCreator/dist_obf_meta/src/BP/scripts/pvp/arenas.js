// pvp/arenas.js — duel arenas: a name, a dimension, two spawn points and an optional kit.
// Storage key: "duelarenas" -> { [lowercase name]: { name, dim, a, b, kit } }.
// "Busy" is deliberately memory-only: if the server dies mid-duel no arena stays locked forever.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { prettyId, vecStr } from "../core/util.js";
import { getKit, listKits } from "../world/kits.js";

const store = new Store("duelarenas", () => ({}));
const busy = new Map(); // lowercase arena name -> the duel id holding it

const key = (name) => String(name ?? "").trim().toLowerCase();

export function listArenas() {
    return Object.values(store.data);
}

export function getArena(name) {
    return store.data[key(name)];
}

export function isArenaReady(arena) {
    return !!(arena && arena.a && arena.b);
}

export function isArenaBusy(name) {
    return busy.has(key(name));
}

export function claimArena(name, duelId) {
    busy.set(key(name), duelId);
}

export function releaseArena(name) {
    busy.delete(key(name));
}

// The first arena that is fully built and not currently hosting a duel.
export function firstFreeArena() {
    return listArenas().find((a) => isArenaReady(a) && !isArenaBusy(a.name));
}

export function createArena(name, dimId) {
    const k = key(name);
    if (!k) return { ok: false, error: "An arena needs a name." };
    if (store.data[k]) return { ok: false, error: `An arena named "${name}" already exists.` };
    store.data[k] = { name: String(name).trim(), dim: dimId, a: undefined, b: undefined, kit: undefined };
    store.save();
    return { ok: true, arena: store.data[k] };
}

export function deleteArena(name) {
    const k = key(name);
    if (!store.data[k]) return false;
    delete store.data[k];
    busy.delete(k);
    store.save();
    return true;
}

// `which` is "a" (pos1) or "b" (pos2); the point is wherever the admin is standing. Facing is not
// stored - a duel teleports each fighter with facingLocation set to the other point, so they always
// start looking at each other however the admin happened to be turned.
export function setArenaPoint(name, which, player) {
    const arena = getArena(name);
    if (!arena) return { ok: false, error: `No arena named "${name}".` };
    const other = which === "a" ? arena.b : arena.a;
    if (other && arena.dim !== player.dimension.id) {
        return { ok: false, error: `That arena's other point is in ${prettyId(arena.dim)}. Both points must share a dimension.` };
    }
    arena.dim = player.dimension.id;
    arena[which] = { x: player.location.x, y: player.location.y, z: player.location.z };
    store.save();
    return { ok: true, arena };
}

export function setArenaKit(name, kitName) {
    const arena = getArena(name);
    if (!arena) return { ok: false, error: `No arena named "${name}".` };
    if (kitName && !getKit(kitName)) return { ok: false, error: `No kit named "${kitName}".` };
    arena.kit = kitName || undefined;
    store.save();
    return { ok: true, arena };
}

function arenaState(arena) {
    return isArenaReady(arena) ? (isArenaBusy(arena.name) ? "§cin use" : "§aready") : "§enot finished";
}

export function describeArena(arena) {
    return `${arenaState(arena)}§7 · ${prettyId(arena.dim)} · kit: §f${arena.kit ?? "own gear"}`;
}

// ---------------------------------------------------------------------------------------------
// Admin GUI
// ---------------------------------------------------------------------------------------------

export function openArenasAdmin(player, back) {
    const arenas = listArenas();
    return menu(player, {
        title: "Duel Arenas",
        body: arenas.length
            ? "§7Each arena needs two spawn points. Stand where a fighter should appear and tap Set."
            : "§7No arenas yet. Build one, then create it here (or with §f/duelarena create <name>§7).",
        buttons: [
            { text: "§aNew arena here", icon: "textures/ui/color_plus", run: () => createArenaFlow(player, back) },
            // state and kit on the button; the arena's own page has the full description
            ...arenas.map((a) => ({ text: `${a.name}\n§r${arenaState(a)}§7${a.kit ? `, kit §f${a.kit}` : ""}`, run: () => openArena(player, a.name, back) })),
        ],
        back,
    });
}

async function createArenaFlow(player, back) {
    const res = await modal(player, { title: "New Arena", fields: [{ key: "name", type: "text", label: "Arena name" }] });
    if (!res?.name) return openArenasAdmin(player, back);
    const result = createArena(res.name, player.dimension.id);
    if (!result.ok) err(player, result.error);
    else ok(player, `Arena "${res.name}" created. Now set both spawn points.`);
    return openArenasAdmin(player, back);
}

function openArena(player, name, back) {
    const arena = getArena(name);
    if (!arena) {
        err(player, "That arena no longer exists.");
        return openArenasAdmin(player, back);
    }
    const home = () => openArena(player, name, back);
    const point = (p) => (p ? vecStr({ x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) }) : "§cnot set");
    const setPoint = (which, label) => ({
        text: `Set ${label} here\n§r§8${point(arena[which])}`,
        run: () => {
            const result = setArenaPoint(name, which, player);
            if (!result.ok) err(player, result.error);
            else ok(player, `${label} set.`);
            return home();
        },
    });
    return menu(player, {
        title: arena.name,
        body: `§7Status: §f${describeArena(arena)}\n§7Spawn 1: §f${point(arena.a)}\n§7Spawn 2: §f${point(arena.b)}`,
        buttons: [
            setPoint("a", "spawn 1"),
            setPoint("b", "spawn 2"),
            { text: `Kit: §f${arena.kit ?? "own gear"}`, run: () => openArenaKit(player, name, back) },
            {
                text: "Teleport to spawn 1",
                run: () => {
                    if (!arena.a) return err(player, "Spawn 1 is not set yet.");
                    player.teleport(arena.a, { dimension: world.getDimension(arena.dim) });
                },
            },
            {
                text: "§cDelete arena",
                run: () => {
                    deleteArena(name);
                    ok(player, `Arena "${name}" deleted.`);
                    return openArenasAdmin(player, back);
                },
            },
        ],
        back: () => openArenasAdmin(player, back),
    });
}

function openArenaKit(player, name, back) {
    const kits = listKits();
    return menu(player, {
        title: "Arena Kit",
        body: "§7With a kit both fighters are given identical gear and get their own items back after the duel.\n§7With §fown gear§7 nothing in their inventory is touched.",
        buttons: [
            {
                text: "§fOwn gear (no kit)",
                run: () => {
                    setArenaKit(name, undefined);
                    ok(player, "Fighters will use their own gear.");
                    return openArena(player, name, back);
                },
            },
            ...kits.map((k) => ({
                text: k.name,
                run: () => {
                    const result = setArenaKit(name, k.name);
                    if (!result.ok) err(player, result.error);
                    else ok(player, `Arena kit set to "${k.name}".`);
                    return openArena(player, name, back);
                },
            })),
        ],
        back: () => openArena(player, name, back),
    });
}

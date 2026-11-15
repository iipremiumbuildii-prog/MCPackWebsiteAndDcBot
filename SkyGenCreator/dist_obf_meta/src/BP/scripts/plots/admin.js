// plots/admin.js — the Plots config menu (Admin > Plots, or /plotadmin): everything an admin can
// do, with no coordinates typed anywhere. Prices and seconds are typed; places are where the
// admin stands or what they marked with the Zone Wand (admin_place.js).
import { world } from "@minecraft/server";
import { fmtMoney } from "../core/money.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { duration, parseAmount, vecStr } from "../core/util.js";
import { busyFor, isBusy, queueClear, queueUnload, slotLoaded } from "./jobs.js";
import { allManifests, deleteSave, isAreaSave, manifestOf, storageOverview } from "./saves.js";
import { captureTemplate, deleteFreeState, deleteTemplate, freeStateOf, templateFor } from "./states.js";
import { homeDest } from "./claim.js";
import { isForcing } from "./forceload.js";
import { cellWarnings, saveStateAll, saveStateHere, spaceAround } from "./admin_state.js";
import { isCellSlot } from "./cells.js";
import { migrateCells } from "./migrate.js";
import { boxOriginIn } from "./restore.js";
import { markedArea, startFill, startPlaceHere } from "./admin_place.js";
import { openPlotConfig } from "./admin_plot.js";
import { openLockPrices } from "./lock.js"; // plot-lock: "Plot closing prices" button below
import { givePlotWand, openPresets, PLOT_WAND_HELP } from "./plotwand.js";
import { listPresets } from "./presets.js";
import {
    cfg,
    deletePlot,
    listPlots,
    plotAt,
    plotName,
    plotSize,
    setCfg,
    setPlotPrice,
    sizeOfSlot,
    touch,
} from "./plots.js";

const LIST_LIMIT = 100; // every space of a normal world (the owner's has 36) fits on one list

function onlinePlayer(playerId) {
    return world.getAllPlayers().find((p) => p.id === playerId);
}

export function stateOf(slot) {
    if (isBusy(slot.id)) return "§bbusy";
    if (slot.pending) return "§epending unload";
    if (slot.reserved) return "§eloading";
    if (slot.ownerId) return `§floaded by ${slot.ownerName}`;
    return "§afree";
}

export function summarise(slot) {
    return `§e${plotName(slot)}§7 ${vecStr(slot.min)} §8| ${stateOf(slot)}§7 ${fmtMoney(Math.max(0, slot.price ?? 0))}`;
}

/** Save + clear + free a space someone is holding. */
export function forceUnload(slot, done) {
    if (!slot.ownerId) return { ok: false, error: `${plotName(slot)} is already free.` };
    if (isBusy(slot.id)) return { ok: false, error: `${plotName(slot)} is busy — try again in a moment.` };
    if (!slotLoaded(slot)) {
        slot.pending = true;
        touch(); // persist it: a restart before the next write would forget the admin asked
        return { ok: false, error: `${plotName(slot)}'s chunks are not loaded. It is now pending and will unload itself.` };
    }
    return queueUnload(slot, done);
}

/** Delete a space. One that is held is force-unloaded first so the build is never lost. */
// A deleted space takes its unclaimed state with it; a legacy neighbour that is now 64 clear of
// every other space becomes a cell space (unless a job is running on it: the next pass).
function dropSpace(slot) {
    deletePlot(slot);
    deleteFreeState(slot.id);
    if (listPlots().some((s) => s.legacy)) migrateCells((s) => !isBusy(s.id) && !s.reserved);
}

export function removeSpace(slot, done) {
    // A space being claimed, moved into, saved or packed away is never deleted under the job: the
    // job would place a build into a space with no region (and the player could place it again).
    if (isBusy(slot.id) || slot.reserved || isForcing(slot.id)) {
        return { ok: false, error: `${plotName(slot)} is busy — try again in a moment. It was NOT deleted.` };
    }
    if (!slot.ownerId) {
        dropSpace(slot);
        done?.({ ok: true, unloaded: false });
        return { ok: true, unloaded: false };
    }
    // The holder's build is saved first, and that needs its chunks. Refuse rather than leave it
    // pending: the pending sweep would pack the plot away for a delete that never happens.
    if (!slotLoaded(slot)) {
        return { ok: false, error: `${plotName(slot)}'s chunks are not loaded — go near it and try again. It was NOT deleted.` };
    }
    const res = forceUnload(slot, (out) => {
        if (out.ok) dropSpace(slot);
        done?.({ ok: out.ok, unloaded: true, error: out.error ?? out.reason });
    });
    if (!res.ok) return res;
    return { ok: true, unloaded: true, queued: true };
}

/**
 * Delete every space that can go now. `total` spaces, `started` deletions accepted (a held one
 * finishes after its save; `onResult(name, res)` hears how), `kept` the refused ones and why.
 */
export function deleteAllSpaces(onResult) {
    const all = [...listPlots()];
    const kept = [];
    let started = 0;
    for (const slot of all) {
        const name = plotName(slot);
        const res = removeSpace(slot, onResult && ((out) => onResult(name, out)));
        if (res.ok) started++;
        else kept.push({ name, error: res.error });
    }
    return { total: all.length, started, kept };
}

/** How many deletions were accepted (not how many spaces there were). */
export function deleteAll() {
    return deleteAllSpaces().started;
}

/** The refused spaces of a deleteAllSpaces() result, one line each (at most 8). */
export function keptText(kept) {
    const lines = kept.slice(0, 8).map((k) => `§7- ${k.error}`);
    if (kept.length > 8) lines.push(`§7...and ${kept.length - 8} more.`);
    return lines.join("\n");
}

export function wipePlayer(playerId) {
    const holder = listPlots().find((s) => s.ownerId === playerId);
    if (holder) return { ok: false, error: `Their plot is loaded in ${plotName(holder)}. Force-unload it first.` };
    // Being placed or moved: no space holds it yet, but the job is placing this very save.
    if (busyFor(playerId) || listPlots().some((s) => s.reserved === playerId)) {
        return { ok: false, error: "Their plot is busy (being placed or moved) — try again in a moment." };
    }
    const removed = deleteSave(playerId);
    return { ok: true, removed };
}

/** An admin's instant teleport: onto the ground (the plot's home spot), never the build limit. */
export function teleportTo(player, slot) {
    try {
        const dest = homeDest(slot);
        player.teleport(dest.pos, { dimension: world.getDimension(dest.dim), rotation: dest.rot });
        info(player, `Teleported to ${plotName(slot)}.`);
    } catch (e) {
        err(player, `Could not teleport: ${e}`);
    }
}

/** Capture the space the admin is standing in as THE starting state for that size. */
export function setTemplateFrom(player, slot) {
    const target = slot ?? plotAt(player.dimension, player.location);
    if (!target) return { ok: false, error: "Stand inside a plot space first (or open it from the space list)." };
    if (!slotLoaded(target)) return { ok: false, error: "That space's chunks are not loaded." };
    // A cell space's template is the fixed starter box at its ground, centred in the cell.
    let box = target;
    if (isCellSlot(target)) {
        const size = plotSize();
        const o = boxOriginIn(target, size);
        box = { min: o, max: { x: o.x + size.x - 1, y: o.y + size.y - 1, z: o.z + size.z - 1 } };
    }
    const res = captureTemplate(target, world.getDimension(target.dim), box);
    return res.ok ? { ok: true, size: res.size, slot: target } : res;
}

/** The size may only change while nothing depends on it. */
export function sizeLocked() {
    if (listPlots().length) return `${listPlots().length} plot space(s) already exist`;
    const saved = allManifests().filter((m) => m.gen).length;
    if (saved) return `${saved} player(s) already have a saved plot`;
    return undefined;
}

/**
 * "Layers under the clicked block" places old box-format saves and the starter template in a cell
 * (restore.js boxOriginIn) and gives a not-yet-converted space its ground (migrate.js), so it may
 * only change while none of those exist.
 */
export function belowLocked() {
    const old = allManifests().filter((m) => m.gen && !isAreaSave(m)).length;
    if (old) return `${old} saved plot(s) are still in the old box format`;
    if (templateFor(plotSize())) return "a starter template exists (Storage > Delete the template first)";
    if (listPlots().some((s) => !s.cell)) return "some spaces are not converted to cells yet";
    return undefined;
}

// ---------------------------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------------------------

export function openPlotsAdmin(player, back) {
    const again = () => openPlotsAdmin(player, back);
    const all = listPlots();
    const held = all.filter((s) => s.ownerId).length;
    const size = plotSize();
    const area = markedArea(player);
    const here = plotAt(player.dimension, player.location);
    const cellHere = spaceAround(player.dimension, player.location);
    const warnings = cellWarnings();
    return menu(player, {
        title: "Plots",
        body:
            `§7Spaces: §f${all.length}§7 (§f${held}§7 in use, §f${all.length - held}§7 free)\n` +
            `§7Each space owns a §f64x64§7 cell; base build area §f${size.x}x${size.z}§7, from 6 under the ground block to the build limit\n` +
            `§7Starter template (fallback): §f${templateFor(size) ? "set" : "none"}\n` +
            `§7Area to fill: §f${area ? `${area.max.x - area.min.x + 1} x ${area.max.z - area.min.z + 1} marked` : "none — mark it with the Zone Wand"}` +
            (warnings.length ? `\n\n${warnings.join("\n")}` : ""),
        buttons: [
            { text: "§l§aPlace a space here§r\n§8centred where you stand", icon: "textures/ui/icon_recipe_construction", run: () => startPlaceHere(player, again) },
            { text: "Fill an area with spaces\n§8your Zone Wand area", run: () => startFill(player, again) },
            { text: `All plots (${all.length})\n§8configure each one`, run: () => openList(player, again) },
            ...["cell", "area"].map((kind) =>
                cellHere && !cellHere.ownerId && {
                    text: `Save unclaimed ${kind}\n§8this plot${freeStateOf(cellHere, kind) ? " (update)" : ""}`,
                    run: () => {
                        saveStateHere(player, kind);
                        return again();
                    },
                },
            ),
            ...["cell", "area"].map((kind) => ({
                text: `Save unclaimed ${kind}s\n§8all free plots`,
                run: () => {
                    saveStateAll(player, kind);
                    return again();
                },
            })),
            {
                text: "Plot Selection Wand\n§8pick plots for presets",
                run: () => {
                    givePlotWand(player);
                    ok(player, "Here is your §2Plot Selection Wand§a.");
                    info(player, PLOT_WAND_HELP);
                    return again();
                },
            },
            { text: `Presets (${listPresets().length})\n§8saved unclaimed looks`, run: () => openPresets(player, again) },
            here && { text: "Template from THIS space", run: () => doTemplate(player, here, again) },
            { text: "Plot size", run: () => openSizeForm(player, again) },
            { text: "Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
            { text: "Plot closing prices\n§8what owners pay to close", run: () => openLockPrices(player, again) }, // plots/lock.js
            { text: "Storage", run: () => openStorage(player, again) },
            { text: "Wipe a player's plot", run: () => openWipe(player, again) },
            all.length && { text: "§cDelete every space", run: () => confirmDeleteAll(player, again) },
        ],
        back,
    });
}

export function doTemplate(player, slot, back) {
    const res = setTemplateFrom(player, slot);
    if (!res.ok) err(player, res.error);
    else ok(player, `${plotName(res.slot)} is now the starting state for every ${res.size.x}x${res.size.y}x${res.size.z} space.`);
    return back();
}

export function openList(player, back) {
    const again = () => openList(player, back);
    const all = listPlots();
    const shown = all.slice(0, LIST_LIMIT);
    const here = plotAt(player.dimension, player.location);
    return menu(player, {
        title: `Spaces (${all.length})`,
        body: all.length
            ? all.length > LIST_LIMIT
                ? `§7Showing the first ${LIST_LIMIT}.`
                : "§7Tap a space to manage it."
            : "§7No spaces yet. Admin > Plots & World > Plots > Place a space here, or fill an area you marked with the Zone Wand.",
        buttons: [
            // its state is on its own row below
            here && { text: `§aSpace I'm standing in\n§8${plotName(here)}`, run: () => openSpace(player, here, again) },
            ...shown.map((slot) => ({
                text: `${plotName(slot)}\n§8${stateOf(slot)}`,
                run: () => openSpace(player, slot, again),
            })),
        ],
        back,
    });
}

/** One space's own config screen (admin_plot.js). */
export function openSpace(player, slot, back = () => undefined) {
    return openPlotConfig(player, slot, back);
}

export async function openPriceForm(player, slot, back) {
    const res = await modal(player, {
        title: `Price of ${plotName(slot)}`,
        fields: [{ key: "price", type: "text", label: "Price to claim", value: String(Math.max(0, slot.price ?? 0)) }],
    });
    if (!res) return back();
    const price = parseAmount(res.price);
    if (!Number.isFinite(price) || price < 0) {
        err(player, `"${res.price}" is not a valid price.`);
        return back();
    }
    setPlotPrice(slot, price);
    ok(player, `${plotName(slot)} now costs ${fmtMoney(price)}.`);
    return back();
}

export async function confirmDelete(player, slot, back) {
    const yes = await confirm(
        player,
        `Delete ${plotName(slot)}?`,
        (slot.ownerId ? `§7${slot.ownerName}'s plot is saved and handed back to them first.\n` : "") +
            "§7The region goes with it. Nothing is built back.",
    );
    if (!yes) return back();
    const out = removeSpace(slot, (res) => {
        if (res.ok) ok(player, `${plotName(slot)} deleted.`);
        else err(player, `Could not unload it first: ${res.error}. The space was kept.`);
    });
    if (!out.ok) err(player, out.error);
    else if (out.queued) info(player, "Saving the holder's plot before deleting…");
    return back();
}

async function confirmDeleteAll(player, back) {
    const count = listPlots().length;
    const yes = await confirm(
        player,
        "Delete EVERY space?",
        `§c${count} spaces and their regions will be removed.\n§7Plots that are placed are saved and handed back first. Saved plots are NOT deleted.\n\n§cThis cannot be undone.`,
    );
    if (!yes) return back();
    const r = deleteAllSpaces((name, res) => {
        if (!res.ok) err(player, `${name} was kept: its holder's plot could not be saved first (${res.error}).`);
    });
    if (!r.kept.length) ok(player, `Deleting ${r.started} space(s).`);
    else err(player, `Deleting ${r.started} of ${r.total} space(s). ${r.kept.length} kept:\n${keptText(r.kept)}`);
    return back();
}

async function openSizeForm(player, back) {
    const locked = sizeLocked();
    const size = plotSize();
    const res = await modal(player, {
        title: "Plot size",
        fields: [
            { key: "x", type: "slider", label: "Width (x)", min: 4, max: 64, value: size.x },
            { key: "z", type: "slider", label: "Depth (z)", min: 4, max: 64, value: size.z },
            { key: "y", type: "slider", label: "Height (y)", min: 4, max: 128, value: size.y },
            { key: "below", type: "slider", label: "Layers under the clicked block", min: 0, max: 32, value: cfg().layersBelowClick },
        ],
    });
    if (!res) return back();
    const changed = res.x !== size.x || res.y !== size.y || res.z !== size.z;
    if (changed && locked) {
        err(player, `The plot size cannot change: ${locked}. A saved plot only fits a space of the size it was saved at.`);
        return back();
    }
    const below = Math.min(res.below, res.y - 1);
    const belowLock = below !== cfg().layersBelowClick ? belowLocked() : undefined;
    if (belowLock) {
        err(player, `The layers under the click cannot change: ${belowLock}. They would be placed higher or lower than before. Nothing was changed.`);
        return back();
    }
    if (changed) setCfg("size", { x: res.x, y: res.y, z: res.z });
    setCfg("layersBelowClick", below);
    ok(player, `Plot size: §f${res.x}x${res.y}x${res.z}§a, §f${cfg().layersBelowClick}§a layers under the click.`);
    return back();
}

async function openSettings(player, back) {
    const c = cfg();
    const res = await modal(player, {
        title: "Plot settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Plots enabled", value: c.enabled },
            { key: "defaultPrice", type: "text", label: "Default price of a new space", value: String(c.defaultPrice) },
            { key: "autosaveSeconds", type: "slider", label: "Autosave every (seconds)", min: 30, max: 600, step: 30, value: c.autosaveSeconds },
            { key: "gap", type: "slider", label: "Default road between spaces", min: 0, max: 10, value: c.gap },
            { key: "autoLoadOnJoin", type: "toggle", label: "Place a returning player's plot automatically", value: c.autoLoadOnJoin },
            { key: "saveEntities", type: "toggle", label: "Save entities with the plot\n§7(armour stands, pets, item frames)", value: c.saveEntities },
            { key: "priority", type: "slider", label: "Region priority of spaces", min: 1, max: 100, value: c.priority },
            { key: "cornerBlock", type: "text", label: "Corner marker block (blank = none)", value: c.cornerBlock },
            { key: "visitsEnabled", type: "toggle", label: "Plot visiting (server-wide)\n§7Off: nobody may visit anybody's plot", value: c.visitsEnabled !== false },
            // (no "New plots have No PvP on" any more: PvP is on on every open plot, off while closed)
        ],
    });
    if (!res) return back();
    const price = parseAmount(res.defaultPrice);
    if (!Number.isFinite(price) || price < 0) {
        err(player, `"${res.defaultPrice}" is not a valid price.`);
        return back();
    }
    setCfg("enabled", res.enabled);
    setCfg("defaultPrice", price);
    setCfg("autosaveSeconds", res.autosaveSeconds);
    setCfg("gap", res.gap);
    setCfg("autoLoadOnJoin", res.autoLoadOnJoin);
    setCfg("saveEntities", res.saveEntities);
    setCfg("priority", res.priority);
    setCfg("cornerBlock", String(res.cornerBlock ?? "").trim());
    setCfg("visitsEnabled", !!res.visitsEnabled);
    ok(player, "Plot settings saved. Existing spaces keep the priority they were made with.");
    return back();
}

function openStorage(player, back) {
    const s = storageOverview();
    const size = plotSize();
    const tpl = templateFor(size);
    return menu(player, {
        title: "Plot storage",
        body:
            `§7Players with a plot record: §f${s.players}\n` +
            `§7Saved builds: §f${s.saved}\n` +
            `§7Structures on disk: §f${s.structures < 0 ? "?" : s.structures}\n` +
            `§7Starter templates: §f${s.templates}\n` +
            `§7Gens parked in unloaded plots: §f${s.parked}\n` +
            `§7Blocks in the newest saves: §f${s.blocks}\n\n` +
            `§7Saves still in the old box format: §f${s.oldFormat}\n\n` +
            "§8One save = the plot's build area, 6 under the ground to the build limit (empty 64-high slabs are not stored); the rest of the cell is its preset or unclaimed state.",
        buttons: [
            tpl && {
                text: "§cDelete the template",
                run: () => {
                    deleteTemplate(size);
                    ok(player, "Starter template deleted. New plots will start from empty space.");
                    return back();
                },
            },
        ],
        back,
    });
}

function openWipe(player, back) {
    const list = allManifests().filter((m) => m.gen);
    return menu(player, {
        title: "Wipe a saved plot",
        body: list.length ? "§cThis erases that player's build for good." : "§7Nobody has a saved plot yet.",
        buttons: list.slice(0, LIST_LIMIT).map((m) => ({
            text: `§c${m.name ?? m.id}\n§8saved ${duration((Date.now() - (m.savedAt || Date.now())) / 1000)} ago`,
            run: async () => {
                const yes = await confirm(player, `Wipe ${m.name ?? m.id}'s plot?`, "§cThe build is erased for ever.");
                if (!yes) return back();
                const res = wipePlayer(m.id);
                if (!res.ok) err(player, res.error);
                else {
                    ok(player, `Wiped ${m.name ?? m.id}'s saved plot (${res.removed} structure(s)).`);
                    const online = onlinePlayer(m.id);
                    if (online) info(online, "An admin deleted your saved plot.");
                }
                return back();
            },
        })),
        back,
    });
}

export const plotsAdminMenu = { text: "Plots", icon: "textures/items/bed_red", open: openPlotsAdmin };

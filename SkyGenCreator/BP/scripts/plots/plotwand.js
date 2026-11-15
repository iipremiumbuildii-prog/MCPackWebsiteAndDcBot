// plots/plotwand.js — the PLOT SELECTION WAND (sg:plot_select_wand): which spaces get which
// PRESET (named unclaimed state, presets.js). Admins only; for anyone else it is an ordinary item.
// (Not the old "plot wand" the owner had removed: this one only selects spaces.)
//
//   tap any block in a space's 64x64 cell   that space in / out of the admin's selection
//   sneak + use in the air                   the menu: apply a preset to the selection (restored
//                                            at once on the FREE ones), save a new preset from the
//                                            plot you stand in, clear / select all, the presets
//
// While an admin holds the wand, the cells they selected are outlined in particles only they see.
// Nothing is changed inside a before-event: every action runs in system.run.
import { ItemStack, system, world } from "@minecraft/server";
import { every, onBreakBefore, onInteractBefore, onItemUseBefore, PRIORITY, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { clip, confirm, err, flow, info, menu, modal, ok, sound } from "../core/ui.js";
import { floorVec } from "../core/util.js";
import { spaceAround, stateProblem } from "./admin_state.js";
import { CELL, isCellSlot } from "./cells.js";
import { dimensionOf, queueClear, queueJob, slotLoaded } from "./jobs.js";
import { capturePreset, cleanName, deletePreset, getPreset, listPresets, presetByName, presetFits, setPresetOf, spacesUsing } from "./presets.js";
import { getPlot, listPlots, plotName } from "./plots.js";

export const PLOT_WAND_ID = "sg:plot_select_wand";
export const PLOT_WAND_HELP =
    "§fTap a block§7 in a plot's cell to select it (tap again to drop it); §fsneak + use in the air§7 for the menu: apply a preset, save one, select all.";

const selections = new Map(); // admin id -> Set(space id). Memory only: gone when they leave.
const lastTouch = new Map(); // admin id -> tick of their last tap on a block

world.afterEvents.playerLeave.subscribe((ev) => {
    selections.delete(ev.playerId);
    lastTouch.delete(ev.playerId);
});

function setOf(player) {
    let s = selections.get(player.id);
    if (!s) {
        s = new Set();
        selections.set(player.id, s);
    }
    return s;
}

/** The spaces this admin has selected that still exist. */
export function selectedSpaces(player) {
    const s = setOf(player);
    const out = [];
    for (const id of [...s]) {
        const slot = getPlot(id);
        if (slot) out.push(slot);
        else s.delete(id);
    }
    return out;
}

export function givePlotWand(player) {
    const stack = new ItemStack(PLOT_WAND_ID, 1);
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

function actionBar(player, text) {
    try {
        player.onScreenDisplay.setActionBar(text);
    } catch (e) {
        warnThrottled("plots.wand.actionbar", e);
    }
}

/** A tap on a block: the space whose cell holds it goes in or out of the selection. */
export function toggleAt(player, pos, dimId) {
    if (!player.isValid) return undefined;
    const slot = spaceAround(dimId, pos);
    if (!slot) return actionBar(player, "§eThat block is not in any plot's cell.");
    if (!isCellSlot(slot)) return err(player, `${plotName(slot)} is closer than 64 blocks to another space: it cannot take a preset.`);
    const s = setOf(player);
    const had = s.has(slot.id);
    if (had) s.delete(slot.id);
    else s.add(slot.id);
    sound(player, "random.click", had ? 0.8 : 1.3);
    return info(player, `${plotName(slot)} ${had ? "deselected" : "selected"} (${s.size} selected)`);
}

// ---------------------------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------------------------

export function openWandMenu(player, back) {
    const again = () => openWandMenu(player, back);
    const sel = selectedSpaces(player);
    const presets = listPresets();
    const names = sel.slice(0, 6).map(plotName).join(", ") + (sel.length > 6 ? ` +${sel.length - 6} more` : "");
    return menu(player, {
        title: "Plot Selection",
        body:
            `§7Selected: §f${sel.length}${sel.length ? `§7 (${names})` : ""}\n` +
            `§7Presets: §f${presets.length ? presets.map((p) => p.name).join(", ") : "none yet - save one from a free plot"}\n` +
            "§8Tap a block in a plot's cell with the wand to select it.",
        buttons: [
            ...presets.map((p) => ({
                text: `${clip(`Apply preset ${p.name}`)}\n§8to ${sel.length} selected plot(s)`,
                run: () => {
                    applyPreset(player, p.id);
                    return again();
                },
            })),
            { text: "Save new preset\n§8from this plot", run: () => openSavePreset(player, again) },
            {
                text: "Clear selection",
                run: () => {
                    setOf(player).clear();
                    ok(player, "Selection cleared (0 selected).");
                    return again();
                },
            },
            {
                text: "Select all",
                run: () => {
                    const s = setOf(player);
                    for (const slot of listPlots()) if (isCellSlot(slot)) s.add(slot.id);
                    ok(player, `Every plot selected (${s.size} selected).`);
                    return again();
                },
            },
            presets.length && { text: "Presets\n§8see or delete", run: () => openPresets(player, again) },
        ],
        back,
    });
}

/**
 * Point every selected space at this preset; the FREE ones are put back to it at once, the held
 * ones when they are released. -> { ok, set, queued, skipped } | { ok: false, error }
 */
export function applyPreset(player, id) {
    const p = getPreset(id);
    if (!p) return failTo(player, "That preset no longer exists.");
    const sel = selectedSpaces(player);
    if (!sel.length) return failTo(player, "Select some plots first: tap a block in each plot's cell with the wand.");
    const skipped = [];
    const free = [];
    for (const slot of sel) {
        if (!presetFits(slot, p)) {
            skipped.push(slot);
            continue;
        }
        setPresetOf(slot, p.id);
        if (!slot.ownerId && !slot.reserved && !slot.pending) free.push(slot);
    }
    let queued = 0;
    let done = 0;
    let failed = 0;
    for (const slot of free) {
        const res = queueClear(slot, (out) => {
            if (out.ok) done++;
            else failed++;
            if (done + failed === queued && player.isValid) {
                ok(player, `Preset ${p.name} is restored on ${done} free plot(s).${failed ? ` §c${failed} could not be (not loaded).` : ""}`);
            }
        });
        if (res.ok) queued++;
        else failed++;
    }
    const set = sel.length - skipped.length;
    const held = set - free.length;
    info(
        player,
        `Preset §f${p.name}§7 set on ${set} plot(s); restoring ${queued} free one(s) now.` +
            (held ? ` ${held} claimed one(s) get it when released.` : "") +
            (skipped.length ? ` §e${skipped.length} skipped (their cell is too short for it).` : ""),
    );
    return { ok: true, set, queued, skipped: skipped.length };
}

function failTo(player, error) {
    err(player, error);
    return { ok: false, error };
}

/** Capture the free space `slot` (its whole cell) as the preset `name`. -> the queue's answer */
export function savePreset(player, slot, name) {
    const bad = stateProblem(slot);
    if (bad) return failTo(player, bad);
    const clean = cleanName(name);
    if (!clean) return failTo(player, "A preset needs a name.");
    function* job() {
        const dim = dimensionOf(slot);
        if (!dim) return { ok: false, reason: "dimension" };
        if (!slotLoaded(slot)) return { ok: false, reason: "unloaded" };
        return yield* capturePreset(slot, dim, clean);
    }
    const res = queueJob("plots.job.preset", slot, undefined, job(), (out) => {
        if (!player.isValid) return;
        if (out.ok) ok(player, `Preset §f${out.name}§a ${out.updated ? "updated" : "saved"} from ${plotName(slot)} (${out.slabs} slab(s) with blocks).`);
        else err(player, `Could not save the preset: ${out.error ?? out.reason}.`);
    });
    if (!res.ok) return failTo(player, res.error);
    info(player, `Saving ${plotName(slot)}'s whole 64x64 cell as preset §f${clean}§7…`);
    return res;
}

async function openSavePreset(player, back) {
    const slot = spaceAround(player.dimension, player.location);
    if (!slot) {
        err(player, "Stand inside the free plot (anywhere in its 64x64 cell) whose look you want to save.");
        return back();
    }
    const bad = stateProblem(slot);
    if (bad) {
        err(player, bad);
        return back();
    }
    const res = await modal(player, {
        title: "Save new preset",
        fields: [{ key: "name", type: "text", label: `A name for how ${plotName(slot)} looks now (its whole cell)`, value: "Default" }],
    });
    if (!res) return back();
    const old = presetByName(res.name);
    if (old) {
        const yes = await confirm(player, `Update ${clip(old.name, 16)}?`, `§7Preset §f${old.name}§7 is replaced by how ${plotName(slot)} looks now.`, "Update");
        if (!yes) return back();
    }
    savePreset(player, slot, res.name);
    return back();
}

/** Admin > Plots > Presets, and the wand's "Presets": each one, how many plots use it, delete. */
export function openPresets(player, back) {
    const again = () => openPresets(player, back);
    const list = listPresets();
    return menu(player, {
        title: "Plot presets",
        body: list.length
            ? "§7A preset is a saved unclaimed look of a whole 64x64 cell. Tap one to delete it."
            : "§7No presets yet. Stand in a free plot, sneak + use the Plot Selection Wand in the air, and save one.",
        buttons: list.map((p) => ({
            text: `§c${clip(`Delete ${p.name}`)}\n§8used by ${spacesUsing(p.id).length} plot(s)`,
            run: async () => {
                const users = spacesUsing(p.id).length;
                if (users) {
                    const yes = await confirm(
                        player,
                        `Delete ${clip(p.name, 16)}?`,
                        `§c${users} plot(s) use this preset.§7 They go back to their own saved unclaimed state (or the template).`,
                        "Delete",
                    );
                    if (!yes) return again();
                }
                deletePreset(p.id);
                ok(player, `Preset ${p.name} deleted.${users ? ` ${users} plot(s) no longer use it.` : ""}`);
                return again();
            },
        })),
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------------------------

function aimedAtBlock(player) {
    try {
        return !!player.getBlockFromViewDirection({ maxDistance: 6 })?.block;
    } catch {
        return false;
    }
}

function holdingWand(player) {
    try {
        const container = player.getComponent("minecraft:inventory")?.container;
        return container?.getItem(player.selectedSlotIndex)?.typeId === PLOT_WAND_ID;
    } catch {
        return false;
    }
}

onInteractBefore(
    PRIORITY.WAND,
    (ev) => {
        if (ev.itemStack?.typeId !== PLOT_WAND_ID) return false;
        const player = ev.player;
        if (!isAdmin(player)) return false; // an ordinary item for everyone else
        ev.cancel = true; // selecting a plot by its chest must not also open the chest
        if (!ev.isFirstEvent) return true; // fires every tick while the button is held
        const pos = floorVec(ev.block.location);
        const dimId = ev.block.dimension.id;
        lastTouch.set(player.id, system.currentTick);
        system.run(() => toggleAt(player, pos, dimId));
        return true;
    },
    "plots.wand.interact",
);

onItemUseBefore(
    PRIORITY.WAND,
    (ev) => {
        if (ev.itemStack?.typeId !== PLOT_WAND_ID) return false;
        const player = ev.source;
        if (!isAdmin(player)) return false;
        ev.cancel = true;
        // A tap aimed at a block is a selection, not the menu (the two events come in either order).
        if (system.currentTick - (lastTouch.get(player.id) ?? -100) < 4) return true;
        if (aimedAtBlock(player)) return true;
        const sneaking = player.isSneaking;
        system.run(() => {
            if (!player.isValid) return;
            if (sneaking) flow(player, (p) => openWandMenu(p));
            else actionBar(player, "§7Tap a block to select its plot · §fsneak + use in the air§7 for the menu");
        });
        return true;
    },
    "plots.wand.itemUse",
);

onBreakBefore(
    PRIORITY.WAND,
    (ev) => {
        if (ev.itemStack?.typeId !== PLOT_WAND_ID || !isAdmin(ev.player)) return false;
        ev.cancel = true; // the wand never breaks anything
        return true;
    },
    "plots.wand.break",
);

// ---------------------------------------------------------------------------------------------
// The outline: the nearest selected cells, a ring of particles just above the ground.
// ---------------------------------------------------------------------------------------------

const OUTLINE_PARTICLE = "minecraft:villager_happy";
const OUTLINE_CELLS = 4;
const OUTLINE_STEP = 4;
const OUTLINE_REACH = 160;

export function outlinePoints(slot) {
    const y = slot.groundY + 1.2;
    const x0 = slot.cell.x;
    const z0 = slot.cell.z;
    const out = [];
    for (let t = 0; t < CELL; t += OUTLINE_STEP) {
        out.push({ x: x0 + t, y, z: z0 }, { x: x0 + CELL, y, z: z0 + t }, { x: x0 + CELL - t, y, z: z0 + CELL }, { x: x0, y, z: z0 + CELL - t });
    }
    return out;
}

every(10, "plots.wand.draw", () => {
    for (const player of world.getAllPlayers()) {
        if (!selections.get(player.id)?.size || !isAdmin(player) || !holdingWand(player)) continue;
        const loc = player.location;
        const near = selectedSpaces(player)
            .filter((s) => s.dim === player.dimension.id && isCellSlot(s))
            .map((s) => ({ s, d: Math.hypot(s.cell.x + CELL / 2 - loc.x, s.cell.z + CELL / 2 - loc.z) }))
            .filter((e) => e.d <= OUTLINE_REACH)
            .sort((a, b) => a.d - b.d)
            .slice(0, OUTLINE_CELLS);
        try {
            for (const { s } of near) for (const p of outlinePoints(s)) player.spawnParticle(OUTLINE_PARTICLE, p);
        } catch (e) {
            warnThrottled("plots.wand.particles", e);
        }
    }
});

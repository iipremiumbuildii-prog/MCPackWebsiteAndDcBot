// plots/admin_place.js — where plot spaces go. Admins choose it in Admin > Plots (or /plotadmin),
// never by typing coordinates and never with a special item:
//
//   Place a space here        a 64x64 cell centred on the admin, the block under their feet is
//                             ground level. The cell's outline is shown in particles for ~10 s,
//                             then "Place it?".
//   Fill an area              the Zone Wand box (the one selection tool the owner already uses
//                             for zones, mines and KOTH; a WorldEdit selection is the fallback,
//                             the same rule world/zones_menu.js follows), tiled with cells at a
//                             64-block pitch after a confirm that says how many fit.
//
// The arithmetic and every refusal are grid.js's (spaceBoundsAt, heightProblem, overlapsExisting,
// areaPlan, createSpaceAt, createFromSelection), so the two paths can never disagree with it.
import { system } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { confirm, err, flow, info, modal, ok } from "../core/ui.js";
import { parseAmount, vecStr } from "../core/util.js";
import { getSelection, outlinePoints } from "../we/selection.js";
import { getZoneSelection, giveZoneWandIfMissing } from "../world/zonewand.js";
import { areaPlan, createFromSelection, createSpaceAt, heightProblem, overlapsExisting, spaceBoundsAt } from "./grid.js";
import { cfg, plotName, plotSize } from "./plots.js";

export const PREVIEW_TICKS = 200; // ~10 seconds of outline before the confirm
const DRAW_EVERY = 10;
const PARTICLE = "minecraft:endrod";

const previews = new Map(); // playerId -> token of the preview that is running

/** The block under the admin's feet: the ground level of a space placed "here". */
export function groundUnder(player) {
    const p = player.location;
    return { x: Math.floor(p.x), y: Math.floor(p.y) - 1, z: Math.floor(p.z) };
}

function problemAt(dimension, box) {
    const bad = heightProblem(dimension, box);
    if (bad) return `A plot space does not fit here: ${bad}.`;
    const clash = overlapsExisting(dimension.id, box);
    if (clash) return `A space here would overlap ${plotName(clash)}. Move further away.`;
    return undefined;
}

// The cell's outline, only the ground part (the cell itself reaches the build limit).
function draw(player, box) {
    const min = box.cell ? { x: box.cell.x, y: box.groundY - 6, z: box.cell.z } : box.min;
    const max = box.cell ? { x: box.cell.x + 63, y: box.groundY + 4, z: box.cell.z + 63 } : box.max;
    try {
        for (const p of outlinePoints(min, max)) player.spawnParticle(PARTICLE, p);
    } catch {
        // particle ids move between versions; the outline is decoration only
    }
}

/**
 * Admin > Plots > "Place a space here". The outline shows for PREVIEW_TICKS, then the
 * confirm opens; `back` runs after the answer (or straight away on a refusal).
 */
export function startPlaceHere(player, back) {
    const dimension = player.dimension;
    const pos = groundUnder(player);
    const box = spaceBoundsAt(pos, dimension.id);
    const bad = problemAt(dimension, box);
    if (bad) {
        err(player, bad);
        return back?.();
    }
    const token = {};
    previews.set(player.id, token);
    const size = plotSize();
    info(player, `§7The outline shows the §f64x64§7 cell the space would own (build area §f${size.x}x${size.z}§7 in its middle). You will be asked to confirm in 10 seconds.`);
    let left = PREVIEW_TICKS;
    const step = () => {
        if (previews.get(player.id) !== token || !player.isValid) return;
        draw(player, box);
        try {
            player.onScreenDisplay.setActionBar(`§ePlot space preview §7- confirm in §f${Math.ceil(left / 20)}s`);
        } catch (e) {
            warnThrottled("plots.place.actionbar", e);
        }
        left -= DRAW_EVERY;
        if (left > 0) {
            system.runTimeout(step, DRAW_EVERY);
            return;
        }
        previews.delete(player.id);
        flow(player, (p) => confirmPlace(p, dimension, pos, box, back));
    };
    step();
    return undefined;
}

async function confirmPlace(player, dimension, pos, box, back) {
    const size = plotSize();
    const yes = await confirm(
        player,
        "Place it?",
        `§7A plot space with its own §f64x64§7 cell (build area §f${size.x}x${size.z}§7), the outline you just saw:\n` +
            `§7from §f${vecStr(box.min)}§7 to §f${vecStr(box.max)}§7.\n` +
            `§7Ground level is the block under your feet; the plot keeps §f6§7 layers under it and everything above.\n` +
            `§7Price to claim: §f${fmtMoney(cfg().defaultPrice)}`,
        "Place it",
        "Cancel",
    );
    if (!yes) {
        info(player, "Nothing was placed.");
        return back?.();
    }
    // Checked again: another admin may have placed something there during the preview.
    const res = createSpaceAt(dimension, pos, cfg().defaultPrice);
    if (!res.ok) err(player, res.error);
    else ok(player, `${plotName(res.plot)} placed: §f${vecStr(res.plot.min)}§a → §f${vecStr(res.plot.max)}§a.`);
    return back?.();
}

// ---------------------------------------------------------------------------------------------
// Fill an area
// ---------------------------------------------------------------------------------------------

/** The Zone Wand box first, the WorldEdit selection as the fallback (world/zones_menu.js rule). */
export function markedArea(player) {
    return getZoneSelection(player) ?? getSelection(player);
}

export const MARK_HELP = "Mark the area with the §fZone Wand§c first: left-click one corner, right-click the opposite corner.";

/**
 * Admin > Plots > "Fill an area with spaces" (and /plotadmin grid [gap]). With `gapArg` the
 * road width is given and the form is skipped; the confirm that says how many fit never is.
 */
export async function startFill(player, back, gapArg) {
    const sel = markedArea(player);
    if (!sel) {
        const given = giveZoneWandIfMissing(player);
        err(player, MARK_HELP + (given ? " §7A Zone Wand was put in your inventory." : ""));
        return back?.();
    }
    // The pitch is always 64 (one cell per space); `gapArg` is only kept for /plotadmin grid [gap].
    const gap = gapArg ?? 0;
    let price = cfg().defaultPrice;
    if (gapArg === undefined) {
        const res = await modal(player, {
            title: "Fill with plot spaces",
            fields: [{ key: "price", type: "text", label: "Price to claim one", value: String(cfg().defaultPrice) }],
        });
        if (!res) return back?.();
        price = parseAmount(res.price);
        if (!Number.isFinite(price) || price < 0) {
            err(player, `"${res.price}" is not a valid price.`);
            return back?.();
        }
    }
    // Ground level is the lower corner's y - the same rule createFromSelection() applies.
    const plan = areaPlan({ x: sel.min.x, y: sel.min.y, z: sel.min.z }, { x: sel.max.x, y: sel.min.y, z: sel.max.z }, gap, sel.dimension.id);
    if (!plan.ok) {
        err(player, plan.error);
        return back?.();
    }
    const fits = plan.boxes.filter((b) => !problemAt(sel.dimension, b)).length;
    if (!fits) {
        const why = heightProblem(sel.dimension, plan.boxes[0]); // one ground level for the whole field
        err(player, why ? `No plot space fits there: ${why}.` : "Every space in that area would overlap an existing space or not fit.");
        return back?.();
    }
    const skipped = plan.count - fits;
    const size = plotSize();
    const yes = await confirm(
        player,
        "Fill this area?",
        `§f${fits}§7 plot space(s) fit, one §f64x64§7 cell each with a §f${size.x}x${size.z}§7 build area (${plan.countX} x ${plan.countZ}` +
            `${skipped ? `, §e${skipped} skipped§7 - they overlap a space or do not fit` : ""}).\n` +
            `§7Ground level: §fy ${plan.groundY}§7 · price: §f${fmtMoney(price)}§7 each.`,
        "Place them",
        "Cancel",
    );
    if (!yes) {
        info(player, "Nothing was placed.");
        return back?.();
    }
    const out = createFromSelection(sel, gap, price);
    if (!out.ok) err(player, out.error);
    else {
        ok(player, `Created §f${out.plots.length}§a space(s) (${out.countX} x ${out.countZ}).` + (out.skipped ? ` §7${out.skipped} skipped (overlap).` : ""));
    }
    return back?.();
}

// plots/admin_state.js — Admin > Plots, the cell side: "Save unclaimed state" for the free space
// the admin stands in (anywhere in its 64x64 cell) or for every free space at once, and the two
// warnings the main screen shows - spaces closer than 64 apart (legacy) and spaces with no
// unclaimed state (they fall back to air + the starter template when a plot is released).
import { err, info, ok } from "../core/ui.js";
import { CELL, isCellSlot } from "./cells.js";
import { isBusy, queueCaptureState, slotLoaded } from "./jobs.js";
import { freeStateOf, spacesWithoutState } from "./states.js";
import { legacySpaces } from "./migrate.js";
import { listPlots, plotAt, plotName } from "./plots.js";

const NAMES_SHOWN = 6;

/** The space whose build area - or failing that, whose cell - contains this position. */
export function spaceAround(dimension, pos) {
    const hit = plotAt(dimension, pos);
    if (hit) return hit;
    const x = Math.floor(pos.x);
    const z = Math.floor(pos.z);
    const dimId = typeof dimension === "string" ? dimension : dimension.id;
    return listPlots().find((s) => s.dim === dimId && s.cell && x >= s.cell.x && x < s.cell.x + CELL && z >= s.cell.z && z < s.cell.z + CELL);
}

function names(list) {
    const shown = list.slice(0, NAMES_SHOWN).map(plotName).join(", ");
    return list.length > NAMES_SHOWN ? `${shown} +${list.length - NAMES_SHOWN} more` : shown;
}

/** Body lines for Admin > Plots (empty when there is nothing to warn about). */
export function cellWarnings() {
    const lines = [];
    const legacy = legacySpaces();
    if (legacy.length) {
        lines.push(
            `§c${legacy.length} space(s) are closer than 64 blocks to another one§7 (${names(legacy)}). ` +
                "They keep the old fixed box and cannot hold a full-cell save or grow. Delete them and place them again (64 apart) when they are free.",
        );
    }
    const missing = spacesWithoutState();
    if (missing.length) {
        lines.push(`§eNo unclaimed state saved for ${missing.length} space(s)§7 (${names(missing)}): a released plot is cleared to air + the template.`);
    }
    return lines;
}

/** Why this space cannot have its unclaimed state saved right now, or undefined. */
export function stateProblem(slot) {
    if (!isCellSlot(slot)) return `${plotName(slot)} is closer than 64 blocks to another space (legacy).`;
    if (slot.ownerId || slot.reserved) return `${plotName(slot)} is not free - a player's plot is in it.`;
    if (isBusy(slot.id)) return `${plotName(slot)} is busy — try again in a moment.`;
    if (!slotLoaded(slot)) return `${plotName(slot)}'s chunks are not loaded - go closer to it.`;
    return undefined;
}

export const KIND_TEXT = { cell: "unclaimed cell", area: "unclaimed plot area" };

/** Save one space's unclaimed state of this kind ("cell" | "area"), telling the admin. */
export function saveStateOf(player, slot, kind = "cell") {
    const bad = stateProblem(slot);
    if (bad) return err(player, bad);
    const had = !!freeStateOf(slot, kind);
    const res = queueCaptureState(
        slot,
        (out) => {
            if (!player.isValid) return;
            if (out.ok) ok(player, `${plotName(slot)}'s ${KIND_TEXT[kind]} is ${had ? "updated" : "saved"} (${out.slabs} slab(s) with blocks).`);
            else err(player, `Could not save ${plotName(slot)}'s ${KIND_TEXT[kind]}: ${out.error ?? out.reason}.`);
        },
        kind,
    );
    if (!res.ok) return err(player, res.error);
    const what = kind === "area" ? "its plot area (the base area in the middle of the cell)" : "its whole 64x64 cell";
    return info(player, `Saving ${what} as ${plotName(slot)}'s ${KIND_TEXT[kind]}…`);
}

/** "Save unclaimed cell / plot area (this plot)": the free space the admin is standing in. */
export function saveStateHere(player, kind = "cell") {
    const slot = spaceAround(player.dimension, player.location);
    if (!slot) return err(player, "Stand inside a plot space's 64x64 cell first.");
    return saveStateOf(player, slot, kind);
}

/** "(all free plots)": every free, loaded cell space, one job each. */
export function saveStateAll(player, kind = "cell") {
    let queued = 0;
    const skipped = [];
    let saved = 0;
    let failed = 0;
    for (const slot of listPlots()) {
        if (!isCellSlot(slot) || slot.ownerId || slot.reserved) continue;
        if (stateProblem(slot)) {
            skipped.push(slot);
            continue;
        }
        const res = queueCaptureState(
            slot,
            (out) => {
                if (out.ok) saved++;
                else failed++;
                if (saved + failed === queued && player.isValid) {
                    ok(player, `The ${KIND_TEXT[kind]} is saved for ${saved} free space(s).${failed ? ` §c${failed} failed.` : ""}`);
                }
            },
            kind,
        );
        if (res.ok) queued++;
        else skipped.push(slot);
    }
    if (!queued && !skipped.length) return info(player, "There are no free cell spaces to save.");
    const rest = skipped.length ? ` §e${skipped.length} skipped (not loaded or busy): ${names(skipped)}.` : "";
    return info(player, `Saving the ${KIND_TEXT[kind]} of ${queued} free space(s)…${rest}`);
}

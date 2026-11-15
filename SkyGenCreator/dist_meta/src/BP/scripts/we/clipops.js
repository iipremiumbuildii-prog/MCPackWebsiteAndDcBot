import { BlockPermutation } from "@minecraft/server";
import { err, info, ok } from "../core/ui.js";
import { commas, vecStr } from "../core/util.js";
import {
    clipBlocks,
    copySelection,
    deleteSchem,
    describeClip,
    flipClip,
    getClip,
    listSchems,
    loadSchem,
    pasteBounds,
    pasteSkipAir,
    placeClip,
    rotateClip,
    saveSchem,
} from "./clipboard.js";
import { runEdit } from "./ops.js";
import { getSelection } from "./selection.js";
import { volumeOf } from "./struct.js";

let AIR;
function air() {
    if (!AIR) AIR = BlockPermutation.resolve("minecraft:air");
    return AIR;
}

function bad(player, e) {
    err(player, String(e?.message ?? e));
    return false;
}

export function doCopy(player) {
    try {
        const clip = copySelection(player);
        ok(player, `Copied ${describeClip(clip)}`);
        info(player, "§7Paste puts it back the same way round relative to you. §f/schem save <name>§7 keeps it forever.");
        return true;
    } catch (e) {
        return bad(player, e);
    }
}

export function doCut(player) {
    const sel = getSelection(player);
    if (!sel) return bad(player, new Error("Select two corners first with the wand."));
    try {
        copySelection(player);
    } catch (e) {
        return bad(player, e);
    }
    return runEdit(player, {
        label: "Cut",
        dimension: sel.dimension,
        bounds: sel,
        estimate: volumeOf(sel.min, sel.max),
        plan: (s) => {
            s.note = "Copied to your clipboard - §f/paste§7 puts it somewhere else.";
            return s.fillCuboid(sel.min, sel.max, air());
        },
    });
}

export function doPaste(player, skipAir) {
    const clip = getClip(player);
    if (!clip) return bad(player, new Error("Nothing copied yet. Select an area and use §f/copy§c."));
    const target = pasteBounds(player, clip);
    // structureManager.place cannot write outside the world, so say so plainly instead of letting
    // the paste half-fail with an engine message about chunks.
    const range = player.dimension.heightRange;
    if (target.min.y < range.min || target.max.y > range.max - 1) {
        return bad(
            player,
            new Error(
                `That paste would reach y ${target.min.y} to ${target.max.y}, and this dimension only goes from ` +
                    `${range.min} to ${range.max - 1}. Move up or down and paste again.`,
            ),
        );
    }
    if (skipAir && (clip.rot || clip.mx || clip.mz)) {
        return bad(
            player,
            new Error("§fpaste skipair§c cannot turn blocks. Paste without skipair, or use §f/rotate§c to get back to 0°."),
        );
    }
    return runEdit(player, {
        label: skipAir ? "Paste (skip air)" : "Paste",
        bounds: { min: target.min, max: target.max },
        estimate: clipBlocks(clip),
        plan: function* (s) {
            if (skipAir) {
                yield* pasteSkipAir(s, clip, target.origin);
                return;
            }
            try {
                placeClip(clip, s.dimension, target.origin);
                s.changed += clipBlocks(clip);
            } catch (e) {
                s.skipped += clipBlocks(clip);
                s.note = `The paste failed: ${e?.message ?? e}. Stand closer so the chunks are loaded.`;
            }
            s.since = s.budget;
            yield;
        },
        onDone: (s) => {
            ok(player, `Pasted at §f${vecStr(target.origin)}§a (${commas(s.changed)} blocks). §f/undo§a takes it back.`);
            if (s.note) info(player, s.note);
        },
    });
}

export function doRotate(player, degrees) {
    try {
        const clip = rotateClip(player, degrees);
        ok(player, `Clipboard is now at §f${clip.rot}°§a. ${describeClip(clip)}`);
        return true;
    } catch (e) {
        return bad(player, e);
    }
}

export function doFlip(player, axis) {
    const a = String(axis ?? "").toLowerCase();
    if (a !== "x" && a !== "z") return bad(player, new Error("Flip along §fx§c or §fz§c."));
    try {
        const clip = flipClip(player, a);
        ok(player, `Flipped. ${describeClip(clip)}`);
        return true;
    } catch (e) {
        return bad(player, e);
    }
}

export function doSchem(player, action, name) {
    try {
        if (action === "list") {
            const names = listSchems();
            player.sendMessage(
                names.length
                    ? `§8--- §bSchematics §8---\n§f${names.join("§7, §f")}`
                    : "§7No schematics saved yet. Copy something and use §f/schem save <name>§7.",
            );
            return true;
        }
        if (!name) {
            err(player, `§f/schem ${action}§c needs a name, for example §f/schem ${action} starter_island§c.`);
            return false;
        }
        if (action === "save") {
            const saved = saveSchem(player, name);
            ok(player, `Saved schematic §f${saved}§a. It survives restarts - §f/schem load ${saved}§a then §f/paste§a.`);
            return true;
        }
        if (action === "load") {
            const clip = loadSchem(player, name);
            ok(player, `Loaded §f${clip.name}§a. ${describeClip(clip)}`);
            info(player, "§7Stand where you want it and use §f/paste§7.");
            return true;
        }
        if (action === "delete") {
            const gone = deleteSchem(name);
            if (gone) ok(player, `Deleted schematic §f${name}§a.`);
            else err(player, `There is no schematic called "${name}".`);
            return gone;
        }
        err(player, "Use §f/schem save|load|list|delete [name]§c.");
        return false;
    } catch (e) {
        return bad(player, e);
    }
}

import { err, info } from "../core/ui.js";
import { runEdit } from "./ops.js";
import { parseMask } from "./pattern.js";
import { getSelection } from "./selection.js";
import { cuboidPoints } from "./shapes.js";
import { volumeOf } from "./struct.js";

// Read-only reports. They still go through the edit engine (with history switched off) because a
// big selection is millions of getBlock calls and must not be allowed to stall the server.

function needSelection(player) {
    const sel = getSelection(player);
    if (!sel) {
        err(player, "Make a selection first with the wand.");
        return undefined;
    }
    return sel;
}

export function doCount(player, maskText) {
    const sel = needSelection(player);
    if (!sel) return false;
    let mask;
    try {
        mask = parseMask(maskText);
    } catch (e) {
        err(player, String(e?.message ?? e));
        return false;
    }
    let hits = 0;
    return runEdit(player, {
        label: "Count",
        dimension: sel.dimension,
        bounds: sel,
        history: false,
        estimate: volumeOf(sel.min, sel.max),
        plan: function* (s) {
            for (const pos of cuboidPoints(sel.min, sel.max)) {
                if (s.canceled) return;
                const block = s.blockAt(pos);
                s.visited++;
                s.since++;
                if (block && mask.matches(block)) hits++;
                if (s.due()) yield;
            }
        },
        onDone: () => info(player, `§f${hits}§7 block(s) match §f${mask.text}§7 in the selection.`),
    });
}

export function doDistr(player) {
    const sel = needSelection(player);
    if (!sel) return false;
    const tally = new Map();
    return runEdit(player, {
        label: "Distribution",
        dimension: sel.dimension,
        bounds: sel,
        history: false,
        estimate: volumeOf(sel.min, sel.max),
        plan: function* (s) {
            for (const pos of cuboidPoints(sel.min, sel.max)) {
                if (s.canceled) return;
                const block = s.blockAt(pos);
                s.visited++;
                s.since++;
                if (block) tally.set(block.typeId, (tally.get(block.typeId) ?? 0) + 1);
                if (s.due()) yield;
            }
        },
        onDone: () => {
            const total = [...tally.values()].reduce((a, b) => a + b, 0) || 1;
            const rows = [...tally.entries()]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 15)
                .map(([id, n]) => `§f${((n / total) * 100).toFixed(1)}%§7 §8(${n}) §b${id.replace("minecraft:", "")}`);
            player.sendMessage(`§8--- §bBlocks in selection §8---\n${rows.join("\n")}`);
        },
    });
}

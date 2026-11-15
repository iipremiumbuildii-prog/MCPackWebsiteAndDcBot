// we/limits.js - WorldEdit > Limits (admins only). Moved here from the admin panel's old
// "Performance & Limits" form; the gen limit that form also held lives only in Gens > Gen settings.
import { requireAdmin } from "../core/perm.js";
import { setSetting, settings } from "../core/settings.js";
import { err, modal, ok } from "../core/ui.js";
import { parseCount } from "../core/util.js";

export async function openLimits(player, back) {
    if (!requireAdmin(player)) return undefined;
    const s = settings();
    const res = await modal(player, {
        title: "WorldEdit Limits",
        fields: [
            { key: "weMaxBlocks", type: "text", label: "Largest edit in blocks (e.g. 2m)", value: String(s.weMaxBlocks) },
            { key: "weBlocksPerTick", type: "text", label: "Blocks changed per tick\n§7Lower this if big edits lag the server.", value: String(s.weBlocksPerTick) },
            { key: "weHistorySize", type: "slider", label: "Undo steps kept per builder", min: 1, max: 50, value: s.weHistorySize },
            { key: "weSelectionParticles", type: "toggle", label: "Show the selection outline", value: s.weSelectionParticles },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const nums = {};
    for (const key of ["weMaxBlocks", "weBlocksPerTick"]) {
        const n = parseCount(res[key]); // block counts - whole numbers, at least 1
        if (!Number.isFinite(n) || n < 1) return err(player, `"${res[key]}" is not a valid number for ${key}.`);
        nums[key] = n;
    }
    for (const [key, n] of Object.entries(nums)) setSetting(key, n);
    setSetting("weHistorySize", res.weHistorySize);
    setSetting("weSelectionParticles", res.weSelectionParticles);
    ok(player, "Limits saved.");
    return back();
}

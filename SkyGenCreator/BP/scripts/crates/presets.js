// crates/presets.js - installing the preset crate set (presets_data.js): the admin's one-tap
// "Add Preset Crates" (Admin > Rewards & Events > Crates), and a one-time auto-install on every world
// (the owner asked for these crates, so a world that already has crates gets the missing ones too).
//
// Never overwrites and never duplicates: a preset is skipped when a crate already has its id OR its
// name (ignoring case and colours - /givekey and the Discord daily crate find crates by name too).
// The auto-install runs once per world (PRESET_FLAG, a world dynamic property): it is set whether or
// not anything was installed, so an admin who later deletes a preset - or every crate - never gets
// them pushed in again. It waits AUTO_DELAY_TICKS after the module starts, so the scripts' own
// start-up (and any crate made in that window) comes first.
import { system, world } from "@minecraft/server";
import { safe } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, ok } from "../core/ui.js";
import { syncLabels } from "./labels.js";
import { PRESET_CRATES, PRESET_FLAG, presetById } from "./presets_data.js";
import { displayName, getCrate, installCrate, listCrates, plainName, stripColour } from "./store.js";

export const AUTO_DELAY_TICKS = 200;
export const PRESET_BUTTON = "§bAdd Preset Crates";

function nameTaken(name) {
    const want = stripColour(name).trim().toLowerCase();
    return listCrates().some((c) => plainName(c).toLowerCase() === want);
}

/** The presets this world does not have yet (by id and by name). */
export function missingPresets() {
    return PRESET_CRATES.filter((p) => !getCrate(p.id) && !nameTaken(p.name));
}

/** Install every missing preset. Returns { added: [ids], skipped: [ids] }. */
export function installPresets() {
    const added = [];
    const skipped = [];
    for (const p of PRESET_CRATES) {
        if (getCrate(p.id) || nameTaken(p.name)) {
            skipped.push(p.id);
            continue;
        }
        if (installCrate(presetById(p.id))) added.push(p.id);
        else skipped.push(p.id);
    }
    if (added.length) syncLabels();
    return { added, skipped };
}

/** The once-per-world auto-install. True when it added at least one preset just now. */
export function autoInstallPresets() {
    if (world.getDynamicProperty(PRESET_FLAG) === true) return false;
    world.setDynamicProperty(PRESET_FLAG, true);
    return installPresets().added.length > 0;
}

/** Called from the crates module's init(). */
export function scheduleAutoInstall() {
    if (world.getDynamicProperty(PRESET_FLAG) === true) return;
    system.runTimeout(safe("crates.presets", () => autoInstallPresets()), AUTO_DELAY_TICKS);
}

/** Admin > Crates > Add Preset Crates: list what will be added, confirm, add. */
export async function presetsFlow(player, back) {
    const missing = missingPresets();
    if (!missing.length) {
        ok(player, "Every preset crate is already here (same id or name). Nothing was changed.");
        return back();
    }
    const lines = missing.map((p) => `§7- ${p.colour}${p.name}§7: ${p.rewards.length} rewards, ${p.keyPrice > 0 ? `keys ${fmtMoney(p.keyPrice)}` : "keys not sold"}`);
    const sure = await confirm(
        player,
        "Add Preset Crates",
        `Add ${missing.length} ready-made crate${missing.length === 1 ? "" : "s"}?\n\n${lines.join("\n")}\n\n` +
            "§7Crates you already have are never changed. Afterwards, make a block each crate (Add crate block), " +
            "and change any reward, chance or key price like any other crate.",
        "Add",
    );
    if (!sure) return back();
    if (!requireAdmin(player)) return undefined;
    const { added } = installPresets();
    if (!added.length) err(player, "Nothing was added - those crates appeared in the meantime.");
    else ok(player, `Added ${added.map((id) => displayName(getCrate(id))).join("§a, ")}§a. Now place their blocks.`);
    return back();
}

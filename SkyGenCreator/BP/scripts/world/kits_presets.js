// world/kits_presets.js - installing the preset kit set (kits_presets_data.js): the admin's one-tap
// "Add Preset Kits" (Admin > Rewards & Events > Kits), and a one-time auto-install on every world (a
// world that already has kits gets the missing ones too), the same way the preset crates install.
//
// Never overwrites and never duplicates: a preset is skipped when a kit already has its id OR its name
// as its name (ignoring case and colours - /kit finds kits by name). The auto-install runs once per
// world (KIT_PRESET_FLAG, a world dynamic property): it is set whether or not anything was installed,
// so an admin who later deletes a preset - or every kit - never gets them pushed in again. It waits
// AUTO_DELAY_TICKS after the module starts, so the scripts' own start-up comes first.
//
// The Starter preset is saved as "starter": kits.js applies the starter rules to it on save, the Kit
// Box shows it (the same items as its built-in kit), and new players get it on their first join.
import { system, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { getGenType, makeGenEgg } from "../gens/registry.js";
import { getKit, listKits, saveKit, setKitPresetsFlow, snapshotItem } from "./kits.js";
import { KIT_PRESET_FLAG, PRESET_KITS, presetKitById } from "./kits_presets_data.js";

export const AUTO_DELAY_TICKS = 200;
export const KIT_PRESET_BUTTON = "§bAdd Preset Kits";

const plain = (text) =>
    String(text ?? "")
        .replace(/§./g, "")
        .trim()
        .toLowerCase();

function taken(p) {
    if (getKit(p.id) || getKit(p.name)) return true;
    const want = new Set([plain(p.id), plain(p.name)]);
    return listKits().some((k) => want.has(plain(k.name)));
}

/** The presets this world does not have yet (by id and by name). */
export function missingKitPresets() {
    return PRESET_KITS.filter((p) => !taken(p));
}

// A kit entry as kits.js stores it (its snapshotItem shape). An egg is the real Gen Shop egg item.
function snap(entry) {
    if (entry.egg) {
        const type = getGenType(entry.egg);
        if (!type || type.deleted) throw new Error(`gen type "${entry.egg}" no longer exists`);
        return snapshotItem(makeGenEgg(entry.egg, entry.amount));
    }
    return { typeId: entry.typeId, amount: entry.amount, nameTag: undefined, lore: [], enchants: entry.enchants ?? [] };
}

/** One preset as a kits.js capture, or undefined when an item cannot be made (a gen type that was deleted). */
export function presetCapture(id) {
    const p = presetKitById(id);
    return p ? captureOf(p) : undefined;
}

/** Any kit in this data's shape ({ id, items, armor }) as a capture; the donor kits use it too. */
export function captureOf(p) {
    try {
        const armor = {};
        for (const [slot, entry] of Object.entries(p.armor ?? {})) armor[slot] = snap(entry);
        return { items: p.items.map(snap), armor };
    } catch (e) {
        warnThrottled(`kits.presets.${p.id}`, e);
        return undefined; // never install a kit that is missing part of what it is priced for
    }
}

/** Install every missing preset. Returns { added: [ids], skipped: [ids] }. */
export function installKitPresets() {
    const added = [];
    const skipped = [];
    for (const p of PRESET_KITS) {
        const capture = taken(p) ? undefined : presetCapture(p.id);
        if (!capture) {
            skipped.push(p.id);
            continue;
        }
        saveKit(p.name, capture, { cost: p.cost, cooldown: p.cooldown, oneTime: false });
        added.push(p.id);
    }
    return { added, skipped };
}

/** The once-per-world auto-install. True when it added at least one preset just now. */
export function autoInstallKitPresets() {
    if (world.getDynamicProperty(KIT_PRESET_FLAG) === true) return false;
    world.setDynamicProperty(KIT_PRESET_FLAG, true);
    return installKitPresets().added.length > 0;
}

/** Called from the world module's init(). */
export function scheduleKitAutoInstall() {
    if (world.getDynamicProperty(KIT_PRESET_FLAG) === true) return;
    system.runTimeout(safe("kits.presets", () => autoInstallKitPresets()), AUTO_DELAY_TICKS);
}

/** Admin > Kits > Add Preset Kits: list what will be added, confirm, add. */
export async function kitPresetsFlow(player, back) {
    const missing = missingKitPresets();
    if (!missing.length) {
        ok(player, "Every preset kit is already here (same id or name). Nothing was changed.");
        return back();
    }
    const lines = missing.map((p) => `§7- §f${p.name}§7: ${p.cost > 0 ? fmtMoney(p.cost) : "free"}, every ${duration(p.cooldown)} - ${p.about}`);
    const sure = await confirm(
        player,
        "Add Preset Kits",
        `Add ${missing.length} ready-made kit${missing.length === 1 ? "" : "s"}?\n\n${lines.join("\n")}\n\n` +
            "§7Each is priced just under what its items cost in the shops. Kits you already have are never changed; " +
            "change any kit's items, cost or cooldown like any other kit afterwards.",
        "Add",
    );
    if (!sure) return back();
    if (!requireAdmin(player)) return undefined;
    const { added } = installKitPresets();
    if (!added.length) err(player, "Nothing was added - those kits appeared in the meantime.");
    else ok(player, `Added ${added.map((id) => getKit(PRESET_KITS.find((p) => p.id === id).name).name).join(", ")}.`);
    return back();
}

setKitPresetsFlow(kitPresetsFlow);

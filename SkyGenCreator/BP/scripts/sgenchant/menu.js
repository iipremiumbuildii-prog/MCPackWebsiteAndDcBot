// sgenchant/menu.js - Admin > Classes & PvP > SG Enchant, and the enchant form players get from
// /sgenchant menu (or the player menu) once an admin allows everyone.
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { prettyId } from "../core/util.js";
import { ENCHANTS, MAX_LEVEL, levelText } from "./data.js";
import { everyoneAllowed, mayEnchant, setEveryoneAllowed } from "./active.js";
import { clearHeld, enchantHeld, heldSlot, helpText, listHeld, removeHeld } from "./ops.js";

export const SG_ENCHANT_BUTTONS = {
    enchant: "Enchant Held Item\n§7any enchant, any level",
    remove: "Remove One\n§7from the held item",
    clear: "Clear All\n§7every enchantment",
    help: "What Each Does\n§7effects at SG levels",
    settings: "Settings\n§7who may use it",
};

function guard(player) {
    if (mayEnchant(player)) return true;
    err(player, "Only admins can use SG Enchant.");
    return false;
}

function say(player, res) {
    if (res.ok) ok(player, res.msg);
    else err(player, res.msg);
}

function heldLine(player) {
    const res = listHeld(player);
    if (!res.ok) return "§7You are not holding anything.";
    if (!res.list.length) return `§7Held: §f${prettyId(heldSlot(player).stack.typeId)}§7 - no enchantments.`;
    const parts = res.list.map((e) => `${e.name} ${levelText(e.level)}${e.kind === "sg" ? " §e(SG)§f" : ""}`);
    return `§7Held: §f${prettyId(heldSlot(player).stack.typeId)}\n§f${parts.join(", ")}`;
}

/** The admin screen. */
export function openSgEnchant(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openSgEnchant(player, back);
    return menu(player, {
        title: "SG Enchant",
        body:
            `${heldLine(player)}\n\n§7Any enchantment at any level up to ${MAX_LEVEL} on the item in your hand. Command: §f/sgenchant <enchantment> <level>§7.\n` +
            `§7Everyone may use it: ${everyoneAllowed() ? "§aon" : "§coff (admins only)"}`,
        buttons: [
            { text: SG_ENCHANT_BUTTONS.enchant, icon: "textures/items/book_enchanted", run: () => openEnchantForm(player, again) },
            { text: SG_ENCHANT_BUTTONS.remove, icon: "textures/ui/trash_default", run: () => openRemove(player, again) },
            { text: SG_ENCHANT_BUTTONS.clear, icon: "textures/ui/cancel", run: () => clearFlow(player, again) },
            { text: SG_ENCHANT_BUTTONS.help, icon: "textures/ui/book_edit_default", run: () => openHelp(player, again) },
            { text: SG_ENCHANT_BUTTONS.settings, icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
        ],
        back,
    });
}

/** Pick an enchantment, type a level, applied to the held item. */
export async function openEnchantForm(player, back) {
    if (!guard(player)) return undefined;
    const res = await modal(player, {
        title: "Enchant Held Item",
        fields: [
            { key: "ench", type: "dropdown", label: `${heldLine(player)}\n\n§fEnchantment`, options: ENCHANTS.map((e) => (e.none ? `${e.name} (lore only)` : e.name)), value: ENCHANTS.findIndex((e) => e.id === "sharpness") },
            { key: "level", type: "text", label: `Level (1-${MAX_LEVEL})\n§7Above the normal max it becomes an SG enchant.`, placeholder: "e.g. 32767", value: "10" },
        ],
        submit: "Enchant",
    });
    if (!res) return back?.();
    if (!guard(player)) return undefined;
    const e = ENCHANTS[res.ench];
    say(player, enchantHeld(player, e?.id, res.level));
    return back?.();
}

function openRemove(player, back) {
    if (!guard(player)) return undefined;
    const res = listHeld(player);
    if (!res.ok || !res.list.length) {
        err(player, res.ok ? res.msg : "Hold the item you want to change in your main hand.");
        return back();
    }
    return menu(player, {
        title: "Remove One",
        body: "§7Tap an enchantment to take it off the held item.",
        buttons: res.list.map((e) => ({
            text: `${e.name}\n§7level ${e.level}${e.kind === "sg" ? " (SG)" : ""}`,
            run: () => {
                if (guard(player)) say(player, removeHeld(player, e.id));
                return back();
            },
        })),
        back,
    });
}

async function clearFlow(player, back) {
    if (!guard(player)) return undefined;
    if (!(await confirm(player, "Clear All", `${heldLine(player)}\n\n§7Take every enchantment (real and SG) off the held item?`, "Clear"))) return back();
    if (guard(player)) say(player, clearHeld(player));
    return back();
}

function openHelp(player, back) {
    const body = helpText().replace(/§f\/sgenchant[^\n]*\n?/g, "");
    return menu(player, { title: "What Each Does", body, buttons: [], back });
}

async function openSettings(player, back) {
    if (!requireAdmin(player)) return undefined;
    const res = await modal(player, {
        title: "SG Enchant Settings",
        fields: [
            {
                key: "everyone",
                type: "toggle",
                label: "Let everyone use /sgenchant\n§7Off: admins only. On: any player, any enchant, any level.\n§eFortune 63 = every gen drop x64: an economy change.",
                value: everyoneAllowed(),
            },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    setEveryoneAllowed(res.everyone);
    ok(player, res.everyone ? "Everyone can use /sgenchant now." : "/sgenchant is admins only again.");
    return back();
}


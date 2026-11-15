// staff/roles.js - the one Staff Roles screen (admin panel: Players & Staff > Staff Roles). It
// replaces four places that each handled part of it: the old root "Staff" screen (admin/builder
// tags), Server Settings (tag names, operators are admins), Staff Settings (moderator tag) and the
// player card's "Make moderator". Admins only; every change is logged and the player is told.
import { PlayerPermissionLevel, world } from "@minecraft/server";
import { isAdmin, isBuilder, requireAdmin } from "../core/perm.js";
import { setSetting, settings } from "../core/settings.js";
import { adminAct, isStaff, opt, STAFF_PREFIX } from "./config.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { addLog } from "./logs.js";

// Worked out with the same checks the rest of the pack uses, so an operator-admin shows as admin.
export function roleLine(p) {
    const s = settings();
    if (isAdmin(p)) return p.hasTag(s.adminTag) ? "§cadmin" : "§cadmin §7(operator)";
    const parts = [];
    if (isStaff(p)) parts.push("§6moderator");
    if (isBuilder(p)) parts.push("§bbuilder");
    return parts.length ? parts.join(" §7· ") : "§7player";
}

export function openRoles(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openRoles(player, back);
    const players = world.getAllPlayers().sort((a, b) => a.name.localeCompare(b.name));
    return menu(player, {
        title: "Staff Roles",
        body:
            "§7Admin = the whole admin panel. Moderator = the Staff Menu (/staff). Builder = WorldEdit.\n" +
            `§7Operators are admins: §f${settings().opsAreAdmins ? "yes" : "no"}§7. Tap a player to change their roles.`,
        buttons: [
            { text: "Role Settings\n§8tags, operators", icon: "textures/ui/settings_glyph_color_2x", run: adminAct(player, () => openRoleSettings(player, again)) },
            ...players.map((p) => ({ text: `${p.name}\n${roleLine(p)}`, run: adminAct(player, () => openRoleMember(player, p, again)) })),
        ],
        back,
    });
}

// Also opened from the player card in the Staff Menu.
export function openRoleMember(player, target, back) {
    if (!requireAdmin(player)) return undefined;
    if (!target?.isValid) return back?.();
    const s = settings();
    const again = () => openRoleMember(player, target, back);
    const toggle = (tag, label) => ({
        text: target.hasTag(tag) ? `§cRemove ${label}` : `§aMake ${label}`,
        run: adminAct(player, () => {
            if (!target.isValid) return back?.();
            const had = target.hasTag(tag);
            // the admin tag is how a non-operator admin gets back in - never let them drop their own
            if (had && label === "admin" && target.id === player.id) {
                err(player, "You cannot take your own admin tag away here.");
                return again();
            }
            if (had) target.removeTag(tag);
            else target.addTag(tag);
            addLog("mod", player.name, had ? `removed the ${label} role from ${target.name}` : `made ${target.name} ${label === "admin" ? "an" : "a"} ${label}`);
            if (target.id !== player.id) target.sendMessage(`${STAFF_PREFIX}${had ? `§7You are no longer ${label === "admin" ? "an" : "a"} ${label}.` : `§aYou are now ${label === "admin" ? "an" : "a"} ${label}.`}`);
            ok(player, `${target.name}: ${label} ${had ? "removed" : "granted"}.`);
            return again();
        }),
    });
    return menu(player, {
        title: target.name,
        body: `§7Now: ${roleLine(target)}` + (target.playerPermissionLevel === PlayerPermissionLevel.Operator && s.opsAreAdmins ? "\n§7An operator is an admin without the tag." : ""),
        buttons: [toggle(s.builderTag, "builder"), toggle(String(opt("modTag")), "moderator"), toggle(s.adminTag, "admin")],
        back,
    });
}

async function openRoleSettings(player, back) {
    const s = settings();
    const res = await modal(player, {
        title: "Role Settings",
        fields: [
            { key: "opsAreAdmins", type: "toggle", label: "Operators are SkyGen admins", value: s.opsAreAdmins },
            { key: "adminTag", type: "text", label: "Admin tag", value: s.adminTag },
            { key: "builderTag", type: "text", label: "Builder tag (WorldEdit access)", value: s.builderTag },
            { key: "modTag", type: "text", label: "Moderator tag (players with it are staff)\n§7Admins are always staff. Renaming a tag does not hand the new one to anyone.", value: String(opt("modTag")) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    if (!res.adminTag || !res.builderTag || !res.modTag) {
        err(player, "Tags cannot be empty. Nothing was saved.");
        return back();
    }
    // an admin who relies on the tag must not be able to lock themselves out by renaming it
    if (res.adminTag !== s.adminTag && player.hasTag(s.adminTag)) player.addTag(res.adminTag);
    // Nor by turning off "operators are admins" while operator is the only thing making them one.
    if (!res.opsAreAdmins && s.opsAreAdmins && !player.hasTag(res.adminTag)) {
        player.addTag(res.adminTag);
        info(player, `You were an admin through operator, so you have been given the §f${res.adminTag}§7 tag to keep your access.`);
    }
    if (res.opsAreAdmins !== s.opsAreAdmins) setSetting("opsAreAdmins", !!res.opsAreAdmins);
    if (res.adminTag !== s.adminTag) setSetting("adminTag", res.adminTag);
    if (res.builderTag !== s.builderTag) setSetting("builderTag", res.builderTag);
    if (res.modTag !== String(opt("modTag"))) setSetting("modTag", res.modTag);
    addLog("mod", player.name, "changed the role settings");
    ok(player, "Role settings saved.");
    return back();
}

import { PlayerPermissionLevel } from "@minecraft/server";
import { settings } from "./settings.js";

function isOp(player) {
    return player.playerPermissionLevel === PlayerPermissionLevel.Operator;
}

// Admins configure the server: gens, shop, regions, economy.
export function isAdmin(player) {
    const s = settings();
    return player.hasTag(s.adminTag) || (s.opsAreAdmins && isOp(player));
}

// Builders may use WorldEdit. Every admin is a builder.
export function isBuilder(player) {
    return player.hasTag(settings().builderTag) || isAdmin(player);
}

export function hasPermission(player, level) {
    if (level === "admin") return isAdmin(player);
    if (level === "builder") return isBuilder(player);
    return true;
}

// A form the player is already looking at keeps working after they are demoted: the buttons were
// drawn when they still had the tag. Every admin action re-checks through this, at the moment it
// is tapped, so a stale panel cannot be used to grant the tag back.
export function requireAdmin(player) {
    if (isAdmin(player)) return true;
    try {
        player.sendMessage("§8[§bSkyGen§8]§r §cThat is an admin action and you are not an admin.");
    } catch {
        // the player left while the form was open - nothing to tell them
    }
    return false;
}

// upkeep/upkeep_menu.js — the "Server Upkeep" admin screen: one place to reach Clear Lag, Item
// Stacker and Mob Stacker settings. Mines get their own top-level admin menu entry (mines_menu.js);
// they are an admin-built list of things, not a handful of world-wide toggles.
import { menu, ok } from "../core/ui.js";
import { clearlagSettings, itemStackerSettings, mobStackerSettings } from "./store.js";
import { describeSchedule, openClearlagSettings, triggerNow } from "./clearlag.js";
import { openItemStackerSettings } from "./itemstacker.js";
import { openMobStackerSettings } from "./mobstacker.js";

function onOff(flag) {
    return flag ? "§aon" : "§7off";
}

export async function openUpkeepMenu(player, back) {
    const cl = clearlagSettings();
    const is = itemStackerSettings();
    const ms = mobStackerSettings();
    await menu(player, {
        title: "Server Upkeep",
        body: `§7Clear Lag, Item Stacker and Mob Stacker.\n§7Next Clear Lag: §f${describeSchedule()}`,
        buttons: [
            {
                text: `Clear Lag\n§8${onOff(cl.enabled)} §7- every §f${cl.intervalMinutes}m`,
                icon: "textures/ui/trash",
                run: () => openClearlagSettings(player, () => openUpkeepMenu(player, back)),
            },
            {
                text: "Run Clear Lag now\n§8(10 second warning)",
                icon: "textures/ui/refresh",
                run: () => {
                    triggerNow();
                    ok(player, "Clear Lag will run in 10 seconds.");
                },
            },
            {
                text: `Item Stacker\n§8${onOff(is.enabled)} §7- radius §f${is.radius}`,
                icon: "textures/items/bucket_powder_snow",
                run: () => openItemStackerSettings(player, () => openUpkeepMenu(player, back)),
            },
            {
                text: `Mob Stacker\n§8${onOff(ms.enabled)} §7- radius §f${ms.radius}`,
                icon: "textures/items/spawn_egg",
                run: () => openMobStackerSettings(player, () => openUpkeepMenu(player, back)),
            },
        ],
        back,
    });
}

export const upkeepAdminMenu = {
    text: "Server Upkeep",
    icon: "textures/ui/refresh",
    open: openUpkeepMenu,
};

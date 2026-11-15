// world/index.js — regions/protection, spawn/warps/homes, kits, combat, holograms & leaderboards.
// main.js imports this for side effects; it wires the module into the shared registry.
import { registerModule } from "../core/modules.js";
import "./protect.js";
import "./combat.js";
// Imported before warps/kits so its playerSpawn handler is the first one to touch a rejoining
// player's inventory (see the header of combatlog.js).
import "./combatlog.js";
import "./commands.js";
import "./reset.js"; // the /reset kits part
import "./reset_player.js"; // the /reset parts: inventory, teleport to spawn
import { initAntiIdle } from "./antiidle.js";
import { combatSecondsLeft } from "./combat.js"; // its admin screens live under PvP & Combat (pvp/admin.js)
import { init as initHolograms, holoAdminMenu } from "./floating.js";
import { initFloatingItem } from "./floating_item.js";
import { kitsAdminMenu, kitsPlayerMenu, upgradeStarterKitOnce } from "./kits.js";
import "./kitbox.js"; // green shulker boxes open the Starter Kit menu; its screen joins Admin > Kits
import { scheduleKitAutoInstall } from "./kits_presets.js"; // the preset kits; "Add Preset Kits" joins Admin > Kits
import "./vanish_items.js"; // Starter Kit items and the menu item vanish when dropped; the menu item gets Curse of Vanishing
import { zonesAdminMenu } from "./zones_menu.js";
import { initRetired } from "./retired.js";
import { warpsAdminMenu, warpsPlayerMenu } from "./warps.js";

registerModule({
    id: "world",
    init() {
        // The only file in this module that touches the world immediately rather than from an
        // event/interval callback (it has to find-or-spawn hologram entities on load).
        initHolograms();
        initFloatingItem(); // the enchanted name tag that opens the Floating Text screen
        initAntiIdle();
        initRetired(); // hands back what the removed backpacks and graves still held
        upgradeStarterKitOnce(); // once per world: the saved starter kit follows the kit rules
        scheduleKitAutoInstall(); // once per world, a few seconds in: the preset kits that are missing
    },
    hud(player) {
        const left = combatSecondsLeft(player);
        return { combat: left > 0 ? `${left}s` : "no" };
    },
    // One protection entry, not two: "Protected Zones" is the front end, /rg is the advanced route.
    adminMenu: [zonesAdminMenu, warpsAdminMenu, kitsAdminMenu, holoAdminMenu],
    playerMenu: [warpsPlayerMenu, kitsPlayerMenu],
});

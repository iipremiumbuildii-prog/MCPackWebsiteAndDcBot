import { system, world } from "@minecraft/server";
import { registerAll } from "./core/cmd.js";
import { getModules } from "./core/modules.js";
import { initMoney } from "./core/money.js";
import { initStats } from "./core/stats.js";
// Before every feature module: its spawn handler (pending /reset) must run before theirs.
import "./core/reset.js";

// Feature modules. Each one declares its commands and calls registerModule() at import time and
// does its world-touching setup later, in init().
import "./we/index.js";
import "./gens/index.js";
import "./eco/index.js";
import "./hud/index.js";
import "./world/index.js";
import "./plots/index.js";
import "./social/index.js";
import "./pvp/index.js";
import "./crates/index.js";
import "./market/index.js";
import "./casino/index.js"; // after market: it lists market's Coinflip
import "./quests/index.js";
import "./staff/index.js";
import "./upkeep/index.js";
import "./server/index.js";
import "./anticheat/index.js";
// classes before perkshop: its gen_bonus drop handler must run before Auto-Sell sells the drops
import "./classes/index.js";
import "./sgenchant/index.js"; // before perkshop too: SG Fortune's gen drop copies must reach Auto-Sell
import "./perkshop/index.js";
import "./echest/index.js"; // Ender Chest Slots (buy ender chest slots one at a time)
import "./koth/index.js";
import "./bosses/index.js";
import "./cinema/index.js";
import "./fogdome/index.js";
import "./discord/index.js"; // after social + staff + anticheat: its chat relay runs after their chat handlers
import "./core/credits.js"; // the Credits page: /credits, Warps & Info, Server & Setup
import "./menus.js";
import "./world/menu_gesture.js";

system.beforeEvents.startup.subscribe((ev) => {
    registerAll(ev.customCommandRegistry);
});

world.afterEvents.worldLoad.subscribe(() => {
    initStats();
    initMoney();
    for (const mod of getModules()) {
        try {
            mod.init?.();
        } catch (e) {
            console.warn(`[SkyGen] module "${mod.id}" failed to start: ${e}\n${e?.stack ?? ""}`);
        }
    }
    console.warn(`[SkyGen] SkyGen Creator loaded (${getModules().length} modules).`);
});

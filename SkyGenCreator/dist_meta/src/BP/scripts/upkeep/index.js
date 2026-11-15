// upkeep/index.js — Clear Lag, Item Stacker, Mob Stacker, and resetting Mines. Every one of these
// runs off a periodic clock or an after-event subscribed at import time (see each file's header);
// there is nothing left for init() to do at world load beyond announcing the module.
import { registerModule } from "../core/modules.js";
import "./clearlag.js";
import "./itemstacker.js";
import "./mobstacker.js";
import "./mines_reset.js";
import { upkeepAdminMenu } from "./upkeep_menu.js";
import { minesAdminMenu } from "./mines_menu.js";

registerModule({
    id: "upkeep",
    init() {},
    adminMenu: [upkeepAdminMenu, minesAdminMenu],
});

// anticheat/index.js - the Anti-Cheat module: core engine + every check (checks.js) + the admin
// screens (Admin > Players & Staff > Anti-Cheat) and /ac. See ANTICHEAT_CONTRACT.md.
import { registerModule } from "../core/modules.js";
import { addResetPart } from "../core/reset.js";
import { BYPASS_TAG, forgetPlayer, startAntiCheat } from "./core.js";
import { clearFlags } from "./core_log.js";
import "./checks.js";
import { clearKeptItems } from "./items_permit.js";
import { forgetTaken } from "./items_taken.js";
import { openAntiCheat } from "./menu.js";
import "./menu_cmd.js";

registerModule({
    id: "anticheat",
    init() {
        startAntiCheat();
    },
    adminMenu: {
        id: "anticheat",
        text: "Anti-Cheat\n§8checks, alerts, flags",
        icon: "textures/items/empty_armor_slot_shield",
        category: "players",
        open: (player, back) => openAntiCheat(player, back),
    },
});

// A reset player starts with a clean record: no VL, no flags, no bypass tag, no Test me, no Illegal
// Items keep list and nothing waiting in Taken Items (a give-back would return pre-reset items).
addResetPart({
    id: "anticheat",
    label: "Anti-Cheat record (VL, flags, bypass)",
    world: (t) => {
        forgetPlayer(t.id);
        clearFlags(t.id);
        forgetTaken(t.id);
    },
    player: (p) => {
        p.removeTag(BYPASS_TAG);
        clearKeptItems(p);
    },
});

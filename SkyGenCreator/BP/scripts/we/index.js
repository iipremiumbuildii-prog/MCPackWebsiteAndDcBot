import { world } from "@minecraft/server";
import { registerModule } from "../core/modules.js";
import { flow } from "../core/ui.js";
import { forgetBrushPlayer, initBrush, setBrushMenuOpener } from "./brush.js";
import { dropClip } from "./clipboard.js";
import { initHistory } from "./history.js";
import { openWorldEdit } from "./menu.js";
import { openBrushMenu } from "./menu2.js";
import { forgetPlayer, initSelectionDisplay, initWand, setMenuOpener } from "./selection.js";
import { cleanupLeftovers } from "./struct.js";

// WorldEdit for SkyGen. Everything below is declared at import time (commands and the shared
// before-event hooks are the only things allowed to run this early); anything that touches the
// world waits for init().
import "./cmd_select.js";
import "./cmd_region.js";
import "./cmd_shapes.js";
import "./cmd_clip.js";
import "./cmd_misc.js";
import "./reset.js"; // the WorldEdit part of /reset

setMenuOpener((player) => flow(player, openWorldEdit));
setBrushMenuOpener((player) => flow(player, openBrushMenu));

initWand();
initBrush();

registerModule({
    id: "we",

    init() {
        initHistory();
        initSelectionDisplay();
        // Snapshots and clipboards live in memory structures, so a reload has already thrown them
        // away. Anything left under sgwe: in the world save is debris from a crash mid-edit -
        // saved schematics (sgwe:schem_) are deliberately kept.
        const removed = cleanupLeftovers();
        if (removed) console.warn(`[SkyGen] WorldEdit cleaned up ${removed} leftover structure(s).`);

        // Everything WorldEdit keys by player id has to be dropped here, or each visitor leaves a
        // little state behind for the rest of the server's uptime. (history.js does its own.)
        world.afterEvents.playerLeave.subscribe((ev) => {
            dropClip(ev.playerId);
            forgetPlayer(ev.playerId);
            forgetBrushPlayer(ev.playerId);
        });
    },

    adminMenu: {
        id: "we",
        text: "WorldEdit\n§8build tools, limits",
        icon: "textures/ui/icon_recipe_construction",
        open(player, back) {
            return openWorldEdit(player, back);
        },
    },
});

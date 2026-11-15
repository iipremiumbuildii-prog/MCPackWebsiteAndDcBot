// plots/index.js — PORTABLE plots. An admin lays out plot SPACES in Admin > Plots, each owning a
// 64x64 CELL (cells.js) and an UNCLAIMED STATE the admin saves (states.js). Each player owns at
// most one plot, stored as persistent structures of its whole cell, which they claim into any free
// space from the plot menu, move between spaces, grow with upgrades, and which packs itself up
// when they leave the game - the space then goes back to its unclaimed state. A player in a team
// shares ONE plot with the whole team instead (keys.js, teamsync.js).
//
// Cross-module API (see plots/plots.js): getPlotsOf(key), plotAt(dimension, pos).
import { registerModule } from "../core/modules.js";
import { setParkedGenCounter } from "../gens/registry.js";
import { setTeamPlotOpener } from "../social/teams_menu.js";
import "./commands.js";
import { plotsAdminMenu } from "./admin.js";
import { initForceLoad } from "./forceload.js";
import { initJobs, onJobFinished } from "./jobs.js";
import { membersOf, plotKeyOf, rulesOf } from "./keys.js";
import { refreshLabel, startLabels } from "./labels.js";
import { openPlotMenu, plotsPlayerMenu } from "./menu.js";
import { migrateCells } from "./migrate.js";
import { assignFields, getPlot, reconcileRegions, setSlotPolicy, slotOf } from "./plots.js";
import { initPlotReset } from "./reset.js"; // also registers the "Plots" part of /reset
import { initPlotRuntime } from "./runtime.js";
import { hasSave, initSaves, parkedGensOf } from "./saves.js";
import { initTeamSync } from "./teamsync.js";
import { initUpgrades } from "./upgrade_plot.js";

export { getPlotsOf, plotAt } from "./plots.js";
export { parkedGensOf } from "./saves.js";

registerModule({
    id: "plots",
    init() {
        // Nothing here may run earlier: the space store, the manifests, the structure sweep and
        // every sweep below all need the world to exist.
        setSlotPolicy({ members: membersOf, noPvp: (key) => rulesOf(key).noPvp });
        assignFields(); // spaces from before fields existed become "Plots 1 #k"
        migrateCells(); // every space gets its 64x64 cell; ones closer than 64 stay legacy boxes
        reconcileRegions();
        initSaves(); // read the manifests, delete orphaned sgplot: structures
        initJobs(); // the one-operation-per-tick queue
        initUpgrades(); // an upgrade batch a restart cut short refunds the levels it had not built
        initForceLoad(); // ticking areas a restart left behind go; unloaded plots get saved
        initPlotRuntime(); // notices, autosave, visitors, pending unloads, join/leave
        initTeamSync(); // team changes, disbanded teams' plots
        initPlotReset(); // plots of reset players that could not be wiped at once
        onJobFinished((ids) => {
            for (const id of ids) refreshLabel(getPlot(id));
        });
        startLabels();
        setTeamPlotOpener((player) => openPlotMenu(player));
        // Late-bound so gens never imports plots: gens parked in an unloaded plot still count
        // against their owner's gen limit.
        setParkedGenCounter(parkedGensOf);
    },
    adminMenu: plotsAdminMenu,
    playerMenu: plotsPlayerMenu,
    hud(player) {
        const key = plotKeyOf(player.id);
        const slot = slotOf(key);
        if (slot) return { plot: `#${slot.id}` };
        return { plot: hasSave(key) ? "saved" : "none" };
    },
});

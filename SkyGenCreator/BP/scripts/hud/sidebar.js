import { DisplaySlotId, ObjectiveSortOrder, world } from "@minecraft/server";
import { every } from "../core/events.js";
import { settings } from "../core/settings.js";
import { getStat } from "../core/stats.js";

const OBJECTIVES = { kills: "sg_kills", mined: "sg_mined" };
const ROTATE_MODES = ["money", "kills", "mined"];

function ensureObjective(id, label) {
    const board = world.scoreboard;
    return board.getObjective(id) ?? board.addObjective(id, `${settings().serverName} §f${label}`);
}

// sg_deaths is kept up to date for other add-ons / command blocks even though there is no
// "deaths" sidebar mode of its own. Only scores that actually changed are written: this used to
// push three setScore calls per player per second (120 a second on a 40-player server) to write
// the same numbers over and over, and on a server with the sidebar off nobody was reading them.
const lastScores = new Map(); // `${objectiveId}:${player.id}` -> value

function put(obj, player, value) {
    const key = `${obj.id}:${player.id}`;
    if (lastScores.get(key) === value) return;
    lastScores.set(key, value);
    obj.setScore(player, value);
}

function refreshStats() {
    const kills = ensureObjective(OBJECTIVES.kills, "Kills");
    const mined = ensureObjective(OBJECTIVES.mined, "Mined");
    const deaths = ensureObjective("sg_deaths", "Deaths");
    for (const player of world.getAllPlayers()) {
        put(kills, player, getStat(player, "kills"));
        put(mined, player, getStat(player, "mined"));
        put(deaths, player, getStat(player, "deaths"));
    }
}

function objectiveFor(mode) {
    if (mode === "money") return world.scoreboard.getObjective(settings().moneyObjective);
    if (mode === "kills") return ensureObjective(OBJECTIVES.kills, "Kills");
    if (mode === "mined") return ensureObjective(OBJECTIVES.mined, "Mined");
    return undefined;
}

let shown; // the mode currently on the display slot, so we only call the scoreboard API on change

function applyMode(mode) {
    const board = world.scoreboard;
    if (mode === "off") {
        if (shown !== "off") {
            board.clearObjectiveAtDisplaySlot(DisplaySlotId.Sidebar);
            shown = "off";
        }
        return;
    }
    if (mode === shown) return;
    const obj = objectiveFor(mode);
    if (!obj) return; // e.g. core has not created the money objective yet - retry next second
    board.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective: obj, sortOrder: ObjectiveSortOrder.Descending });
    shown = mode;
}

let rotateIndex = 0;
let rotateElapsed = 0;

// Runs once a second: keeps sg_kills/sg_deaths/sg_mined current for online players and applies
// whatever settings().sidebarMode says, so admin changes take effect within a second.
export function initSidebar() {
    world.afterEvents.playerLeave.subscribe((ev) => {
        for (const key of [...lastScores.keys()]) if (key.endsWith(`:${ev.playerId}`)) lastScores.delete(key);
    });

    every(20, "hud.sidebar", () => {
        refreshStats();
        const mode = settings().sidebarMode;
        if (mode !== "rotate") {
            rotateElapsed = 0;
            applyMode(mode);
            return;
        }
        rotateElapsed++;
        if (rotateElapsed >= Math.max(1, settings().sidebarRotateSeconds)) {
            rotateElapsed = 0;
            rotateIndex = (rotateIndex + 1) % ROTATE_MODES.length;
        }
        applyMode(ROTATE_MODES[rotateIndex]);
    });
}

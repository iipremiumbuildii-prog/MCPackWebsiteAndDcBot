import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { settings } from "../core/settings.js";
import { ok } from "../core/ui.js";

// The scoreboard is sent as a TITLE. The resource pack (RP/ui/hud_screen.json) spots a marker at
// the start of the title text, hides the normal big centred title and draws the text in a panel
// instead. Titles without a marker still show normally. Each marker must match its string in
// hud_screen.json exactly, and no marker may contain another (the RP tests "contains").
export const MARKER = "sgsb:"; // right-middle: the original panel
export const POSITIONS = [
    { id: "right", name: "Right, middle (default)", marker: MARKER },
    { id: "left", name: "Left, middle", marker: "sglm:" },
    { id: "topright", name: "Top right", marker: "sgtr:" },
    { id: "topleft", name: "Top left", marker: "sgtl:" },
];

export function markerFor(position) {
    return POSITIONS.find((p) => p.id === position)?.marker ?? MARKER;
}

const STAY_TICKS = 100; // how long one title lasts on screen
const RESEND_TICKS = 40; // re-sent well inside that, so the panel never blinks out

const shown = new Map(); // player.id -> { text, tick } of the title currently on screen

// player.id -> tick the action bar is suspended until. Only matters in action-bar mode; in title
// mode the action bar is free, so WorldEdit progress and the scoreboard never fight.
const suspendedUntil = new Map();

export function suspendHud(player, ticks) {
    suspendedUntil.set(player.id, system.currentTick + ticks);
}

// A cutscene (cinema/) shows its own titles, and the board is a title too: the next pass would
// overwrite them. While paused the render pass skips this player entirely, in every mode. `ticks`
// is only a safety cap - the cutscene calls resumeBoard() when it ends, however it ends.
const pausedUntil = new Map(); // player.id -> tick

export function pauseBoard(player, ticks) {
    pausedUntil.set(player.id, system.currentTick + ticks);
    if (shown.has(player.id)) {
        shown.delete(player.id);
        clearTitle(player); // take the panel down now instead of leaving it up for its stay time
    }
}

// `player` may be a Player that has already left: only its .id is read.
export function resumeBoard(player) {
    pausedUntil.delete(player.id);
    shown.delete(player.id); // re-send on the next pass, over whatever the cutscene left on screen
}

function boardPaused(player) {
    const until = pausedUntil.get(player.id);
    if (until === undefined) return false;
    if (system.currentTick < until) return true;
    pausedUntil.delete(player.id);
    return false;
}

// Read once per player instead of on every 10-tick pass: this is a dynamic-property read plus a
// JSON.parse, and it is the same answer until the player runs /sidebar.
const hudOnCache = new Map(); // player.id -> boolean

function hudOn(player) {
    let on = hudOnCache.get(player.id);
    if (on === undefined) {
        on = getPlayerData(player, "hudOn", true) !== false;
        hudOnCache.set(player.id, on);
    }
    return on;
}

// The line renderer (hud/render.js) is handed in by hud/index.js rather than imported here. This
// file is imported very early by other modules (world/combat.js, we/ops.js use suspendHud), and
// the renderer reads values from eco/, social/ and world/ - importing it from here would change
// the order those modules load in, and with it the order their event handlers run.
let renderer;

export function setRenderer(fn) {
    renderer = fn;
}

// The scoreboard lines as this player would see them. `lines` defaults to the saved layout; the
// creator passes a draft to preview it. `players` is the current pass's player list, if any.
export function renderLines(player, lines = settings().hudLines, players) {
    if (renderer) return renderer(player, lines, players);
    return lines.map((line) => String(line).replace(/^\{\?\}/, "")); // renderer not loaded: raw text
}

function clearTitle(player) {
    try {
        player.runCommand("title @s clear");
    } catch (e) {
        warnThrottled("hud.clearTitle", e);
    }
}

function render(player, players) {
    if (boardPaused(player)) return;
    const s = settings();
    const mode = s.hudEnabled && hudOn(player) ? s.hudMode : "off";
    const prev = shown.get(player.id);
    if (mode !== "title" && prev) {
        shown.delete(player.id);
        clearTitle(player);
    }
    if (mode === "off") return;

    const text = renderLines(player, s.hudLines, players).join("\n");
    if (mode === "title") {
        // Nothing to show (an empty board, or every line is "only when it has a value" and empty):
        // a bare marker would still draw the panel's background as a small empty box.
        if (!text) {
            if (prev) {
                shown.delete(player.id);
                clearTitle(player);
            }
            return;
        }
        const sent = markerFor(s.hudPosition) + text;
        const now = system.currentTick;
        if (prev && prev.text === sent && now - prev.tick < RESEND_TICKS) return;
        player.onScreenDisplay.setTitle(sent, { fadeInDuration: 0, stayDuration: STAY_TICKS, fadeOutDuration: 0 });
        shown.set(player.id, { text: sent, tick: now });
        return;
    }

    const until = suspendedUntil.get(player.id);
    if (until !== undefined) {
        if (system.currentTick < until) return;
        suspendedUntil.delete(player.id);
    }
    player.onScreenDisplay.setActionBar(text);
}

// Forget what is on screen so the next pass re-sends it (used after the layout is edited).
export function refreshHud() {
    shown.clear();
}

export function initHud() {
    every(10, "hud.render", () => {
        const s = settings();
        // Nothing on screen for anyone: skip the whole pass rather than building every player's
        // board and throwing it away.
        if (!s.hudEnabled && shown.size === 0) return;
        // world.getAllPlayers() allocates a fresh array of Player handles every call, so it is
        // asked once per pass and handed down ({online} and friends read it from here).
        const players = world.getAllPlayers();
        for (const player of players) {
            try {
                render(player, players);
            } catch (e) {
                warnThrottled("hud.render.player", e); // one player leaving mid-pass must not stop the rest
            }
        }
    });
    world.afterEvents.playerLeave.subscribe((ev) => {
        shown.delete(ev.playerId);
        suspendedUntil.delete(ev.playerId);
        pausedUntil.delete(ev.playerId);
        hudOnCache.delete(ev.playerId);
    });

    // The engine drops whatever title is on screen when a player respawns or changes dimension.
    // Our cache would still believe the panel is up and wait out the re-send window, so the board
    // would be missing for up to two seconds. Forgetting the player puts it back on the next pass.
    world.afterEvents.playerSpawn.subscribe((ev) => shown.delete(ev.player.id));
    world.afterEvents.playerDimensionChange.subscribe((ev) => shown.delete(ev.player.id));
}

// (/hud is the game's own command, so this one is /sidebar)
command({ name: "sidebar", description: "Toggle your on-screen scoreboard" }, (ctx) => {
    const on = !hudOn(ctx.player);
    setPlayerData(ctx.player, "hudOn", on);
    hudOnCache.set(ctx.player.id, on);
    // Do not wait for the render pass to notice: in title mode the panel is a title that would
    // otherwise sit there for its full stay duration after being switched off.
    if (!on && shown.has(ctx.player.id)) {
        shown.delete(ctx.player.id);
        clearTitle(ctx.player);
    }
    ok(ctx.player, `Scoreboard ${on ? "enabled" : "disabled"}.`);
});

import { isAdmin, requireAdmin } from "../core/perm.js";
import { DEFAULTS, setSetting, settings } from "../core/settings.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { addBlank, addObjective, addSeparator, addStat, addText } from "./add.js";
import { CATEGORIES, helpText } from "./catalog.js";
import { clearBoard, editAll, openLines, preview, saveLines } from "./editor.js";
import { POSITIONS, refreshHud } from "./hud.js";
import { COLORS, colorIndex, PRESETS } from "./presets.js";

// The Scoreboard Creator: build the on-screen scoreboard from stats, objectives, text and
// separators, with a live preview. Everything is stored in settings().hudLines, one string per line
// (see render.js for the {placeholder} and {?} rules). Adding lines lives in add.js, editing the
// existing ones in editor.js; this file is the front page and the board-wide settings.

const DISPLAY_MODES = ["title", "actionbar", "off"];
const DISPLAY_LABELS = ["Panel (title)", "Action bar above the hotbar", "Off"];
const BOARD_MODES = ["off", "money", "kills", "mined", "rotate"];
const BOARD_LABELS = ["Off", "Top money", "Top kills", "Top mined", "Rotate all"];

function currentMode() {
    const s = settings();
    return s.hudEnabled ? s.hudMode : "off";
}

function positionIndex() {
    return Math.max(0, POSITIONS.findIndex((p) => p.id === settings().hudPosition));
}

function showingAs() {
    const mode = currentMode();
    if (mode === "title") return `panel, ${POSITIONS[positionIndex()].name.toLowerCase()}`;
    return DISPLAY_LABELS[Math.max(0, DISPLAY_MODES.indexOf(mode))].toLowerCase();
}

export function openHudAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openHudAdmin(player, back);
    const count = settings().hudLines.length;
    return menu(player, {
        title: "Scoreboard Creator",
        body: `§7Showing as: §f${showingAs()}§7 - ${count} line${count === 1 ? "" : "s"}\n§7Preview (your own stats):\n\n${preview(player)}\n§r`,
        buttons: [
            { text: "Edit Lines\n§8move, copy, hide, delete", icon: "textures/ui/editIcon", run: () => openLines(player, again) },
            { text: "§2+ Add Stat", icon: "textures/ui/color_plus", run: () => addStat(player, again) },
            { text: "§2+ Add Objective", icon: "textures/ui/color_plus", run: () => addObjective(player, again) },
            { text: "§2+ Add Text", icon: "textures/ui/color_plus", run: () => addText(player, again) },
            { text: "§2+ Add Separator", icon: "textures/ui/color_plus", run: () => addSeparator(player, again) },
            { text: "§2+ Add Blank Line", icon: "textures/ui/color_plus", run: () => addBlank(player, again) },
            { text: "Edit All Lines at Once", icon: "textures/ui/book_edit_default", run: () => editAll(player, again) },
            { text: "Header & Colours", icon: "textures/ui/text_color_paintbrush", run: () => openStyle(player, again) },
            { text: "Load a Preset", icon: "textures/ui/copy", run: () => openPresets(player, again) },
            { text: "Display Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openDisplay(player, again) },
            { text: "Placeholder List", icon: "textures/ui/icon_book_writable", run: () => openHelp(player, again) },
            { text: "§cClear the Board", icon: "textures/ui/trash_default", run: () => clearBoard(player, again) },
            { text: "§cReset to Default", icon: "textures/ui/refresh_light", run: () => resetBoard(player, again) },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------- style

async function openStyle(player, back) {
    const s = settings();
    const names = COLORS.map((c) => `${c.code}${c.name}`);
    const res = await modal(player, {
        title: "Header & Colours",
        fields: [
            { key: "server", type: "text", label: "Header text - shown wherever a line says {server}", value: s.serverName },
            { key: "label", type: "dropdown", label: "Board label colour (the 'Kills:' part)", options: names, value: colorIndex(s.hudLabelColor) },
            { key: "value", type: "dropdown", label: "Board value colour (the number)", options: names, value: colorIndex(s.hudValueColor) },
            { key: "recolor", type: "toggle", label: "Recolour the lines already on the board\n§7Lines given their own colours keep them.", value: true },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const label = COLORS[res.label].code;
    const value = COLORS[res.value].code;
    if (res.server) setSetting("serverName", res.server);
    if (res.recolor && (label !== s.hudLabelColor || value !== s.hudValueColor)) {
        // Swap through placeholders so choosing the old value colour as the new label colour is safe.
        const swapped = s.hudLines.map((line) =>
            line.replaceAll(s.hudLabelColor, "\u0001").replaceAll(s.hudValueColor, "\u0002").replaceAll("\u0001", label).replaceAll("\u0002", value),
        );
        setSetting("hudLines", swapped);
    }
    setSetting("hudLabelColor", label);
    setSetting("hudValueColor", value);
    refreshHud();
    ok(player, "Style saved.");
    return back();
}

// -------------------------------------------------------------------------------------- presets

function openPresets(player, back) {
    const s = settings();
    return menu(player, {
        title: "Load a Preset",
        body: "§7A preset replaces every line on the board. It uses your current label and value colours.",
        buttons: PRESETS.map((p) => ({
            text: `${p.name}\n§8${p.about}`,
            run: async () => {
                const lines = p.build(s.hudLabelColor, s.hudValueColor);
                const yes = await confirm(player, `Load "${p.name}"?`, `${preview(player, lines)}\n\n§r§7This replaces your current board.`);
                if (yes && requireAdmin(player)) {
                    saveLines(lines);
                    ok(player, `Loaded the ${p.name} preset.`);
                }
                return back();
            },
        })),
        back,
    });
}

// ------------------------------------------------------------------------------------- display

async function openDisplay(player, back) {
    const s = settings();
    const res = await modal(player, {
        title: "Display Settings",
        fields: [
            {
                key: "mode",
                type: "dropdown",
                label: "Show the scoreboard as\n§7The panel needs the SkyGen resource pack, which installs with the add-on.",
                options: DISPLAY_LABELS,
                value: Math.max(0, DISPLAY_MODES.indexOf(currentMode())),
            },
            {
                key: "position",
                type: "dropdown",
                label: "Where the panel sits (panel mode only)\n§7The top corners can sit under the phone touch buttons and effect icons.",
                options: POSITIONS.map((p) => p.name),
                value: positionIndex(),
            },
            {
                key: "board",
                type: "dropdown",
                label: "Vanilla leaderboard sidebar\n§7It sits right-middle too, so keep it off unless the panel is elsewhere or off.",
                options: BOARD_LABELS,
                value: Math.max(0, BOARD_MODES.indexOf(s.sidebarMode)),
            },
            { key: "seconds", type: "slider", label: "Leaderboard rotates every (seconds)", min: 5, max: 120, step: 5, value: s.sidebarRotateSeconds },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const mode = DISPLAY_MODES[res.mode];
    setSetting("hudEnabled", mode !== "off");
    if (mode !== "off") setSetting("hudMode", mode);
    setSetting("hudPosition", POSITIONS[res.position]?.id ?? "right");
    setSetting("sidebarMode", BOARD_MODES[res.board]);
    setSetting("sidebarRotateSeconds", res.seconds);
    refreshHud();
    ok(player, "Display settings saved.");
    return back();
}

// ----------------------------------------------------------------------------------------- help

function openHelp(player, back) {
    const again = () => openHelp(player, back);
    return menu(player, {
        title: "Placeholder List",
        body: "§7Type these into any line (Edit Lines or Edit All). Add Stat inserts them for you.",
        buttons: [
            ...CATEGORIES.map((c) => ({
                text: c.name,
                icon: c.icon,
                run: () => menu(player, { title: c.name, body: helpText(c.id), buttons: [], back: again }),
            })),
            {
                text: "Scoreboard objectives",
                run: () =>
                    menu(player, {
                        title: "Scoreboard objectives",
                        body:
                            "§f{score:coins}§7 shows this player's score on the objective §fcoins§7 - any objective works, " +
                            "including ones made by command blocks or other add-ons.\n§7No objective by that name: shows nothing. " +
                            "No score yet: shows 0.\n\n§f{?}§7 at the very start of a line hides it while it has no value " +
                            "(0, none, no, off).",
                        buttons: [],
                        back: again,
                    }),
            },
        ],
        back,
    });
}

async function resetBoard(player, back) {
    const yes = await confirm(player, "Reset the scoreboard?", "§7Lines, colours, position and display mode go back to the defaults.");
    if (yes && requireAdmin(player)) {
        for (const key of ["hudLines", "hudLabelColor", "hudValueColor", "hudMode", "hudEnabled"]) setSetting(key, DEFAULTS[key]);
        setSetting("hudPosition", "right");
        refreshHud();
        ok(player, "Scoreboard reset.");
    }
    return back();
}

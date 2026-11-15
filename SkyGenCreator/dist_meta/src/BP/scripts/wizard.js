import { requireAdmin } from "./core/perm.js";
import { setSetting, settings } from "./core/settings.js";
import { confirm, err, info, menu, modal, ok } from "./core/ui.js";
import { floorVec, MONEY_LIMIT, moneyNum, parseAmount } from "./core/util.js";

// The first-run Setup Wizard. A new owner used to get one chat line and a wall of text; this walks
// them through the six decisions that actually matter, doing each one for real through the module
// that owns it. Every screen is skippable and the whole thing is re-runnable from the admin panel.
//
// Two rules hold this file together:
//   1. Nothing is imported from a feature module at load time. Every cross-module call is a dynamic
//      import inside the step that needs it, so the wizard cannot create a load-order problem and a
//      module that is missing (or that failed to load) costs that one step, not the wizard.
//   2. No step ever asks for typed coordinates. "Where I stand" is the only position input.

const DONE_KEY = "setupDone";
const OFFERED_KEY = "setupOffered";

export function setupDone() {
    return settings()[DONE_KEY] === true;
}

// What each step managed to do, for the finish screen. { label, detail }
function record(log, label, detail) {
    log.push({ label, detail });
}

// A module the wizard needs may not be installed. Missing is a skipped step with an honest line,
// never a crash and never a silent no-op.
async function withModule(path, fn, log, label) {
    try {
        const mod = await import(path);
        return await fn(mod);
    } catch (e) {
        console.warn(`[SkyGen] setup wizard: ${label} unavailable: ${e}`);
        record(log, label, "§8skipped - that part of the pack is not installed");
        return undefined;
    }
}

// ---------------------------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------------------------

async function stepIdentity(player, log) {
    const s = settings();
    const res = await modal(player, {
        title: "1 of 6 - Your Server",
        fields: [
            { key: "serverName", type: "text", label: "Server name\n§7Shown at the top of the menu and the scoreboard. Colour codes like §b§§b§7 work.", value: s.serverName },
            { key: "currency", type: "text", label: "Currency symbol", value: s.currency },
            { key: "startingBalance", type: "text", label: "Money a brand-new player starts with", value: String(s.startingBalance) },
        ],
    });
    if (!res) return record(log, "Server name and currency", "§8skipped");
    if (res.serverName) setSetting("serverName", res.serverName);
    if (res.currency) setSetting("currency", res.currency);
    const start = parseAmount(res.startingBalance); // money: cents allowed, "1.5k" works
    if (Number.isFinite(start) && start >= 0 && start <= MONEY_LIMIT) setSetting("startingBalance", start);
    record(log, "Server name and currency", `§f${settings().serverName}§r§7, ${settings().currency}, new players start with ${settings().currency}${moneyNum(settings().startingBalance)}`);
}

const HUD_MODES = ["title", "actionbar", "off"];
const HUD_LABELS = [
    "Panel on the right of the screen (needs the resource pack)",
    "One line above the hotbar (works without the resource pack)",
    "No scoreboard at all",
];

async function stepScoreboard(player, log) {
    const s = settings();
    const current = s.hudEnabled ? HUD_MODES.indexOf(s.hudMode) : 2;
    const res = await modal(player, {
        title: "2 of 6 - Scoreboard",
        fields: [
            {
                key: "mode",
                type: "dropdown",
                label:
                    "How should the scoreboard show?\n" +
                    "§c§lRead this first.§r §7The right-hand panel needs the SkyGen §fresource pack§7.\n" +
                    "§7Without it, every player sees §lgiant text across the screen§r§7 instead.\n" +
                    "§7Not sure it is on? Pick the action bar. Change it later in §fAdmin > Messages & Displays > Scoreboard§7.\n" +
                    "§7Players can hide their own with §f/sidebar§7.",
                options: HUD_LABELS,
                value: Math.max(0, current),
            },
        ],
    });
    if (!res) return record(log, "Scoreboard", "§8skipped");
    const mode = HUD_MODES[res.mode] ?? "title";
    setSetting("hudEnabled", mode !== "off");
    if (mode !== "off") setSetting("hudMode", mode);
    const { refreshHud } = await import("./hud/hud.js").catch(() => ({ refreshHud: undefined }));
    refreshHud?.();
    record(log, "Scoreboard", `§f${HUD_LABELS[res.mode] ?? HUD_LABELS[0]}`);
}

async function stepSpawn(player, log) {
    const yes = await confirm(
        player,
        "3 of 6 - Spawn Point",
        "§7Set the world spawn to §fexactly where you are standing right now§7?\n\n" +
            "§7This is where players arrive and where §f/spawn§7 sends them. Stand where you want them, then confirm. " +
            "You can move it later with §f/setspawn§7.",
    );
    if (!yes) return record(log, "Spawn point", "§8skipped");
    return withModule(
        "./world/warps.js",
        (mod) => {
            mod.setSpawn(player.dimension.id, floorVec(player.location), player.getRotation());
            const p = floorVec(player.location);
            record(log, "Spawn point", `§fset where you were standing §7(${p.x}, ${p.y}, ${p.z})`);
        },
        log,
        "Spawn point",
    );
}

async function stepProtect(player, log) {
    const res = await modal(player, {
        title: "4 of 6 - Protect Spawn",
        fields: [
            {
                key: "radius",
                type: "slider",
                label: "How far around you should be protected? (blocks)\n§7Only staff can build or blow things up inside, and no gens can go there. Drag to 0 to skip.",
                min: 0,
                max: 200,
                step: 5,
                value: 50,
            },
            { key: "pvp", type: "toggle", label: "Allow PvP inside the protected area", value: false },
        ],
    });
    if (!res || !res.radius) return record(log, "Protected spawn area", "§8skipped");
    return withModule(
        "./world/zones.js",
        (zones) => {
            const box = zones.boxAround(player.dimension, player.location, res.radius);
            const full = zones.skyToVoid(player.dimension, box.min, box.max);
            const rules = { ...zones.FRESH_RULES, pvp: !!res.pvp };
            const made = zones.createZone("spawn", player.dimension, full.min, full.max, rules);
            if (!made.ok) {
                err(player, made.error ?? "Could not create the zone.");
                return record(log, "Protected spawn area", `§8not created - ${made.error ?? "unknown error"}`);
            }
            record(log, "Protected spawn area", `§fzone "spawn"§7, ${res.radius} blocks around you, sky to bedrock, PvP ${res.pvp ? "on" : "off"}`);
            return undefined;
        },
        log,
        "Protected spawn area",
    );
}

async function stepPlots(player, log) {
    const yes = await confirm(
        player,
        "5 of 6 - Player Plots",
        "§7Admins choose where plots go. Players only ever place their own build in a free space, and it " +
            "is saved and put away when they leave.\n\n" +
            "§7Place spaces from §fAdmin > Plots & World > Plots§7: stand where one should be and pick §fPlace a space " +
            "here§7, or mark a big area with the §fZone Wand§7 (left-click one corner, right-click the other) " +
            "and fill it with spaces - no typing coordinates.\n\n§7Hand you the §fZone Wand§7 now? Say no if " +
            "this world does not use plots.",
    );
    if (!yes) return record(log, "Plots", "§8skipped");
    return withModule(
        "./menus.js",
        (menus) => {
            menus.giveTool(player, "sg:zone_wand");
            record(log, "Plots", "§fZone Wand in your inventory §7- then Admin > Plots & World > Plots to place spaces");
        },
        log,
        "Plots",
    );
}

const COMBAT_MODES = ["night", "always", "off"];
const COMBAT_LABELS = ["Only at night", "Always", "Never"];

async function stepCombat(player, log) {
    const s = settings();
    const res = await modal(player, {
        title: "6 of 6 - Combat Rules",
        fields: [
            {
                key: "antiClog",
                type: "dropdown",
                label: "Drop everything when you log out during a fight\n§7Stops players escaping a losing fight by closing the game.",
                options: COMBAT_LABELS,
                value: Math.max(0, COMBAT_MODES.indexOf(s.antiClog)),
            },
            {
                key: "teleport",
                type: "dropdown",
                label: "Block /spawn, /warp and /tpa during a fight",
                options: COMBAT_LABELS,
                value: Math.max(0, COMBAT_MODES.indexOf(s.combatTeleportBlock)),
            },
        ],
    });
    if (!res) return record(log, "Combat rules", "§8skipped");
    setSetting("antiClog", COMBAT_MODES[res.antiClog] ?? "night");
    setSetting("combatTeleportBlock", COMBAT_MODES[res.teleport] ?? "night");
    record(log, "Combat rules", `§fdrop on combat-logout: ${COMBAT_LABELS[res.antiClog]}§7, teleport block: §f${COMBAT_LABELS[res.teleport]}`);
}

// ---------------------------------------------------------------------------------------------
// The wizard itself
// ---------------------------------------------------------------------------------------------

const STEPS = [stepIdentity, stepScoreboard, stepSpawn, stepProtect, stepPlots, stepCombat];

function finishBody(log) {
    const lines = log.map((r) => `§a✔ §f${r.label}\n   §7${r.detail}`);
    return (
        `${lines.join("\n")}\n\n§l§bThree commands to remember§r\n` +
        "§f/admin§7 - the admin panel, everything lives in there\n" +
        "§f/menu§7 - what your players see\n" +
        "§f/commands§7 - every command this pack adds\n\n" +
        "§7Run the wizard again any time from §fAdmin > Server & Setup > Setup Wizard§7."
    );
}

export async function openWizard(player, back) {
    if (!requireAdmin(player)) return undefined;
    const go = await confirm(
        player,
        "SkyGen Setup",
        "§7Six quick screens that set this world up for real - name, scoreboard, spawn, protection, " +
            "plots and combat rules.\n\n§7Every screen can be skipped, nothing is permanent, and you " +
            "can run it again whenever you like.\n\n§7Ready?",
    );
    if (!go) return back?.();

    const log = [];
    for (const step of STEPS) {
        if (!player.isValid) return undefined; // they quit mid-wizard: nothing half-done is left behind
        try {
            await step(player, log);
        } catch (e) {
            console.warn(`[SkyGen] setup wizard step failed: ${e}\n${e?.stack ?? ""}`);
            record(log, "A step failed", `§8${e?.message ?? e}`);
        }
    }
    setSetting(DONE_KEY, true);
    ok(player, "Setup complete.");
    return menu(player, { title: "Setup Complete", body: finishBody(log), buttons: [], back });
}

// ---------------------------------------------------------------------------------------------
// First run
// ---------------------------------------------------------------------------------------------

// Offered once, to the first admin who joins a world that has never finished setup. `setupOffered`
// is separate from `setupDone` so an admin who declines is not asked again every single join.
export function offerWizardOnce(player, openFlow) {
    if (setupDone() || settings()[OFFERED_KEY] === true) return false;
    setSetting(OFFERED_KEY, true);
    info(player, "§fThis world has not been set up yet.§7 Opening the SkyGen Setup Wizard - it takes about a minute.");
    openFlow(player);
    return true;
}

// A world where the wizard never ran keeps the title-panel scoreboard on by default, which is the
// one setting that looks broken rather than merely unconfigured when the resource pack is missing.
export function panelWarning() {
    return (
        "§e§lScoreboard note:§r §7the right-hand panel needs the SkyGen §fresource pack§7. " +
        "If players tell you the scoreboard is giant text across the screen, the pack is not applied - " +
        "switch to the action bar in §fAdmin > Messages & Displays > Scoreboard > Display Settings§7 (or run the Setup Wizard)."
    );
}

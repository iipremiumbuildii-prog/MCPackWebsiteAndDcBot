// plots/commands.js — /plot and /plotadmin. The custom-command API has no sub-command literals,
// so each is ONE command with an action enum first; this file only validates arguments and
// reports. Every action also has a GUI path (menu.js / admin.js), and no action needs a
// coordinate typed: the admin ones act on where you are standing or looking.
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { isAdmin } from "../core/perm.js";
import { fmtMoney } from "../core/money.js";
import { flow, info } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import {
    forceUnload,
    openPlotsAdmin,
    removeSpace,
    setTemplateFrom,
    stateOf,
    summarise,
    teleportTo,
    wipePlayer,
} from "./admin.js";
import {
    availablePlots,
    describeMyPlot,
    describeSlot,
    firstFreePlot,
    goToPlot,
    loadError,
    requestLoad,
    setPlotHome,
    trustPlayer,
    untrustPlayer,
} from "./claim.js";
import { busyFor } from "./jobs.js";
import { plotKeyOf } from "./keys.js";
import { confirmDeleteForever, confirmLeave, doClaimAll, doSave, doTp, openPlotMenu, startAbandon } from "./menu.js";
import { openPlotSettings, openTrustMenu, openVisit } from "./menu_settings.js";
import { manifestOf, storageOverview } from "./saves.js";
import { startFill, startPlaceHere } from "./admin_place.js";
import { cfg, getPlot, listPlots, plotAt, plotName, setPlotPrice, slotOf } from "./plots.js";

function onlineByName(name) {
    const key = String(name ?? "").toLowerCase();
    return world.getAllPlayers().find((p) => p.name.toLowerCase() === key);
}

// A space is named "Plots <field> #<num>" (or an admin label), and <num> restarts in every
// field, so it is NOT the id. The lists print the real id as "[id N]"; a command takes that
// number, or the full displayed name (quoted when it has spaces). A bare number is always an id.
function findSpace(text) {
    const raw = String(text ?? "").trim();
    const id = /^(?:\[?\s*id\s*)?(\d+)\s*\]?$/i.exec(raw);
    if (id) return getPlot(id[1]);
    const key = raw.toLowerCase().replace(/\s+/g, " ");
    return key ? listPlots().find((s) => plotName(s).toLowerCase().replace(/\s+/g, " ") === key) : undefined;
}

const idTag = (slot) => `§7[id ${slot.id}]`;
const NOT_FOUND = (text) => `No space "${text}". Use the number shown as [id N] in the list.`;

// ---------------------------------------------------------------------------------------------
// /plot — every action is also a button in the plot menu (menu.js / menu_settings.js)
// ---------------------------------------------------------------------------------------------

// The old names keep working: home = tp, unload = leave, delete = Delete Plot Forever.
const PLOT_ACTIONS = [
    "list", "load", "auto", "unload", "home", "sethome", "info", "trust", "untrust", "delete",
    "save", "tp", "leave", "claim", "settings", "visit", "abandon", "admin",
];

const PLOT_USAGE = {
    list: "/plot list  (every plot space and who holds it)",
    load: "/plot load <id>  (the [id N] in /plot list; places your plot there, or moves it)",
    auto: "/plot auto  (the first free space)",
    unload: "/plot unload  (same as /plot leave)",
    leave: "/plot leave  (saves your plot and packs it away - the build is kept)",
    home: "/plot home  (same as /plot tp)",
    tp: "/plot tp  (teleports to your plot, placing it first if it is packed away)",
    sethome: "/plot sethome  (where you are standing; team owner only)",
    info: "/plot info  (about the space you are standing in)",
    trust: "/plot trust <player>  (team owner only)",
    untrust: "/plot untrust <player>  (team owner only)",
    delete: "/plot delete  (erases your plot for ever - asks twice)",
    save: "/plot save",
    claim: "/plot claim  (claims every gen's storage on your plot)",
    admin: "/plot admin  (admins: Admin > Plots & World > Plots, where plot spaces are placed)",
    settings: "/plot settings",
    visit: "/plot visit",
    abandon: "/plot abandon  (wipes your plot back to empty - asks first)",
};

command(
    {
        name: "plot",
        description: "Your plot (your team's plot while you are in a team)",
        params: [
            { name: "action", type: "enum", values: PLOT_ACTIONS, optional: true },
            { name: "arg", type: "string", optional: true },
        ],
    },
    (ctx, action, arg) => runPlot(ctx, action, arg),
);

function load(ctx, slot) {
    const { player, reply, fail } = ctx;
    if (!slot) return fail("There is no free plot space right now. Try §f/plot list§c.");
    const res = requestLoad(player, slot, (out) => {
        if (!player.isValid) return; // left before the job finished
        if (!out.ok) return fail(loadError(out));
        reply(`Your plot is in §e${plotName(slot)}§7.`);
        goToPlot(player, slot);
    });
    if (!res.ok) return fail(res.error);
    return reply(
        `${res.moving ? "Moving" : "Placing"} your plot in §e${plotName(slot)}§7…` +
            (res.price > 0 ? ` Charged ${fmtMoney(res.price)}.` : ""),
    );
}

function runPlot(ctx, action, arg) {
    const { player, reply, fail } = ctx;
    if (!action) return flow(player, (p) => openPlotMenu(p));
    // Before the "turned off" check: the admin screen is where plots are switched back on.
    if (action === "admin") {
        if (!isAdmin(player)) return fail("Only admins can place and manage plot spaces.");
        return flow(player, (p) => openPlotsAdmin(p, () => undefined));
    }
    if (!cfg().enabled) return fail("Plots are turned off on this server.");
    const usage = () => fail(`Usage: ${PLOT_USAGE[action]}`);
    const mine = slotOf(plotKeyOf(player.id));

    switch (action) {
        case "list": {
            const all = listPlots();
            if (!all.length) return reply("There are no plot spaces yet — ask an admin to place some.");
            const shown = all.slice(0, 20).map((s) => `§e${plotName(s)} ${idTag(s)}§8 — ${stateOf(s)}`).join("\n");
            return reply(`${describeMyPlot(player)}\n${shown}${all.length > 20 ? `\n§7...and ${all.length - 20} more.` : ""}`);
        }
        case "load": {
            if (!arg) return usage();
            const slot = findSpace(arg);
            if (!slot) return fail(`${NOT_FOUND(arg)} (§f/plot list§c)`);
            return load(ctx, slot);
        }
        case "auto":
            return load(ctx, firstFreePlot(plotKeyOf(player.id)));
        case "unload":
        case "leave":
            if (!mine) return fail("Your plot is not placed anywhere right now.");
            return flow(player, (p) => confirmLeave(p));
        case "home":
        case "tp":
            return doTp(player);
        case "save":
            return doSave(player);
        case "claim":
            return doClaimAll(player);
        case "sethome": {
            const res = setPlotHome(player);
            return res.ok ? reply("Plot home set where you are standing.") : fail(res.error);
        }
        case "info": {
            const here = plotAt(player.dimension, player.location);
            if (!here) return reply(describeMyPlot(player));
            return reply(describeSlot(here));
        }
        case "trust": {
            if (!arg) return flow(player, (p) => openTrustMenu(p, () => undefined));
            const target = onlineByName(arg);
            if (!target) return fail(`"${arg}" is not online. Use Plot Settings > Trusted Players.`);
            const res = trustPlayer(player, target);
            return res.ok ? reply(`${res.name} can now build on your plot.`) : fail(res.error);
        }
        case "untrust": {
            if (!arg) return flow(player, (p) => openTrustMenu(p, () => undefined));
            const res = untrustPlayer(player, arg);
            return res.ok ? reply(`${res.name} can no longer build on your plot.`) : fail(res.error);
        }
        case "settings":
            return flow(player, (p) => openPlotSettings(p, () => undefined));
        case "visit":
            return flow(player, (p) => openVisit(p, () => undefined));
        case "abandon":
            return startAbandon(player);
        case "delete":
            // Wiping a build for good always goes through the GUI: it asks twice.
            return flow(player, (p) => confirmDeleteForever(p));
        default:
            return usage();
    }
}

// ---------------------------------------------------------------------------------------------
// /plotadmin
// ---------------------------------------------------------------------------------------------

const ADMIN_ACTIONS = ["create", "grid", "template", "list", "tp", "unload", "delete", "deleteall", "setprice", "wipe", "storage"];

const ADMIN_USAGE = {
    create: "/plotadmin create  (a space centred on you: outline preview, then a confirm)",
    grid: "/plotadmin grid [gap]  (fills the area you marked with the Zone Wand, after a confirm)",
    template: "/plotadmin template  (the space you are standing in becomes the starter template)",
    list: "/plotadmin list",
    tp: "/plotadmin tp <id>  (the [id N] in /plotadmin list)",
    unload: "/plotadmin unload <id>  (save the holder's plot and free the space)",
    delete: "/plotadmin delete <id>  (the [id N] in /plotadmin list)",
    deleteall: "/plotadmin deleteall confirm",
    setprice: "/plotadmin setprice <id|all> <price>  (the [id N] in /plotadmin list)",
    wipe: "/plotadmin wipe <player>  (erases their saved plot)",
    storage: "/plotadmin storage",
};

command(
    {
        name: "plotadmin",
        description: "Place and manage plot spaces",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: ADMIN_ACTIONS, optional: true },
            { name: "arg1", type: "string", optional: true },
            { name: "arg2", type: "string", optional: true },
        ],
    },
    (ctx, action, arg1, arg2) => runPlotAdmin(ctx, action, arg1, arg2),
);

const WIPE_MENU = "Admin > Plots & World > Plots > Wipe a player's plot";

// Counts only the spaces removeSpace() accepted: a held one that is busy, or whose chunks are
// not loaded (forceUnload only marks it pending), stays in the list and is reported as kept.
function deleteEverySpace() {
    let deleting = 0;
    let kept = 0;
    for (const slot of [...listPlots()]) {
        if (removeSpace(slot).ok) deleting++;
        else kept++;
    }
    return { deleting, kept };
}

function runPlotAdmin(ctx, action, arg1, arg2) {
    const { player, reply, fail } = ctx;
    if (!action) return flow(player, (p) => openPlotsAdmin(p, () => undefined));
    const usage = () => fail(`Usage: ${ADMIN_USAGE[action]}`);
    const slotArg = (text) => {
        const slot = findSpace(text);
        if (!slot) fail(`${NOT_FOUND(text)} (/plotadmin list)`);
        return slot;
    };

    switch (action) {
        case "create":
            return startPlaceHere(player);
        case "grid": {
            const gap = arg1 === undefined ? cfg().gap : Math.trunc(Number(arg1));
            if (!Number.isFinite(gap) || gap < 0) return usage();
            return flow(player, (p) => startFill(p, undefined, gap));
        }
        case "template": {
            const res = setTemplateFrom(player);
            return res.ok
                ? reply(`${plotName(res.slot)} is now the starting state for every ${res.size.x}x${res.size.y}x${res.size.z} space.`)
                : fail(res.error);
        }
        case "list": {
            const all = listPlots();
            if (!all.length) return reply("No spaces yet. Admin > Plots & World > Plots > Place a space here (or /plotadmin create).");
            const shown = all.slice(0, 20).map((s) => `${summarise(s)} ${idTag(s)}`).join("\n");
            return reply(`${all.length} space(s):\n${shown}${all.length > 20 ? `\n§7...and ${all.length - 20} more.` : ""}`);
        }
        case "tp": {
            if (!arg1) return usage();
            const slot = slotArg(arg1);
            if (!slot) return undefined;
            return teleportTo(player, slot);
        }
        case "unload": {
            if (!arg1) return usage();
            const slot = slotArg(arg1);
            if (!slot) return undefined;
            const res = forceUnload(slot, (out) => {
                if (!player.isValid) return; // the admin left before the job finished
                if (out.ok) reply(`${plotName(slot)} is free again; the holder's build is saved.`);
                else fail(`${plotName(slot)} could not be unloaded: ${out.error ?? out.reason}.`);
            });
            return res.ok ? reply(`Saving ${plotName(slot)} and freeing it…`) : fail(res.error);
        }
        case "delete": {
            if (!arg1) return usage();
            const slot = slotArg(arg1);
            if (!slot) return undefined;
            const name = plotName(slot);
            // The done callback reports both outcomes (it also runs at once for a free space).
            const out = removeSpace(slot, (res) => {
                if (!player.isValid) return;
                if (res.ok) reply(`${name} deleted.`);
                else fail(`Could not unload ${name} first: ${res.error}. The space was kept.`);
            });
            if (!out.ok) return fail(out.error);
            return out.queued ? reply(`Saving the holder's plot, then deleting ${name}…`) : undefined;
        }
        case "deleteall": {
            if (arg1 !== "confirm") return fail(`This removes all ${listPlots().length} spaces. Type: /plotadmin deleteall confirm`);
            const { deleting, kept } = deleteEverySpace();
            return reply(
                `Deleting ${deleting} space(s). Saved plots are untouched.` +
                    (kept ? ` §e${kept} kept (busy or chunks not loaded) - run it again later.` : ""),
            );
        }
        case "setprice": {
            if (!arg1 || arg2 === undefined) return usage();
            const price = parseAmount(arg2);
            if (!Number.isFinite(price) || price < 0) return fail(`"${arg2}" is not a valid price.`);
            if (arg1.toLowerCase() === "all") {
                for (const slot of listPlots()) setPlotPrice(slot, price);
                return reply(`${listPlots().length} space(s) now cost ${fmtMoney(price)}.`);
            }
            const slot = slotArg(arg1);
            if (!slot) return undefined;
            setPlotPrice(slot, price);
            return reply(`${plotName(slot)} now costs ${fmtMoney(price)}.`);
        }
        case "wipe": {
            if (!arg1) return usage();
            const target = onlineByName(arg1);
            if (!target) return fail(`"${arg1}" is not online. Use ${WIPE_MENU}.`);
            // A load in progress has no ownerId yet (wipePlayer only checks that): wiping now would
            // delete the structures the job is still placing.
            if (busyFor(target.id) || listPlots().some((s) => s.reserved === target.id)) {
                return fail(`${target.name}'s plot is being loaded or saved - try again in a moment.`);
            }
            if (!manifestOf(target.id)) {
                return fail(
                    plotKeyOf(target.id) !== target.id
                        ? `${target.name} has no saved plot of their own. A team plot is wiped from ${WIPE_MENU}.`
                        : `${target.name} has no saved plot.`,
                );
            }
            const res = wipePlayer(target.id);
            if (!res.ok) return fail(res.error);
            reply(`Wiped ${target.name}'s saved plot (${res.removed} structure(s)).`);
            if (target.isValid) info(target, "An admin deleted your saved plot.");
            return undefined;
        }
        case "storage": {
            const s = storageOverview();
            return reply(
                `§7Saved plots: §f${s.saved}§7/§f${s.players}§7 · structures: §f${s.structures < 0 ? "?" : s.structures}§7 · ` +
                    `templates: §f${s.templates}§7 · parked gens: §f${s.parked}§7 · free spaces: §f${availablePlots().length}§7 · ` +
                    `trusted entries: §f${listPlots().reduce((n, s2) => n + (s2.trusted?.length ?? 0), 0)}`,
            );
        }
        default:
            return usage();
    }
}

export { PLOT_ACTIONS, ADMIN_ACTIONS };

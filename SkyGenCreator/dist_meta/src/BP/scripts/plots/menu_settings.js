// plots/menu_settings.js — Plot Settings and Visit a Friend, the two sub-screens of the plot menu.
//
// Plot Settings shows the plot's rules first (open or closed to visitors, PvP, and for a team
// "Share gens"), then one button per thing that can be changed. Everyone in the team can LOOK;
// changing anything is the team owner's, and anyone else who taps a change is told who can.
// Plots are always open; "Close Plot" sells closed time (lock.js), "Open Now" ends it early.
// PvP has no button: it is on while the plot is open and off while it is closed.
import { world } from "@minecraft/server";
import { fmtMoney } from "../core/money.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { isVanished } from "../staff/config.js";
import {
    availablePlots,
    describeMyPlot,
    goToPlot,
    loadError,
    ownerOnly,
    requestLoad,
    setPlotHome,
    trustPlayer,
    trustedList,
    untrustPlayer,
} from "./claim.js";
import {
    displayName,
    isMember,
    isPlotOwner,
    isTeamKey,
    ownerNameOf,
    plotKeyOf,
    rulesOf,
    setRule,
    visitsOpen,
} from "./keys.js";
import { closedLeftMs, confirmOpenNow, fmtLeft, lockStatus, openClosePlot } from "./lock.js";
import { adoptBlocked, adoptOwnPlot, extraPlotsOf, swapExtra } from "./teamsync.js";
import { deleteExtraForever } from "./wipe.js";
import { cfg, plotName, slotOf } from "./plots.js";

const LIST_LIMIT = 25; // a form with hundreds of buttons is unusable on a phone

const RULES = {
    shareGens: { on: "§aon", off: "§coff" },
};

// PvP has no toggle: it is on while the plot is open and off while it is closed (keys.js rulesOf),
// so closing the plot is the one way to stop fights on it.
export function rulesText(key) {
    const r = rulesOf(key);
    const lines = [
        cfg().visitsEnabled === false
            ? "§fVisitors: §8visiting is off on this server"
            : `§fVisitors: ${lockStatus(key)}${closedLeftMs(key) ? " §7- they can look, not touch" : " §7- doors, gates, buttons, levers"}`,
        `§fPvP on this plot: ${r.noPvp ? "§aoff while it is closed" : "§con §7- close the plot to stop fights"}`,
    ];
    if (isTeamKey(key)) lines.push(`§fShare gens with the team: ${r.shareGens ? RULES.shareGens.on : RULES.shareGens.off}`);
    return lines.join("\n");
}

function ruleButton(player, key, rule, label, help, again) {
    const on = rulesOf(key)[rule];
    return {
        text: `${label}: ${on ? "§aON" : "§cOFF"}\n§7${help}`,
        run: () => {
            const denied = ownerOnly(player, key);
            if (denied) {
                err(player, denied);
                return again();
            }
            setRule(key, rule, !on);
            ok(player, `${label} is now ${!on ? "ON" : "OFF"}.`);
            return again();
        },
    };
}

export function openPlotSettings(player, back) {
    const again = () => openPlotSettings(player, back);
    const key = plotKeyOf(player.id);
    const owner = isPlotOwner(player.id, key);
    const team = isTeamKey(key);
    const extras = extraPlotsOf(player.id);
    const who = owner ? "" : `\n§8Only §f${ownerNameOf(key)}§8 can change these.`;
    const closedLeft = closedLeftMs(key);
    return menu(player, {
        title: "Plot Settings",
        body: `§7Rules of this plot:\n${rulesText(key)}${who}`,
        buttons: [
            { text: "Set Home Here\n§7Where TP to Plot lands", run: () => doSetHome(player, again) },
            { text: "Trusted Players\n§7Let others build here", run: () => openTrustMenu(player, again) },
            closedLeft
                ? { text: `Add Closing Time\n§7closed for ${fmtLeft(closedLeft)}`, run: () => openClosePlot(player, key, again) }
                : { text: "Close Plot\n§7Pay: look, don't touch", run: () => openClosePlot(player, key, again) },
            closedLeft && { text: "Open Now\n§7no refund", run: () => confirmOpenNow(player, key, again) },
            team && ruleButton(player, key, "shareGens", "Share Gens", "Mine each other's gens", again),
            { text: "Plot Info\n§7Size, gens, last save", run: () => menu(player, { title: "Plot Info", body: describeMyPlot(player), buttons: [], back: again }) },
            { text: "Move to Another Space\n§7Pick a free space for it", run: () => openMoveList(player, again) },
            team && owner && !adoptBlocked(player) && {
                text: "§6Make It the Team Plot\n§7the team gets your build",
                run: () => confirmAdopt(player, again),
            },
            extras.length > 0 && { text: `Old Team Plots (${extras.length})\n§7from disbanded teams`, run: () => openExtras(player, again) },
        ],
        back,
    });
}

function doSetHome(player, back) {
    const res = setPlotHome(player);
    if (!res.ok) err(player, res.error);
    else ok(player, "Plot home set where you are standing.");
    return back();
}

async function confirmAdopt(player, back) {
    const key = plotKeyOf(player.id);
    const yes = await confirm(
        player,
        "Make it the team plot?",
        `§7Your own plot becomes the plot of §a${displayName(key)}§7: every member can build on it.\n` +
            "§7It is the same build - nothing is copied or lost. You will not have a separate plot of your own; " +
            "if the team is disbanded, it comes back to its last owner.",
        "Use it",
        "Cancel",
    );
    if (!yes) return back();
    const res = adoptOwnPlot(player);
    if (!res.ok) err(player, res.error);
    else ok(player, "Your plot is now the team plot.");
    return back();
}

// ---------------------------------------------------------------------------------------------
// Trusted players (owner only to change; members see the list)
// ---------------------------------------------------------------------------------------------

export function openTrustMenu(player, back) {
    const again = () => openTrustMenu(player, back);
    const key = plotKeyOf(player.id);
    const trusted = trustedList(key);
    const owner = isPlotOwner(player.id, key);
    const online = owner
        ? world.getAllPlayers().filter((p) => !isMember(p.id, key) && !trusted.some((t) => t.id === p.id) && !isVanished(p))
        : [];
    return menu(player, {
        title: "Trusted Players",
        body:
            (trusted.length
                ? `§7Trusted: §f${trusted.map((t) => t.name).join(", ")}\n`
                : "§7Nobody is trusted yet.\n") +
            (owner
                ? "§7Trusted players may build, open containers and mine gens here. Tap a name to change it."
                : `§8Only §f${ownerNameOf(key)}§8 can change who is trusted.`),
        buttons: [
            ...(owner ? trusted : []).map((t) => ({
                text: `§cRemove §f${t.name}`,
                run: () => {
                    const res = untrustPlayer(player, t.name);
                    if (res.ok) ok(player, `${res.name} can no longer build on your plot.`);
                    else err(player, res.error);
                    return again();
                },
            })),
            ...online.slice(0, LIST_LIMIT).map((target) => ({
                text: `§aTrust §f${target.name}`,
                run: () => {
                    const res = trustPlayer(player, target);
                    if (res.ok) ok(player, `${res.name} can now build on your plot.`);
                    else err(player, res.error);
                    return again();
                },
            })),
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Move to another space (any member)
// ---------------------------------------------------------------------------------------------

function openMoveList(player, back) {
    const free = availablePlots();
    const placed = !!slotOf(plotKeyOf(player.id));
    return menu(player, {
        title: "Move to Another Space",
        body: free.length ? `§7Free spaces: §f${free.length}§7. The build moves with everything on it.` : "§7There is no free space right now.",
        buttons: free.slice(0, LIST_LIMIT).map((slot) => ({
            text: `§a${placed ? "Move here" : "Place here"}\n§7${plotName(slot)} — ${fmtMoney(Math.max(0, slot.price ?? 0))}`,
            run: () => {
                const res = requestLoad(player, slot, (out) => {
                    if (!player.isValid) return;
                    if (!out.ok) return err(player, loadError(out));
                    ok(player, `Your plot is in ${plotName(slot)}.`);
                    goToPlot(player, slot);
                });
                if (!res.ok) return err(player, res.error);
                return info(player, `${res.moving ? "Moving" : "Placing"} your plot in §e${plotName(slot)}§7…`);
            },
        })),
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Old team plots: a disbanded team's plot kept for its last owner, who already had one
// ---------------------------------------------------------------------------------------------

function openExtras(player, back) {
    const again = () => openExtras(player, back);
    const list = extraPlotsOf(player.id);
    return menu(player, {
        title: "Old Team Plots",
        body: list.length ? "§7Swap one with your own plot to use it, or delete it." : "§7Nothing is kept for you.",
        buttons: list.map((m) => ({
            text: `${m.name}\n§7saved ${m.savedAt ? `${duration((Date.now() - m.savedAt) / 1000)} ago` : "never"}`,
            run: () => openExtra(player, m.id, again),
        })),
        back,
    });
}

function openExtra(player, key, back) {
    return menu(player, {
        title: "Old Team Plot",
        body: "§7Swapping makes this build your plot, and keeps your current one here instead. Both must be packed away.",
        buttons: [
            {
                text: "§aMake It My Plot\n§7Swap it with your plot",
                run: () => {
                    const res = swapExtra(player, key);
                    if (!res.ok) err(player, res.error);
                    else ok(player, `${res.name} is now your plot. TP to Plot places it.`);
                    return back();
                },
            },
            { text: "§4Delete It Forever\n§7Gens go back as eggs", run: () => confirmDeleteExtra(player, key, back) },
        ],
        back,
    });
}

async function confirmDeleteExtra(player, key, back) {
    const yes = await confirm(player, "Delete it forever?", "§cThis old team plot and its save are erased for ever. Its gens go back to their owners as eggs.", "Continue", "Cancel");
    if (!yes) return back();
    const typed = await modal(player, { title: "Really delete it?", fields: [{ key: "name", type: "text", label: "Type §fDELETE§r to erase it for ever.", placeholder: "DELETE" }] });
    if (!typed || typed.name.toUpperCase() !== "DELETE") {
        info(player, "Nothing was deleted.");
        return back();
    }
    const res = deleteExtraForever(player, key);
    if (!res.ok) err(player, res.error);
    else ok(player, `Deleted.${res.eggs ? ` ${res.eggs} gen egg(s) went back to their owners.` : ""}`);
    return back();
}

// ---------------------------------------------------------------------------------------------
// Visit a Friend
// ---------------------------------------------------------------------------------------------

/** Placed plots of online players, one entry per plot (all of them, unless visiting is off). */
export function visitablePlots(player) {
    const mine = slotOf(plotKeyOf(player.id));
    const bySlot = new Map();
    for (const p of world.getAllPlayers()) {
        if (p.id === player.id || isVanished(p)) continue;
        const key = plotKeyOf(p.id);
        const slot = slotOf(key);
        if (!slot || slot.id === mine?.id || !visitsOpen(slot)) continue;
        const entry = bySlot.get(slot.id) ?? { slot, key, online: [] };
        entry.online.push(p.name);
        bySlot.set(slot.id, entry);
    }
    return [...bySlot.values()];
}

export function openVisit(player, back) {
    if (cfg().visitsEnabled === false) return err(player, "Plot visiting is turned off on this server.");
    const list = visitablePlots(player);
    return menu(player, {
        title: "Visit a Friend",
        body: list.length
            ? "§7Tap a plot to go there. Visitors may use doors, gates, buttons and levers - never build, open containers or touch gens. On a §cclosed§7 plot they can only look."
            : "§7Nobody online has a plot to visit right now.",
        buttons: list.slice(0, LIST_LIMIT).map((e) => ({
            text: `§b${displayName(e.key)}\n§7${e.online.join(", ")} - ${plotName(e.slot)}`,
            run: () => goToPlot(player, e.slot, `${displayName(e.key)}'s plot`),
        })),
        back,
    });
}

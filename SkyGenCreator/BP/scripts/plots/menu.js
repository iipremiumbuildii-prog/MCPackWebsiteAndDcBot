// plots/menu.js — the player's plot menu, laid out the way the owner asked for it:
//
//     §6[<team name>]  (a solo player: §6[My Plot])
//     Team: §a<team name>                      (team plots only)
//     Plot: Plots 1 #2 — shared by all 2 members.
//     Save Plot · TP to Plot · Claim a Plot · Leave Plot · Claim All Gens · Plot Settings ·
//     Upgrade Plot (the plot owner only) · Visit a Friend · Abandon Plot · Delete Plot Forever · Close
//
// Every button carries a short grey second line - those lines are the owner's only manual. The
// button TEXT is coloured; coloured button BACKGROUNDS would need a custom UI skin (resource-pack
// JSON UI), which this pack does not ship. Every /plot action has a path through here.
import { world } from "@minecraft/server";
import { fmtMoney } from "../core/money.js";
import { confirm, err, flow, info, menu, modal, ok } from "../core/ui.js";
import { commas, duration } from "../core/util.js";
import { claimStorageQuiet } from "../gens/actions.js";
import { storedOf } from "../gens/levels.js";
import { getGen, gensInBox } from "../gens/storage.js";
import { loadError, ownerOnly, requestSaveNow, requestUnload, sharedText, tpToPlot } from "./claim.js";
import { displayName, isPlotOwner, isTeamKey, plotKeyOf, teamOfKey } from "./keys.js";
import { confirmUpgrade, openClaimMenu } from "./menu_claim.js";
import { openPlotSettings, openVisit } from "./menu_settings.js";
import { goLoad, onTheWay } from "./nearplot.js";
import { hasSave, manifestOf } from "./saves.js";
import { deleteSummary, requestDeleteForever, requestReset, requestSurvey } from "./wipe.js";
import { cfg, plotName, slotOf } from "./plots.js";

export { loadError } from "./claim.js";

export const TITLE_MAX = 20;

/** A team name as a title: plain text, clipped when very long. */
export function clipName(name) {
    const plain = String(name ?? "").replace(/§./g, "");
    return plain.length > TITLE_MAX ? `${plain.slice(0, TITLE_MAX - 1)}…` : plain;
}

function headerOf(player) {
    const key = plotKeyOf(player.id);
    const team = teamOfKey(key);
    const slot = slotOf(key);
    const plot = slot
        ? `§e${plotName(slot)}§f — ${sharedText(key)}`
        : hasSave(key)
          ? "§7packed away — TP to Plot places it."
          : "§7none yet — TP to Plot places a brand new one.";
    const lines = [];
    if (team) lines.push(`Team: §a${team.name}`);
    lines.push(`§fPlot: ${plot}`);
    return { title: team ? `§6[${clipName(team.name)}]` : "§6[My Plot]", body: lines.join("\n") };
}

export const MENU_BUTTONS = [
    "§aSave Plot\n§7Save your build now",
    "§aTP to Plot\n§7Places it if packed away",
    "§aClaim a Plot\n§7Pick a free space",
    "§eLeave Plot\n§7Packs it away, not lost",
    "§aClaim All Gens\n§7Collect all gen storage",
    "§bPlot Settings\n§7Home, trust, closing",
    "§6Upgrade Plot\n§7Owner: a bigger plot",
    "§bVisit a Friend\n§7Tour a friend's plot",
    "§cAbandon Plot\n§7Owner: reset to empty",
    "§4Delete Plot Forever\n§7Owner: erase it for good",
    "Close",
];

/** Index of "Upgrade Plot" in MENU_BUTTONS: shown to the plot owner only. */
export const UPGRADE_BUTTON = 6;

// `_back` is accepted (server/cmenus.js and the player menu pass one) but not shown: the owner's
// layout ends with Close, and a Back button under it would break the list they asked for.
export function openPlotMenu(player, _back) {
    if (cfg().enabled === false) return info(player, "Plots are turned off on this server.");
    const again = () => openPlotMenu(player);
    const { title, body } = headerOf(player);
    const actions = [
        () => doSave(player),
        () => doTp(player),
        () => openClaimMenu(player, again),
        () => confirmLeave(player),
        () => doClaimAll(player),
        () => openPlotSettings(player, again),
        () => confirmUpgrade(player, again),
        () => openVisit(player, again),
        () => startAbandon(player),
        () => confirmDeleteForever(player),
        undefined,
    ];
    const owner = isPlotOwner(player.id, plotKeyOf(player.id));
    const buttons = MENU_BUTTONS.map((text, i) => (i === UPGRADE_BUTTON && !owner ? undefined : { text, run: actions[i] }));
    return menu(player, { title, body, buttons: buttons.filter(Boolean) });
}

// Kept under its old name: server/cmenus.js opens it, and so does the Teams menu.
export const openPlotsMenu = openPlotMenu;

// ---------------------------------------------------------------------------------------------
// Actions. Save, Abandon and Delete need the plot's blocks: a far plot is a trip there first
// (nearplot.js), and the action runs again, once, with `arrived` set when it has loaded.
// ---------------------------------------------------------------------------------------------

export function doSave(player, arrived = false) {
    if (!arrived && onTheWay(player)) return;
    const res = requestSaveNow(player, (out) => {
        if (!player.isValid) return;
        if (out.ok) ok(player, "Plot saved.");
        else err(player, loadError(out));
    });
    if (!arrived && goLoad(player, res, "save", () => doSave(player, true))) return;
    if (!res.ok) err(player, res.error);
    else info(player, "Saving your plot…");
}

export function doTp(player) {
    const res = tpToPlot(player);
    if (!res.ok) return err(player, res.error);
    if (res.loading) {
        info(
            player,
            `Placing your plot in §e${plotName(res.slot)}§7 — you will be teleported when it is ready.` +
                (res.price > 0 ? ` Charged ${fmtMoney(res.price)}.` : ""),
        );
    }
}

export async function confirmLeave(player) {
    const key = plotKeyOf(player.id);
    if (!slotOf(key)) return err(player, "Your plot is not placed anywhere right now.");
    const m = manifestOf(key);
    const age = m?.savedAt ? `§7Last save: §f${duration((Date.now() - m.savedAt) / 1000)} ago§7.\n` : "";
    const yes = await confirm(
        player,
        "Leave Plot?",
        `${age}§7It is saved first, then packed away and the space is freed${isTeamKey(key) ? " for the whole team" : ""}.\n` +
            "§aThe build is kept§7 - TP to Plot brings it back any time. Nothing is lost.",
        "Pack it away",
        "Cancel",
    );
    if (!yes) return undefined;
    const res = requestUnload(player, (out) => {
        if (!player.isValid) return;
        if (out.ok) ok(player, "Your plot is saved and packed away.");
        else err(player, loadError(out));
    });
    if (!res.ok) err(player, res.error);
    else info(player, "Saving your plot…");
    return undefined;
}

/** Every gen on the plot whose storage this player may take, one summary message. */
export function doClaimAll(player) {
    const slot = slotOf(plotKeyOf(player.id));
    if (!slot) return err(player, "Your plot is packed away — TP to Plot first.");
    const dim = world.getDimension(slot.dim);
    let from = 0;
    let count = 0;
    let money = 0;
    let items = false;
    let notYours = 0;
    let full = false;
    let problem;
    for (const g of gensInBox(slot.dim, slot.min, slot.max)) {
        const r = claimStorageQuiet(player, dim, g.pos);
        if (r.denied) {
            notYours++;
            continue;
        }
        if (r.error) problem ??= r.error;
        if (r.count > 0) {
            from++;
            count += r.count;
            money += r.money ?? 0;
            if (r.items) items = true;
        }
        if (storedOf(getGen(dim, g.pos)) > 0 && r.items) full = true;
    }
    const others = notYours ? ` §7(${notYours} gen(s) here are not yours to claim.)` : "";
    if (count > 0) {
        const worth = items ? "" : ` for §f${fmtMoney(money)}§a`;
        const rest = full ? " §7Some stayed in storage - your inventory is full." : "";
        return ok(player, `Claimed §f${commas(count)}§a items from §f${from}§a gen(s)${worth}.${rest}${others}${problem ? ` §c${problem}` : ""}`);
    }
    if (problem) return err(player, problem);
    return info(player, `Nothing to claim yet - the gens on your plot are empty.${others}`);
}

// ---------------------------------------------------------------------------------------------
// Abandon Plot = reset to empty (owner only). The plot is counted first, so the one confirm can
// say exactly what goes.
// ---------------------------------------------------------------------------------------------

export function startAbandon(player, arrived = false) {
    if (!arrived && onTheWay(player)) return undefined;
    const res = requestSurvey(player, (survey) => flow(player, (p) => confirmAbandon(p, survey)));
    if (!arrived && goLoad(player, res, "reset", () => startAbandon(player, true))) return undefined;
    if (!res.ok) return err(player, res.error);
    return info(player, "Counting what is on your plot…");
}

export function abandonBody(s) {
    const g = s.gens;
    const lines = [
        "§cYour plot is wiped back to an empty plot. It stays yours, in the same space.",
        "§7Lost for ever:",
        `§f- ${commas(s.blocks)} block(s)`,
        `§f- ${commas(s.containers)} container(s) and the ${commas(s.items)} item(s) in them §c(destroyed, not dropped)`,
    ];
    if (g.stored > 0) lines.push(`§f- ${commas(g.stored)} item(s) stored in its gens §7(Claim All Gens first to keep them)`);
    if (g.publicGens) lines.push(`§f- ${g.publicGens} public gen(s)`);
    lines.push(`§7Given back: §f${g.owned}§7 gen(s) return to their owners as eggs.`);
    lines.push("§7The save becomes the empty plot. There is no undo.");
    return lines.join("\n");
}

export async function confirmAbandon(player, survey) {
    if (!survey?.ok) return err(player, loadError(survey ?? {}));
    const yes = await confirm(player, "Abandon Plot?", abandonBody(survey), "Wipe it", "Cancel");
    if (!yes) return info(player, "Nothing was changed.");
    return resetNow(player);
}

// After the confirm. The count was taken with the plot loaded, so it is only far again if they
// walked off with the confirm open: the trip back re-checks everything before the wipe runs.
function resetNow(player, arrived = false) {
    if (!arrived && onTheWay(player)) return undefined;
    const res = requestReset(player, (out) => {
        if (!player.isValid) return;
        if (!out.ok) return err(player, loadError(out));
        ok(player, `Your plot was reset to empty.${out.eggs ? ` ${out.eggs} gen egg(s) went back to their owners.` : ""}`);
    });
    if (!arrived && goLoad(player, res, "reset", () => resetNow(player, true))) return undefined;
    if (!res.ok) return err(player, res.error);
    return info(player, "Wiping your plot…");
}

// ---------------------------------------------------------------------------------------------
// Delete Plot Forever (owner only): asked twice, the second time by typing the plot's name.
// ---------------------------------------------------------------------------------------------

export async function confirmDeleteForever(player) {
    const denied = ownerOnly(player);
    if (denied) return err(player, denied);
    const d = deleteSummary(player);
    if (!d.exists) return err(player, "You have no plot to delete.");
    const name = displayName(d.key, player.name);
    const g = d.gens;
    const first = await confirm(
        player,
        "Delete Plot Forever?",
        `§cThe whole build of §f${name}§c and its save are erased for ever.\n` +
            `§7Given back: §f${g.owned}§7 gen(s) return to their owners as eggs.\n` +
            (g.stored > 0 ? `§7Lost: §f${commas(g.stored)}§7 item(s) stored in them (Claim All Gens first).\n` : "") +
            "§cThere is no undo and no refund.",
        "Continue",
        "Cancel",
    );
    if (!first) return undefined;
    const typed = await modal(player, {
        title: "Really delete it?",
        fields: [{ key: "name", type: "text", label: `§cLast chance.§r Type §f${name}§r to delete it for ever.`, placeholder: name }],
    });
    if (!typed) return undefined;
    const plain = (t) => String(t ?? "").replace(/§./g, "").trim().toLowerCase();
    if (plain(typed.name) !== plain(name)) return err(player, "The name did not match - nothing was deleted.");
    return deleteNow(player);
}

// After both confirms. A far placed plot is a trip first; the owner gate and the rest are asked
// again when it has loaded, so only the owner's own plot is ever deleted.
function deleteNow(player, arrived = false) {
    if (!arrived && onTheWay(player)) return undefined;
    const res = requestDeleteForever(player, (out) => {
        if (!player.isValid) return;
        if (!out.ok) return err(player, loadError(out));
        ok(player, `The plot was deleted for ever.${out.eggs ? ` ${out.eggs} gen egg(s) went back to their owners.` : ""}`);
    });
    if (!arrived && goLoad(player, res, "delete", () => deleteNow(player, true))) return undefined;
    if (!res.ok) err(player, res.error);
    else if (res.queued) info(player, "Deleting your plot…");
    return undefined;
}

export const plotsPlayerMenu = {
    text: "Plots",
    icon: "textures/items/bed_red",
    group: "base",
    open: (player) => openPlotMenu(player),
};

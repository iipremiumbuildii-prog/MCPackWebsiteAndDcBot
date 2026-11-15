// staff/reset.js - /reset <player>: wipe a player back to a new one (the owner: "reset a player's
// stats, rank, plot, team, everything"). A screen lists every part the modules registered
// (core/reset.js), all ticked except the ones a module marks off by default; a confirm follows.
// /reset takes the game's player selector (online players only); /resetoffline <name> resets an
// offline player (anyone the staff register has seen) too: world data at once, what lives on the
// player at their next join. Owner / Admin chat rank or pack admins, like /money. Every reset is
// written to the Staff Actions log.
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { pendingReset, resetParts, resetPlayer } from "../core/reset.js";
import { confirm, err, flow, info, modal, ok } from "../core/ui.js";
import { holdsAdminRank } from "../social/chatranks.js";
import { addLog } from "./logs.js";
import { resolveName } from "./players.js";

export const canReset = holdsAdminRank;

/** The whole flow for one resolved target { id, name }: pick parts, confirm, reset, report. */
export async function openReset(actor, target) {
    const parts = resetParts();
    const res = await modal(actor, {
        title: `Reset ${target.name}`,
        submit: "Next",
        fields: parts.map((p) => ({ key: p.id, type: "toggle", label: p.label, value: p.on })),
    });
    if (!res) return undefined;
    const ids = parts.filter((p) => res[p.id]).map((p) => p.id);
    if (!ids.length) return info(actor, "Nothing was ticked - nothing was reset.");
    const labels = parts.filter((p) => ids.includes(p.id)).map((p) => p.label.replace(/ \(.*\)$/, ""));
    const body =
        `§cThis wipes §f${target.name}§c for good:§r\n§7${labels.join(", ")}.\n\n` +
        (target.online ? "" : "§7They are offline: what lives on the player is wiped when they next join.\n\n") +
        "§7It cannot be undone.";
    if (!(await confirm(actor, `Reset ${target.name}?`, body, "Reset", "Cancel"))) return info(actor, "Reset cancelled.");
    if (!holdsAdminRank(actor)) return err(actor, "You no longer have the rank for that.");
    const out = resetPlayer({ id: target.id, name: target.name }, ids);
    addLog("mod", actor.name, `reset ${target.name}: ${ids.join(", ")}${out.failed.length ? ` (failed: ${out.failed.map((f) => f.label).join(", ")})` : ""}`);
    let text = `Reset §f${target.name}§a: ${out.done.length} part${out.done.length === 1 ? "" : "s"} done.`;
    if (out.pendingParts.length) text += ` §7${out.pendingParts.length} more when they next join.`;
    ok(actor, text);
    if (out.failed.length) err(actor, `Could not reset: ${out.failed.map((f) => `${f.label} (${f.error})`).join("; ")}`);
    return out;
}

/** Checks shared by /reset and /resetoffline, then the screens for target { id, name, online }. */
function startReset(ctx, t) {
    if (pendingReset(t.id)) info(ctx.player, `§f${t.name}§7 already has a reset waiting for their next join.`);
    flow(ctx.player, (p) => openReset(p, t));
}

// /reset <player>: the game's player selector, so the name autocompletes from the online players
// (like /pay and /money). A selector only ever picks online players - /resetoffline covers the rest.
command(
    {
        name: "reset",
        description: "Owner / Admin rank: reset an online player to a new player (stats, money, rank, plots, team...)",
        visible: canReset,
        params: [{ name: "player", type: "player" }],
    },
    (ctx, players) => {
        if (!canReset(ctx.player)) return ctx.fail("Only players with the Owner or Admin rank can use /reset.");
        if (!players?.length) return ctx.fail("That player is not online.");
        if (players.length !== 1) return ctx.fail("Pick one player.");
        const target = players[0];
        if (!target.isValid) return ctx.fail("That player just left.");
        startReset(ctx, { id: target.id, name: target.name, online: true });
    },
);

// /resetoffline <name>: the same reset for a player who is not online, by name - anyone the staff
// register (staff/players.js) has seen.
command(
    {
        name: "resetoffline",
        description: "Owner / Admin rank: reset a player by name, even while they are offline",
        visible: canReset,
        params: [{ name: "name", type: "string" }],
    },
    (ctx, name) => {
        if (!canReset(ctx.player)) return ctx.fail("Only players with the Owner or Admin rank can use /resetoffline.");
        const t = resolveName(String(name ?? "").replace(/^@/, "").trim());
        if (!t.id) return ctx.fail(`Nobody called "${t.name}" has played on this server.`);
        const online = world.getAllPlayers().some((p) => p.id === t.id);
        startReset(ctx, { id: t.id, name: t.name, online });
    },
);

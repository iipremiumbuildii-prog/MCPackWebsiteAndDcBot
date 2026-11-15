// staff/index.js - moderation and staff tools: the Staff Menu (player menu for staff, admin panel
// for admins), the join gate, the lifecycle wiring and the slash commands.
//
// Who is staff: the moderator tag (setting modTag, default "sgmod") or any admin. Staff commands
// other than /staff, /sc and /report are registered at the engine's operator level (core/cmd.js),
// so a moderator who only has the tag reaches those tools through /staff and the menus.
import { system, world } from "@minecraft/server";
import { command, onCommandRun } from "../core/cmd.js";
import { every, safe } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import { flow, ok } from "../core/ui.js";
import { fmtLeft, isStaff, isVanished, parseDuration, requireStaff, STAFF_PREFIX } from "./config.js";
import { banFlow, warnFlow } from "./card.js";
import {
    controlOnJoin,
    controlOnLeave,
    controlTick,
    endSpectate,
    freezePlayer,
    isFrozen,
    isSpectating,
    reapplyStates,
    setVanish,
    startSpectate,
    unfreezePlayer,
} from "./control.js";
import { openInventory } from "./inv.js";
import { initInvseeChest, openInvseeChest } from "./invsee_chest.js";
import { addLog, initStatus, logCommand, serverStatus, statusLines } from "./logs.js";
import { openStaffMenu } from "./menu.js";
import { openRoles } from "./roles.js";
import "./reset.js"; // /reset <player>
import { protectionError, refreshOnline, resolveName, touchPlayer } from "./players.js";
import { banPlayer, expireBans, forgetKickTries, gateOnJoin, gateSweep, kickFor, maintenanceOn, REFUSED, setMaintenance, unban, warnPlayer } from "./punish.js";
import { openReportCount, openReportForm } from "./reports.js";
import { openSpectatePicker, sendStaffChat, staffChatFlow, VANISH_NOTE } from "./tools.js";

// Every command the pack runs is logged just before its handler starts (core/cmd.js hook).
onCommandRun(safe("staff.cmdlog", logCommand));

function onSpawn(ev) {
    const player = ev.player;
    // one tick later, so vanish/god land after the rank module has rewritten the name tag
    system.run(() => {
        if (player.isValid) reapplyStates(player);
    });
    if (!ev.initialSpawn) return;
    touchPlayer(player, "join");
    if (gateOnJoin(player)) return; // banned, or maintenance and not staff: on the way out
    controlOnJoin(player);
    if (!isStaff(player)) return;
    const reports = openReportCount();
    if (reports) player.sendMessage(`${STAFF_PREFIX}§e${reports}§7 open report(s) - /staff > Reports.`);
    if (maintenanceOn()) player.sendMessage(`${STAFF_PREFIX}§eMaintenance mode is ON§7 - only staff can join.`);
    if (isVanished(player)) player.sendMessage(`${STAFF_PREFIX}§7You are still vanished.`);
}

function onLeave(ev) {
    addLog("join", ev.playerName, "left");
    forgetKickTries(ev.playerId);
    controlOnLeave(ev.playerId, ev.playerName);
}

function init() {
    initStatus();
    initInvseeChest();
    world.afterEvents.playerJoin.subscribe(safe("staff.join", (ev) => addLog("join", ev.playerName, "joined")));
    world.afterEvents.playerSpawn.subscribe(safe("staff.spawn", onSpawn));
    // last location / playtime / balance while the player object still exists (read-only context)
    world.beforeEvents.playerLeave.subscribe(safe("staff.leaveSnapshot", (ev) => touchPlayer(ev.player, "leave")));
    world.afterEvents.playerLeave.subscribe(safe("staff.leave", onLeave));
    every(100, "staff.gate", gateSweep);
    every(40, "staff.control", controlTick);
    every(1200, "staff.expire", expireBans);
    // Joins and leaves update the register at once; this only keeps playtime/location of long
    // sessions fresh, and the register is one document, so not too often.
    every(3600, "staff.register", refreshOnline);
}

registerModule({
    id: "staff",
    init,
    // menus.js lists player-menu entries for everyone, so the staff entry's text says who it is
    // for and open() refuses anyone who is not staff.
    playerMenu: [
        {
            text: "Report a Player\n§8flag a problem to staff",
            icon: "textures/ui/book_edit_default",
            group: "server",
            open: (player) => openReportForm(player, undefined),
        },
        {
            text: "§c§lStaff§r §8(staff only)",
            icon: "textures/ui/permissions_op_crown",
            group: "server",
            visible: (player) => isStaff(player), // menus.js hides it from everyone else
            open: (player, back) => openStaffMenu(player, back),
        },
    ],
    adminMenu: [
        { id: "staff", text: "Moderation\n§8bans, reports, logs", icon: "textures/ui/hammer_l", open: (player, back) => openStaffMenu(player, back) },
        { id: "staff.roles", text: "Staff Roles\n§8admin, mod, builder", icon: "textures/ui/permissions_op_crown", open: (player, back) => openRoles(player, back) },
    ],
});

// ---------------------------------------------------------------------------------------------
// Commands for everyone (staff checked inside)
// ---------------------------------------------------------------------------------------------

command({ name: "staff", description: "Open the Staff Menu (staff only)" }, (ctx) => {
    if (requireStaff(ctx.player)) flow(ctx.player, (p) => openStaffMenu(p, undefined));
});

command(
    { name: "report", description: "Report a player to the staff", params: [{ name: "player", type: "player", optional: true }] },
    (ctx, targets) => flow(ctx.player, (p) => openReportForm(p, targets?.[0])),
);

command(
    {
        name: "sc",
        description: 'Staff chat: /sc "message" (quote it), or /sc alone for a text box',
        params: [{ name: "message", type: "string", optional: true }],
    },
    (ctx, message) => {
        if (!requireStaff(ctx.player)) return;
        if (message) sendStaffChat(ctx.player, message);
        else flow(ctx.player, (p) => staffChatFlow(p, undefined));
    },
);

// ---------------------------------------------------------------------------------------------
// Operator / admin commands
// ---------------------------------------------------------------------------------------------

// The console (server or command block) has no player; it acts as "Server".
function actorName(ctx) {
    return ctx.player?.name ?? "Server";
}

function refusedFor(ctx, target) {
    const why = protectionError(ctx.player, target);
    if (why) ctx.fail(why);
    return !!why;
}

command(
    {
        name: "ban",
        description: "Ban by name, online or offline: /ban <name> [1h|1d|7d|30d|perm|3d12h] [reason]",
        permission: "admin",
        console: true,
        params: [
            { name: "name", type: "string" },
            { name: "length", type: "string", optional: true },
            { name: "reason", type: "string", optional: true },
        ],
    },
    (ctx, name, length, reason) => {
        const t = resolveName(name);
        if (refusedFor(ctx, t)) return;
        if (!length) {
            if (!ctx.player) return ctx.fail("Give a length, e.g. /ban Steve 1d griefing");
            return flow(ctx.player, (p) => banFlow(p, t, () => undefined));
        }
        const seconds = parseDuration(length);
        if (!Number.isFinite(seconds)) return ctx.fail(`"${length}" is not a length. Try 1h, 1d, 7d, 30d, perm or 3d12h.`);
        const { rec, kicked } = banPlayer(t, { seconds, reason: reason || "Banned by staff", byName: actorName(ctx) });
        const note = t.known ? "" : " (nobody with that name has joined yet - the ban waits for them)";
        const kick = kicked === false ? ` ${REFUSED}` : "";
        if (ctx.player) ok(ctx.player, `${t.name} is banned (${fmtLeft(rec.until)})${note}.${kick}`);
        else console.warn(`[SkyGen] /ban: ${t.name} banned by the console (${fmtLeft(rec.until)})${note}`);
    },
);

command(
    { name: "unban", description: "Lift a ban: /unban <name>", permission: "admin", console: true, params: [{ name: "name", type: "string" }] },
    (ctx, name) => {
        const rec = unban(name, actorName(ctx));
        if (!rec) return ctx.fail(`Nobody called "${name}" is banned.`);
        if (ctx.player) ok(ctx.player, `${rec.n} is no longer banned.`);
        return undefined;
    },
);

command(
    {
        name: "kickplayer", // (/kick is the game's own)
        description: "Kick an online player with a reason",
        permission: "admin",
        console: true,
        params: [
            { name: "player", type: "player" },
            { name: "reason", type: "string", optional: true },
        ],
    },
    (ctx, targets, reason) => {
        for (const target of targets ?? []) {
            if (refusedFor(ctx, target)) continue;
            if (kickFor(target, reason || "Kicked by staff", actorName(ctx))) ctx.reply(`Kicked ${target.name}.`);
            else ctx.fail(`${target.name}: ${REFUSED}`);
        }
    },
);

command(
    {
        name: "warn",
        description: "Warn a player (no reason = open the warn form)",
        permission: "admin",
        params: [
            { name: "player", type: "player" },
            { name: "reason", type: "string", optional: true },
        ],
    },
    (ctx, targets, reason) => {
        const target = targets?.[0];
        if (!target || refusedFor(ctx, target)) return;
        if (!reason) return flow(ctx.player, (p) => warnFlow(p, { id: target.id, name: target.name }, () => undefined));
        const out = warnPlayer({ id: target.id, name: target.name }, reason, ctx.player.name);
        ctx.reply(`${target.name} warned - ${out.count} warning(s).${out.ban ? " That reached the limit: banned automatically." : ""}`);
        return undefined;
    },
);

command(
    { name: "freeze", description: "Freeze or unfreeze a player", permission: "admin", params: [{ name: "player", type: "player" }] },
    (ctx, targets) => {
        const target = targets?.[0];
        if (!target) return;
        if (isFrozen(target.id)) {
            unfreezePlayer(target.id, ctx.player.name);
            return ctx.reply(`${target.name} is unfrozen.`);
        }
        if (refusedFor(ctx, target)) return;
        freezePlayer(target, ctx.player);
        ctx.reply(`${target.name} is frozen. They are released automatically if you leave.`);
    },
);

command({ name: "vanish", description: "Vanish or reappear", permission: "admin" }, (ctx) => {
    const on = !isVanished(ctx.player);
    setVanish(ctx.player, on);
    if (on) ok(ctx.player, `You are vanished. ${VANISH_NOTE}`);
    else ok(ctx.player, "You are visible again.");
});

// A real chest screen in front of the admin (staff/invsee_chest.js); "list" = the form grid with take /
// copy / clear (staff/inv.js). Also Staff > Online Players > a player > Inventory.
command(
    {
        name: "invsee",
        description: "Open a player's inventory as a chest (take and put items); add list for the list view",
        permission: "admin",
        params: [
            { name: "player", type: "player" },
            { name: "view", type: "enum", values: ["chest", "list"], optional: true },
        ],
    },
    (ctx, targets, view) => {
        const target = targets?.[0];
        if (!target) return ctx.fail("No online player by that name.");
        const t = { id: target.id, name: target.name };
        if (view === "list") return flow(ctx.player, (p) => openInventory(p, t, undefined));
        const why = openInvseeChest(ctx.player, t);
        return why ? ctx.fail(why) : undefined;
    },
);

command(
    {
        name: "spectate",
        description: "Spectate a player; /spectate alone puts you back",
        permission: "admin",
        params: [{ name: "player", type: "player", optional: true }],
    },
    (ctx, targets) => {
        const target = targets?.[0];
        if (!target) {
            if (isSpectating(ctx.player)) {
                endSpectate(ctx.player);
                return ok(ctx.player, "You are back where you started.");
            }
            return flow(ctx.player, (p) => openSpectatePicker(p, undefined));
        }
        if (target.id === ctx.player.id) return ctx.fail("You cannot spectate yourself.");
        startSpectate(ctx.player, target);
        return ok(ctx.player, `Spectating ${target.name}. /spectate on its own puts you back.`);
    },
);

command(
    {
        name: "maintenance",
        description: "Maintenance mode on/off (only staff can join)",
        permission: "admin",
        console: true,
        params: [{ name: "state", type: "enum", values: ["on", "off"] }],
    },
    (ctx, state) => {
        const on = state === "on";
        if (on === maintenanceOn()) return ctx.reply(`Maintenance is already ${state}.`);
        const kicked = setMaintenance(on, actorName(ctx));
        return ctx.reply(on ? `Maintenance is on (${kicked} player(s) kicked).` : "Maintenance is off.");
    },
);

command({ name: "tps", description: "Server status: TPS, players, entities, uptime", permission: "admin" }, (ctx) => {
    ctx.player.sendMessage(`${STAFF_PREFIX}§lServer status§r\n${statusLines(serverStatus()).join("\n")}`);
});

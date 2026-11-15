// world/commands.js — every slash command this module registers. Domain logic lives in the
// sibling files; this file only validates arguments and reports the result.
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { flow } from "../core/ui.js";
import { vecStr } from "../core/util.js";
// we/selection.js is another builder's module; code against its documented contract until it lands.
import { getSelection } from "../we/selection.js";
import { deleteKit, claimKit, openKitsPlayerMenu, runKitCreate } from "./kits.js";
import { openFloating } from "./floating_menu.js";
import { OBJ, SOURCES } from "./floating_render.js";
import { createHologram, createLeaderboard, deleteHologram, editHologram, listHolograms, moveHologram } from "./holograms.js";
import {
    ALL_FLAGS,
    addOwner,
    createRegion,
    deleteRegion,
    getRegion,
    listRegions,
    MESSAGE_FLAGS,
    redefineRegion,
    regionAt,
    removeOwner,
    setFlag,
    setGlobalBuild,
    setPriority,
} from "./regions.js";
import { deleteWarp, getSpawn, getWarp, openWarpsPlayerMenu, requestTeleport, setSpawn, setWarp } from "./warps.js";
import { landingSpot } from "./zones.js";
import { openZones } from "./zones_menu.js";

// ---------------------------------------------------------------------------------------------
// /zones - the friendly front end (admin panel > Protected Zones). /rg below is the same regions
// from the other end: every flag, priorities, and no forms.
// ---------------------------------------------------------------------------------------------

command({ name: "zones", description: "Open the Protected Zones menu", permission: "admin" }, (ctx) =>
    flow(ctx.player, (p) => openZones(p)),
);

// ---------------------------------------------------------------------------------------------
// /rg - the region manager command. One command, an action enum, and up to three free strings
// (the custom-command API has no sub-command literals), validated per action below.
// ---------------------------------------------------------------------------------------------

const RG_ACTIONS = ["create", "delete", "redefine", "list", "info", "flag", "priority", "addowner", "removeowner", "tp", "global"];

const RG_USAGE = {
    create: "/rg create <name>  (from your WorldEdit selection)",
    delete: "/rg delete <name>",
    redefine: "/rg redefine <name>  (from your WorldEdit selection)",
    list: "/rg list",
    info: "/rg info [name]  (omit name to use your position)",
    flag: "/rg flag <name> <flag> [true|false|clear|text]",
    priority: "/rg priority <name> <number>",
    addowner: "/rg addowner <name> <player>",
    removeowner: "/rg removeowner <name> <player>",
    tp: "/rg tp <name>",
    global: "/rg global <true|false>",
};

command(
    {
        name: "rg",
        description: "Manage protection regions",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: RG_ACTIONS },
            { name: "name", type: "string", optional: true },
            { name: "arg1", type: "string", optional: true },
            { name: "arg2", type: "string", optional: true },
        ],
    },
    (ctx, action, name, arg1, arg2) => runRegionCommand(ctx, action, name, arg1, arg2),
);

function runRegionCommand(ctx, action, name, arg1, arg2) {
    const { player, reply, fail } = ctx;
    const usage = () => fail(`Usage: ${RG_USAGE[action]}`);
    switch (action) {
        case "list": {
            const regions = listRegions(player.dimension.id);
            return reply(regions.length ? regions.map((r) => `§f${r.name} §7(priority ${r.priority})`).join("\n") : "No regions in this dimension.");
        }
        case "create": {
            if (!name) return usage();
            const sel = getSelection(player);
            if (!sel) return fail("Make a WorldEdit selection first.");
            const res = createRegion(name, sel.dimension, sel.min, sel.max);
            return res.ok ? reply(`Region "${name}" created.`) : fail(res.error);
        }
        case "redefine": {
            if (!name) return usage();
            const sel = getSelection(player);
            if (!sel) return fail("Make a WorldEdit selection first.");
            const res = redefineRegion(name, sel.dimension, sel.min, sel.max);
            return res.ok ? reply(`Region "${name}" redefined.`) : fail(res.error);
        }
        case "delete":
            if (!name) return usage();
            return deleteRegion(name) ? reply(`Region "${name}" deleted.`) : fail(`No region named "${name}".`);
        case "info": {
            const region = name ? getRegion(name) : regionAt(player.dimension, player.location);
            if (!region) return fail(name ? `No region named "${name}".` : "You are not standing in a region.");
            const flags = ALL_FLAGS.filter((f) => region.flags[f] !== undefined).map((f) => `${f}=${region.flags[f]}`).join(", ") || "none set";
            return reply(
                `${region.name} §7in ${region.dim}\n§7${vecStr(region.min)} to ${vecStr(region.max)}\n` +
                    `§7Priority ${region.priority}, owners: ${region.ownerNames.join(", ") || "none"}\n§7Flags: ${flags}`,
            );
        }
        case "flag": {
            if (!name || !arg1) return usage();
            if (!ALL_FLAGS.includes(arg1)) return fail(`Unknown flag. Options: ${ALL_FLAGS.join(", ")}`);
            let value = arg2;
            if (!MESSAGE_FLAGS.includes(arg1)) {
                if (value === undefined || value === "clear") value = undefined;
                else if (value === "true") value = true;
                else if (value === "false") value = false;
                else return fail(`"${arg1}" needs true, false, or clear.`);
            } else if (value === "clear") value = undefined;
            const res = setFlag(name, arg1, value);
            return res.ok ? reply(`${name}: ${arg1} = ${value === undefined ? "unset" : value}`) : fail(res.error);
        }
        case "priority": {
            const n = Number(arg1);
            if (!name || !Number.isFinite(n)) return usage();
            const res = setPriority(name, n);
            return res.ok ? reply(`${name}: priority = ${n}`) : fail(res.error);
        }
        case "addowner":
        case "removeowner": {
            if (!name || !arg1) return usage();
            const target = world.getAllPlayers().find((p) => p.name.toLowerCase() === arg1.toLowerCase());
            if (!target) return fail(`Player "${arg1}" is not online.`);
            const res = action === "addowner" ? addOwner(name, target.id, target.name) : removeOwner(name, target.id);
            return res.ok ? reply(`${name}: owners now ${res.region.ownerNames.join(", ") || "none"}`) : fail(res.error);
        }
        case "tp": {
            if (!name) return usage();
            const region = getRegion(name);
            if (!region) return fail(`No region named "${name}".`);
            // region.max.y is the build limit for any sky-to-void region, which used to drop the
            // admin from 319 with no warning. landingSpot() aims at the surface instead.
            const dimension = world.getDimension(region.dim);
            player.teleport(landingSpot(dimension, region), { dimension });
            return reply(`Teleported to "${name}".`);
        }
        case "global":
            if (name !== "true" && name !== "false") return usage();
            setGlobalBuild(name === "true");
            return reply(`Outside-region building is now ${name === "true" ? "allowed" : "blocked"}.`);
        default:
            return fail("Unknown action.");
    }
}

// ---------------------------------------------------------------------------------------------
// Spawn / warps / homes
// ---------------------------------------------------------------------------------------------

command({ name: "setspawn", description: "Set the server spawn point to your position", permission: "admin" }, (ctx) => {
    setSpawn(ctx.player.dimension.id, ctx.player.location, ctx.player.getRotation());
    ctx.reply("Spawn set.");
});

command(
    { name: "setwarp", description: "Save a warp at your position", permission: "admin", params: [{ name: "name", type: "string" }] },
    (ctx, name) => {
        setWarp(name, ctx.player.dimension.id, ctx.player.location, ctx.player.getRotation());
        ctx.reply(`Warp "${name}" saved.`);
    },
);

command(
    { name: "delwarp", description: "Delete a warp", permission: "admin", params: [{ name: "name", type: "string" }] },
    (ctx, name) => (deleteWarp(name) ? ctx.reply(`Warp "${name}" deleted.`) : ctx.fail(`No warp named "${name}".`)),
);

command({ name: "spawn", description: "Teleport to spawn" }, (ctx) => {
    const spawn = getSpawn();
    if (!spawn) return ctx.fail("Spawn has not been set yet.");
    requestTeleport(ctx.player, spawn, "spawn");
});

command(
    { name: "warp", description: "Teleport to a warp, or list them", params: [{ name: "name", type: "string", optional: true }] },
    (ctx, name) => {
        if (!name) return flow(ctx.player, (p) => openWarpsPlayerMenu(p));
        const warp = getWarp(name);
        if (!warp) return ctx.fail(`No warp named "${name}".`);
        requestTeleport(ctx.player, warp, name);
    },
);

// ---------------------------------------------------------------------------------------------
// Kits
// ---------------------------------------------------------------------------------------------

command(
    {
        name: "kitcreate",
        description: "Save your inventory and armour as a new kit",
        permission: "admin",
        params: [{ name: "name", type: "string" }],
    },
    (ctx, name) =>
        flow(ctx.player, async (player) => {
            const result = await runKitCreate(player, name);
            result.ok ? ctx.reply(`Kit "${name}" created.`) : ctx.fail(result.error);
        }),
);

command(
    { name: "kitdelete", description: "Delete a kit", permission: "admin", params: [{ name: "name", type: "string" }] },
    (ctx, name) => (deleteKit(name) ? ctx.reply(`Kit "${name}" deleted.`) : ctx.fail(`No kit named "${name}".`)),
);

command(
    { name: "kit", description: "Claim a kit, or list them", params: [{ name: "name", type: "string", optional: true }] },
    (ctx, name) => {
        if (!name) return flow(ctx.player, (p) => openKitsPlayerMenu(p));
        const res = claimKit(ctx.player, name);
        res.ok ? ctx.reply(`You received the "${name}" kit!`) : ctx.fail(res.error);
    },
);

// ---------------------------------------------------------------------------------------------
// Floating text & leaderboards. /floating is the creator (every option, no typing); /holo and
// /leaderboard are the first system's shortcuts, kept working. A display can be named by its id
// or by its name (when only one display has that name).
// ---------------------------------------------------------------------------------------------

command({ name: "floating", description: "Open the Floating Text & Leaderboards creator", permission: "admin" }, (ctx) =>
    flow(ctx.player, (p) => openFloating(p)),
);

const HOLO_ACTIONS = ["create", "delete", "list", "move", "edit"];

command(
    {
        name: "holo",
        description: "Floating text shortcuts (the full editor is /floating)",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: HOLO_ACTIONS },
            { name: "id", type: "string", optional: true },
            { name: "text", type: "string", optional: true },
        ],
    },
    (ctx, action, id, text) => {
        const { player, reply, fail } = ctx;
        const literalText = text?.replace(/\\n/g, "\n");
        switch (action) {
            case "list": {
                const list = listHolograms();
                return reply(list.length ? list.map((d) => (d.name === d.id ? d.id : `${d.id} §8(${d.name})§7`)).join(", ") : "No floating displays.");
            }
            case "create": {
                if (!id || !literalText) return fail('Usage: /holo create <id> "<text>"  (\\n = new line; /floating has the full editor)');
                const res = createHologram(id, player.dimension.id, player.location, literalText);
                return res.ok ? reply(`Floating text "${id}" created.`) : fail(res.error);
            }
            case "delete":
                if (!id) return fail("Usage: /holo delete <id or name>");
                return deleteHologram(id) ? reply(`"${id}" deleted.`) : fail(`No display "${id}".`);
            case "move": {
                if (!id) return fail("Usage: /holo move <id or name>  (moves it to where you stand)");
                const res = moveHologram(id, player.dimension.id, player.location);
                return res.ok ? reply(`"${id}" moved.`) : fail(res.error);
            }
            case "edit": {
                if (!id || !literalText) return fail('Usage: /holo edit <id or name> "<text>"');
                const res = editHologram(id, literalText);
                return res.ok ? reply(`"${id}" updated.`) : fail(res.error);
            }
            default:
                return fail("Unknown action.");
        }
    },
);

// Enum words are typed in lower case; they map onto the board keys.
const LEADERBOARD_KEYS = Object.fromEntries(SOURCES.map((s) => [s.id.toLowerCase(), s.id]));

command(
    {
        name: "leaderboard",
        description: "Create a floating leaderboard where you stand",
        permission: "admin",
        params: [
            { name: "stat", type: "enum", values: [...Object.keys(LEADERBOARD_KEYS), "objective"] },
            { name: "count", type: "int", optional: true },
            { name: "objective", type: "string", optional: true },
        ],
    },
    (ctx, stat, count = 10, objective) => {
        if (stat === "objective" && !objective) return ctx.fail("Usage: /leaderboard objective <count> <objective name>");
        const key = stat === "objective" ? OBJ + objective : LEADERBOARD_KEYS[stat];
        const res = createLeaderboard(key, ctx.player.dimension.id, ctx.player.location, count);
        if (!res.ok) return ctx.fail(res.error);
        if (stat === "objective" && !world.scoreboard.getObjective(objective)) {
            ctx.reply(`There is no objective "${objective}" yet - the board says so until it exists.`);
        }
        ctx.reply(`Leaderboard "${res.def.name}" created (${res.def.board.count} rows). Edit it in /floating.`);
    },
);

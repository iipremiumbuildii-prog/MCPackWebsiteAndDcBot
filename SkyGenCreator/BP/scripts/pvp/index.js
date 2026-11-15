// pvp/index.js — duels and bounties. main.js imports this for side effects; it declares the
// module's commands and wires it into the shared registry.
//
// A custom command has no sub-command literals and a player selector cannot share the first slot
// with an enum (see SPEC.md), so "duel" is three commands: the challenge itself plus duelaccept /
// dueldeny. Every one of them has a GUI path as well - most players are on a phone.
import { world } from "@minecraft/server";
import { command, usageOf } from "../core/cmd.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { flow } from "../core/ui.js";
import { pvpAdminMenu } from "./admin.js";
import { createArena, deleteArena, describeArena, getArena, listArenas, setArenaPoint } from "./arenas.js";
import { bountiesPlayerMenu, bountyHud, openBountiesMenu, placeBounty } from "./bounties.js";
import { duelsPlayerMenu, openDuelsMenu } from "./duelmenu.js";
import { acceptDuel, challenge, denyDuel } from "./duels.js";

// ---------------------------------------------------------------------------------------------
// Duels
// ---------------------------------------------------------------------------------------------

command(
    {
        name: "duel",
        description: "Challenge a player to a 1v1 duel, optionally for a wager",
        params: [
            { name: "player", type: "player" },
            { name: "wager", type: "string", optional: true },
        ],
    },
    (ctx, players, wager) => {
        const target = players?.[0];
        if (!target) return ctx.fail("That player is not online.");
        return challenge(ctx.player, target, wager);
    },
);

command({ name: "duelaccept", description: "Accept the duel request you were sent" }, (ctx) => acceptDuel(ctx.player));
command({ name: "dueldeny", description: "Deny the duel request you were sent" }, (ctx) => denyDuel(ctx.player));

command({ name: "duels", description: "Open the duels menu" }, (ctx) => flow(ctx.player, (p) => openDuelsMenu(p, undefined)));

const ARENA_ACTIONS = ["create", "delete", "list", "pos1", "pos2", "tp"];
const ARENA_USAGE = {
    create: "/duelarena create <name>",
    delete: "/duelarena delete <name>",
    list: "/duelarena list",
    pos1: "/duelarena pos1 <name>   (stand where fighter 1 should appear)",
    pos2: "/duelarena pos2 <name>   (stand where fighter 2 should appear)",
    tp: "/duelarena tp <name>",
};

command(
    {
        name: "duelarena",
        description: "Create and edit duel arenas",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: ARENA_ACTIONS },
            { name: "name", type: "string", optional: true },
        ],
    },
    (ctx, action, name) => runArenaCommand(ctx, action, name),
);

function runArenaCommand(ctx, action, name) {
    const { player, reply, fail } = ctx;
    const need = () => fail(`Usage: ${ARENA_USAGE[action] ?? usageOf("duelarena")}`);
    switch (action) {
        case "list": {
            const arenas = listArenas();
            return reply(arenas.length ? arenas.map((a) => `§f${a.name} §8- §7${describeArena(a)}`).join("\n") : "No duel arenas yet.");
        }
        case "create": {
            if (!name) return need();
            const res = createArena(name, player.dimension.id);
            return res.ok ? reply(`Arena "${name}" created. Now set both spawn points with /duelarena pos1 ${name}.`) : fail(res.error);
        }
        case "delete":
            if (!name) return need();
            return deleteArena(name) ? reply(`Arena "${name}" deleted.`) : fail(`No arena named "${name}".`);
        case "pos1":
        case "pos2": {
            if (!name) return need();
            const res = setArenaPoint(name, action === "pos1" ? "a" : "b", player);
            return res.ok ? reply(`${action} set for "${res.arena.name}".`) : fail(res.error);
        }
        case "tp": {
            if (!name) return need();
            const arena = getArena(name);
            if (!arena) return fail(`No arena named "${name}".`);
            if (!arena.a) return fail(`Arena "${arena.name}" has no spawn 1 yet.`);
            player.teleport(arena.a, { dimension: world.getDimension(arena.dim) });
            return reply(`Teleported to "${arena.name}".`);
        }
        default:
            return need();
    }
}

// ---------------------------------------------------------------------------------------------
// Bounties
// ---------------------------------------------------------------------------------------------

command(
    {
        name: "bounty",
        description: "Put money on another player's head",
        params: [
            { name: "player", type: "player" },
            { name: "amount", type: "string" },
        ],
    },
    (ctx, players, amount) => {
        const target = players?.[0];
        if (!target) return ctx.fail("That player is not online.");
        return placeBounty(ctx.player, target, amount);
    },
);

command({ name: "bounties", description: "List every bounty" }, (ctx) => flow(ctx.player, (p) => openBountiesMenu(p, undefined)));

registerModule({
    id: "pvp",
    init() {
        // Nothing to warm up: both Stores are lazy and every piece of wiring is event-driven.
    },
    adminMenu: pvpAdminMenu,
    playerMenu: [duelsPlayerMenu, bountiesPlayerMenu],
    hud: bountyHud,
});

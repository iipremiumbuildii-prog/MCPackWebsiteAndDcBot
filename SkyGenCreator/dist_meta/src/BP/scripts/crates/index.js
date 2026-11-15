// crates/ - Crates & Keys. Any number of crates, each with weighted rewards (core/rewards.js),
// physical keys (an item with a hidden lore line, crates/keys.js) and virtual keys (a per-player
// count), keys bought with money, crates opened with codes, crate blocks picked by looking at them,
// a floating label over each, a 2-second roll on the action bar AND on the crate's label,
// sneak-to-open-10, server announcements for rare wins, "coming soon" crates, and a "key" reward
// type so quests, redeem codes and daily rewards can hand keys out through giveReward().
//
//   store.js        crates, crate blocks, virtual keys, undelivered wins
//   keys.js         key items, the held-key re-check, the "key" reward type
//   open.js         rolling, pending wins, multi-open, broadcasts
//   spin.js         how a roll looks: action bar, the crate's label, sounds, particles
//   blocks.js       using / hitting / breaking / exploding crate blocks, key placement guard
//   labels.js       the floating label over each crate block, and the spin lines under it
//   player.js       the crate form (rewards + chances, virtual keys, buy, code), player menu
//   buy.js          buying keys with money
//   codes.js        crate codes: storage, generation, the brute-force brake, spending one
//   redeem.js       the player's code text box
//   admin.js        Admin > Crates
//   admin_codes.js  Admin > Crates > <crate> > Codes
//   presets*.js     the preset crate set (data, EV maths, install) - Add Preset Crates
//   dust_reward.js  the "classdust" reward type (dust of the winner's own class)
//   keyshop.js      the Key Shop: buy any amount of keys (1-64) as items
import { world } from "@minecraft/server";
import { command, usageOf } from "../core/cmd.js";
import { safe } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { isAdmin } from "../core/perm.js";
import { flow, info, menu, PREFIX } from "../core/ui.js";
import { commas } from "../core/util.js";
import { openCratesAdmin } from "./admin.js";
import "./blocks.js";
import "./dust_reward.js"; // registers the "classdust" reward type the presets use
import { describeKeys, grantKeys, MAX_GIVE } from "./keys.js";
import { startLabels } from "./labels.js";
import { deliverPending } from "./open.js";
import { openCratesPlayerMenu } from "./player.js";
import { scheduleAutoInstall } from "./presets.js";
import { enterCode } from "./redeem.js";
import { acceptsCodes, displayName, findCrate, getVirtualKeys, listCrates } from "./store.js";

world.afterEvents.playerSpawn.subscribe(
    safe("crates.pending", (ev) => {
        if (ev.initialSpawn) deliverPending(ev.player);
    }),
);

registerModule({
    id: "crates",
    init() {
        startLabels();
        scheduleAutoInstall(); // the preset crates, once per world, only on a world with no crates
        // A script reload during a roll leaves that win pending: hand it over now.
        for (const player of world.getAllPlayers()) deliverPending(player);
    },
    adminMenu: { text: "Crates", icon: "textures/blocks/chest_front", open: openCratesAdmin },
    playerMenu: { text: "Crates", icon: "textures/blocks/chest_front", group: "economy", open: openCratesPlayerMenu },
});

// One command, an action first (SPEC: no sub-command literals). Anyone may run it; "admin" (and a
// bare /crate from an admin) is re-checked here.
command(
    {
        name: "crate",
        description: "Crates: see them, redeem a crate code, or (admins) set them up",
        params: [
            { name: "action", type: "enum", values: ["menu", "redeem", "admin"], optional: true },
            { name: "crate", type: "string", optional: true },
        ],
    },
    (ctx, action, crateName) => {
        const player = ctx.player;
        if (action === "redeem") {
            redeemCommand(ctx, crateName);
            return;
        }
        if (action === "admin" || (action === undefined && isAdmin(player))) {
            if (!isAdmin(player)) {
                ctx.fail("Only admins can set up crates.");
                return;
            }
            flow(player, (p) => openCratesAdmin(p));
            return;
        }
        flow(player, (p) => openCratesPlayerMenu(p));
    },
);

function redeemCommand(ctx, crateName) {
    const player = ctx.player;
    const withCodes = listCrates().filter((c) => acceptsCodes(c) && !c.comingSoon);
    if (crateName !== undefined) {
        const crate = findCrate(crateName);
        if (!crate) {
            ctx.fail(`No crate called "${crateName}". Crates that take codes: ${withCodes.map((c) => c.id).join(", ") || "none"}.`);
            return;
        }
        flow(player, (p) => enterCode(p, crate.id)); // no block: the spin plays on the action bar
        return;
    }
    if (!withCodes.length) {
        ctx.fail("No crate takes codes right now.");
        return;
    }
    if (withCodes.length === 1) {
        flow(player, (p) => enterCode(p, withCodes[0].id));
        return;
    }
    flow(player, (p) =>
        menu(p, {
            title: "Redeem a crate code",
            body: "§7Which crate is your code for?",
            buttons: withCodes.map((c) => ({ text: displayName(c), run: () => enterCode(p, c.id) })),
        }),
    );
}

// console: true so command blocks and the server can hand out keys (core/cmd.js refuses NPC and
// entity origins for admin commands).
command(
    {
        name: "givekey",
        description: "Give crate keys to a player (command blocks too)",
        permission: "admin",
        console: true,
        params: [
            { name: "crate", type: "string" },
            { name: "amount", type: "int" },
            { name: "player", type: "player", optional: true },
            { name: "virtual", type: "bool", optional: true },
        ],
    },
    (ctx, crateName, amount, targets, virtual) => {
        const crate = findCrate(crateName);
        if (!crate) {
            const ids = listCrates().map((c) => c.id).join(", ") || "none yet";
            ctx.fail(`No crate called "${crateName}". Crates: ${ids}.`);
            return;
        }
        const n = Math.floor(Number(amount));
        if (!(n >= 1 && n <= MAX_GIVE)) {
            ctx.fail(`The amount must be 1 to ${MAX_GIVE}.`);
            return;
        }
        // A selector that matched nobody is an empty list - never fall back to the sender then.
        const list = targets !== undefined ? targets.filter((p) => p.isValid) : ctx.player ? [ctx.player] : [];
        if (!list.length) {
            ctx.fail(targets !== undefined ? "No player matched." : `Name the player: ${usageOf("givekey")}`);
            return;
        }
        const isVirtual = virtual === true;
        const what = describeKeys(crate, n, isVirtual);
        for (const target of list) {
            grantKeys(target, crate, n, isVirtual);
            info(target, `You received ${what}§7.`);
        }
        ctx.reply(`Gave ${what}§7 to ${list.map((p) => p.name).join(", ")}.`);
    },
);

command({ name: "keys", description: "See your virtual crate keys" }, (ctx) => {
    const player = ctx.player;
    const all = getVirtualKeys(player);
    const lines = listCrates()
        .filter((c) => all[c.id] > 0)
        .map((c) => `§8- ${displayName(c)}§7: §f${commas(all[c.id])}`);
    if (!lines.length) {
        info(player, "You have no virtual crate keys. Keys you hold as items are in your inventory.");
        return;
    }
    player.sendMessage(`${PREFIX}§7Your virtual crate keys (open them at the crate):\n${lines.join("\n")}`);
});

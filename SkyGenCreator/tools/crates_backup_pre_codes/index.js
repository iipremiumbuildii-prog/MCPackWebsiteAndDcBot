// crates/ - Crates & Keys. Any number of crates, each with weighted rewards (core/rewards.js),
// physical keys (an item with a hidden lore line, crates/keys.js) and virtual keys (a per-player
// count), crate blocks picked by looking at them, a floating label over each, a 2-second roll on the
// action bar, sneak-to-open-10, server announcements for rare wins, and a "key" reward type so
// quests, redeem codes and daily rewards can hand keys out through giveReward().
//
//   store.js   crates, crate blocks, virtual keys, undelivered wins
//   keys.js    key items, the held-key re-check, the "key" reward type
//   open.js    rolling, the roll animation, multi-open, broadcasts
//   blocks.js  using / breaking / exploding crate blocks, key placement guard
//   labels.js  the floating label over each crate block
//   player.js  the crate form (rewards + chances, virtual keys, how to get keys), player menu
//   admin.js   Admin > Crates
import { world } from "@minecraft/server";
import { command, usageOf } from "../core/cmd.js";
import { safe } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import { flow, info, PREFIX } from "../core/ui.js";
import { commas } from "../core/util.js";
import { openCratesAdmin } from "./admin.js";
import "./blocks.js";
import { describeKeys, grantKeys, MAX_GIVE } from "./keys.js";
import { startLabels } from "./labels.js";
import { deliverPending } from "./open.js";
import { openCratesPlayerMenu } from "./player.js";
import { displayName, findCrate, getVirtualKeys, listCrates } from "./store.js";

world.afterEvents.playerSpawn.subscribe(
    safe("crates.pending", (ev) => {
        if (ev.initialSpawn) deliverPending(ev.player);
    }),
);

registerModule({
    id: "crates",
    init() {
        startLabels();
        // A script reload during a roll leaves that win pending: hand it over now.
        for (const player of world.getAllPlayers()) deliverPending(player);
    },
    adminMenu: { text: "Crates", icon: "textures/ui/chest_icon", open: openCratesAdmin },
    playerMenu: { text: "Crates", icon: "textures/ui/chest_icon", group: "economy", open: openCratesPlayerMenu },
});

command({ name: "crate", description: "Set up crates, their rewards and keys", permission: "admin" }, (ctx) => {
    flow(ctx.player, (p) => openCratesAdmin(p));
});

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

// echest/ - Ender Chest Slots: players start with 3 usable ender chest slots and buy the rest one at a
// time, each dearer than the last (the owner: "you start with 3 echest slots and you have to buy more").
// Locked slots hold a red lock item (sg:locked_slot); clicking one offers the next slot.
//
//   ids.js     LOCK_ITEM, SLOTS (a leaf: the anti-cheat item check reads it)
//   config.js  settings, each player's count (dynamic property), the price ladder
//   slots.js   lock items in and out of the ender chest - never overwrites or deletes a player's item
//   buy.js     the only place money is taken, re-validated at confirm
//   screens.js /echest + Menu > Gens & Shop > Ender Chest Slots, the chest-grid buy confirm
//   click.js   a click on a lock item -> close the chest -> confirm
//   admin.js   Admin > Players & Staff > Ender Chest Slots    reset.js  the /reset part
//   reward.js  the "echestslots" reward type (extra slots from store packages, crates, codes)
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every, safe } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import { flow } from "../core/ui.js";
import { openEchestAdmin } from "./admin.js";
import { startClicks } from "./click.js";
import { echestCfg } from "./config.js";
import "./reset.js"; // the /reset part of this module (core/reset.js)
import "./reward.js"; // registers the "echestslots" reward type (core/rewards.js)
import { openEchest } from "./screens.js";
import { removeDropped, stripCarried, syncPlayer } from "./slots.js";

export const SWEEP_EVERY = 20; // ticks between sweep steps
export const SWEEP_ROUNDS = 5; // each player's chest is checked once every 5 steps (5 s)
const DROPS_EVERY = 200; // dropped lock items the spawn event missed: every 10 s

let round = 0;

/** One sweep step: a fifth of the online players get their chest synced and lock items taken off them. */
export function sweepStep() {
    const cfg = echestCfg();
    const players = world.getAllPlayers();
    const r = round++ % SWEEP_ROUNDS;
    for (let i = r; i < players.length; i += SWEEP_ROUNDS) {
        stripCarried(players[i]);
        syncPlayer(players[i], cfg);
    }
}

registerModule({
    id: "echest",
    init() {
        world.afterEvents.playerSpawn.subscribe(
            safe("echest.join", (ev) => {
                if (!ev.initialSpawn) return;
                const player = ev.player;
                // a few ticks in, once the player's inventories are there
                system.runTimeout(
                    safe("echest.joinSync", () => {
                        if (!player.isValid) return;
                        stripCarried(player);
                        syncPlayer(player);
                    }),
                    10,
                );
            }),
        );
        every(SWEEP_EVERY, "echest.sweep", sweepStep);
        every(DROPS_EVERY, "echest.drops", removeDropped);
        startClicks();
    },
    adminMenu: { text: "Ender Chest Slots\n§8start, prices, on/off", icon: "textures/blocks/ender_chest_front", open: openEchestAdmin },
    playerMenu: { text: "Ender Chest Slots\n§8buy more slots", icon: "textures/blocks/ender_chest_front", group: "shop", open: openEchest },
});

command({ name: "echest", description: "Ender Chest Slots - see your unlocked slots and buy the next one" }, (ctx) => {
    flow(ctx.player, (p) => openEchest(p));
});

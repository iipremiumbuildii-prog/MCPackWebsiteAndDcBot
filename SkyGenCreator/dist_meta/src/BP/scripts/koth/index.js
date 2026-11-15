// koth/index.js - King of the Hill and AFK zones. main.js imports this for its side effects.
//
//   store.js      hills, AFK zones, settings, the KOTH event (one Store: "koth")
//   hills.js      capture / contest / payout, the event schedule, {koth} {kothtime}
//   afk.js        AFK zone timers and the rebirth-scaled reward, {afktime} {afkfor}
//   afk_power.js  the power score (rank, rebirth, gens) and the lucky roll it tilts
//   afk_cmd.js    /afk - to the AFK area and back; keeps anti-idle nudging AFK players
//   activity.js   who may earn (vanish / game mode) and the KOTH idle flag
//   labels.js     the floating label over each hill (own sg:hologram entities, tag "sgkoth:<id>")
//   pulse.js      Pulse Dust (sell exemption + one-time default price) and the "balancepercent" reward
//   area.js       Zone Wand / "around me" areas and the protected zone each one becomes
//   admin.js, afk_admin.js, player.js   the screens
//
// Hooks this module plugs into (all additive): core/rewards.js registerRewardType("balancepercent"),
// eco/sell.js addSellExemption (Pulse Dust), eco/prices.js setPrice (once per world).
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { isAdmin } from "../core/perm.js";
import { flow } from "../core/ui.js";
import { CROWN, openKothHub } from "./admin.js";
import { openAfkAdmin } from "./afk_admin.js";
import { afkHud, tickAfk } from "./afk.js";
import { tickAfkSessions } from "./afk_cmd.js";
import { kothHud, startKothEvent, stopKothEvent, tickHills } from "./hills.js";
import { syncLabels } from "./labels.js";
import { afkPlayerMenu, kothPlayerMenu, openKothPlayer } from "./player.js";
import { ensurePulsePrice } from "./pulse.js";

/** One second of KOTH + AFK zones + labels. Exported so tests can step it exactly. */
export function kothStep() {
    const tick = system.currentTick;
    const players = world.getAllPlayers();
    tickHills(tick, players);
    tickAfk(players);
    tickAfkSessions(players);
    syncLabels(tick);
}

registerModule({
    id: "koth",
    init() {
        ensurePulsePrice();
        every(20, "koth.tick", kothStep);
    },
    adminMenu: [
        { id: "koth", text: "King of the Hill\n§8hills, events, dust", icon: CROWN, open: openKothHub },
        { id: "koth.afk", text: "AFK Zones\n§8zones, /afk, lucky roll", icon: "textures/ui/timer", open: openAfkAdmin },
    ],
    playerMenu: [kothPlayerMenu, afkPlayerMenu],
    // {koth} holder of the first hill, {kothtime} time to its next payout, {afktime} time to this
    // player's next AFK reward, {afkfor} how long they have been AFK - each "none" when it does not
    // apply, so a {?} HUD line hides.
    hud(player) {
        return { ...kothHud(), ...afkHud(player) };
    },
});

// One command, action first (custom commands have no sub-command literals). Everything it does has
// a menu path too: the player menu (PvP > King of the Hill) and the admin panel.
command(
    {
        name: "koth",
        description: "King of the Hill: where the hills are and who holds them (admins: start / stop an event)",
        params: [
            { name: "action", type: "enum", values: ["menu", "start", "stop", "admin"], optional: true },
            { name: "minutes", type: "int", optional: true },
        ],
    },
    (ctx, action, minutes) => {
        const player = ctx.player;
        if (!action || action === "menu") return flow(player, (p) => openKothPlayer(p, undefined));
        if (!isAdmin(player)) return ctx.fail(`/koth ${action} is for admins. Use /koth to see the hills.`);
        if (action === "admin") return flow(player, (p) => openKothHub(p, undefined));
        if (action === "start") {
            const started = startKothEvent(minutes, player.name);
            return started.ok ? ctx.reply(`King of the Hill is live for ${started.minutes} minutes.`) : ctx.fail(started.error);
        }
        const stopped = stopKothEvent();
        return stopped.ok ? ctx.reply("King of the Hill event stopped.") : ctx.fail(stopped.error);
    },
);

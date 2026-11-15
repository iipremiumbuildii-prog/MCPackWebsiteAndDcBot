// casino/index.js - the Casino: games of chance for in-game money (never real money). /casino opens
// the list (or /casino <game> one game); the player menu has it under Money & Ranks, the admin panel
// has Casino Settings under Economy & Shop. The money rules live in ./core.js, the games in
// ./<game>.js (imported through ./games.js). main.js imports this for side effects.
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { every, safe } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import { addResetPart } from "../core/reset.js";
import { err, flow } from "../core/ui.js";
import { openCoinflipMenu } from "../market/coinflip.js";
import { openCasinoAdmin } from "./admin.js";
import { forgetPlayer, getGame, listGames, openCasino, openGame, registerGame, sweepPlayer, sweepRounds } from "./core.js";
import "./games.js";
import { dropPlayerStats } from "./stats.js";

// Coinflip stays in Money & Ranks and the market; the casino lists it too (player vs player, so its
// stakes, tax and on/off are the market's).
registerGame({
    id: "coinflip",
    name: "Coinflip",
    icon: "textures/items/gold_nugget",
    blurb: "1v1 against a player",
    external: true,
    order: 90,
    open: openCoinflipMenu,
});

/** A game by id or by name ("mines", "Mines", "blackjack"). */
export function findGame(text) {
    const key = String(text ?? "").trim().toLowerCase();
    return getGame(key) ?? listGames().find((g) => g.name.toLowerCase() === key);
}

command(
    {
        name: "casino",
        description: "Open the casino, or one game: /casino mines",
        params: [{ name: "game", type: "string", optional: true }],
    },
    (ctx, game) =>
        flow(ctx.player, (p) => {
            if (game === undefined) return openCasino(p, undefined);
            const g = findGame(game);
            if (!g) return err(p, `There is no casino game "${game}". Games: ${listGames().map((x) => x.id).join(", ")}.`);
            return openGame(p, g.id, () => openCasino(p, undefined));
        }),
);

// /reset: open bets are refunded (through the money rules, before a money reset runs at 90), then
// the player's rounds, history and stats row are gone.
addResetPart({
    id: "casino",
    label: "Casino stats & rounds",
    order: 60,
    world: (t) => dropPlayerStats(t.id),
    player: (p) => forgetPlayer(p),
});

registerModule({
    id: "casino",
    init() {
        // A round left idle past the timeout is finished on the player's next join, or by the sweep.
        world.afterEvents.playerSpawn.subscribe(
            safe("casino.join", (ev) => {
                if (ev.initialSpawn) sweepPlayer(ev.player);
            }),
        );
        every(100, "casino.sweep", sweepRounds);
    },
    adminMenu: { text: "Casino Settings\n§7games, bets, RTP", icon: "textures/blocks/gold_block", open: openCasinoAdmin },
    playerMenu: { text: "Casino\n§7mines, blackjack, more", icon: "textures/blocks/gold_block", group: "economy", open: openCasino },
});

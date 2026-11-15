// bosses/index.js - the ported "all bosses" add-on (tnt: entities, BOSSES_CONTRACT.md) and SkyGen's own
// bosses (sg: Hollow Wraith, Seedstone Colossus) tied to the classes: bosses drop each damager's own
// class dust and beginner items, shared by damage.
//   data.js       the bosses, their form chains, BOSS_IDS and the share maths (pure)
//   tracker.js    damage per fight across every form, and the one moment a fight is won
//   payout.js     the drops of a won fight (classes/forge.js dust, loot_data.js beginner items, money)
//   config.js     per-boss on/off, dust pool, money pool (one Store); admin.js its screen
//   loot_data.js  the class beginner-item tables (DROPS-LOOT); summon.js the summon items (DROPS)
//   deathprop.js  the Colossus's death animation, should the runtime skip its on_death
//   colossus_shots.js  the Colossus's fireballs leave its chest maw (moved there as they spawn) + its blast pulse
//   gates*.js     the BOSS GATES: an unkillable shrine per boss whose menu lets players challenge it (gates.js)
//   slayers.js    kills per boss (the gates' Top slayers)
import { registerModule } from "../core/modules.js";
import { setFightCheck } from "../plots/nearplot.js";
import { BOSS_ICON, openBossesAdmin } from "./admin.js";
import { initColossusShots } from "./colossus_shots.js";
import { initDeathProps } from "./deathprop.js";
import { BOSSES } from "./data.js";
import { initGates } from "./gates.js";
import { inArena, sessionOf } from "./gates_session.js";
import { payFight } from "./payout.js";
import { initBossSummons } from "./summon.js";
import { initTracker } from "./tracker.js";

// A far plot's Save / Upgrade / Abandon / Delete never teleports a player out of an arena fight
// (plots/nearplot.js). Wired from here: plots loads long before bosses and must not import it.
setFightCheck((player) =>
    BOSSES.some((b) => {
        const s = sessionOf(b.id);
        return !!s?.players?.has(player.id) && inArena(s, player);
    }),
);

registerModule({
    id: "bosses",
    init() {
        initTracker(payFight);
        initBossSummons();
        initDeathProps();
        initColossusShots();
        initGates();
    },
    adminMenu: { id: "bosses", text: "Bosses\n§7class drops, pools", icon: BOSS_ICON, open: openBossesAdmin },
});

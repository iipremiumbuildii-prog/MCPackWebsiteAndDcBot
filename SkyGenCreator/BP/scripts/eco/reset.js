// eco/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in the economy: the /rankup rank
// goes back to the first rank of the ladder and a running sell booster ends. Prices, the shop, the
// rank ladder and the economy settings are server-wide and stay. Prestige is server/reset.js's.
import { addResetPart } from "../core/reset.js";
import { clearBooster } from "./boosters.js";
import { listRanks, setPlayerRank } from "./ranks.js";

addResetPart({
    id: "rank",
    label: "Rank & sell booster",
    world: (t) => clearBooster(t.id),
    player: (p) => {
        const first = listRanks()[0];
        if (first) setPlayerRank(p, first.id); // also redraws the name tag
    },
});

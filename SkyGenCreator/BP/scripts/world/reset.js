// world/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in the world module: kit
// cooldowns and one-time kit claims, and the starter kit and first-join trip to spawn are owed again
// (both happen on the join after the reset is applied).
// Deliberately NOT touched: a combat-log record (combatlog.js). It lists inventory slots whose items
// were already dropped on the ground when they quit in combat; deleting it would let them keep both.
// Old graves hold no owner, and warps, kits and zones are admin data.
import { setPlayerData } from "../core/db.js";
import { addResetPart } from "../core/reset.js";
import { forgetKitClaims } from "./kits.js";

addResetPart({
    id: "kits",
    label: "Kits & first spawn",
    player: (p) => {
        forgetKitClaims(p);
        setPlayerData(p, "seenSpawn", undefined); // warps.js: the first join goes to spawn
    },
});

// classes/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in classes:
//   "classes"    the class, every class's level, unlocks, Free Will build and quest progress (QUESTS' bag
//                lives in the same record), and the shrines found for the one-time first-find bonus
//                (shrines.js, SHRINE_FINDS_KEY). The class stats come off with it (index.js reacts to the
//                class change). Ticked by default.
//   "classtags"  the paid-class unlocks (classes:<id> tags). Bought for real money, so NOT ticked by
//                default - an admin has to mean it.
import { setPlayerData } from "../core/db.js";
import { addResetPart } from "../core/reset.js";
import { wipeClasses } from "./state.js";

/** core/db.js player data: the class ids whose shrine first-find bonus this player has had. */
export const SHRINE_FINDS_KEY = "clsShrines";

addResetPart({
    id: "classes",
    label: "Class & class progress",
    player: (p) => {
        wipeClasses(p);
        setPlayerData(p, SHRINE_FINDS_KEY, undefined);
    },
});

addResetPart({
    id: "classtags",
    label: "Paid class unlocks (classes: tags)",
    on: false,
    player: (p) => {
        for (const t of p.getTags()) if (t.startsWith("classes:")) p.removeTag(t);
    },
});

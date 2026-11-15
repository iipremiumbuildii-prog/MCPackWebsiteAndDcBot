// quests/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in quests: daily, weekly and
// one-time quest progress, claimed quest rewards and every achievement (quests/state.js). NOT the
// redeemed-code history (redeem.js USED_KEY): keeping it stops a reset player redeeming a one-time
// code twice. Achievements that count core stats unlock again unless Stats is reset too.
import { addResetPart } from "../core/reset.js";
import { wipeState } from "./state.js";

addResetPart({ id: "quests", label: "Quests & achievements", player: (p) => wipeState(p) });

// quests/pay.js - hand out a reward list the way quests, achievements, codes and daily rewards all
// need it: through core/rewards.js, but with any money it pays kept apart from "earned".
//
// A money reward goes through addMoney(), which counts it as earned. "Earn $10,000" quests and the
// money-earned achievements measure the earned stat, so without this every claimed reward would
// push the player towards the next one. The part of `earned` that came from rewards is tracked in
// its own stat and subtracted wherever earning is measured (see state.js rawStat).
import { giveRewards } from "../core/rewards.js";
import { addStat, getStat } from "../core/stats.js";

export const REWARD_EARNED = "rewardEarned";

// Returns how many rewards were actually given.
export function payRewards(player, list) {
    const before = getStat(player, "earned");
    const given = giveRewards(player, list ?? []);
    const gained = getStat(player, "earned") - before;
    if (gained > 0) addStat(player, REWARD_EARNED, gained);
    return given;
}

// crates/dust_reward.js - the "classdust" reward type: { type: "classdust", amount }.
// Class Upgrade Dust is locked to one class (classes/forge_data.js dustLore "<Class> only"), so a crate
// cannot hand out one fixed dust: this gives the dust of the WINNER's current class - the same amount
// for every class, paid or free (CLASSES_CONTRACT.md: paid classes never out-power free ones). A player
// with no class gets the dust's money value instead (presets_ev.js DUST_VALUE each), so the reward is
// never lost and never refunds a key.
import { addMoney, fmtMoney } from "../core/money.js";
import { registerRewardType } from "../core/rewards.js";
import { info } from "../core/ui.js";
import { commas } from "../core/util.js";
import { dustStack } from "../classes/forge.js";
import { getClassId } from "../classes/state.js";
import { DUST_VALUE } from "./presets_ev.js";

export const DUST_REWARD_MAX = 640;

function amountOf(r) {
    return Math.max(1, Math.min(DUST_REWARD_MAX, Math.floor(Number(r?.amount) || 1)));
}

/** Give `n` dust of the player's class; full stacks, what does not fit drops at their feet. */
export function giveClassDust(player, n) {
    const id = getClassId(player);
    if (!id) {
        const cash = n * DUST_VALUE;
        addMoney(player, cash, false); // a reward, not "earned"
        info(player, `You have no class yet, so your ${commas(n)} class dust became §a${fmtMoney(cash)}§7.`);
        return true;
    }
    const container = player.getComponent("minecraft:inventory")?.container;
    let left = n;
    while (left > 0) {
        const stack = dustStack(id, Math.min(64, left));
        left -= stack.amount;
        const rest = container ? container.addItem(stack) : stack;
        if (rest) player.dimension.spawnItem(rest, player.location);
    }
    return true;
}

registerRewardType("classdust", {
    label: "Class dust",
    give(player, r) {
        return giveClassDust(player, amountOf(r));
    },
    describe(r) {
        return `§b${commas(amountOf(r))}x Class Dust §7(your class)`;
    },
});


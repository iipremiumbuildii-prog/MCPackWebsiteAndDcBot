// echest/reward.js - extra ender chest slots as a reward type (core/rewards.js), so store packages
// (discord/donor_presets.js), crates, codes and the like can hand them out:
//   { type: "echestslots", slots: 2 }   2 more unlocked slots on top of the player's own, at most 27
// They are the same count the Ender Chest Slots shop sells (config.js): slots unlock in order, a later
// purchase carries on from there, and /reset's ender chest part (reset.js) takes them back with the rest.
// A player who already has all 27 gets nothing more and is told so - that still counts as given.
import { registerRewardType } from "../core/rewards.js";
import { err, info, modal, ok } from "../core/ui.js";
import { echestCfg, setUnlockedCount, unlockedCount } from "./config.js";
import { SLOTS } from "./ids.js";
import { syncPlayer } from "./slots.js";

function slotsOf(r) {
    const n = Math.floor(Number(r?.slots));
    return Number.isFinite(n) ? Math.max(1, Math.min(SLOTS, n)) : 1;
}

/** Add `n` unlocked slots (capped at 27) and lock/unlock the chest to match. -> { before, after } */
export function addEchestSlots(player, n) {
    const cfg = echestCfg();
    const before = unlockedCount(player, cfg);
    const after = Math.min(SLOTS, before + Math.max(0, Math.floor(n)));
    if (after > before) {
        setUnlockedCount(player, after);
        syncPlayer(player, cfg); // the lock items leave the new slots now, not on the next sweep
    }
    return { before, after };
}

export function giveSlotsReward(player, r) {
    const n = slotsOf(r);
    const { before, after } = addEchestSlots(player, n);
    if (after === before) {
        info(player, `You already have all ${SLOTS} ender chest slots - the slot reward changed nothing.`);
        return true;
    }
    const capped = after - before < n ? ` §7(${SLOTS} is the most there is)` : "";
    ok(player, `+${after - before} ender chest slot${after - before === 1 ? "" : "s"}! You now have ${after}/${SLOTS}.${capped}`);
    return true;
}

export function describeSlotsReward(r) {
    const n = slotsOf(r);
    return `§b+${n} ender chest slot${n === 1 ? "" : "s"}`;
}

// The reward editor's "Add Ender chest slots" button (core/rewards_ui.js). Admin-only screen.
async function pickSlotsReward(player) {
    const res = await modal(player, {
        title: "Add ender chest slots",
        fields: [{ key: "slots", type: "slider", label: `Extra ender chest slots (a player never goes past ${SLOTS})`, min: 1, max: SLOTS, value: 2 }],
    });
    if (!res) return undefined;
    const slots = Math.floor(Number(res.slots));
    if (!(slots >= 1 && slots <= SLOTS)) {
        err(player, `Pick 1 to ${SLOTS} slots.`);
        return undefined;
    }
    return { slots };
}

registerRewardType("echestslots", {
    label: "Ender chest slots",
    give: giveSlotsReward,
    describe: describeSlotsReward,
    pick: pickSlotsReward,
});

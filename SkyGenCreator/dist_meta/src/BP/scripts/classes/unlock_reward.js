// classes/unlock_reward.js - a paid class's unlock as a reward type (core/rewards.js), so a Discord store
// package (discord/donor_presets.js: "class_<id>") hands it over like anything else:
//   { type: "classunlock", class: "hollowborn" }
// It is exactly /classgive for a player who is here (shrines.js unlockPaidClass: the classes:<id> tag),
// so the class itself is untouched - the buyer still swears the oath at its shrine or from My Class.
// Packages reach offline players through discord/deliver.js, which waits for the join. Only paid
// classes: a free class needs no unlock, and an unknown id is reported as not given.
import { registerRewardType } from "../core/rewards.js";
import { info, modal } from "../core/ui.js";
import { classById } from "./data.js";
import { paidClasses } from "./prices.js";
import { unlockPaidClass } from "./shrines.js";

function paidOf(r) {
    const c = classById(String(r?.class ?? "").toLowerCase());
    return c?.paid ? c : undefined;
}

export function giveClassUnlock(player, r) {
    const c = paidOf(r);
    if (!c) return false;
    const res = unlockPaidClass(player, c);
    if (res.already) info(player, `You already have the ${c.color}${c.name}§7 unlock - swear its oath at its shrine or from My Class.`);
    return res.ok;
}

export function describeClassUnlock(r) {
    const c = paidOf(r);
    return c ? `${c.color}${c.name}§d class unlock` : `§8(unknown paid class "${r?.class}")`;
}

// The reward editor's "Add Class unlock" button (core/rewards_ui.js). Admin-only screen.
async function pickClassUnlock(player) {
    const list = paidClasses();
    if (!list.length) return undefined;
    const res = await modal(player, {
        title: "Add a class unlock",
        fields: [{ key: "c", type: "dropdown", label: "Paid class (the player still swears the oath at its shrine)", options: list.map((c) => `${c.color}${c.name}`) }],
    });
    const c = res ? list[res.c] : undefined;
    return c ? { class: c.id } : undefined;
}

registerRewardType("classunlock", {
    label: "Class unlock",
    give: giveClassUnlock,
    describe: describeClassUnlock,
    pick: pickClassUnlock,
});

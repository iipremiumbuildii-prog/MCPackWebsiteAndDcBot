// classes/relics_data.js - the relic powers of the five sorcery weapons (classes/relics.js runs them).
// Pure data: no imports, no world access (shrines.js reads relicLine() for the class page).
// A power works only while a member of its class holds the weapon (the class lock stops everyone else).
//
// POWER BUDGET. Paid classes are sold for real money, so their relics may not beat the free ones
// (Minecraft's EULA; CLASSES_CONTRACT.md). Yardstick: the most extra value a power adds per minute
// (damage dealt + health healed, 1 HP = 1 point), unenchanted, at most 2 hits a second (the 10-tick
// hurt cooldown), steady state, on one target and on a pack of 4 enemies (or 4 allies):
//   FREE  Backstab (blade 7): +40% = 2.8, once per target per 6 s        -> 28 (+20 s blindness) / 112
//   FREE  Skyburst (bow): 3 to each OTHER enemy, 1.5 s cooldown          ->  0 / 360 (3 splashed x 40)
//   PAID  Reap: Wither I 3 s (~1 HP) once per target per 6 s = 10, a kill heals 3 hearts but only
//         every 20 s = 18                                                -> 28 / 58
//         (asked: Wither kept up by every hit, ~1 HP per 2 s = 30, and the heal every 10 s = 36 -> 66 / 156)
//   PAID  Starlight Mend: 1 heart to each ally, 5 s cooldown             -> 24 / 96   (asked: 3 s -> 40 / 160)
//   PAID  Tempest: every 4th hit in 8 s, 3 damage + 1 s levitation in 3 blocks, then 6 s of rest
//         (4 hits take 1.5 s: one shockwave per 7.5 s)                    -> 24 / 96   (asked: no rest -> 90 / 360)
// So every paid power is at or under Backstab on one target and under Backstab on a pack; the
// changes from the brief are the "asked" ones above (Reap's heal cooldown, Mend's cooldown,
// Tempest's rest, Reap's once-per-target wither).
export const RELICS = {
    "sg:sorc_blade": { cls: "hushblade", kind: "backstab", name: "Backstab", extra: 0.4, cone: 60, blindSeconds: 2, targetCooldown: 6 },
    "sg:sorc_bow": { cls: "gapwalker", kind: "skyburst", name: "Skyburst", damage: 3, radius: 2.5, cooldown: 1.5 },
    "sg:sorc_scythe": { cls: "hollowborn", kind: "reap", name: "Reap", witherSeconds: 3, witherAmplifier: 0, targetCooldown: 6, killHeal: 6, healCooldown: 20 },
    "sg:sorc_staff": { cls: "starwright", kind: "mend", name: "Starlight Mend", heal: 2, radius: 6, cooldown: 5 },
    "sg:sorc_axe": { cls: "galeborn", kind: "tempest", name: "Tempest", hits: 4, window: 8, damage: 3, radius: 3, levitateSeconds: 1, cooldown: 6 },
};

const hearts = (hp) => `${hp / 2} heart${hp === 2 ? "" : "s"}`;

/** What the power does, in a sentence built from its numbers. */
export function relicText(r) {
    switch (r?.kind) {
        case "backstab":
            return `A hit from behind deals +${Math.round(r.extra * 100)}% damage and ${r.blindSeconds}s of Blindness (once per target every ${r.targetCooldown}s).`;
        case "skyburst":
            return `Its arrows burst where they hit: ${r.damage} damage to other enemies within ${r.radius} blocks (${r.cooldown}s cooldown).`;
        case "reap":
            return `Hits wither the enemy for ${r.witherSeconds}s (once per target every ${r.targetCooldown}s); a kill heals you ${hearts(r.killHeal)} (${r.healCooldown}s cooldown).`;
        case "mend":
            return `A hit heals you and your allies within ${r.radius} blocks by ${hearts(r.heal)} (${r.cooldown}s cooldown).`;
        case "tempest":
            return `Every ${r.hits}th hit on enemies within ${r.window}s sends a shockwave: ${r.damage} damage and ${r.levitateSeconds}s of Levitation within ${r.radius} blocks (${r.cooldown}s cooldown).`;
        default:
            return "";
    }
}

/** The relic of class `c`'s own weapon, or undefined. */
export function relicFor(c) {
    const r = RELICS[c?.weapon?.id];
    return r && r.cls === c.id ? r : undefined;
}

/** The class page's line about it ("" for a class without one). */
export function relicLine(c) {
    const r = relicFor(c);
    return r ? `\n§5Relic power - §d${r.name}§7: ${relicText(r)}` : "";
}

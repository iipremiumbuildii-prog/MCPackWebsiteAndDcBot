// SkyGen classes - the data every other classes/ file reads (shape: CLASSES_CONTRACT.md). Pure data:
// no world access, safe to import at module top level. The classes themselves live in data_free.js
// and data_paid.js (split to keep each file under 500 lines); import them from HERE only.
//
// THE SHARED WORLD (so admins building shrines, and anyone writing new quests, stay consistent):
// - Caelmoor was one continent, ruled by the Gilded Throne from Vesper Hold. Under the city ran the
//   Everforge, an engine that made stone grow without end, steered by runes the Scriptorium wrote.
// - The Throne drove the Forge past its limit. On the Night of Sundering, nine hundred years ago, it
//   cracked, the ground "let go", and the Forge's last breath - the Updraft - lifted the pieces into
//   the sky. They are the floating islands. Below them is the Hollow, a grey nothing.
// - Seedstones are shards of the Everforge that still make blocks grow: every generator is one. The
//   Hush (Hushblades) stole them from the Throne and threw them into the wind, so every island grows.
// - Seven Oaths: four old orders (Ironroot, Cinderscribe, Gapwalker, Hushblade) and three that came
//   later and borrow from all of them (Hollowborn, Galeborn, Starwright - the Free Will classes).
//   Each founder bound an echo into a shrine; the shrines drifted and were lost.
// - Players are Driftborn: people the Updraft carries up with nothing but a seedstone.
// - Recurring things: the Unrested (zombies), Hollow-walkers (endermen), Tally-Keepers (witches,
//   the Throne's old accountants). Every Act III answers one question: why is the Hollow rising?
// - Shrine hints stay generic (an admin places each shrine anywhere); the `vibe` tells them what to build.
//
// Rewards are identical for every class, paid or free, so no class levels or earns faster:
//   story quests  act I $500-$2k / act II $4k-$12k / act III $18k-$50k, 40,000 xp in all (level 21)
//   bounties      $500-$5k and 800-2,000 xp each (~1,250 on average). quests.js offers 3 a server
//                 day, each paying once, so level 30 (84,100 xp) takes ~12 days of every bounty plus
//                 the story: 1-2 weeks for a dedicated player. Level = 1 + floor(sqrt(xp / 100)).
import { FREE_CLASSES } from "./data_free.js";
import { PAID_CLASSES } from "./data_paid.js";

export const CLASSES = [...FREE_CLASSES, ...PAID_CLASSES];

export const FREE_IDS = FREE_CLASSES.map((c) => c.id);
export const PAID_IDS = PAID_CLASSES.map((c) => c.id);

const BY_ID = new Map(CLASSES.map((c) => [c.id, c]));

/** @param {string} id @returns {typeof CLASSES[number] | undefined} */
export function classById(id) {
    return BY_ID.get(id);
}

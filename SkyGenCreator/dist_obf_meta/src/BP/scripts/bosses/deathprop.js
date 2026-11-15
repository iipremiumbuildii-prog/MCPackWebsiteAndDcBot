// bosses/deathprop.js - the death animation of SkyGen's own bosses, made sure of (bosses/data.js).
// sg:boss_colossus turns into its death prop sg:colossus_death through minecraft:on_death ->
// minecraft:transformation, the way the tnt: bosses turn into theirs. Microsoft's docs say on_death
// runs for the ender dragon only; should a runtime skip it, PROP_CHECK_TICKS after the death (past
// the vanilla 1 s death tip-over, so a slow transformation is not doubled) this spawns the prop where
// the boss fell - only when none stands within PROP_NEAR already. Decoration only: the payout
// (tracker.js) is made at the fight form's death and never waits for it; a prop spawned here is not a
// transformation, so the tracker only ever sees it as a stray prop and pays nothing for it.
import { system, world } from "@minecraft/server";
import { safe } from "../core/events.js";

/** Fight form -> the death prop it turns into (each is that boss's `props` in bosses/data.js). */
export const SCRIPT_PROPS = { "sg:boss_colossus": "sg:colossus_death" };
export const PROP_CHECK_TICKS = 25;
export const PROP_NEAR = 3;

/** entityDie after: a boss in SCRIPT_PROPS died - check for its prop a moment later. */
export function onDeathPropDie(ev) {
    const dead = ev.deadEntity;
    const prop = SCRIPT_PROPS[dead?.typeId];
    if (!prop) return;
    let dim;
    let at;
    try {
        dim = dead.dimension;
        const l = dead.location;
        at = { x: l.x, y: l.y, z: l.z };
    } catch {
        return; // already gone: nothing to place it by
    }
    system.runTimeout(
        safe("bosses.deathprop", () => {
            try {
                if (dim.getEntities({ type: prop, location: at, maxDistance: PROP_NEAR }).length) return;
                dim.spawnEntity(prop, at);
            } catch {
                // unloaded, or fallen out of the world: no animation to show
            }
        }),
        PROP_CHECK_TICKS,
    );
}

let started = false;

export function initDeathProps() {
    if (started) return;
    started = true;
    world.afterEvents.entityDie.subscribe(safe("bosses.deathprop.die", onDeathPropDie), { entityTypes: Object.keys(SCRIPT_PROPS) });
}

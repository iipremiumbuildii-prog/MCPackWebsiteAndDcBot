// bosses/gate_ids.js - the BOSS GATE entity ids (family ["sg_boss_gate", "inanimate"], BP/entities/boss_gates)
// with no imports, so every sweep that removes entities can skip them without pulling in the boss module:
// upkeep/clearlag.js, upkeep/mobstacker.js and world/protect.js read isBossGateType(). A gate is admin-placed
// and unkillable (bosses/gates.js); nothing the pack does on its own may remove one.
// By id, not by the minecraft:type_family component: that component is not modelled for generic entities in
// the test harness (the same reason upkeep/util.js lists hostile mobs by id).

/** The five gates, one per boss (bosses/gates_data.js has what each one looks like and does). */
export const GATE_TYPES = Object.freeze([
    "sg:gate_demon_king",
    "sg:gate_ender_warlord",
    "sg:gate_shadow_golem",
    "sg:gate_wraith",
    "sg:gate_colossus",
]);

const SET = new Set(GATE_TYPES);

/** The family every gate entity has (BP/entities/boss_gates/*.json). */
export const GATE_FAMILY = "sg_boss_gate";

/** True for a boss gate's entity type id. */
export function isBossGateType(typeId) {
    return SET.has(typeId);
}

// The tick each player last tapped a gate (bosses/gates.js notes it in the before event): a summon item
// in the hand during that tap must not also fire summon.js's item use (the tap is the gate's).
const taps = new Map();

export function noteGateTap(playerId, tick) {
    taps.set(playerId, tick);
}

/** The tick `playerId` last tapped a gate, or undefined. */
export function lastGateTap(playerId) {
    return taps.get(playerId);
}

/** True for a boss gate entity (a removed entity still answers typeId). */
export function isBossGate(entity) {
    try {
        return SET.has(entity?.typeId);
    } catch {
        return false;
    }
}

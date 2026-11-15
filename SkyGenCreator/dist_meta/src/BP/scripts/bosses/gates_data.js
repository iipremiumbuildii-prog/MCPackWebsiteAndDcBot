// bosses/gates_data.js - the five BOSS GATES as the scripts see them (the entities are BP/entities/boss_gates,
// drawn by tools/boss_gates/draw_*.mjs) and the pure geometry of where things happen around one. No world
// access, no side effects.
//
// FACING: a gate's front (its maw and portal) is the model's -Z side, which is the way the entity faces. For a
// gate turned to yaw `rot` (degrees, the entity's y rotation) the forward unit vector is
// F = (-sin rot, 0, cos rot): rot 0 faces +Z (south), 180 faces -Z. Gates are placed with rot a multiple of
// 90 (bosses/gates.js), so F is always +-X or +-Z and the square collision box lines up with the blocks.
// Every offset below is "blocks up" and "blocks forward along F" from the entity origin (bottom centre),
// as each gate's designer measured it from the geometry:
//   portal    the portal's centre (inside the gate's solid box - never spawn a boss there)
//   burst     where the summon particles play (a little in front of the portal)
//   spawnFwd  where the challenged boss appears, on the ground: just outside the collision box plus half
//             the boss's width (Demon King / Ender Warlord / Shadow Golem 0.6 wide, Wraith 1.2, Colossus 1.8)
//   half      half the collision box's width (a square box, centred on the origin)
//   ahead     how far in front of the admin a new gate is placed, so they stand clear of it
import { bossById } from "./data.js";

/**
 * One entry per boss (data.js BOSSES id). `price`: the default money a challenge costs (an admin sets each
 * gate's own in Gate Settings), scaled to the boss's dust pool and difficulty. `item`: the boss's summon item
 * (summon.js SUMMONS; a gate challenge no longer takes it - the item still summons the boss by itself). `hp`: the health of each fight form in order (the entity files; tests check them).
 * `bursts`: one-shot particles spawned at `burst` when the boss comes out (the Ender Warlord's gate has
 * none of its own - its idle particles loop forever - so it uses vanilla ones). `hover`: the boss flies.
 */
export const GATES = [
    {
        boss: "demon_lord",
        price: 500,
        type: "sg:gate_demon_king",
        name: "Gate of the Demon King",
        item: "tnt:invocar_boss",
        itemName: "Summon Demon King",
        lore:
            "A tyrant of the Hollow's burning depths, walled up under the Gilded Throne's vaults. " +
            "Break his first body and he rises again, enraged.",
        hp: [400, 400],
        portal: { up: 2.19, fwd: 0.125 },
        burst: { up: 2.19, fwd: 0.625 },
        spawnFwd: 3,
        half: 2,
        ahead: 5,
        bursts: ["sg:gate_demon_king_burst", "sg:gate_demon_king_burst_smoke"],
        sound: "mob.wither.spawn",
    },
    {
        boss: "ender_warlord",
        price: 1750,
        type: "sg:gate_ender_warlord",
        name: "Gate of the Ender Warlord",
        item: "tnt:portal",
        itemName: "Summon Ender Warlord",
        lore:
            "A Hollow-walker lord who learned five weapons in the dark between the islands. " +
            "Break one and he draws the next - the gauntlet comes last.",
        hp: [400, 400, 400, 400, 600],
        portal: { up: 2.125, fwd: 0.5 },
        burst: { up: 2.125, fwd: 1 },
        spawnFwd: 3,
        half: 1.5,
        ahead: 5,
        bursts: ["minecraft:knockback_roar_particle", "minecraft:large_explosion", "minecraft:endrod"],
        sound: "mob.enderdragon.growl",
    },
    {
        boss: "shadow_golem",
        price: 1000,
        type: "sg:gate_shadow_golem",
        name: "Gate of the Shadow Golem",
        item: "tnt:invocar_boss_golem_shadow",
        itemName: "Summon Shadow Golem",
        lore:
            "An Everforge guardian gone wrong: stone that kept growing after its runes went dark. " +
            "Slow and huge, and every step shakes the ground.",
        hp: [2400],
        portal: { up: 2, fwd: 0.5 },
        burst: { up: 2, fwd: 1 },
        spawnFwd: 3,
        half: 2.5,
        ahead: 6,
        bursts: ["sg:gate_shadow_golem_surge", "sg:gate_shadow_golem_surge_runes"],
        sound: "mob.warden.emerge",
    },
    {
        boss: "hollow_wraith",
        price: 2000,
        type: "sg:gate_wraith",
        name: "Gate of the Hollow Wraith",
        item: "sg:summon_wraith",
        itemName: "Summon Hollow Wraith",
        lore:
            "What the Hollow sends up when it rises: a grey queen who blinks away from every blow, " +
            "blinds with her bolts and calls her shades.",
        hp: [2400],
        portal: { up: 2.5, fwd: 0 },
        burst: { up: 2.5, fwd: 0.75 },
        spawnFwd: 2.75,
        half: 1.75,
        ahead: 5,
        hover: true,
        bursts: ["sg:gate_wraith_burst"],
        sound: "mob.evocation_illager.prepare_summon",
    },
    {
        boss: "seedstone_colossus",
        price: 2500,
        type: "sg:gate_colossus",
        name: "Gate of the Seedstone Colossus",
        item: "sg:summon_colossus",
        itemName: "Summon Seedstone Colossus",
        lore:
            "A giant grown from a cracked seedstone - all Everforge and no runes to steer it. " +
            "It slams the ground and throws chunks of itself.",
        hp: [3200],
        portal: { up: 1.72, fwd: 2.42 },
        burst: { up: 1.72, fwd: 2.42 },
        spawnFwd: 4,
        half: 2.95,
        ahead: 6,
        bursts: ["sg:gate_colossus_burst", "sg:gate_colossus_burst_smoke"],
        sound: "mob.ravager.roar",
    },
];

const BY_BOSS = new Map(GATES.map((g) => [g.boss, g]));
const BY_TYPE = new Map(GATES.map((g) => [g.type, g]));

/** The gate of a boss (data.js id), or undefined. */
export function gateOfBoss(bossId) {
    return BY_BOSS.get(bossId);
}

/** The gate spec of a gate entity type id, or undefined. */
export function gateOfType(typeId) {
    return BY_TYPE.get(typeId);
}

/** The boss (data.js BOSSES entry) a gate spec summons. */
export function bossOf(spec) {
    return bossById(spec?.boss);
}

/** The FIGHT form a challenge spawns: the boss's first fight form (sealed / portal-stone stages skipped). */
export function fightFormOf(spec) {
    return bossOf(spec)?.fight[0];
}

/** Total health over every fight form. */
export function totalHp(spec) {
    return spec.hp.reduce((n, v) => n + v, 0);
}

/** Admin limits for a gate's price (money) and cooldown. */
export const COST_MAX = 1000000;
export const COOLDOWN_DEFAULT = 60;
export const COOLDOWN_MAX = 3600;

const tidy = (v) => (Math.abs(v) < 1e-9 ? 0 : Math.round(v * 1e6) / 1e6);

/** The forward unit vector {x, z} of a gate turned to yaw `rot` (degrees). */
export function forwardOf(rot) {
    const r = ((Number(rot) || 0) * Math.PI) / 180;
    return { x: tidy(-Math.sin(r)), z: tidy(Math.cos(r)) };
}

/** A point `fwd` blocks forward and `up` blocks up from a gate at `origin` turned to `rot`. */
export function offsetFrom(origin, rot, fwd, up = 0) {
    const f = forwardOf(rot);
    return { x: tidy(origin.x + f.x * fwd), y: tidy(origin.y + up), z: tidy(origin.z + f.z * fwd) };
}

export function portalCentre(spec, origin, rot) {
    return offsetFrom(origin, rot, spec.portal.fwd, spec.portal.up);
}

export function burstSpot(spec, origin, rot) {
    return offsetFrom(origin, rot, spec.burst.fwd, spec.burst.up);
}

/** Where the challenged boss appears: on the ground, spawnFwd blocks in front of the gate. */
export function bossSpot(spec, origin, rot) {
    return offsetFrom(origin, rot, spec.spawnFwd, 0);
}

/** A horizontal look direction snapped to the nearest of +-X / +-Z: { dx, dz } (straight up/down: +Z). */
export function cardinal(dir) {
    const x = Number(dir?.x) || 0;
    const z = Number(dir?.z) || 0;
    if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) return { dx: 0, dz: 1 };
    return Math.abs(x) > Math.abs(z) ? { dx: Math.sign(x), dz: 0 } : { dx: 0, dz: Math.sign(z) };
}

/** The yaw (degrees, -180 < yaw <= 180) whose forward vector is `f` {x, z}. */
export function yawOf(f) {
    let d = Math.round((Math.atan2(-f.x, f.z) * 180) / Math.PI);
    if (d <= -180) d += 360;
    return d;
}

/** A yaw snapped to the nearest multiple of 90 (-180 < yaw <= 180). */
export function snapYaw(rot) {
    let d = Math.round((Number(rot) || 0) / 90) * 90;
    d = ((d % 360) + 360) % 360;
    return d > 180 ? d - 360 : d;
}

/**
 * Where a new gate goes for an admin at `loc` looking along `view`: `spec.ahead` blocks in front (look
 * direction snapped to the block axes), at the centre of that block, on the admin's own level, turned to
 * face the admin. Returns { pos, rot }.
 */
export function placementFor(spec, loc, view) {
    const d = cardinal(view);
    const pos = {
        x: Math.floor(loc.x) + d.dx * spec.ahead + 0.5,
        y: Math.floor(loc.y + 1e-3),
        z: Math.floor(loc.z) + d.dz * spec.ahead + 0.5,
    };
    return { pos, rot: yawOf({ x: -d.dx, z: -d.dz }) };
}

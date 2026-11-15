// anticheat/movement.js - the MOVEMENT checks (ANTICHEAT_CONTRACT.md): fly / hover, speed, high
// jump, step, phase (noclip), water walking and NoFall. The per-tick tracker is movement_track.js,
// the block lookups movement_env.js.
//
// Script-side only: the server's view of the player once a tick (location, isOnGround, effects ...).
// Every threshold carries a margin over what vanilla allows, and anything with real false-positive
// risk defaults to "alert"; a "block" check sets the player back to their last safe ground spot.
// Never checked: creative / spectator, the ac:bypass tag, admins (core). Not judged while: gliding,
// riding, sleeping, swimming or in water / lava, climbing, levitation / slow falling (vertical
// checks), on ice or soul sand (speed), a few ticks after knockback, explosions (before and after
// event), boss knockback roars, wind charges, ender pearls, chorus fruit, riptide, an elytra
// firework, a mace smash, a fishing rod reel, respawn, a dimension or game mode change, a teleport
// (> 8 blocks in a tick) or a pack feature's acExempt() (class dashes / leaps / blinks / pulls,
// border push-back, staff freeze / bring / spectate, WorldEdit nav, mine reset, warps, tpa, plots,
// duels, cinema). Jump Boost is judged: it raises the high-jump, hover and NoFall lines instead.
import { EquipmentSlot, system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { checkCfg, exempt, isChecked, registerCheck } from "./core.js";
import { setExemptHook } from "./movement_exempt.js";
import { fallenSoFar, forgetMovement, IDS, noteHurt, pruneMovement, trackPlayer, VANILLA_JUMP } from "./movement_track.js";

export { IDS as MOVEMENT_IDS } from "./movement_track.js";

setExemptHook(exempt); // pack features call acExempt() (movement_exempt.js) without importing core

let started = false;
const ENTRIES = Object.entries(IDS);

// --- the checks --------------------------------------------------------------------------------------

registerCheck({
    id: IDS.fly,
    name: "Fly / Hover",
    group: "movement",
    about: "In the air too long without falling, flying in survival, or standing on air.",
    // A vanilla fall drops 20 - 27 blocks between air ticks 10 and 30; a hover or glide hack drops
    // little. 6 a second still leaves a wide margin and catches a slow glide over the void.
    defaults: { action: "block", airTicks: 30, minDrop: 6, survivalFlight: true, fakeGround: true },
    settings: [
        { key: "airTicks", label: "Air time before judging (ticks, 20 = 1 s)", type: "slider", min: 20, max: 100, step: 5 },
        { key: "minDrop", label: "Must fall at least this far per second (blocks)", type: "slider", min: 1, max: 15 },
        { key: "survivalFlight", label: "Flag flying in survival", type: "toggle" },
        { key: "fakeGround", label: "Flag standing on air", type: "toggle" },
    ],
    init: startMovement,
});

registerCheck({
    id: IDS.speed,
    name: "Speed",
    group: "movement",
    about: "Moving faster than sprinting (plus Speed effects) allows, for a while.",
    // Judged on the average over the last second of real time. Sprint 5.6 b/s, sprint-jumping ~7
    // (peaks 9.7), sprint-jumping under a ceiling ~12.6: 14 leaves a margin, and the slider never goes
    // under 12 (below that, honest sprint-jump peaks get close). The average must stay over the line
    // `sustain` ticks in a row.
    defaults: { action: "alert", maxBps: 14, sustain: 10 },
    settings: [
        { key: "maxBps", label: "Max speed (blocks per second, before Speed effects)", type: "slider", min: 12, max: 40 },
        { key: "sustain", label: "Ticks over the limit before a flag", type: "slider", min: 4, max: 40 },
    ],
    init: startMovement,
});

registerCheck({
    id: IDS.highjump,
    name: "High Jump",
    group: "movement",
    about: "Rising higher above the ground than a jump can take you.",
    // A plain jump rises 1.25 blocks; 130% = 1.63. With Jump Boost the line is 130% of that jump's
    // peak (I 1.84, II 2.52, III 3.29 ...). Slime and beds are never judged.
    defaults: { action: "block", maxJumpPct: 130 },
    settings: [{ key: "maxJumpPct", label: `Max rise (% of a ${VANILLA_JUMP.toFixed(2)}-block jump)`, type: "slider", min: 110, max: 400, step: 10 }],
    init: startMovement,
});

registerCheck({
    id: IDS.step,
    name: "Step",
    group: "movement",
    about: "Stepping up a full block or more without jumping.",
    // Vanilla steps up 0.5625 (a slab or stair) at most; 0.9 catches the usual 1-block step hack.
    // Only a walking-pace move counts (a short teleport or a lag burst onto a ledge never does).
    defaults: { action: "alert", stepTenths: 9 },
    settings: [{ key: "stepTenths", label: "Max step-up in one tick (tenths of a block)", type: "slider", min: 7, max: 30 }],
    init: startMovement,
});

registerCheck({
    id: IDS.phase,
    name: "Phase / NoClip",
    group: "movement",
    about: "Walking into or through a solid block. Block sets them back out.",
    // A move INTO a solid full block (still inside a tick later), or a one-tick move whose line passes
    // through one; a block appearing around a player never counts.
    defaults: { action: "block" },
    settings: [],
    init: startMovement,
});

registerCheck({
    id: IDS.jesus,
    name: "Jesus (Water Walk)",
    group: "movement",
    about: "Walking on top of water or lava with nothing under the feet.",
    defaults: { action: "alert", ticks: 20 },
    settings: [{ key: "ticks", label: "Ticks on the surface before a flag (20 = 1 s)", type: "slider", min: 10, max: 100, step: 2 }],
    init: startMovement,
});

registerCheck({
    id: IDS.nofall,
    name: "NoFall",
    group: "movement",
    about: "A long fall onto a hard block that did no damage. Block deals it.",
    // 12 blocks = 9 damage; even the best armour (80% off) leaves 1.8, so a hurt event must come. The
    // slider stops at 8 (5 damage, 1 after the armour cap): shorter falls may raise no hurt event.
    // Jump Boost takes 1 damage off per level, so it adds as many blocks to the line.
    defaults: { action: "alert", minFall: 12 },
    settings: [{ key: "minFall", label: "Only falls of at least (blocks)", type: "slider", min: 8, max: 40 }],
    init: startMovement,
});

// --- the tick --------------------------------------------------------------------------------------

// One bypass decision per player per tick (creative / tag / exempt admin), then each check's switch.
function tickOne(player, now, lag) {
    if (!isChecked(player)) {
        forgetMovement(player.id); // a creative / bypassed / exempt-admin player starts fresh later
        return;
    }
    const on = {};
    let any = false;
    for (const [key, id] of ENTRIES) {
        on[key] = checkCfg(id).on === true;
        if (on[key]) any = true;
    }
    if (!any) {
        forgetMovement(player.id);
        return;
    }
    trackPlayer(player, on, now, lag);
}

// A lagging server (a long tick, or 10 TPS) processes several client ticks of movement in one of its
// own: `lag` = how many 50 ms ticks of real time this one stood for (1..10), and every per-tick
// distance is divided by it.
let lastMs;
function lagScale() {
    const ms = Date.now();
    const gap = lastMs === undefined ? 50 : ms - lastMs;
    lastMs = ms;
    return Math.min(10, Math.max(1, gap / 50));
}

function tickAll() {
    const now = system.currentTick;
    const lag = lagScale();
    for (const player of world.getAllPlayers()) {
        try {
            tickOne(player, now, lag);
        } catch (e) {
            warnThrottled("ac.movement.tick", e);
        }
    }
    if (now % 200 === 0) pruneMovement();
}

// --- events that explain a sudden move ----------------------------------------------------------------

const isPlayer = (e) => e?.typeId === "minecraft:player";
// Damage that never pushes the player: no exemption for these (fall damage is NoFall's evidence).
const NO_KNOCKBACK = new Set(["fall", "fireTick", "fire", "lava", "magma", "drowning", "starve", "suffocation", "magic", "wither", "freezing", "void", "temperature", "campfire", "soulCampfire", "stalagmite", "selfDestruct", "contact"]);
const STRONG = new Set(["entityExplosion", "blockExplosion", "projectile", "fireworks", "maceSmash", "sonicBoom", "ramAttack", "lightning"]);
// A player's melee hit (or thorns) keeps the target airborne ~10 ticks: 20 ticks of grace, so a fly or
// speed hacker hit every couple of seconds in PvP is still checked. Mobs and bosses hit harder (an
// iron golem's toss, a boss's swing): 40.
const MELEE = new Set(["entityAttack", "thorns"]);

function attackerType(source) {
    try {
        return source?.damagingEntity?.typeId;
    } catch {
        return undefined;
    }
}

/** How long a hit of this cause (and attacker) may move the player around. 0 = it never pushes. */
export function knockbackTicks(cause, attacker) {
    if (cause === "magic") return /evocation_fang|evoker/.test(attacker ?? "") ? 20 : 0; // fangs bounce, potions never
    if (NO_KNOCKBACK.has(cause)) return 0;
    if (STRONG.has(cause)) return 80;
    if (MELEE.has(cause)) return attacker === "minecraft:player" ? 20 : 40;
    return 40;
}

function onHurt(ev) {
    const p = ev.hurtEntity;
    if (!isPlayer(p)) return;
    const cause = ev.damageSource?.cause;
    noteHurt(p.id, cause === "fall");
    const ticks = knockbackTicks(cause, attackerType(ev.damageSource));
    if (ticks > 0) exempt(p, "move", ticks);
}

// Read-only (2.11 beta before event): fall damage a pack feature may cancel still proves the fall was
// counted. Only a Map write here.
function onHurtBefore(ev) {
    const p = ev.hurtEntity;
    if (isPlayer(p) && ev.damageSource?.cause === "fall") noteHurt(p.id, true);
}

function exemptNear(dimension, location, radius, ticks) {
    for (const p of dimension.getPlayers({ location, maxDistance: radius })) exempt(p, "move", ticks);
}

// Ender pearls land as a short teleport; wind charges (thrown, a class shot or a breeze's) burst and
// launch everyone close.
function onProjectileHit(ev) {
    let type;
    try {
        type = ev.projectile?.typeId;
    } catch {
        type = undefined; // already gone: whatever it was, the players right there get a moment
    }
    if (type === "minecraft:ender_pearl") {
        if (isPlayer(ev.source)) exempt(ev.source, "move", 40);
        return;
    }
    if (type === undefined) exemptNear(ev.dimension, ev.location, 4, 40);
    else if (/wind_charge/.test(type)) exemptNear(ev.dimension, ev.location, 6, 60);
    // Any shot that hits a player knocks them back - a snowball or an egg too, with no damage event.
    const hitPlayer = ev.getEntityHit?.()?.entity;
    if (isPlayer(hitPlayer)) exempt(hitPlayer, "move", 40);
}

// Subscribed to the before event too (read-only there: exempt() only writes a Map): in the after event
// a creeper or TNT is usually gone already, and every protected zone / plot strips the impacted
// blocks, which would leave no position at all - and the throw still happens.
function onExplosion(ev) {
    let at;
    try {
        at = ev.source?.location;
    } catch {
        at = undefined;
    }
    if (!at) at = ev.getImpactedBlocks()[0]?.location;
    if (at) exemptNear(ev.dimension, at, 12, 80);
}

// The boss knockback roars that deal NO damage (so no entityHurt): a helper entity the boss summons
// throws every player within its knockback_range a tick or two after it appears.
// BP/entities/bosses/golem_shadow/impulso_golem_shadow(_soco).json, demon_king/espada/boost_lava.json,
// demon_king/escudo.json -> id: knockback_range.
export const BOSS_ROARS = new Map([
    ["tnt:impulso_golem_shadow", 4],
    ["tnt:impulso_golem_shadow_soco", 3],
    ["tnt:boost_lava", 3],
    ["tnt:escudo", 2],
]);

function onSpawn(ev) {
    const e = ev.entity;
    const range = BOSS_ROARS.get(e?.typeId);
    if (range === undefined) return;
    exemptNear(e.dimension, e.location, range + 3, 60);
}

function onItemUse(ev) {
    const id = ev.itemStack?.typeId;
    const p = ev.source;
    if (id === "minecraft:wind_charge") exempt(p, "move", 40);
    else if (id === "minecraft:firework_rocket" && p?.isGliding) exempt(p, "move", 60); // only a glide is boosted
    else if (id === "minecraft:fishing_rod") reeled(p);
}

// Reeling in a hooked player pulls them towards the angler (long after the hook's own hit).
function reeled(angler) {
    const dim = angler?.dimension;
    if (!dim) return;
    for (const hook of dim.getEntities({ type: "minecraft:fishing_hook", location: angler.location, maxDistance: 48 })) {
        for (const p of dim.getPlayers({ location: hook.location, maxDistance: 2 })) if (p.id !== angler.id) exempt(p, "move", 30);
    }
}

function onItemRelease(ev) {
    if (ev.itemStack?.typeId === "minecraft:trident") exempt(ev.source, "move", 80); // riptide
}

function onItemComplete(ev) {
    if (ev.itemStack?.typeId === "minecraft:chorus_fruit") exempt(ev.source, "move", 30);
}

// A mace SMASH (the attacker airborne and 1.5+ blocks into a fall) with Wind Burst throws the attacker
// up. Any other mace hit is a plain hit.
function onHitEntity(ev) {
    const a = ev.damagingEntity;
    if (!isPlayer(a) || a.isOnGround === true) return;
    const held = a.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
    if (held?.typeId === "minecraft:mace" && fallenSoFar(a) >= 1.5) exempt(a, "move", 60);
}

function startMovement() {
    if (started) return;
    started = true;
    const after = world.afterEvents;
    every(1, "ac.movement", tickAll);
    after.entityHurt.subscribe(safe("ac.movement.hurt", onHurt));
    world.beforeEvents.entityHurt?.subscribe(safe("ac.movement.hurtBefore", onHurtBefore));
    after.projectileHitBlock.subscribe(safe("ac.movement.projBlock", onProjectileHit));
    after.projectileHitEntity.subscribe(safe("ac.movement.projEntity", onProjectileHit));
    after.explosion.subscribe(safe("ac.movement.explosion", onExplosion));
    world.beforeEvents.explosion?.subscribe(safe("ac.movement.explosionBefore", onExplosion));
    after.entitySpawn.subscribe(safe("ac.movement.spawn.roar", onSpawn));
    after.itemUse.subscribe(safe("ac.movement.itemUse", onItemUse));
    after.itemReleaseUse.subscribe(safe("ac.movement.release", onItemRelease));
    after.itemCompleteUse.subscribe(safe("ac.movement.complete", onItemComplete));
    after.entityHitEntity.subscribe(safe("ac.movement.hitEntity", onHitEntity));
    after.playerGameModeChange.subscribe(
        safe("ac.movement.gamemode", (ev) => {
            exempt(ev.player, "move", 100);
            forgetMovement(ev.player.id);
        }),
    );
    after.playerSpawn.subscribe(safe("ac.movement.spawn", (ev) => forgetMovement(ev.player.id)));
    after.playerLeave.subscribe(safe("ac.movement.leave", (ev) => forgetMovement(ev.playerId)));
}

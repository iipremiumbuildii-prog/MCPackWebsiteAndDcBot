// classes/abilities_prims.js - the ability primitives of CLASSES_CONTRACT.md, one function each.
// clampStep() is the only way a step from classes/data.js reaches them: every number is forced into
// the contract's limits (or, where the contract names none, a limit noted below), an unknown step or
// projectile type is dropped, and an effect in the wrong direction (a negative effect on an ally or
// the caster, a positive one on an enemy) is refused. A primitive returns true when it did its thing,
// or a short reason for the action bar when it could not (no safe spot, no enemy in sight); testers
// and admins also get the engine's own error in that reason (abilities_safety.js withReason).
// Every harmful touch goes through abilities_safety.js canHarm(). A gear spell's `linger` (the ring
// that keeps hurting after the cast) goes through clampLinger() and startLinger().
import { EntityDamageCause, system } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { canHarm, castBlocked, effectName, errorText, isAlly, isFriendlyEffect, isHarmfulEffect, OWNER_PROP, PROJ_TAG, rememberOwner, seesErrors, withReason } from "./abilities_safety.js";
import { blink } from "./abilities_blink.js";
import { fallGrace, setMark } from "./abilities_passive.js";
import { dropShot, summonWolves, trackShot } from "./abilities_summons.js";
import { acExempt } from "../anticheat/movement_exempt.js";

// Spell fireballs are sg:ember_bolt (BP/entities/ember_bolt.json): vanilla's 1.26.50 small fireball
// to look at and in flight (runtime_identifier minecraft:small_fireball, RP/entity/ember_bolt.entity.json)
// and its 5 impact damage, credited to the caster as the shot's owner - but no fire of any kind (owner:
// "make it damage but not land and create fire"): no on_hit catch_fire, impact catch_fire false.
// Vanilla's own minecraft:small_fireball is "is_summonable": false (Dimension.spawnEntity refuses it)
// and the pack leaves it so. Arrow, snowball and wind_charge_projectile are summonable.
export const PROJECTILES = ["minecraft:arrow", "sg:ember_bolt", "minecraft:snowball", "minecraft:wind_charge_projectile"];
// Until the game has loaded that file (a new entity file needs a full game restart, not /reload), a
// refused ember bolt is thrown as a plain arrow rather than not at all - never a burning one (a spell
// shot sets nothing alight); testers are told.
const FALLBACK = { "sg:ember_bolt": { entity: "minecraft:arrow" } };
const MAX_RADIUS = 6; // the contract's aoe limit, also used for effect_area and pull (it names none)
const MAX_FIRE = 8; // the contract's limit on aoe_damage's `fire` (seconds)
const LINGER = { pulses: 3, every: [1, 3], damage: 4 }; // the contract's limits on a spell's `linger`
const MARK_RANGE = 16;
const NOT_TARGETS = ["minecraft:item", "minecraft:xp_orb"];

function num(v, lo, hi, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

function int(v, lo, hi, fallback) {
    return Math.round(num(v, lo, hi, fallback));
}

function projectileId(id) {
    if (typeof id !== "string") return undefined;
    const full = id.includes(":") ? id.toLowerCase() : `minecraft:${id.toLowerCase()}`;
    return PROJECTILES.includes(full) ? full : undefined;
}

/** A step forced into the contract's limits, or undefined when it cannot be used at all. */
export function clampStep(step) {
    switch (step?.type) {
        case "dash":
            return { type: "dash", power: num(step.power, 0.5, 2.5, 1) };
        case "leap":
            return { type: "leap", power: num(step.power, 0.5, 2, 1) };
        case "aoe_damage": {
            const kb = step.knockback === true ? 1 : num(step.knockback, 0, 2, 0); // knockback: no contract limit, 2 here
            const fire = num(step.fire, 0, MAX_FIRE, 0); // optional: seconds each enemy hit burns
            return { type: "aoe_damage", radius: num(step.radius, 1, MAX_RADIUS, 4), damage: num(step.damage, 0, 8, 4), knockback: kb, fire };
        }
        case "projectile": {
            const entity = projectileId(step.entity);
            if (!entity) return undefined;
            return { type: "projectile", entity, speed: num(step.speed, 0.5, 3, 1.5), count: int(step.count, 1, 5, 1), spread: num(step.spread, 0, 30, 0) };
        }
        case "effect_self": {
            const effect = effectName(step.effect);
            if (!isFriendlyEffect(effect)) return undefined; // negative effects only ever go on enemies
            return { type: "effect_self", effect, seconds: num(step.seconds, 1, 20, 5), amplifier: int(step.amplifier, 0, 2, 0) };
        }
        case "effect_area": {
            const effect = effectName(step.effect);
            const target = step.target === "enemies" ? "enemies" : step.target === "allies" ? "allies" : undefined;
            if (!target || (target === "enemies" ? !isHarmfulEffect(effect) : !isFriendlyEffect(effect))) return undefined;
            return {
                type: "effect_area",
                effect,
                target,
                seconds: num(step.seconds, 1, 20, 5),
                amplifier: int(step.amplifier, 0, 2, 0),
                radius: num(step.radius, 1, MAX_RADIUS, 4),
            };
        }
        case "heal":
            return { type: "heal", amount: num(step.amount, 0, 10, 4) };
        case "blink":
            return { type: "blink", distance: num(step.distance, 1, 12, 8) };
        case "pull":
            return { type: "pull", radius: num(step.radius, 1, MAX_RADIUS, 5), power: num(step.power, 0.2, 2, 1) };
        case "mark":
            return { type: "mark", seconds: num(step.seconds, 1, 20, 8) }; // no contract limit: 20 s here
        case "summon_wolf":
            return { type: "summon_wolf", count: int(step.count, 1, 2, 1), seconds: num(step.seconds, 1, 60, 20) }; // 60 s cap here
        default:
            return undefined;
    }
}

// --- geometry --------------------------------------------------------------------------------------

function unit(v) {
    const len = Math.hypot(v.x, v.y, v.z);
    return len < 1e-6 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

// Where the player faces, flat on the ground (looking straight down still has a heading).
function heading(player) {
    const d = player.getViewDirection();
    const len = Math.hypot(d.x, d.z);
    if (len > 1e-3) return { x: d.x / len, z: d.z / len };
    const yaw = (player.getRotation().y * Math.PI) / 180;
    return { x: -Math.sin(yaw), z: Math.cos(yaw) };
}

function rotateY(v, degrees) {
    const a = (degrees * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: v.x * c - v.z * s, y: v.y, z: v.x * s + v.z * c };
}

function entitiesNear(player, radius) {
    return player.dimension.getEntities({ location: player.location, maxDistance: radius, excludeTypes: NOT_TARGETS });
}

function enemiesNear(player, radius) {
    return entitiesNear(player, radius).filter((e) => canHarm(player, e));
}

function alliesNear(player, radius) {
    return player.dimension.getPlayers({ location: player.location, maxDistance: radius }).filter((p) => isAlly(player, p));
}

// Push `entity` along the flat line from `from` (negative strength pulls it towards `from`).
function push(entity, from, strength, lift) {
    const dx = entity.location.x - from.x;
    const dz = entity.location.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    if (entity.typeId === "minecraft:player") acExempt(entity, "move", 40); // pushed or pulled: no movement flag
    entity.applyKnockback({ x: (dx / len) * strength, z: (dz / len) * strength }, lift);
}

function each(list, label, fn) {
    for (const e of list) {
        try {
            fn(e);
        } catch (err) {
            warnThrottled(`classes.ability.${label}`, err); // one odd entity must not stop the rest
        }
    }
}

// --- the primitives ----------------------------------------------------------------------------------

function dash(player, s) {
    const d = heading(player);
    acExempt(player, "move", 40); // the dash is not a speed hack
    player.applyKnockback({ x: d.x * s.power, z: d.z * s.power }, 0.15);
    return true;
}

function leap(player, s) {
    const d = heading(player);
    acExempt(player, "move", 100); // nor the leap a fly / high jump (as long as its fall grace)
    player.applyKnockback({ x: d.x * s.power * 0.9, z: d.z * s.power * 0.9 }, 0.35 + s.power * 0.35);
    fallGrace(player, 100); // the landing does not hurt
    return true;
}

// `fire`: every enemy hit (canHarm already chose them) burns for that long. A decoration: an entity
// that refuses it is still hit and pushed, and so is everyone after it.
function ignite(e, seconds) {
    try {
        e.setOnFire(seconds, true);
    } catch (err) {
        warnThrottled("classes.ability.aoe.fire", err);
    }
}

function aoeDamage(player, s) {
    const from = { ...player.location };
    each(enemiesNear(player, s.radius), "aoe", (e) => {
        // "magic": ability damage, so it never counts as a melee hit for the on-hit passives.
        if (s.damage > 0) e.applyDamage(s.damage, { cause: EntityDamageCause.magic, damagingEntity: player });
        if (s.fire > 0 && e.isValid) ignite(e, s.fire);
        if (s.knockback > 0 && e.isValid) push(e, from, s.knockback, 0.2 + s.knockback * 0.2);
    });
    return true; // a swing that finds nobody is still a swing
}

// --- linger: a gear spell's ring that keeps hurting (CLASSES_CONTRACT.md "Gear") ---------------------

/** A spell's `linger` forced into the contract's limits, or undefined when there is none (or no damage). */
export function clampLinger(linger) {
    if (!linger || typeof linger !== "object") return undefined;
    const damage = num(linger.damage, 0, LINGER.damage, 0);
    if (!(damage > 0)) return undefined;
    return {
        pulses: int(linger.pulses, 1, LINGER.pulses, 1),
        every: num(linger.every, LINGER.every[0], LINGER.every[1], 2),
        damage,
        radius: num(linger.radius, 1, MAX_RADIUS, 4),
    };
}

// One pulse: `damage` to every enemy canHarm allows within `radius` of where the spell was cast. Only
// damage ("magic", like aoe_damage, so no on-hit passive fires): no fire, knockback or effect, no fx,
// no event, no cooldown - nothing that casts or lingers again. A caster who left, died, was frozen,
// went spectator or changed dimension ends the ring.
function lingerPulse(player, dim, at, s) {
    if (castBlocked(player) || player.dimension.id !== dim.id) return false;
    const list = dim.getEntities({ location: at, maxDistance: s.radius, excludeTypes: NOT_TARGETS }).filter((e) => canHarm(player, e));
    each(list, "linger", (e) => e.applyDamage(s.damage, { cause: EntityDamageCause.magic, damagingEntity: player }));
    return true;
}

/**
 * After a gear spell with `linger` was cast (abilities.js): its ring stays where it was cast and pulses
 * `pulses` times, `every` s apart (the first `every` s after the cast). -> the pulses scheduled (0: none).
 */
export function startLinger(player, linger) {
    const s = clampLinger(linger);
    if (!s) return 0;
    const dim = player.dimension;
    const at = { ...player.location };
    const gap = Math.round(s.every * 20);
    let left = s.pulses;
    const run = system.runInterval(() => {
        let going = false;
        try {
            going = lingerPulse(player, dim, at, s);
        } catch (e) {
            warnThrottled("classes.ability.linger", e);
        }
        if (!going || --left <= 0) system.clearRun(run);
    }, gap);
    return s.pulses;
}

// Where a shot starts: 1 block out along its direction, or further while that is still inside the
// caster's own box. Looking steeply down, head + 1 block was ~0.6 above the feet, inside the caster:
// such a shot hits them at once, canHarm cancels it (never the caster) and it is gone before anyone
// sees it fly. Further out along a steep aim is under the feet, inside the block the caster stands
// on, which it would hit at once: such a shot starts in front at chest height instead, just outside
// the caster's box, and still flies where they look. Inside a wall is fine - the shot hits the wall,
// as any shot would.
const BODY_HALF = 0.5; // half a player's width (0.3) + about half a fireball (0.31) and a margin
const MIN_ABOVE_FEET = 0.3;
const CHEST = 1.1; // above the feet
const FRONT = BODY_HALF + 0.3; // from the caster's middle, flat
function launchPoint(player, head, d) {
    const feet = player.location;
    const exits = [];
    if (Math.abs(d.x) > 1e-6) exits.push(BODY_HALF / Math.abs(d.x));
    if (Math.abs(d.z) > 1e-6) exits.push(BODY_HALF / Math.abs(d.z));
    if (d.y < -1e-6) exits.push((head.y - feet.y + 0.2) / -d.y);
    else if (d.y > 1e-6) exits.push(0.4 / d.y);
    const out = Math.min(2.5, Math.max(1, Math.min(...exits) + 0.05));
    const at = { x: head.x + d.x * out, y: head.y + d.y * out, z: head.z + d.z * out };
    if (at.y >= feet.y + MIN_ABOVE_FEET) return at;
    const len = Math.hypot(d.x, d.z);
    const f = len > 0.05 ? { x: d.x / len, z: d.z / len } : heading(player); // straight down: where they face
    return { x: feet.x + f.x * FRONT, y: feet.y + CHEST, z: feet.z + f.z * FRONT };
}

// shoot() through the projectile component, with the caster as its owner first (the game credits
// the caster), or a plain impulse when there is no component or shoot() is refused.
// -> undefined when it flies, or the error when nothing could move it.
function launch(player, e, velocity) {
    let proj;
    try {
        proj = e.getComponent("minecraft:projectile");
    } catch (err) {
        warnThrottled("classes.ability.projectile.component", err);
    }
    if (proj) {
        try {
            proj.owner = player;
        } catch (err) {
            warnThrottled("classes.ability.projectile.owner", err); // the hit filter goes by the shot's record
        }
        try {
            proj.shoot(velocity, { uncertainty: 0 });
            return undefined;
        } catch (err) {
            warnThrottled("classes.ability.projectile.shoot", err);
        }
    }
    try {
        e.applyImpulse(velocity);
        return undefined;
    } catch (err) {
        return err;
    }
}

function spawnShot(player, type, at) {
    try {
        return { e: player.dimension.spawnEntity(type, at) };
    } catch (err) {
        warnThrottled("classes.ability.projectile", err);
        return { err };
    }
}

// One shot. Only the spawn decides whether a shot exists; what follows are decorations, each in its
// own guard, so one refusal never throws away a projectile that is already in the world. Two of them
// the safety rules cannot do without, and without either the shot is removed again (never left
// flying unowned): PROJ_TAG (the restart sweep knows a shot by it, the hit filter falls back to it)
// and a launch (an unlaunched fireball hangs in the air). The hit filter and relics.js know a shot by
// its record first (trackShot: by id, which still works once the game removed the shot). A refused
// owner property is kept in memory (abilities_safety.js rememberOwner); an untracked shot is removed
// by the next sweep (1 s).
// -> { ok: true, fallback? } | { ok: false, err }
function throwOne(player, s, d, head) {
    const at = launchPoint(player, head, d);
    let { e, err } = spawnShot(player, s.entity, at);
    const alt = e ? undefined : FALLBACK[s.entity];
    if (alt) ({ e } = spawnShot(player, alt.entity, at)); // report the first refusal, not the fallback's
    if (!e) return { ok: false, err };
    const drop = (why) => {
        warnThrottled("classes.ability.projectile", why);
        dropShot(e);
        return { ok: false, err: why };
    };
    try {
        e.addTag(PROJ_TAG);
    } catch (why) {
        return drop(why);
    }
    try {
        e.setDynamicProperty(OWNER_PROP, player.id);
    } catch (why) {
        warnThrottled("classes.ability.projectile.owner", why);
        rememberOwner(e, player.id);
    }
    try {
        trackShot(e, player.id); // its record: the hit handlers know it by id once the game removed it
    } catch (why) {
        warnThrottled("classes.ability.projectile.track", why);
    }
    const why = launch(player, e, { x: d.x * s.speed, y: d.y * s.speed, z: d.z * s.speed });
    if (why) return drop(why);
    return { ok: true, fallback: alt ? { entity: alt.entity, err } : undefined };
}

function projectile(player, s) {
    const head = player.getHeadLocation();
    const dir = unit(player.getViewDirection());
    let shot = 0;
    let why;
    let fallback;
    for (let i = 0; i < s.count; i++) {
        const angle = s.count === 1 ? 0 : -s.spread + (2 * s.spread * i) / (s.count - 1);
        const res = throwOne(player, s, rotateY(dir, angle), head);
        if (res.ok) {
            shot++;
            fallback ??= res.fallback;
        } else why ??= res.err;
    }
    if (fallback && seesErrors(player)) {
        try {
            player.sendMessage(`§8[SkyGen test] §7${s.entity} could not be spawned (${errorText(fallback.err, 90)}), so ${fallback.entity} was thrown instead.`);
        } catch {
            // the tester left
        }
    }
    return shot > 0 ? true : withReason(player, "Nothing could be thrown here.", why);
}

// A stronger effect, or the same one lasting longer (a class stat - classes/index.js gives those for
// ~11 days - a potion, a beacon), is left alone: re-adding ours would cut it short.
function addEffect(entity, s, particles) {
    const ticks = Math.round(s.seconds * 20);
    const cur = entity.getEffect(s.effect);
    if (cur && (cur.amplifier > s.amplifier || (cur.amplifier === s.amplifier && cur.duration >= ticks))) return;
    entity.addEffect(s.effect, ticks, { amplifier: s.amplifier, showParticles: particles });
}

function effectSelf(player, s) {
    addEffect(player, s, true);
    return true;
}

function effectArea(player, s) {
    const list = s.target === "enemies" ? enemiesNear(player, s.radius) : alliesNear(player, s.radius);
    each(list, "effect_area", (e) => addEffect(e, s, true));
    return true;
}

function heal(player, s) {
    const health = player.getComponent("minecraft:health");
    if (!health) return "You cannot be healed.";
    health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + s.amount));
    return true;
}

function pull(player, s) {
    const to = { ...player.location };
    each(enemiesNear(player, s.radius), "pull", (e) => {
        const dist = Math.hypot(e.location.x - to.x, e.location.z - to.z);
        push(e, to, -Math.min(s.power, dist * 0.35), 0.2); // never flung past the caster
    });
    return true;
}

function mark(player, s) {
    if (typeof player.getEntitiesFromViewDirection !== "function") return "Nothing in sight.";
    const hits = player.getEntitiesFromViewDirection({ maxDistance: MARK_RANGE, excludeTypes: NOT_TARGETS });
    const target = hits.map((h) => h.entity).find((e) => canHarm(player, e));
    if (!target) return "No enemy in sight.";
    setMark(player, target, s.seconds);
    try {
        const l = target.location;
        player.dimension.spawnParticle("minecraft:villager_angry", { x: l.x, y: l.y + 2, z: l.z });
    } catch {
        // decoration only
    }
    return true;
}

const PRIMS = {
    dash,
    leap,
    aoe_damage: aoeDamage,
    projectile,
    effect_self: effectSelf,
    effect_area: effectArea,
    heal,
    blink,
    pull,
    mark,
    summon_wolf: summonWolves,
};

/**
 * Run an ability's steps in order. A step that fails before any other step worked cancels the cast
 * (no cooldown is spent on a blink with nowhere to go); a later failure leaves the cast standing and
 * comes back as `note` (abilities.js shows it to testers).
 * -> { ok: true, note? } | { ok: false, reason }
 */
export function runSteps(player, steps) {
    let any = false;
    let reason;
    for (const raw of Array.isArray(steps) ? steps.slice(0, 4) : []) {
        const s = clampStep(raw);
        if (!s) {
            warnThrottled("classes.ability.step", new Error(`unusable ability step ${JSON.stringify(raw)}`));
            continue;
        }
        let res;
        try {
            res = PRIMS[s.type](player, s);
        } catch (e) {
            warnThrottled(`classes.ability.${s.type}`, e);
            res = withReason(player, "That did not work.", e);
        }
        if (res === true) any = true;
        else if (!any) return { ok: false, reason: typeof res === "string" ? res : "That did not work." };
        else reason ??= typeof res === "string" ? res : "That did not work.";
    }
    if (!any) return { ok: false, reason: reason ?? "Nothing happened." };
    return reason ? { ok: true, note: reason } : { ok: true };
}

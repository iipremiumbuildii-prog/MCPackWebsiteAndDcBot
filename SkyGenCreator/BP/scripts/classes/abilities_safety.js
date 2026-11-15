// classes/abilities_safety.js - who a class ability may touch, and whether a player may cast at all.
// Every harmful thing an ability does (damage, knockback, a pull, a negative effect, a mark, the
// hits of its wolves and projectiles) asks canHarm() first. It reuses the pack's own rules, so an
// ability can never do what the player could not do with a sword:
//   * hostile mobs (type family "monster") - the same line plots/protect.js draws for visitors;
//   * a player only where PvP is on for BOTH sides: the region "pvp" flag at each player's feet,
//     exactly world/combat.js's pvpOff() (a plot is no-PvP only while it is paid closed, and that
//     IS the flag, see plots/plots.js syncPvp), and duels: a duellist is only ever hit by, or hits,
//     another duellist;
//   * never the caster, a team-mate (social/teams.js sameTeam), a creative or spectator player,
//     vanished staff or a player frozen by staff, and never a summoned class wolf.
// Allies (effect_area "allies") are the caster, their team and the players trusted on their plot.
// Everything here only READS the world, so it is safe inside a before-event.
import { GameMode } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { plotKeyOf } from "../plots/keys.js";
import { cfg as plotCfg, isTrusted, slotOf } from "../plots/plots.js";
import { inDuel } from "../pvp/duels.js";
import { sameTeam } from "../social/teams.js";
import { isVanished } from "../staff/config.js";
import { isFrozen } from "../staff/control.js";
import { regionFlag } from "../world/regions.js";
import { isTester } from "./testers.js";

export const SUMMON_TAG = "sg_cls_wolf"; // on every wolf an ability summoned
export const PROJ_TAG = "sg_cls_proj"; // on every projectile an ability shot
export const OWNER_PROP = "sg:cls_owner"; // entity dynamic property: the caster's player id

// The contract's negative effects: the only ones that may go on an enemy.
export const HARMFUL = new Set(["slowness", "weakness", "poison", "blindness", "levitation", "wither"]);
// Never put on the caster or an ally (the contract's list plus vanilla's other harmful effects).
const NEVER_FRIENDLY = new Set([
    ...HARMFUL,
    "instant_damage",
    "fatal_poison",
    "hunger",
    "nausea",
    "mining_fatigue",
    "darkness",
    "bad_omen",
    "raid_omen",
    "trial_omen",
    "infested",
    "oozing",
    "weaving",
    "wind_charged",
]);

/** "minecraft:Speed" -> "speed"; "" for nothing usable. */
export function effectName(id) {
    if (typeof id !== "string") return "";
    const name = id.trim().toLowerCase().replace(/^minecraft:/, "");
    return /^[a-z_]+$/.test(name) ? name : "";
}

export function isHarmfulEffect(id) {
    return HARMFUL.has(effectName(id));
}

export function isFriendlyEffect(id) {
    const name = effectName(id);
    return !!name && !NEVER_FRIENDLY.has(name);
}

function gameModeOf(player) {
    try {
        return player.getGameMode();
    } catch {
        return undefined;
    }
}

function healthOf(entity) {
    try {
        return entity.getComponent("minecraft:health")?.currentValue;
    } catch {
        return undefined;
    }
}

/** Why this player may not use abilities right now (a line for the action bar), or undefined. */
export function castBlocked(player) {
    if (!player?.isValid) return "You are not here.";
    if (gameModeOf(player) === GameMode.Spectator) return "No abilities in spectator.";
    if (isFrozen(player.id)) return "You are frozen by staff.";
    const hp = healthOf(player);
    if (hp !== undefined && hp <= 0) return "You are dead.";
    return undefined;
}

function hasTag(entity, tag) {
    try {
        return entity.hasTag(tag);
    } catch {
        return false;
    }
}

export function isOurSummon(entity) {
    return !!entity && hasTag(entity, SUMMON_TAG);
}

/** A shot an ability threw? By its id first (still works once the shot is gone), then by PROJ_TAG. */
export function isOurProjectile(entity) {
    return !!entity && (isAbilityShot(entity) || hasTag(entity, PROJ_TAG));
}

// --- ability shots, by id ---------------------------------------------------------------------------
// Every shot an ability threw: entity id -> { entity, ownerId, until (tick), doneAt? (tick) }.
// An ember bolt removes itself on impact (remove_on_hit) before its hit events arrive, and a
// removed entity only still answers .id and .typeId (index.d.ts): its PROJ_TAG and OWNER_PROP are out
// of reach. So a shot is known, and attributed, by its id first. abilities_summons.js records a shot
// as it is thrown (trackShot), forgets it a little after its hit - once every hit handler of that
// tick (its block and entity hit, relics.js) had its turn - and its sweep prunes the rest.
const shots = new Map();

function idOf(entityOrId) {
    if (typeof entityOrId === "string") return entityOrId;
    try {
        return entityOrId?.id;
    } catch {
        return undefined;
    }
}

/** Remember a shot `ownerId` just threw, until tick `until` (abilities_summons.js trackShot). */
export function recordShot(entity, ownerId, until) {
    shots.set(entity.id, { entity, ownerId, until });
}

/** The record of an ability's shot (the projectile, or its id), or undefined. */
export function shotOf(projectileOrId) {
    const id = idOf(projectileOrId);
    return id === undefined ? undefined : shots.get(id);
}

/** Is this projectile (or id) a shot an ability threw? Also true for one the game already removed. */
export function isAbilityShot(projectileOrId) {
    return shotOf(projectileOrId) !== undefined;
}

/** The caster (player id) of an ability's shot (the projectile, or its id), or undefined. */
export function shotOwnerOf(projectileOrId) {
    return shotOf(projectileOrId)?.ownerId;
}

export function forgetShot(projectileOrId) {
    shots.delete(idOf(projectileOrId));
}

/** [id, record] of every shot on record (a copy: the caller may forget some as it goes). */
export function shotEntries() {
    return [...shots];
}

// An ability wolf or shot whose OWNER_PROP could not be written (the engine refused the dynamic
// property) is attributed from memory instead: entity id -> { entity, ownerId }. Memory does not
// survive a script restart, and neither do such entities: abilities_summons.js summonSweep() removes
// every tagged shot it no longer tracks and every wolf whose owner it cannot find.
const memOwners = new Map();

/** Attribute `entity` to `ownerId` from memory (its OWNER_PROP could not be written). */
export function rememberOwner(entity, ownerId) {
    memOwners.set(entity.id, { entity, ownerId });
}

/** Let go of `entity`'s memory entry - or, with no argument, of every entity that is gone. */
export function forgetOwner(entity) {
    try {
        if (entity) memOwners.delete(entity.id);
        else for (const [id, m] of memOwners) if (!m.entity.isValid) memOwners.delete(id);
    } catch {
        // a half-gone entity: the next sweep's pass without an argument clears it
    }
}

/** The player id an ability wolf or projectile belongs to, or undefined. A shot: its record first. */
export function ownerIdOf(entity) {
    const shooter = shotOwnerOf(entity);
    if (shooter !== undefined) return shooter;
    try {
        const id = entity?.getDynamicProperty(OWNER_PROP);
        if (typeof id === "string") return id;
    } catch {
        // unreadable: memory below
    }
    try {
        return memOwners.get(entity?.id)?.ownerId;
    } catch {
        return undefined;
    }
}

// --- why a cast failed ------------------------------------------------------------------------------

/** May this player see the engine's own reason when an ability fails (testers.js testers, pack admins)? */
export function seesErrors(player) {
    try {
        return isTester(player) || isAdmin(player);
    } catch {
        return false;
    }
}

// The engine's part of an action-bar failure line: a phone's action bar is narrow.
const REASON_MAX = 60;

/** An error as one short line: "EntitySpawnError: ..." (no colour codes, at most `max` characters). */
export function errorText(err, max = REASON_MAX) {
    const name = typeof err?.name === "string" && err.name !== "Error" ? `${err.name}: ` : "";
    const msg = String(err?.message ?? err ?? "").replace(/§./g, "").replace(/\s+/g, " ").trim();
    const text = `${name}${msg}` || "unknown error";
    return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/**
 * A failure line for the action bar. Testers and admins also get the engine's reason, short (60) and
 * in light grey (§8 is too dark to read there), so they can report it (the content log is not always
 * at hand); everyone else gets the friendly line alone.
 */
export function withReason(player, line, err) {
    return err && seesErrors(player) ? `${line} §7(${errorText(err)})` : line;
}

export function isHostile(entity) {
    try {
        return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily("monster");
    } catch {
        return false;
    }
}

// world/combat.js pvpOff(): a region at the player's feet with pvp switched off.
function pvpOff(player) {
    try {
        return regionFlag(player.dimension, player.location, "pvp") === false;
    } catch {
        return false;
    }
}

/** May these two players hurt each other here, right now? */
export function pvpAllowed(a, b) {
    const da = inDuel(a);
    const db = inDuel(b);
    if (da || db) return da && db; // duellists fight duellists, never bystanders
    return !pvpOff(a) && !pvpOff(b);
}

function isPlayer(entity) {
    return entity?.typeId === "minecraft:player";
}

/** May `caster`'s ability damage, push or debuff `target`? */
export function canHarm(caster, target) {
    if (!caster || !target?.isValid) return false;
    if (target.id === caster.id) return false;
    if (isPlayer(target)) {
        const mode = gameModeOf(target);
        if (mode === GameMode.Creative || mode === GameMode.Spectator) return false;
        if (isVanished(target) || isFrozen(target.id)) return false;
        if (sameTeam(caster, target)) return false;
        return pvpAllowed(caster, target);
    }
    if (isOurSummon(target)) return false;
    return isHostile(target);
}

// Trusted on the caster's own plot (or their team's) - the plot holder decided they are friends.
function trustedBy(caster, other) {
    try {
        if (plotCfg().enabled === false) return false;
        const slot = slotOf(plotKeyOf(caster.id));
        return !!slot && isTrusted(slot, other.id);
    } catch {
        return false;
    }
}

/** Is `other` one of `caster`'s allies (self, team, trusted) for a friendly area effect? */
export function isAlly(caster, other) {
    if (!caster || !isPlayer(other) || !other.isValid) return false;
    if (other.id === caster.id) return true;
    if (gameModeOf(other) === GameMode.Spectator || isVanished(other)) return false;
    return sameTeam(caster, other) || trustedBy(caster, other);
}

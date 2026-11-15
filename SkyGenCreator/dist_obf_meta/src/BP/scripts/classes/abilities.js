// classes/abilities.js - casting class abilities.
//
// Trigger: holding the Oath Sigil (sg:class_sigil, every member gets one on joining) or the player's
// own class weapon (classById(getClassId(p)).weapon.id - a Free Will player uses their own class's;
// a weapon whose base is a bow, crossbow or trident is left to shoot, its class casts with the sigil)
// or any weapon in the class's gear ladder (data.js `gear`, gear_pieces.js):
//   use (right-click / tap, in the air or on a block)  -> active #1, or the item's own spell
//   sneak + use                                         -> active #2, once "ability2" is unlocked
// A gear weapon with its own spell (gear_pieces.js gearSpellOf: Cinderscribe's Runeflame Staff and
// Staff of the Unburnt) casts that spell on a plain use instead of active #1, with the spell's own
// cooldown, name and "ready" line, and the same cast rules - once the member's class has reached
// the item's rung (a staff handed over early says "Cinderstorm unlocks at class level 30").
// What may be cast comes from state.js activeAbilities() (Free Will aware). Both use events are
// AFTER events, and one press can fire both, so a use within USE_GAP_TICKS of the last is ignored
// (the world/floating_item.js guard).
// Testers (the Owner and Admin ranks, testers.js) holding ANOTHER class's weapon cast that class's
// two actives with it (or the item's own spell), unlocked, to try them out; such a cast counts for
// no quest.
//
// Cooldowns are per player per ability (or spell), in memory and kept across a relog (a relog is not a reset).
// The action bar says "Bulwark 12s" when a cast is refused for its cooldown, "Bulwark 30s" when it is
// cast and "Bulwark ready" once, when it comes back. Testers and admins also see the engine's error
// when a cast fails, and a later step's failure after a cast (abilities_safety.js withReason).
// Every line asks the HUD to stand aside
// (hud/hud.js suspendHud, as world/combat.js and koth/ do) and refusals are throttled.
//
// A cast: castBlocked() (spectator, frozen by staff, dead) -> cooldown -> the steps
// (abilities_prims.js; a cast whose first step cannot work - a blink with nowhere to land - costs no
// cooldown) -> fx (particle + sound) -> a paid class's cosmetic particle trail -> a gear spell's
// linger (its ring keeps hurting where it was cast: abilities_prims.js startLinger) -> the cooldown ->
// emitClassEvent(player, "ability", { id }).
//   abilities_safety.js   who may be hit (PvP, teams, duels, staff) and who may cast
//   abilities_prims.js    the active primitives     abilities_blink.js    blink
//   abilities_summons.js  wolves + projectiles       abilities_passive.js  passives, mark, fall grace
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { suspendHud } from "../hud/hud.js";
import { initPassives } from "./abilities_passive.js";
import { runSteps, startLinger } from "./abilities_prims.js";
import { castBlocked, seesErrors } from "./abilities_safety.js";
import { initSummons } from "./abilities_summons.js";
import { classById } from "./data.js";
import { gearSpellPiece, isGearWeapon, rungReached, unlockText } from "./gear_pieces.js";
import { activeAbilities, emitClassEvent, getClassId, getClassState } from "./state.js";
import { testerClassOf } from "./testers.js";

export const SIGIL_ID = "sg:class_sigil"; // = classes/items.js SIGIL_ID
// A class weapon built on one of these shoots when used, so it does not cast (the sigil does).
const SHOOTERS = new Set(["minecraft:bow", "minecraft:crossbow", "minecraft:trident"]);
const USE_GAP_TICKS = 10;
const NOTICE_GAP_TICKS = 10;
const BAR_TICKS = 40;
const READY_SWEEP_TICKS = 10;
const TRAIL_TICKS = 20;
const DEFAULT_COOLDOWN = 20;

const lastUse = new Map(); // player.id -> tick of the last use that counted
const lastNotice = new Map(); // player.id -> tick of the last refusal line
const cooldowns = new Map(); // player.id -> Map(ability id -> { until (tick), name })

// --- the action bar -----------------------------------------------------------------------------------

function bar(player, text) {
    try {
        suspendHud(player, BAR_TICKS);
        player.onScreenDisplay.setActionBar(text);
    } catch (e) {
        warnThrottled("classes.ability.bar", e);
    }
}

// Refusals (cooldown, locked, frozen): at most one line per NOTICE_GAP_TICKS.
function notice(player, text) {
    const now = system.currentTick;
    if (now - (lastNotice.get(player.id) ?? -1000) < NOTICE_GAP_TICKS) return;
    lastNotice.set(player.id, now);
    bar(player, text);
}

// --- cooldowns ----------------------------------------------------------------------------------------

export function cooldownOf(def) {
    const n = Number(def?.cooldown);
    return Number.isFinite(n) ? Math.min(600, Math.max(1, Math.round(n))) : DEFAULT_COOLDOWN;
}

/** Whole seconds until `abilityId` may be cast again by this player (0 = ready). */
export function cooldownLeft(player, abilityId) {
    const left = (cooldowns.get(player.id)?.get(abilityId)?.until ?? 0) - system.currentTick;
    return left > 0 ? Math.ceil(left / 20) : 0;
}

function startCooldown(player, def) {
    let mine = cooldowns.get(player.id);
    if (!mine) cooldowns.set(player.id, (mine = new Map()));
    mine.set(def.id, { until: system.currentTick + cooldownOf(def) * 20, name: def.name ?? def.id });
}

/** Admin / reset / tests: every cooldown of this player (or everyone) gone. */
export function clearCooldowns(playerId) {
    if (playerId === undefined) cooldowns.clear();
    else cooldowns.delete(playerId);
}

// One "ready" line per ability as it comes back, for players who are online.
function readySweep() {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        const mine = cooldowns.get(player.id);
        if (!mine) continue;
        const ready = [];
        for (const [id, cd] of mine) {
            if (cd.until > now) continue;
            mine.delete(id);
            ready.push(`§a${cd.name} ready`);
        }
        if (!mine.size) cooldowns.delete(player.id);
        if (ready.length) bar(player, ready.join(" §8| "));
    }
}

// --- fx -----------------------------------------------------------------------------------------------

function playFx(player, fx) {
    const at = player.location;
    const where = { x: at.x, y: at.y + 1, z: at.z };
    if (typeof fx?.particle === "string") {
        try {
            player.dimension.spawnParticle(fx.particle, where);
        } catch (e) {
            warnThrottled("classes.ability.particle", e);
        }
    }
    if (typeof fx?.sound === "string") {
        try {
            player.dimension.playSound(fx.sound, where);
        } catch (e) {
            warnThrottled("classes.ability.sound", e);
        }
    }
}

// Paid classes: their cosmetic particle follows the caster for a second (one puff when trail is off).
function cosmeticTrail(player) {
    const c = classById(getClassId(player));
    const particle = c?.paid ? c.cosmetic?.particle : undefined;
    if (typeof particle !== "string") return;
    const puff = () => {
        const l = player.location;
        player.dimension.spawnParticle(particle, { x: l.x, y: l.y + 0.3, z: l.z });
    };
    try {
        puff();
    } catch (e) {
        return warnThrottled("classes.ability.trail", e);
    }
    if (!c.cosmetic.trail) return;
    let left = TRAIL_TICKS / 2;
    const run = system.runInterval(() => {
        try {
            if (!player.isValid || --left < 0) return system.clearRun(run);
            puff();
        } catch (e) {
            system.clearRun(run);
            warnThrottled("classes.ability.trail", e);
        }
    }, 2);
}

// --- casting ------------------------------------------------------------------------------------------

/** Is `typeId` something this player casts with (the sigil, their own class weapon or a weapon of their class's gear)? */
export function isCastingItem(player, typeId) {
    if (!typeId) return false;
    const id = getClassId(player);
    if (!id) return false;
    if (typeId === SIGIL_ID) return true;
    const c = classById(id);
    const weapon = c?.weapon;
    if (typeId === weapon?.id) return !SHOOTERS.has(weapon.base);
    return isGearWeapon(c, typeId);
}

/** A tester's actives for another class's weapon in hand (testers.js), or undefined. */
export function testActives(player, typeId) {
    const id = testerClassOf(player, typeId, getClassId(player));
    const c = id ? classById(id) : undefined;
    if (!c || (typeId === c.weapon?.id && SHOOTERS.has(c.weapon.base))) return undefined; // a bow shoots
    const list = (c.abilities ?? []).filter((a) => a.kind === "active");
    return list.length ? list : undefined;
}

/**
 * The own spell of the item `typeId` (gear_pieces.js gearSpellPiece) -> { spell, locked? } | undefined.
 * A member's comes from their own class's gear and is `locked` (the unlock text) until their class
 * reaches that item's rung: a staff handed over by another player (or a spare from the armory) never
 * skips the ladder. A tester's (`tester`) comes from the gear of the class the item belongs to, never locked.
 */
export function itemSpell(player, typeId, tester = false) {
    if (!typeId) return undefined;
    const mine = getClassId(player);
    const id = tester ? testerClassOf(player, typeId, mine) : mine;
    const piece = id ? gearSpellPiece(classById(id), typeId) : undefined;
    if (!piece) return undefined;
    if (tester || rungReached(piece.at, getClassState(player))) return { spell: piece.spell };
    return { spell: piece.spell, locked: unlockText(piece.at) };
}

/**
 * Cast active #1 (slot 0) or #2 (slot 1). -> { ok: true, id } | { ok: false, reason, left? }
 * Exported for tests and for anything else that wants to cast (a menu button, say). `testList` is a
 * tester's list (testActives): cast from it instead, and tell no quest. `typeId`, the item used: in
 * slot 0 an item with its own spell (itemSpell) casts that spell instead of active #1 (below the
 * item's rung: refused with the unlock notice, reason "locked").
 */
export function useAbility(player, slot, testList = undefined, typeId = undefined) {
    const blocked = castBlocked(player);
    if (blocked) {
        notice(player, `§c${blocked}`);
        return { ok: false, reason: "blocked" };
    }
    const list = testList ?? activeAbilities(player) ?? [];
    const own = slot === 0 ? itemSpell(player, typeId, !!testList) : undefined;
    if (own?.locked) {
        notice(player, `§7${own.spell.name ?? own.spell.id} unlocks §f${own.locked}`);
        return { ok: false, reason: "locked" };
    }
    const def = own?.spell ?? list[slot];
    if (!def) {
        if (slot === 1 && list.length) notice(player, "§7Ability 2 unlocks after §fAct I");
        return { ok: false, reason: slot === 1 && list.length ? "locked" : "none" };
    }
    const name = def.name ?? def.id;
    const left = cooldownLeft(player, def.id);
    if (left > 0) {
        notice(player, `§c${name} §f${left}s`);
        return { ok: false, reason: "cooldown", left };
    }
    const res = runSteps(player, def.steps);
    if (!res.ok) {
        notice(player, `§c${name}: §7${res.reason}`);
        return { ok: false, reason: res.reason };
    }
    playFx(player, def.fx);
    cosmeticTrail(player);
    // A gear spell's ring may keep hurting where it was cast (Runeflame Circle). Gear spells only: an
    // ability never lingers, so no Free Will pick can carry one (CLASSES_CONTRACT.md "Gear").
    if (own && def.linger) startLinger(player, def.linger);
    startCooldown(player, def);
    lastNotice.set(player.id, system.currentTick);
    // A later step that failed (Skyshot's arrows after its leap) is shown to testers only.
    const note = res.note && seesErrors(player) ? ` §7| ${res.note}` : ""; // §7: §8 is too dark on a phone
    bar(player, `§e${name} §f${cooldownOf(def)}s${note}`);
    if (!testList) emitClassEvent(player, "ability", { id: def.id });
    return { ok: true, id: def.id };
}

function onUse(player, typeId) {
    if (player?.typeId !== "minecraft:player") return;
    const own = isCastingItem(player, typeId);
    const test = own ? undefined : testActives(player, typeId);
    if (!own && !test) return;
    const now = system.currentTick;
    if (now - (lastUse.get(player.id) ?? -1000) < USE_GAP_TICKS) return;
    lastUse.set(player.id, now);
    useAbility(player, player.isSneaking ? 1 : 0, test, typeId);
}

let started = false;

export function initAbilities() {
    if (started) return;
    started = true;
    world.afterEvents.itemUse.subscribe(safe("classes.ability.use", (ev) => onUse(ev.source, ev.itemStack?.typeId)));
    world.afterEvents.playerInteractWithBlock.subscribe(
        safe("classes.ability.useOn", (ev) => {
            if (!ev.isFirstEvent) return; // repeats while the button is held
            onUse(ev.player, (ev.beforeItemStack ?? ev.itemStack)?.typeId);
        }),
    );
    world.afterEvents.playerLeave.subscribe((ev) => {
        lastUse.delete(ev.playerId);
        lastNotice.delete(ev.playerId);
        const mine = cooldowns.get(ev.playerId); // running cooldowns stay: a relog is not a reset
        if (mine) for (const [id, cd] of mine) if (cd.until <= system.currentTick) mine.delete(id);
        if (mine && !mine.size) cooldowns.delete(ev.playerId);
    });
    every(READY_SWEEP_TICKS, "classes.ability.ready", readySweep);
    initPassives();
    initSummons();
}

// plots/protect.js — the protection a plot space needs that its region flags cannot express.
//
// A space region is build:false plus the plot's people (the holder, or every member of the team
// that holds it) and the trusted list as owners, which stops a stranger breaking or placing. It
// does NOT stop them OPENING things: world/protect.js only blocks an empty-handed interaction when
// the region sets interact:false, and that flag has no owner exemption, so turning it on would
// lock the holder out of their own chests. It also checks the NEIGHBOUR cell for an item-in-hand
// click, so a chest on the space's border can be opened from the road. What a VISITOR (not a
// member, not trusted, not an admin) may use is therefore decided here, by the block they click:
//   OPEN plot (the normal state): doors, trapdoors, fence gates, buttons and levers, with an EMPTY
//     hand - that is what touring somebody's build is. An item in hand may be a bucket, flint and
//     steel or an axe used against the door, so it is refused. Every other block is refused:
//     containers, gens (their panel too, even a gen that stands as a door or button), crafting
//     blocks, signs, repeaters, note blocks, beds, jukeboxes, flower pots...
//   CLOSED plot (the owner paid for it - lock.js): nothing at all, and no bow, crossbow, trident,
//     snowball, egg, wind charge, fishing rod or splash/lingering potion while standing inside.
//     Visitors can still walk in.
// Every one of those refusals holds on the repeats that fire while the use button is held, too.
// This runs before the gens module (PRIORITY.GENS - 2), so a refused tap never opens a gen panel.
//
// On every plot, open or closed, a visitor also may not hurt the animals, pets, villagers or armour
// stands on it (monsters are fair game), nor pick up items lying on it (a gen's output, the owner's
// overflow). Both use the 2.11 beta's cancellable entityHurt / entityItemPickup before events and
// are skipped on a runtime without them. No explosion breaks a block inside a space.
//
// Gens: the gens module asks the hooks registered here before it refuses a break or a claim, so
// on a TEAM plot members may mine (and "Claim All Gens" may claim) each other's gens while the
// team's "Share gens" rule is on, and someone trusted on a plot may mine the gens of its people.
//
// PvP is on on every OPEN plot and off only while it is CLOSED (keys.js rulesOf). A closed plot's
// no-PvP is the region's pvp flag (plots.js syncPvp), which world/protect.js enforces with
// weakness on everyone standing in the space. That cannot reach an attacker standing on the road,
// nor stop an arrow shot OUT of the plot, so a player-on-player hit where either of the two stands
// on a closed plot is also cancelled in the entityHurt before event (the 2.11 beta; a runtime
// without it gives the damage back afterwards instead, which cannot undo a killing blow).
//
// What this still CANNOT stop, because the API has no event for it: a piston pushing blocks in
// from the road, water or lava flowing across the border, farmland being trampled, a mob griefing
// the build, pressure plates (stepped on, or items dropped on a wooden one), or an arrow, trident
// or wind charge sent in from OUTSIDE a closed plot (the road, a neighbouring plot) pressing a
// button or flipping a door, trapdoor, gate or lever: the shot guard below only sees where the
// thrower stands, and projectileHitBlock is after-only. lock.js tells the paying owner so.
import { system, world } from "@minecraft/server";
import { onInteractBefore, onItemUseBefore, PRIORITY, safe, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { info } from "../core/ui.js";
import { addClaimAccessCheck } from "../gens/actions.js";
import { addMineAccessCheck } from "../gens/mine.js";
import { getGen } from "../gens/storage.js";
import { displayName, isMember, isTeamKey, roleOn, rulesOf } from "./keys.js";
import { closedLeftMs, fmtLeft } from "./lock.js";
import { cfg, plotAt } from "./plots.js";

const WARN_TICKS = 40; // two seconds between refusals, per player, so tapping does not flood chat
const refusedAt = new Map();

// What a visitor may use on an OPEN plot: vanilla blocks only (a gen stands as sg:genblock_<id>).
// Oak's ids have no wood prefix (minecraft:trapdoor, minecraft:fence_gate, minecraft:wooden_door);
// every other wood, iron and copper one ends in these.
const USE_BLOCK = /^minecraft:(?:lever|trapdoor|fence_gate|[a-z0-9_]+_(?:door|trapdoor|fence_gate|button))$/;

// What a visitor may not shoot, throw or cast while standing on a CLOSED plot: each one can press
// a button, toggle a door or drag something off the plot without a single block click, and a
// splash or lingering potion is PvP by effect (poison, slowness) that no hurt event can cancel.
const SHOTS = /^minecraft:(?:bow|crossbow|trident|snowball|egg|blue_egg|brown_egg|wind_charge|fishing_rod|splash_potion|lingering_potion)$/;

export function isUseBlock(typeId) {
    return typeof typeId === "string" && USE_BLOCK.test(typeId);
}

/** A member, someone trusted, or an admin. Nobody else may touch what is inside a space. */
export function mayUsePlot(player, slot) {
    if (!slot?.ownerId) return true; // a free space holds nobody's belongings
    if (roleOn(slot, player.id) !== "visitor") return true;
    return isAdmin(player);
}

/** The space at `location` when `player` is a visitor there (plots on), else undefined. */
function visitedPlotAt(player, dimension, location) {
    if (player?.typeId !== "minecraft:player" || !dimension || !location || cfg().enabled === false) return undefined;
    const slot = plotAt(dimension, location);
    return slot && !mayUsePlot(player, slot) ? slot : undefined;
}

// Read-only context: the message goes out on the next tick, at most once per WARN_TICKS.
function refuse(player, text) {
    const now = system.currentTick;
    if (now - (refusedAt.get(player.id) ?? -1000) < WARN_TICKS) return;
    refusedAt.set(player.id, now);
    system.run(() => {
        if (player.isValid) info(player, text);
    });
}

// Read-only: these run inside the break BEFORE event and the claim action.
function gensShared(slot, rec, playerId) {
    return isTeamKey(slot.ownerId) && isMember(playerId, slot.ownerId) && isMember(rec.o, slot.ownerId) && rulesOf(slot.ownerId).shareGens;
}

function mineAllowed(player, rec, dimension, pos) {
    if (!dimension || !pos || !rec?.o || cfg().enabled === false) return false;
    const slot = plotAt(dimension, pos);
    if (!slot?.ownerId || !isMember(rec.o, slot.ownerId)) return false; // only the plot's own people's gens
    if (roleOn(slot, player.id) === "trusted") return true;
    return gensShared(slot, rec, player.id);
}

function claimAllowed(player, rec, dimension, pos) {
    if (!dimension || !pos || !rec?.o || cfg().enabled === false) return false;
    const slot = plotAt(dimension, pos);
    return !!slot?.ownerId && gensShared(slot, rec, player.id);
}

// A melee hit names the attacker; an arrow or trident may name only the projectile.
function attackerOf(source) {
    if (source?.damagingEntity) return source.damagingEntity;
    try {
        return source?.damagingProjectile?.getComponent("minecraft:projectile")?.owner;
    } catch {
        return undefined;
    }
}

function onClosedPlot(player) {
    if (!player.isValid) return false;
    const slot = plotAt(player.dimension, player.location);
    return !!slot?.ownerId && rulesOf(slot.ownerId).noPvp === true;
}

// Player against player where EITHER one stands on a closed plot (world/combat.js tags by the same
// both-sides rule): a closed plot is no shelter to shoot out of, nor a place to be hit in. The
// attacker is the shooter for an arrow, trident or potion. Read-only: safe in a before event.
function closedPvpHit(ev) {
    if (cfg().enabled === false) return false;
    const victim = ev.hurtEntity;
    const attacker = attackerOf(ev.damageSource);
    if (victim?.typeId !== "minecraft:player" || attacker?.typeId !== "minecraft:player") return false;
    if (victim.id === attacker.id) return false;
    return onClosedPlot(victim) || onClosedPlot(attacker);
}

// The fallback for a runtime without the beta's cancellable entityHurt (guardHurt cancels the hit
// outright there, killing blow included, so this then never sees one): the damage is given back.
function refundPvp(ev) {
    if (!ev.hurtEntity?.isValid || !closedPvpHit(ev)) return;
    const health = ev.hurtEntity.getComponent("minecraft:health");
    if (!health || health.currentValue <= 0) return; // already dead - nothing left to refund
    health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + ev.damage));
}

function isMonster(entity) {
    try {
        return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily("monster");
    } catch {
        return false;
    }
}

// Players: no PvP to or from a closed plot (the hit never lands). Other entities: a visitor may
// not hurt the plot's animals and pets; a zombie on the plot may be fought off.
function guardHurt(ev) {
    const target = ev.hurtEntity;
    if (target?.typeId === "minecraft:player") {
        if (closedPvpHit(ev)) ev.cancel = true;
        return;
    }
    if (!target || isMonster(target)) return;
    if (visitedPlotAt(attackerOf(ev.damageSource), target.dimension, target.location)) ev.cancel = true;
}

function guardPickup(ev) {
    const item = ev.item;
    if (item && visitedPlotAt(ev.entity, item.dimension, item.location)) ev.cancel = true;
}

function guardExplosion(ev) {
    if (cfg().enabled === false) return;
    const all = ev.getImpactedBlocks();
    const kept = all.filter((b) => !plotAt(ev.dimension, b.location));
    if (kept.length !== all.length) ev.setImpactedBlocks(kept);
}

export function initPlotGuards() {
    addMineAccessCheck(mineAllowed);
    addClaimAccessCheck(claimAllowed);

    onInteractBefore(
        PRIORITY.GENS - 2,
        (ev) => {
            if (cfg().enabled === false) return false;
            const block = ev.block;
            const slot = plotAt(block.dimension, block.location);
            if (!slot || mayUsePlot(ev.player, slot)) return false;
            const left = closedLeftMs(slot.ownerId);
            // Open plot: doors, gates, buttons, levers - never a gen that looks like one.
            const usable = !left && isUseBlock(block.typeId) && !getGen(block.dimension, block.location);
            if (usable && !ev.itemStack) return false;
            ev.cancel = true; // on every event: a held button repeats the vanilla action each tick
            if (!ev.isFirstEvent) return true;
            const name = displayName(slot.ownerId, slot.ownerName);
            refuse(
                ev.player,
                left
                    ? `§f${name}§7's plot is closed for §f${fmtLeft(left)}§7: visitors can look, but not touch.`
                    : usable
                      ? `§7Empty your hand to use doors, gates, buttons and levers on §f${name}§7's plot.`
                      : block.getComponent("minecraft:inventory")
                        ? `That belongs to §f${name}§7 - ask them to trust you.`
                        : `Visitors may only use doors, gates, buttons and levers on §f${name}§7's plot.`,
            );
            return true;
        },
        "plots.protect.visitors",
    );

    onItemUseBefore(
        PRIORITY.GENS - 2,
        (ev) => {
            if (!SHOTS.test(ev.itemStack?.typeId ?? "")) return false;
            const player = ev.source;
            const slot = visitedPlotAt(player, player.dimension, player.location);
            const left = slot ? closedLeftMs(slot.ownerId) : 0;
            if (!left) return false;
            ev.cancel = true;
            refuse(player, `§f${displayName(slot.ownerId, slot.ownerName)}§7's plot is closed: nothing may be shot, thrown or cast in it.`);
            return true;
        },
        "plots.protect.shots",
    );

    // Item frames, armour stands and chest minecarts are entities, so no block event ever sees
    // them: a visitor uses no entity on a plot, open or closed (pets, villagers and boats too).
    // This is not one of the three shared before events, so it is subscribed directly.
    world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
        try {
            if (cfg().enabled === false) return;
            const target = ev.target;
            if (target.typeId === "minecraft:player") return;
            const slot = plotAt(target.dimension, target.location);
            if (!slot || mayUsePlot(ev.player, slot)) return;
            ev.cancel = true;
        } catch (e) {
            warnThrottled("plots.protect.entities", e);
        }
    });

    // Beta-only signals (2.11): subscribed when the runtime has them, skipped on one without.
    const before = world.beforeEvents;
    if (before.entityHurt) before.entityHurt.subscribe(safe("plots.protect.hurt", guardHurt));
    if (before.entityItemPickup) before.entityItemPickup.subscribe(safe("plots.protect.pickup", guardPickup));
    before.explosion.subscribe(safe("plots.protect.explosion", guardExplosion));

    world.afterEvents.entityHurt.subscribe((ev) => {
        try {
            if (cfg().enabled !== false) refundPvp(ev);
        } catch (e) {
            warnThrottled("plots.protect.pvp", e);
        }
    });

    world.afterEvents.playerLeave.subscribe((ev) => refusedAt.delete(ev.playerId));
}

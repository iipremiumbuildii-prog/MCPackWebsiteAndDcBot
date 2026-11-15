// classes/quests.js - class questlines and daily bounties: the event tracking. CORE's index.js calls
// initClassQuests() from its module init(); its menu opens openClassQuests / openClassBounties.
//
// How each contract objective is counted (only while the player is in a class, for that class):
//   kill        entityDie with the player as the damaging entity (a bow's shooter too). "hostile" = a
//               vanilla hostile mob (upkeep/util.js list) or anything in the "monster" family;
//               "player" = a PvP kill, never yourself and not the same victim twice in two minutes.
//   mine        a block id: playerBreakBlock (a gen block counts as the block it stands for, a block
//               someone placed there recently does not count - quests/ does the same). "gen": the
//               "mined" stat gens/mine.js adds for every gen actually harvested.
//   earn        the earned stat, as quests/ reads it (quests/state.js rawStat): transfers between
//               players, refunds and rewards all use addMoney(..., false) and never reach it. Checked
//               on every positive onMoneyChange and in the sweep.
//   sell        the "sold" stat (eco/sell.js, gens/actions.js).
//   playtime    the "playtime" stat (seconds, core/stats.js); objectives read minutes.
//   place_gen   the player's gen count going up (gens/registry.js countGens).
//   ability / visit_shrine   CORE's onClassEvent("ability" / "visit_shrine" { id }).
//   bounty      a class bounty completed (classes/quests_logic.js).
// Stats are measured as the change since the last look, per online player, so switching class never
// hands one class's work to another and nothing about them needs saving.
import { system, world } from "@minecraft/server";
import { every, safe, warnThrottled } from "../core/events.js";
import { onMoneyChange } from "../core/money.js";
import { posKey } from "../core/util.js";
import { vanillaBlockOf } from "../gens/genloot.js";
import { isGenBlock } from "../gens/registry.js";
import { rawStat } from "../quests/state.js";
import { isHostileMobType } from "../upkeep/util.js";
import { count, flushDirty, flushPlayer, forgetPlayer, refreshBounties, tellCurrent } from "./quests_logic.js";
import { getClassId, onClassChange, onClassEvent } from "./state.js";

export { openClassBounties, openClassQuests, openCompletedQuests } from "./quests_ui.js";

const SWEEP_TICKS = 20;
const FLUSH_EVERY = 5; // sweeps: progress is written every 5 s (completions are written at once)
const REPEAT_KILL_TICKS = 120 * 20;

// ---------------------------------------------------------------------------------------------
// Stat-measured objectives
// ---------------------------------------------------------------------------------------------

// [quests/state.js rawStat key, objective type, subject]
const STATS = [
    ["mine", "mine", "gen"],
    ["sell", "sell"],
    ["earn", "earn"],
    ["playtime", "playtime"],
    ["gens", "place_gen"],
];
const snaps = new Map(); // player.id -> { cls, v: { mine, sell, earn, playtime, gens } }

/** Count whatever the player's stats moved since the last look. The first look is only a baseline. */
export function checkStats(player) {
    const cls = getClassId(player);
    if (!cls) {
        snaps.delete(player.id);
        return;
    }
    const v = {};
    for (const [key] of STATS) v[key] = rawStat(player, key);
    const snap = snaps.get(player.id);
    snaps.set(player.id, { cls, v });
    if (!snap || snap.cls !== cls) return;
    for (const [key, type, subject] of STATS) {
        const d = v[key] - snap.v[key];
        if (d > 0) count(player, type, subject, d); // a stat an admin reset just starts from here
    }
}

const pending = new Set(); // players whose stats are checked on the next tick
function checkSoon(player) {
    if (pending.has(player.id)) return;
    pending.add(player.id);
    system.run(() => {
        pending.delete(player.id);
        if (player.isValid) checkStats(player);
    });
}

// ---------------------------------------------------------------------------------------------
// Event-counted objectives
// ---------------------------------------------------------------------------------------------

function isHostile(entity) {
    if (isHostileMobType(entity.typeId)) return true;
    try {
        return !!entity.getComponent?.("minecraft:type_family")?.hasTypeFamily("monster");
    } catch {
        return false;
    }
}

const lastKill = new Map(); // "killerId>victimId" -> tick
function repeatKill(killerId, victimId) {
    const t = system.currentTick;
    if (lastKill.size > 500) for (const [k, at] of lastKill) if (t - at >= REPEAT_KILL_TICKS) lastKill.delete(k);
    const key = `${killerId}>${victimId}`;
    const prev = lastKill.get(key);
    lastKill.set(key, t);
    return prev !== undefined && t - prev < REPEAT_KILL_TICKS;
}

function onDie(ev) {
    const killer = ev.damageSource?.damagingEntity;
    const dead = ev.deadEntity;
    if (killer?.typeId !== "minecraft:player" || !dead || !getClassId(killer)) return;
    if (dead.typeId === "minecraft:player") {
        if (dead.id === killer.id || repeatKill(killer.id, dead.id)) return;
        count(killer, "kill", { id: "minecraft:player" }, 1);
        return;
    }
    count(killer, "kill", { id: dead.typeId, hostile: isHostile(dead) }, 1);
}

// Spots where a player placed a block recently: breaking such a block does not count for a mine
// objective, or "mine 64 stone" is one block tapped in and out. Gen blocks regrow in place, so
// breaking one always counts.
const PLACED_MAX = 4096;
const placed = new Map(); // posKey -> true, oldest first

function onPlace(ev) {
    const key = posKey(ev.dimension ?? ev.block.dimension, ev.block.location);
    placed.delete(key);
    placed.set(key, true);
    if (placed.size > PLACED_MAX) placed.delete(placed.keys().next().value);
}

function onBreak(ev) {
    if (!getClassId(ev.player)) return;
    const dim = ev.dimension ?? ev.block.dimension;
    const pos = ev.block.location;
    if (!isGenBlock(dim, pos) && placed.has(posKey(dim, pos))) return;
    const id = vanillaBlockOf(ev.brokenBlockPermutation?.type?.id);
    if (id) count(ev.player, "mine", id, 1);
}

// CORE's class events can come from anywhere (a shrine click is a before-event), so the counting
// itself always happens a tick later, in a normal context.
function onClassEventFired(player, type, data) {
    if (type !== "ability" && type !== "visit_shrine") return;
    const subject = type === "visit_shrine" ? (typeof data === "string" ? data : (data?.id ?? data?.classId)) : undefined;
    system.run(() => {
        if (player?.isValid) count(player, type, subject, 1);
    });
}

function onClassChanged(player, oldId, newId) {
    if (oldId === newId) return; // a Free Will build change, not a new class
    snaps.delete(player.id);
    system.run(() => {
        if (!player?.isValid) return;
        checkStats(player); // the new class's baseline
        refreshBounties(player);
        if (newId) tellCurrent(player);
    });
}

// ---------------------------------------------------------------------------------------------
// Sweep and lifecycle
// ---------------------------------------------------------------------------------------------

let sweeps = 0;

/** Exported for tests; runs every second in game. */
export function sweepClassQuests() {
    const players = world.getAllPlayers();
    for (const player of players) {
        try {
            checkStats(player);
            refreshBounties(player);
        } catch (e) {
            warnThrottled("classes.quests.sweep", e);
        }
    }
    if (++sweeps % FLUSH_EVERY === 0) flushDirty(players);
}

let started = false;

/** CORE's index.js calls this once from its module init(). */
export function initClassQuests() {
    if (started) return;
    started = true;
    world.afterEvents.entityDie.subscribe(safe("classes.quests.kill", onDie));
    world.afterEvents.playerBreakBlock.subscribe(safe("classes.quests.break", onBreak));
    world.afterEvents.playerPlaceBlock.subscribe(safe("classes.quests.place", onPlace));
    world.afterEvents.playerSpawn.subscribe(
        safe("classes.quests.join", (ev) => {
            if (!ev.initialSpawn) return;
            checkStats(ev.player); // baseline
            refreshBounties(ev.player);
        }),
    );
    onMoneyChange(({ player, before, after }) => {
        if (after > before && player) checkSoon(player);
    });
    onClassEvent(onClassEventFired);
    onClassChange(onClassChanged);
    // Written on the way out, like quests/: the sweep already holds anything older than 5 seconds.
    world.beforeEvents.playerLeave.subscribe((ev) => {
        try {
            flushPlayer(ev.player);
        } catch {
            // the last batch is lost at worst; completions were written when they happened
        }
        forgetPlayer(ev.player.id);
        snaps.delete(ev.player.id);
        pending.delete(ev.player.id);
    });
    system.beforeEvents.shutdown.subscribe(() => {
        try {
            flushDirty(world.getAllPlayers());
        } catch (e) {
            console.warn(`[SkyGen] class quest shutdown flush failed: ${e}`);
        }
    });
    every(SWEEP_TICKS, "classes.quests.sweep", sweepClassQuests);
}

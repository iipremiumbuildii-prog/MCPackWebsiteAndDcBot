import { BlockPermutation, GameMode, system, world } from "@minecraft/server";
import { every, onBreakBefore, PRIORITY, safe, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { addStat } from "../core/stats.js";
import { err } from "../core/ui.js";
import { parsePosKey, posKey, prettyId } from "../core/util.js";
import { forgetDropPlayer, giveBlockDrops, handleDrops, hasDropHandlers, itemIdsAt } from "./drops_give.js";
import { isGenBlockId } from "./genloot.js";
import { delayOf, genDoubleDrops, minerOn, respawnDelay, tierOf } from "./levels.js";
import { tellOwner } from "./owner.js";
import { getGenType, isGenBlockOf, othersCanMine, placedBlockOf, tagDrops } from "./registry.js";
import { genKeys, getGen, getGenByKey, isTrusted, markDirty } from "./storage.js";
import { canHarvest, requiredTool, toolText } from "./tools.js";

// Drop delivery (tagging, double drops, perk handlers, inventory -> storage -> ground) lives in
// gens/drops_give.js; perkshop/ keeps importing the handler hook from here.
export { addGenDropHandler } from "./drops_give.js";

// Stored readyAt values are raw tick numbers, and the tick counter restarts from zero with the
// world. After a restart every pending gen therefore looks like it is due in the far future, so
// anything further out than the gen's own delay is treated as stale and regrown at once (see
// isReady). STALE is only the fallback for a caller that does not know the delay.
const STALE = 20 * 600;
const SWEEP_TICKS = 20;
const SWEEP_SLICE = 150;
// Gens of an older world still stand as their plain vanilla block; the sweep swaps them to their gen
// block, at most this many per sweep so a big world converts over a few passes, never in one tick.
const SWAPS_PER_SWEEP = 40;

// Blocks that fall if there is nothing under them. Matching on the tail of the id keeps
// "sandstone" out while catching "red_sand" and "white_concrete_powder".
const GRAVITY = /(^|_)(sand|gravel|concrete_powder|anvil|dragon_egg)$/;

const denyAt = new Map(); // player id -> last refusal tick (one message per two seconds)
const lastBreak = new Map(); // player id -> { key, tick }, used to suppress the touch-screen menu
const breakSeq = new Map(); // player id -> how many gens they broke (drop passes of an older break stand down)
// player id -> { stack, block }: the item a gen is being broken with and the block's id, from the
// before event (the after event's itemStackBeforeBreak is used first when the game provides it).
const heldTool = new Map();
// player id -> Set of item-entity ids that were ALREADY lying on the gen when the break started,
// taken in the before event (the vanilla drop cannot exist yet at that point). Anything else found
// a tick later is what this gen just produced, so a bystander's dropped items are left alone.
const preDrop = new Map();
let cursor = 0;

function isGravity(blockId) {
    return GRAVITY.test(String(blockId).split(":").pop() ?? "");
}

// `ahead` = the longest a gen can legitimately still have to wait, i.e. its own current delay. A
// readyAt further out than that cannot be real: the tick counter restarted, or an admin shortened
// the respawn time since it was mined - regrowing now is right in both cases. (A fixed 10-minute
// STALE would regrow every gen with a respawn time over 10 minutes the moment the sweep saw it.)
export function isReady(readyAt, now = system.currentTick, ahead = STALE) {
    return readyAt <= now || readyAt - now > ahead;
}

// --- access hook (added for plots/: teammates share the gens on a team plot; additive) ----------
// fn(player, rec, dimension, pos) -> true to let this player mine a gen the rules above refuse.
// Runs inside the break BEFORE event, so a check must only read. One that throws allows nothing.
const mineChecks = [];

export function addMineAccessCheck(fn) {
    if (typeof fn === "function") mineChecks.push(fn);
}

function hookAllows(player, rec, dimension, pos) {
    return mineChecks.some((fn) => {
        try {
            return fn(player, rec, dimension, pos) === true;
        } catch (e) {
            warnThrottled("gens.mineCheck", e);
            return false;
        }
    });
}

export function canMine(player, rec, dimension, pos) {
    if (!rec.o) return false; // public gens were removed; storage never holds one
    if (rec.o === player.id) return true;
    if (othersCanMine()) return true;
    if (isTrusted(rec.o, player.id)) return true;
    if (isAdmin(player)) return true;
    return mineChecks.length > 0 && hookAllows(player, rec, dimension, pos);
}

// A break and an interact can both land on the same block on touch devices. menu.js asks this
// before opening a gen menu so a player who is mining is never yanked into a form.
export function brokeRecently(playerId, key, within = 8) {
    const last = lastBreak.get(playerId);
    return !!last && last.key === key && system.currentTick - last.tick <= within;
}

// Before events are read-only, so the refusal message is deferred a tick.
function deny(player, text) {
    const now = system.currentTick;
    if (now - (denyAt.get(player.id) ?? -1000) < 40) return;
    denyAt.set(player.id, now);
    system.run(() => {
        if (player.isValid) err(player, text);
    });
}

// "Nothing dropped - Gold Ore needs an iron pickaxe or better." Shares the refusal throttle.
function tellWrongTool(player, type, need) {
    if (need && player.isValid) deny(player, `Nothing dropped - §f${prettyId(type.block)}§c needs ${toolText(need)}.`);
}

function isCreative(player) {
    try {
        return player.getGameMode() === GameMode.Creative;
    } catch {
        return false;
    }
}

function setBlockId(block, blockId, label) {
    try {
        block.setPermutation(BlockPermutation.resolve(blockId));
        return true;
    } catch (e) {
        warnThrottled(label, e);
        return false;
    }
}

// A vanilla gravity block needs something under it or it falls straight out of the gen.
function hasFloor(block) {
    const below = block.below();
    return !!below && !below.isAir && !below.isLiquid;
}

function regrown(rec, key) {
    if (rec.r != null) {
        delete rec.r;
        markDirty(key);
    }
    return true;
}

/**
 * Put a gen block back. Returns false when it could not be done yet (chunk unloaded, something else
 * standing in the hole, a vanilla gravity block with no floor) so the sweep keeps it on the list.
 * A gen that still stands as its plain vanilla block (placed before gen blocks existed) is swapped to
 * its gen block; `budget` ({ swaps }) is the sweep's limit on that, none = swap.
 */
export function tryRegrow(key, budget = undefined) {
    const rec = getGenByKey(key);
    if (!rec) return true;
    const type = getGenType(rec.t);
    if (!type) return true; // not even a graveyard entry: leave the record for an admin to clean up
    const { dimId, pos } = parsePosKey(key);
    let block;
    try {
        const dimension = world.getDimension(dimId);
        const range = dimension.heightRange;
        if (pos.y < range.min || pos.y > range.max) return true;
        block = dimension.getBlock(pos);
    } catch (e) {
        warnThrottled("gens.regrow.lookup", e);
        return true;
    }
    if (!block) return false; // chunk not loaded - the sweep will come back around
    const placed = placedBlockOf(type);
    if (!block.isAir) {
        if (!isGenBlockOf(type, block.typeId)) return false; // someone built over the gen; do not eat their block
        if (block.typeId !== placed && (!budget || budget.swaps > 0)) {
            if (budget) budget.swaps--;
            setBlockId(block, placed, "gens.regrow.swap");
        }
        return regrown(rec, key);
    }
    // A gen block never falls; only the plain vanilla block of a gravity gen needs a floor.
    if (placed === type.block && isGravity(placed) && !hasFloor(block)) return false;
    if (setBlockId(block, placed, "gens.regrow.set")) return regrown(rec, key);
    if (placed === type.block) return true; // a bad block id will never work; stop retrying it every sweep
    // The gen block is missing from the game (packs out of step): the plain block still makes a gen.
    if (isGravity(type.block) && !hasFloor(block)) return false;
    return setBlockId(block, type.block, "gens.regrow.set") ? regrown(rec, key) : true;
}

// Timers are the fast path; this sweep is the safety net for everything a timer cannot see:
// chunks that were unloaded when the timeout fired, gens blown up by TNT or pushed by a piston,
// and readyAt values left over from before a restart. It also swaps old vanilla-block gens over
// (SWAPS_PER_SWEEP): once the budget is spent the slice stops there and the next sweep carries on
// from that gen, so every gen is still reached in turn.
function sweep() {
    const keys = genKeys();
    if (!keys.length) return;
    if (cursor >= keys.length) cursor = 0;
    const end = Math.min(keys.length, cursor + SWEEP_SLICE);
    const now = system.currentTick;
    const budget = { swaps: SWAPS_PER_SWEEP };
    let i = cursor;
    for (; i < end && budget.swaps > 0; i++) {
        const rec = getGenByKey(keys[i]);
        if (!rec) continue;
        const type = getGenType(rec.t);
        if (!type || type.mode === "drop") continue; // droppers.js owns those
        if (rec.r != null && !isReady(rec.r, now, delayOf(type, rec))) continue;
        tryRegrow(keys[i], budget);
    }
    cursor = i >= keys.length ? 0 : i;
}

// Claiming the break (returning true) is what keeps public gens inside a protected spawn minable:
// the protection handler sits later in the chain at PRIORITY.PROTECT and never sees the event.
onBreakBefore(
    PRIORITY.GENS,
    (ev) => {
        const dimension = ev.block.dimension;
        const pos = ev.block.location;
        const rec = getGen(dimension, pos);
        if (!rec) return false;
        const player = ev.player;
        const type = getGenType(rec.t);
        if (type?.mode === "drop") {
            ev.cancel = true;
            deny(player, "That is a machine - tap it (sneak + tap with a tool) to open its menu.");
            return true;
        }
        if (!canMine(player, rec, dimension, pos)) {
            ev.cancel = true;
            tellOwner(player, rec, "refused"); // "This gen belongs to <name>." (gens/owner.js)
            return true;
        }
        lastBreak.set(player.id, { key: posKey(dimension, pos), tick: system.currentTick });
        // A running Auto Miner does the mining; the block itself is never broken while it runs.
        if (minerOn(rec)) {
            ev.cancel = true;
            deny(player, "The Auto Miner is on - switch it off in the gen's menu to mine by hand.");
            return true;
        }
        // What the gen is being broken with, for the after event (see heldTool).
        const blockId = ev.block.typeId;
        heldTool.set(player.id, { stack: ev.itemStack, block: blockId });
        // Read-only context, but a query is a read: the drop this break is about to make does not
        // exist yet, so whatever is lying here belongs to somebody else. (Also when a drop handler
        // exists: without the snapshot it could claim a bystander's items.) A gen block drops no
        // entity at all - its drop is made in script - so it needs no snapshot.
        if (!isGenBlockId(blockId) && (tagDrops() || hasDropHandlers())) preDrop.set(player.id, itemIdsAt(dimension, pos));
        else preDrop.delete(player.id);
        return true;
    },
    "gens.mine",
);

// The first hit on somebody else's gen already says whose it is (gens/owner.js) - a refused break
// would otherwise only say so once the block had broken, seconds later on a hard block. A player
// allowed to mine it (trusted, an admin, ...) gets the grey line, once a minute per owner. The pack's
// own tools keep their left click quiet (wand corners, the brush). An after event: normal context.
const TOOL_RE = /^sg:(\w*wand|brush)$/;

world.afterEvents.entityHitBlock.subscribe(
    safe("gens.hit", (ev) => {
        const player = /** @type {import("@minecraft/server").Player} */ (ev.damagingEntity);
        if (player?.typeId !== "minecraft:player") return;
        const dimension = ev.hitBlock.dimension;
        const pos = ev.hitBlock.location;
        const rec = getGen(dimension, pos);
        if (!rec?.o || rec.o === player.id) return;
        const held = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
        if (TOOL_RE.test(held ?? "")) return;
        tellOwner(player, rec, canMine(player, rec, dimension, pos) ? "info" : "refused");
    }),
);

// The break itself is left to the game, so a gen always breaks and tool speed and durability behave
// as on the normal block. A gen standing as its vanilla block drops by vanilla's own rules (gold ore
// + shovel or fist = nothing, + iron pickaxe = raw gold) and that drop entity is collected; a gen
// block drops nothing itself, so the same vanilla drop is made in script (gens/genloot.js).
world.afterEvents.playerBreakBlock.subscribe((ev) => {
    const dimension = ev.block.dimension;
    const pos = { x: ev.block.x, y: ev.block.y, z: ev.block.z };
    const key = posKey(dimension, pos);
    const rec = getGenByKey(key);
    if (!rec) return;
    const type = getGenType(rec.t);
    if (!type || type.mode === "drop") return;
    const player = ev.player;
    const held = heldTool.get(player.id);
    heldTool.delete(player.id);
    const broken = ev.brokenBlockPermutation?.type?.id ?? held?.block;
    const genBlock = isGenBlockId(broken);
    const tool = ev.itemStackBeforeBreak ?? held?.stack;
    const creative = isCreative(player);
    // A break that could not drop anything (wrong tool, or a fist on stone) is not "mined". A gen
    // block follows the rules of the vanilla block it stands for.
    const need = creative ? undefined : requiredTool(genBlock ? type.block : broken || type.block);
    const harvested = canHarvest(tool, need);
    if (harvested) addStat(player, "mined");
    // No regrow cooldown: the gen is back a tick later (gens/levels.js delayOf).
    const delay = respawnDelay(type, rec);
    const double = genDoubleDrops(); // server/ double-drops event, judged at the moment of the break
    rec.r = system.currentTick + delay;
    markDirty(key);
    system.runTimeout(() => tryRegrow(key), delay);
    // An older break's late look stands down once this player broke another gen (see below).
    const seq = (breakSeq.get(player.id) ?? 0) + 1;
    breakSeq.set(player.id, seq);
    const before = preDrop.get(player.id) ?? new Set();
    preDrop.delete(player.id);
    if (genBlock) {
        // Creative breaks drop nothing, as in vanilla.
        if (!creative) giveBlockDrops(player, dimension, pos, type, tool, harvested, double, tierOf(rec));
        if (!harvested) tellWrongTool(player, type, need);
        return;
    }
    // The drop entity exists a tick later. Tagging has to happen whether or not the drops go to the
    // inventory, so this is not behind dropsToInventory(). Only items that were not there before the
    // break, and that were not dropped by the pipeline itself, are taken. If the first look finds
    // nothing the game spawned the drop late, so there is one more look two ticks on - unless this
    // player broke another gen since: that break's own passes take what lands now, and a late look
    // here would grab its drops under the wrong gen's name.
    const tier = tierOf(rec); // an evolved gen's drops carry its tier: "From: X Generator V2"
    const collect = () => handleDrops(player, dimension, pos, type.name, before, double, type, tier);
    system.runTimeout(() => {
        if (collect() > 0) return;
        system.runTimeout(() => {
            if (breakSeq.get(player.id) !== seq) return;
            // Nothing came out and the tool could not have got anything: say why, once in a while.
            if (collect() === 0 && !harvested) tellWrongTool(player, type, need);
        }, 2);
    }, 1);
});

export function initMine() {
    every(SWEEP_TICKS, "gens.sweep", sweep);
    world.afterEvents.playerLeave.subscribe((ev) => {
        denyAt.delete(ev.playerId);
        lastBreak.delete(ev.playerId);
        breakSeq.delete(ev.playerId);
        heldTool.delete(ev.playerId);
        preDrop.delete(ev.playerId);
        forgetDropPlayer(ev.playerId);
    });
}

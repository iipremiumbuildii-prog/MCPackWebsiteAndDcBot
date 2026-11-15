// echest/click.js - a click on a lock item inside the ender chest buys the next slot (the owner: "if a
// person clicks the locked slot and they have enough money they get a popup that closes the echest
// and is a confirmation menu").
//
// Scripts get no container-click event. A lock item has no item_lock, so a click picks it up: onto the
// cursor (mouse / controller), or straight into the inventory (touch tap, shift-click). Both are
// watched - the cursor by polling (cheap: one component read), the inventory by the engine-filtered
// playerInventoryItemChange event. Either way the lock item is taken away at once, the chest is synced
// (its slot locks again), and whichever locked slot was clicked the NEXT slot in order is offered.
//
// Closing the chest: no script API or command closes a container screen. What the game does do is
// close every screen open on a container block that stops existing, so the ender chest the player is
// using is swapped for air for 2 ticks and put back with its exact permutation (ender chest contents
// belong to the player, not the block, so nothing inside can be lost). If no ender chest is found, or
// the admin turned "closeChest" off, the confirm still opens the moment the player closes the chest
// themselves: it retries while the game says the player is busy, for up to CONFIRM_WAIT ticks.
// NOT VERIFIED IN GAME: that the swap closes the screen on 1.26 (it is how chests behave when broken).
import { system, world } from "@minecraft/server";
import { safe, warnThrottled } from "../core/events.js";
import { canAfford, fmtMoney, getMoney } from "../core/money.js";
import { flow } from "../core/ui.js";
import { echestCfg, nextSlot } from "./config.js";
import { LOCK_ITEM } from "./ids.js";
import { confirmAndBuy } from "./screens.js";
import { lockOnCursor, removeIfLockDrop, stripCarried, syncPlayer } from "./slots.js";

export const CONFIRM_WAIT = 600; // 30 s for the player to leave the ender chest screen
export const WATCH_TICKS = 2400; // a player who opened an ender chest is watched closely for 2 min
const FAST = 2; // ticks between cursor looks for watched players
const RELOCK = 6; // ... and between re-locks of their chest (a slot emptied by a click locks again)
const SLOW = 20; // cursor looks for everyone else (in case the open event is ever missed)
const NO_MONEY_REPEAT = 40; // the "you need $X" message at most every 2 s

const watched = new Map(); // player id -> tick they last opened an ender chest
const busy = new Set(); // player ids with a buy confirm on its way or open
const lastNoMoney = new Map(); // player id -> tick

/** Swap the ender chest the player is using for air for 2 ticks, which closes its screen. True if one was found. */
export function closeEnderChest(player) {
    const block = findEnderChest(player);
    if (!block) return false;
    const dim = block.dimension;
    const at = { ...block.location };
    const perm = block.permutation;
    try {
        block.setType("minecraft:air");
    } catch (e) {
        warnThrottled("echest.close", e);
        return false;
    }
    let tries = 0;
    const restore = () => {
        try {
            const b = dim.getBlock(at);
            if (b) {
                if (b.isAir) b.setPermutation(perm);
                return;
            }
        } catch (e) {
            warnThrottled("echest.restore", e);
        }
        if (++tries < 40) system.runTimeout(restore, 5); // chunk not there this tick: try again
    };
    system.runTimeout(restore, 2);
    return true;
}

function isEnderChest(block) {
    return block?.typeId === "minecraft:ender_chest";
}

// The ender chest the player looks at, else the nearest within 5 blocks.
function findEnderChest(player) {
    try {
        const hit = player.getBlockFromViewDirection({ maxDistance: 8 })?.block;
        if (isEnderChest(hit)) return hit;
    } catch {
        // no block in view
    }
    const base = player.location;
    let best;
    let bestD = Infinity;
    for (let dx = -5; dx <= 5; dx++) {
        for (let dy = -3; dy <= 3; dy++) {
            for (let dz = -5; dz <= 5; dz++) {
                let b;
                try {
                    b = player.dimension.getBlock({ x: Math.floor(base.x) + dx, y: Math.floor(base.y) + dy, z: Math.floor(base.z) + dz });
                } catch {
                    continue; // outside the world
                }
                const d = dx * dx + dy * dy + dz * dz;
                if (isEnderChest(b) && d < bestD) {
                    best = b;
                    bestD = d;
                }
            }
        }
    }
    return best;
}

/**
 * A lock item was picked up (cursor or inventory). Take it away, lock the chest again, then offer the
 * next slot: afford it = close the chest + the grid confirm; can't = a message with the price and
 * how much is missing, no popup. Returns what happened, for tests: "off" | "full" | "busy" | "poor" | "offered".
 */
export function onLockPicked(player) {
    stripCarried(player);
    const cfg = echestCfg();
    syncPlayer(player, cfg);
    if (!cfg.enabled) return "off";
    const next = nextSlot(player, cfg);
    if (!next) return "full";
    if (busy.has(player.id)) return "busy";
    if (!canAfford(player, next.price)) {
        const now = system.currentTick;
        if (now - (lastNoMoney.get(player.id) ?? -Infinity) >= NO_MONEY_REPEAT) {
            lastNoMoney.set(player.id, now);
            const short = fmtMoney(next.price - getMoney(player));
            player.onScreenDisplay.setActionBar(`§cSlot ${next.slot} costs ${fmtMoney(next.price)} - you need ${short} more`);
            player.sendMessage(`§8[§bSkyGen§8]§r §cEnder chest slot ${next.slot} costs ${fmtMoney(next.price)}. You need ${short} more.`);
        }
        return "poor";
    }
    busy.add(player.id);
    if (cfg.closeChest) closeEnderChest(player);
    flow(player, async () => {
        try {
            await confirmAndBuy(player, next.slot, next.price, CONFIRM_WAIT);
        } finally {
            busy.delete(player.id);
        }
    });
    return "offered";
}

/** One look at a player's cursor (exported for tests). */
export function checkCursor(player) {
    if (lockOnCursor(player)) return onLockPicked(player);
    return undefined;
}

function watching(player, now) {
    const t = watched.get(player.id);
    return t !== undefined && now - t < WATCH_TICKS;
}

/** Every FAST ticks: watched players' cursors (their chest re-locked every RELOCK); everyone's every SLOW. */
export function cursorPass() {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        if (watching(player, now)) {
            if (checkCursor(player) === undefined && now % RELOCK < FAST) syncPlayer(player);
        } else if (now % SLOW < FAST) checkCursor(player);
    }
}

export function startClicks() {
    world.afterEvents.playerInteractWithBlock.subscribe(
        safe("echest.open", (ev) => {
            if (isEnderChest(ev.block)) watched.set(ev.player.id, system.currentTick);
        }),
    );
    world.afterEvents.playerInventoryItemChange.subscribe(
        safe("echest.inv", (ev) => {
            if (ev.itemStack?.typeId === LOCK_ITEM) onLockPicked(ev.player);
        }),
        { includeItems: [LOCK_ITEM] },
    );
    world.afterEvents.entitySpawn.subscribe(safe("echest.drop", (ev) => removeIfLockDrop(ev.entity)));
    world.afterEvents.playerLeave.subscribe((ev) => {
        watched.delete(ev.playerId);
        busy.delete(ev.playerId);
        lastNoMoney.delete(ev.playerId);
    });
    system.runInterval(safe("echest.cursor", cursorPass), FAST);
}

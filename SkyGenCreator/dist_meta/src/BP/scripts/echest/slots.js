// echest/slots.js - putting the lock items into a player's ender chest and taking them out again.
//
// Every locked slot (index >= the player's unlocked count) holds one sg:locked_slot. The rules that
// keep players' items safe:
//  - a lock item only ever goes into an EMPTY slot ("keep");
//  - only a slot that holds the lock item is ever cleared;
//  - a real item found in a locked slot is MOVED (to a free unlocked slot of the ender chest, else
//    the inventory); with no room anywhere it stays where it is, and the slot locks once it is empty.
//
// Two ways in. The 2.11 beta has the ender chest as a script container (minecraft:ender_inventory,
// world/reset_player.js uses it too), which reads every slot exactly - that is the normal path. If
// the component is ever missing, the same rules run through commands as the player:
// `replaceitem ... keep` to lock, and a `hasitem` test before every `replaceitem ... destroy air`.
//
// Lock items carry no item_lock on purpose: a click picks one up, which is how click.js sees a
// player wanting to buy. Anything that leaves the chest that way is taken away here (stripCarried,
// removeDropped) and the slot is locked again on the next sync.
import { ItemStack, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { fmtMoney } from "../core/money.js";
import { echestCfg, slotPrice, unlockedCount } from "./config.js";
import { LOCK_ITEM, SLOTS } from "./ids.js";

// --- the commands (fallback path; exported so the tests can match them exactly) ---------------------
export const lockCmd = (i) => `replaceitem entity @s slot.enderchest ${i} keep ${LOCK_ITEM} 1 0 {"keep_on_death":{}}`;
export const hasLockCmd = (i) => `execute if entity @s[hasitem={item=${LOCK_ITEM},location=slot.enderchest,slot=${i}}]`;
export const anyLockCmd = (from, to) => `execute if entity @s[hasitem={item=${LOCK_ITEM},location=slot.enderchest,slot=${from}..${to}}]`;
export const clearCmd = (i) => `replaceitem entity @s slot.enderchest ${i} destroy air`;

function cmd(player, text) {
    try {
        return (player.runCommand(text)?.successCount ?? 0) > 0;
    } catch (e) {
        warnThrottled("echest.cmd", e);
        return false;
    }
}

function enderOf(player) {
    try {
        const c = player.getComponent("minecraft:ender_inventory")?.container;
        return c?.isValid === false ? undefined : c;
    } catch {
        return undefined;
    }
}

export const isLock = (stack) => stack?.typeId === LOCK_ITEM;

/** The name a lock item in slot `index` shows: its own price, so hovering it reads "LOCKED SLOT - $1,960". */
export function lockName(index, cfg = echestCfg()) {
    return `§r§c§lLOCKED SLOT §r§7- §a${fmtMoney(slotPrice(index + 1, cfg))}`;
}

export function lockStack(index, cfg = echestCfg()) {
    const s = new ItemStack(LOCK_ITEM, 1);
    s.keepOnDeath = true;
    s.nameTag = lockName(index, cfg);
    s.setLore(["§7Slots unlock in order.", "§7Click to buy the next one,", "§7or Menu > Ender Chest Slots."]);
    return s;
}

// A real item in locked slot i goes to the first free unlocked slot, else into the inventory.
function evict(player, ender, i, unlocked) {
    for (let j = 0; j < unlocked; j++) {
        if (!ender.getItem(j)) {
            ender.moveItem(i, j, ender);
            return true;
        }
    }
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv || inv.emptySlotsCount === 0) return false;
    ender.transferItem(i, inv);
    return !ender.getItem(i);
}

/**
 * Make the ender chest match the player's count. Returns { locked, cleared, moved, stuck } (slot
 * counts) for tests and messages. When the feature is off every lock item is taken out instead.
 */
export function syncPlayer(player, cfg = echestCfg()) {
    const out = { locked: 0, cleared: 0, moved: 0, stuck: 0 };
    const unlocked = cfg.enabled ? unlockedCount(player, cfg) : SLOTS;
    const ender = enderOf(player);
    if (!ender) return syncByCommands(player, unlocked, out);
    for (let i = 0; i < SLOTS; i++) {
        const item = ender.getItem(i);
        if (i < unlocked) {
            if (isLock(item)) {
                ender.setItem(i, undefined);
                out.cleared++;
            }
            continue;
        }
        if (!item) {
            ender.setItem(i, lockStack(i, cfg));
            out.locked++;
        } else if (!isLock(item)) {
            if (evict(player, ender, i, unlocked)) {
                ender.setItem(i, lockStack(i, cfg));
                out.moved++;
            } else out.stuck++;
        } else if (item.nameTag !== lockName(i, cfg)) {
            ender.setItem(i, lockStack(i, cfg)); // the price changed: our own item, safe to replace
        }
    }
    if (out.moved) player.sendMessage(`§e[SkyGen] §7${out.moved} item${out.moved > 1 ? "s" : ""} in locked ender chest slots moved to free space.`);
    return out;
}

// Fallback: one `keep` per locked slot (a no-op where anything is), and a test before every clear.
function syncByCommands(player, unlocked, out) {
    for (let i = unlocked; i < SLOTS; i++) if (cmd(player, lockCmd(i))) out.locked++;
    if (unlocked > 0 && cmd(player, anyLockCmd(0, unlocked - 1))) {
        for (let i = 0; i < unlocked; i++) if (clearLockAt(player, i)) out.cleared++;
    }
    return out;
}

/** Take the lock item out of slot i - only if the lock item is what is there. */
export function clearLockAt(player, i) {
    const ender = enderOf(player);
    if (ender) {
        if (!isLock(ender.getItem(i))) return false;
        ender.setItem(i, undefined);
        return true;
    }
    return cmd(player, hasLockCmd(i)) && cmd(player, clearCmd(i));
}

/** Lock items on the cursor or in the inventory (they never belong there): removed. Returns how many. */
export function stripCarried(player) {
    let n = 0;
    try {
        const cursor = player.getComponent("minecraft:cursor_inventory");
        if (isLock(cursor?.item)) {
            cursor.clear();
            n++;
        }
    } catch (e) {
        warnThrottled("echest.cursor", e);
    }
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
        for (let i = 0; i < inv.size; i++) {
            if (isLock(inv.getItem(i))) {
                inv.setItem(i, undefined);
                n++;
            }
        }
    }
    return n;
}

/** Is a lock item on this player's cursor right now (a click in the ender chest)? */
export function lockOnCursor(player) {
    try {
        return isLock(player.getComponent("minecraft:cursor_inventory")?.item);
    } catch {
        return false;
    }
}

/** A dropped lock item (an item entity) is removed. True when `entity` was one. */
export function removeIfLockDrop(entity) {
    try {
        if (entity?.typeId !== "minecraft:item" || !isLock(entity.getComponent("minecraft:item")?.itemStack)) return false;
        entity.remove();
        return true;
    } catch {
        return false;
    }
}

/** Every dropped lock item in the loaded world. Returns how many were removed. */
export function removeDropped() {
    let n = 0;
    for (const id of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
        let list = [];
        try {
            list = world.getDimension(id).getEntities({ type: "minecraft:item" });
        } catch {
            continue;
        }
        for (const e of list) if (removeIfLockDrop(e)) n++;
    }
    return n;
}

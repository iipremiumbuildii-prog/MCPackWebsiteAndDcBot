// anticheat/items_scan.js - the inventory side of the ITEMS checks (anticheat/items.js registers
// them and decides WHEN a player is scanned): illegal items, illegal enchantments, oversized stacks.
// One scan reads the 36 inventory slots plus armour and off-hand, flags each check at most once (the
// detail names the first offender and how many more there are) and - only when that check's action is
// "block" - fixes what it found, all in the same tick it read them (never a stale copy written back).
// Everything taken is written down (items_taken.js) so staff can give it back.
//
// Never an illegal item, whatever the list says (a false positive takes a player's things away):
//  - anything a generator made: the "From: X Generator" lore line (core/genitem.js) - legacy gens
//    still mine bedrock, barrier, command and structure blocks in old worlds;
//  - a gen egg (gens/eggs.js): an admin-made type's egg is the block's own item with a hidden line;
//  - anything a pack feature hands out or ever handed out (items_pack.js: kits, crates, shop, rewards,
//    KOTH, Discord packages...; gen products once gen marking was ever off);
//  - an id on this player's keep list (items_permit.js: left creative with permission, given back by
//    staff, given from Discord), and everything on a player the Creative Lock lets use creative
//    (builders, moderators per its toggles, a staff Game Mode pass): `trusted` below;
//  - an id on the check's "always allow" list (items_list.js).
import { EquipmentSlot, system } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { isGenItem } from "../core/genitem.js";
import { prettyId, withNamespace } from "../core/util.js";
import { LOCK_ITEM } from "../echest/ids.js";
import { isGenEgg } from "../gens/registry.js";
import { isInvseeItem } from "../staff/invsee_ids.js";
import { addLog } from "../staff/logs.js";
import { checkCfg, flag, isChecked, isExempt } from "./core.js";
import { CATEGORIES } from "./items_families.js";
import { packHas, packHasCached, PACK_STORES, refreshPackItems } from "./items_pack.js";
import { keptItems } from "./items_permit.js";
import { recordTaken } from "./items_taken.js";

export { CATEGORIES, PACK_STORES, refreshPackItems };
export const ILLEGAL = "items.illegal";
export const ENCHANT = "items.enchant";
export const STACK = "items.stack";

export const EQUIP_SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];
// Alert-only checks: the same finding on the same player is flagged again only after this long, so
// VL tracks what the player did, not how often the scan happened to look (a removed item cannot repeat).
const REPEAT_TICKS = 1200;

const short = (id) => String(id ?? "").replace(/^minecraft:/, "");

// --- the list ----------------------------------------------------------------------------------------

let rule = { cfg: undefined, ids: new Set(), suffixes: [], allow: new Set(), removed: new Set() };

function currentRule() {
    const cfg = checkCfg(ILLEGAL);
    if (rule.cfg === cfg) return rule;
    const ids = new Set();
    const suffixes = [];
    for (const c of CATEGORIES) {
        if (!cfg[c.key]) continue;
        for (const id of c.ids ?? []) ids.add(`minecraft:${id}`);
        if (c.suffix) suffixes.push(c.suffix);
    }
    const removed = new Set((cfg.extra ?? []).map((id) => withNamespace(id)));
    for (const id of removed) ids.add(id);
    const allow = new Set((cfg.allow ?? []).map((id) => withNamespace(id)));
    rule = { cfg, ids, suffixes, allow, removed };
    return rule;
}

/** Is this item id on the illegal list as the check is set up now (categories + added - allowed)? */
export function isIllegalId(typeId) {
    const id = String(typeId ?? "");
    if (id === LOCK_ITEM) return false; // echest/ removes stray lock items itself; never "taken" (or given back)
    if (isInvseeItem(id)) return false; // the /invsee chest's filler and buttons: staff/invsee_chest.js removes strays itself
    const r = currentRule();
    if (r.allow.has(id)) return false;
    if (r.ids.has(id)) return true;
    return id.startsWith("minecraft:") && r.suffixes.some((s) => id.endsWith(s));
}

/** Does (or did) a pack feature hand this item id out (an admin's kit, crate, shop, reward; gens)? */
export function isPackItemId(typeId) {
    return packHas(typeId, { removed: currentRule().removed });
}

/**
 * A pack feature's item (gen product, gen egg, an admin-configured reward, now or ever): never
 * illegal. What is cached (up to 5 s old) is trusted when it says yes; `fresh` reads the pack's
 * saved data again THIS tick before saying no - only right before something would be taken.
 */
export function isPackItem(stack, fresh = false) {
    if (isGenItem(stack)) return true;
    try {
        if (isGenEgg(stack)) return true;
    } catch {
        // an unreadable stack is judged by its id alone
    }
    const removed = currentRule().removed;
    if (packHas(stack.typeId, { removed })) return true;
    return fresh && packHas(stack.typeId, { fresh: true, removed });
}

// --- per item ----------------------------------------------------------------------------------------

/** Enchantments above their type's maximum level: [{ type, level, max }]. Never throws. */
export function overEnchants(stack) {
    let comp;
    try {
        comp = stack.getComponent("minecraft:enchantable");
        if (!comp) return [];
        const out = [];
        for (const e of comp.getEnchantments()) {
            const max = Number(e?.type?.maxLevel);
            if (Number.isFinite(max) && max > 0 && e.level > max) out.push({ type: e.type, level: e.level, max });
        }
        return out;
    } catch {
        return [];
    }
}

/**
 * Cheap first look for the inventory-change event: could a scan find something on this stack? A
 * listed id the slot already held (one egg used, one block placed) or one the pack is known to hand
 * out queues nothing - the round robin still looks at everyone.
 */
export function worthAScan(stack, before) {
    if (!stack) return false;
    if (stack.amount > stack.maxAmount) return true;
    if (isIllegalId(stack.typeId) && before?.typeId !== stack.typeId && !isGenItem(stack) && !packHasCached(stack.typeId, currentRule().removed)) return true;
    // a durability change keeps the item id: only a new item in the slot has its enchantments read
    return stack.maxAmount === 1 && before?.typeId !== stack.typeId && overEnchants(stack).length > 0;
}

// --- one player --------------------------------------------------------------------------------------

function slotsOf(player) {
    const out = [];
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
        for (let i = 0; i < inv.size; i++) out.push({ get: () => inv.getItem(i), set: (s) => inv.setItem(i, s) });
    }
    const eq = player.getComponent("minecraft:equippable");
    if (eq) {
        for (const slot of EQUIP_SLOTS) out.push({ get: () => eq.getEquipment(slot), set: (s) => eq.setEquipment(slot, s) });
    }
    return out;
}

/** Every item the player carries (inventory, armour, off-hand) - read-only. */
export function carriedItems(player) {
    const out = [];
    for (const slot of slotsOf(player)) {
        const item = slot.get();
        if (item) out.push(item);
    }
    return out;
}

const lastSeen = new Map(); // "playerId|checkId" -> { sig, tick } of an alert-only finding

function flagOnce(player, id, list, detail) {
    if (isExempt(player, "all")) return false; // the items group's exemption kind (flag would say no too)
    const key = `${player.id}|${id}`;
    // What was found, not how many: one block placed or one egg used is not a new finding.
    const sig = list.map((f) => `${f.item.typeId}:${f.note ?? ""}`).join(",");
    const prev = lastSeen.get(key);
    const now = system.currentTick;
    if (prev && prev.sig === sig && now - prev.tick < REPEAT_TICKS) return false;
    const block = flag(player, id, list.length > 1 ? `${detail} +${list.length - 1} more` : detail);
    if (block || checkCfg(id).action === "block") lastSeen.delete(key);
    else lastSeen.set(key, { sig, tick: now });
    return block;
}

export function forgetScanState(playerId) {
    for (const k of lastSeen.keys()) if (k.startsWith(`${playerId}|`)) lastSeen.delete(k);
}

function lowerEnchants(stack, bad) {
    const comp = stack.getComponent("minecraft:enchantable");
    for (const e of bad) {
        comp.removeEnchantment(e.type);
        try {
            comp.addEnchantment({ type: e.type, level: e.max });
        } catch (err) {
            warnThrottled("ac.items.enchant.lower", err); // the level could not go back on: it stays removed
        }
    }
}

function giveExtra(player, template, extra) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    const max = Math.max(1, template.maxAmount);
    while (extra > 0) {
        const piece = template.clone();
        piece.amount = Math.min(max, extra);
        extra -= piece.amount;
        const left = inv ? inv.addItem(piece) : piece;
        if (left) player.dimension.spawnItem(left, player.location);
    }
}

/** Is this slot's item an illegal item this player must lose (the pack's data re-read first when `fresh`)? */
function illegalFor(item, kept, fresh) {
    if (!isIllegalId(item.typeId) || kept().has(item.typeId)) return false;
    return !isPackItem(item, fresh);
}

/**
 * Scan one player for the three inventory checks and act on what the checks' actions allow.
 * `opts.trusted`: the Creative Lock lets this player use creative (they could take any item from the
 * creative menu) - Illegal Items leaves them alone. Returns { illegal, enchant, stack, removed:
 * [{ id, count }] } (what was found / taken), for tests. Not for a before-event: it changes the inventory.
 */
export function scanInventory(player, opts = {}) {
    const out = { illegal: 0, enchant: 0, stack: 0, removed: [] };
    const on = { ill: !opts.trusted && isChecked(player, ILLEGAL), en: isChecked(player, ENCHANT), st: isChecked(player, STACK) };
    if (!on.ill && !on.en && !on.st) return out;
    const found = { ill: [], en: [], st: [] };
    let keptSet;
    const kept = () => (keptSet ??= keptItems(player));
    // Before an item is TAKEN the pack's saved data is read again (this tick, unsaved edits flushed);
    // an alert-only look trusts the list from the last 5 s.
    const fresh = on.ill && checkCfg(ILLEGAL).action === "block";
    for (const slot of slotsOf(player)) {
        const item = slot.get();
        if (!item) continue;
        if (on.ill && illegalFor(item, kept, fresh)) {
            found.ill.push({ slot, item });
            continue; // it goes as a whole: nothing else to look at
        }
        if (on.en) {
            const bad = overEnchants(item);
            if (bad.length) found.en.push({ slot, item, bad, note: bad.map((e) => `${e.type.id}${e.level}`).join("") });
        }
        if (on.st && item.amount > item.maxAmount) found.st.push({ slot, item });
    }
    out.illegal = found.ill.length;
    out.enchant = found.en.length;
    out.stack = found.st.length;
    // A slot found by two checks holds ONE item object: both fixes change it, it is written back once.
    const gone = new Set();
    const dirty = new Map(); // slot -> the changed item
    const taken = { [ILLEGAL]: [], [ENCHANT]: [], [STACK]: [] };
    const removed = (check, item, count) => {
        taken[check].push({ stack: item, amount: count });
        const r = out.removed.find((x) => x.id === item.typeId);
        if (r) r.count += count;
        else out.removed.push({ id: item.typeId, count });
    };
    if (found.ill.length) {
        const f = found.ill[0];
        if (flagOnce(player, ILLEGAL, found.ill, `${short(f.item.typeId)} x${f.item.amount}`)) {
            for (const g of found.ill) {
                g.slot.set(undefined);
                removed(ILLEGAL, g.item, g.item.amount);
            }
        }
    }
    if (found.en.length) {
        const f = found.en[0];
        const e = f.bad[0];
        if (flagOnce(player, ENCHANT, found.en, `${short(e.type.id)} ${e.level}/${e.max} on ${short(f.item.typeId)}`)) {
            const del = checkCfg(ENCHANT).fix === "delete";
            for (const g of found.en) {
                if (del) {
                    g.slot.set(undefined);
                    gone.add(g.slot);
                    removed(ENCHANT, g.item, g.item.amount);
                } else {
                    lowerEnchants(g.item, g.bad);
                    dirty.set(g.slot, g.item);
                }
            }
        }
    }
    const extras = []; // "split": the part over the limit comes back as normal stacks, after the write-back
    if (found.st.length) {
        const f = found.st[0];
        if (flagOnce(player, STACK, found.st, `${short(f.item.typeId)} ${f.item.amount}/${f.item.maxAmount}`)) {
            const split = checkCfg(STACK).fix === "split";
            for (const g of found.st) {
                if (gone.has(g.slot)) continue;
                const extra = g.item.amount - g.item.maxAmount;
                if (!split) removed(STACK, g.item.clone(), extra);
                g.item.amount = g.item.maxAmount;
                dirty.set(g.slot, g.item);
                if (split) extras.push({ item: g.item, extra });
            }
        }
    }
    for (const [slot, item] of dirty) slot.set(item);
    for (const x of extras) giveExtra(player, x.item, x.extra);
    if (out.removed.length) tellRemoved(player, out.removed, taken);
    return out;
}

// "removal of an illegal item is logged with the item id and count": one staff log line per scan,
// and every stack taken is written down for Give Back (items_taken.js).
function tellRemoved(player, removed, taken) {
    for (const [check, list] of Object.entries(taken)) {
        if (!list.length) continue;
        try {
            recordTaken(player, check, list, check === ILLEGAL);
        } catch (e) {
            warnThrottled("ac.items.taken", e);
        }
    }
    const list = removed.map((r) => `${r.id} x${r.count}`).join(", ");
    try {
        addLog("ac", player.name, `items removed: ${list}`);
    } catch (e) {
        warnThrottled("ac.items.log", e);
    }
    try {
        player.sendMessage(`§c[AC]§r §7Removed from your inventory: §f${removed.map((r) => `${prettyId(r.id)} x${r.count}`).join(", ")} §7(staff can give it back)`);
    } catch {
        // left in between
    }
}

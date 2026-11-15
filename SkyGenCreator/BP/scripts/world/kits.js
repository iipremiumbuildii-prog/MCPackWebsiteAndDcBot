// world/kits.js — captured-inventory kits: create/delete, cooldown/cost/one-time/rank/chat-rank gating,
// and the starter kit auto-given on first join (only when a kit literally named "starter" exists).
// The starter kit always follows the owner's rules (kit_rules.js: wooden tools, Efficiency I +
// Unbreaking I, Curse of Vanishing, the KIT_TAG lore line): every save of it applies them, so does
// every time it is given, and an older world's saved one is brought up to them once per rules
// version (upgradeStarterKitOnce). The Kit Box (kitbox.js) shows the same kit.
import { EnchantmentTypes, EquipmentSlot, ItemStack, world } from "@minecraft/server";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { safe, warnThrottled } from "../core/events.js";
import { canAfford, fmtMoney, takeMoney } from "../core/money.js";
import { requireAdmin } from "../core/perm.js";
import { setSetting, settings } from "../core/settings.js";
import { err, menu, modal, ok } from "../core/ui.js";
import { duration, parseAmount, parseCount, roundMoney } from "../core/util.js";
// eco/ranks.js is another builder's module; code against its documented contract until it lands.
import { getRank } from "../eco/ranks.js";
import { applyStarterEnchants, KIT_RULES_VERSION, STARTER, withKitTag, woodenId } from "./kit_rules.js";
import { spawnKeptItem } from "./vanish_items.js";

const store = new Store("kits", () => ({}));
const ARMOR_SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];

// ---------------------------------------------------------------------------------------------
// Item capture / rebuild
// ---------------------------------------------------------------------------------------------

// A kit is stored as plain JSON, so it is rebuilt rather than copied: durability and any NBT a
// command-given item carried are NOT preserved. pvp/inv.js reuses both of these for its crash
// fallback, which is why they are exported.
export function snapshotItem(stack) {
    if (!stack) return undefined;
    const ench = stack.getComponent("minecraft:enchantable");
    return {
        typeId: stack.typeId,
        amount: stack.amount,
        nameTag: stack.nameTag,
        lore: stack.getLore(),
        enchants: ench ? ench.getEnchantments().map((e) => ({ id: e.type.id, level: e.level })) : [],
    };
}

// Returns undefined rather than throwing when the snapshot cannot be rebuilt: an item id that an
// add-on no longer defines, or an amount the type does not allow, must cost the player one item -
// not the whole kit they already paid for.
export function buildItem(snap) {
    let stack;
    try {
        stack = new ItemStack(snap.typeId, snap.amount);
    } catch (e) {
        warnThrottled(`kits.build.${snap?.typeId}`, e);
        return undefined;
    }
    if (snap.nameTag) stack.nameTag = snap.nameTag;
    try {
        if (snap.lore?.length) stack.setLore(snap.lore); // throws past 20 lines / 50 characters
    } catch (e) {
        warnThrottled(`kits.lore.${snap.typeId}`, e);
    }
    if (snap.enchants?.length) {
        const ench = stack.getComponent("minecraft:enchantable");
        for (const e of snap.enchants) {
            const type = EnchantmentTypes.get(e.id);
            if (!type) continue;
            // addEnchantment THROWS above the type's vanilla maximum, and an admin can easily
            // capture a /give-made Sharpness 10 sword into a kit. Clamp instead of losing the item.
            try {
                ench?.addEnchantment({ type, level: Math.max(1, Math.min(e.level, type.maxLevel)) });
            } catch (err) {
                warnThrottled(`kits.enchant.${e.id}`, err);
            }
        }
    }
    return stack;
}

export function captureFromPlayer(player) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const items = [];
    if (container) {
        for (let i = 0; i < container.size; i++) {
            const stack = container.getItem(i);
            if (stack) items.push(snapshotItem(stack));
        }
    }
    const equip = player.getComponent("minecraft:equippable");
    const armor = {};
    if (equip) {
        for (const slot of ARMOR_SLOTS) {
            const stack = equip.getEquipment(slot);
            if (stack) armor[slot] = snapshotItem(stack);
        }
    }
    return { items, armor };
}

/**
 * One starter-kit entry as the owner wants it (kit_rules.js): a tool or sword of any material
 * becomes the wooden one, the starter enchantments go on, and the KIT_TAG lore line. Anything else
 * the snapshot holds (name, lore, other enchantments, amount) is kept. Running it twice changes
 * nothing. An item this game cannot make is left as it was.
 */
export function starterSnap(snap) {
    const stack = buildItem({ ...snap, typeId: woodenId(snap.typeId) });
    if (!stack) return snap;
    applyStarterEnchants(stack);
    const out = snapshotItem(stack);
    out.lore = withKitTag(out.lore);
    return out;
}

function starterCapture(capture) {
    const armor = {};
    for (const [slot, snap] of Object.entries(capture.armor ?? {})) if (snap) armor[slot] = starterSnap(snap);
    return { items: (capture.items ?? []).map(starterSnap), armor };
}

const isStarter = (kit) => String(kit?.name ?? "").toLowerCase() === STARTER;

export function applyKit(player, kit) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const equip = player.getComponent("minecraft:equippable");
    // The starter kit follows the rules at the moment it is given too, whatever its saved copy says.
    const fix = isStarter(kit) ? starterSnap : (snap) => snap;
    for (const slot of ARMOR_SLOTS) {
        const snap = kit.armor?.[slot];
        if (!snap) continue;
        const stack = buildItem(fix(snap));
        if (!stack) continue;
        if (equip && !equip.getEquipment(slot)) equip.setEquipment(slot, stack);
        else {
            const left = container?.addItem(stack);
            if (left) spawnKeptItem(player.dimension, left, player.location);
        }
    }
    for (const snap of kit.items) {
        const stack = buildItem(fix(snap));
        if (!stack) continue;
        const left = container?.addItem(stack);
        // Kept: a given kit item that did not fit must not vanish the moment it lands (vanish_items.js).
        if (left) spawnKeptItem(player.dimension, left, player.location);
    }
}

// ---------------------------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------------------------

export function listKits() {
    return Object.values(store.data);
}

export function getKit(name) {
    return store.data[String(name).toLowerCase()];
}

// A kit's chat-rank gate (social/chatranks.js ids, lower case): holding ANY of them lets a player
// claim it - the donor kits (discord/donor_presets.js) list their own tier and every tier above.
// Undefined = anyone. Separate from `rank`, the progression rank (eco/ranks.js).
function cleanChatRanks(list) {
    const ids = [...new Set((Array.isArray(list) ? list : []).map((r) => String(r ?? "").trim().toLowerCase()).filter(Boolean))];
    return ids.length ? ids : undefined;
}

export function saveKit(name, capture, config = {}) {
    const key = name.toLowerCase();
    if (key === STARTER) capture = starterCapture(capture);
    store.data[key] = {
        name,
        items: capture.items,
        armor: capture.armor,
        cooldown: Math.max(0, Math.trunc(config.cooldown ?? 0)),
        cost: Math.max(0, roundMoney(config.cost ?? 0) || 0), // cents allowed
        oneTime: !!config.oneTime,
        rank: config.rank || undefined,
        chatRanks: cleanChatRanks(config.chatRanks),
    };
    store.save();
    return store.data[key];
}

export function updateKitConfig(name, config) {
    const kit = getKit(name);
    if (!kit) return { ok: false, error: `No kit named "${name}".` };
    kit.cooldown = Math.max(0, Math.trunc(config.cooldown ?? kit.cooldown));
    kit.cost = Math.max(0, roundMoney(config.cost ?? kit.cost) || 0);
    kit.oneTime = config.oneTime ?? kit.oneTime;
    kit.rank = config.rank || undefined;
    if (config.chatRanks !== undefined) kit.chatRanks = cleanChatRanks(config.chatRanks);
    store.save();
    return { ok: true, kit };
}

// Once per world and rules version (world init): a starter kit saved under older rules gets the
// current ones - its tools and swords become wooden and enchanted, everything that can hold it gets
// Curse of Vanishing, every item the KIT_TAG line. Every other item the admin put in it stays, and so
// do its cost / cooldown / one-time / rank settings. The version is recorded whether or not the world
// has a starter kit; later saves apply the rules anyway.
export function upgradeStarterKitOnce() {
    if ((Number(settings().starterKitRules) || 0) >= KIT_RULES_VERSION) return false;
    const kit = getKit(STARTER);
    if (kit) saveKit(kit.name, kit, kit);
    setSetting("starterKitRules", KIT_RULES_VERSION);
    return !!kit;
}

export function deleteKit(name) {
    const key = String(name).toLowerCase();
    if (!store.data[key]) return false;
    delete store.data[key];
    store.save();
    return true;
}

// ---------------------------------------------------------------------------------------------
// Claiming
// ---------------------------------------------------------------------------------------------

export function cooldownRemaining(player, kit) {
    const until = getPlayerData(player, `kitcd_${kit.name.toLowerCase()}`, 0);
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

// The chat ranks a player holds (lower-case ids) and a rank's name. social/index.js hands over
// social/chatranks.js's own readers at import: this file cannot import chatranks.js, which imports
// eco/ranks.js, which reaches this file again through core/rewards.js (a module evaluated half-way).
// Until then the "rank:<id>" player tags are read directly.
let chatRankReader = {
    held: (player) =>
        player
            .getTags()
            .filter((t) => t.toLowerCase().startsWith("rank:"))
            .map((t) => t.slice(5).trim().toLowerCase()),
    name: (id) => id,
};

export function setChatRankReader(reader) {
    chatRankReader = reader;
}

/** Does the player hold one of the kit's chat ranks (or has it no chat-rank gate)? */
export function holdsKitChatRank(player, kit) {
    if (!kit.chatRanks?.length) return true;
    const held = new Set(chatRankReader.held(player));
    return kit.chatRanks.some((id) => held.has(id));
}

export function canClaim(player, kit) {
    if (kit.rank && getRank(player).id !== kit.rank) return { ok: false, error: `Requires rank "${kit.rank}".` };
    if (!holdsKitChatRank(player, kit)) {
        const names = kit.chatRanks.map((id) => chatRankReader.name(id) ?? id);
        return { ok: false, error: `Requires the ${names.join(" / ")} chat rank.` };
    }
    if (kit.oneTime && getPlayerData(player, `kitused_${kit.name.toLowerCase()}`, false)) {
        return { ok: false, error: "You have already claimed this kit." };
    }
    const remain = cooldownRemaining(player, kit);
    if (remain > 0) return { ok: false, error: `On cooldown for ${duration(remain)}.` };
    if (kit.cost > 0 && !canAfford(player, kit.cost)) return { ok: false, error: `Costs ${fmtMoney(kit.cost)}.` };
    return { ok: true };
}

export function claimKit(player, name) {
    const kit = getKit(name);
    if (!kit) return { ok: false, error: `No kit named "${name}".` };
    const check = canClaim(player, kit);
    if (!check.ok) return check;
    if (kit.cost > 0 && !takeMoney(player, kit.cost)) return { ok: false, error: "Not enough money." };
    applyKit(player, kit);
    if (kit.cooldown > 0) setPlayerData(player, `kitcd_${kit.name.toLowerCase()}`, Date.now() + kit.cooldown * 1000);
    if (kit.oneTime) setPlayerData(player, `kitused_${kit.name.toLowerCase()}`, true);
    return { ok: true, kit };
}

// Shared by /kitcreate and the admin GUI's "create from inventory" button.
export async function promptKitConfig(player, current) {
    const res = await modal(player, {
        title: "Kit Settings",
        fields: [
            { key: "cooldown", type: "text", label: "Cooldown seconds (0 = none)", value: String(current.cooldown) },
            { key: "cost", type: "text", label: "Cost (0 = free)", value: String(current.cost) },
            { key: "oneTime", type: "toggle", label: "One-time claim per player", value: current.oneTime },
            { key: "rank", type: "text", label: "Required rank id (blank = any)", value: current.rank ?? "" },
            { key: "chatRanks", type: "text", label: "Chat rank ids that may claim it, comma-separated (blank = anyone)", value: (current.chatRanks ?? []).join(", ") },
        ],
    });
    if (!res) return undefined;
    const cooldown = parseCount(res.cooldown); // seconds
    const cost = parseAmount(res.cost); // money, cents allowed
    if (!Number.isFinite(cooldown) || !Number.isFinite(cost)) {
        err(player, "Cooldown and cost must be numbers.");
        return undefined;
    }
    const chatRanks = String(res.chatRanks ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return { cooldown, cost, oneTime: res.oneTime, rank: res.rank.trim() || undefined, chatRanks };
}

export async function runKitCreate(player, name) {
    if (getKit(name)) return { ok: false, error: `A kit named "${name}" already exists.` };
    const capture = captureFromPlayer(player);
    const config = await promptKitConfig(player, { cooldown: 0, cost: 0, oneTime: false, rank: "" });
    if (!config) return { ok: false, error: "Cancelled." };
    saveKit(name, capture, config);
    return { ok: true };
}

// Items a join hands BACK to a player (pvp/inv.js FALLBACK_KEY: the duel stash a crashed server left on
// them). Someone carrying one has played before, so they are no new player: their own items win and
// the starter kit is not added on top. Read by key, as pvp/inv.js imports this file.
const RESTORE_KEYS = ["duelstash"];

// Auto-give a kit literally named "starter" on a player's first ever join.
world.afterEvents.playerSpawn.subscribe(
    safe("kits.starter", (ev) => {
        if (!ev.initialSpawn) return;
        const player = ev.player;
        if (getPlayerData(player, "gotStarterKit", false)) return;
        setPlayerData(player, "gotStarterKit", true);
        if (RESTORE_KEYS.some((k) => getPlayerData(player, k, undefined) !== undefined)) return;
        const kit = getKit("starter");
        if (kit) applyKit(player, kit);
    }),
);

// ---------------------------------------------------------------------------------------------
// Player menu
// ---------------------------------------------------------------------------------------------

export function openKitsPlayerMenu(player, back) {
    const kits = listKits();
    return menu(player, {
        title: "Kits",
        body: kits.length ? "" : "§7No kits are available.",
        buttons: kits.map((k) => {
            const remain = cooldownRemaining(player, k);
            const tag = remain > 0 ? ` §7(${duration(remain)})` : k.cost > 0 ? ` §7(${fmtMoney(k.cost)})` : "";
            return { text: k.name + tag, run: () => claimAndReport(player, k.name) };
        }),
        back,
    });
}

function claimAndReport(player, name) {
    const res = claimKit(player, name);
    if (!res.ok) err(player, res.error);
    else ok(player, `You received the "${name}" kit!`);
}

export const kitsPlayerMenu = { text: "Kits", icon: "textures/blocks/chest_front", open: openKitsPlayerMenu };

// ---------------------------------------------------------------------------------------------
// Admin menu
// ---------------------------------------------------------------------------------------------

// kitbox.js hands its admin screen over at import (it imports this file, so this one cannot import it).
let kitBoxAdmin;
export function setKitBoxAdmin(open) {
    kitBoxAdmin = open;
}

// kits_presets.js hands over its "Add Preset Kits" flow the same way (it imports this file too).
let kitPresetsFlow;
export function setKitPresetsFlow(run) {
    kitPresetsFlow = run;
}

export function openKitsAdmin(player, back) {
    const kits = listKits();
    const self = () => openKitsAdmin(player, back);
    return menu(player, {
        title: "Kits",
        body:
            (kits.length ? "" : "§7No kits yet. Create one from your current inventory.\n") +
            '§7The kit named "starter" is given to new players and fills the Kit Boxes. Its tools are ' +
            "always wooden with Efficiency I + Unbreaking I, every item that can hold it gets Curse of Vanishing, " +
            'and every item carries a "Starter Kit" lore line.',
        buttons: [
            { text: "§aCreate from my inventory", run: () => createKitFlow(player, back) },
            kitPresetsFlow && { text: "§bAdd Preset Kits", run: () => (requireAdmin(player) ? kitPresetsFlow(player, self) : undefined) },
            kitBoxAdmin && { text: "Kit Boxes\n§7green shulker boxes", icon: "textures/blocks/shulker_top_green", run: () => kitBoxAdmin(player, self) },
            ...kits.map((k) => ({ text: k.name, run: () => openKitAdmin(player, k.name, back) })),
        ],
        back,
    });
}

async function createKitFlow(player, back) {
    const res = await modal(player, { title: "New Kit", fields: [{ key: "name", type: "text", label: "Kit name" }] });
    if (!res?.name) return openKitsAdmin(player, back);
    const result = await runKitCreate(player, res.name);
    if (!result.ok) err(player, result.error);
    else ok(player, `Kit "${res.name}" created from your inventory.`);
    return openKitsAdmin(player, back);
}

function openKitAdmin(player, name, back) {
    const kit = getKit(name);
    if (!kit) {
        err(player, "That kit no longer exists.");
        return openKitsAdmin(player, back);
    }
    const body =
        `§7Items: §f${kit.items.length}\n§7Cooldown: §f${kit.cooldown}s\n` +
        `§7Cost: §f${fmtMoney(kit.cost)}\n§7One-time: §f${kit.oneTime}\n§7Rank: §f${kit.rank ?? "any"}\n` +
        `§7Chat ranks: §f${kit.chatRanks?.join(", ") ?? "anyone"}`;
    return menu(player, {
        title: kit.name,
        body,
        buttons: [
            {
                text: "Re-capture my inventory",
                run: () => {
                    saveKit(kit.name, captureFromPlayer(player), kit);
                    ok(player, "Kit items updated.");
                    return openKitAdmin(player, name, back);
                },
            },
            { text: "Edit Settings", run: () => editKitSettings(player, name, back) },
            {
                text: "§cDelete",
                run: () => {
                    deleteKit(name);
                    ok(player, "Kit deleted.");
                    return openKitsAdmin(player, back);
                },
            },
        ],
        back: () => openKitsAdmin(player, back),
    });
}

async function editKitSettings(player, name, back) {
    const kit = getKit(name);
    const config = await promptKitConfig(player, kit);
    if (config) {
        updateKitConfig(name, config);
        ok(player, "Kit settings saved.");
    }
    return openKitAdmin(player, name, back);
}

export const kitsAdminMenu = { text: "Kits", icon: "textures/blocks/chest_front", open: openKitsAdmin };

/** /reset (world/reset.js): every kit cooldown and one-time claim, and the starter kit is owed again. */
export function forgetKitClaims(player) {
    for (const id of player.getDynamicPropertyIds()) {
        if (id.startsWith("sg:kitcd_") || id.startsWith("sg:kitused_")) player.setDynamicProperty(id, undefined);
    }
    setPlayerData(player, "gotStarterKit", undefined);
}

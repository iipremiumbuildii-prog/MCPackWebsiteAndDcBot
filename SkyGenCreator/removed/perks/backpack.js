// perks/backpack.js — per-player virtual storage, N slots by rank. Item snapshots (world/kits.js's
// snapshotItem/buildItem shape) keep name/lore/enchantments but NOT durability - the menu says so.
//
// core/db.js's getPlayerData/setPlayerData are documented as "small objects only, no chunking",
// and a backpack full of enchanted, named items can easily pass the 32767-byte-per-string dynamic
// property limit. So this file chunks its own player dynamic properties, the same way core/db.js
// chunks WORLD ones (see that file's header) - just keyed per player instead of per world.
import { command } from "../core/cmd.js";
import { Store } from "../core/db.js";
import { err, flow, menu, modal, ok } from "../core/ui.js";
import { parseAmount, prettyId } from "../core/util.js";
import { getRank } from "../eco/ranks.js";
import { buildItem, snapshotItem } from "../world/kits.js";

const CHUNK_CHARS = 10000;
const KEY = "sg:bp";
const HOTBAR_SIZE = 9;

function readChunked(player) {
    const head = player.getDynamicProperty(KEY);
    if (typeof head !== "number") return { items: [] };
    let text = "";
    for (let i = 0; i < head; i++) {
        const part = player.getDynamicProperty(`${KEY}#${i}`);
        if (typeof part !== "string") return { items: [] };
        text += part;
    }
    try {
        const data = JSON.parse(text);
        return Array.isArray(data.items) ? data : { items: [] };
    } catch {
        return { items: [] };
    }
}

function writeChunked(player, data) {
    const text = JSON.stringify(data);
    const old = player.getDynamicProperty(KEY);
    const count = Math.ceil(text.length / CHUNK_CHARS);
    for (let i = 0; i < count; i++) player.setDynamicProperty(`${KEY}#${i}`, text.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS));
    if (typeof old === "number") {
        for (let i = count; i < old; i++) player.setDynamicProperty(`${KEY}#${i}`, undefined);
    }
    player.setDynamicProperty(KEY, count);
}

export const loadBackpack = readChunked;
export const saveBackpack = writeChunked;

// ---------------------------------------------------------------------------------------------
// Slots by rank
// ---------------------------------------------------------------------------------------------

const store = new Store("backpacks_cfg", () => ({ enabled: true, defaultSlots: 9, byRank: {} }));

export function backpackSlots(player) {
    const cfg = store.data;
    return cfg.byRank[getRank(player).id] ?? cfg.defaultSlots;
}

// ---------------------------------------------------------------------------------------------
// Give-or-drop (mirrors the pattern used everywhere else a stack has to land somewhere)
// ---------------------------------------------------------------------------------------------

function giveOrDrop(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

// ---------------------------------------------------------------------------------------------
// Player menu
// ---------------------------------------------------------------------------------------------

function depositHand(player, back) {
    const data = loadBackpack(player);
    const slots = backpackSlots(player);
    if (data.items.length >= slots) {
        err(player, "Your backpack is full.");
        return openBackpackMenu(player, back);
    }
    const container = player.getComponent("minecraft:inventory")?.container;
    const stack = container?.getItem(player.selectedSlotIndex);
    if (!stack) {
        err(player, "You are not holding anything.");
        return openBackpackMenu(player, back);
    }
    data.items.push(snapshotItem(stack));
    saveBackpack(player, data);
    container.setItem(player.selectedSlotIndex, undefined);
    ok(player, "Deposited into your backpack.");
    return openBackpackMenu(player, back);
}

function depositHotbar(player, back) {
    const data = loadBackpack(player);
    const slots = backpackSlots(player);
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return openBackpackMenu(player, back);
    let deposited = 0;
    for (let i = 0; i < HOTBAR_SIZE && data.items.length < slots; i++) {
        const stack = container.getItem(i);
        if (!stack) continue;
        data.items.push(snapshotItem(stack));
        container.setItem(i, undefined);
        deposited++;
    }
    if (deposited) saveBackpack(player, data);
    if (!deposited) err(player, "Nothing from your hotbar would fit.");
    else ok(player, `Deposited ${deposited} stack${deposited === 1 ? "" : "s"} from your hotbar.`);
    return openBackpackMenu(player, back);
}

function takeOne(player, index, back) {
    const data = loadBackpack(player);
    const snap = data.items[index];
    if (!snap) return openBackpackMenu(player, back);
    data.items.splice(index, 1);
    saveBackpack(player, data);
    const stack = buildItem(snap);
    if (stack) giveOrDrop(player, stack);
    ok(player, "Took it out of your backpack.");
    return openBackpackMenu(player, back);
}

export function openBackpackMenu(player, back) {
    if (!store.data.enabled) {
        err(player, "Backpacks are turned off.");
        return back?.();
    }
    const data = loadBackpack(player);
    const slots = backpackSlots(player);
    return menu(player, {
        title: "Backpack",
        body:
            `§7${data.items.length}/${slots} slots used.\n` +
            "§7Item snapshots keep their name, lore and enchantments — not their durability.",
        buttons: [
            { text: "§aDeposit item in hand", icon: "textures/ui/plus", run: () => depositHand(player, back) },
            { text: "§aDeposit whole hotbar", icon: "textures/ui/plus", run: () => depositHotbar(player, back) },
            ...data.items.map((snap, i) => ({
                text: `${snap.nameTag || prettyId(snap.typeId)} §7x${snap.amount}`,
                run: () => takeOne(player, i, back),
            })),
        ],
        back,
    });
}

export const backpackPlayerMenu = { text: "Backpack", icon: "textures/items/shulker_box_white", group: "base", open: openBackpackMenu };

command({ name: "backpack", description: "Open your backpack" }, (ctx) => flow(ctx.player, (p) => openBackpackMenu(p)));

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

export async function openBackpackAdmin(player, back) {
    const cfg = store.data;
    const rows = Object.entries(cfg.byRank).map(([id, n]) => `${id}:${n}`).join(", ");
    const res = await modal(player, {
        title: "Backpacks",
        fields: [
            { key: "enabled", type: "toggle", label: "Enabled", value: cfg.enabled },
            { key: "defaultSlots", type: "slider", label: "Default slots", min: 0, max: 54, value: cfg.defaultSlots },
            { key: "byRank", type: "text", label: 'Per-rank overrides ("rankid:slots, rankid:slots")', value: rows },
        ],
    });
    if (!res) return back();
    const byRank = {};
    for (const part of res.byRank.split(",")) {
        const [id, n] = part.split(":").map((s) => s?.trim());
        const slots = parseAmount(n);
        if (id && Number.isFinite(slots) && slots >= 0) byRank[id] = slots;
    }
    cfg.enabled = !!res.enabled;
    cfg.defaultSlots = res.defaultSlots;
    cfg.byRank = byRank;
    store.save();
    ok(player, "Backpack settings saved.");
    return back();
}

export const backpackAdminMenu = { text: "Backpacks", icon: "textures/items/shulker_box_white", open: openBackpackAdmin };

// Shared set-up for scenario.sgenchant*.test.mjs: the whole pack booted (main.js), so the command
// gate, the admin panel, the anti-cheat and gens are the real ones.
import { EnchantmentTypes, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
__harness.fireStartup();
__harness.fireWorldLoad();

export const H = __harness;
export const ui = __uiHarness;
export { ItemStack, system };
export const item = await import("../../BP/scripts/sgenchant/item.js");
export const data = await import("../../BP/scripts/sgenchant/data.js");
export const active = await import("../../BP/scripts/sgenchant/active.js");
export const dim = __harness.dimension();

// The mock gives every enchantment max level 5; the game's real maxima (Feather Falling IV, Fortune
// III, Silk Touch I...) decide what is real and what is SG, so these tests use them.
const mockGet = EnchantmentTypes.get;
EnchantmentTypes.get = (id) => {
    const t = mockGet(id);
    const e = t && data.findEnchant(t.id);
    if (e) t.maxLevel = e.max;
    return t;
};

let n = 0;
/** A fresh player (op = admin through opsAreAdmins). */
export function addPlayer(name, op = false) {
    n++;
    return __harness.addPlayer({ name: `${name}${n}`, op, location: { x: n * 40, y: 65, z: 0 } });
}

export const inv = (p) => p.getComponent("minecraft:inventory").container;

/** Put a stack in the selected hotbar slot and return it as the inventory holds it. */
export function hold(p, typeId) {
    inv(p).setItem(p.selectedSlotIndex, new ItemStack(typeId, 1));
    active.forgetActive(p);
    return inv(p).getItem(p.selectedSlotIndex);
}

export const held = (p) => inv(p).getItem(p.selectedSlotIndex);

/** Run a command as the player and let its handler (next tick) run. Returns the new chat lines. */
export function cmd(p, text) {
    const before = p.messages.length;
    const res = __harness.runCommand(p, text);
    __harness.runTicks(1);
    return { res, lines: p.messages.slice(before).join("\n") };
}

/** Give the held item SG/real enchants directly. */
export function enchant(p, typeId, levels) {
    const s = hold(p, typeId);
    for (const [id, l] of Object.entries(levels)) item.applyEnchant(s, id, l);
    inv(p).setItem(p.selectedSlotIndex, s);
    active.forgetActive(p);
    return s;
}

export function realLevel(stack, id) {
    return stack.getComponent("minecraft:enchantable")?.getEnchantment(`minecraft:${id}`)?.level ?? 0;
}

export async function flush() {
    for (let i = 0; i < 60; i++) await Promise.resolve();
}

// Armour does not stack (the mock only knows tools are unstackable).
for (const id of ["helmet", "chestplate", "leggings", "boots"]) __harness.setMaxStack(`minecraft:diamond_${id}`, 1);

let spot = 0;
/** A fresh spot far from everything else. */
export const place = () => ({ x: 2000 + 50 * spot++, y: 70, z: 0 });
export const mob = (type, loc = place()) => __harness.spawnEntity(`minecraft:${type}`, "minecraft:overworld", loc);

/** Put an SG/real-enchanted item in an equipment slot. */
export function wear(p, slot, typeId, levels) {
    const s = new ItemStack(typeId, 1);
    for (const [id, l] of Object.entries(levels)) item.applyEnchant(s, id, l);
    p.getComponent("minecraft:equippable").setEquipment(slot, s);
    active.forgetActive(p);
    return s;
}

/** Replace entity[method] with a recorder; returns the list of argument lists. */
export function record(entity, method) {
    const calls = [];
    entity[method] = (...args) => (calls.push(args), true);
    return calls;
}

export const itemsAt = (loc, r = 2) => dim.getEntities({ type: "minecraft:item", location: loc, maxDistance: r });
export const total = (list, id) => list.filter((e) => e.getComponent("minecraft:item").itemStack.typeId === id).reduce((n, e) => n + e.getComponent("minecraft:item").itemStack.amount, 0);
export const spawnDrop = (typeId, amount, loc) => dim.spawnItem(new ItemStack(typeId, amount), { ...loc });

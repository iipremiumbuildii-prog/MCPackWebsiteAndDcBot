// perks/simple.js — the four perks with no state of their own: /feed, /repair, /smelt, /near.
// Each is gated the same way (perks/config.js's checkPerk) and, for repair/smelt, may cost money.
import { EquipmentSlot, ItemStack } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { isGenItem } from "../core/genitem.js";
import { canAfford, fmtMoney, takeMoney } from "../core/money.js";
import { ok } from "../core/ui.js";
import { prettyId } from "../core/util.js";
import { checkPerk, perkConfig, startPerkCooldown } from "./config.js";

// ---------------------------------------------------------------------------------------------
// /feed
// ---------------------------------------------------------------------------------------------

export function runFeed(player) {
    player.getComponent("minecraft:player.hunger")?.resetToMaxValue();
    player.getComponent("minecraft:player.saturation")?.resetToMaxValue();
}

command({ name: "feed", description: "Fully restore your hunger and saturation" }, (ctx) => {
    const check = checkPerk(ctx.player, "feed");
    if (!check.ok) return ctx.fail(check.error);
    runFeed(ctx.player);
    startPerkCooldown(ctx.player, "feed");
    ok(ctx.player, "You are fully fed.");
});

// ---------------------------------------------------------------------------------------------
// /repair — item in hand, or everything (inventory + armour + offhand). Armour/tools carry a
// "minecraft:durability" component; anything else (a block, a raw material) simply has none and
// is skipped. Container.getItem()/EntityEquippableComponent.getEquipment() hand back a COPY, so
// every repaired stack has to be written back with setItem()/setEquipment() or the fix is lost.
// ---------------------------------------------------------------------------------------------

const ARMOR_SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];

function tryRepair(stack) {
    const dur = stack?.getComponent("minecraft:durability");
    if (!dur || dur.damage === 0) return false;
    dur.damage = 0;
    return true;
}

export function runRepair(player, target) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const equip = player.getComponent("minecraft:equippable");
    let count = 0;
    if (target === "hand") {
        const stack = container?.getItem(player.selectedSlotIndex);
        if (tryRepair(stack)) {
            container.setItem(player.selectedSlotIndex, stack);
            count++;
        }
        return count;
    }
    if (container) {
        for (let i = 0; i < container.size; i++) {
            const stack = container.getItem(i);
            if (tryRepair(stack)) {
                container.setItem(i, stack);
                count++;
            }
        }
    }
    if (equip) {
        for (const slot of ARMOR_SLOTS) {
            const stack = equip.getEquipment(slot);
            if (tryRepair(stack)) {
                equip.setEquipment(slot, stack);
                count++;
            }
        }
    }
    return count;
}

command(
    {
        name: "repair",
        description: "Repair the item in your hand, or everything you are carrying and wearing",
        params: [{ name: "target", type: "enum", values: ["hand", "all"], optional: true }],
    },
    (ctx, target = "hand") => {
        const check = checkPerk(ctx.player, "repair");
        if (!check.ok) return ctx.fail(check.error);
        const cfg = perkConfig("repair");
        if (cfg.cost > 0 && !canAfford(ctx.player, cfg.cost)) return ctx.fail(`Repairing costs ${fmtMoney(cfg.cost)}.`);
        const count = runRepair(ctx.player, target);
        if (!count) return ctx.fail(target === "hand" ? "The item in your hand does not need repairing." : "Nothing needed repairing.");
        if (cfg.cost > 0) takeMoney(ctx.player, cfg.cost);
        startPerkCooldown(ctx.player, "repair");
        ok(ctx.player, `Repaired ${count} item${count === 1 ? "" : "s"}.`);
    },
);

// ---------------------------------------------------------------------------------------------
// /smelt — the stack in hand only, via a fixed raw -> smelted map (no furnace, no fuel).
// ---------------------------------------------------------------------------------------------

const LOG_WOODS = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry"];

export const SMELT_MAP = {
    "minecraft:raw_iron": "minecraft:iron_ingot",
    "minecraft:raw_gold": "minecraft:gold_ingot",
    "minecraft:raw_copper": "minecraft:copper_ingot",
    "minecraft:iron_ore": "minecraft:iron_ingot",
    "minecraft:gold_ore": "minecraft:gold_ingot",
    "minecraft:copper_ore": "minecraft:copper_ingot",
    "minecraft:deepslate_iron_ore": "minecraft:iron_ingot",
    "minecraft:deepslate_gold_ore": "minecraft:gold_ingot",
    "minecraft:deepslate_copper_ore": "minecraft:copper_ingot",
    "minecraft:ancient_debris": "minecraft:netherite_scrap",
    "minecraft:sand": "minecraft:glass",
    "minecraft:cobblestone": "minecraft:stone",
    "minecraft:stone": "minecraft:smooth_stone",
    "minecraft:clay_ball": "minecraft:brick",
    "minecraft:clay": "minecraft:terracotta",
    "minecraft:netherrack": "minecraft:nether_brick",
    "minecraft:chicken": "minecraft:cooked_chicken",
    "minecraft:beef": "minecraft:cooked_beef",
    "minecraft:porkchop": "minecraft:cooked_porkchop",
    "minecraft:mutton": "minecraft:cooked_mutton",
    "minecraft:rabbit": "minecraft:cooked_rabbit",
    "minecraft:cod": "minecraft:cooked_cod",
    "minecraft:salmon": "minecraft:cooked_salmon",
    "minecraft:potato": "minecraft:baked_potato",
};
for (const wood of LOG_WOODS) SMELT_MAP[`minecraft:${wood}_log`] = "minecraft:charcoal";

command({ name: "smelt", description: "Smelt the raw material in your hand" }, (ctx) => {
    const check = checkPerk(ctx.player, "smelt");
    if (!check.ok) return ctx.fail(check.error);
    const container = ctx.player.getComponent("minecraft:inventory")?.container;
    const stack = container?.getItem(ctx.player.selectedSlotIndex);
    const output = stack && SMELT_MAP[stack.typeId];
    if (!output) return ctx.fail("Hold something smeltable (a raw ore, a log, sand, clay, food, ...).");
    // A new stack has no "From: ... Generator" line, so smelting gen output would make it unsellable;
    // keeping the line would turn free /smelt into a sell-price boost (the Perk Shop sells Auto-Smelt).
    if (isGenItem(stack)) return ctx.fail("That came from a generator - sell it as it is. Smelting would make it unsellable.");
    const cfg = perkConfig("smelt");
    if (cfg.cost > 0 && !canAfford(ctx.player, cfg.cost)) return ctx.fail(`Smelting costs ${fmtMoney(cfg.cost)}.`);
    if (cfg.cost > 0) takeMoney(ctx.player, cfg.cost);
    container.setItem(ctx.player.selectedSlotIndex, new ItemStack(output, stack.amount));
    startPerkCooldown(ctx.player, "smelt");
    ok(ctx.player, `Smelted into ${prettyId(output)}.`);
});

// ---------------------------------------------------------------------------------------------
// /near — players within a radius, closest first, with distance in blocks. Same dimension only:
// a straight-line distance across dimensions would not mean anything.
// ---------------------------------------------------------------------------------------------

const NEAR_DEFAULT_RADIUS = 50;
const NEAR_MAX_RADIUS = 250;

export function runNear(player, radius) {
    const here = player.location;
    return player.dimension
        .getPlayers({ location: here, maxDistance: radius })
        .filter((p) => p.id !== player.id)
        .map((p) => ({ name: p.name, distance: Math.hypot(p.location.x - here.x, p.location.y - here.y, p.location.z - here.z) }))
        .sort((a, b) => a.distance - b.distance);
}

command(
    { name: "near", description: "List players near you, closest first", params: [{ name: "radius", type: "int", optional: true }] },
    (ctx, radius) => {
        const check = checkPerk(ctx.player, "near");
        if (!check.ok) return ctx.fail(check.error);
        const r = Math.max(5, Math.min(NEAR_MAX_RADIUS, radius ?? NEAR_DEFAULT_RADIUS));
        const list = runNear(ctx.player, r);
        startPerkCooldown(ctx.player, "near");
        if (!list.length) return ctx.reply(`No other players within ${r} blocks.`);
        ctx.reply(list.map((p) => `§f${p.name} §7- §f${Math.round(p.distance)}m`).join("\n"));
    },
);

// A no-op import target so perks/index.js can pull this file in for its side effects alone.
export const registered = true;

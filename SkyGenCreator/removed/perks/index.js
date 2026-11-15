// perks/index.js — assembles the six simple perks into one "Perks" player-menu entry and one
// "Perks" admin section. Every sub-file declares its own command(s) at import time; this file only
// builds the menus on top of what they export. (Backpacks, graves and launchpads were removed at
// the owner's request - retired.js hands back anything they were still holding.)
import { ItemStack } from "@minecraft/server";
import { isGenItem } from "../core/genitem.js";
import { registerModule } from "../core/modules.js";
import { canAfford, fmtMoney, takeMoney } from "../core/money.js";
import { err, menu, ok } from "../core/ui.js";
import { prettyId } from "../core/util.js";
import { getBackLocation, getSpawn, requestTeleport } from "../world/warps.js";

import { checkPerk, editPerk, PERK_META, perkConfig, startPerkCooldown } from "./config.js";
import { initRetired } from "./retired.js";
import { runFeed, runNear, runRepair, SMELT_MAP } from "./simple.js";
import { findLandingSpot, openRtpAdmin } from "./teleport.js";

// ---------------------------------------------------------------------------------------------
// Player menu — one "Perks" entry, buttons mirror the six commands exactly.
// ---------------------------------------------------------------------------------------------

function doFeed(player) {
    const check = checkPerk(player, "feed");
    if (!check.ok) return err(player, check.error);
    runFeed(player);
    startPerkCooldown(player, "feed");
    ok(player, "You are fully fed.");
}

function doRepair(player, target) {
    const check = checkPerk(player, "repair");
    if (!check.ok) return err(player, check.error);
    const cfg = perkConfig("repair");
    if (cfg.cost > 0 && !canAfford(player, cfg.cost)) return err(player, `Repairing costs ${fmtMoney(cfg.cost)}.`);
    const count = runRepair(player, target);
    if (!count) return err(player, target === "hand" ? "The item in your hand does not need repairing." : "Nothing needed repairing.");
    if (cfg.cost > 0) takeMoney(player, cfg.cost);
    startPerkCooldown(player, "repair");
    ok(player, `Repaired ${count} item${count === 1 ? "" : "s"}.`);
}

function doSmelt(player) {
    const check = checkPerk(player, "smelt");
    if (!check.ok) return err(player, check.error);
    const container = player.getComponent("minecraft:inventory")?.container;
    const stack = container?.getItem(player.selectedSlotIndex);
    const output = stack && SMELT_MAP[stack.typeId];
    if (!output) return err(player, "Hold something smeltable (a raw ore, a log, sand, clay, food, ...).");
    // Same rule as the /smelt command (simple.js): gen output would lose its sell tag.
    if (isGenItem(stack)) return err(player, "That came from a generator - sell it as it is. Smelting would make it unsellable.");
    const cfg = perkConfig("smelt");
    if (cfg.cost > 0 && !canAfford(player, cfg.cost)) return err(player, `Smelting costs ${fmtMoney(cfg.cost)}.`);
    if (cfg.cost > 0) takeMoney(player, cfg.cost);
    container.setItem(player.selectedSlotIndex, new ItemStack(output, stack.amount));
    startPerkCooldown(player, "smelt");
    ok(player, `Smelted into ${prettyId(output)}.`);
}

function doNear(player) {
    const check = checkPerk(player, "near");
    if (!check.ok) return err(player, check.error);
    const list = runNear(player, 50);
    startPerkCooldown(player, "near");
    if (!list.length) return err(player, "No other players within 50 blocks.");
    player.sendMessage(list.map((p) => `§f${p.name} §7- §f${Math.round(p.distance)}m`).join("\n"));
}

function doBack(player) {
    const check = checkPerk(player, "back");
    if (!check.ok) return err(player, check.error);
    const dest = getBackLocation(player);
    if (!dest) return err(player, "You have nowhere to go back to yet.");
    startPerkCooldown(player, "back");
    requestTeleport(player, dest, "where you were");
}

function doRtp(player) {
    const check = checkPerk(player, "rtp");
    if (!check.ok) return err(player, check.error);
    const cfg = perkConfig("rtp");
    const spawn = getSpawn();
    const center = spawn && spawn.dim === player.dimension.id ? spawn.pos : player.location;
    const spot = findLandingSpot(player.dimension, center, cfg.radius, cfg.maxAttempts);
    if (!spot) return err(player, `Could not find anywhere solid to land within ${cfg.radius} blocks.`);
    startPerkCooldown(player, "rtp");
    requestTeleport(player, { dim: player.dimension.id, pos: spot, rot: player.getRotation() }, "a random spot");
}

function openRepairMenu(player, back) {
    return menu(player, {
        title: "Repair",
        buttons: [
            { text: "Repair item in hand", run: () => doRepair(player, "hand") },
            { text: "Repair everything", run: () => doRepair(player, "all") },
        ],
        back,
    });
}

export function openPerksMenu(player, back) {
    return menu(player, {
        title: "Perks",
        buttons: [
            { text: "Feed", icon: "textures/items/apple", run: () => doFeed(player) },
            { text: "Repair...", icon: "textures/ui/icon_hammer", run: () => openRepairMenu(player, () => openPerksMenu(player, back)) },
            { text: "Smelt", icon: "textures/blocks/furnace_front", run: () => doSmelt(player) },
            { text: "Near", icon: "textures/ui/icon_multiplayer", run: () => doNear(player) },
            { text: "Back", icon: "textures/items/ender_pearl", run: () => doBack(player) },
            { text: "Random Teleport", icon: "textures/items/ender_pearl", run: () => doRtp(player) },
        ],
        back,
    });
}

export const perksPlayerMenu = { text: "Perks", icon: "textures/ui/gear", group: "base", open: openPerksMenu };

// ---------------------------------------------------------------------------------------------
// Admin menu — one screen per perk (the generic editor for five of them, RTP's own for the sixth
// because it has an extra radius/attempts pair).
// ---------------------------------------------------------------------------------------------

export function openPerksAdmin(player, back) {
    const again = () => openPerksAdmin(player, back);
    return menu(player, {
        title: "Perks",
        buttons: PERK_META.map((m) =>
            m.id === "rtp"
                ? { text: m.label, run: () => openRtpAdmin(player, again) }
                : { text: m.label, run: () => editPerk(player, m.id, again) },
        ),
        back,
    });
}

export const perksAdminMenu = { text: "Perks", icon: "textures/ui/gear", open: openPerksAdmin };

registerModule({
    id: "perks",
    init() {
        initRetired(); // return old backpack contents, drop old graves' items
    },
    adminMenu: [perksAdminMenu],
    playerMenu: [perksPlayerMenu],
});

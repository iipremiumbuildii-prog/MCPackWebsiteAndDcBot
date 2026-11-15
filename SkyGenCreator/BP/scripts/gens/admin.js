import { BlockTypes, world } from "@minecraft/server";
import { TIER_MAX, tierSuffix } from "../core/genitem.js";
import { setSetting } from "../core/settings.js";
import { fmtMoney } from "../core/money.js";
import { clip, confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { commas, parseAmount, parseCount, vecStr } from "../core/util.js";
import { openBlockGen } from "./blockgen.js";
import { baseTicks, fmtSecs, genOpts, ladderText, parseSeconds, tierOf } from "./levels.js";
import { trustMenu } from "./menu.js";
import { giveEggs } from "./place.js";
import {
    allowDroppers,
    countGens,
    defaultDelayTicks,
    deleteGenType,
    dropsToInventory,
    editGenType,
    genLimitText,
    getGenType,
    getGenTypes,
    isDefaultType,
    maxGens,
    nameProblem,
    othersCanMine,
    tagDrops,
} from "./registry.js";
import { isRarity, RARITIES, rarityInfo, rarityOf } from "./rarity.js";
import { respawnMenu } from "./respawn.js";
import { countsByType, genCount, gensOf, topOwners } from "./storage.js";

function typeLine(t) {
    const speed = t.mode === "drop" ? `${fmtSecs(t.interval)}s drop` : `${fmtSecs(baseTicks(t))}s miner${t.defaultDelay ? " (default)" : ""}`;
    const r = rarityInfo(rarityOf(t));
    return `${r.color}${r.name} §8| §7${speed} §8| §7${t.price ? fmtMoney(t.price) : "not sold"}${t.enabled ? "" : " §8| §cdisabled"}`;
}

// The short form for a list row (24 characters a line): rarity and price; the full line is in the body.
function typeRow(t) {
    const r = rarityInfo(rarityOf(t));
    return `${r.color}${r.name} §7· ${t.price ? fmtMoney(t.price) : "not sold"}`;
}

// --- editing one type --------------------------------------------------------------------------

// The whole-number slider position of a type's product amount (an average may have a fraction).
function shownAmount(t) {
    return Math.min(64, Math.max(1, Math.floor(t.productAmount ?? 1)));
}

async function editType(player, id, back) {
    const t = getGenType(id);
    if (!t) return err(player, "That gen type is gone.");
    const drop = t.mode === "drop";
    const res = await modal(player, {
        title: `Edit ${t.name}`,
        submit: "Save",
        fields: [
            { key: "name", type: "text", label: "Display name", value: t.name },
            { key: "block", type: "text", label: "Block id", value: t.block },
            drop && { key: "item", type: "text", label: "Item it drops", value: t.item ?? "minecraft:coal" },
            drop && { key: "amount", type: "slider", label: "Items per drop", min: 1, max: 64, value: t.amount },
            drop && { key: "ticks", type: "slider", label: "Drop interval (ticks)", min: 5, max: 600, step: 5, value: Math.min(600, Math.max(5, t.interval)) },
            !drop && { key: "useDefault", type: "toggle", label: `Use the default miner time (§f${fmtSecs(defaultDelayTicks())}s§r)`, value: t.defaultDelay },
            !drop && { key: "secs", type: "text", label: "Own miner time in seconds when the toggle is off (0.25 - 3600)", value: fmtSecs(t.delay) },
            { key: "product", type: "text", label: "Auto miner product (item id)", value: t.product },
            { key: "productAmount", type: "slider", label: "Items per production", min: 1, max: 64, value: shownAmount(t) },
            { key: "price", type: "text", label: "Shop price (0 = not sold)", value: String(t.price) },
            { key: "enabled", type: "toggle", label: "Enabled", value: t.enabled },
            {
                key: "rarity",
                type: "dropdown",
                label: "Gen Shop section\n§7Auto = placed by its price",
                options: ["Auto (by price)", ...RARITIES.map((r) => `${r.color}${r.name}`)],
                value: isRarity(t.rarity) ? RARITIES.findIndex((r) => r.id === t.rarity) + 1 : 0,
            },
        ],
    });
    if (!res) return back?.(player);

    // (No "upgrades into" / "upgrade cost" any more: a gen never turns into another gen - Evolve raises
    // its tier, priced off this egg price, gens/levels.js tierCost. A stored `next` stays as it is:
    // it is only what an unsold type's upgrades are priced from, levels.js basePrice.)
    const price = parseAmount(res.price);
    const name = res.name || t.name;
    if (Number.isNaN(price)) return err(player, "The price must be a number.");
    if (!BlockTypes.get(res.block)) return err(player, `"§f${res.block}§c" is not a block in this game.`);
    // Existing default names are all short; a longer one would make its drops untaggable.
    if (name !== t.name && nameProblem(name)) return err(player, nameProblem(name));
    const secs = drop || res.useDefault ? undefined : parseSeconds(res.secs);
    if (Number.isNaN(secs)) return err(player, `"${res.secs}" is not a time between 0.25 and 3600 seconds.`);

    const patch = {
        name,
        block: res.block,
        product: String(res.product).trim() || t.block,
        // an average such as lapis ore's 6.5 shows as 6 on the slider and is kept unless it is moved
        productAmount: res.productAmount === shownAmount(t) ? t.productAmount : res.productAmount,
        price: Math.max(0, price),
        enabled: !!res.enabled,
        // "auto" (not undefined, which a save would drop and let a default's preset come back):
        // gens/rarity.js places it by price. A form without the field keeps what it had.
        rarity: res.rarity === undefined ? t.rarity : res.rarity > 0 ? (RARITIES[res.rarity - 1]?.id ?? "auto") : "auto",
    };
    if (drop) {
        patch.interval = res.ticks;
        patch.amount = res.amount;
        patch.item = res.item;
    } else {
        patch.defaultDelay = !!res.useDefault;
        if (secs !== undefined) patch.delay = secs;
    }
    editGenType(id, patch);
    ok(player, `Saved §f${patch.name}§a.`);
    await back?.(player);
}

async function typeList(player, back) {
    const types = getGenTypes();
    const counts = countsByType();
    await menu(player, {
        title: "Gen types",
        body: `§7${types.length} types, ${commas(genCount())} gens placed.`,
        buttons: [
            ...types.map((t) => ({
                text: `${clip(`${t.enabled ? "§f" : "§7"}${t.name}§r §7(${counts.get(t.id) ?? 0})`)}\n${clip(typeRow(t))}`,
                run: (p) => typeActions(p, t.id, (q) => typeList(q, back)),
            })),
        ],
        back,
    });
}

async function typeActions(player, id, back) {
    const t = getGenType(id);
    if (!t) return back?.(player);
    await menu(player, {
        title: t.name,
        body: `§7id §f${t.id}\n§7block §f${t.block}\n${typeLine(t)}`,
        buttons: [
            { text: "Edit", icon: "textures/ui/hammer_l", run: (p) => editType(p, id, back) },
            {
                text: "Give me 16 eggs",
                icon: "textures/ui/icon_recipe_item",
                run: (p) => {
                    giveEggs(p, id, 16);
                    ok(p, `16x §f${t.name}§a eggs.`);
                },
            },
            !isDefaultType(id) && {
                text: "§cDelete type",
                icon: "textures/ui/icon_trash",
                run: async (p) => {
                    const placed = countsByType().get(id) ?? 0;
                    const body = placed
                        ? `§e${placed}§r gens of this type are placed. They keep working from the saved definition, but the type disappears from menus, the shop and upgrade paths.`
                        : "Remove this custom gen type?";
                    if (!(await confirm(p, `Delete ${t.name}`, body))) return;
                    deleteGenType(id);
                    ok(p, "Type retired.");
                    await back?.(p);
                },
            },
        ],
        back,
    });
}

// --- giving eggs ---------------------------------------------------------------------------------

async function giveMenu(player, back) {
    const types = getGenTypes();
    const players = world.getAllPlayers();
    const res = await modal(player, {
        title: "Give gen eggs",
        submit: "Give",
        fields: [
            { key: "type", type: "dropdown", label: "Gen type", options: types.map((t) => t.name) },
            { key: "amount", type: "slider", label: "Amount", min: 1, max: 64, value: 1 },
            { key: "who", type: "dropdown", label: "To", options: players.map((p) => p.name) },
        ],
    });
    if (!res) return back?.(player);
    const type = types[res.type];
    const target = players[res.who];
    if (!type || !target?.isValid) return err(player, "That player left.");
    giveEggs(target, type.id, res.amount);
    if (target.id !== player.id) info(target, `You received §f${res.amount}x ${type.name}§7 gen eggs.`);
    ok(player, `Gave §f${res.amount}x ${type.name}§a to §f${target.name}§a.`);
    await back?.(player);
}

// --- levels, storage and the auto miner ----------------------------------------------------------

// Every knob here is a multiplier like 1.25, not an amount of money - so these use a plain float parse
// and fall back to the current value rather than rounding the economy to the cent.
function decimal(text, fallback) {
    const v = parseFloat(String(text).replace(/[^0-9.\-]/g, ""));
    return Number.isFinite(v) ? v : fallback;
}

function sampleLadders() {
    const types = getGenTypes();
    const picks = [getGenType("coal") ?? types[0], getGenType("diamond") ?? types[types.length - 1]].filter(Boolean);
    const seen = new Set();
    return picks
        .filter((t) => !seen.has(t.id) && seen.add(t.id))
        .map((t) => ladderText(t.id))
        .join("\n\n");
}

async function levelsForm(player, back) {
    const o = genOpts();
    const res = await modal(player, {
        title: "Levels & Auto Miner",
        submit: "Save",
        fields: [
            { key: "maxLevel", type: "slider", label: "Max gen level", min: 0, max: 20, value: Math.min(20, o.maxLevel) },
            { key: "speed", type: "slider", label: "Speed per level (% of the previous delay)", min: 50, max: 100, value: Math.round(o.speedFactor * 100) },
            { key: "lBase", type: "text", label: "Level cost = egg price x this", value: String(o.levelCostBase) },
            { key: "lGrowth", type: "text", label: "...times this per level", value: String(o.levelCostGrowth) },
            { key: "sBase", type: "text", label: "Storage at slot L0 (items)", value: String(o.storageBase) },
            { key: "sMax", type: "slider", label: "Max storage slot", min: 0, max: 10, value: Math.min(10, o.maxStorageLevel) },
            { key: "sCostBase", type: "text", label: "Storage cost = egg price x this", value: String(o.storageCostBase) },
            { key: "sCostGrowth", type: "text", label: "...times this per slot", value: String(o.storageCostGrowth) },
            { key: "miner", type: "text", label: "Auto miner cost = egg price x this", value: String(o.autoMinerCostFactor) },
            { key: "slow", type: "slider", label: "Auto miner is this many times slower than mining by hand", min: 1, max: 60, value: Math.round(Math.min(60, o.autoMinerSlowdown)) },
            { key: "offline", type: "toggle", label: "Auto miner runs while the owner is offline", value: o.autoMinerOffline },
            { key: "claim", type: "dropdown", label: "Claim Storage pays", options: ["Cash", "Items"], value: o.claimMode === "items" ? 1 : 0 },
            {
                key: "maxTier",
                type: "slider",
                label: "Evolve: highest tier (V2, V3... at max level, +20% sell and miner speed each; 1 = off)",
                min: 1,
                max: TIER_MAX,
                value: o.maxTier,
            },
            { key: "tBase", type: "text", label: "Evolve to V2 costs egg price x this", value: String(o.tierCostBase) },
            { key: "tGrowth", type: "text", label: "...times this per tier after that", value: String(o.tierCostGrowth) },
        ],
    });
    if (!res) return back?.(player);
    setSetting("genMaxLevel", res.maxLevel);
    setSetting("genSpeedFactor", Math.max(0.05, Math.min(1, res.speed / 100)));
    setSetting("genLevelCostBase", Math.max(0, decimal(res.lBase, o.levelCostBase)));
    setSetting("genLevelCostGrowth", Math.max(1, decimal(res.lGrowth, o.levelCostGrowth)));
    setSetting("genStorageBase", Math.max(1, Math.floor(decimal(res.sBase, o.storageBase))));
    setSetting("genMaxStorageLevel", res.sMax);
    setSetting("genStorageCostBase", Math.max(0, decimal(res.sCostBase, o.storageCostBase)));
    setSetting("genStorageCostGrowth", Math.max(1, decimal(res.sCostGrowth, o.storageCostGrowth)));
    setSetting("genAutoMinerCostFactor", Math.max(0, decimal(res.miner, o.autoMinerCostFactor)));
    setSetting("genAutoMinerSlowdown", res.slow);
    setSetting("genAutoMinerOffline", !!res.offline);
    setSetting("genClaimMode", res.claim === 1 ? "items" : "cash");
    setSetting("genMaxTier", Math.max(1, Math.min(TIER_MAX, Math.floor(Number(res.maxTier) || o.maxTier))));
    setSetting("genTierCostBase", Math.max(0, decimal(res.tBase, o.tierCostBase)));
    setSetting("genTierCostGrowth", Math.max(1, decimal(res.tGrowth, o.tierCostGrowth)));
    ok(player, "Level settings saved.");
    await back?.(player);
}

export async function levelsMenu(player, back) {
    const o = genOpts();
    await menu(player, {
        title: "Levels & Auto Miner",
        body: `§7Every gen can be levelled (speed), given bigger storage and an auto miner. Prices are worked out from each type's egg price, so a new type is priced automatically.\n\n§7Claim pays §f${o.claimMode === "items" ? "items" : "cash"}§7, auto miner runs §f${o.autoMinerOffline ? "on wall-clock time (offline too)" : "only while the owner is online"}§7, Evolve §f${o.maxTier > 1 ? `at max level, up to V${o.maxTier}: the same gen, +20% sell price and miner speed a tier` : "is off"}§7.\n\n${sampleLadders()}`,
        buttons: [{ text: "Edit the numbers", icon: "textures/ui/settings_glyph_color_2x", run: (p) => levelsForm(p, (q) => levelsMenu(q, back)) }],
        back,
    });
}

// --- settings and stats ----------------------------------------------------------------------------

async function settingsMenu(player, back) {
    const res = await modal(player, {
        title: "Gen settings",
        submit: "Save",
        fields: [
            // A text box, not a slider: a slider capped big limits at 500 and snapped odd numbers.
            { key: "max", type: "text", label: "Max gens per player (0 = no limit)", value: String(maxGens()) },
            { key: "inv", type: "toggle", label: "Mined gen drops go straight to the inventory\n§7(a full inventory sends the rest into the gen's storage)", value: dropsToInventory() },
            { key: "others", type: "toggle", label: "Anyone may mine anyone's gens", value: othersCanMine() },
            { key: "tag", type: "toggle", label: "Mark everything a gen produces\n§7(\"From: <type> Generator\" - needed to sell it)", value: tagDrops() },
            {
                key: "droppers",
                type: "toggle",
                label: "Allow gens that pop items out on their own (old droppers)\n§7Off: every gen must be broken to get its item; a drop machine you made acts as a normal gen.",
                value: allowDroppers(),
            },
        ],
    });
    if (!res) return back?.(player);
    const max = String(res.max ?? "").trim() === "" ? 0 : parseCount(String(res.max));
    if (!Number.isFinite(max) || max < 0) {
        err(player, `"${res.max}" is not a number of gens. Nothing was saved.`);
        return back?.(player);
    }
    setSetting("maxGensPerPlayer", max);
    setSetting("genDropsToInventory", !!res.inv);
    setSetting("genOthersCanMine", !!res.others);
    setSetting("genTagDrops", !!res.tag);
    setSetting("genAllowDroppers", !!res.droppers);
    ok(player, `Gen settings saved. Gen limit: §f${genLimitText()}§a.`);
    await back?.(player);
}

async function statsMenu(player, back) {
    const counts = countsByType();
    const byType = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([id, n]) => `§7${getGenType(id)?.name ?? id} §f${commas(n)}`)
        .join("\n");
    const owners = topOwners(10)
        .map((o, i) => `§8${i + 1}. §f${o.name} §7${commas(o.count)}`)
        .join("\n");
    const limit = maxGens() > 0 ? `\n§7Limit per player §f${maxGens()}` : "";
    await menu(player, {
        title: "Gen stats",
        body: `§7Total gens §f${commas(genCount())}${limit}\n\n§lBy type§r\n${byType || "§8none"}\n\n§lTop owners§r\n${owners || "§8none"}`,
        buttons: [],
        back,
    });
}

// --- the module menus --------------------------------------------------------------------------------

export const adminMenu = {
    id: "gens",
    text: "Gens",
    icon: "textures/ui/hammer_l",
    open(player, back) {
        const again = (q) => adminMenu.open(q, back);
        return menu(player, {
            title: "§lGens",
            body: `§7${commas(genCount())} gens placed across ${getGenTypes().length} types.`,
            buttons: [
                { text: "Gen types", icon: "textures/ui/book_edit_default", run: (p) => typeList(p, again) },
                { text: "§aMake any block a gen", icon: "textures/ui/color_plus", run: (p) => openBlockGen(p, again) },
                { text: "Miner Times", icon: "textures/ui/settings_glyph_color_2x", run: (p) => respawnMenu(p, again) },
                { text: "Give gen eggs", icon: "textures/ui/icon_recipe_item", run: (p) => giveMenu(p, again) },
                { text: "Levels & Auto Miner", icon: "textures/items/sugar", run: (p) => levelsMenu(p, again) },
                { text: "Gen settings", icon: "textures/ui/settings_glyph_color_2x", run: (p) => settingsMenu(p, again) },
                { text: "Stats", icon: "textures/ui/creative_icon", run: (p) => statsMenu(p, again) },
            ],
            back,
        });
    },
};

export async function myGens(player, back) {
    const mine = gensOf(player.id);
    // Counted per type AND tier: "Coal Ore 3" and "Coal Ore V2 1" are different gens to their owner.
    const counts = new Map();
    for (const g of mine) {
        const label = `${getGenType(g.rec.t)?.name ?? g.rec.t}${tierSuffix(tierOf(g.rec))}`;
        counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const summary = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([label, n]) => `§7${label} §f${n}`)
        .join("\n");
    const places = mine
        .slice(0, 20)
        .map((g) => `§7${getGenType(g.rec.t)?.name ?? g.rec.t}${tierSuffix(tierOf(g.rec))} §f${vecStr(g.pos)}`)
        .join("\n");
    const max = maxGens();
    const owned = max > 0 ? `§7You own §f${mine.length}§7 of §f${max}§7 gens.` : `§7You own §f${mine.length}§7 gen${mine.length === 1 ? "" : "s"}.`;
    await menu(player, {
        title: "My Gens",
        body: `${owned}\n\n${summary || "§8You have not placed any gens yet."}${
            places ? `\n\n§lWhere§r\n${places}${mine.length > 20 ? `\n§8...and ${mine.length - 20} more` : ""}` : ""
        }`,
        buttons: [{ text: "Trusted players", icon: "textures/items/paper", run: (p) => trustMenu(p, (q) => myGens(q, back)) }],
        back,
    });
}

export const playerMenu = {
    text: "My Gens",
    icon: "textures/ui/creative_icon",
    open: (player, back) => myGens(player, back),
};

// {gens} is always the count; {maxgens} is the limit, or "unlimited" when none is set (the default).
export function hud(player) {
    return { gens: countGens(player.id), maxgens: genLimitText() };
}

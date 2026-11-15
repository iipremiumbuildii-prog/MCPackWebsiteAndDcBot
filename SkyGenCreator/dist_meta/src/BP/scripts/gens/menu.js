import { system, world } from "@minecraft/server";
import { onInteractBefore, PRIORITY } from "../core/events.js";
import { fmtMoney, getMoney } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { confirm, err, flow, info, menu, modal, ok } from "../core/ui.js";
import { commas, posKey, prettyId, vecStr } from "../core/util.js";
import { getPrice } from "../eco/prices.js";
import { tierFactor } from "../core/genitem.js";
import {
    buyAutoMiner,
    buyLevel,
    buyStorage,
    claimStorage,
    clearBlock,
    evolveTier,
    pickUpGen,
    setBlock,
    toggleAutoMiner,
} from "./actions.js";
import {
    accrue,
    autoMinerCost,
    canEvolve,
    capacityOf,
    genLabel,
    genOpts,
    levelCost,
    levelOf,
    machineTicks,
    minerOn,
    minerSeconds,
    productOf,
    resetAccrual,
    storageCost,
    storageLevelOf,
    storedOf,
    tierBonusText,
    tierCost,
    tierOf,
    usesStorage,
} from "./levels.js";
import { brokeRecently } from "./mine.js";
import { genOwnerName } from "./owner.js";
import { eggTypeOf, getGenType, getGenTypes, placedBlockOf } from "./registry.js";
import { addTrust, deleteGen, getGen, getTrust, markDirty, removeTrust, setGen } from "./storage.js";
import { requiredTool, toolText } from "./tools.js";

// Breaking and interacting can both fire on a touch device. Opening the form a few ticks late
// and checking whether the player was actually mining keeps a menu from interrupting a mine.
const OPEN_DELAY = 4;

// Pickaxe / axe / shovel / hoe, by the tail of the item id: holding one of these means the player
// came to mine, so the menu stays out of the way unless they sneak.
const MINING_TOOL = /(^|_)(pickaxe|axe|shovel|hoe)$/;

function isMiningTool(stack) {
    if (!stack) return false;
    return MINING_TOOL.test(String(stack.typeId).split(":").pop() ?? "");
}

// --- trust -----------------------------------------------------------------------------------

export async function trustMenu(player, back) {
    const list = getTrust(player.id);
    const buttons = list.map((t) => ({
        text: `§c✖ §f${t.n}`,
        icon: "textures/ui/icon_trash",
        run: async (p) => {
            if (await confirm(p, "Remove trust", `Stop §f${t.n}§r from mining your gens?`)) {
                removeTrust(p.id, t.i);
                ok(p, `§f${t.n}§a can no longer mine your gens.`);
            }
            await trustMenu(p, back);
        },
    }));
    buttons.unshift({
        text: "§a+ Trust a player",
        icon: "textures/items/paper",
        run: async (p) => {
            const others = world.getAllPlayers().filter((o) => o.id !== p.id && !getTrust(p.id).some((t) => t.i === o.id));
            if (!others.length) return info(p, "Nobody else is online to trust.");
            const res = await modal(p, {
                title: "Trust a player",
                fields: [{ key: "who", type: "dropdown", label: "They may mine every gen you own", options: others.map((o) => o.name) }],
            });
            if (!res) return trustMenu(p, back);
            const target = others[res.who];
            if (target && addTrust(p.id, target.id, target.name)) ok(p, `§f${target.name}§a can now mine your gens.`);
            await trustMenu(p, back);
        },
    });
    await menu(player, {
        title: "Trusted players",
        body: list.length ? "§7They can mine every gen you own." : "§7You have not trusted anyone yet.",
        buttons,
        back,
    });
}

// --- admin tools on a single gen ---------------------------------------------------------------

async function adminTools(player, dimension, pos, back) {
    const key = posKey(dimension, pos);
    const rec = getGen(dimension, pos);
    if (!rec) return err(player, "That gen is gone.");
    const type = getGenType(rec.t);
    const stored = storedOf(rec);
    await menu(player, {
        title: "§cAdmin: gen",
        body: `§7${vecStr(pos)} §7| §7${genLabel(rec, type)}\n§7Owner §f${genOwnerName(rec) ?? "§7nobody"}\n§7Stored §f${commas(stored)}`,
        buttons: [
            {
                text: "Change type",
                icon: "textures/ui/hammer_l",
                run: async (p) => {
                    const types = getGenTypes().filter((t) => t.enabled);
                    const res = await modal(p, {
                        title: "Change gen type",
                        fields: [{ key: "t", type: "dropdown", label: "New type", options: types.map((t) => t.name) }],
                    });
                    if (!res) return;
                    const picked = types[res.t];
                    if (!picked) return;
                    if (stored > 0 && !(await confirm(p, "Storage first", `This gen holds §f${commas(stored)}§r items of the old product. Changing type discards them. Continue?`))) return;
                    if (!setBlock(dimension, pos, placedBlockOf(picked))) return err(p, "Could not change that block.");
                    rec.t = picked.id;
                    delete rec.r;
                    delete rec.c;
                    resetAccrual(rec);
                    if (picked.mode === "drop") rec.d = system.currentTick + picked.interval;
                    else delete rec.d;
                    markDirty(key);
                    ok(p, `Now a §f${picked.name}§a gen.`);
                },
            },
            {
                text: "§cDelete this gen",
                icon: "textures/ui/icon_trash",
                run: async (p) => {
                    if (!(await confirm(p, "Delete gen", "Remove the block and the record? No egg is returned."))) return;
                    clearBlock(dimension, pos, type);
                    deleteGen(dimension, pos);
                    ok(p, "Gen deleted.");
                },
            },
        ],
        back,
    });
}

async function moreMenu(player, dimension, pos, back) {
    const rec = getGen(dimension, pos);
    if (!rec) return err(player, "That gen is gone.");
    const owner = !!rec.o && rec.o === player.id;
    const admin = isAdmin(player);
    await menu(player, {
        title: "More",
        body: "§7Everything that is not a purchase.",
        buttons: [
            owner && { text: "Trusted players", icon: "textures/items/paper", run: (p) => trustMenu(p, (q) => moreMenu(q, dimension, pos, back)) },
            admin && { text: "§cAdmin tools", icon: "textures/ui/op", run: (p) => adminTools(p, dimension, pos, (q) => moreMenu(q, dimension, pos, back)) },
        ],
        back,
    });
}

// --- the gen menu ------------------------------------------------------------------------------

const secs = (ticks) => (ticks / 20).toFixed(1);

// What the next speed level changes, in seconds. The only speed a block gen has is its Auto
// Miner's (the owner's rule - levels never touch the regrow after hand-mining); a drop machine
// (admin opt-in, no storage) drops more often. Kept short: "$1,250 · 24.0s→20.4s".
function speedLine(type, level, storage, cost, tier) {
    // Whole seconds from 10s up: a cost with cents plus two "12.3s" readings no longer fit 24 characters.
    const s = (sec) => (sec >= 10 ? String(Math.round(sec)) : sec.toFixed(1));
    const at = (lv) => (storage ? minerSeconds(type, lv, tier) : machineTicks(type, lv, tier) / 20);
    return `§7${fmtMoney(cost)} · ${s(at(level))}s→${s(at(level + 1))}s`;
}

function bodyOf(player, rec, type, o) {
    const storage = usesStorage(rec, type);
    const product = productOf(type);
    const tier = tierOf(rec);
    const price = getPrice(product.id);
    const lines = [`§7Owner: §f${genOwnerName(rec) ?? "unknown"}`]; // the known-players name when the record has none
    if (storage) {
        const minerRate = `${productOf(type).amount} every ${minerSeconds(type, levelOf(rec), tier).toFixed(1)}s`;
        const state = !rec.m ? "§7not installed" : minerOn(rec) ? "§aON" : "§cOFF";
        lines.push(`§7Auto Miner: ${state} §7(${minerRate}, level ${levelOf(rec)}/${o.maxLevel})`);
        if (minerOn(rec)) lines.push("§7It mines for you - the block stays. Switch it off to mine by hand.");
        lines.push(`§7Storage: §f${commas(storedOf(rec))}§7/§f${commas(capacityOf(rec, o))}`);
    } else {
        lines.push(`§7Drops: §f${productOf(type).amount} every ${secs(machineTicks(type, levelOf(rec), tier))}s §7(level ${levelOf(rec)}/${o.maxLevel})`);
    }
    if (tier > 1) lines.push(`§7Tier: §aV${tier} §7(drops sell ${tierBonusText(tier)}, Auto Miner ${tierBonusText(tier)} faster)`);
    else if (o.maxTier > 1 && levelOf(rec) < o.maxLevel) lines.push(`§7At level ${o.maxLevel} it can Evolve to V2 (${tierBonusText(2)} sell and speed).`);
    const each = price > 0 ? `${fmtMoney(Math.round(price * tierFactor(tier) * 100) / 100)}${tier > 1 ? ` §7(${tierBonusText(tier)})` : ""}` : "no sell price";
    lines.push(`§7Each: §f${each} §7(${prettyId(product.id)})`);
    const need = type?.mode !== "drop" ? requiredTool(type?.block) : undefined; // only blocks a fist gets nothing from
    if (need) lines.push(`§7Mine with: §f${toolText(need)}`);
    if (storage) lines.push(`§7(Slot L${storageLevelOf(rec)}/${o.maxStorageLevel})`);
    lines.push(`§7Cash: §f${fmtMoney(getMoney(player))}`);
    if (type?.deleted) lines.push("§7This gen type has been retired.");
    return lines.join("\n");
}

/**
 * The generator panel. Everything anyone can do to one gen is on this screen; a purchase runs and
 * then re-opens it so upgrades can be bought back to back.
 */
export async function openGenMenu(player, dimension, pos) {
    const key = posKey(dimension, pos);
    const rec = getGen(dimension, pos);
    if (!rec) return; // mined or picked up while the form was opening
    accrue(rec, key);
    const type = getGenType(rec.t);
    const o = genOpts();
    const admin = isAdmin(player);
    const owner = !!rec.o && rec.o === player.id;
    const manage = owner || admin;
    const storage = usesStorage(rec, type);
    const level = levelOf(rec);
    const slot = storageLevelOf(rec);
    const stored = storedOf(rec);
    const tier = tierOf(rec);
    const again = (p) => openGenMenu(p, dimension, pos);
    const after = (fn) => async (p) => {
        await fn(p);
        await again(p);
    };

    const buttons = [];
    const speedName = storage ? "Miner Speed" : "Drop Speed";
    if (manage) {
        if (storage && rec.m) {
            // The on/off switch comes first: it decides whether the gen is mined by hand at all.
            buttons.push({
                text: minerOn(rec) ? "§aAuto Miner: ON\n§7tap to switch off" : "§cAuto Miner: OFF\n§7tap to switch on",
                icon: "textures/ui/hammer_l",
                run: after((p) => toggleAutoMiner(p, dimension, pos)),
            });
        }
        if (level < o.maxLevel) {
            buttons.push({
                // "Miner Speed", not "Upgrade": players read a plain "Upgrade" as a better gen.
                text: `§a${speedName} L${level + 1}\n${speedLine(type, level, storage, levelCost(type, level), tier)}`,
                icon: "textures/items/sugar",
                run: after((p) => buyLevel(p, dimension, pos)),
            });
        } else {
            buttons.push({ text: `§7${speedName} MAX (${level}/${o.maxLevel})`, run: again });
        }
        // Evolve: only at max level, one tier at a time, the same gen a tier up (actions.js evolveTier).
        if (canEvolve(rec, o)) {
            buttons.push({
                text: `§aEvolve to V${tier + 1}\n§7${fmtMoney(tierCost(type, tier))}`,
                icon: "textures/items/experience_bottle",
                run: after((p) => confirmEvolve(p, dimension, pos)),
            });
        } else if (o.maxTier > 1 && tier >= o.maxTier) {
            buttons.push({ text: `§7Tier MAX (V${tier})`, run: again });
        }
        if (storage) {
            if (slot < o.maxStorageLevel) {
                buttons.push({
                    text: `§aStorage L${slot + 1}\n§7${commas(o.storageBase * Math.pow(2, slot + 1))} · ${fmtMoney(storageCost(type, slot))}`,
                    icon: "textures/ui/icon_book_writable",
                    run: after((p) => buyStorage(p, dimension, pos)),
                });
            } else {
                buttons.push({ text: `§7Storage MAX (L${slot}/${o.maxStorageLevel})`, run: again });
            }
            if (!rec.m) {
                buttons.push({
                    text: `§aBuy Auto Miner\n§7${fmtMoney(autoMinerCost(type))}`,
                    icon: "textures/ui/hammer_l",
                    run: after((p) => buyAutoMiner(p, dimension, pos)),
                });
            }
        }
    }
    if (owner && storage) {
        buttons.push({
            text: `§aClaim Storage\n§7${stored > 0 ? `${commas(stored)} items` : "nothing yet"}`,
            icon: "textures/ui/icon_recipe_item",
            run: after((p) => claimStorage(p, dimension, pos)),
        });
    }
    if (manage) {
        buttons.push({ text: "§cPick Up Generator", icon: "textures/ui/icon_trash", run: (p) => pickUpGen(p, dimension, pos) });
        buttons.push({ text: "More...", icon: "textures/ui/settings_glyph_color_2x", run: (p) => moreMenu(p, dimension, pos, again) });
    }
    buttons.push({ text: "Close" });

    await menu(player, {
        title: genLabel(rec, type),
        body: bodyOf(player, rec, type, o),
        buttons,
    });
}

// The Evolve confirm: what it costs and exactly what the next tier gives, before any money moves.
async function confirmEvolve(player, dimension, pos) {
    const rec = getGen(dimension, pos);
    if (!rec) return err(player, "That gen is gone.");
    const type = getGenType(rec.t);
    const o = genOpts();
    const tier = tierOf(rec);
    if (!canEvolve(rec, o)) return;
    const next = tier + 1;
    const cost = tierCost(type, tier);
    const storage = usesStorage(rec, type);
    const pace = storage ? `\n§7Auto Miner: every §f${minerSeconds(type, levelOf(rec), tier).toFixed(1)}s§7 → §a${minerSeconds(type, levelOf(rec), next).toFixed(1)}s` : "";
    const body =
        `Evolve this §f${genLabel(rec, type)}§r to §aV${next}§r for §f${fmtMoney(cost)}§r?\n\n` +
        `§7Drops sell for §a${tierBonusText(next)}§7 (now ${tier > 1 ? tierBonusText(tier) : "+0%"})\n` +
        `§7Auto Miner runs §a${tierBonusText(next)}§7 faster${pace}\n\n` +
        `§7It stays the same gen: level, storage slot and Auto Miner are kept.` +
        (storedOf(rec) > 0 ? "\n§7What is in storage now is claimed first." : "") +
        `\n\n§7Cash: §f${fmtMoney(getMoney(player))}`;
    if (!(await confirm(player, `Evolve to V${next}`, body, "Evolve"))) return;
    await evolveTier(player, dimension, pos, { tier, cost }); // only at the tier and price shown here
}

// Tapping a gen opens its panel: with anything that is not a mining tool and not a gen egg, or
// with a tool in hand while sneaking. A break never comes through here at all, and a tap that
// started a break is suppressed by brokeRecently(), so mining is never interrupted by a form.
onInteractBefore(
    PRIORITY.GENS,
    (ev) => {
        if (!ev.isFirstEvent) return false;
        const stack = ev.itemStack;
        if (stack && (eggTypeOf(stack) || stack.typeId.startsWith("sg:gen_"))) return false; // place.js owns eggs
        if (isMiningTool(stack) && !ev.player.isSneaking) return false; // came to mine, not to shop
        const dimension = ev.block.dimension;
        const pos = ev.block.location;
        if (!getGen(dimension, pos)) return false;
        ev.cancel = true;
        const player = ev.player;
        const key = posKey(dimension, pos);
        system.runTimeout(() => {
            if (!player.isValid || brokeRecently(player.id, key)) return;
            flow(player, (p) => openGenMenu(p, dimension, { x: pos.x, y: pos.y, z: pos.z }));
        }, OPEN_DELAY);
        return true;
    },
    "gens.menu",
);

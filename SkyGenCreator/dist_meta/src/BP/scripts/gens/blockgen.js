import { BlockTypes, ItemTypes } from "@minecraft/server";
import { fmtMoney, MAX_MONEY } from "../core/money.js";
import { clip, err, menu, modal, ok } from "../core/ui.js";
import { parseAmount, prettyId } from "../core/util.js";
import { invalidateBlockCache, searchBlocks } from "../eco/blocks.js";
import { getPrice, setPrice } from "../eco/prices.js";
import { cleanTypeId, genNameFor, typeIdFor } from "./blockrules.js";
import { eggKindOf, eggName } from "./eggs.js";
import { baseTicks, fmtSecs, parseSeconds } from "./levels.js";
import { containerOf, giveEggs } from "./place.js";
import {
    allowDroppers,
    blockTypeDraft,
    createGenType,
    defaultDelayTicks,
    editGenType,
    ensureBlockType,
    findBlockType,
    getGenType,
    NAME_MAX,
    nameProblem,
    refuseReason,
} from "./registry.js";

// Admin > Gens > Make any block a gen. Three ways to pick the block (search, hand, crosshair),
// then ONE form, then an egg. This is the only "create a type from a block" flow; the old one
// (hand / looking at) lives on as the hand and crosshair buttons here.

const RESULT_LIMIT = 30;
let catalogue; // every block this game knows that could be a gen - BlockTypes.getAll() is not legal at top level

function allBlocks() {
    if (!catalogue) {
        catalogue = BlockTypes.getAll()
            .map((b) => b.id)
            .filter((id) => !refuseReason(id))
            .map((id) => ({ id, name: prettyId(id) }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }
    return catalogue;
}

function blockInHand(player) {
    const stack = containerOf(player)?.getItem(player.selectedSlotIndex);
    return stack ? BlockTypes.get(stack.typeId)?.id : undefined;
}

function blockLookedAt(player) {
    try {
        return player.getBlockFromViewDirection({ maxDistance: 10 })?.block?.typeId;
    } catch {
        return undefined; // nothing in range is not an error worth logging
    }
}

function money(text) {
    const n = parseAmount(text);
    return Number.isFinite(n) && n >= 0 && n <= MAX_MONEY ? n : NaN;
}

export function openBlockGen(player, back) {
    const again = (p) => openBlockGen(p, back);
    return menu(player, {
        title: "Make any block a gen",
        body:
            '§7Pick any block. Its egg looks exactly like that block and is called "§f<Block> Generator§7"; everything it produces says "§fFrom: <Block> Generator§7".\n\n' +
            "§8Refused: air, liquids, fire, portals, piston internals, doors, beds and two-tall plants - a gen regrows one single block.",
        buttons: [
            { text: "Search by name", icon: "textures/ui/magnifyingGlass", run: (p) => searchFlow(p, again) },
            { text: "The block in my hand", icon: "textures/ui/icon_recipe_item", run: (p) => fromSource(p, blockInHand(p), "Hold a block first.", again) },
            { text: "The block I'm looking at", icon: "textures/ui/world_glyph_color", run: (p) => fromSource(p, blockLookedAt(p), "Look at a block (within 10 blocks) first.", again) },
            // Gens that pop items out on their own are admin opt-in (Gen settings); off, not offered.
            allowDroppers() && { text: "§7Make a drop machine", icon: "textures/ui/hammer_l", run: (p) => machineFlow(p, again) },
        ],
        back,
    });
}

function fromSource(player, blockId, missing, back) {
    if (!blockId) {
        err(player, missing);
        return back?.(player);
    }
    return configure(player, blockId, back);
}

async function searchFlow(player, back) {
    const res = await modal(player, {
        title: "Find a block",
        fields: [{ key: "q", type: "text", label: "Block name", placeholder: "e.g. pale moss, soul soil, ruby" }],
    });
    if (!res) return back?.(player);
    const q = String(res.q ?? "").trim();
    if (!q) return back?.(player);
    let results = searchBlocks(q, RESULT_LIMIT, allBlocks());
    if (!results.length) results = searchBlocks(q.replace(/\s+/g, "_"), RESULT_LIMIT, allBlocks());
    if (!results.length) {
        err(player, `No block matches "${q}". Try a shorter word, like "moss" or "ore".`);
        return back?.(player);
    }
    return menu(player, {
        title: `Blocks: "${q}"`,
        body: `§7${results.length} result${results.length === 1 ? "" : "s"}${results.length >= RESULT_LIMIT ? " (type more of the name to narrow it)" : ""}. Tap one.`,
        buttons: results.map((b) => ({
            text: `${clip(`${b.name}${findBlockType(b.id) ? " §a(a gen)" : ""}`)}\n§8${clip(b.id)}`,
            run: (p) => configure(p, b.id, back),
        })),
        back,
    });
}

/** The ONE form: name, miner time (or the default), egg price, sell price of what it produces. */
export async function configure(player, blockId, back) {
    const refused = refuseReason(blockId);
    if (refused || !BlockTypes.get(blockId)) {
        err(player, refused ?? `"${blockId}" is not a block in this game.`);
        return back?.(player);
    }
    const existing = findBlockType(blockId);
    const t = existing ?? blockTypeDraft(blockId);
    const res = await modal(player, {
        title: existing ? `Gen: ${existing.name}` : `New gen: ${prettyId(blockId)}`,
        submit: "Save",
        fields: [
            { key: "name", type: "text", label: `Display name - the egg is "<name> Generator" (at most ${NAME_MAX} characters)\n§7Block: ${blockId}`, value: t.name },
            { key: "useDefault", type: "toggle", label: `Use the default miner time (§f${fmtSecs(defaultDelayTicks())}s§r)`, value: t.defaultDelay },
            { key: "secs", type: "text", label: "Its own miner time in seconds when the toggle is off (0.25 - 3600)", value: fmtSecs(t.delay) },
            { key: "price", type: "text", label: "Egg price in the shop (0 = not sold)", value: String(t.price) },
            { key: "sell", type: "text", label: `Sell price of each ${prettyId(t.product)} it produces (0 = cannot be sold)`, value: String(getPrice(t.product)) },
        ],
    });
    if (!res) return back?.(player);

    const name = String(res.name || t.name).trim();
    const problem = nameProblem(name);
    if (problem) {
        err(player, problem);
        return back?.(player);
    }
    const ticks = res.useDefault ? undefined : parseSeconds(res.secs);
    if (Number.isNaN(ticks)) {
        err(player, `"${res.secs}" is not a time between 0.25 and 3600 seconds.`);
        return back?.(player);
    }
    const price = money(res.price);
    const sell = money(res.sell);
    if (Number.isNaN(price) || Number.isNaN(sell)) {
        err(player, "Prices must be whole amounts from 0 up (1500, 1.5k and 2m all work).");
        return back?.(player);
    }

    const type = existing ?? ensureBlockType(blockId);
    if (!type) {
        err(player, `§f${prettyId(blockId)}§c could not be made a gen.`);
        return back?.(player);
    }
    const patch = { name, price, defaultDelay: !!res.useDefault };
    if (ticks !== undefined) patch.delay = ticks;
    editGenType(type.id, patch);
    setPrice(type.product, sell);
    if (!existing) invalidateBlockCache(); // the Blocks shop stops selling what a gen now grows
    const saved = getGenType(type.id);
    ok(player, `${existing ? "Saved" : "Created"} §f${saved.name}§a (id §f${saved.id}§a).`);
    return offerEgg(player, saved, back);
}

function summary(t) {
    const sell = getPrice(t.product);
    const kind = eggKindOf(t);
    const looks = kind === "genblock" ? "the generator block itself" : kind === "block" ? "it looks like the block itself" : "a generic egg - this block has no item form";
    return [
        `§7Block §f${t.block}`,
        `§7Egg §f${eggName(t, t.id)}§7 - ${looks}`,
        `§7Miner time §f${fmtSecs(baseTicks(t))}s${t.defaultDelay ? " §8(the default)" : ""}`,
        `§7Egg price §f${t.price > 0 ? fmtMoney(t.price) : "not sold in the shop"}`,
        `§7Each ${prettyId(t.product)} sells for §f${sell > 0 ? fmtMoney(sell) : "nothing (not sellable)"}`,
        `§8More eggs any time: /givegen ${t.id}`,
    ].join("\n");
}

function offerEgg(player, t, back) {
    return menu(player, {
        title: `${t.name} Generator`,
        body: summary(t),
        buttons: [
            {
                text: "Give me 1 egg",
                icon: "textures/ui/icon_recipe_item",
                run: (p) => {
                    giveEggs(p, t.id, 1);
                    ok(p, `1x ${eggName(t, t.id)}§a is in your inventory.`);
                    return back?.(p);
                },
            },
        ],
        back,
    });
}

// A drop machine (tycoon style: the block stays, items pop out on a timer) is the one kind of
// type the form above cannot make, so it keeps its own small form.
async function machineFlow(player, back) {
    if (!allowDroppers()) {
        err(player, "Gens that pop items out are switched off (Admin > Gens > Gen settings).");
        return back?.(player);
    }
    const source = blockInHand(player) ?? blockLookedAt(player);
    if (!source) {
        err(player, "Hold a block or look at one first - that block becomes the machine.");
        return back?.(player);
    }
    const refused = refuseReason(source);
    if (refused) {
        err(player, refused);
        return back?.(player);
    }
    const res = await modal(player, {
        title: "New drop machine",
        submit: "Create",
        fields: [
            { key: "name", type: "text", label: `Name (block: ${source})`, value: genNameFor(source) },
            { key: "id", type: "text", label: "Id (letters, numbers, _)", value: cleanTypeId(`${typeIdFor(source)}_machine`) },
            { key: "ticks", type: "slider", label: "Drop interval (ticks, 20 = 1 second)", min: 5, max: 600, step: 5, value: 100 },
            { key: "item", type: "text", label: "Item it drops", value: "minecraft:coal" },
            { key: "amount", type: "slider", label: "Items per drop", min: 1, max: 64, value: 1 },
            { key: "price", type: "text", label: "Shop price of the egg (0 = not sold)", value: "1000" },
        ],
    });
    if (!res) return back?.(player);
    const name = String(res.name || genNameFor(source)).trim();
    const problem = nameProblem(name);
    const price = money(res.price);
    const item = String(res.item ?? "").trim();
    if (problem) return err(player, problem);
    if (Number.isNaN(price)) return err(player, "The price must be a whole amount from 0 up.");
    if (!ItemTypes.get(item)) return err(player, `"${item}" is not an item in this game.`);
    const made = createGenType(res.id, {
        name,
        mode: "drop",
        block: source,
        interval: res.ticks,
        item,
        amount: res.amount,
        price,
        upgradeCost: 0,
        enabled: true,
    });
    if (!made) return err(player, "That id is taken or invalid - pick another.");
    giveEggs(player, made.id, 4);
    ok(player, `Created the §f${made.name}§a machine from §f${prettyId(source)}§a. Four eggs are in your inventory.`);
    return back?.(player);
}

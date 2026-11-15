// world/kitbox.js - the Kit Box: using a GREEN shulker box opens the Starter Kit menu instead of
// the box.
//
// Which green boxes are Kit Boxes:
//   - every one where the player may NOT build, except on a plot someone holds: spawn and the other
//     protected zones, a free plot space (the admin puts them at spawn). The test is the region rule
//     itself, WITHOUT canBuild()'s creative-admin bypass, so an admin at spawn sees what players see.
//     A held plot's boxes are its holder's: a visitor gets the plot's own "that belongs to X"
//     (plots/protect.js), never free gear out of someone's closed plot;
//   - plus any box an admin set to "Always a Kit Box" (Admin > Rewards & Events > Kits > Kit Boxes,
//     looking at the box). "Never a Kit Box" does the opposite; "Automatic" goes back to the rule.
//     Breaking the box, or placing a block where it was, forgets the setting.
// A green box the player may build at (their own plot, anywhere open) is their own storage and opens
// as normal. An admin opens a Kit Box itself by sneaking while using it with an empty hand (in
// survival a zone with containers/interact off still refuses: world/protect.js lets admins through
// only in creative).
//
// The menu: the starter kit's items (kits.js - the world's kit named "starter", or the built-in one
// in kit_rules.js when there is none) sorted into Tools / Weapons / Armor / Food / Blocks / Misc
// (only the categories that have items), then "How many?" (1 to a stack of a stackable item, 1 to a
// whole inventory of an unstackable one). The items come out with the starter rules applied
// (kit_rules.js): tools and swords wooden, Efficiency I + Unbreaking I on tools, Unbreaking I on
// weapons, Curse of Vanishing on everything that can hold it, the KIT_TAG lore line on every item.
// Only what fits in the inventory is given - nothing is dropped (a dropped kit item vanishes, and a
// pile of free items on the ground is only lag). One chat line says what they got.
//
// No claim limits: the owner - "dont have abuse limits for the starter kit, everything has curse of
// vanishing so if they drop it, its gone". What the box leaves out is what vanishing cannot take
// back: gen eggs, generator items, crate keys (and any other item with a hidden "§8#" line) and the
// pack's own sg: items - a placed gen, an opened crate or a sale outlives the item. The first-join gift
// and /kit still give those once, as the admin set; admins see the list in the menu and in Kit Boxes.
// No menu and no items in combat or a duel (the pack's rule, as world/menu_gesture.js).
//
// Runs after the crates (a crate made of a green shulker box stays a crate) and the pack's wands,
// before the sell wand, the gen modules, the plot visitor guard and zone protection. The
// before-event handler only reads and sets ev.cancel; the menu opens a tick later.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { onInteractBefore, PRIORITY, safe } from "../core/events.js";
import { isGenItem } from "../core/genitem.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { clip, err, flow, formBusy, info, menu, modal, ok } from "../core/ui.js";
import { floorVec, posKey, prettyId, vecStr } from "../core/util.js";
// gens/eggs.js is pure item logic (no world, no registry), as eco/sell.js relies on too.
import { isGenEgg } from "../gens/eggs.js";
import { inDuel } from "../pvp/duels.js";
import { inCombat } from "./combat.js";
import { buildItem, getKit, setKitBoxAdmin, starterSnap } from "./kits.js";
import { CATEGORIES, categoryById, categoryOf, DEFAULT_STARTER, iconOf, STARTER } from "./kit_rules.js";
import { getGlobalBuild, regionAt } from "./regions.js";

export const KIT_BOX_ID = "minecraft:green_shulker_box";
export const UNSTACKABLE_MAX = 36; // a whole inventory
const LOOK_DISTANCE = 8;
const KITBOX_PRIORITY = PRIORITY.TOOLS - 0.5; // after crates (TOOLS - 1), before the sell wand (TOOLS)
const COMBAT_TEXT = "You cannot use the Starter Kit in combat or a duel.";
const FULL_TEXT = "Your inventory is full.";
const HIDDEN_LINE = /^§8#/; // gen eggs "§8#<id>", crate keys "§8#key:<id>" (gens/eggs.js, crates/keys.js)

const marks = new Store("kitboxes", () => ({})); // posKey -> true (always a Kit Box) | false (never)

// ---------------------------------------------------------------------------------------------
// Which boxes
// ---------------------------------------------------------------------------------------------

function markAt(dimension, pos) {
    return marks.data[posKey(dimension, floorVec(pos))];
}

/** Set one box by hand: true = always a Kit Box, false = never, undefined = automatic. */
export function setKitBoxMark(dimension, pos, value) {
    const key = posKey(dimension, floorVec(pos));
    if (value === undefined) delete marks.data[key];
    else marks.data[key] = !!value;
    marks.save();
}

// A plot space someone holds: region "plot_<id>" with its holder (and team, trusted) as owners
// (plots/plots.js). A free space has no owners.
function heldPlot(r) {
    return !!r && String(r.name).startsWith("plot_") && r.owners.length > 0;
}

// The region rule without canBuild()'s creative-admin bypass. Read-only: safe in a before event.
function mayBuild(player, r) {
    if (!r) return getGlobalBuild();
    if (r.owners.includes(player.id)) return true;
    return r.flags.build !== false;
}

/** Is the green shulker box at `pos` a Kit Box for this player? Read-only: safe in a before event. */
export function isKitBox(player, dimension, pos) {
    const mark = markAt(dimension, pos);
    if (mark === true || mark === false) return mark;
    const r = regionAt(dimension, pos);
    return !heldPlot(r) && !mayBuild(player, r);
}

// ---------------------------------------------------------------------------------------------
// What the box offers
// ---------------------------------------------------------------------------------------------

/** The kit the boxes show: the world's kit named "starter", else the built-in one. */
export function boxKit() {
    const kit = getKit(STARTER);
    return kit ? { kit, builtIn: false } : { kit: DEFAULT_STARTER, builtIn: true };
}

// Why an item stays out of the box - value that Curse of Vanishing cannot take back - or "".
function leftOutReason(stack) {
    if (isGenEgg(stack)) return "gen egg";
    if (String(stack.typeId).startsWith("sg:")) return "pack item";
    if (isGenItem(stack)) return "generator item";
    let lore = [];
    try {
        lore = stack.getLore();
    } catch {
        lore = [];
    }
    if (lore.some((l) => l.startsWith("§8#key:"))) return "crate key";
    if (lore.some((l) => HIDDEN_LINE.test(l))) return "tagged item";
    return "";
}

function itemKey(snap) {
    const ench = (snap.enchants ?? []).map((e) => `${e.id}:${e.level}`).sort();
    return JSON.stringify([snap.typeId, snap.nameTag ?? "", snap.lore ?? [], ench]);
}

const CURSES = { vanishing: "Curse of Vanishing", binding: "Curse of Binding" };
const bareId = (id) => String(id).replace(/^minecraft:/, "");
const plainText = (t) => String(t).replace(/§./g, "");

// { entries: [{ key, snap, name, category, icon, enchanted, stackable, max }], leftOut: [names] }
function scanKit() {
    const { kit } = boxKit();
    const seen = new Map();
    const leftOut = new Set();
    for (const raw of [...Object.values(kit.armor ?? {}), ...(kit.items ?? [])]) {
        if (!raw?.typeId) continue;
        const snap = starterSnap({ ...raw, amount: 1 });
        const stack = buildItem(snap);
        if (!stack) continue; // an item this game no longer has
        const name = snap.nameTag || prettyId(snap.typeId);
        const why = leftOutReason(stack);
        if (why) {
            leftOut.add(`${plainText(name)} (${why})`);
            continue;
        }
        const key = itemKey(snap);
        if (seen.has(key)) continue;
        const category = categoryOf(snap.typeId, stack);
        const stackable = stack.maxAmount > 1;
        seen.set(key, {
            key,
            snap,
            name,
            category,
            icon: iconOf(snap.typeId, category),
            // a curse alone is not worth a purple "Enchanted" (leather armour has only Vanishing)
            enchanted: (snap.enchants ?? []).some((e) => !CURSES[bareId(e.id)]),
            stackable,
            max: stackable ? Math.min(64, stack.maxAmount) : UNSTACKABLE_MAX,
        });
    }
    return { entries: [...seen.values()], leftOut: [...leftOut] };
}

/** Every distinct item the box offers, the starter rules applied (two stacks of bread are one button). */
export function boxEntries() {
    return scanKit().entries;
}

/** The starter kit's items the box leaves out, as "Name (why)" for the admin screens. */
export function boxLeftOut() {
    return scanKit().leftOut;
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];

function enchantText(snap) {
    return (snap.enchants ?? [])
        .map((e) => CURSES[bareId(e.id)] ?? `${prettyId(bareId(e.id))} ${ROMAN[e.level] ?? e.level}`)
        .join(", ");
}

// ---------------------------------------------------------------------------------------------
// Claiming
// ---------------------------------------------------------------------------------------------

const busy = (player) => inCombat(player) || inDuel(player);

// Can at least one of this item go into the container (an empty slot, or a stack of it to top up)?
function roomFor(container, entry) {
    if (!container) return false;
    if (container.emptySlotsCount > 0) return true;
    if (!entry.stackable) return false;
    const probe = buildItem({ ...entry.snap, amount: 1 });
    if (!probe) return false;
    for (let i = 0; i < container.size; i++) {
        const s = container.getItem(i);
        if (s && s.amount < s.maxAmount && s.isStackableWith(probe)) return true;
    }
    return false;
}

/**
 * Hand `amount` of one box item (by its key from boxEntries) to `player`: stacked into the
 * inventory, as many as fit - nothing is dropped. Returns { ok, error?, entry, given, wanted }.
 */
export function claimFromBox(player, key, amount) {
    if (busy(player)) return { ok: false, error: COMBAT_TEXT };
    const entry = boxEntries().find((e) => e.key === key);
    if (!entry) return { ok: false, error: "That item is no longer in the Starter Kit." };
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!roomFor(container, entry)) return { ok: false, error: FULL_TEXT };
    const wanted = Math.max(1, Math.min(entry.max, Math.floor(Number(amount)) || 1));
    const per = entry.stackable ? wanted : 1; // wanted <= one stack, so a stackable item is one stack
    let given = 0;
    while (given < wanted) {
        const stack = buildItem({ ...entry.snap, amount: per });
        if (!stack) break;
        const rest = container.addItem(stack);
        given += per - (rest?.amount ?? 0);
        if (rest) break; // full: what did not fit is simply not given
    }
    if (!given) return { ok: false, error: "That item could not be made. Tell an admin." };
    return { ok: true, entry, given, wanted };
}

function report(player, res) {
    if (!res.ok) return err(player, res.error);
    const what = `${res.given}x ${res.entry.name}`;
    return ok(
        player,
        res.given < res.wanted
            ? `You got ${what} from the Starter Kit - all that fit (you asked for ${res.wanted}).`
            : `You got ${what} from the Starter Kit.`,
    );
}

// ---------------------------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------------------------

function grouped(entries) {
    return CATEGORIES.map((cat) => ({ cat, entries: entries.filter((e) => e.category === cat.id) })).filter((g) => g.entries.length);
}

export function openKitBox(player) {
    const { builtIn } = boxKit();
    const { entries, leftOut } = scanKit();
    const groups = grouped(entries);
    const admin = isAdmin(player);
    if (!groups.length && !admin) {
        info(player, "The Starter Kit is empty right now.");
        return undefined;
    }
    const lines = [
        "§7Free starter gear. Pick a category, then an item and how many you want.",
        "§7Starter Kit items vanish if you drop them or die.",
    ];
    if (admin) {
        lines.push("", "§eAdmins: sneak + use the box with an empty hand to open the box itself (in survival only where the zone allows containers).");
        lines.push(
            builtIn
                ? '§eThese are the built-in items. Save a kit named "starter" (Admin > Rewards & Events > Kits) to change them.'
                : '§eThese are the items of the kit named "starter" (Admin > Rewards & Events > Kits).',
        );
        if (leftOut.length) lines.push(`§eLeft out of the box (only the first-join kit gives them): §f${leftOut.join(", ")}`);
    }
    return menu(player, {
        title: "Starter Kit",
        body: lines.join("\n"),
        buttons: groups.map((g) => ({
            text: `${g.cat.name}\n§7${g.entries.length} item${g.entries.length === 1 ? "" : "s"}`,
            icon: g.cat.icon,
            run: () => openCategory(player, g.cat.id),
        })),
        closeText: "Close",
    });
}

function openCategory(player, catId) {
    const entries = boxEntries().filter((e) => e.category === catId);
    const back = () => openKitBox(player);
    if (!entries.length) return back(); // the admin changed the kit while this was open
    return menu(player, {
        title: `Starter Kit: ${categoryById(catId).name}`,
        body: "§7Tap an item to choose how many.",
        buttons: entries.map((e) => ({
            text: `${clip(e.name)}\n${e.enchanted ? "§dEnchanted" : "§7Free"}`,
            icon: e.icon,
            run: () => claimFlow(player, e, catId),
        })),
        back,
    });
}

async function claimFlow(player, entry, catId) {
    if (busy(player)) return void err(player, COMBAT_TEXT);
    if (!roomFor(player.getComponent("minecraft:inventory")?.container, entry)) {
        err(player, FULL_TEXT);
        return openCategory(player, catId);
    }
    const ench = enchantText(entry.snap);
    const res = await modal(player, {
        title: "How many?",
        fields: [
            {
                key: "n",
                type: "slider",
                label: `§f${entry.name}${ench ? `\n§d${ench}` : ""}\n§7How many do you want?`,
                min: 1,
                max: entry.max,
                value: 1,
            },
        ],
        submit: "Get",
    });
    if (res) report(player, claimFromBox(player, entry.key, res.n));
    return openCategory(player, catId);
}

onInteractBefore(
    KITBOX_PRIORITY,
    (ev) => {
        const block = ev.block;
        if (block.typeId !== KIT_BOX_ID) return false;
        const player = ev.player;
        if (!isKitBox(player, block.dimension, block.location)) return false; // their own box
        if (player.isSneaking && isAdmin(player)) return false; // the admin opens the box itself
        ev.cancel = true; // the box never opens - on every repeat of a held button too
        if (!ev.isFirstEvent) return true;
        system.run(
            safe("kitbox.open", () => {
                if (!player.isValid) return;
                if (busy(player)) return void err(player, COMBAT_TEXT);
                if (formBusy(player)) return;
                flow(player, (p) => openKitBox(p));
            }),
        );
        return true;
    },
    "kitbox.interact",
);

// A box set by hand that is broken - or whose spot gets a new block after it went some other way
// (explosion, piston, WorldEdit) - stops being set, so a new box placed there starts automatic.
function forgetMark(block) {
    const key = posKey(block.dimension, floorVec(block.location));
    if (!(key in marks.data)) return;
    delete marks.data[key];
    marks.save();
}
world.afterEvents.playerBreakBlock.subscribe(safe("kitbox.broken", (ev) => forgetMark(ev.block)));
world.afterEvents.playerPlaceBlock.subscribe(safe("kitbox.placed", (ev) => forgetMark(ev.block)));

// ---------------------------------------------------------------------------------------------
// Admin: Admin > Rewards & Events > Kits > Kit Boxes (look at a box - no typed coordinates)
// ---------------------------------------------------------------------------------------------

const ADMIN_INTRO =
    "§7Using a green shulker box opens the Starter Kit menu wherever the player cannot build: spawn, " +
    "protected zones, free plot spaces. On a plot someone holds it stays that plot's box.\n" +
    "§7Admins sneak + use a Kit Box with an empty hand to open the box itself (in survival only where the zone allows containers).";

function leftOutNote() {
    const leftOut = boxLeftOut();
    return leftOut.length ? `\n§eLeft out of the boxes (only the first-join kit gives them): §f${leftOut.join(", ")}` : "";
}

export function openKitBoxAdmin(player, back) {
    let block;
    try {
        block = player.getBlockFromViewDirection({ maxDistance: LOOK_DISTANCE })?.block;
    } catch {
        block = undefined; // nothing in reach
    }
    const byHand = Object.keys(marks.data).length;
    if (block?.typeId !== KIT_BOX_ID) {
        return menu(player, {
            title: "Kit Boxes",
            body:
                `${ADMIN_INTRO}${leftOutNote()}\n\n§eLook at a green shulker box (at most ${LOOK_DISTANCE} blocks away), then open this ` +
                `again to change that one box.\n§7Boxes set by hand: §f${byHand}`,
            buttons: [],
            back,
        });
    }
    const dimension = block.dimension;
    const pos = floorVec(block.location);
    const state = markAt(dimension, pos);
    const now = state === true ? "Always a Kit Box" : state === false ? "Never a Kit Box" : "Automatic (a Kit Box where the player cannot build)";
    const set = (value, text) => () => {
        if (!requireAdmin(player)) return undefined;
        setKitBoxMark(dimension, pos, value);
        ok(player, `The green shulker box at ${vecStr(pos)} is now: ${text}.`);
        return openKitBoxAdmin(player, back);
    };
    return menu(player, {
        title: "Kit Boxes",
        body: `${ADMIN_INTRO}${leftOutNote()}\n\n§7This box: §f${vecStr(pos)}\n§7Now: §f${now}`,
        buttons: [
            state !== true && { text: "Always a Kit Box", icon: "textures/blocks/shulker_top_green", run: set(true, "always a Kit Box") },
            state !== false && { text: "Never a Kit Box", icon: "textures/blocks/chest_front", run: set(false, "never a Kit Box") },
            state !== undefined && { text: "Automatic", run: set(undefined, "automatic") },
        ],
        back,
    });
}

setKitBoxAdmin(openKitBoxAdmin);

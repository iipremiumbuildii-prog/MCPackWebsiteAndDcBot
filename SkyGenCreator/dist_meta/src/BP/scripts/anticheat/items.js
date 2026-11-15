// anticheat/items.js - the ITEMS group of the anti-cheat (ANTICHEAT_CONTRACT.md). Owner: "add a bunch
// of anti cheat features and toggles like a cps cap and things like that".
//
//   Illegal Items     creative-only items (command / structure blocks, barrier, light, bedrock, border,
//                     spawners, spawn eggs...) taken away. A toggle per family + the Item List screen
//                     (items_list.js). Pack items never count (items_scan.js says which); everything
//                     taken can be given back (Taken Items, items_taken.js).                     block
//   Illegal Enchants  an enchantment above its maximum level: lowered to the max (or the item goes). block
//   Oversized Stacks  more items in a slot than the item stacks to: split into normal stacks.    block
//   Creative Lock     a non-admin is kept out of creative (items_creative.js): no VL - a client
//                     cannot switch itself, so staff get a notice instead. The staff menu's Game
//                     Mode screen gives a pass; builders may (toggle), moderators may not (toggle). block
//   Fast Eat          food / drink finished faster than the game's eat time, twice in 30 s.      alert
//
// When a player is looked at: an inventory slot that changes to something suspicious queues that
// player for the next tick (playerInventoryItemChange, a cheap look at the one stack), and a light
// round robin scans PER_PASS players every SCAN_EVERY ticks (each at most every MIN_GAP ticks) to
// catch the rest - armour, off-hand, a player who was in creative at join. Never everyone every tick.
import { system, world } from "@minecraft/server";
import { every, onItemUseBefore, PRIORITY, safe } from "../core/events.js";
import { checkCfg, flag, isChecked, registerCheck } from "./core.js";
import { checkCreativeStay, CREATIVE, creativeAllowed, forgetCreative, noteCreativeItem, onModeAfter, onModeBefore } from "./items_creative.js";
import { openItemList } from "./items_list.js";
import { keepPackMemory, watchGenMarking } from "./items_pack.js";
import { forgetKept } from "./items_permit.js";
import { CATEGORIES, ENCHANT, forgetScanState, ILLEGAL, scanInventory, STACK, worthAScan } from "./items_scan.js";
import { deliverGivenBack, openTaken } from "./items_taken.js";

export const FAST_EAT = "items.fasteat";
export { checkCreativeStay, CREATIVE, creativeAllowed, ENCHANT, ILLEGAL, STACK };

const SCAN_EVERY = 10; // ticks between two round-robin passes
const PER_PASS = 2; // players scanned per pass: 20 players are each looked at every 5 s
const MIN_GAP = 40; // ...and nobody more often than every 2 s, however few are online
const PACK_MEMORY_TICKS = 1200; // the pack's item list is read at least once a minute (items_pack.js EVER)

// --- registration (top level: no world access) -----------------------------------------------------

registerCheck({
    id: ILLEGAL,
    name: "Illegal Items",
    group: "items",
    about: "Takes away creative-only items: command blocks, barrier, bedrock and more.",
    defaults: { action: "block", ...Object.fromEntries(CATEGORIES.map((c) => [c.key, c.on])), extra: [], allow: [] },
    settings: CATEGORIES.map((c) => ({ key: c.key, label: c.label, type: "toggle" })),
    // the check's own screens on its menu page: the item lists, and everything taken (to give it back)
    screens: [
        { text: "§lItem List§r\n§7add / allow item ids", icon: "textures/blocks/barrier", open: (player, back) => openItemList(player, back) },
        { text: "§lTaken Items§r\n§7give items back", icon: "textures/ui/refresh", open: (player, back) => openTaken(player, back) },
    ],
    init: start,
});

registerCheck({
    id: ENCHANT,
    name: "Illegal Enchants",
    group: "items",
    about: "An enchantment above its maximum level (Sharpness 10...).",
    // Above the max is never vanilla and the pack cannot make it (addEnchantment refuses), so block.
    // /sgenchant's levels above the max are SG enchants (a dynamic property + lore line,
    // sgenchant/item.js), never real enchantments, so this check never sees or touches them.
    defaults: { action: "block", fix: "lower" },
    settings: [
        {
            key: "fix",
            label: "Block does",
            type: "dropdown",
            options: [
                { value: "lower", label: "Lower it to the max level" },
                { value: "delete", label: "Delete the item" },
            ],
        },
    ],
    init: start,
});

registerCheck({
    id: STACK,
    name: "Oversized Stacks",
    group: "items",
    about: "More items in one slot than the item stacks to (a duped stack).",
    // "split" by default: a misread, or a stack left over from before an update lowered the item's
    // stack size, then costs nothing - every item stays, in normal stacks.
    defaults: { action: "block", fix: "split" },
    settings: [
        {
            key: "fix",
            label: "Block does",
            type: "dropdown",
            options: [
                { value: "split", label: "Split it into normal stacks" },
                { value: "trim", label: "Delete the extra" },
            ],
        },
    ],
    init: start,
});

registerCheck({
    id: CREATIVE,
    name: "Creative Lock",
    group: "items",
    about: "Keeps non-admins out of creative and tells staff, with no VL (staff Game Mode gives a pass).",
    defaults: { action: "block", builders: true, staff: false, sendTo: "survival" },
    settings: [
        { key: "builders", label: "Builders may use creative\n§7The WorldEdit builder tag: they can place any block already.", type: "toggle" },
        { key: "staff", label: "Moderators may use creative\n§7Off: only through the staff menu's Game Mode.", type: "toggle" },
        {
            key: "sendTo",
            label: "Put a locked player in",
            type: "dropdown",
            options: [
                { value: "survival", label: "Survival" },
                { value: "adventure", label: "Adventure" },
            ],
        },
    ],
    checksCreative: true,
    noVl: true, // it only sends the player back and tells staff: no Punish / VL fields on its screen
    init: start,
});

// Food takes 32 ticks (1.6 s), a few things less. The game's own eat time is read from itemStartUse
// when it is plausible; the SMALLER of the two is used, so a wrong reading can only make the check
// more lenient. 60%: an honest eat still passes with 0.64 s of network jitter between the start and
// finish packets, while a fast-eat hack finishes in a few ticks. And one fast eat is not enough: a
// stall on a phone or bad Wi-Fi can make one honest eat look fast, it rarely does twice in 30 s -
// a hack does it every time.
registerCheck({
    id: FAST_EAT,
    name: "Fast Eat",
    group: "items",
    about: "Food or a drink finished faster than the game's eating time.",
    // A lag spike can bunch the start and finish packets together: alert only by default.
    defaults: { action: "alert", minPct: 60, strikes: 2, blockSec: 3 },
    settings: [
        { key: "minPct", label: "Flag under this % of the eat time\n§7Food takes 1.6 s: 60 flags under 0.96 s.", type: "slider", min: 20, max: 95, step: 5 },
        { key: "strikes", label: "Fast eats in 30 s before a flag\n§7One can be lag. A hack does it every time.", type: "slider", min: 1, max: 5 },
        { key: "blockSec", label: "Block: no eating for (seconds)", type: "slider", min: 1, max: 10 },
    ],
    init: start,
});

// --- fast eat --------------------------------------------------------------------------------------

const DRINKS = new Set(["minecraft:potion", "minecraft:milk_bucket", "minecraft:honey_bottle", "minecraft:ominous_bottle"]);
const EAT_TICKS = { "minecraft:dried_kelp": 16 };
const DEFAULT_EAT_TICKS = 32;
const STRIKE_TICKS = 600; // fast eats are counted over 30 s
const eating = new Map(); // player id -> { tick, ms, id, dur } of the last start (or finish, see below)
const strikes = new Map(); // player id -> ticks of the fast eats in the last 30 s
const noEatUntil = new Map(); // player id -> tick: "block" stops eating until then

/** Food or a drink: something itemCompleteUse means was eaten (not a crossbow being loaded). */
export function isConsumable(stack) {
    if (!stack) return false;
    if (DRINKS.has(stack.typeId)) return true;
    try {
        return !!stack.getComponent("minecraft:food");
    } catch {
        return false;
    }
}

const plausible = (d) => (Number.isFinite(d) && d >= 8 && d <= 200 ? d : Infinity);

/** The fewest ticks eating this can honestly take: the table, or the game's own (smaller) figure. */
export function eatTicks(typeId, startDuration) {
    return Math.min(EAT_TICKS[typeId] ?? DEFAULT_EAT_TICKS, plausible(Number(startDuration)));
}

function onUseStart(ev) {
    if (ev.source?.typeId !== "minecraft:player" || !isConsumable(ev.itemStack)) return;
    eating.set(ev.source.id, { tick: system.currentTick, ms: Date.now(), id: ev.itemStack.typeId, dur: ev.useDuration });
}

function onUseComplete(ev) {
    const player = ev.source;
    if (player?.typeId !== "minecraft:player" || !isConsumable(ev.itemStack)) return;
    const rec = eating.get(player.id);
    const now = system.currentTick;
    const ms = Date.now();
    // Holding the button eats the next one straight away: a finish also starts the next count, so
    // finishing again and again without a new start event is still timed.
    eating.set(player.id, { tick: now, ms, id: ev.itemStack.typeId, dur: rec?.dur });
    if (!rec || rec.id !== ev.itemStack.typeId || !isChecked(player, FAST_EAT)) return;
    // Server ticks AND wall-clock time: a lagging server runs fewer ticks in the same 1.6 s, so the
    // longer of the two is what the player really waited.
    const took = Math.max(now - rec.tick, (ms - rec.ms) / 50);
    const cfg = checkCfg(FAST_EAT);
    const need = (eatTicks(rec.id, rec.dur) * cfg.minPct) / 100;
    if (took >= need) return;
    const recent = (strikes.get(player.id) ?? []).filter((t) => now - t < STRIKE_TICKS);
    recent.push(now);
    strikes.set(player.id, recent);
    if (recent.length < Math.max(1, cfg.strikes)) return;
    const name = rec.id.replace(/^minecraft:/, "");
    const times = recent.length > 1 ? `, ${recent.length}x in 30 s` : "";
    if (flag(player, FAST_EAT, `${name} in ${Math.round(took)} ticks (min ${Math.ceil(need)})${times}`)) {
        noEatUntil.set(player.id, now + Math.round(cfg.blockSec * 20));
    }
}

// core/events.js item-use chain (read-only): a player blocked for fast eating cannot start eating.
function eatBlock(ev) {
    const id = ev.source?.id;
    const until = noEatUntil.get(id);
    if (until === undefined) return false;
    if (system.currentTick >= until) {
        noEatUntil.delete(id);
        return false;
    }
    if (!isConsumable(ev.itemStack)) return false;
    ev.cancel = true;
    return true;
}

// --- scanning --------------------------------------------------------------------------------------

const lastScan = new Map(); // player id -> tick
const queued = new Set();
let cursor = 0;

/** Everything the ITEMS group looks at on one player (round robin, queue, tests). */
export function scanPlayer(player) {
    if (!player?.isValid) return undefined;
    lastScan.set(player.id, system.currentTick);
    checkCreativeStay(player);
    // A player the Creative Lock lets use creative could take any item from the creative menu.
    return scanInventory(player, { trusted: creativeAllowed(player) });
}

function queueScan(player) {
    if (!player || queued.has(player.id)) return;
    queued.add(player.id);
    system.run(
        safe("ac.items.queued", () => {
            queued.delete(player.id);
            scanPlayer(player);
        }),
    );
}

function pass() {
    watchGenMarking();
    keepPackMemory(PACK_MEMORY_TICKS);
    const players = world.getAllPlayers();
    const n = players.length;
    if (!n) return;
    const now = system.currentTick;
    let done = 0;
    for (let i = 0; i < n && done < PER_PASS; i++) {
        cursor = (cursor + 1) % n;
        const p = players[cursor];
        if (now - (lastScan.get(p.id) ?? -Infinity) < MIN_GAP) continue;
        scanPlayer(p);
        done++;
    }
}

function forget(playerId) {
    lastScan.delete(playerId);
    queued.delete(playerId);
    eating.delete(playerId);
    strikes.delete(playerId);
    noEatUntil.delete(playerId);
    forgetCreative(playerId);
    forgetScanState(playerId);
    forgetKept(playerId);
}

// --- start-up (once, whichever check's init runs first) --------------------------------------------

let started = false;

function start() {
    if (started) return;
    started = true;
    world.beforeEvents.playerGameModeChange.subscribe(safe("ac.items.mode", onModeBefore));
    world.afterEvents.playerGameModeChange.subscribe(safe("ac.items.modeAfter", onModeAfter));
    world.afterEvents.itemStartUse.subscribe(safe("ac.items.eatStart", onUseStart));
    world.afterEvents.itemCompleteUse.subscribe(safe("ac.items.eatDone", onUseComplete));
    onItemUseBefore(PRIORITY.LATE + 5, eatBlock, "ac.items.eatBlock");
    world.afterEvents.playerInventoryItemChange.subscribe(
        safe("ac.items.change", (ev) => {
            noteCreativeItem(ev.player, ev.itemStack);
            if (worthAScan(ev.itemStack, ev.beforeItemStack)) queueScan(ev.player);
        }),
    );
    world.afterEvents.playerSpawn.subscribe(
        safe("ac.items.join", (ev) => {
            if (!ev.initialSpawn) return;
            deliverGivenBack(ev.player);
            queueScan(ev.player);
        }),
    );
    world.afterEvents.playerLeave.subscribe(safe("ac.items.leave", (ev) => forget(ev.playerId)));
    every(SCAN_EVERY, "ac.items.scan", pass);
}

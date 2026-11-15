// anticheat/blocks_ores.js - blocks.ores "Ore Alerts" (ANTICHEAT_CONTRACT.md, BLOCKS group): staff are
// told when someone mines a lot of diamond ore, ancient debris or emerald ore in a short time - the
// footprint of an X-ray client. It NEVER blocks anything (the flag's answer is ignored even when an
// admin sets the action to block): mining ore is not a cheat, only the pace is worth a look.
//
// Not counted, so honest play on this server never adds up:
//   - gens: a diamond gen is a diamond gen. Gen blocks are their own ids (sg:genblock_*), and an
//     older gen still standing as the plain vanilla ore is recognised by its gen record.
//   - mines (upkeep/): an admin fills a resettable mine with a pattern, ores and all - anything
//     inside a mine's box in its dimension.
//   - ore a player placed themselves (silk touch it, place it, mine it again). The placed spots are
//     saved (a Store), so they still count as placed after a restart.
//   - auto miners, WorldEdit and plot restores change blocks in script: no player break event.
// Default: 12 of one kind within 5 minutes. Honest branch mining finds a diamond vein (1-8, about 4)
// every few minutes; an X-ray miner walks from vein to vein and passes 12 in a couple of minutes.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { safe } from "../core/events.js";
import { getGen } from "../gens/storage.js";
import { listMines } from "../upkeep/mines_store.js";
import { checkCfg, flag, isChecked, isExempt, registerCheck } from "./core.js";

export const ORES = "blocks.ores";

// block id -> the toggle (and word in the alert) it counts under
const ORE_KIND = {
    "minecraft:diamond_ore": "diamond",
    "minecraft:deepslate_diamond_ore": "diamond",
    "minecraft:ancient_debris": "debris",
    "minecraft:emerald_ore": "emerald",
    "minecraft:deepslate_emerald_ore": "emerald",
};
const KIND_TEXT = { diamond: "diamond ore", debris: "ancient debris", emerald: "emerald ore" };
const PLACED_KEY = "ac_placed_ores";
const PLACED_MAX = 2000; // remembered player-placed ores (oldest forgotten first; about 60 KB saved)

registerCheck({
    id: ORES,
    name: "Ore Alerts",
    group: "blocks",
    about: "Tells staff when someone mines a lot of rare ore fast (X-ray). Never blocks.",
    defaults: { action: "alert", count: 12, minutes: 5, diamond: true, debris: true, emerald: true },
    settings: [
        { key: "count", label: "Ores of one kind before an alert", type: "slider", min: 3, max: 64, step: 1 },
        { key: "minutes", label: "Within (minutes)", type: "slider", min: 1, max: 30, step: 1 },
        { key: "diamond", label: "Count diamond ore", type: "toggle" },
        { key: "debris", label: "Count ancient debris", type: "toggle" },
        { key: "emerald", label: "Count emerald ore", type: "toggle" },
    ],
    init: start,
});

const mined = new Map(); // player id -> { diamond: [ms...], debris: [...], emerald: [...] }

// The placed ores: "dimId|x,y,z" keys, oldest first, saved; `index` is a Set over them, built on
// first use (in an after-event, never inside a before-event).
let placedStore = new Store(PLACED_KEY, () => []);
let index;

const keyOf = (dimension, p) => `${dimension?.id}|${p.x},${p.y},${p.z}`;

function placedList() {
    if (!Array.isArray(placedStore.data)) placedStore.data = [];
    return placedStore.data;
}

function placed() {
    index ??= new Set(placedList());
    return index;
}

function addPlaced(key) {
    const set = placed();
    if (set.has(key)) return;
    const list = placedList();
    set.add(key);
    list.push(key);
    while (list.length > PLACED_MAX) set.delete(list.shift());
    placedStore.save();
}

// Forget a placed spot; true when it was one.
function takePlaced(key) {
    if (!placed().delete(key)) return false;
    const list = placedList();
    const i = list.indexOf(key);
    if (i >= 0) list.splice(i, 1);
    placedStore.save();
    return true;
}

/** Forget every counter and placed ore, saved ones too (tests). */
export function resetOreState() {
    mined.clear();
    placedStore.data = [];
    index = undefined;
}

/** Drop what is held in memory and read the placed ores back from storage, as a restart does (tests). */
export function reloadOreState() {
    mined.clear();
    placedStore = new Store(PLACED_KEY, () => []);
    index = undefined;
}

// Inside one of the admin's resettable mines (upkeep/mines_store.js: { dim, min, max }).
function inMine(dimension, p) {
    let mines;
    try {
        mines = listMines();
    } catch {
        return false;
    }
    if (!Array.isArray(mines)) return false;
    const within = (v, a, b) => v >= Math.min(a, b) && v <= Math.max(a, b);
    return mines.some((m) => m?.dim === dimension?.id && m.min && m.max && within(p.x, m.min.x, m.max.x) && within(p.y, m.min.y, m.max.y) && within(p.z, m.min.z, m.max.z));
}

function onPlaced(ev) {
    if (!ORE_KIND[ev.block?.typeId]) return;
    addPlaced(keyOf(ev.dimension ?? ev.block.dimension, ev.block.location));
}

function onMined(ev) {
    const player = ev.player;
    const kind = ORE_KIND[ev.brokenBlockPermutation?.type?.id];
    if (!kind || !player) return;
    const dimension = ev.dimension ?? ev.block.dimension;
    const pos = ev.block.location;
    if (takePlaced(keyOf(dimension, pos))) return; // whoever mines it, the spot is natural again
    if (!isChecked(player, ORES) || isExempt(player, "blocks")) return;
    const cfg = checkCfg(ORES);
    if (!cfg[kind]) return;
    if (inMine(dimension, pos) || getGen(dimension, pos)) return;
    let lists = mined.get(player.id);
    if (!lists) mined.set(player.id, (lists = {}));
    const list = (lists[kind] ??= []);
    const now = Date.now();
    if (list.length && list[list.length - 1] > now) list.length = 0; // the clock stepped back
    list.push(now);
    const windowMs = cfg.minutes * 60000;
    while (list.length && now - list[0] >= windowMs) list.shift();
    if (list.length < cfg.count) return;
    const minutes = Math.max(1, Math.ceil((now - list[0]) / 60000));
    list.length = 0; // the next alert needs another full count
    flag(player, ORES, `${cfg.count} ${KIND_TEXT[kind]} in ${minutes} min`); // never blocks: answer ignored
}

let started = false;

function start() {
    if (started) return;
    started = true;
    world.afterEvents.playerBreakBlock.subscribe(safe("ac.ores.break", onMined));
    world.afterEvents.playerPlaceBlock.subscribe(safe("ac.ores.place", onPlaced));
    world.afterEvents.playerLeave.subscribe((ev) => mined.delete(ev.playerId));
}

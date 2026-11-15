// crates/store.js - the crate table, which blocks are crates, virtual keys and undelivered wins.
//
// A crate is plain JSON in one Store:
//   { id, name, colour, rewards: [core/rewards.js entries with `weight`],
//     key: { item, name },          // name "" = "<crate name> Key"
//     blocks: ["d,x,y,z", ...],     // core/util.js posKey of every block that IS this crate
//     broadcastBelow,               // wins rarer than this % are announced to the server (0 = never)
//     openSound, howTo, remoteOpen, opened,
//     openWith,                     // "key" (default) | "code" | "either" - what opens it
//     keyPrice,                     // money per key bought from the crate's form (0 = not for sale)
//     comingSoon }                  // shown (label + rewards) but cannot be opened
// Crate ids are short and plain ([a-z0-9_], at most 24) because they ride on a key's hidden lore line.
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { clamp, parsePosKey, posKey, roundMoney } from "../core/util.js";

export const ID_RE = /^[a-z0-9_]{1,24}$/;
export const NAME_MAX = 32;
export const DEFAULT_KEY_ITEM = "minecraft:tripwire_hook";
export const DEFAULT_SOUND = "random.levelup";
export const DEFAULT_BROADCAST = 5;
export const DEFAULT_HOWTO = "Keys come from quests, daily rewards, votes and events. Ask the staff how to earn more.";
export const MAX_VIRTUAL = 1000000;
export const OPEN_MODES = ["key", "code", "either"];
// Well under core/money.js MAX_MONEY even times the largest bundle (10 keys).
export const MAX_KEY_PRICE = 1e12;

export const COLOURS = [
    { code: "§6", name: "Gold" },
    { code: "§e", name: "Yellow" },
    { code: "§a", name: "Green" },
    { code: "§2", name: "Dark green" },
    { code: "§b", name: "Aqua" },
    { code: "§3", name: "Teal" },
    { code: "§9", name: "Blue" },
    { code: "§d", name: "Pink" },
    { code: "§5", name: "Purple" },
    { code: "§c", name: "Red" },
    { code: "§4", name: "Dark red" },
    { code: "§f", name: "White" },
    { code: "§7", name: "Grey" },
];

const store = new Store("crates", () => ({ crates: {}, order: [] }));
// Rewards rolled but not handed over yet (the player left during the roll, or the scripts
// reloaded mid-roll). playerId -> [{ t: token, crate, r: reward }]
const pending = new Store("cratesPending", () => ({}));
let blockIndex; // posKey -> crate id, rebuilt after any change to a crate's blocks

// A crate id typed by a player ("/crate redeem constructor") must never reach Object.prototype.
export function own(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
}

function raw() {
    const d = store.data;
    d.crates ??= {};
    d.order ??= [];
    return d;
}

// Old or hand-edited records get every field, so the rest of the module never checks.
function normalise(c) {
    c.name = String(c.name || c.id);
    c.colour = COLOURS.some((x) => x.code === c.colour) ? c.colour : "§6";
    c.rewards = Array.isArray(c.rewards) ? c.rewards : [];
    c.key = { item: String(c.key?.item || DEFAULT_KEY_ITEM), name: String(c.key?.name ?? "") };
    c.blocks = Array.isArray(c.blocks) ? c.blocks : [];
    const b = Number(c.broadcastBelow);
    c.broadcastBelow = Number.isFinite(b) ? clamp(b, 0, 100) : DEFAULT_BROADCAST;
    c.openSound = String(c.openSound || DEFAULT_SOUND);
    c.howTo = String(c.howTo ?? DEFAULT_HOWTO);
    c.remoteOpen = c.remoteOpen === true;
    c.opened = Math.max(0, Math.floor(Number(c.opened) || 0));
    c.openWith = OPEN_MODES.includes(c.openWith) ? c.openWith : "key";
    c.keyPrice = clamp(roundMoney(Number(c.keyPrice) || 0) || 0, 0, MAX_KEY_PRICE); // cents allowed
    c.comingSoon = c.comingSoon === true;
    return c;
}

/** Keys (physical or virtual) open this crate. */
export function acceptsKeys(crate) {
    return crate.openWith !== "code";
}

/** Codes open this crate. */
export function acceptsCodes(crate) {
    return crate.openWith !== "key";
}

/** Keys for this crate can be bought with money right now. */
export function keysForSale(crate) {
    return crate.keyPrice > 0 && acceptsKeys(crate) && !crate.comingSoon;
}

export function stripColour(text) {
    return String(text ?? "").replace(/§./g, "");
}

export function plainName(crate) {
    return stripColour(crate.name).trim() || crate.id;
}

export function displayName(crate) {
    return `${crate.colour}${crate.name}§r`;
}

export function keyName(crate) {
    return stripColour(crate.key?.name).trim() || `${plainName(crate)} Key`;
}

export function listCrates() {
    const d = raw();
    return d.order.map((id) => d.crates[id]).filter(Boolean).map(normalise);
}

export function getCrate(id) {
    const d = raw();
    const c = own(d.crates, id) ? d.crates[id] : undefined;
    return c ? normalise(c) : undefined;
}

// By id, or by name ignoring case and colour codes - what /givekey and command blocks type.
export function findCrate(text) {
    const want = String(text ?? "").trim().toLowerCase();
    if (!want) return undefined;
    return getCrate(want) ?? listCrates().find((c) => plainName(c).toLowerCase() === want);
}

function idFor(name) {
    const base = stripColour(name).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20) || "crate";
    const d = raw();
    if (!(base in d.crates)) return base;
    for (let i = 2; i < 1000; i++) if (!(`${base}_${i}` in d.crates)) return `${base}_${i}`;
    return undefined;
}

export function createCrate(name, colour = "§6") {
    const clean = String(name ?? "").trim().slice(0, NAME_MAX);
    if (!stripColour(clean).trim()) return undefined;
    const id = idFor(clean);
    if (!id) return undefined;
    const d = raw();
    d.crates[id] = normalise({ id, name: clean, colour });
    d.order.push(id);
    store.save();
    return d.crates[id];
}

/**
 * Add a ready-made crate under its own id (crates/presets.js). Never replaces anything: undefined when
 * the id is not a valid crate id or a crate already has it. Only the fields normalise() knows are kept.
 */
export function installCrate(rec) {
    const id = String(rec?.id ?? "");
    const d = raw();
    if (!ID_RE.test(id) || own(d.crates, id)) return undefined;
    const c = normalise({
        id,
        name: String(rec.name ?? "").slice(0, NAME_MAX),
        colour: rec.colour,
        rewards: Array.isArray(rec.rewards) ? rec.rewards : [],
        key: rec.key,
        broadcastBelow: rec.broadcastBelow,
        openSound: rec.openSound,
        howTo: rec.howTo,
        remoteOpen: rec.remoteOpen,
        openWith: rec.openWith,
        keyPrice: rec.keyPrice,
        comingSoon: rec.comingSoon,
    });
    d.crates[id] = c;
    d.order.push(id);
    store.save();
    return c;
}

// Only known fields are copied, so a form can never write something the rest of the module
// does not expect.
export function updateCrate(id, patch) {
    const c = getCrate(id);
    if (!c) return false;
    for (const k of ["name", "colour", "broadcastBelow", "openSound", "howTo", "remoteOpen", "openWith", "keyPrice", "comingSoon"]) {
        if (patch[k] !== undefined) c[k] = patch[k];
    }
    if (patch.key) c.key = { ...c.key, ...patch.key };
    normalise(c);
    store.save();
    return true;
}

export function setRewards(id, list) {
    const c = getCrate(id);
    if (!c) return false;
    c.rewards = Array.isArray(list) ? list : [];
    store.save();
    return true;
}

export function countOpened(id, n) {
    const c = getCrate(id);
    if (!c) return;
    c.opened += n;
    store.save();
}

// Returns the removed crate (its blocks tell the caller which labels to take down).
export function deleteCrate(id) {
    const d = raw();
    const c = d.crates[id];
    if (!c) return undefined;
    delete d.crates[id];
    d.order = d.order.filter((x) => x !== id);
    blockIndex = undefined;
    store.save();
    return normalise(c);
}

// --- crate blocks ------------------------------------------------------------------------------

function index() {
    if (!blockIndex) {
        blockIndex = new Map();
        for (const c of listCrates()) for (const key of c.blocks) blockIndex.set(key, c.id);
    }
    return blockIndex;
}

/** The crate id of the block at `pos` in `dimension`, or undefined. Read-only: safe in before events. */
export function crateIdAt(dimension, pos) {
    return index().get(posKey(dimension, { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) }));
}

/** Every crate block: [{ key, crateId, dimId, pos }]. */
export function allCrateBlocks() {
    return [...index().entries()].map(([key, crateId]) => ({ key, crateId, ...parsePosKey(key) }));
}

/** Make a block this crate. Returns the id of the crate it belonged to before (if any). */
export function addCrateBlock(id, dimension, pos) {
    const c = getCrate(id);
    if (!c) return undefined;
    const key = posKey(dimension, pos);
    const before = index().get(key);
    const prev = before && before !== id ? getCrate(before) : undefined;
    if (prev) prev.blocks = prev.blocks.filter((k) => k !== key);
    if (!c.blocks.includes(key)) c.blocks.push(key);
    blockIndex = undefined;
    store.save();
    return before;
}

/** Stop using a block as a crate. Returns the crate id it belonged to, or undefined. */
export function removeCrateBlock(dimension, pos) {
    const key = posKey(dimension, pos);
    const id = index().get(key);
    if (!id) return undefined;
    const c = getCrate(id);
    c.blocks = c.blocks.filter((k) => k !== key);
    blockIndex = undefined;
    store.save();
    return id;
}

// --- virtual keys (a count per player, kept on the player) --------------------------------------

export function getVirtualKeys(player) {
    const v = getPlayerData(player, "crateKeys", {});
    return v && typeof v === "object" ? v : {};
}

export function virtualKeys(player, id) {
    const n = Math.floor(Number(getVirtualKeys(player)[id]) || 0);
    return Math.max(0, n);
}

export function addVirtualKeys(player, id, n) {
    const all = getVirtualKeys(player);
    const next = clamp(virtualKeys(player, id) + Math.floor(n), 0, MAX_VIRTUAL);
    if (next > 0) all[id] = next;
    else delete all[id];
    setPlayerData(player, "crateKeys", all);
    return next;
}

/** Take `n` virtual keys; false (and nothing taken) when the player has fewer. */
export function takeVirtualKeys(player, id, n = 1) {
    if (virtualKeys(player, id) < n) return false;
    addVirtualKeys(player, id, -n);
    return true;
}

// --- rolled but not yet delivered ------------------------------------------------------------------

let tokenSeq = 0;

export function addPending(playerId, crateId, reward) {
    const token = `${Date.now().toString(36)}.${++tokenSeq}`;
    const d = pending.data;
    (d[playerId] ??= []).push({ t: token, crate: crateId, r: reward });
    pending.save();
    return token;
}

/** Write the undelivered wins now instead of with the next batched save (a code spin: the code's
 *  use is already on disk, so the win it paid for must be too). */
export function flushPending() {
    pending.flush();
}

/** Remove one entry; true when it was still there (so it is delivered exactly once). */
export function claimPending(playerId, token) {
    const list = pending.data[playerId];
    const i = list ? list.findIndex((e) => e.t === token) : -1;
    if (i < 0) return false;
    list.splice(i, 1);
    if (!list.length) delete pending.data[playerId];
    pending.save();
    return true;
}

/** Every undelivered entry for this player, removed from the store. */
export function takeAllPending(playerId) {
    const list = pending.data[playerId] ?? [];
    if (list.length) {
        delete pending.data[playerId];
        pending.save();
    }
    return list;
}

/** /reset (crates/reset.js): every virtual key the player holds. */
export function clearVirtualKeys(player) {
    setPlayerData(player, "crateKeys", undefined);
}

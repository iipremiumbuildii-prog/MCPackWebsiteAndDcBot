// social/chatranks.js - chat ranks: display ranks such as [Owner] [Admin] [Mod] [Media] [VIP]. They
// are separate from the progression ranks in eco/ranks.js (Rookie, Miner ... bought with /rankup)
// and give no powers of their own - except that a rank can be allowed to use /nick (server/nick.js),
// and the Owner and Admin ranks may use /money (eco/balance.js MONEY_RANKS).
//
// A player's chat ranks are PLAYER TAGS: "rank:<tag>", e.g. rank:Media. So /chatrank, the Chat Ranks
// admin screen (chatranks_menu.js) and vanilla /tag (/tag Steve add rank:Media) all do the same
// thing. A tag belongs to a rank when the text after "rank:" is the rank's tag or its current name,
// in any case. The tag is fixed when the rank is made, so renaming a rank never orphans the tags
// already handed out.
//
// The definitions (name, colour, priority, who may /nick) live in one world Store, seeded once per
// world with DEFAULT_CHAT_RANKS and edited by admins only.
//
// Only the highest-priority rank a player holds is shown - first on the chat line and in the name
// tag above the head: "[Media] [Miner] [Vikings] Steve: hello". One, because that line already
// carries the prestige tag, the progression rank and the team, and Bedrock chat is narrow on a
// phone. A staff rank outranks a cosmetic one; /chatrank list <player> shows everything they hold.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every, warnThrottled } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { info } from "../core/ui.js";
import { addNameTagPart, applyPrefix } from "../eco/ranks.js";
import { isVanished } from "../staff/config.js";
import { addLog } from "../staff/logs.js";

export const TAG_PREFIX = "rank:";
export const RANK_NAME_MAX = 16;
export const PRIORITY_MAX = 100;

// The sixteen chat colours, in the order the colour dropdown lists them.
export const COLORS = [
    { code: "0", name: "Black" },
    { code: "1", name: "Dark Blue" },
    { code: "2", name: "Dark Green" },
    { code: "3", name: "Dark Aqua" },
    { code: "4", name: "Dark Red" },
    { code: "5", name: "Dark Purple" },
    { code: "6", name: "Gold" },
    { code: "7", name: "Gray" },
    { code: "8", name: "Dark Gray" },
    { code: "9", name: "Blue" },
    { code: "a", name: "Green" },
    { code: "b", name: "Aqua" },
    { code: "c", name: "Red" },
    { code: "d", name: "Light Purple" },
    { code: "e", name: "Yellow" },
    { code: "f", name: "White" },
];

// { id: the tag after "rank:", name, color: one colour code, bold, priority: 0-100 (highest shows), nick }
export const DEFAULT_CHAT_RANKS = [
    { id: "Owner", name: "Owner", color: "4", bold: true, priority: 100, nick: false },
    { id: "Admin", name: "Admin", color: "c", bold: false, priority: 90, nick: false },
    { id: "Mod", name: "Mod", color: "2", bold: false, priority: 80, nick: false },
    { id: "Media", name: "Media", color: "d", bold: false, priority: 50, nick: true },
    { id: "VIP", name: "VIP", color: "6", bold: false, priority: 10, nick: false },
];

// list: rank definitions; pending: { [playerId]: { n: name, add: [ids], del: [ids] } } - changes for
// players who were offline; seeded: the defaults have been written to this world once.
const store = new Store("chat_ranks", () => ({ list: DEFAULT_CHAT_RANKS.map((r) => ({ ...r })), pending: {} }));

function defs() {
    const d = store.data;
    if (!Array.isArray(d.list)) d.list = [];
    return d.list;
}

function pendingMap() {
    const d = store.data;
    if (!d.pending || typeof d.pending !== "object") d.pending = {};
    return d.pending;
}

const copy = (r) => (r ? { ...r } : undefined);
const byPriority = (a, b) => b.priority - a.priority || a.name.localeCompare(b.name);

// Typed rank text -> lookup key: colour codes, "rank:" and [brackets] dropped, lower case.
function keyOf(text) {
    let k = String(text ?? "")
        .replace(/§[\s\S]?/g, "")
        .trim()
        .toLowerCase();
    if (k.startsWith(TAG_PREFIX)) k = k.slice(TAG_PREFIX.length).trim();
    return k.replace(/^\[/, "").replace(/\]$/, "").trim();
}

function isRankTag(tag) {
    return String(tag).toLowerCase().startsWith(TAG_PREFIX);
}

function matchesTag(def, tag) {
    if (!isRankTag(tag)) return false;
    const k = keyOf(tag);
    return k === def.id.toLowerCase() || k === keyOf(def.name);
}

export function rankTagOf(def) {
    return `${TAG_PREFIX}${def.id}`;
}

// "§d[Media]§r" - the rank as chat, the name tag and {chatrank} show it.
export function rankDisplay(def) {
    return `§${def.color}${def.bold ? "§l" : ""}[${def.name}]§r`;
}

// Every definition, highest priority first (copies - editing them changes nothing).
export function listChatRanks() {
    return defs().map(copy).sort(byPriority);
}

// A rank by its tag or name, typed any way ("media", "[Media]", "rank:Media").
export function findChatRank(text) {
    const k = keyOf(text);
    if (!k) return undefined;
    const list = defs();
    return copy(list.find((r) => r.id.toLowerCase() === k) ?? list.find((r) => keyOf(r.name) === k));
}

export function noSuchRank(text) {
    const names = listChatRanks().map((r) => r.name);
    return `There is no chat rank called "${String(text ?? "").trim()}". Ranks: ${names.join(", ") || "none yet"}.`;
}

// The ranks a player holds, highest priority first.
export function playerChatRanks(player) {
    const tags = player.getTags().filter(isRankTag);
    if (!tags.length) return [];
    return defs()
        .filter((d) => tags.some((t) => matchesTag(d, t)))
        .map(copy)
        .sort(byPriority);
}

// rank: tags that match no rank (made with /tag before the rank existed, or its rank was deleted).
export function unknownRankTags(player) {
    const list = defs();
    return player.getTags().filter((t) => isRankTag(t) && !list.some((d) => matchesTag(d, t)));
}

export function topChatRank(player) {
    return playerChatRanks(player)[0];
}

export function chatRankText(player) {
    const top = topChatRank(player);
    return top ? rankDisplay(top) : "";
}

// /money and /reset: a pack admin, or a holder of the Owner or Admin chat rank (matched on the rank's
// fixed tag, any case) - the owner wants those ranks to run them without being operators.
export const ADMIN_CHAT_RANKS = ["owner", "admin"];

export function holdsAdminRank(player) {
    return !!player && (isAdmin(player) || playerChatRanks(player).some((r) => ADMIN_CHAT_RANKS.includes(String(r.id).toLowerCase())));
}

// /nick: any rank the player holds that is allowed to nick.
export function canNickByRank(player) {
    return playerChatRanks(player).some((r) => r.nick);
}

export function nickRankNames() {
    return listChatRanks()
        .filter((r) => r.nick)
        .map((r) => r.name);
}

// {chatrank} for the scoreboard (social/index.js hud).
export function chatRankHud(player) {
    return { chatrank: chatRankText(player) || "none" };
}

// --- change notices -----------------------------------------------------------------------------
// fn(player) runs after a player's chat ranks changed - through this file, or through vanilla /tag
// (noticed by the two-second watch below). server/nick.js uses it to drop a nickname its owner may
// no longer set.
const listeners = [];
const lastSig = new Map(); // player id -> their rank tags, as last seen

export function onChatRanksChanged(fn) {
    if (typeof fn === "function") listeners.push(fn);
}

function signature(player) {
    return player
        .getTags()
        .filter(isRankTag)
        .map((t) => t.toLowerCase())
        .sort()
        .join(",");
}

// A vanished player's name tag is kept empty by staff/control.js - never redraw it here.
function redraw(player) {
    if (!isVanished(player)) applyPrefix(player);
}

function changed(player) {
    lastSig.set(player.id, signature(player));
    redraw(player);
    for (const fn of listeners) {
        try {
            fn(player);
        } catch (e) {
            warnThrottled("social.chatranks.listener", e);
        }
    }
}

// Vanilla /tag fires no event, so the tags are compared every two seconds.
function watchTags() {
    for (const p of world.getAllPlayers()) {
        const sig = signature(p);
        const before = lastSig.get(p.id);
        if (before === undefined) lastSig.set(p.id, sig);
        else if (before !== sig) changed(p);
    }
}

function redrawAll() {
    for (const p of world.getAllPlayers()) redraw(p);
}

// --- giving and taking (admins only: `by` is the admin doing it) ---------------------------------

const NOT_ADMIN = { ok: false, error: "Only admins can change chat ranks." };

export function giveChatRank(target, rankText, by) {
    if (!by || !isAdmin(by)) return NOT_ADMIN;
    const def = findChatRank(rankText);
    if (!def) return { ok: false, error: noSuchRank(rankText) };
    if (target.getTags().some((t) => matchesTag(def, t))) return { ok: false, error: `${target.name} already has ${def.name}.` };
    if (!target.addTag(rankTagOf(def))) return { ok: false, error: `The tag could not be added to ${target.name}.` };
    changed(target);
    addLog("mod", by.name, `gave chat rank ${def.name} to ${target.name}`);
    if (target.id !== by.id) info(target, `You now have the ${rankDisplay(def)}§7 chat rank.`);
    return { ok: true, rank: def };
}

export function takeChatRank(target, rankText, by) {
    if (!by || !isAdmin(by)) return NOT_ADMIN;
    const def = findChatRank(rankText);
    if (!def) return { ok: false, error: noSuchRank(rankText) };
    const tags = target.getTags().filter((t) => matchesTag(def, t));
    if (!tags.length) return { ok: false, error: `${target.name} does not have ${def.name}.` };
    for (const t of tags) target.removeTag(t);
    changed(target);
    addLog("mod", by.name, `took chat rank ${def.name} from ${target.name}`);
    if (target.id !== by.id) info(target, `Your ${rankDisplay(def)}§7 chat rank was removed.`);
    return { ok: true, rank: def };
}

// --- offline players ------------------------------------------------------------------------------
// Tags can only be put on a player who is here, so a change for someone offline waits in the store
// and is made the moment they next join (the staff/ pattern: bans and unfreezes work the same way).

export function pendingFor(playerId) {
    const p = pendingMap()[playerId];
    return p ? { n: p.n, add: [...(p.add ?? [])], del: [...(p.del ?? [])] } : undefined;
}

export function queueChatRank(playerId, name, rankText, add, by) {
    if (!by || !isAdmin(by)) return NOT_ADMIN;
    const def = findChatRank(rankText);
    if (!def) return { ok: false, error: noSuchRank(rankText) };
    const map = pendingMap();
    const rec = (map[playerId] ??= { n: String(name), add: [], del: [] });
    rec.add = (rec.add ?? []).filter((id) => id !== def.id);
    rec.del = (rec.del ?? []).filter((id) => id !== def.id);
    (add ? rec.add : rec.del).push(def.id);
    store.save();
    addLog("mod", by.name, `${add ? "queued chat rank" : "queued removal of chat rank"} ${def.name} for ${name} (offline)`);
    return { ok: true, rank: def };
}

export function cancelPending(playerId, by) {
    if (!by || !isAdmin(by)) return false;
    const map = pendingMap();
    if (!map[playerId]) return false;
    delete map[playerId];
    store.save();
    return true;
}

/** /reset (social/reset.js, only when ticked): chat-rank changes queued for this offline player. */
export function dropQueuedChatRanks(playerId) {
    const map = pendingMap();
    if (!map[playerId]) return false;
    delete map[playerId];
    store.save();
    return true;
}

/** /reset: every rank: tag comes off (known ranks and unknown ones alike). */
export function clearChatRanks(player) {
    const tags = player.getTags().filter(isRankTag);
    for (const t of tags) player.removeTag(t);
    if (tags.length) changed(player);
    return tags.length;
}

function applyPending(player) {
    const map = pendingMap();
    const rec = map[player.id];
    if (!rec) return;
    delete map[player.id];
    store.save();
    const list = defs();
    for (const id of rec.del ?? []) {
        const def = list.find((d) => d.id === id);
        if (def) for (const t of player.getTags().filter((x) => matchesTag(def, x))) player.removeTag(t);
    }
    for (const id of rec.add ?? []) {
        const def = list.find((d) => d.id === id);
        if (def && !player.getTags().some((t) => matchesTag(def, t))) player.addTag(rankTagOf(def));
    }
    changed(player);
    const now = playerChatRanks(player);
    info(player, `Your chat ranks were changed while you were away: ${now.length ? now.map(rankDisplay).join(" ") : "§7none"}§7.`);
}

// --- definitions (admins only) --------------------------------------------------------------------

// raw -> { ok, value } - 1-16 visible characters: letters, numbers, spaces and _ + ! -
export function cleanRankName(raw) {
    const name = String(raw ?? "")
        .replace(/§[\s\S]?/g, "")
        .replace(/\s+/g, " ")
        .trim();
    if (!name) return { ok: false, error: "A rank needs a name." };
    if (name.length > RANK_NAME_MAX) return { ok: false, error: `Rank names are at most ${RANK_NAME_MAX} characters.` };
    if (!/^[A-Za-z0-9 _+!-]+$/.test(name)) return { ok: false, error: "Rank names may use letters, numbers, spaces and _ + ! -" };
    if (!/[A-Za-z0-9]/.test(name)) return { ok: false, error: "A rank name needs at least one letter or number." };
    return { ok: true, value: name };
}

// Another rank already answers to this name or tag.
function clashes(name, id, exceptId) {
    const keys = [keyOf(name), id.toLowerCase()];
    return defs().some((d) => d.id !== exceptId && (keys.includes(d.id.toLowerCase()) || keys.includes(keyOf(d.name))));
}

function normalise(fields, base) {
    const color = String(fields.color ?? base.color ?? "f").toLowerCase();
    const priority = Math.floor(Number(fields.priority ?? base.priority));
    return {
        color: /^[0-9a-f]$/.test(color) ? color : "f",
        bold: !!(fields.bold ?? base.bold),
        priority: Number.isFinite(priority) ? Math.min(PRIORITY_MAX, Math.max(0, priority)) : 0,
        nick: !!(fields.nick ?? base.nick),
    };
}

// fields = { name, color, bold, priority, nick } -> { ok, rank } | { ok: false, error }
export function createChatRank(fields, by) {
    if (!by || !isAdmin(by)) return NOT_ADMIN;
    const n = cleanRankName(fields?.name);
    if (!n.ok) return n;
    const id = n.value.replace(/[^A-Za-z0-9_]/g, "");
    if (clashes(n.value, id, undefined)) return { ok: false, error: `There is already a rank called ${n.value}.` };
    const def = { id, name: n.value, ...normalise(fields, { priority: 20 }) };
    defs().push(def);
    store.save();
    addLog("mod", by.name, `created chat rank ${def.name}`);
    redrawAll();
    return { ok: true, rank: copy(def) };
}

// A preset rank with its own fixed tag (discord/donor_presets.js: donator1/2/3) -> true when added.
// Only when no rank answers to its tag or its name yet, so an admin's rank is never replaced or
// doubled. No admin check: the definition comes from the pack's code, never from a player.
export function seedChatRank(fields) {
    const n = cleanRankName(fields?.name);
    const id = String(fields?.id ?? "");
    if (!n.ok || !/^[A-Za-z0-9_]+$/.test(id) || clashes(n.value, id, undefined)) return false;
    defs().push({ id, name: n.value, ...normalise(fields, { priority: 20 }) });
    store.save();
    redrawAll();
    return true;
}

// The tag (id) never changes; everything else may.
export function updateChatRank(id, fields, by) {
    if (!by || !isAdmin(by)) return NOT_ADMIN;
    const list = defs();
    const i = list.findIndex((d) => d.id === id);
    if (i < 0) return { ok: false, error: "That rank no longer exists." };
    const n = fields?.name === undefined ? { ok: true, value: list[i].name } : cleanRankName(fields.name);
    if (!n.ok) return n;
    if (clashes(n.value, list[i].id, list[i].id)) return { ok: false, error: `There is already a rank called ${n.value}.` };
    list[i] = { ...list[i], name: n.value, ...normalise(fields ?? {}, list[i]) };
    store.save();
    addLog("mod", by.name, `edited chat rank ${list[i].name}`);
    redrawAll();
    return { ok: true, rank: copy(list[i]) };
}

// Online holders lose the tag now; offline holders keep theirs, which matches nothing any more
// (and comes back to life only if a rank with the same tag is made again).
export function deleteChatRank(id, by) {
    if (!by || !isAdmin(by)) return NOT_ADMIN;
    const list = defs();
    const def = list.find((d) => d.id === id);
    if (!def) return { ok: false, error: "That rank no longer exists." };
    const holders = world.getAllPlayers().filter((p) => p.getTags().some((t) => matchesTag(def, t)));
    store.data.list = list.filter((d) => d.id !== id);
    for (const rec of Object.values(pendingMap())) {
        rec.add = (rec.add ?? []).filter((x) => x !== id);
        rec.del = (rec.del ?? []).filter((x) => x !== id);
    }
    store.save();
    for (const p of holders) {
        for (const t of p.getTags().filter((x) => matchesTag(def, x))) p.removeTag(t);
        changed(p);
    }
    addLog("mod", by.name, `deleted chat rank ${def.name}`);
    return { ok: true, rank: copy(def), removedFrom: holders.length };
}

// --- wiring ---------------------------------------------------------------------------------------

// First part of the name tag and of the chat line: in front of the prestige tag and the rank prefix.
addNameTagPart(
    (player) => {
        const text = chatRankText(player);
        return text ? { before: `${text} ` } : undefined;
    },
    { first: true },
);

export function initChatRanks() {
    // Seeded once: from here on the stored list is the owner's, even if the defaults above change.
    if (!store.data.seeded) {
        store.data.seeded = true;
        store.save();
    }
    world.afterEvents.playerSpawn.subscribe((ev) => {
        if (ev.initialSpawn) applyPending(ev.player);
    });
    world.afterEvents.playerLeave.subscribe((ev) => lastSig.delete(ev.playerId));
    every(40, "social.chatranks", watchTags);
}

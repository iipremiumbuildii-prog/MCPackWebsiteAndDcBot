// server/nick.js - nicknames, shown instead of the real name in the name tag above the head and in
// chat (eco/ranks.js name-tag part, read by social/chat.js) exactly as typed - "[Miner] SwiftFox42",
// no marker in front (the owner had the old "~" taken off). Staff see who is behind one with
// /nick list; admins also in the Nicknames screen.
//
// WHO: admins, and players holding a chat rank that is allowed to nick (social/chatranks.js - Media
// by default; the owner switches it per rank). Everyone else is refused.
//   /nick                  a random nickname, e.g. SwiftFox42
//   /nick <name>           that nickname
//   /nick reset            back to the real name (also: off, clear, none) - always allowed
//   /nick list             staff only: every nickname with the real name behind it
//   /nick <name|random|reset> <player>    admins only: another player's
// A nickname is 3-16 letters, numbers or _ (no spaces, no colour codes), never looks like a staff
// title (admins excepted), and is never anyone else's real name - online, or anyone who ever joined
// (staff/players.js) - or anyone else's nickname, in any case.
//
// Nicknames live in one world Store keyed by player id, so an admin can clear one while its owner
// is offline. A nickname its owner picked goes when they lose their last nick-allowed chat rank;
// one an admin gave them stays. One goes too when a player whose real name it is joins.
import { system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { Store } from "../core/db.js";
import { safe } from "../core/events.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { addNameTagPart, applyPrefix } from "../eco/ranks.js";
import { canNickByRank, listChatRanks, nickRankNames, onChatRanksChanged, rankDisplay, updateChatRank } from "../social/chatranks.js";
import { isStaff, isVanished } from "../staff/config.js";
import { findKnownByName } from "../staff/players.js";
import { onlineById } from "./common.js";

export const NICK_MIN = 3;
export const NICK_MAX = 16;
// An older world may still hold cfg.marker - the "~" that used to go in front of every nickname,
// once a Nickname Settings field. Nothing reads it: nicknames are shown bare.
export const NICK_DEFAULTS = {
    enabled: true,
};
const STAFF_WORDS = ["admin", "owner", "staff", "moderator", "helper", "founder", "console", "operator", "server"];
const STAFF_TOKENS = new Set(["mod", "op", "dev", "gm"]);
const RESET_WORDS = new Set(["reset", "off", "clear", "none"]);
const RANDOM_WORD = "random";
const LIST_WORD = "list";

// Random nicknames: adjective + animal + two digits. Every word is at most 7 letters, so a name is
// never over 16 characters.
const ADJECTIVES = (
    "Swift Brave Clever Lucky Mighty Silent Sunny Frosty Rapid Jolly Bold Calm Witty Fuzzy Cosmic Golden Silver " +
    "Shadow Stormy Happy Sneaky Noble Wild Tiny Epic Blazing Crimson Mystic Nimble Rusty Cozy Zesty Snowy Misty " +
    "Sparky Turbo Lunar Solar Pixel Mellow"
).split(" ");
const ANIMALS = (
    "Fox Wolf Otter Panda Falcon Tiger Badger Raven Koala Lynx Bear Hawk Owl Moose Gecko Llama Bison Crab Squid " +
    "Turtle Beetle Dolphin Penguin Rabbit Ferret Parrot Puffin Walrus Yak Newt Cobra Shark Whale Axolotl Golem " +
    "Ocelot Sniffer Allay Frog Bee"
).split(" ");

// cfg: settings; nicks: { [playerId]: { n: real name, v: nickname, s?: true when they picked it themselves } }
const store = new Store("server_nicks", () => ({ cfg: {}, nicks: {} }));

export function nickCfg() {
    return { ...NICK_DEFAULTS, ...(store.data.cfg ?? {}) };
}

function saveCfg(patch) {
    store.data.cfg = { ...(store.data.cfg ?? {}), ...patch };
    store.save();
}

export function getNick(playerOrId) {
    const id = typeof playerOrId === "string" ? playerOrId : playerOrId.id;
    return store.data.nicks[id]?.v;
}

export function listNicks() {
    return Object.entries(store.data.nicks).map(([id, r]) => ({ id, name: r.n, nick: r.v }));
}

// Staff: who is behind every nickname - nothing on a nickname itself says it is one.
export function nickListText() {
    const list = listNicks();
    if (!list.length) return "Nobody has a nickname.";
    const rows = list.map((r) => `§f${r.nick}§7 is §e${r.name}${onlineById(r.id) ? "" : " §8(offline)"}§7`);
    return `Nicknames (${list.length}): ${rows.join(", ")}`;
}

function looksLikeStaff(text) {
    const lower = text.toLowerCase();
    const letters = lower.replace(/[^a-z]/g, "");
    return STAFF_WORDS.some((w) => letters.includes(w)) || lower.split(/[^a-z]+/).some((t) => STAFF_TOKENS.has(t));
}

// raw text -> { ok: true, value } | { ok: false, error }. `trusted` (an admin) skips the staff-word check.
// Leading tildes are dropped - the "~" that used to be shown in front, typed from habit - so "~Bob"
// (in the form, or quoted after /nick) gives Bob; a ~ anywhere else is refused like any other symbol.
export function sanitizeNick(raw, { trusted = false } = {}) {
    const s = String(raw ?? "")
        .trim()
        .replace(/^[~\s]+/, "");
    if (s.includes("§")) return { ok: false, error: "Nicknames cannot use colour codes (§)." };
    if (s.length < NICK_MIN || s.length > NICK_MAX) return { ok: false, error: `Nicknames are ${NICK_MIN} to ${NICK_MAX} characters.` };
    if (!/^[A-Za-z0-9_]+$/.test(s)) return { ok: false, error: "Nicknames may only use letters, numbers and _ (no spaces)." };
    if (!trusted && looksLikeStaff(s)) return { ok: false, error: "Nicknames cannot look like a staff title." };
    return { ok: true, value: s };
}

function squash(text) {
    return String(text ?? "")
        .replace(/§./g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

// Someone other than `ownerId` already goes by this: an online player's real name, the real name of
// anyone who ever joined, or anyone's nickname. Any case; "Steve_" counts as "steve".
export function nameTaken(value, ownerId) {
    const key = squash(value);
    for (const p of world.getAllPlayers()) {
        if (p.id !== ownerId && squash(p.name) === key) return true;
    }
    const known = findKnownByName(value);
    if (known && known.id !== ownerId) return true;
    return Object.entries(store.data.nicks).some(([id, r]) => id !== ownerId && squash(r.v) === key);
}

export function canNick(player) {
    if (isAdmin(player)) return true;
    return nickCfg().enabled && canNickByRank(player);
}

function whoMayNick() {
    const names = nickRankNames();
    return names.length ? `admins and ${names.join(", ")}` : "admins only";
}

function refusal() {
    return nickCfg().enabled ? `Nicknames are for ${whoMayNick()}.` : "Nicknames are turned off on this server.";
}

// Rebuild the name tag - except on vanished staff, whose tag stays empty (staff/control.js only
// clears it again every two seconds; until then it would float over where they stand).
function retag(player) {
    if (!isVanished(player)) applyPrefix(player);
}

// by = the player doing it (the target themselves, or an admin). { ok, value } | { ok: false, error }
export function setNick(target, raw, by = target) {
    const admin = isAdmin(by);
    if (by.id !== target.id && !admin) return { ok: false, error: "Only admins can nick other players." };
    if (!canNick(by)) return { ok: false, error: refusal() };
    const res = sanitizeNick(raw, { trusted: admin });
    if (!res.ok) return res;
    if (nameTaken(res.value, target.id)) return { ok: false, error: "Someone else already goes by that name." };
    store.data.nicks[target.id] = { n: target.name, v: res.value, ...(by.id === target.id ? { s: true } : {}) };
    store.save();
    retag(target);
    return { ok: true, value: res.value };
}

// A readable random nickname nobody else goes by (and not the one `ownerId` has now), or undefined.
export function randomNick(ownerId, rand = Math.random) {
    const pick = (list) => list[Math.floor(rand() * list.length) % list.length];
    const own = squash(store.data.nicks[ownerId]?.v ?? "");
    const usable = (name) => name.length <= NICK_MAX && sanitizeNick(name).ok && squash(name) !== own && !nameTaken(name, ownerId);
    for (let i = 0; i < 80; i++) {
        const name = `${pick(ADJECTIVES)}${pick(ANIMALS)}${10 + Math.floor(rand() * 90)}`;
        if (usable(name)) return name;
    }
    for (let i = 0; i < 80; i++) {
        const name = `${pick(ANIMALS)}${1000 + Math.floor(rand() * 9000)}`;
        if (usable(name)) return name;
    }
    return undefined;
}

export function setRandomNick(target, by = target) {
    const name = randomNick(target.id);
    if (!name) return { ok: false, error: "No free random nickname was found - try again." };
    return setNick(target, name, by);
}

export function clearNick(playerOrId) {
    const id = typeof playerOrId === "string" ? playerOrId : playerOrId.id;
    if (!store.data.nicks[id]) return false;
    delete store.data.nicks[id];
    store.save();
    const online = onlineById(id);
    if (online) retag(online);
    return true;
}

// Shown in the name tag and chat in place of the real name, nothing in front of it; reset afterwards
// so a coloured nickname cannot tint the team tag.
addNameTagPart((player) => {
    const nick = getNick(player);
    if (!nick) return undefined;
    return { name: `${nick}§r` };
});

// Nothing on a nickname says it is one, so it must never pass for a real player. setNick refuses
// names in use, but someone who never joined before can arrive with one: their real name wins -
// that nickname goes (online or not) and its owner is told - without saying who joined, as the
// newcomer may be vanished staff.
export function dropNicksMatching(player) {
    const key = squash(player.name);
    for (const [id, r] of Object.entries(store.data.nicks)) {
        if (id === player.id || squash(r.v) !== key) continue;
        clearNick(id);
        const owner = onlineById(id);
        if (owner) info(owner, `Your nickname ${r.v} was removed - it is a real player's name.`);
    }
}

// A script reload fires no playerSpawn, so a tag written before it (an old "~Nick" one included)
// would stay until the next change: rebuild every online nicked player's once the world is up (a
// tick after it, so every module that adds a name-tag part has run its init).
export function refreshNickTags() {
    for (const p of world.getAllPlayers()) if (getNick(p)) retag(p);
}

world.afterEvents.playerSpawn.subscribe(safe("server.nick.join", (ev) => ev.initialSpawn && dropNicksMatching(ev.player)));
world.afterEvents.worldLoad.subscribe(() => system.run(safe("server.nick.load", refreshNickTags)));

// Lost the chat rank that allowed it: a nickname they picked themselves goes (one an admin gave stays).
onChatRanksChanged((player) => {
    const rec = store.data.nicks[player.id];
    if (!rec?.s || isAdmin(player) || canNickByRank(player)) return;
    clearNick(player);
    info(player, "Your nickname was removed - your chat rank no longer includes one.");
});

// ---------------------------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------------------------

export async function openNickMenu(player, back) {
    if (!canNick(player)) {
        err(player, refusal());
        return back?.();
    }
    const current = getNick(player);
    const res = await modal(player, {
        title: "Nickname",
        fields: [
            {
                key: "nick",
                type: "text",
                label: `Shown instead of your name in chat and above your head: ${NICK_MIN}-${NICK_MAX} letters, numbers or _`,
                placeholder: "SwiftFox42",
                value: current ?? "",
            },
            { key: "random", type: "toggle", label: "Give me a random one instead", value: false },
            current && { key: "reset", type: "toggle", label: "Remove my nickname", value: false },
        ],
    });
    if (!res) return back?.();
    if (res.reset || (!res.nick && current && !res.random)) {
        clearNick(player);
        ok(player, "Nickname removed.");
        return back?.();
    }
    const out = res.random || !res.nick ? setRandomNick(player) : setNick(player, res.nick);
    if (!out.ok) return err(player, out.error);
    ok(player, `Your nickname is now ${out.value}.`);
    return back?.();
}

async function openSettings(player, back) {
    const c = nickCfg();
    const ranks = listChatRanks();
    const res = await modal(player, {
        title: "Nickname Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Nicknames on (admins may always use /nick)", value: c.enabled },
            ...ranks.map((r) => ({ key: `r_${r.id}`, type: "toggle", label: `${rankDisplay(r)} may use /nick`, value: r.nick })),
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    saveCfg({ enabled: !!res.enabled });
    for (const r of ranks) {
        if (!!res[`r_${r.id}`] !== r.nick) updateChatRank(r.id, { nick: !!res[`r_${r.id}`] }, player);
    }
    for (const p of world.getAllPlayers()) retag(p);
    ok(player, "Nickname settings saved.");
    return back();
}

async function nickOther(player, target, back) {
    const res = await modal(player, {
        title: `Nickname: ${target.name}`,
        fields: [
            { key: "nick", type: "text", label: "Nickname (empty removes it)", value: getNick(target) ?? "" },
            { key: "random", type: "toggle", label: "Give them a random one instead", value: false },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    if (!target.isValid) return err(player, "That player left.");
    if (!res.nick && !res.random) {
        clearNick(target);
        ok(player, `${target.name}'s nickname removed.`);
        return back();
    }
    const out = res.random ? setRandomNick(target, player) : setNick(target, res.nick, player);
    if (!out.ok) return err(player, out.error);
    ok(player, `${target.name} is now known as ${out.value}.`);
    return back();
}

export function openNickAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const c = nickCfg();
    const again = () => openNickAdmin(player, back);
    const list = listNicks();
    return menu(player, {
        title: "Nicknames",
        body:
            `§7Status: ${c.enabled ? "§aon" : "§coff"}§7 · who: §f${whoMayNick()}\n` +
            `§7In use: §f${list.length}§7. Tap a nickname below to clear it (works while they are offline).\n` +
            "§7Which chat ranks may use /nick is set per rank here in Settings, or under Chat Ranks.",
        buttons: [
            { text: "Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
            { text: "Nick an online player", icon: "textures/items/name_tag", run: () => pickOnline(player, again) },
            ...list.map((r) => ({
                text: `§c- §f${r.nick}§r\n§8${r.name}`,
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    clearNick(r.id);
                    ok(player, `Cleared ${r.name}'s nickname.`);
                    return again();
                },
            })),
        ],
        back,
    });
}

function pickOnline(player, back) {
    return menu(player, {
        title: "Nick a Player",
        buttons: world.getAllPlayers().map((p) => ({ text: `${p.name}\n§8${getNick(p) ?? "no nickname"}`, run: () => nickOther(player, p, back) })),
        back,
    });
}

export const nickPlayerMenu = { text: "Nickname", icon: "textures/items/name_tag", group: "social", visible: canNick, open: openNickMenu };

command(
    {
        name: "nick",
        description: "Nickname: /nick for a random one, /nick <name>, /nick reset, /nick list (staff) (admins: add a player)",
        params: [
            { name: "name", type: "string", optional: true },
            { name: "target", type: "player", optional: true },
        ],
    },
    (ctx, name, targets) => {
        // A selector that matched nobody must not fall back to nicking the admin who typed it.
        if (targets !== undefined && targets.length !== 1) return ctx.fail(targets.length ? "Pick one player." : "That player is not online.");
        const me = ctx.player;
        const target = targets?.[0] ?? me;
        const self = target.id === me.id;
        if (!self && !isAdmin(me)) return ctx.fail("Only admins can nick other players.");
        const word = String(name ?? "")
            .trim()
            .toLowerCase();
        // Not a nickname: staff see who is behind each one (a nickname looks like any real name).
        if (word === LIST_WORD) return isStaff(me) ? info(me, nickListText()) : ctx.fail("Only staff can see who is behind a nickname.");
        if (RESET_WORDS.has(word)) {
            if (!clearNick(target)) return ctx.fail(self ? "You have no nickname." : `${target.name} has no nickname.`);
            return ok(me, self ? "Nickname removed." : `${target.name}'s nickname removed.`);
        }
        if (!canNick(me)) return ctx.fail(refusal());
        const out = !word || word === RANDOM_WORD ? setRandomNick(target, me) : setNick(target, name, me);
        if (!out.ok) return ctx.fail(out.error);
        return ok(me, self ? `Your nickname is now ${out.value}.` : `${target.name} is now ${out.value}.`);
    },
);

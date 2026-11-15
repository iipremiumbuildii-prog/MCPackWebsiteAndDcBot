// anticheat/chat.js - the CHAT checks (ANTICHEAT_CONTRACT.md): spam rate (short auto-mute), repeated
// messages, caps, links / advertising (allow list), mass mentions, command spam and invalid names.
// The pure text rules live in chat_rules.js, the freeze clock and the verdict hand-out in chat_clock.js.
//
// One message is checked ONCE, in one place: social/chat.js owns world.beforeEvents.chatSend and
// asks the guard registered here (setChatGuard) before it rebuilds the line, so each message gets a
// single verdict - drop it, send it in lower case, or let it through. The order is fixed:
//   mute -> spam rate -> repeats -> links -> mentions -> caps
// and the first check that blocks ends it (one message never stacks VL on several checks). Other
// listeners of the same line (discord/relay.js) read that verdict with chatVerdict().
// Pack commands (core/cmd.js) ask setCommandGate's gate for command spam; /team chat is chat by
// another road, so the mute and the links rule hold there too. /sc (staff chat) is never counted.
// Who is checked is core's rule (isChecked): never creative / spectator, the ac:bypass tag, or an
// admin while "Exempt admins" is on (unless they turned on "Test me"); exempt(p, "all") pauses
// every chat check (core's flag() refuses an exempt player).
//
// Time here is wall-clock (Date.now): chat limits are about how fast a person types, and a server
// lagging at 10 TPS must not make an honest player look twice as fast. A server FREEZE is different:
// everything typed during it arrives at once, so the rate checks rest for a moment after one.
import { CustomCommandSource, system, world } from "@minecraft/server";
import { setCommandGate } from "../core/cmd.js";
import { every, safe } from "../core/events.js";
import { requireAdmin } from "../core/perm.js";
import { modal, ok, PREFIX } from "../core/ui.js";
import { setChatGuard } from "../social/chat.js";
import { cleanChatText } from "../social/chat_format.js";
import { isVanished } from "../staff/config.js";
import { kickFor } from "../staff/punish.js";
import { clockTick, forgetVerdicts, inGrace, remember, resetClock } from "./chat_clock.js";
import { capsPercent, cleanHost, countMentions, findLink, nameProblem, repeatCounts, repeatKey } from "./chat_rules.js";
import { checkCfg, flag, isChecked, isExempt, registerCheck, setCheckCfg } from "./core.js";
import { tellStaff } from "./core_log.js";
import { kickByNameIsSafe } from "./core_punish.js";

export { chatVerdict } from "./chat_clock.js";

export const SPAM = "chat.spam";
export const REPEAT = "chat.repeat";
export const CAPS = "chat.caps";
export const LINKS = "chat.links";
export const MENTIONS = "chat.mentions";
export const COMMANDS = "chat.commands";
export const NAMES = "chat.names";

// Never counted as command spam: staff chat (only staff can run it and only staff read it).
// Builder / admin commands are skipped too (see checkCommand) - WorldEdit runs in quick bursts.
const NOT_COUNTED = new Set(["sc"]);
const NOTE_GAP_MS = 2000; // the same "why was my message not sent" note at most every 2 s
const MINUTE_MS = 60_000;
const LIST_CAP = 130; // longest time list kept: above every slider's largest limit (120 a minute)

export const DEFAULT_ALLOW = ["minecraft.net", "youtube.com", "youtu.be"];

// --- per-player state (memory only: a mute is short, and keyed by id it survives a rejoin) -----------

const state = new Map(); // player id -> { msgs, minute, spamAt/minAt/cmdAt + *Block, said, muteUntil, cmds, notes }

function stateOf(player) {
    let s = state.get(player.id);
    if (!s) {
        s = { msgs: [], minute: [], spamAt: -Infinity, spamBlock: false, minAt: -Infinity, minBlock: false, said: [], muteUntil: 0, cmds: [], cmdAt: -Infinity, cmdBlock: false, notes: {} };
        state.set(player.id, s);
    }
    return s;
}

/** Forget every counter, mute, verdict and the freeze clock (tests). */
export function resetChatState() {
    state.clear();
    resetClock();
}

const now = () => Date.now();

// Tell the sender why (deferred: the guard runs inside a read-only before-event / command callback).
function tell(player, s, kind, text) {
    const t = now();
    if (t - (s.notes[kind] ?? -Infinity) < NOTE_GAP_MS) return;
    s.notes[kind] = t;
    system.run(() => {
        if (player.isValid) player.sendMessage(`${PREFIX}${text}`);
    });
}

/** Seconds of chat mute left for this player (0 = not muted). */
export function muteLeft(player) {
    const s = state.get(player.id);
    return s && s.muteUntil > now() ? Math.ceil((s.muteUntil - now()) / 1000) : 0;
}

/** Lift a chat mute. */
export function unmute(player) {
    const s = state.get(player.id);
    if (s) s.muteUntil = 0;
}

// Seconds of mute this player still sits out (0 = none). Bypassed, exempted or the check turned off
// since: the mute ends.
function mutedFor(player, s, t) {
    if (!(s.muteUntil > t)) return 0;
    if (isChecked(player, SPAM) && !isExempt(player, "all")) return Math.ceil((s.muteUntil - t) / 1000);
    s.muteUntil = 0;
    return 0;
}

// Add `t` to a time-ordered list and drop what is older than `windowMs`; how many are left.
function count(list, t, windowMs) {
    let i = 0;
    while (i < list.length && t - list[i] >= windowMs) i++;
    if (i) list.splice(0, i);
    list.push(t);
    if (list.length > LIST_CAP) list.splice(0, list.length - LIST_CAP);
    return list.length;
}

// `n` over `max` inside a window: flag at most once per window (one alert and one VL step per burst,
// not one per message) and keep that verdict for the rest of the burst. Attempts that were refused
// still count, so hammering keeps being refused until the player slows down.
function burst(player, s, key, id, n, max, windowMs, t, weight, detail) {
    if (n <= max) return false;
    if (t - s[`${key}At`] >= windowMs) {
        s[`${key}At`] = t;
        s[`${key}Block`] = flag(player, id, detail, weight);
    }
    return s[`${key}Block`];
}

// --- the chat guard (social/chat.js calls it inside world.beforeEvents.chatSend) ----------------------

// Two windows: a burst (maxMessages in `window` seconds) and a steady stream (perMinute in 60 s) - a
// script sending one new line every second never trips the first. One flag per message at most.
function spamCheck(player, s, t) {
    if (!isChecked(player, SPAM) || inGrace(t)) return false;
    const c = checkCfg(SPAM);
    const fast = count(s.msgs, t, c.window * 1000);
    const steady = count(s.minute, t, MINUTE_MS);
    const [fastAt, minAt] = [s.spamAt, s.minAt];
    let block = burst(player, s, "spam", SPAM, fast, c.maxMessages, c.window * 1000, t, 2, `${fast} msgs in ${c.window}s`);
    if (!block && s.spamAt === fastAt && c.perMinute > 0) {
        block = burst(player, s, "min", SPAM, steady, c.perMinute, MINUTE_MS, t, 2, `${steady} msgs in 60s`);
    }
    if (!block) return false;
    const mute = Math.max(0, Math.round(c.muteSeconds));
    if ((s.spamAt !== fastAt || s.minAt !== minAt) && mute > 0) {
        s.muteUntil = t + mute * 1000; // flagged just now: one mute per burst
        tell(player, s, "spam", `§cSlow down! You are muted for ${mute} s for spamming.`);
    } else tell(player, s, "spam", "§cSlow down - that message was not sent.");
    return true;
}

function repeatCheck(player, s, t, text, targets) {
    if (!isChecked(player, REPEAT)) return false;
    // social/chat.js holds a vanished staff member's line until they send the SAME text again (its
    // "send it again within 15 s" confirm). That second copy is wanted - never a repeat.
    if (isVanished(player)) return false;
    const c = checkCfg(REPEAT);
    if (!repeatCounts(text, c.minLength)) return false;
    // A directed line is only "the same" to the same people: one invite to three friends is three lines.
    const to = Array.isArray(targets) ? targets.map((p) => p?.id ?? "").sort().join(",") : "";
    const key = `${to}|${repeatKey(text)}`;
    s.said = s.said.filter((x) => t - x.t < c.window * 1000);
    const copies = s.said.filter((x) => x.k === key).length;
    if (copies >= c.maxCopies && flag(player, REPEAT, `"${text.slice(0, 20)}" x${copies + 1}`)) {
        tell(player, s, "repeat", "§cYou already said that - say something new.");
        return true;
    }
    s.said.push({ k: key, t });
    if (s.said.length > 30) s.said.shift();
    return false;
}

/** The hosts players may post (chat.links `allow`). */
export function allowList() {
    const list = checkCfg(LINKS).allow;
    return Array.isArray(list) ? list.map(String) : [];
}

// `note` false: the caller (a command) shows its own refusal.
function linkCheck(player, s, text, note = true) {
    if (!isChecked(player, LINKS)) return false;
    const host = findLink(text, allowList(), checkCfg(LINKS).ips);
    if (!host || !flag(player, LINKS, host)) return false;
    if (note) tell(player, s, "links", "§cLinks and server addresses are not allowed in chat.");
    return true;
}

function mentionCheck(player, s, text) {
    if (!isChecked(player, MENTIONS)) return false;
    const c = checkCfg(MENTIONS);
    const others = world
        .getAllPlayers()
        .filter((p) => p.id !== player.id)
        .map((p) => p.name);
    if (others.length <= c.maxNames) return false; // not enough people online to flood
    const n = countMentions(text, others);
    if (n <= c.maxNames || !flag(player, MENTIONS, `${n} names`)) return false;
    tell(player, s, "mentions", "§cPlease do not name that many players in one message.");
    return true;
}

// Caps never drops a message: "block" sends it in lower case instead.
function capsCheck(player, s, text) {
    if (!isChecked(player, CAPS)) return undefined;
    const c = checkCfg(CAPS);
    const pct = capsPercent(text, c.minLetters);
    if (pct < c.maxPercent || !flag(player, CAPS, `${pct}% caps`)) return undefined;
    tell(player, s, "caps", "§7Easy on the caps - your message was sent in lower case.");
    return text.toLowerCase();
}

function judge(ev, player) {
    const text = cleanChatText(ev.message);
    if (!text) return undefined; // nothing but formatting codes: social/chat.js drops it anyway
    const s = stateOf(player);
    const t = now();
    const muted = mutedFor(player, s, t);
    if (muted) {
        tell(player, s, "mute", `§cYou are muted for spamming - ${muted} s left.`);
        return true;
    }
    if (spamCheck(player, s, t)) return true;
    if (repeatCheck(player, s, t, text, ev.targets)) return true;
    if (linkCheck(player, s, text)) return true;
    if (mentionCheck(player, s, text)) return true;
    // A directed line (targets) is delivered by the game as typed: it cannot be lowered, so caps
    // leaves it alone rather than flag something it cannot fix.
    return ev.targets ? undefined : capsCheck(player, s, text);
}

/**
 * The verdict for one chat line: true = drop it, a string = send this text instead, undefined = let
 * it through untouched. Read-only (never changes the world itself): safe inside the before-event.
 */
export function checkChat(ev) {
    const player = ev?.sender;
    if (!player?.isValid) return undefined;
    const verdict = judge(ev, player);
    remember(player, ev.message, verdict);
    return verdict;
}

// --- commands (core/cmd.js asks before a pack command runs; read-only context) -----------------------

// /team chat <text> (social/commands.js) is chat too: refused while muted, and links are refused.
function teamChatRefusal(player, text) {
    const s = stateOf(player);
    const muted = mutedFor(player, s, now());
    if (muted) return `You are muted for spamming - ${muted} s left.`;
    if (linkCheck(player, s, cleanChatText(text), false)) return "Links and server addresses are not allowed in chat.";
    return undefined;
}

/**
 * A refusal message when this command must not run now, else undefined. Only commands the player
 * typed count (origin Entity): a command block or an NPC button running a command "as" the player
 * is the server's own automation, never the player spamming.
 */
export function checkCommand(def, player, origin, args) {
    if (!player?.isValid || NOT_COUNTED.has(def?.name)) return undefined;
    if (origin && origin.sourceType !== CustomCommandSource.Entity) return undefined;
    if (def?.name === "team" && Array.isArray(args) && args[0] === "chat") {
        const refused = teamChatRefusal(player, String(args[1] ?? ""));
        if (refused) return refused;
    }
    if ((def?.permission ?? "any") !== "any") return undefined; // builder / admin: trusted, bursty
    if (!isChecked(player, COMMANDS)) return undefined;
    const t = now();
    if (inGrace(t)) return undefined; // typed during a freeze: they all land at once
    const c = checkCfg(COMMANDS);
    const s = stateOf(player);
    const n = count(s.cmds, t, c.window * 1000);
    const block = burst(player, s, "cmd", COMMANDS, n, c.maxCommands, c.window * 1000, t, 1, `${n} cmds in ${c.window}s`);
    return block ? "You are sending commands too fast - wait a few seconds." : undefined;
}

// --- invalid names (on join) -----------------------------------------------------------------------

/** What is wrong with this player's name ("" = nothing), with the check's current settings. */
export function nameIssue(player) {
    const c = checkCfg(NAMES);
    const others = c.dupes
        ? world
              .getAllPlayers()
              .filter((p) => p.id !== player.id)
              .map((p) => p.name)
        : [];
    return nameProblem(player.name, { maxLength: c.maxLength, strict: c.strict, others });
}

// A kick names its target (staff/punish.js runs `kick "<name>"` with the quotes dropped). A name with
// a quote, a backslash or a control character, or one that reads as another online player's name,
// could kick the wrong player or nobody - exactly the names this check flags. Those are only reported
// (core_punish.js kickByNameIsSafe, the same rule the opt-in kick / ban of every check follows).
const kickIsSafe = kickByNameIsSafe;

function onJoin(ev) {
    if (!ev.initialSpawn) return;
    const player = ev.player;
    if (!isChecked(player, NAMES)) return;
    const why = nameIssue(player);
    if (!why || !flag(player, NAMES, why)) return;
    // "block" for a name = not let in: a kick (never a ban), the reason on the kick screen.
    system.run(() => {
        if (!player.isValid) return;
        if (kickIsSafe(player)) kickFor(player, `Your name is not allowed here (${why}). Please change it and rejoin.`, "Anti-Cheat");
        else tellStaff(`§c[AC]§r ${player.name} §7was not kicked: a kick by that name could hit another player.`);
    });
}

function start() {
    setChatGuard(safe("ac.chat", checkChat));
    setCommandGate(safe("ac.commands", checkCommand));
    every(1, "ac.chat.clock", clockTick);
    world.afterEvents.playerSpawn.subscribe(safe("ac.names", onJoin));
    world.afterEvents.playerLeave.subscribe((ev) => {
        forgetVerdicts(ev.playerId);
        const s = state.get(ev.playerId);
        if (s && !(s.muteUntil > now())) state.delete(ev.playerId); // a muted player keeps the mute
    });
}

// --- registration ------------------------------------------------------------------------------------
// Thresholds: an honest player must sit clearly below every default; each one is explained.

registerCheck({
    id: SPAM,
    name: "Chat Spam",
    group: "chat",
    about: "Too many messages in a few seconds or in a minute: the rest are dropped and the sender is muted briefly.",
    // 7 lines inside 5 s is more than one finished message a second, five seconds running - quick
    // typists manage short replies about one a second at most. 31 lines in a minute is a new line every
    // 2 s for a whole minute: a busy chatter writes 10-15. A spam script sends many a second, or one a
    // second with a counter to dodge Repeats - the minute window is for that one.
    // Weight 2 and punishAt 10: one VL step per burst (see burst), so it takes several bursts.
    defaults: { on: false, action: "block", punishAt: 10, maxMessages: 6, window: 5, perMinute: 30, muteSeconds: 30 },
    settings: [
        { key: "maxMessages", label: "Messages allowed", type: "slider", min: 2, max: 20, step: 1 },
        { key: "window", label: "In this many seconds", type: "slider", min: 2, max: 30, step: 1 },
        { key: "perMinute", label: "Messages a minute (0 = off)", type: "slider", min: 0, max: 120, step: 5 },
        { key: "muteSeconds", label: "Mute seconds (0 = none)", type: "slider", min: 0, max: 300, step: 5 },
    ],
    init: start, // the chat guard, the command gate and the join check for every chat check
});

registerCheck({
    id: REPEAT,
    name: "Repeated Messages",
    group: "chat",
    about: "The same message again and again: the extra copies are not sent.",
    // 2 copies inside 30 s: saying something twice (nobody answered) is normal, a third time is not.
    // Only lines of 2+ words and 8+ letters count: "gg", "nice", "lmao", "nice one", "hahahaha" repeat
    // in conversation; ads and trade spam are longer. A private line counts per recipient.
    defaults: { on: false, action: "block", maxCopies: 2, window: 30, minLength: 8 },
    settings: [
        { key: "maxCopies", label: "Copies allowed", type: "slider", min: 1, max: 5, step: 1 },
        { key: "window", label: "In this many seconds", type: "slider", min: 5, max: 120, step: 5 },
        { key: "minLength", label: "Ignore shorter than (letters)", type: "slider", min: 1, max: 20, step: 1 },
    ],
});

registerCheck({
    id: CAPS,
    name: "Caps Lock",
    group: "chat",
    about: "Mostly capital letters: the message is sent in lower case instead (never dropped).",
    // 70% of 8+ cased letters: "GG WP everyone" passes, "STOP KILLING ME" is lowered. Short shouts
    // ("GG", "LOL", "OMG") never count.
    defaults: { on: false, action: "block", maxPercent: 70, minLetters: 8 },
    settings: [
        { key: "maxPercent", label: "Caps percent limit", type: "slider", min: 50, max: 100, step: 5 },
        { key: "minLetters", label: "Only from this many letters", type: "slider", min: 4, max: 30, step: 1 },
    ],
});

registerCheck({
    id: LINKS,
    name: "Links / Ads",
    group: "chat",
    about: "Web links and server addresses that are not on the Allow List are not sent.",
    // http(s)://, www., host.tld (word-like endings only with a path, a port or 3 parts), and dotted
    // IPv4, with "(dot)" / " .net" / full-width disguises undone. A false positive only stops one
    // message, so it blocks by default.
    defaults: { on: false, action: "block", ips: true, allow: DEFAULT_ALLOW.slice() },
    settings: [{ key: "ips", label: "Also IP addresses", type: "toggle" }],
    screens: [{ text: "§lAllow List§r\n§7links players may post", icon: "textures/ui/world_glyph_color_2x", open: (player, back) => editAllowList(player, back) }],
});

registerCheck({
    id: MENTIONS,
    name: "Mass Mentions",
    group: "chat",
    about: "Naming lots of online players in one message (a ping flood): the message is not sent.",
    // More than 8 different online names in one line. Bedrock chat has no mention ping, so greeting
    // five friends, a "gg" to a whole KOTH round or a team roster must stay well inside.
    defaults: { on: false, action: "block", maxNames: 8 },
    settings: [{ key: "maxNames", label: "Names allowed", type: "slider", min: 2, max: 20, step: 1 }],
});

registerCheck({
    id: COMMANDS,
    name: "Command Spam",
    group: "chat",
    about: "Too many of the pack's commands in a few seconds: refused until the player slows down.",
    // 9 commands inside 5 s. A typed command takes a second or two; repeating one with arrow-up
    // stays below this unless it is hammered. Builder/admin commands and /sc are never counted.
    defaults: { on: false, action: "block", maxCommands: 8, window: 5 },
    settings: [
        { key: "maxCommands", label: "Commands allowed", type: "slider", min: 3, max: 30, step: 1 },
        { key: "window", label: "In this many seconds", type: "slider", min: 2, max: 30, step: 1 },
    ],
});

registerCheck({
    id: NAMES,
    name: "Invalid Names",
    group: "chat",
    about: "On join: names with formatting codes, hidden or odd characters, too long or copying an online name.",
    // Xbox gamertags are at most 15 characters (a modern one adds a short "#1234" suffix), so 20 leaves
    // room. Alert only by default: a strange name is a reason to look, not proof. Block = a kick, and
    // never for a name a kick could confuse with another player (kickIsSafe).
    defaults: { action: "alert", maxLength: 20, strict: true, dupes: true },
    settings: [
        { key: "maxLength", label: "Longest name", type: "slider", min: 12, max: 40, step: 1 },
        { key: "strict", label: "Flag odd characters", type: "toggle" },
        { key: "dupes", label: "Flag copies of online names", type: "toggle" },
    ],
});

// --- the links allow list (an extra button on the Links / Ads screen: sliders cannot hold a list) ---

function saveAllow(list) {
    const clean = [...new Set(list.map(cleanHost).filter((h) => h.includes(".")))].slice(0, 50);
    setCheckCfg(LINKS, { allow: clean });
    return allowList();
}

export async function editAllowList(player, back) {
    const res = await modal(player, {
        title: "Links Allow List",
        fields: [
            {
                key: "list",
                type: "text",
                label: "§7Hosts players may post, comma separated. A host covers its subdomains too.",
                placeholder: "example.com, youtube.com",
                value: allowList().join(", "),
            },
        ],
        submit: "Save",
    });
    if (res && requireAdmin(player)) {
        const list = saveAllow(String(res.list).split(/[,\s]+/));
        ok(player, `Links allow list saved: ${list.join(", ") || "(empty - every link is blocked)"}`);
    }
    return back?.();
}

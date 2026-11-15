// discord/protocol.js - the script-event protocol between the SkyGen Discord Link pack (BDS only, it
// talks HTTP to the bot) and this pack. See DISCORD_CONTRACT.md. Pure functions only: nothing here
// touches the world, so every rule can be tested on its own.
//
//   link pack -> this pack:  system.sendScriptEvent("sg:discord", Command JSON)
//   this pack -> link pack:  system.sendScriptEvent("sglink:out", Event JSON)
// A message over 2000 characters travels as frames (frames.js); everything here sees whole messages.
//
// Every Command is checked field by field (type, length, range) before anything is applied. A message
// that is not JSON, or whose id is missing or malformed, is ignored outright. A command with a good id
// but a bad field is refused with a "failed" result, so the bot stops re-sending it.
import { asciiJson } from "./frames.js";

export const IN_EVENT = "sg:discord";
export const OUT_EVENT = "sglink:out";
export const MAX_IN = 32000; // a whole command (the link pack passes at most 30000 characters)
export const MAX_EVENT = 16000; // a whole event (the link pack drops a bigger one)
export const CODE_RE = /^[A-Z0-9]{6}$/;
export const CHAT_CAP = 256;
export const AUTHOR_CAP = 32;
export const REASON_CAP = 200;
export const ITEM_MAX = 6400; // the bot's own limit; past a full inventory it is dropped at the feet, kept
export const MONEY_MAX = 9e13; // = core/util.js MONEY_LIMIT
export const BAN_MAX_SECONDS = 100 * 365 * 86400;
export const BOT_BAN_MAX_SECONDS = 315_360_000; // 10 years: the longest ban the bot's events take
export const LORE_LINES = 20; // ItemStack.setLore: at most 20 lines of at most 50 characters
export const LORE_CHARS = 50;
// /generate redeem codes (GENERATE_CODES_SPEC.md): "SG-XXXX-XXXX", read case-insensitive, dashes optional
export const REDEEM_CODE_RE = /^[A-Z0-9]{6,24}$/; // the code with its dashes and spaces taken out
export const CODE_REWARDS_MAX = 20;
export const CODE_USES_MAX = 100;
export const CODE_MONEY_MAX = 1e9;
export const CODE_KEYS_MAX = 1000; // = crates/keys.js MAX_GIVE
export const CODE_NOTE_CAP = 100;

// The link pack's command id rule (it drops any other id before it gets here).
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const ITEM_RE = /^([a-z0-9_-]+:)?[a-z0-9_][a-z0-9_.-]*$/;
// A Minecraft name: no quotes (they end a command argument), no colour codes, no line breaks.
const NAME_RE = /^[^"\\§\n\r\t]{1,32}$/;
const CLASS_ID_RE = /^[a-z0-9_]{1,24}$/; // classes/data.js ids ("hollowborn")

/**
 * Text without colour codes, control characters or private-use glyphs, spaces squeezed, trimmed.
 * The glyphs are Bedrock font images (the device icons of core/platform.js, controller buttons):
 * Discord shows them as empty boxes, and one typed in Discord must not pass for an icon in game.
 */
export function plain(text) {
    return String(text ?? "")
        .replace(/§[\s\S]?/g, "")
        .replace(/\p{Co}/gu, "")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

/** Cut to `max` characters (whole characters, never half a surrogate pair). */
export function cap(text, max) {
    const chars = Array.from(String(text ?? ""));
    return chars.length <= max ? chars.join("") : `${chars.slice(0, Math.max(0, max - 3)).join("")}...`;
}

/** Text for Discord: plain, capped, and @everyone / @here / <@id> can never ping anyone. */
export function forDiscord(text, max = CHAT_CAP) {
    return cap(plain(text), max)
        .replace(/@(everyone|here)/gi, "@\u200b$1")
        .replace(/<@/g, "<@\u200b");
}

/** A typed link code -> "ABC123", or undefined when it cannot be one. */
export function normaliseCode(text) {
    const code = String(text ?? "")
        .toUpperCase()
        .replace(/[\s-]/g, "");
    return CODE_RE.test(code) ? code : undefined;
}

/** A typed redeem code -> its key ("SG7KQ2M9XD": capitals, no dashes or spaces), or undefined. */
export function redeemKey(text) {
    const key = String(text ?? "")
        .toUpperCase()
        .replace(/[\s-]/g, "");
    return REDEEM_CODE_RE.test(key) ? key : undefined;
}

/** A random RFC 4122 v4 id for an Event. */
export function newId() {
    const hex = (n) =>
        Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    const variant = (8 + Math.floor(Math.random() * 4)).toString(16);
    return `${hex(8)}-${hex(4)}-4${hex(3)}-${variant}${hex(3)}-${hex(12)}`;
}

// --- field checks: each returns the cleaned value, or throws a short reason --------------------------

class Bad extends Error {}

function str(v, field, { min = 1, max = 200, optional = false } = {}) {
    if (v === undefined || v === null || v === "") {
        if (optional) return undefined;
        throw new Bad(`${field} is missing`);
    }
    if (typeof v !== "string") throw new Bad(`${field} must be text`);
    if (v.length < min || v.length > max) throw new Bad(`${field} must be ${min}-${max} characters`);
    return v;
}

function int(v, field, lo, hi) {
    if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi) throw new Bad(`${field} must be a whole number from ${lo} to ${hi}`);
    return v;
}

function target(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Bad("target is missing");
    const playerId = str(v.playerId, "target.playerId", { max: 64, optional: true });
    const name = str(v.name, "target.name", { max: 32, optional: true });
    if (!playerId && !name) throw new Bad("target needs a playerId or a name");
    if (name !== undefined && !NAME_RE.test(name)) throw new Bad("target.name has characters a Minecraft name cannot have");
    return { ...(playerId ? { playerId } : {}), ...(name ? { name } : {}) };
}

function lore(v) {
    if (v === undefined || v === null || v === "") return undefined;
    const lines = typeof v === "string" ? v.split(/\n|\|/) : v;
    if (!Array.isArray(lines) || lines.length > LORE_LINES) throw new Bad(`lore must be at most ${LORE_LINES} lines`);
    return lines.map((l, i) => {
        if (typeof l !== "string") throw new Bad(`lore line ${i + 1} must be text`);
        return cap(l.replace(/[\r\n\t]/g, " "), LORE_CHARS);
    });
}

function itemId(v, field) {
    const item = str(v, field, { max: 80 }).toLowerCase();
    if (!ITEM_RE.test(item)) throw new Bad(`${field} is not an item id`);
    return item.includes(":") ? item : `minecraft:${item}`;
}

// One reward of a code.create; the game checks that the rank / package / crate / item / paid class
// exists. classunlock = a paid class's unlock on its own (the same as its class_<id> store package).
function codeReward(r, i) {
    const at = `rewards[${i}]`;
    if (!r || typeof r !== "object" || Array.isArray(r)) throw new Bad(`${at} is not a reward`);
    const name = (v, f) => plain(str(v, `${at}.${f}`, { max: 40 }));
    switch (r.kind) {
        case "money": {
            const a = r.amount;
            if (typeof a !== "number" || !Number.isFinite(a) || a < 1 || a > CODE_MONEY_MAX) {
                throw new Bad(`${at}.amount must be from 1 to ${CODE_MONEY_MAX}`);
            }
            return { kind: "money", amount: Math.floor(a) };
        }
        case "rank":
            return { kind: "rank", rank: name(r.rank, "rank") };
        case "item":
            return { kind: "item", item: itemId(r.item, `${at}.item`), amount: int(r.amount ?? 1, `${at}.amount`, 1, ITEM_MAX) };
        case "key":
            return { kind: "key", crate: name(r.crate, "crate"), amount: int(r.amount ?? 1, `${at}.amount`, 1, CODE_KEYS_MAX) };
        case "package":
            return { kind: "package", package: name(r.package, "package") };
        case "classunlock": {
            const id = str(r.class, `${at}.class`, { max: 40 }).trim().toLowerCase();
            if (!CLASS_ID_RE.test(id)) throw new Bad(`${at}.class is not a class id`);
            return { kind: "classunlock", class: id };
        }
        default:
            throw new Bad(`${at}.kind must be money, rank, item, key, package or classunlock`);
    }
}

function codeText(v) {
    const text = str(v, "code", { max: 32 }).toUpperCase();
    if (!redeemKey(text)) throw new Bad("code must be 6-24 letters and digits (dashes allowed)");
    return text.trim();
}

function reason(v, fallback) {
    const r = cap(plain(str(v, "reason", { max: 1000, optional: true }) ?? ""), REASON_CAP);
    return r || fallback;
}

// type -> (raw command) -> the type-specific fields, cleaned
const FIELDS = {
    "link.result": (c) => {
        if (typeof c.ok !== "boolean") throw new Bad("ok must be true or false");
        return {
            code: str(c.code, "code", { max: 16 }),
            playerId: str(c.playerId, "playerId", { max: 64 }),
            ok: c.ok,
            discordTag: cap(plain(str(c.discordTag, "discordTag", { max: 100, optional: true }) ?? ""), 40) || undefined,
            error: cap(plain(str(c.error, "error", { max: 500, optional: true }) ?? ""), REASON_CAP) || undefined,
        };
    },
    "give.item": (c) => {
        const item = str(c.item, "item", { max: 80 }).toLowerCase();
        if (!ITEM_RE.test(item)) throw new Bad("item is not an item id");
        const name = str(c.name, "name", { max: 100, optional: true });
        const lines = lore(c.lore);
        return {
            target: target(c.target),
            item: item.includes(":") ? item : `minecraft:${item}`,
            amount: int(c.amount ?? 1, "amount", 1, ITEM_MAX),
            ...(name ? { name: cap(name.replace(/[\r\n\t]/g, " "), 64) } : {}),
            ...(lines ? { lore: lines } : {}),
        };
    },
    "give.money": (c) => {
        const amount = c.amount;
        if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > MONEY_MAX) {
            throw new Bad("amount must be a number above 0");
        }
        const cents = Math.round(amount * 100) / 100;
        if (cents <= 0) throw new Bad("amount must be at least 0.01");
        return { target: target(c.target), amount: cents };
    },
    "give.rank": (c) => ({ target: target(c.target), rank: plain(str(c.rank, "rank", { max: 40 })) }),
    "give.package": (c) => ({ target: target(c.target), package: plain(str(c.package, "package", { max: 40 })) }),
    "mod.ban": (c) => ({
        target: target(c.target),
        seconds: int(c.seconds ?? 0, "seconds", 0, BAN_MAX_SECONDS),
        reason: reason(c.reason, "Banned from Discord"),
    }),
    "mod.unban": (c) => ({ target: target(c.target) }),
    "mod.kick": (c) => ({ target: target(c.target), reason: reason(c.reason, "Kicked from Discord") }),
    console: (c) => {
        const command = str(c.command, "command", { max: 500 }).trim().replace(/^\/+/, "");
        if (!command) throw new Bad("command is empty");
        if (/[\r\n]/.test(command)) throw new Bad("command must be one line");
        return { command };
    },
    chat: (c) => {
        const author = cap(plain(str(c.author, "author", { max: 100 })), AUTHOR_CAP);
        const text = cap(plain(str(c.text, "text", { max: 4000 })), CHAT_CAP);
        if (!author || !text) throw new Bad("author and text must have something to show");
        return { author, text };
    },
    unlink: (c) => ({ playerId: str(c.playerId, "playerId", { max: 64 }) }),
    "packages.list": () => ({}),
    "code.create": (c) => {
        if (!Array.isArray(c.rewards) || !c.rewards.length || c.rewards.length > CODE_REWARDS_MAX) {
            throw new Bad(`rewards must be a list of 1-${CODE_REWARDS_MAX} rewards`);
        }
        const exp = c.expiresAt;
        if (exp !== undefined && exp !== null && exp !== 0 && (typeof exp !== "number" || !Number.isFinite(exp) || exp < 0)) {
            throw new Bad("expiresAt must be a time in milliseconds");
        }
        const note = cap(plain(str(c.note, "note", { max: 1000, optional: true }) ?? ""), CODE_NOTE_CAP);
        const forPlayer = c.forPlayer === undefined || c.forPlayer === null ? undefined : target(c.forPlayer);
        return {
            code: codeText(c.code),
            rewards: c.rewards.map(codeReward),
            ...(forPlayer ? { forPlayer } : {}),
            uses: int(c.uses ?? 1, "uses", 1, CODE_USES_MAX),
            expiresAt: exp ? exp : 0, // 0 = never
            ...(note ? { note } : {}),
        };
    },
    "code.revoke": (c) => ({ code: codeText(c.code) }),
    // /invsee on Discord: answered with an "inv.data" event (invsee.js), then the cmd.result
    "inv.see": (c) => ({ target: target(c.target) }),
};

export const COMMAND_TYPES = Object.keys(FIELDS);

const count = (v) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);

/** The link pack's heartbeat: { version, ok, lastSyncMs (0 = never), dropped, queued, error? }. */
function hello(c) {
    const version = c.version === undefined ? "?" : cap(plain(String(c.version)), 24) || "?";
    const last = typeof c.lastSyncMs === "number" && Number.isFinite(c.lastSyncMs) && c.lastSyncMs > 0 ? c.lastSyncMs : undefined;
    const error = typeof c.error === "string" ? cap(plain(c.error), REASON_CAP) || undefined : undefined;
    return { type: "hello", version, ok: c.ok === true, lastSyncMs: last, dropped: count(c.dropped), queued: count(c.queued), error };
}

/**
 * One raw sg:discord message -> { cmd } (cleaned, safe to apply) or { error, id? }. `id` is set when
 * the message carried a good command id: the caller answers that one with a "failed" result.
 */
export function parseCommand(message) {
    if (typeof message !== "string" || !message || message.length > MAX_IN) return { error: "empty or too long" };
    let raw;
    try {
        raw = JSON.parse(message);
    } catch {
        return { error: "not JSON" };
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "not an object" };
    if (raw.type === "hello") return { cmd: hello(raw) };
    if (typeof raw.id !== "string" || !ID_RE.test(raw.id)) return { error: "no valid id" };
    const id = raw.id;
    const fields = typeof raw.type === "string" ? FIELDS[raw.type] : undefined;
    if (!fields) return { error: `unknown command type "${cap(String(raw.type), 24)}"`, id };
    try {
        const by = cap(plain(typeof raw.by === "string" ? raw.by : ""), 40) || "Discord";
        const at = typeof raw.at === "number" && Number.isFinite(raw.at) ? raw.at : undefined;
        return { cmd: { id, type: raw.type, by, at, ...fields(raw) } };
    } catch (e) {
        if (e instanceof Bad) return { error: e.message, id };
        throw e;
    }
}

/** An Event ready to send: { id, type, at, ...fields }. */
export function makeEvent(type, fields = {}, now = Date.now()) {
    return { id: newId(), type, at: now, ...fields };
}

/** The pure-ASCII JSON for one event, or undefined when it is over MAX_EVENT (the link pack would drop it). */
export function encodeEvent(event) {
    const json = asciiJson(event);
    return json.length <= MAX_EVENT ? json : undefined;
}

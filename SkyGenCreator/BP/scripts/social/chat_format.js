// social/chat_format.js - the pure half of chat tags (social/chat.js is the event half). No imports,
// no game objects: everything here takes plain values, so harness/tests/scenario.chat.test.mjs can
// call it directly.

// Player-typed chat follows the pack's rule for any text other players see (social/teams.js
// cleanText, used by team names and /team chat): formatting codes are stripped, not shown, and
// every run of whitespace - newlines included - becomes one space. A raw "§4[OWNER]" or a line
// break followed by a fake second speaker cannot be forged that way. Nor can a device icon: the
// glyph page they live on (core/platform.js, U+E500-E5FF) is dropped as well.
export const CHAT_MAX = 512;
const ch = (code) => String.fromCharCode(code);
const ICON_PAGE = new RegExp(`[${ch(0xe500)}-${ch(0xe5ff)}]`, "g");

export function cleanChatText(raw, max = CHAT_MAX) {
    return String(raw ?? "")
        .replace(/§./g, "")
        .replace(/§/g, "")
        .replace(ICON_PAGE, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max);
}

// parts = { before?, prefix?, name, team?, icon? } - exactly what the name tag shows (eco/ranks.js
// chatNameParts): `before` is the prestige tag, `prefix` the rank prefix (its own colours, usually
// ending in "§r "), `name` the player's name or "nickname§r", `team` the team NAME, `icon` the
// device glyph (core/platform.js), straight in front of the name.
//   "§7[Rookie]§r §8[§bVikings§8]§r §f<icon> §fSteve§7: §fhello"
export function formatChatLine(parts, text) {
    const p = parts ?? {};
    const before = spaced(p.before);
    const prefix = spaced(p.prefix);
    const team = p.team ? `§8[§b${p.team}§8]§r ` : "";
    const icon = p.icon ? `§f${p.icon} ` : "";
    return `${before}${prefix}${team}${icon}§f${p.name ?? "?"}§r§7: §f${text}`;
}

// The line used when the tags cannot be read (an error while building them): never lose the
// message just because the decoration failed.
export function plainChatLine(name, text) {
    return `§f${name}§r§7: §f${text}`;
}

function spaced(s) {
    const t = String(s ?? "");
    if (!t.replace(/§./g, "").trim()) return "";
    return /\s$/.test(t) ? t : `${t} `;
}

// Vanished staff are hidden from every list in the pack, and one chat line would give them away.
// The first message a vanished player sends is held and they are told why; the SAME text again
// within `windowTicks` is sent. pending: Map(playerId -> { text, tick }) owned by the caller.
// Returns "send" or "hold".
export const VANISH_CONFIRM_TICKS = 300; // 15 s

export function vanishCheck(pending, playerId, text, tick, windowTicks = VANISH_CONFIRM_TICKS) {
    const prev = pending.get(playerId);
    if (prev && prev.text === text && tick - prev.tick <= windowTicks) {
        pending.delete(playerId);
        return "send";
    }
    pending.set(playerId, { text, tick });
    return "hold";
}

export const VANISH_HOLD_NOTE =
    "§7You are vanished, so that message was §cnot§7 sent - it would show everyone you are here. " +
    "Send the same message again within 15 seconds to post it anyway, use §f/sc§7 for staff chat, " +
    "or §f/vanish§7 to reappear.";

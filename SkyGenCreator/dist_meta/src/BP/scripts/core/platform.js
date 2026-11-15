// core/platform.js - the device icon shown before a name in chat and under it in the name tag.
//
// The script API only says what KIND of device a player is on: ClientSystemInfo.platformType is
// Console, Desktop or Mobile (checked against the real 2.11.0-beta typings - no OS, brand or model
// field exists anywhere). So there are three icons, generic pixel drawings rather than any brand
// logo: a game controller, a monitor and a phone.
//
// The icons are custom font glyphs on page E5 of the resource pack (RP/font/glyph_E5.png: a 16x16
// grid of 16px cells, cells 00-02 used), so they render in chat and in name tags alike. Nothing else
// in the pack uses that page, and vanilla only uses E0 and E1. Discord cannot draw them:
// discord/protocol.js plain() drops the whole private use area from everything going out or in.
import { settings } from "./settings.js";

const ch = (code) => String.fromCharCode(code);

export const PLATFORM_ICONS = Object.freeze({
    Console: ch(0xe500), // game controller
    Desktop: ch(0xe501), // monitor
    Mobile: ch(0xe502), // phone
});

// Every character of the icon page (social/chat_format.js drops the same range from typed chat).
const ICON_PAGE = new RegExp(`[${ch(0xe500)}-${ch(0xe5ff)}]`, "g");

// The admin switch (Chat Ranks screen), on by default (core/settings.js DEFAULTS.platformIcons).
export function platformIconsOn() {
    return settings().platformIcons !== false;
}

// The glyph for this player's device, "" when it cannot be read (a player who already left).
export function platformIcon(player) {
    try {
        return PLATFORM_ICONS[player?.clientSystemInfo?.platformType] ?? "";
    } catch {
        return "";
    }
}

// What chat and the name tag show: the glyph, or "" while the admin switch is off.
export function shownPlatformIcon(player) {
    return platformIconsOn() ? platformIcon(player) : "";
}

export function stripPlatformIcons(text) {
    return String(text ?? "").replace(ICON_PAGE, "");
}

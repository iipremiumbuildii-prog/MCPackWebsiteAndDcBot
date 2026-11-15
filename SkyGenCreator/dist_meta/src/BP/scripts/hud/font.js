// How wide a line is on screen. The scoreboard panel (RP/ui/hud_screen.json) has no fixed width:
// it is as wide as its widest line, and every line uses the same font scale, so comparing lines in
// font pixels says which one sets the panel's width. Pure, no imports.

// Advance widths of the game's UI font, read from Mojangles.ttf in the game install (data/fonts).
// Every character not listed is 6px, as are all digits and capitals except "I".
const NARROW = { " ": 5, "!": 2, '"': 4, "'": 3, "(": 5, ")": 5, "*": 5, ",": 2, ".": 2, ":": 2, ";": 2, "<": 5, ">": 5, "@": 7, I: 4, "[": 4, "]": 4, "`": 3, i: 2, l: 4, t: 4, "{": 5, "|": 2, "}": 5, "~": 7 };

// Width in font pixels. Colour codes take no room. Bold (§l, until §r or the next colour code)
// counts 1px more for every character, spaces included, so a bold line is never under-measured.
export function textPx(text) {
    const chars = [...String(text ?? "")];
    let px = 0;
    let bold = false;
    for (let i = 0; i < chars.length; i++) {
        if (chars[i] === "§" && i + 1 < chars.length) {
            const code = chars[++i].toLowerCase();
            if (code === "l") bold = true;
            else if (code === "r" || /^[0-9a-f]$/.test(code)) bold = false;
            continue;
        }
        px += (NARROW[chars[i]] ?? 6) + (bold ? 1 : 0);
    }
    return px;
}

// casino/look.js - picks the casino GUI a form is drawn with. RP/ui/server_form.json reads the
// invisible marker at the start of the title and swaps the plain button list for that layout;
// without the resource pack the same form still works as a normal list. The marker is stripped
// from what the player sees by the UI, and the codes are invisible anyway.
//
// grid5 / grid4 / grid3  = buttons as square tiles, 5 / 4 / 3 per row (mines board, tower floor,
//                          chip picker, dice faces...). Keep tile labels to a few characters.
// table                  = a big felt "table" panel showing the body (cards, reels, dice), with
//                          the buttons as a row of wide action buttons under it.
// grid9                  = a chest grid: small icon-only slots, 9 per row (27 buttons = 3 rows),
//                          under the body; a label shows (tiny) only when the text is not empty.
// The codes must survive core/ui.js darkText(), which every title goes through: it swaps §0 §1 §4
// §5 §8, so grid5 / grid4 use §6 / §7. RP/ui/server_form.json matches these exact strings.
export const LAYOUTS = Object.freeze({
    grid5: "§c§g§6§r",
    grid4: "§c§g§7§r",
    grid3: "§c§g§3§r",
    table: "§c§t§b§r",
    grid9: "§c§g§9§r",
});

export function casinoTitle(layout, text) {
    const mark = LAYOUTS[layout];
    if (!mark) throw new Error(`casino/look.js: unknown layout "${layout}"`);
    return mark + text;
}

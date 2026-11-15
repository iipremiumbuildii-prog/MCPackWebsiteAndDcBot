// classes/gear_pieces.js - reading a class's `gear` ladder (data.js, CLASSES_CONTRACT.md "gear").
// Pure: no world access and no imports, so abilities.js and items.js can use it (their tests stub
// ./data.js and ./state.js, never this file).
//   gear: [{ at: "act1" | "act2" | "act3" | "level:<n>", items: ["sg:id" | { id, kind?: "weapon" | "armor", spell? }] }]
// An item given as a plain id is armour when the id ends in _helm, _helmet, _chestplate, _leggings or
// _boots (that suffix also names the slot it is worn in); anything else is a weapon.
// A weapon may carry its own spell, { id, name, cooldown, desc, steps, linger?, fx } shaped like an
// active ability: a plain use with it casts that spell, with its own cooldown, instead of active #1
// (abilities.js; Cinderscribe's Runeflame Staff and Staff of the Unburnt) - for a member only once
// their class has reached the item's rung. A spell on armour, or one without an id or steps, is ignored.

const SUFFIX_SLOT = [
    { re: /_(helm|helmet)$/, slot: "Head" },
    { re: /_chestplate$/, slot: "Chest" },
    { re: /_leggings$/, slot: "Legs" },
    { re: /_boots$/, slot: "Feet" },
];
// "act1" is done when its last quest unlocks "ability2", "act2" -> "weapon", "act3" -> "title".
const ACT_UNLOCK = { act1: "ability2", act2: "weapon", act3: "title" };

/** The EquipmentSlot name ("Head" ...) an armour id is worn in, or undefined. */
export function armorSlot(id) {
    return SUFFIX_SLOT.find((s) => s.re.test(String(id)))?.slot;
}

function spellOf(it) {
    const s = typeof it === "object" ? it?.spell : undefined;
    return s && typeof s === "object" && typeof s.id === "string" && s.id && Array.isArray(s.steps) && s.steps.length ? s : undefined;
}

/** Every piece of class `c`'s gear: [{ id, kind: "weapon" | "armor", at, spell? }], in ladder order. */
export function gearPieces(c) {
    const out = [];
    for (const rung of Array.isArray(c?.gear) ? c.gear : []) {
        for (const it of rung?.items ?? []) {
            const id = typeof it === "string" ? it : it?.id;
            if (!id) continue;
            const kind = typeof it === "object" && (it.kind === "weapon" || it.kind === "armor") ? it.kind : armorSlot(id) ? "armor" : "weapon";
            const spell = kind === "weapon" ? spellOf(it) : undefined; // armour never casts
            out.push(spell ? { id, kind, at: rung.at, spell } : { id, kind, at: rung.at });
        }
    }
    return out;
}

/** The piece `typeId` is in class `c`'s gear when it is a weapon with its own spell ({ id, kind, at, spell }), else undefined. */
export function gearSpellPiece(c, typeId) {
    if (!typeId) return undefined;
    return gearPieces(c).find((p) => p.id === typeId && p.spell);
}

/** The spell a plain use of `typeId` casts when it is a weapon of class `c`'s gear with its own spell, else undefined. */
export function gearSpellOf(c, typeId) {
    return gearSpellPiece(c, typeId)?.spell;
}

/** The pieces of class `c`'s gear that have their own spell: [{ id, kind, at, spell }], in ladder order. */
export function gearSpells(c) {
    return gearPieces(c).filter((p) => p.spell);
}

const RUNG_TEXT = { act1: "after Act I", act2: "after Act II", act3: "after Act III" };

/** "act2" -> "after Act II", "level:15" -> "from level 15". */
export function rungText(at) {
    const m = /^level:(\d+)$/.exec(String(at));
    return RUNG_TEXT[at] ?? (m ? `from level ${m[1]}` : String(at));
}

/** A locked staff spell's notice: "level:30" -> "at class level 30", "act2" -> "after Act II". */
export function unlockText(at) {
    const m = /^level:(\d+)$/.exec(String(at));
    return m ? `at class level ${m[1]}` : rungText(at);
}

/**
 * One line per staff spell of class `c` (the class page, My Class):
 * "Runeflame Staff - Runeflame Circle: <desc> (25s cooldown, from level 15)". Given a class state
 * `st` ({ unlocked, level }), a rung it has reached is not noted.
 */
export function gearSpellLines(c, st = undefined) {
    return gearSpells(c).map(({ id, at, spell }) => {
        const notes = [`${spell.cooldown ?? "?"}s cooldown`, !(st && rungReached(at, st)) && rungText(at)].filter(Boolean);
        return `§e${pieceName(id)} - ${spell.name ?? spell.id}§7: ${spell.desc ?? ""} (${notes.join(", ")})`;
    });
}

/** The "Staff spells" part of the class page (shrines.js) and My Class (menu.js); "" for a class without any. */
export function staffSpellsText(c, st = undefined) {
    const lines = gearSpellLines(c, st);
    return lines.length ? `§6Staff spells:§r §7(sneak + use: the 2nd ability)\n${lines.join("\n")}` : "";
}

/** Has a class state ({ unlocked, level }) reached ladder rung `at`? Unknown rungs never are. */
export function rungReached(at, st) {
    if (!st) return false;
    const unlock = ACT_UNLOCK[at];
    if (unlock) return !!st.unlocked?.[unlock];
    const m = /^level:(\d+)$/.exec(String(at));
    return !!m && st.level >= Number(m[1]);
}

/** Is `typeId` a weapon in class `c`'s gear? */
export function isGearWeapon(c, typeId) {
    return !!typeId && gearPieces(c).some((p) => p.id === typeId && p.kind === "weapon");
}

// Pieces whose ids don't read as their names (the same names as the items' minecraft:display_name).
const PIECE_NAMES = {
    "sg:crusader_warhammer": "Brannoch's Warhammer",
    "sg:km_staff": "Ember Staff",
    "sg:km_staff2": "Runeflame Staff",
    "sg:km_staff3": "Staff of the Unburnt",
    "sg:sorc_blade": "Echoless",
    "sg:sorc_bow": "Ashstring",
    "sg:sorc_scythe": "Sevenfold Echo",
    "sg:sorc_staff": "The Vesper Lamp",
    "sg:sorc_axe": "Skyshear",
};

/** "sg:crusader_chestplate" -> "Crusader Chestplate"; "sg:km_staff2" -> "Runeflame Staff". */
export function pieceName(id) {
    if (PIECE_NAMES[id]) return PIECE_NAMES[id];
    return String(id)
        .replace(/^[a-z0-9_]+:/, "")
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
}

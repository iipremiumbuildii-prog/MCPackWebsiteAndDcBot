// Building blocks for the Scoreboard Creator: the colour palette, separator styles, the stat-line
// builder and ready-made layouts. Data only (the stats themselves are in catalog.js).
import { BY_KEY, entryValue } from "./catalog.js";
import { COND } from "./render.js";

export const COLORS = [
    { name: "Gold", code: "§6" },
    { name: "Yellow", code: "§e" },
    { name: "White", code: "§f" },
    { name: "Gray", code: "§7" },
    { name: "Dark Gray", code: "§8" },
    { name: "Aqua", code: "§b" },
    { name: "Dark Aqua", code: "§3" },
    { name: "Green", code: "§a" },
    { name: "Dark Green", code: "§2" },
    { name: "Red", code: "§c" },
    { name: "Dark Red", code: "§4" },
    { name: "Pink", code: "§d" },
    { name: "Purple", code: "§5" },
    { name: "Blue", code: "§9" },
];

export function colorIndex(code) {
    const i = COLORS.findIndex((c) => c.code === code);
    return i < 0 ? 0 : i;
}

// ASCII only: box-drawing and other symbols render as empty boxes on some devices.
export const SEPARATORS = [
    { name: "Dashes  ------", unit: "-" },
    { name: "Equals  ======", unit: "=" },
    { name: "Underscores  ______", unit: "_" },
    { name: "Tildes  ~~~~~~", unit: "~" },
    { name: "Stars  ******", unit: "*" },
    { name: "Spaced dots  . . . . .", unit: ". " },
];

// The board's separators: 13 dashes, 78px in the game font (hud/font.js). The panel is as wide as
// its widest line, and the default header "Premium Skygen" is 79px, so a separator this long never
// sets the width - a stat line does. (The old 20-dash one, 120px, made every board that wide.)
export const BOARD_SEPARATOR = 13;

// `length` is the visible width in characters.
export function separator(length = 20, color = "§7", unit = "-") {
    const n = Math.max(1, Math.floor(length));
    return color + unit.repeat(Math.ceil(n / unit.length)).slice(0, n).trimEnd();
}

// Old stat ids used by earlier presets and tests, mapped onto catalogue keys.
const ALIASES = { coords: "xyz" };

// Put §l after every colour code so bold survives the colour changes inside the line.
export function boldify(text) {
    return text.replace(/(§[0-9a-fA-F])/g, "$1§l");
}

// One scoreboard line from up to three catalogue stats:
//   statLine(["kills", "deaths"], "§6", "§f") -> "§6Kills: §f{kills} §6Deaths: §f{deaths}"
// options: label (replaces the first stat's label), bold, cond ("only show when it has a value").
// A stat made of parts (K / D / KD) goes in as "§6K §f{killsshort} §6D §f{deathsshort} ...": the
// same colours, bold and {?} as any other line, just without "Label: ".
/**
 * @param {string[]} keys
 * @param {string} L
 * @param {string} V
 * @param {{ label?: string, bold?: boolean, cond?: boolean }} [options]
 */
export function statLine(keys, L, V, { label = "", bold = false, cond = false } = {}) {
    const parts = keys
        .map((k) => BY_KEY.get(ALIASES[k] ?? k))
        .filter(Boolean)
        .map((e, i) => {
            const first = i === 0 && label ? label : undefined;
            if (e.parts) return e.parts.map(([name, key], j) => `${L}${j === 0 && first ? first : name} ${V}{${key}}`).join(" ");
            return `${L}${first ?? e.label}: ${V}${entryValue(e)}`;
        });
    let text = parts.join(" ");
    if (bold) text = boldify(text);
    return (cond ? COND : "") + text;
}

// Kept for older callers: the same line without options.
export function statText(ids, L, V) {
    return statLine(ids, L, V);
}

// "§6Coins: §f{score:coins}" - a line showing a player's score on any objective.
export function scoreLine(objectiveId, label, L, V, { bold = false, cond = false } = {}) {
    let text = `${L}${label}: ${V}{score:${objectiveId}}`;
    if (bold) text = boldify(text);
    return (cond ? COND : "") + text;
}

const SEP = () => separator(BOARD_SEPARATOR);

// Each preset builds its lines from the admin's chosen label (L) and value (V) colours. Every
// line is meant to stay within ~28 visible characters with realistic values, so none of them
// reaches the edge of a phone screen. Like the default board they are tall and thin: one stat per
// line (the K / D / KD line counts as one) and separators no wider than BOARD_SEPARATOR dashes
// (Explorer's 20-character dotted one is 65px). Compact is the exception on purpose: 4 lines.
export const PRESETS = [
    {
        name: "Classic",
        about: "Player, combat and gens",
        build: (L, V) => [
            "{server}",
            SEP(),
            statLine(["player"], L, V),
            statLine(["rank"], L, V),
            statLine(["money"], L, V),
            statLine(["playtime"], L, V),
            statLine(["kdshort"], L, V),
            statLine(["mined"], L, V),
            statLine(["gens"], L, V),
            SEP(),
            statLine(["online"], L, V),
        ],
    },
    {
        name: "Owner Layout",
        about: "IG, rank, cash, bank, KD",
        build: (L, V) => [
            "{server}",
            SEP(),
            statLine(["player"], L, V),
            statLine(["rank"], L, V),
            statLine(["money"], L, V),
            statLine(["bank"], L, V),
            statLine(["playtime"], L, V),
            statLine(["kdshort"], L, V),
            SEP(),
            statLine(["online"], L, V),
        ],
    },
    {
        name: "Compact",
        about: "4 lines, no separators",
        build: (L, V) => ["{server}", statLine(["money"], L, V), statLine(["rank"], L, V), statLine(["kills", "deaths"], L, V)],
    },
    {
        name: "PvP",
        about: "Kills, KD and streak",
        build: (L, V) => [
            "{server}",
            SEP(),
            statLine(["player"], L, V),
            statLine(["kdshort"], L, V),
            statLine(["streak"], L, V),
            statLine(["beststreak"], L, V, { label: "Best Streak" }),
            statLine(["combat"], L, V, { cond: true }),
            statLine(["bounty"], L, V, { cond: true }),
            statLine(["money"], L, V),
            SEP(),
            statLine(["online"], L, V),
        ],
    },
    {
        name: "Miner",
        about: "Economy and gens focus",
        build: (L, V) => [
            "{server}",
            SEP(),
            statLine(["money"], L, V),
            statLine(["rank"], L, V),
            statLine(["multiplier"], L, V),
            statLine(["mined"], L, V),
            statLine(["sold"], L, V),
            statLine(["gens"], L, V),
            SEP(),
            statLine(["playtime"], L, V),
        ],
    },
    {
        name: "Economy",
        about: "Money, boosts, richest",
        build: (L, V) => [
            "{server}",
            separator(BOARD_SEPARATOR, "§7", "="),
            statLine(["money"], L, V),
            statLine(["bank"], L, V),
            statLine(["networth"], L, V),
            statLine(["multiplier"], L, V),
            statLine(["boostertime"], L, V, { cond: true }),
            statLine(["daily"], L, V),
            statLine(["nextrankcost"], L, V, { cond: true }),
            separator(BOARD_SEPARATOR, "§7", "="),
            statLine(["richest"], L, V),
        ],
    },
    {
        name: "Explorer",
        about: "Position, zone and time",
        build: (L, V) => [
            "{server}",
            separator(20, "§7", ". "),
            statLine(["dimension"], L, V),
            statLine(["xyz"], L, V),
            statLine(["facing"], L, V),
            statLine(["zone"], L, V, { cond: true }),
            statLine(["clock"], L, V),
            statLine(["day"], L, V),
            separator(20, "§7", ". "),
            statLine(["online"], L, V),
        ],
    },
    {
        name: "Teams",
        about: "Team, tag, who's online",
        build: (L, V) => [
            "{server}",
            SEP(),
            statLine(["player"], L, V),
            statLine(["team"], L, V),
            statLine(["teamtag"], L, V, { cond: true }),
            statLine(["teamonline"], L, V, { label: "Mates Online" }),
            statLine(["kills"], L, V),
            SEP(),
            statLine(["online"], L, V),
        ],
    },
    {
        name: "Minimal",
        about: "Balance only",
        build: (L, V) => [statLine(["money"], L, V)],
    },
];

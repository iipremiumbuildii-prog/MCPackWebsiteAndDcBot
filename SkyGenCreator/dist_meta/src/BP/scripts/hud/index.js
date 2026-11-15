import { command } from "../core/cmd.js";
import { registerModule } from "../core/modules.js";
import { DEFAULTS, settings, setSetting } from "../core/settings.js";
import { flow } from "../core/ui.js";
import { initHud, setRenderer, suspendHud } from "./hud.js";
import { alwaysShown, COND, parseLine, renderBoard, stripCodes } from "./render.js";
import { textPx } from "./font.js";
import { statLine } from "./presets.js";
import { fillKd, KD_WIDEST } from "./values.js";
import { initSidebar } from "./sidebar.js";
import { openHudAdmin } from "./admin.js";
import { openStatsAndTop } from "./stats.js";

// Other modules (e.g. WorldEdit progress) borrow the action bar through this.
export { suspendHud };

// hud.js cannot import the renderer itself (see the note above setRenderer there). Handing it over
// at import time is still early execution, which is fine: nothing is rendered before init().
setRenderer(renderBoard);

// Once per world: a server still called the old default "SKYGEN" is renamed to the new default,
// "Premium Skygen" (the scoreboard's first line). A name an admin chose is never touched.
const OLD_DEFAULT_NAME = "§l§bSKY§fGEN";
export function renameDefaultServerOnce() {
    const s = settings();
    if (s.serverRenamedOnce === true) return false;
    const changed = s.serverName === OLD_DEFAULT_NAME;
    if (changed) setSetting("serverName", DEFAULTS.serverName);
    setSetting("serverRenamedOnce", true);
    return changed;
}

// Once per world: the owner wants the number of players online on the board but not their names
// (the old default listed them under the Online line with {onlinelist}). Every {onlinelist} /
// {onlinelist:N} comes off the board: "Online: {online}{onlinelist}" becomes "Online: {online}".
// A line that only had the names gets the count in their place ("Players: {onlinelist}" ->
// "Players: {online}"), unless the board already shows the count and the line has nothing else
// on it - then the line goes. Nothing is added, so the board only gets shorter (no name rows)
// and never wider. The placeholder stays in the Scoreboard Creator, and an admin who adds it
// back keeps it. (This replaces the older upgrade that added the names, so it never runs again.)
const ONLINE_NAMES = /\{onlinelist(?::[^{}]*)?\}/g;

function withoutNames(lines) {
    let counted = lines.some((l) => l.includes("{online}"));
    const out = [];
    for (const raw of lines) {
        if (!raw.match(ONLINE_NAMES)) {
            out.push(raw);
            continue;
        }
        const bare = raw.replace(ONLINE_NAMES, "").trimEnd();
        const rest = parseLine(bare);
        if (bare.includes("{online}")) out.push(bare);
        else if (counted && !rest.keys.length && !stripCodes(rest.text).trim()) continue; // names only
        else {
            let first = true;
            out.push(raw.replace(ONLINE_NAMES, () => (first ? ((first = false), "{online}") : "")).trimEnd());
            counted = true;
        }
    }
    return out;
}

export function removeOnlineNamesOnce() {
    const s = settings();
    if (s.hudOnlineNamesRemoved === true) return false;
    const changed = s.hudLines.some((l) => l.match(ONLINE_NAMES));
    if (changed) setSetting("hudLines", withoutNames(s.hudLines));
    setSetting("hudOnlineNamesRemoved", true);
    return changed;
}

// Once per world: the owner asked for a quest counter on the board. It goes under the Mined/Gens
// line when there is one, otherwise above the Online line, otherwise at the end. A board that
// already shows {quests} is left alone, and so is any later edit (removing it sticks).
export const QUEST_LINE = "{?}§6Quests: §f{quests}";
export function addQuestLineOnce() {
    const s = settings();
    if (s.hudQuestLineAdded === true) return false;
    let changed = false;
    if (!s.hudLines.some((l) => l.includes("{quests}"))) {
        const lines = [...s.hudLines];
        const mined = lines.findIndex((l) => l.includes("{mined}") || l.includes("{gens}"));
        const online = lines.findIndex((l) => l.includes("{online}"));
        if (mined >= 0) lines.splice(mined + 1, 0, QUEST_LINE);
        else if (online >= 0) lines.splice(online, 0, QUEST_LINE);
        else lines.push(QUEST_LINE);
        setSetting("hudLines", lines);
        changed = true;
    }
    setSetting("hudQuestLineAdded", true);
    return changed;
}

// Once per world: the owner asked for kills, deaths and KD on one line without the board getting
// bigger. A board that still has all three default-style lines ("Kills: {kills}", "Deaths: {deaths}",
// "KD: {kdr}" - any colours, bold, {?}, any order, as the old default and the Classic / Owner Layout
// presets wrote them) gets one "K {killsshort} D {deathsshort} KD {kdshort}" line where the first
// of them was, each part keeping its old line's colours and bold. It is {?} only when all of them
// were. Every other line stays. Left alone: a board without all three, one that already has the
// new line, and one whose always-shown lines are narrower than the K/D line can get (it would
// widen the panel). Any later edit is left alone too.
export const KD_LINE = statLine(["kdshort"], "§6", "§f"); // the default board's line
const KD_NEW = /\{(killsshort|deathsshort|kdshort)\}/;
const KD_OLD = [
    { word: "Kills", from: "{kills}", short: "K", to: "{killsshort}" },
    { word: "Deaths", from: "{deaths}", short: "D", to: "{deathsshort}" },
    { word: "KD", from: "{kdr}", short: "KD", to: "{kdshort}" },
];

// "§c§lKills: §a§l{kills}" -> "§c§lK §a§l{killsshort}" (colour codes may sit inside the word).
function shortPart(text, { word, from, short, to }) {
    const label = new RegExp(`${[...word].join("(?:§.)*")}(?:§.)*:`);
    return text.replace(label, short).replace(from, to).trim();
}

// The board with its three lines merged into one, or undefined to leave it as it is.
function mergedKdBoard(lines) {
    if (lines.some((l) => KD_NEW.test(l))) return undefined;
    const parsed = lines.map(parseLine);
    const plain = parsed.map((p) => stripCodes(p.text).trim());
    const found = KD_OLD.map(({ word, from }) => plain.flatMap((t, i) => (t === `${word}: ${from}` ? [i] : [])));
    if (found.some((at) => !at.length)) return undefined;
    const gone = new Set(found.flat());
    const cond = [...gone].every((i) => parsed[i].cond);
    const line = (cond ? COND : "") + KD_OLD.map((part, n) => shortPart(parsed[found[n][0]].text, part)).join(" ");
    const floor = Math.max(0, ...lines.filter((_, i) => !gone.has(i)).map((l) => textPx(alwaysShown(l) ?? "")));
    if (textPx(fillKd(parseLine(line).text, KD_WIDEST)) > floor) return undefined;
    const first = Math.min(...gone);
    return lines.flatMap((l, i) => (i === first ? [line] : gone.has(i) ? [] : [l]));
}

export function mergeKdLinesOnce() {
    const s = settings();
    if (s.hudKdLineMerged === true) return false;
    const lines = mergedKdBoard(s.hudLines);
    if (lines) setSetting("hudLines", lines);
    setSetting("hudKdLineMerged", true);
    return lines !== undefined;
}

// Once per world: the owner asked for boss kills on the board without it getting bigger. They go on
// the Quests line: a board whose Quests line is still the default QUEST_LINE gets BOSS_LINE in its
// place (slimBoardOnce below then splits it again on a default board, now that the owner wants the
// board thinner). BOSS_WIDEST is the widest that line gets - 119px, under the old 120px separator:
// "5/5" quests (the default 3 daily + 2 weekly; any count up to 9/9 is as wide) with up to 9,999
// boss kills. Left alone: a board that already shows {bosskills}, one without the default Quests
// line (custom), and one whose always-shown lines are narrower than that (it would widen the panel).
export const BOSS_LINE = "{?}§6Quests: §f{quests} §6Boss: §f{bosskills}";
export const BOSS_WIDEST = Object.freeze({ quests: "5/5", bosskills: "9999" });

export function bossLinePx(line) {
    return textPx(parseLine(line).text.replace(/\{(quests|bosskills)\}/g, (all, key) => BOSS_WIDEST[key]));
}

export function addBossKillsOnce() {
    const s = settings();
    if (s.hudBossKillsAdded === true) return false;
    const lines = s.hudLines;
    const at = lines.indexOf(QUEST_LINE);
    let changed = false;
    if (at >= 0 && !lines.some((l) => l.includes("{bosskills}"))) {
        const floor = Math.max(0, ...lines.filter((_, i) => i !== at).map((l) => textPx(alwaysShown(l) ?? "")));
        if (bossLinePx(BOSS_LINE) <= floor) {
            setSetting("hudLines", lines.map((l, i) => (i === at ? BOSS_LINE : l)));
            changed = true;
        }
    }
    setSetting("hudBossKillsAdded", true);
    return changed;
}

// Once per world: the owner asked for a longer, thinner board. A board still in the previous
// default layout becomes the new default (core/settings.js): Mined / Gens and Quests / Boss split
// into one stat per line, and both separators cut from 20 dashes (120px - they set the panel's
// width) to 13 (78px, under the header). Two lines taller; at everyday values the widest line is
// then a stat line (e.g. "IG: <name>"). A board recoloured with Header & Colours still counts as the
// default and keeps its colours. Any other board is left alone, and so is any later edit.
export const BOSS_KILLS_LINE = "§6Boss Kills: §f{bosskills}";
export const PREVIOUS_DEFAULT = Object.freeze([
    "{server}",
    "§7--------------------",
    "§6IG: §f{player}",
    "§6Rank: §f{rank}",
    "§6Cash: §f{currency}{money}",
    "§6Played: §f{playtime}",
    "§6K §f{killsshort} §6D §f{deathsshort} §6KD §f{kdshort}",
    "§6Mined: §f{mined} §6Gens: §f{gens}",
    BOSS_LINE,
    "§7--------------------",
    "§6Online: §f{online}",
]);

// The default board (written in §6 labels and §f values) in other colours, the way Header &
// Colours recolours a board (hud/admin.js openStyle).
function recoloured(lines, L, V) {
    const from = [DEFAULTS.hudLabelColor, DEFAULTS.hudValueColor];
    return lines.map((l) => l.replaceAll(from[0], "\u0001").replaceAll(from[1], "\u0002").replaceAll("\u0001", L).replaceAll("\u0002", V));
}

const sameLines = (a, b) => a.length === b.length && a.every((l, i) => l === b[i]);

export function slimBoardOnce() {
    const s = settings();
    if (s.hudBoardSlimmed === true) return false;
    const colours = [
        [s.hudLabelColor, s.hudValueColor],
        [DEFAULTS.hudLabelColor, DEFAULTS.hudValueColor], // colours changed without recolouring the board
    ];
    const match = colours.find(([L, V]) => sameLines(s.hudLines, recoloured(PREVIOUS_DEFAULT, L, V)));
    if (match) setSetting("hudLines", recoloured(DEFAULTS.hudLines, match[0], match[1]));
    setSetting("hudBoardSlimmed", true);
    return match !== undefined;
}

// Once per world (owner, 2026-10-04): "Friend PREMIUMSKYGEN / to join" on two lines, then the
// Discord invite code, at the bottom of the board. Added to any board that doesn't have them yet.
export const JOIN_INFO_LINES = Object.freeze(["§6Friend §fPREMIUMSKYGEN", "§6to join", "§6DC Code: §fEZVQW59hgE"]);

export function addJoinInfoOnce() {
    const s = settings();
    if (s.hudJoinInfoAdded === true) return false;
    const lines = s.hudLines;
    const missing = !lines.some((l) => l.includes("PREMIUMSKYGEN") || l.includes("EZVQW59hgE"));
    if (missing) setSetting("hudLines", [...lines, ...JOIN_INFO_LINES]);
    setSetting("hudJoinInfoAdded", true);
    return missing;
}

registerModule({
    id: "hud",
    init() {
        removeOnlineNamesOnce();
        addQuestLineOnce();
        mergeKdLinesOnce();
        addBossKillsOnce();
        slimBoardOnce(); // after the upgrades above, which can leave a board in the previous default
        renameDefaultServerOnce();
        addJoinInfoOnce(); // last: the earlier upgrades compare boards against older defaults
        initHud();
        initSidebar();
    },
    adminMenu: { text: "Scoreboard Creator", icon: "textures/ui/icon_map", open: openHudAdmin },
    playerMenu: { text: "Stats & Top", icon: "textures/ui/icon_book_writable", open: openStatsAndTop },
});

// "scoreboard" itself is a vanilla command, hence the different name.
command({ name: "sbcreator", description: "Open the Scoreboard Creator", permission: "admin" }, (ctx) =>
    flow(ctx.player, (player) => openHudAdmin(player, undefined)),
);

// The once-per-world upgrades an existing world gets on its first start with this version:
// old public gens are forgotten, gen drops go to the inventory, the old default server name
// becomes "Premium Skygen", the board gains a Quests line, its separate Kills / Deaths / KD
// lines become one line, the online player names come off it (the count stays) and a board still
// in the previous default layout becomes the new tall, thin one. Each runs once and never
// overrides what an admin chose afterwards. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.upgrades.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";

__harness.fireStartup();
__harness.fireWorldLoad();
const { saveJSON, loadJSON } = await import("../../BP/scripts/core/db.js");
const { DEFAULTS, settings, setSetting } = await import("../../BP/scripts/core/settings.js");

// An old world's region shard: one owned gen and one public (ownerless) gen.
const OWNED = "0,1,64,1";
const PUBLIC = "0,2,64,1";
saveJSON("gens:0:0:0", { [OWNED]: { t: "stone", o: "p1", n: "Alice" }, [PUBLIC]: { t: "stone" } });
const storage = await import("../../BP/scripts/gens/storage.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const hud = await import("../../BP/scripts/hud/index.js");
const { renderLines } = await import("../../BP/scripts/hud/hud.js");
const { setStat } = await import("../../BP/scripts/core/stats.js");
const { PRESETS } = await import("../../BP/scripts/hud/presets.js");
const { BY_KEY } = await import("../../BP/scripts/hud/catalog.js");
const { textPx } = await import("../../BP/scripts/hud/font.js");
const { alwaysShown, parseLine } = await import("../../BP/scripts/hud/render.js");

test("an old world's public gens are forgotten at load (the block stays); owned gens load as before", () => {
    storage.initStorage();
    assert.equal(storage.genCount(), 1);
    assert.equal(storage.getGenByKey(OWNED)?.n, "Alice");
    assert.equal(storage.getGenByKey(PUBLIC), undefined);
    assert.deepEqual(Object.keys(loadJSON("gens:0:0:0", {})), [OWNED], "the stored shard was rewritten without it");
});

test("setGen refuses a record without an owner", () => {
    const dim = __harness.dimension();
    assert.equal(storage.setGen(dim, { x: 5, y: 64, z: 5 }, { t: "stone" }), undefined);
    assert.equal(storage.getGen(dim, { x: 5, y: 64, z: 5 }), undefined);
    assert.equal(storage.genCount(), 1);
});

test("gen drops to the inventory: switched on once, an admin's later 'off' sticks", () => {
    setSetting("genDropsToInventory", false); // how an older world may have it
    assert.equal(registry.enableDropsToInventoryOnce(), true);
    assert.equal(settings().genDropsToInventory, true);
    setSetting("genDropsToInventory", false); // the admin turns it off again on purpose
    assert.equal(registry.enableDropsToInventoryOnce(), false);
    assert.equal(settings().genDropsToInventory, false, "not turned back on at the next start");
    setSetting("genDropsToInventory", true);
});

test("the server name: the old default becomes 'Premium Skygen' once; a chosen name is never touched", () => {
    assert.equal(DEFAULTS.serverName, "§6Premium Skygen");
    setSetting("serverName", "§l§bSKY§fGEN"); // the old default
    assert.equal(hud.renameDefaultServerOnce(), true);
    assert.equal(settings().serverName, "§6Premium Skygen");
    setSetting("serverName", "§l§bSKY§fGEN"); // an admin sets it back on purpose
    assert.equal(hud.renameDefaultServerOnce(), false, "once per world");
    assert.equal(settings().serverName, "§l§bSKY§fGEN");
});

test("a board with no quest counter gains a Quests line once, under Mined/Gens; removing it sticks", () => {
    assert.ok(DEFAULTS.hudLines.some((l) => l.startsWith(hud.QUEST_LINE)), "new worlds have it already (with boss kills on it)");
    const old = ["{server}", "§6Cash: §f{currency}{money}", "§6Mined: §f{mined} §6Gens: §f{gens}", "§7----", "§6Online: §f{online}"];
    setSetting("hudLines", old);
    assert.equal(hud.addQuestLineOnce(), true);
    assert.deepEqual(settings().hudLines, [...old.slice(0, 3), hud.QUEST_LINE, ...old.slice(3)]);
    setSetting("hudLines", old); // the admin deletes it
    assert.equal(hud.addQuestLineOnce(), false);
    assert.deepEqual(settings().hudLines, old, "not added back");

    // a board without Mined/Gens: above the Online line; a board that shows {quests} is left alone
    setSetting("hudQuestLineAdded", false);
    setSetting("hudLines", ["{server}", "§6Online: §f{online}"]);
    hud.addQuestLineOnce();
    assert.deepEqual(settings().hudLines, ["{server}", hud.QUEST_LINE, "§6Online: §f{online}"]);
    setSetting("hudQuestLineAdded", false);
    const mine = ["{server}", "§eQ {quests}"];
    setSetting("hudLines", mine);
    assert.equal(hud.addQuestLineOnce(), false);
    assert.deepEqual(settings().hudLines, mine);
});

const SEP = "§7--------------------"; // 120px, the default board's widest line
const THREE = ["§6Kills: §f{kills}", "§6Deaths: §f{deaths}", "§6KD: §f{kdr}"];

function mergeFrom(lines) {
    setSetting("hudKdLineMerged", false);
    setSetting("hudLines", lines);
    const changed = hud.mergeKdLinesOnce();
    assert.equal(settings().hudKdLineMerged, true, "the flag is set whether or not anything changed");
    return changed;
}

test("separate Kills / Deaths / KD lines become one K/D line once; other lines stay; custom boards are left alone", () => {
    const old = ["{server}", SEP, "§6IG: §f{player}", "§6Played: §f{playtime}", ...THREE, "§6Mined: §f{mined} §6Gens: §f{gens}", hud.QUEST_LINE, SEP, "§6Online: §f{online}{onlinelist}"];
    assert.equal(mergeFrom(old), true);
    assert.deepEqual(settings().hudLines, [...old.slice(0, 4), hud.KD_LINE, ...old.slice(7)]);
    setSetting("hudLines", old); // the admin puts the three lines back on purpose
    assert.equal(hud.mergeKdLinesOnce(), false, "once per world");
    assert.deepEqual(settings().hudLines, old);

    // any order, with other lines between them: merged where the first one was, each part in its old line's colours
    assert.equal(mergeFrom(["§bKD: §e{kdr}", "§7text", "§cDeaths: §a{deaths}", "§bKills: §e{kills}", SEP, "§bCash: §e{money}"]), true);
    assert.deepEqual(settings().hudLines, ["§bK §e{killsshort} §cD §a{deathsshort} §bKD §e{kdshort}", "§7text", SEP, "§bCash: §e{money}"]);

    // a second copy of one of the lines goes too, instead of staying next to the K/D line
    assert.equal(mergeFrom(["§6Kills: §f{kills}", SEP, "§6Kills: §f{kills}", "§6Deaths: §f{deaths}", "§6KD: §f{kdr}"]), true);
    assert.deepEqual(settings().hudLines, [hud.KD_LINE, SEP]);

    // boards that do not have all three default-style lines are not touched
    const custom = [
        ["{server}", SEP, "§6Kills: §f{kills}", "§6Deaths: §f{deaths}"],
        [SEP, "§6Kills: §f{kills} §6Deaths: §f{deaths}", "§6KD: §f{kdr} §6Streak: §f{streak}"],
        [SEP, "§6Frags: §f{kills}", "§6Deaths: §f{deaths}", "§6KD: §f{kdr}"],
        [SEP, ...THREE, hud.KD_LINE],
    ];
    for (const lines of custom) {
        assert.equal(mergeFrom(lines), false, JSON.stringify(lines));
        assert.deepEqual(settings().hudLines, lines);
    }
    assert.deepEqual(DEFAULTS.hudLines.filter((l) => /\{(kills|deaths|kdr|killsshort|deathsshort|kdshort)\}/.test(l)), [hud.KD_LINE], "new worlds start with the one line");
});

test("hide when empty survives the merge: three {?} lines become one {?} line that hides at 0 kills and 0 deaths", () => {
    const p = __harness.addPlayer({ name: "Newbie", op: false });
    assert.equal(mergeFrom([...THREE.map((l) => `{?}${l}`), SEP]), true);
    assert.deepEqual(settings().hudLines, [`{?}${hud.KD_LINE}`, SEP]);
    assert.deepEqual(renderLines(p, settings().hudLines), [SEP], "0 kills, 0 deaths: hidden, as the three lines were");
    setStat(p, "kills", 3);
    assert.deepEqual(renderLines(p, settings().hudLines), ["§6K §f3 §6D §f0 §6KD §f3", SEP]);

    // one of them always showed, so the merged line always shows (the board keeps its height)
    assert.equal(mergeFrom([`{?}${THREE[0]}`, THREE[1], `{?}${THREE[2]}`, SEP]), true);
    assert.deepEqual(settings().hudLines, [hud.KD_LINE, SEP]);
});

test("the merge never makes the board wider: only when an always-shown line is as wide as the K/D line can get", () => {
    const boldThree = ["§c§lKills: §a§l{kills}", "§c§lDeaths: §a§l{deaths}", "§c§lKD: §a§l{kdr}"];
    const leftAlone = [
        ["{server}", ...THREE, "§6Online: §f{online}"], // widest always-shown line: the header
        ["{server}", "§7----------", ...THREE], // a short separator
        ["{?}§7--------------------", ...THREE], // a wide line that can hide does not count
        [SEP, ...boldThree], // bold K/D with big numbers is wider than the separator
    ];
    for (const lines of leftAlone) {
        assert.equal(mergeFrom(lines), false, JSON.stringify(lines));
        assert.deepEqual(settings().hudLines, lines);
    }
    // bold on a board with a line wide enough for it: merged, keeping its colours and bold
    const wide = "§7------------------------"; // 24 dashes, 144px
    assert.equal(mergeFrom([wide, ...boldThree]), true);
    assert.deepEqual(settings().hudLines, [wide, "§c§lK §a§l{killsshort} §c§lD §a§l{deathsshort} §c§lKD §a§l{kdshort}"]);
});

test("boss kills join the default Quests line once; custom boards and a later edit are left alone", () => {
    const q = DEFAULTS.hudLines.indexOf(hud.QUEST_LINE);
    assert.ok(q > 0 && DEFAULTS.hudLines[q + 1] === hud.BOSS_KILLS_LINE, "new worlds have boss kills on a line of their own, under Quests");
    assert.ok(hud.PREVIOUS_DEFAULT.includes(hud.BOSS_LINE), "the previous default had them on the Quests line");
    const board = (q) => ["{server}", SEP, "§6IG: §f{player}", hud.KD_LINE, "§6Mined: §f{mined} §6Gens: §f{gens}", q, SEP, "§6Online: §f{online}{onlinelist}"];
    const once = (lines) => {
        setSetting("hudBossKillsAdded", false);
        setSetting("hudLines", lines);
        const changed = hud.addBossKillsOnce();
        assert.equal(settings().hudBossKillsAdded, true, "the flag is set whether or not anything changed");
        return changed;
    };
    assert.equal(once(board(hud.QUEST_LINE)), true);
    assert.deepEqual(settings().hudLines, board(hud.BOSS_LINE), "same height: the Quests line is replaced");
    setSetting("hudLines", board(hud.QUEST_LINE)); // the admin takes it off again
    assert.equal(hud.addBossKillsOnce(), false, "once per world");
    assert.deepEqual(settings().hudLines, board(hud.QUEST_LINE));

    const custom = [
        board("§eQ §f{quests}"), // a Quests line of their own
        board("{?}§6Quests: §f{quests} §6Bosses: §f{bosskills}"), // already shows it
        [...board(hud.QUEST_LINE), "§bBosses: §f{bosskills}"],
        ["{server}", hud.QUEST_LINE, "§6Online: §f{online}"], // no separator: the line would widen the panel
        ["{server}", "§6IG: §f{player}"], // no Quests line at all
    ];
    for (const lines of custom) {
        assert.equal(once(lines), false, JSON.stringify(lines));
        assert.deepEqual(settings().hudLines, lines);
    }
});

test("the Quests / Boss line: never wider than the separator at its widest, hides only when both are empty", () => {
    assert.equal(hud.bossLinePx(hud.BOSS_LINE), 119, "5/5 quests, 9,999 boss kills: 119px of the separator's 120");
    assert.ok(hud.bossLinePx(hud.BOSS_LINE) <= 120);
    const p = __harness.addPlayer({ name: "Slayer", op: false });
    const out = () => renderLines(p, [hud.BOSS_LINE]);
    setStat(p, "bosskills", 0);
    const q = out();
    setStat(p, "bosskills", 3);
    assert.ok(/§6Boss: §f3$/.test(renderLines(p, [hud.BOSS_LINE])[0] ?? ""), JSON.stringify(renderLines(p, [hud.BOSS_LINE])));
    assert.ok(q.length === 0 || /Boss: §f0$/.test(q[0]), "0 boss kills: shown only for the quest count");
});

// ------------------------------------------------------------------------ the tall, thin board

const ALL_FLAGS = ["hudOnlineNamesRemoved", "hudQuestLineAdded", "hudKdLineMerged", "hudBossKillsAdded", "hudBoardSlimmed"];

function allUpgrades() {
    // in hud/index.js init()'s order
    hud.removeOnlineNamesOnce();
    hud.addQuestLineOnce();
    hud.mergeKdLinesOnce();
    hud.addBossKillsOnce();
    hud.slimBoardOnce();
}

function slimFrom(lines) {
    setSetting("hudBoardSlimmed", false);
    setSetting("hudLines", lines);
    const changed = hud.slimBoardOnce();
    assert.equal(settings().hudBoardSlimmed, true, "the flag is set whether or not anything changed");
    return changed;
}

const widestAlways = (lines) => Math.max(...lines.map((l) => textPx(alwaysShown(l) ?? "")));
const keysOf = (lines) => [...new Set(lines.flatMap((l) => parseLine(l).keys))].sort();

test("a board still in the previous default becomes the new tall, thin default once; a later edit sticks", () => {
    setSetting("serverName", DEFAULTS.serverName); // "Premium Skygen", 79px (an earlier test changed it)
    const prev = [...hud.PREVIOUS_DEFAULT];
    assert.equal(slimFrom(prev), true);
    assert.deepEqual(settings().hudLines, DEFAULTS.hudLines);
    const SHORT = "§7-------------";
    assert.deepEqual(
        DEFAULTS.hudLines.filter((l) => !prev.includes(l)),
        [SHORT, "§6Mined: §f{mined}", "§6Gens: §f{gens}", hud.QUEST_LINE, hud.BOSS_KILLS_LINE, SHORT],
        "only the two combined lines and the separators changed",
    );
    assert.equal(DEFAULTS.hudLines.length, prev.length + 2, "two lines taller");
    assert.deepEqual([widestAlways(prev), widestAlways(DEFAULTS.hudLines)], [120, 79], "no longer as wide as a 20-dash separator; the header is the widest fixed text");
    assert.deepEqual(keysOf(DEFAULTS.hudLines), keysOf(prev), "the same stats, just one per line");
    for (const key of keysOf(prev)) assert.ok(BY_KEY.has(key), `{${key}} is still in the Scoreboard Creator`);

    setSetting("hudLines", prev); // the admin puts the old layout back on purpose
    assert.equal(hud.slimBoardOnce(), false, "once per world");
    assert.deepEqual(settings().hudLines, prev);

    // a fresh world, or one that already has the new default: nothing to do
    assert.equal(slimFrom(DEFAULTS.hudLines), false);
    assert.deepEqual(settings().hudLines, DEFAULTS.hudLines);
});

test("the default recoloured with Header & Colours still counts and keeps its colours; custom boards are left alone", () => {
    const paint = (lines, L, V) => lines.map((l) => l.replaceAll("§6", "\u0001").replaceAll("§f", "\u0002").replaceAll("\u0001", L).replaceAll("\u0002", V));
    setSetting("hudLabelColor", "§b");
    setSetting("hudValueColor", "§e");
    assert.equal(slimFrom(paint(hud.PREVIOUS_DEFAULT, "§b", "§e")), true);
    assert.deepEqual(settings().hudLines, paint(DEFAULTS.hudLines, "§b", "§e"));
    assert.ok(settings().hudLines.includes("§bBoss Kills: §e{bosskills}"));
    // colours changed with "Recolour the lines already on the board" off: the board is still §6 / §f
    assert.equal(slimFrom([...hud.PREVIOUS_DEFAULT]), true);
    assert.deepEqual(settings().hudLines, DEFAULTS.hudLines);
    // swapped label and value colours
    setSetting("hudLabelColor", "§f");
    setSetting("hudValueColor", "§6");
    assert.equal(slimFrom(paint(hud.PREVIOUS_DEFAULT, "§f", "§6")), true);
    assert.deepEqual(settings().hudLines, paint(DEFAULTS.hudLines, "§f", "§6"));
    setSetting("hudLabelColor", "§6");
    setSetting("hudValueColor", "§f");

    const prev = hud.PREVIOUS_DEFAULT;
    const custom = [
        [...prev, "§6Bank: §f{currency}{bank}"], // a line added
        prev.filter((l) => !l.includes("{playtime}")), // a line removed
        prev.map((l) => (l.includes("{rank}") ? "§6Rank: §f{rankprefix}" : l)), // a line edited
        [prev[0], prev[2], prev[1], ...prev.slice(3)], // lines moved
        prev.map((l) => (l === hud.BOSS_LINE ? l.slice(3) : l)), // {?} switched off
        prev.map((l) => (l.startsWith("§7-") ? "§8--------------------" : l)), // separators recoloured by hand
        paint(prev, "§b", "§e"), // colours that are not the board's
        prev.slice(0, -1), // Online line gone
    ];
    for (const lines of custom) {
        assert.equal(slimFrom(lines), false, JSON.stringify(lines));
        assert.deepEqual(settings().hudLines, lines);
    }
});

test("older worlds: every board upgrade in order ends on the new default", () => {
    const olderDefaults = [
        hud.PREVIOUS_DEFAULT.map((l) => (l === "§6Online: §f{online}" ? "§6Online: §f{online}{onlinelist}" : l)), // online names listed
        hud.PREVIOUS_DEFAULT.map((l) => (l === hud.BOSS_LINE ? hud.QUEST_LINE : l)), // before boss kills
        hud.PREVIOUS_DEFAULT.filter((l) => l !== hud.BOSS_LINE), // before the quest counter
    ];
    for (const lines of olderDefaults) {
        for (const flag of ALL_FLAGS) setSetting(flag, false);
        setSetting("hudLines", lines);
        allUpgrades();
        assert.deepEqual(settings().hudLines, DEFAULTS.hudLines, JSON.stringify(lines));
        for (const flag of ALL_FLAGS) assert.equal(settings()[flag], true, flag);
    }
});

const COUNT = "§6Online: §f{online}";
const NAMES = /\{onlinelist/;

function removeFrom(lines) {
    setSetting("hudOnlineNamesRemoved", false);
    setSetting("hudLines", lines);
    const changed = hud.removeOnlineNamesOnce();
    assert.equal(settings().hudOnlineNamesRemoved, true, "the flag is set whether or not anything changed");
    return changed;
}

test("online players: the count stays, no names on the default board or any preset; {onlinelist} is still in the creator", () => {
    assert.ok(DEFAULTS.hudLines.includes(COUNT), "new worlds show how many are online");
    assert.ok(!DEFAULTS.hudLines.some((l) => NAMES.test(l)), "but not who");
    for (const p of PRESETS) assert.ok(!p.build("§6", "§f").some((l) => NAMES.test(l)), p.name);
    assert.ok(BY_KEY.has("onlinelist"), "an admin can still add the names on purpose");
    assert.equal(hud.addOnlineListOnce, undefined, "the old upgrade that added the names is gone");

    // a fresh world: every board upgrade leaves the default board as it is (nothing puts names back)
    for (const flag of ALL_FLAGS) setSetting(flag, false);
    setSetting("hudLines", DEFAULTS.hudLines);
    allUpgrades();
    assert.deepEqual(settings().hudLines, DEFAULTS.hudLines);
});

test("online names come off an existing board once: same lines, the name rows gone, never wider", () => {
    const old = DEFAULTS.hudLines.map((l) => (l === COUNT ? "§6Online: §f{online}{onlinelist}" : l)); // the old default
    assert.equal(removeFrom(old), true);
    assert.deepEqual(settings().hudLines, DEFAULTS.hudLines, "only {onlinelist} went: the Online line keeps its count");

    const viewer = __harness.addPlayer({ name: "Watcher", op: false });
    __harness.addPlayer({ name: "AVeryLongName_16", op: false });
    __harness.runTicks(1); // shared values ({online}, the name list) are per tick
    const rows = (lines) => renderLines(viewer, lines).join("\n").split("\n");
    const before = rows(old);
    const after = rows(settings().hudLines);
    assert.ok(after.length < before.length, `shorter: ${before.length} -> ${after.length} rows`);
    assert.deepEqual(after, before.slice(0, after.length), "every row that stays is unchanged (the names were the last rows)");
    assert.match(after.at(-1), /^§6Online: §f\d+$/);
    assert.ok(Math.max(...after.map(textPx)) <= Math.max(...before.map(textPx)), "not wider");

    setSetting("hudLines", old); // an admin adds the names back on purpose
    assert.equal(hud.removeOnlineNamesOnce(), false, "once per world");
    assert.deepEqual(settings().hudLines, old);

    const cases = [
        [["{server}", "§bPlayers: §e{online}{onlinelist:5}"], ["{server}", "§bPlayers: §e{online}"]], // Add Stat's "Players", with a cap
        [["{server}", "{?}§6Online: §f{onlinelist}"], ["{server}", "{?}§6Online: §f{online}"]], // names only: the count takes their place
        [[COUNT, "§7{onlinelist}"], [COUNT]], // a names-only line under a count line goes
        [["{onlinelist:3}", "{onlinelist}"], ["{online}"]], // no count anywhere: one count, not two
    ];
    for (const [from, to] of cases) {
        assert.equal(removeFrom(from), true, JSON.stringify(from));
        assert.deepEqual(settings().hudLines, to);
    }
    for (const lines of [["{server}", COUNT], ["{server}", "§6IG: §f{player}"]]) {
        assert.equal(removeFrom(lines), false, JSON.stringify(lines));
        assert.deepEqual(settings().hudLines, lines);
    }
});

await run();

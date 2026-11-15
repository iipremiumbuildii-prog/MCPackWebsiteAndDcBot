// Scenario tests for the expanded Scoreboard Creator: the placeholder catalogue, {score:<objective>},
// lazy evaluation, conditional ({?}) lines, old-format lines, every creator screen driven through
// the form mock, the long-line warning and the panel position setting. Boots the whole pack so
// every module's hud values are present. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.hudcreator.test.mjs
// NOT covered: how the panel actually looks in game (the RP is only checked structurally), and
// {level} (the mock Player has no XP model; the test sets the property by hand).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { world, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { DEFAULTS, setSetting, settings } = await import("../../BP/scripts/core/settings.js");
const { addMoney, getMoney } = await import("../../BP/scripts/core/money.js");
const { setStat } = await import("../../BP/scripts/core/stats.js");
const { renderLines } = await import("../../BP/scripts/hud/hud.js");
const { CATEGORIES, ENTRIES, entryValue, statsIn } = await import("../../BP/scripts/hud/catalog.js");
const { COND, isLong, parseBoard, parseLine, renderDetailed, usedKeys, visibleLength } = await import("../../BP/scripts/hud/render.js");
const { textPx } = await import("../../BP/scripts/hud/font.js");
const { fmtNum } = await import("../../BP/scripts/hud/values.js");
const { COLORS, PRESETS, SEPARATORS } = await import("../../BP/scripts/hud/presets.js");
const { setBank } = await import("../../BP/scripts/social/bank.js");
const { createTeam, inviteToTeam } = await import("../../BP/scripts/social/teams.js");
const { setBooster } = await import("../../BP/scripts/eco/boosters.js");
const { createRegion } = await import("../../BP/scripts/world/regions.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");
const hudModule = await import("../../BP/scripts/hud/index.js");
const { openLines } = await import("../../BP/scripts/hud/editor.js");

__harness.fireStartup();
__harness.fireWorldLoad();
// Every joining player would otherwise get the Server Rules form (social/rules.js) first, and the
// first admin the Setup Wizard (wizard.js offerWizardOnce).
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const flush = async (n = 25) => {
    for (let i = 0; i < n; i++) {
        __harness.runTicks(1);
        await new Promise((r) => setImmediate(r));
    }
};

function join(name, location = { x: 0, y: 65, z: 0 }, op = false) {
    const p = __harness.addPlayer({ name, op, location });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
}

const one = (player, text) => renderLines(player, [text])[0];
const hudWarnings = () => __harness.getWarnings().filter((w) => /\[SkyGen\] hud\./.test(String(w)));

// Queue a whole creator flow, open it with /sbcreator, and insist every form was answered.
async function creator(admin, answers) {
    for (const a of answers) {
        if (typeof a === "string") ui.pick(admin, a);
        else ui.respond(admin, a);
    }
    __harness.runCommand(admin, "sbcreator");
    await flush();
    assert.equal(ui.takeUnansweredFailure(), null, "every form in the flow must be answered");
    assert.equal(ui.pendingCount(), 0, "no form may be left waiting");
    ui.clear();
}

const admin = join("Boss", { x: 0, y: 65, z: 0 }, true);
const EDIT_LINES = "Edit Lines\n§8move, copy, hide, delete";

// ------------------------------------------------------------------------------ the catalogue

test("every catalogue placeholder (and every Add Stat value) renders for a fresh player", () => {
    const fresh = join("Fresh");
    __harness.clearWarnings();
    __harness.clearExceptions();
    for (const e of ENTRIES) {
        const out = one(fresh, `{${e.key}}`);
        assert.ok(!out.includes(`{${e.key}}`), `{${e.key}} should resolve, got "${out}"`);
        assert.notEqual(out, "?", `{${e.key}} hit an error`);
        const composed = one(fresh, entryValue(e));
        assert.ok(!/\{\w+\}/.test(composed), `Add Stat value for ${e.key} should resolve, got "${composed}"`);
    }
    assert.deepEqual(hudWarnings(), [], "no value may log a warning");
    assert.deepEqual(__harness.getExceptions(), []);
    assert.equal(one(fresh, "{bank}"), "0");
    assert.equal(one(fresh, "{team}"), "none");
    assert.equal(one(fresh, "{combat}"), "no");
    assert.equal(one(fresh, "{daily}"), "Ready");
});

test("a player with data gets the right values for the new placeholders", async () => {
    const rita = join("RichRita", { x: 10.5, y: 70, z: -20.2 });
    const mate = join("MateMo", { x: 50, y: 70, z: 50 });
    addMoney(rita, 250000 - getMoney(rita), false);
    setBank(rita, 50000);
    for (const [k, v] of Object.entries({ kills: 12, deaths: 4, streak: 3, bestStreak: 7, mined: 1500, sold: 300, earned: 1234567, duelWins: 3, duelLosses: 1 })) setStat(rita, k, v);
    setBooster(rita, 2, 15);
    assert.ok(createTeam(rita, "Wolves", "WLF").ok, "team created");
    ui.respond(mate, { selection: 1 }); // MateMo accepts the invite prompt
    assert.ok(inviteToTeam(rita, "MateMo").ok, "invite sent");
    await flush(5);
    assert.equal(ui.takeUnansweredFailure(), null);
    rita._rotation = { x: 0, y: 90 };
    rita._level = 7; // Player.level is read-only (as in 2.1.0); the mock keeps it in _level
    world.setTimeOfDay(13000);
    __harness.runTicks(401); // the richest-player cache refreshes every 400 ticks

    const v = Object.fromEntries(ENTRIES.map((e) => [e.key, one(rita, `{${e.key}}`)]));
    assert.equal(v.player, "RichRita");
    assert.equal(v.kdr, "3.00");
    assert.equal(v.beststreak, "7");
    assert.equal(v.duels, "3W 1L");
    assert.equal(v.earned, fmtNum(1234567));
    assert.equal(v.bank, "50,000");
    assert.equal(v.networth, fmtNum(getMoney(rita) + 50000));
    assert.equal(v.team, "Wolves");
    assert.equal(v.teamtag, "WLF");
    assert.equal(v.teamonline, "1", "MateMo is online, RichRita does not count herself");
    assert.match(v.boostertime, /^1[45]m/);
    assert.match(v.booster, /^2\.00x/);
    assert.equal(v.health, "20");
    assert.equal(v.maxhealth, "20");
    assert.equal(v.level, "7");
    assert.equal(v.gamemode, "Survival");
    assert.equal(v.dimension, "Overworld");
    assert.equal(v.facing, "W");
    assert.equal(v.xyz, "10 70 -21");
    assert.equal(v.clock, "19:00");
    assert.equal(v.day, "0");
    assert.equal(v.rankprefix, "§7[Rookie]§r");
    assert.equal(v.nextrank, "Miner");
    assert.equal(v.nextrankcost, "5,000");
    assert.equal(v.richest, "RichRita");
    assert.equal(v.richestmoney, fmtNum(getMoney(rita)));
    assert.equal(v.online, String(world.getAllPlayers().length));
    assert.match(v.date, /^\d{4}-\d\d-\d\d$/);
    assert.match(v.time, /^\d\d:\d\d$/);
    assert.equal(v.zone, "none");
    assert.ok(createRegion("market", rita.dimension, { x: 0, y: 60, z: -30 }, { x: 20, y: 80, z: 0 }).ok);
    assert.equal(one(rita, "{zone}"), "market");
    world.setTimeOfDay(0);
});

test("{score:<objective>} shows a score, 0 without one, and nothing for a missing objective", () => {
    const p = join("Scorer");
    const coins = world.scoreboard.addObjective("coins", "Coins");
    assert.equal(one(p, "Coins: {score:coins}"), "Coins: 0");
    coins.setScore(p, 42);
    __harness.runTicks(1); // objective handles are cached for one tick
    assert.equal(one(p, "Coins: {score:coins}"), "Coins: 42");
    assert.equal(one(p, "Gems: {score:nope}"), "Gems: ");
    assert.deepEqual(usedKeys(["{player} {score:coins}", "{kills}"]), ["player", "score:coins", "kills"]);
});

// ------------------------------------------------------------------------------ laziness

test("only the placeholders on the board are evaluated", () => {
    const p = join("Lazy");
    renderLines(p, DEFAULTS.hudLines); // warm the per-player caches (stats, rank)
    const counts = {};
    const restore = [];
    for (const id of ["eco", "social", "world", "pvp", "plots", "gens"]) {
        const mod = getModule(id);
        const real = mod.hud;
        counts[id] = 0;
        mod.hud = (pl) => {
            counts[id]++;
            return real(pl);
        };
        restore.push(() => (mod.hud = real));
    }
    const realGet = p.getDynamicProperty.bind(p);
    let dyn = 0;
    p.getDynamicProperty = (...a) => (dyn++, realGet(...a));
    try {
        renderLines(p, ["{kills}", "{player}", "{online}", "{server}"]);
        assert.deepEqual(Object.values(counts), [0, 0, 0, 0, 0, 0], `no module hud may run: ${JSON.stringify(counts)}`);
        assert.equal(dyn, 0, "stats-only lines read no dynamic property");

        renderLines(p, DEFAULTS.hudLines);
        assert.equal(counts.eco, 1, "{money} and {rank} share one eco hud call");
        assert.equal(counts.gens, 1);
        assert.equal(counts.social + counts.world + counts.pvp + counts.plots, 0, "the default board never asks for bank/team/combat/bounty/plot");
        assert.ok(dyn <= 1, `the default board reads at most the balance, got ${dyn} reads`);

        renderLines(p, ["{bank}", "{team}"]);
        assert.equal(counts.social, 1, "two social values, one call");
    } finally {
        for (const r of restore) r();
        p.getDynamicProperty = realGet;
    }
    const lines = settings().hudLines;
    assert.equal(parseBoard(lines), parseBoard(lines), "the saved board is parsed once and cached");
});

// ------------------------------------------------------------------------------ conditional lines

test("{?} lines hide while empty, come back with a value, and never show the marker", () => {
    const p = join("Condy");
    const coins = world.scoreboard.getObjective("coins");
    const lines = ["Top", `${COND}§6Coins: §f{score:coins}`, `${COND}§6Bounty: §f{currency}{bounty}`, `${COND}§7just text`, "§6Kills: §f{kills}"];
    assert.deepEqual(renderLines(p, lines), ["Top", "§7just text", "§6Kills: §f0"]);
    coins.setScore(p, 5);
    __harness.runTicks(1);
    assert.deepEqual(renderLines(p, lines), ["Top", "§6Coins: §f5", "§7just text", "§6Kills: §f0"]);
    coins.setScore(p, 0);
    __harness.runTicks(1);
    assert.equal(renderLines(p, lines).length, 3, "hidden again at 0");

    setSetting("hudLines", lines);
    __harness.runTicks(11);
    const title = String(p.hud.title);
    assert.ok(!title.includes(COND) && !title.includes("Coins"), `the title must not carry the marker or the hidden line: ${title}`);
});

test("old-format lines (every pre-existing placeholder, old default board) still render", () => {
    const p = join("Oldie");
    const old = [
        "{server}",
        "§7--------------------",
        "§6IG: §f{player}",
        "§6Rank: §f{rank}",
        "§6Cash: §f{currency}{money}",
        "§6Played: §f{playtime}",
        "§6Kills: §f{kills} §6Deaths: §f{deaths} §6KD: §f{kdr}",
        "§6Mined: §f{mined} §6Gens: §f{gens}/{maxgens}",
        "{streak} {sold} {multiplier} {plot} {team} {bank} {bounty} {duelwins} {duellosses} {online} {x} {y} {z} {booster} {combat}",
    ];
    const out = renderLines(p, old);
    assert.equal(out.length, old.length);
    for (const line of out) assert.ok(!/\{\w+\}/.test(line), `unfilled placeholder in "${line}"`);
    assert.equal(out[2], "§6IG: §fOldie");
});

// ------------------------------------------------------------------------------ creator flows

test("Add Stat: category first, then up to three stats with label, colours, bold, {?} and position", async () => {
    setSetting("hudLines", ["§7one", "§7two"]);
    const combat = statsIn("combat");
    const kills = combat.findIndex((e) => e.key === "kills");
    const deaths = combat.findIndex((e) => e.key === "deaths");
    const aqua = COLORS.findIndex((c) => c.code === "§b") + 1; // option 0 is "Board colour"
    await creator(admin, [
        "§2+ Add Stat",
        { selection: CATEGORIES.findIndex((c) => c.id === "combat") },
        { formValues: [kills, deaths + 1, 0, "K", aqua, 0, true, true, 1] },
        { canceled: true },
    ]);
    assert.deepEqual(settings().hudLines, [`${COND}§b§lK: §f§l{kills} §b§lDeaths: §f§l{deaths}`, "§7one", "§7two"]);
    for (const cat of CATEGORIES) assert.ok(statsIn(cat.id).length > 0, `${cat.name} offers stats`);
});

test("Add Scoreboard Objective: pick one from the dropdown, or type one", async () => {
    setSetting("hudLines", ["§7one"]);
    const ids = world.scoreboard
        .getObjectives()
        .map((o) => o.id)
        .sort((a, b) => a.localeCompare(b));
    await creator(admin, ["§2+ Add Objective", { formValues: [ids.indexOf("coins") + 1, "", "", 0, 0, false, false, 2] }, { canceled: true }]);
    assert.equal(settings().hudLines[1], "§6Coins: §f{score:coins}");
    admin.messages.length = 0;
    await creator(admin, ["§2+ Add Objective", { formValues: [0, "gems", "Gems", 0, 0, false, true, 1] }, { canceled: true }]);
    assert.equal(settings().hudLines[0], `${COND}§6Gems: §f{score:gems}`);
    assert.ok(admin.messages.some((m) => m.includes('no objective called "gems"')), "the admin is told the objective does not exist yet");
});

test("Add Separator (ASCII styles) and Add Blank Line", async () => {
    assert.ok(SEPARATORS.every((s) => /^[\x20-\x7e]+$/.test(s.unit)), "separator styles are plain ASCII");
    setSetting("hudLines", []);
    const eq = SEPARATORS.findIndex((s) => s.unit === "=");
    const dots = SEPARATORS.findIndex((s) => s.unit === ". ");
    const aqua = COLORS.findIndex((c) => c.code === "§b");
    const gray = COLORS.findIndex((c) => c.code === "§7");
    await creator(admin, ["§2+ Add Separator", { formValues: [eq, 10, aqua, 1] }, { canceled: true }]);
    await creator(admin, ["§2+ Add Separator", { formValues: [dots, 9, gray, 2] }, { canceled: true }]);
    await creator(admin, ["§2+ Add Blank Line", { formValues: [2] }, { canceled: true }]);
    assert.deepEqual(settings().hudLines, ["§b==========", " ", "§7. . . . ."]);
});

test("Edit All Lines at Once: edit, delete with 'del', blank lines, and new lines", async () => {
    setSetting("hudLines", ["A", "B", "C", " "]);
    await creator(admin, ["Edit All Lines at Once", { formValues: ["A2", "del", `${COND}§6Coins: §f{score:coins}`, "", "New!", "", ""] }, { canceled: true }]);
    assert.deepEqual(settings().hudLines, ["A2", `${COND}§6Coins: §f{score:coins}`, " ", "New!"]);
});

test("Edit Lines: move to top / bottom, toggle {?}, delete; Clear the Board", async () => {
    setSetting("hudLines", ["L1", "L2", "L3", "L4", "L5"]);
    await creator(admin, [EDIT_LINES, { selection: 3 }, "Move to Top", { canceled: true }]);
    assert.deepEqual(settings().hudLines, ["L4", "L1", "L2", "L3", "L5"]);
    await creator(admin, [EDIT_LINES, { selection: 1 }, "Move to Bottom", { canceled: true }]);
    assert.deepEqual(settings().hudLines, ["L4", "L2", "L3", "L5", "L1"]);
    await creator(admin, [EDIT_LINES, { selection: 0 }, "Hide when empty: §8OFF\n§8Tap to hide when empty", { canceled: true }]);
    assert.equal(settings().hudLines[0], `${COND}L4`);
    await creator(admin, [EDIT_LINES, { selection: 0 }, "Hide when empty: §aON\n§8Tap to always show", { canceled: true }]);
    assert.equal(settings().hudLines[0], "L4");
    await creator(admin, [EDIT_LINES, { selection: 4 }, "§cDelete", { canceled: true }]);
    assert.deepEqual(settings().hudLines, ["L4", "L2", "L3", "L5"]);
    await creator(admin, ["§cClear the Board", { selection: 1 }, { canceled: true }]);
    assert.deepEqual(settings().hudLines, []);
    // An empty board sends nothing (a bare marker would draw an empty box on screen).
    admin.hud.title = undefined;
    __harness.runTicks(60);
    assert.equal(admin.hud.title, undefined, "no title for an empty board");
});

test("the creator warns about lines longer than 28 visible characters", async () => {
    setStat(admin, "kills", 1234);
    setStat(admin, "deaths", 99);
    const long = "§6Kills: §f{kills} §6Deaths: §f{deaths} §6KD: §f{kdr}";
    setSetting("hudLines", [long, "short"]);
    assert.equal(visibleLength("§6ab§lc"), 3, "colour codes do not count");
    assert.ok(isLong(one(admin, long)));

    const seen = ui.discover(admin);
    __harness.runCommand(admin, "sbcreator");
    await flush(3);
    const root = await seen;
    const previewRows = String(root.body).split("\n");
    assert.ok(previewRows.some((r) => r.includes("Kills:") && r.includes("(!)")), `the long line is flagged: ${root.body}`);
    assert.ok(previewRows.some((r) => r.startsWith("short") && !r.includes("(!)")), "the short line is not");

    const seenList = ui.discover(admin);
    openLines(admin, undefined);
    const list = await seenList;
    assert.ok(list.buttons[0].text.includes("(!)") && !list.buttons[1].text.includes("(!)"), "Edit Lines flags it too");
    assert.equal(ui.takeUnansweredFailure(), null);
});

test("the default board and every preset stay within 28 visible characters", () => {
    const big = join("LongGamerTag1234");
    addMoney(big, 987654321, false);
    for (const [k, v] of Object.entries({ kills: 123456, deaths: 98765, playtime: 1234567, mined: 12345678, bestStreak: 99, streak: 12 })) setStat(big, k, v);
    for (const row of renderDetailed(big, DEFAULTS.hudLines)) assert.ok(!isLong(row.text), `default line too long: "${row.text}" (${visibleLength(row.text)})`);
    assert.ok(!DEFAULTS.hudLines.some((l) => l.includes("{maxgens}")), "the default board no longer shows the gen cap");
    for (const p of PRESETS) {
        for (const row of renderDetailed(big, p.build("§6", "§f"))) assert.ok(!isLong(row.text), `${p.name}: "${row.text}" (${visibleLength(row.text)})`);
    }
    const owner = PRESETS.find((p) => p.name === "Owner Layout").build("§6", "§f");
    assert.deepEqual(
        owner.map((l) => l.replace(/§./g, "").split(":")[0]),
        ["{server}", "-------------", "IG", "Rank", "Cash", "Bank", "Played", "K {killsshort} D {deathsshort} KD {kdshort}", "-------------", "Online"],
    );
});

test("the default board at the owner's screenshot values: 13 rows, one stat each, 85px wide (the IG line)", () => {
    const p = join("l0oJ0RDANo0l");
    addMoney(p, 917_000_000, false);
    for (const [k, v] of Object.entries({ mined: 188, bosskills: 3, playtime: 3 * 3600 + 57 * 60, kills: 0, deaths: 0 })) setStat(p, k, v);
    __harness.runTicks(1);
    const rows = renderLines(p, DEFAULTS.hudLines);
    const plain = rows.map((r) => r.replace(/§./g, ""));
    assert.equal(rows.length, 13, JSON.stringify(plain));
    for (const row of ["IG: l0oJ0RDANo0l", "Played: 3h 57m", "K 0 D 0 KD 0", "Mined: 188", "Gens: 0", "Boss Kills: 3"]) assert.ok(plain.includes(row), `"${row}" in ${JSON.stringify(plain)}`);
    assert.ok(plain.some((r) => /^Quests: \d+\/\d+$/.test(r)), `the Quests line on its own: ${JSON.stringify(plain)}`);
    assert.match(plain.at(-1), /^Online: \d+$/);
    assert.ok(!plain.some((r) => /\{\w+\}/.test(r)), "every placeholder filled");
    const widest = Math.max(...rows.map(textPx));
    assert.equal(widest, 85);
    assert.equal(textPx(rows.find((r) => r.includes("IG:"))), widest, "a stat line sets the width, not a separator");
    assert.ok(rows.filter((r) => /^§7-+$/.test(r)).every((r) => textPx(r) === 78));
});

test("the owner's join info goes at the bottom of the board once per world: Friend PREMIUMSKYGEN / to join / DC Code", () => {
    setSetting("hudJoinInfoAdded", false);
    setSetting("hudLines", [...DEFAULTS.hudLines]);
    assert.equal(hudModule.addJoinInfoOnce(), true);
    assert.deepEqual(settings().hudLines.slice(-3).map((l) => l.replace(/§./g, "")), ["Friend PREMIUMSKYGEN", "to join", "DC Code: EZVQW59hgE"]);
    setSetting("hudLines", ["custom"]);
    assert.equal(hudModule.addJoinInfoOnce(), false, "once per world - an admin who removes them keeps it that way");
    assert.deepEqual(settings().hudLines, ["custom"]);
    setSetting("hudJoinInfoAdded", false);
    setSetting("hudLines", ["x", "§6DC Code: §fEZVQW59hgE"]);
    assert.equal(hudModule.addJoinInfoOnce(), false, "never added twice");
});

test("presets are tall and thin like the default board: short separators, one stat per line", () => {
    const sepLike = /^(?:§.)*([-=_~*]+|(?:\. ?)+)$/;
    for (const p of PRESETS) {
        const lines = p.build("§6", "§f");
        for (const l of lines.filter((x) => sepLike.test(x))) assert.ok(textPx(l) <= 78, `${p.name}: ${JSON.stringify(l)} is ${textPx(l)}px`);
        if (p.name === "Compact") continue; // 4 lines on purpose
        for (const l of lines) {
            const stats = parseLine(l).keys.filter((k) => !["server", "currency", "killsshort", "deathsshort", "kdshort"].includes(k));
            assert.ok(stats.length <= 1, `${p.name}: one stat per line, got ${JSON.stringify(l)}`);
        }
    }
    const classic = PRESETS.find((p) => p.name === "Classic").build("§6", "§f");
    assert.ok(classic.includes("§6Mined: §f{mined}") && classic.includes("§6Gens: §f{gens}"));
    const explorer = PRESETS.find((p) => p.name === "Explorer").build("§6", "§f");
    assert.ok(explorer.includes("§6Time: §f{clock}") && explorer.includes("§6Day: §f{day}"));
});

test("Display Settings moves the panel (new marker), Reset puts everything back", async () => {
    setSetting("hudLines", ["pos test"]);
    await creator(admin, ["Display Settings", { formValues: [0, 1, 0, 15] }, { canceled: true }]);
    assert.equal(settings().hudPosition, "left");
    __harness.runTicks(11);
    assert.ok(String(admin.hud.title).startsWith("sglm:pos test"), `left panel marker expected, got ${admin.hud.title}`);
    await creator(admin, ["§cReset to Default", { selection: 1 }, { canceled: true }]);
    assert.equal(settings().hudPosition, "right");
    assert.deepEqual(settings().hudLines, DEFAULTS.hudLines);
    __harness.runTicks(11);
    assert.ok(String(admin.hud.title).startsWith("sgsb:"), "back on the original marker");
    await creator(admin, ["Placeholder List", "Combat & PvP", { canceled: true }]);
    await creator(admin, ["Load a Preset", "Owner Layout\n§8IG, rank, cash, bank, KD", { selection: 1 }, { canceled: true }]);
    assert.ok(settings().hudLines.includes("§6Bank: §f{currency}{bank}"), "Owner Layout loaded");
    assert.deepEqual(hudWarnings(), [], "no HUD warnings through the whole creator run");
    const menuErrors = __harness.getWarnings().filter((w) => /menu error/.test(String(w)));
    assert.deepEqual(menuErrors, [], "no creator screen threw");
});

await run();

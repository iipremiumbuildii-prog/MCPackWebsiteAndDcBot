// Scenario tests for Floating Text & Leaderboards (world/holograms.js + world/floating_*.js): the
// creator driven through the form mock, shared placeholders, objective boards (fake players, offline
// names), move / nudge / duplicate / hide / delete, entity robustness (kill, duplicates, reload,
// other modules' sg:hologram labels), migration of first-system records, write-only-on-change,
// unloaded chunks, title animation, name-tag caps, the commands, and the per-tick cost. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.floating.test.mjs
// NOT covered (cannot be, offline): how tall / long a name tag the real client draws, from how far
// away it is readable, and whether real chunk loading ever delivers entities later than the 2 s
// respawn grace. The mock returns entities in "unloaded" chunks from getEntities (the real engine
// does not), so the unloaded tests prove the getBlock() gate, not the engine's entity lifecycle.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test, run } from "./lib.mjs";
import { ScoreboardIdentityType, world, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { addMoney } = await import("../../BP/scripts/core/money.js");
const { setBoardValue } = await import("../../BP/scripts/core/stats.js");
const { loadJSON, saveJSON } = await import("../../BP/scripts/core/db.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");
const holo = await import("../../BP/scripts/world/holograms.js");
const sync = await import("../../BP/scripts/world/floating_sync.js");
const render = await import("../../BP/scripts/world/floating_render.js");
const { statChoices } = await import("../../BP/scripts/world/floating_board.js");
const { openDisplay, openManage } = await import("../../BP/scripts/world/floating_menu.js");
const { flow } = await import("../../BP/scripts/core/ui.js");

__harness.fireStartup();
__harness.fireWorldLoad();
rulesData().showOnFirstJoin = false; // every join would otherwise get the Server Rules form first
setSetting("setupOffered", true); // ... and the first admin the Setup Wizard

const OW = "minecraft:overworld";
const dim = __harness.dimension();
const plain = (s) => String(s ?? "").replace(/§./g, "");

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

const admin = join("Boss", { x: 0, y: 65, z: 0 }, true);

function answer(list) {
    for (const a of list) {
        if (typeof a === "string") ui.pick(admin, a);
        else ui.respond(admin, a);
    }
}
async function settle() {
    await flush();
    assert.equal(ui.takeUnansweredFailure(), null, "every form in the flow must be answered");
    assert.equal(ui.pendingCount(), 0, "no form may be left waiting");
    ui.clear();
}
// Queue a whole flow, open it with /floating, and insist every form was answered.
async function floating(list) {
    answer(list);
    __harness.runCommand(admin, "floating");
    await settle();
}
// Open one display's page directly (as Manage would) and answer the flow.
async function page(id, list) {
    answer(list);
    flow(admin, (p) => openDisplay(p, id, () => undefined));
    await settle();
}
async function discover(opener) {
    const seen = ui.discover(admin);
    flow(admin, opener);
    const d = await seen;
    await flush(2);
    return d;
}

const ents = (id, dimId = OW) => __harness.dimension(dimId).getEntities({ type: "sg:hologram", tags: [`sgholo:${id}`] });
const tagOf = (id) => ents(id)[0]?.nameTag;
const newest = () => holo.listDisplays()[holo.listDisplays().length - 1];
const CANCEL = { canceled: true };

// Count every write to one entity's nameTag.
function spyWrites(ent) {
    let v = ent.nameTag;
    const log = [];
    Object.defineProperty(ent, "nameTag", { get: () => v, set: (x) => (log.push(x), (v = x)), configurable: true });
    return log;
}

const killer = join("Killer", { x: 5, y: 65, z: 5 });
const miner = join("Miner", { x: 6, y: 65, z: 5 });
setBoardValue(killer, "kills", 12);
setBoardValue(miner, "kills", 3);
setBoardValue(miner, "mined", 900);
const coins = world.scoreboard.addObjective("coins", "Coins");
coins.setScore(killer, 50);
coins.setScore("#bank", 900);
coins.setScore("Zed", 10);

// ------------------------------------------------------------------------------ creating, forms

test("floating text is created where the admin stands and built through the editor forms", async () => {
    await floating([
        "§2+ Floating Text",
        { formValues: ["Welcome", "{server}", "§7Hello there"] },
        "§2+ Add Stat", // editor -> Add Stat menu
        "World & Time\n§88 shared values", // the online players list is one of them
        { formValues: [0, 0, "", 0, 0, false, false, 2] }, // {online}, inserted as line 2
        "Top Players\n§8#1 of a stat or score",
        { formValues: [statChoices().keys.indexOf("kills"), 0, "", 0, 0, false, 3] },
        "§8Player\n§8per-player only", // the grey category explains itself ...
        CANCEL, // ... and closing it ends the flow
    ]);
    const def = newest();
    assert.equal(def.name, "Welcome");
    assert.deepEqual(def.pos, { x: 0, y: 65, z: 0 }, "placed exactly where the admin stood");
    assert.deepEqual(def.lines, ["§7Hello there", "§6Online: §f{online}", "§6Top Kills: §f{top:kills} §8(§f{topvalue:kills}§8)"]);
    assert.equal(ents(def.id).length, 1, "one entity, spawned at once");
    const lines = tagOf(def.id).split("\n").map(plain);
    assert.deepEqual(lines, ["Premium Skygen", "Hello there", `Online: ${world.getAllPlayers().length}`, "Top Kills: Killer (12)"]);
});

test("a leaderboard is created from its form; an automatic title follows the chosen stat", async () => {
    const choices = statChoices();
    await floating(["§2+ Leaderboard", { formValues: ["Top Money", choices.keys.indexOf("kills"), 0, 5, "Top Money", 0, 10] }, CANCEL]);
    const def = newest();
    assert.equal(def.kind, "board");
    assert.equal(def.name, "Top Kills", "the untouched name followed the stat");
    assert.equal(def.header.text, "Top Kills");
    assert.equal(def.board.count, 5);
    assert.deepEqual(tagOf(def.id).split("\n").map(plain), ["Top Kills", "1. Killer - 12", "2. Miner - 3"]);
});

test("an objective leaderboard sorts by score, names fake players, and can sort lowest-first", async () => {
    const i = statChoices().keys.indexOf("obj:coins");
    assert.ok(i > 0, "the world's objective is in the dropdown");
    await floating(["§2+ Leaderboard", { formValues: ["Coins", i, 0, 10, "Richest Coins", 0, 10] }, CANCEL]);
    const def = newest();
    assert.equal(def.board.key, "obj:coins");
    assert.deepEqual(tagOf(def.id).split("\n").map(plain), ["Richest Coins", "1. #bank - 900", "2. Killer - 50", "3. Zed - 10"]);
    const asc = holo.createDisplay({ kind: "board", dim: OW, pos: { x: 3, y: 65, z: 0 }, board: { ...render.defaultBoard("obj:coins", 3), order: "asc" } });
    assert.deepEqual(tagOf(asc.def.id).split("\n").map(plain).slice(1), ["1. Zed - 10", "2. Killer - 50", "3. #bank - 900"]);
});

test("objective participants: offline players keep their remembered name, entities use their name tag", async () => {
    const olly = join("Olly", { x: 1, y: 65, z: 1 });
    olly.scoreboardIdentity = { id: 7, type: ScoreboardIdentityType.Player, displayName: "Olly" };
    const obj = world.scoreboard.addObjective("wins", "Wins");
    const pid = (id, displayName, extra = {}) => ({ id, type: ScoreboardIdentityType.Player, displayName, isValid: true, getEntity: () => undefined, ...extra });
    obj.getScores = () => [
        { participant: pid(7, "commands.scoreboard.players.offlinePlayerName"), score: 30 },
        { participant: pid(8, "commands.scoreboard.players.offlinePlayerName"), score: 20 },
        { participant: { id: 9, type: ScoreboardIdentityType.FakePlayer, displayName: "#season", getEntity: () => undefined }, score: 40 },
        { participant: { id: 10, type: ScoreboardIdentityType.Entity, displayName: "-4294967295", getEntity: () => ({ nameTag: "", typeId: "minecraft:armor_stand" }) }, score: 5 },
        { participant: pid(11, "ignored", { getEntity: () => killer }), score: 1 },
    ];
    __harness.runTicks(101); // the online-name pass runs at most every 100 ticks
    const made = holo.createDisplay({ kind: "board", dim: OW, pos: { x: 4, y: 65, z: 0 }, board: render.defaultBoard("obj:wins", 10) });
    __harness.removePlayer(olly); // Olly goes offline: only the remembered name is left
    assert.ok(["same", "written"].includes(holo.refreshDisplay(made.def.id)));
    assert.deepEqual(tagOf(made.def.id).split("\n").map(plain).slice(1), [
        "1. #season - 40",
        "2. Olly - 30",
        "3. (offline player) - 20",
        "4. Armor Stand - 5",
        "5. Killer - 1",
    ]);
});

test("shared placeholders render; per-player ones stay as typed and the preview says why", async () => {
    addMoney(killer, 5000, false);
    __harness.runTicks(401); // the hud's richest-player cache is 20 s
    const made = holo.createDisplay({
        kind: "text",
        dim: OW,
        pos: { x: 8, y: 65, z: 0 },
        lines: ["{online}|{day}|{clock}", "{richest} {currency}{richestmoney}", "{top:money}={topvalue:money}", "{score:coins:#bank}", "{rulestitle}", "{rules}", "{kills}"],
    });
    const lines = tagOf(made.def.id).split("\n").map(plain);
    assert.match(lines[0], /^\d+\|\d+\|\d\d:\d\d$/);
    assert.match(lines[1], /^Killer \$[\d,]+$/);
    assert.match(lines[2], /^Killer=\$[\d,]+$/);
    assert.equal(lines[3], "900");
    assert.equal(lines[4], "Server Rules");
    assert.ok(lines.some((l) => l.startsWith("1. No hacking")), "the rules are read from social/rules.js");
    assert.ok(lines.every((l) => l.length <= render.MAX_LINE + 3), "long rules are wrapped");
    assert.equal(lines[lines.length - 1], "{kills}", "a per-player placeholder is left as typed");
    const body = render.previewBody(made.def, render.floatingContext(world.getAllPlayers()));
    assert.match(plain(body), /\{kills\}: per-player value/);
});

// ------------------------------------------------------------------------- managing a display

test("Manage lists nearest first; move here, look-at move, nudge, duplicate, hide/show, delete", async () => {
    const far = holo.createDisplay({ kind: "text", name: "Far Sign", dim: OW, pos: { x: 90, y: 65, z: 0 }, lines: ["far"] }).def;
    const near = holo.createDisplay({ kind: "text", name: "Near Sign", dim: OW, pos: { x: 2, y: 66, z: 0 }, lines: ["near"] }).def;
    const listed = await discover((p) => openManage(p, () => undefined));
    const names = listed.buttons.map((b) => plain(b.text).split("\n")[0]);
    assert.ok(names.indexOf("Near Sign") < names.indexOf("Far Sign"), "nearest first");
    assert.match(plain(listed.buttons[names.indexOf("Far Sign")].text), /Text, 90m away/);

    admin.teleport({ x: 20.5, y: 70, z: -3.25 });
    await page(far.id, ["Move to Where I Stand", CANCEL]);
    assert.deepEqual(far.pos, { x: 20.5, y: 70, z: -3.25 });
    assert.deepEqual(ents(far.id)[0].location, far.pos, "the entity was moved, not respawned");
    assert.equal(ents(far.id).length, 1);

    __harness.setBlock(OW, { x: 30, y: 64, z: 8 }, "minecraft:stone");
    __harness.setAimedBlock(admin, dim.getBlock({ x: 30, y: 64, z: 8 }), "Up");
    await page(far.id, ["Move to Target Block", CANCEL]);
    assert.deepEqual(far.pos, { x: 30.5, y: 65, z: 8.5 }, "on top of the looked-at block, centred");

    await page(far.id, ["Nudge Up / Down", "Up 1 block", "Down 0.25", CANCEL]);
    assert.equal(far.pos.y, 65.75);
    assert.equal(ents(far.id)[0].location.y, 65.75);

    const before = holo.listDisplays().length;
    await page(near.id, ["Duplicate Here", CANCEL]);
    const copy = newest();
    assert.equal(holo.listDisplays().length, before + 1);
    assert.equal(copy.name, "Near Sign copy");
    assert.deepEqual(copy.lines, ["near"]);
    assert.equal(ents(copy.id).length, 1);

    await page(near.id, ["Hide\n§8Keep it, just not shown", CANCEL]);
    assert.equal(near.hidden, true);
    assert.equal(ents(near.id).length, 0, "hidden = no entity");
    __harness.runTicks(250);
    assert.equal(ents(near.id).length, 0, "and it is not respawned");
    await page(near.id, ["Show\n§8Back into the world", CANCEL]);
    assert.equal(ents(near.id).length, 1);

    await page(near.id, ["§cDelete", { selection: 1 }]);
    assert.equal(holo.getDisplay(near.id), undefined);
    assert.equal(ents(near.id).length, 0);
    await page(copy.id, ["Rename", { formValues: ["Renamed Copy"] }, CANCEL]);
    assert.equal(holo.getDisplay(copy.id).name, "Renamed Copy");
});

test("presets place at the looked-at block when Placement is switched", async () => {
    __harness.setBlock(OW, { x: 12, y: 64, z: 12 }, "minecraft:stone");
    __harness.setAimedBlock(admin, dim.getBlock({ x: 12, y: 64, z: 12 }), "Up");
    await floating(["Placement: Where I stand\n§8Tap to switch", "§2+ From a Preset", "Top Money\n§8The ten richest players", { selection: 1 }, CANCEL]);
    const def = newest();
    assert.equal(def.board.key, "money");
    assert.deepEqual(def.pos, { x: 12.5, y: 65, z: 12.5 });
    await floating(["Placement: Target block\n§8Tap to switch", CANCEL]); // back to "where I stand"
    await floating(["§2+ From a Preset", "Rules Sign\n§8Live copy of your rules", { selection: 1 }, CANCEL]);
    assert.match(plain(tagOf(newest().id)), /Server Rules\n-+\n1\. No hacking/);
});

test("leaderboard style: rank numbers off, podium colours, decoration line, 50-row cap", async () => {
    const def = holo.createDisplay({ kind: "board", dim: OW, pos: { x: 14, y: 65, z: 0 }, board: render.defaultBoard("kills", 3) }).def;
    await page(def.id, ["Leaderboard Style\n§8colours, ranks, effects", { formValues: [0, true, 0, 2, 4, false, 7, 3, 0, 3, 2, 5] }, CANCEL]);
    const lines = tagOf(def.id).split("\n");
    assert.equal(plain(lines[1]), "=".repeat("Top Kills".length + 2), "decoration line under the title");
    assert.equal(lines[2].replace(/§r$/, ""), "§aKiller §8- §b12", "no rank number; 1st place in its own colour; value colour");
    assert.equal(holo.createLeaderboard("money", OW, { x: 15, y: 65, z: 0 }, 100000).def.board.count, render.MAX_ROWS);
});

// ------------------------------------------------------------------------------- robustness

test("a killed entity respawns exactly once; duplicates are removed; the far copy after a move is dropped", () => {
    const def = holo.createDisplay({ kind: "text", dim: OW, pos: { x: 40, y: 65, z: 40 }, lines: ["alive"] }).def;
    const first = ents(def.id)[0];
    first.kill();
    __harness.runTicks(300);
    assert.equal(ents(def.id).length, 1, "back, and only once");
    assert.notEqual(ents(def.id)[0], first);
    assert.equal(plain(tagOf(def.id)), "alive");
    const extra = __harness.spawnEntity("sg:hologram", OW, { x: 41, y: 65, z: 40 });
    extra.addTag(`sgholo:${def.id}`);
    __harness.runTicks(250);
    assert.equal(ents(def.id).length, 1, "the duplicate is gone");
    assert.equal(extra.isValid, false, "the farther one was removed");
});

test("other modules' sg:hologram labels are never touched; our orphans are", () => {
    const crate = __harness.spawnEntity("sg:hologram", OW, { x: 50, y: 65, z: 50 });
    crate.addTag("sgcrate");
    crate.addTag("sgcrate:x");
    crate.nameTag = "Crate";
    const mine = __harness.spawnEntity("sg:hologram", OW, { x: 51, y: 65, z: 50 });
    mine.addTag("sgmine:y");
    const untagged = __harness.spawnEntity("sg:hologram", OW, { x: 52, y: 65, z: 50 });
    const ghost = __harness.spawnEntity("sg:hologram", OW, { x: 53, y: 65, z: 50 });
    ghost.addTag("sgholo:no_such_display");
    const bare = __harness.spawnEntity("sg:hologram", OW, { x: 54, y: 65, z: 50 });
    bare.addTag("sgholo");
    __harness.runTicks(700); // several audits of every dimension
    assert.equal(crate.isValid, true, "crate label kept");
    assert.equal(crate.nameTag, "Crate", "and not renamed");
    assert.equal(mine.isValid, true, "mine label kept");
    assert.equal(untagged.isValid, true, "an untagged entity is not ours to delete");
    assert.equal(ghost.isValid, false, "our orphan (unknown id) removed");
    assert.equal(bare.isValid, false, "our orphan (family tag, no id) removed");
});

test("a refresh writes the name tag only when the text changed", () => {
    const def = holo.createDisplay({ kind: "board", dim: OW, pos: { x: 60, y: 65, z: 0 }, board: { ...render.defaultBoard("mined", 5), every: 5 } }).def;
    const writes = spyWrites(ents(def.id)[0]);
    __harness.runTicks(600);
    assert.equal(writes.length, 0, "thirty seconds of refreshes, nothing changed, nothing written");
    setBoardValue(miner, "mined", 901);
    __harness.runTicks(120);
    assert.equal(writes.length, 1, "one change, one write");
    assert.match(plain(writes[0]), /Miner - 901/);
});

test("an unloaded chunk is skipped (no spawn, no write) and caught up once it loads", () => {
    const def = holo.createDisplay({ kind: "board", dim: OW, pos: { x: 500, y: 65, z: 500 }, board: { ...render.defaultBoard("kills", 3), every: 5 } }).def;
    const writes = spyWrites(ents(def.id)[0]);
    __harness.markUnloaded(OW, 31, 31);
    setBoardValue(killer, "kills", 13);
    __harness.runTicks(400);
    assert.equal(writes.length, 0, "nothing written while unloaded");
    const born = holo.createDisplay({ kind: "text", dim: OW, pos: { x: 505, y: 65, z: 505 }, lines: ["late"] }).def;
    assert.equal(ents(born.id).length, 0, "nothing spawned into an unloaded chunk");
    __harness.markLoaded(OW, 31, 31);
    __harness.runTicks(160);
    assert.equal(writes.length, 1, "caught up after loading");
    assert.match(plain(writes[0]), /Killer - 13/);
    assert.equal(ents(born.id).length, 1, "spawned once its chunk loaded");
});

test("title animation: one frame a second at most, only changed frames written, nothing while unloaded", () => {
    const def = holo.createDisplay({ kind: "board", dim: OW, pos: { x: 70, y: 65, z: 0 }, header: { text: "Top Kills", color: "§6", bold: true, anim: "blink" }, board: render.defaultBoard("kills", 3) }).def;
    const writes = spyWrites(ents(def.id)[0]);
    __harness.runTicks(200);
    assert.ok(writes.length >= 9 && writes.length <= 11, `blink writes once a second (got ${writes.length} in 10 s)`);
    assert.ok(writes.some((w) => w.startsWith("§8§lTop Kills")) && writes.some((w) => w.startsWith("§6§lTop Kills")));
    def.header.anim = "shine";
    holo.saveDisplay(def);
    writes.length = 0;
    __harness.runTicks(400);
    assert.ok(writes.length > 0 && writes.length < 20, `shine skips the frames with no glint (got ${writes.length} in 20 s)`);
    __harness.markUnloaded(OW, 4, 0);
    writes.length = 0;
    __harness.runTicks(200);
    assert.equal(writes.length, 0, "an unloaded display is not animated");
    __harness.markLoaded(OW, 4, 0);
});

test("name tags are capped at a line boundary instead of throwing", () => {
    const long = Array.from({ length: 30 }, (_, i) => `§7${String(i).padStart(2, "0")} ${"x".repeat(190)}`);
    const def = holo.createDisplay({ kind: "text", dim: OW, pos: { x: 80, y: 65, z: 0 }, lines: long }).def;
    const tag = tagOf(def.id);
    assert.ok(tag.length <= render.MAX_TAG_CHARS, `tag is ${tag.length} characters`);
    assert.ok(tag.split("\n").length <= render.MAX_TAG_LINES);
    assert.ok(tag.endsWith("§8..."), "the cut is marked");
});

test("/holo and /leaderboard still work as shortcuts", async () => {
    admin.teleport({ x: 0, y: 65, z: 0 });
    __harness.clearExceptions();
    __harness.runCommand(admin, 'holo create signA "Hello\\nWorld"');
    __harness.runTicks(2);
    assert.deepEqual(holo.getDisplay("signA").lines, ["Hello", "World"]);
    __harness.runCommand(admin, 'holo edit signA "Bye"');
    __harness.runCommand(admin, "holo move signA");
    __harness.runTicks(2);
    assert.equal(plain(tagOf("signA")), "Bye");
    assert.deepEqual(holo.getDisplay("signA").pos, { x: 0, y: 65, z: 0 });
    __harness.runCommand(admin, "leaderboard kills 4");
    __harness.runTicks(2);
    assert.equal(newest().board.key, "kills");
    assert.equal(newest().board.count, 4);
    __harness.runCommand(admin, "leaderboard objective 5 coins");
    __harness.runTicks(2);
    assert.equal(newest().board.key, "obj:coins");
    __harness.runCommand(admin, "holo delete signA");
    __harness.runTicks(2);
    assert.equal(holo.getDisplay("signA"), undefined);
    assert.equal(ents("signA").length, 0);
    assert.deepEqual(__harness.getExceptions(), []);
});

// ---------------------------------------------------------------------------- per-tick cost

test("per-tick cost with 30 displays and 40 players (reported), never more than PER_TICK rebuilds a tick", () => {
    for (const d of [...holo.listDisplays()]) holo.deleteDisplay(d.id);
    const players = Array.from({ length: 40 }, (_, i) => join(`P${String(i).padStart(2, "0")}`, { x: i, y: 65, z: 100 }));
    players.forEach((p, i) => {
        for (const [k, v] of Object.entries({ kills: i * 3, deaths: i, mined: i * 97, playtime: i * 600, bestStreak: i % 7, earned: i * 1000, duelWins: i % 5 })) setBoardValue(p, k, v);
        addMoney(p, 1000 * (i + 1), false);
        coins.setScore(p, i * 11);
    });
    const keys = ["money", "networth", "kills", "deaths", "mined", "playtime", "bestStreak", "earned", "gens", "duelWins", "bounty", "obj:coins"];
    for (let i = 0; i < 20; i++) {
        const key = keys[i % keys.length];
        holo.createDisplay({ kind: "board", dim: OW, pos: { x: i * 4, y: 66, z: 120 }, board: { ...render.defaultBoard(key, 10), order: i >= 12 ? "asc" : "desc", every: 5 + (i % 4) * 5 } });
    }
    for (let i = 0; i < 10; i++) {
        holo.createDisplay({ kind: "text", dim: OW, pos: { x: i * 4, y: 66, z: 130 }, header: { text: "{server}" }, lines: ["§7Online: §f{online}", "§7Time: §f{clock} §8day {day}", "§7Richest: §f{richest}", "§7Top: §f{top:kills}", "§7Bank: §f{score:coins:#bank}"] });
    }
    assert.equal(holo.listDisplays().length, 30);
    const measure = (label) => {
        Object.assign(sync.syncStats, { ticks: 0, rebuilt: 0, writes: 0, animWrites: 0, maxRebuiltInTick: 0, totalMs: 0, maxMs: 0 });
        sync.setProfiler(() => performance.now());
        __harness.runTicks(1200);
        sync.setProfiler(undefined);
        const s = { ...sync.syncStats };
        console.log(
            `  ${label}: ${s.ticks} ticks, avg ${(s.totalMs / s.ticks).toFixed(4)} ms/tick, max ${s.maxMs.toFixed(3)} ms, ` +
                `${s.rebuilt} rebuilds (max ${s.maxRebuiltInTick} in one tick), ${s.writes} name-tag writes (${s.animWrites} animation)`,
        );
        assert.ok(s.maxRebuiltInTick <= sync.PER_TICK, "the per-tick rebuild budget holds");
        return s;
    };
    const still = measure("30 displays, 40 players, no animation");
    const anims = ["blink", "wave", "shine"];
    holo.listDisplays().filter((d) => d.kind === "board").forEach((d, i) => {
        d.header.anim = anims[i % 3];
        holo.saveDisplay(d);
    });
    const animated = measure("same, 20 boards animated");
    console.log(`  animation adds ${((animated.totalMs - still.totalMs) / animated.ticks).toFixed(4)} ms/tick on average`);
    assert.ok(animated.animWrites > 0);
    assert.equal(holo.listDisplays().reduce((n, d) => n + ents(d.id).length, 0), 30, "one entity per display after a minute");
});

// ------------------------------------------------------------- restart, migration, delete all

test("a script reload adopts the entities (no duplicates) and migrates first-system records", async () => {
    const before = holo.listDisplays().map((d) => d.id);
    // What the first hologram system left in a world: its records and its tagged entities.
    const old = [
        { id: "oldtext", dim: OW, pos: { x: 200.3, y: 65, z: 0.7 }, text: "§aOld line 1\n§7Old line 2" },
        { id: "money_old", dim: OW, pos: { x: 204, y: 65, z: 0 }, board: { key: "money", count: 5 } },
    ];
    for (const o of old) {
        const e = __harness.spawnEntity("sg:hologram", OW, o.pos);
        e.addTag(`sgholo:${o.id}`);
        e.nameTag = o.text ?? "§l§6★ Top Balance ★";
    }
    __harness.fireShutdown(); // Stores flush, as on a real shutdown
    saveJSON("holograms", [...loadJSON("holograms", []), ...old]);
    __harness.reloadScripts();
    const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=2");
    await import("../../BP/scripts/world/index.js?sgreload=2");
    const holo2 = await import("../../BP/scripts/world/holograms.js?sgreload=2");
    __harness.fireWorldLoad();
    modules2.getModule("world").init();
    __harness.runTicks(400);
    for (const id of before) assert.equal(ents(id).length, 1, `display ${id}: still exactly one entity`);
    const text = holo2.getDisplay("oldtext");
    assert.equal(text.v, 2);
    assert.deepEqual(text.lines, ["§aOld line 1", "§7Old line 2"]);
    assert.equal(tagOf("oldtext"), "§aOld line 1\n§7Old line 2", "migrated text looks exactly as before");
    const board = holo2.getDisplay("money_old");
    assert.equal(board.kind, "board");
    assert.equal(board.board.count, 5);
    assert.equal(ents("money_old").length, 1, "the old entity was adopted, not duplicated");
    assert.match(plain(tagOf("money_old")), /^Top Money\n1\. /);
    assert.ok(loadJSON("holograms", []).every((r) => r.v === 2), "the migration was saved back");

    // Delete everything in this dimension from the Manage screen; a Nether display survives.
    const nether = holo2.createDisplay({ kind: "text", dim: "minecraft:nether", pos: { x: 0, y: 70, z: 0 }, lines: ["nether"] }).def;
    const n = holo2.listDisplays().filter((d) => d.dim === OW).length;
    const menu2 = await import("../../BP/scripts/world/floating_menu.js?sgreload=2");
    const ui2 = await import("../../BP/scripts/core/ui.js?sgreload=2");
    answer([`§cDelete All (${n})\n§8in this dimension`, { selection: 1 }, CANCEL]);
    ui2.flow(admin, (p) => menu2.openManage(p, () => undefined));
    await settle();
    assert.deepEqual(holo2.listDisplays().map((d) => d.id), [nether.id]);
    const ours = dim.getEntities({ type: "sg:hologram" }).filter((e) => e.getTags().some((t) => t.startsWith("sgholo")));
    assert.equal(ours.length, 0, "no overworld display entity left");
});

await run();

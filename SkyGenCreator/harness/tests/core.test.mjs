// Unit tests for ROOT/BP/scripts/core/* against the mock. Run with:
//   node --import ../register.mjs harness/tests/core.test.mjs
import assert from "node:assert/strict";
import { test, run, assertThrows } from "./lib.mjs";
import { world, system, __harness } from "../mock/server.js";
import { FormCancelationReason, __uiHarness } from "../mock/server-ui.js";

__harness.setBasePhase("normal"); // unit-testing core/* directly - pretend the world already loaded

const { loadJSON, saveJSON, Store } = await import("../../BP/scripts/core/db.js");
const { settings, setSetting, DEFAULTS } = await import("../../BP/scripts/core/settings.js");
const { isAdmin, isBuilder, hasPermission } = await import("../../BP/scripts/core/perm.js");
const { getMoney, setMoney, addMoney, takeMoney, canAfford, initMoney, MAX_MONEY } = await import("../../BP/scripts/core/money.js");
const { getStat, addStat, topOf, initStats } = await import("../../BP/scripts/core/stats.js");
const { command, listCommands, usageOf, registerAll } = await import("../../BP/scripts/core/cmd.js");
const { PRIORITY, onBreakBefore } = await import("../../BP/scripts/core/events.js");
const { menu, modal } = await import("../../BP/scripts/core/ui.js");

test("db.js: chunked round-trip survives a 100KB value full of multi-byte characters", () => {
    const blob = "§".repeat(50000); // "§" == "§", 2 bytes in UTF-8, well over one 10000-char chunk
    saveJSON("bigblob", { blob, n: 42 });
    const back = loadJSON("bigblob", null);
    assert.equal(back.blob.length, blob.length);
    assert.equal(back.blob, blob);
    assert.equal(back.n, 42);
});

test("Store: writes are debounced, then flushed either by the timer or by shutdown", () => {
    const s = new Store("counter", () => ({ n: 0 }));
    s.data.n = 7;
    s.save();
    assert.equal(loadJSON("counter", { n: -1 }).n, -1, "should not be persisted yet - the flush is debounced ~40 ticks");
    __harness.fireShutdown(); // db.js flushes everything immediately on shutdown
    assert.equal(loadJSON("counter", { n: -1 }).n, 7);

    const s2 = new Store("counter2", () => ({ n: 0 }));
    s2.data.n = 9;
    s2.save();
    __harness.runTicks(41);
    assert.equal(loadJSON("counter2", { n: -1 }).n, 9, "the periodic flush timer should have fired by tick 41");
});

test("settings.js: stored values merge over DEFAULTS and persist", () => {
    assert.equal(settings().serverName, DEFAULTS.serverName);
    setSetting("serverName", "§bTest Realm");
    assert.equal(settings().serverName, "§bTest Realm");
    assert.equal(settings().currency, DEFAULTS.currency, "unrelated defaults must be untouched");
    // setSetting()'s write is debounced through the same Store as everything else - flush before
    // checking what a fresh process would read back from world storage
    __harness.fireShutdown();
    assert.equal(loadJSON("settings", {}).serverName, "§bTest Realm");
});

test("perm.js: admin/builder resolution follows tags and the operator flag", () => {
    const op = __harness.addPlayer({ name: "OpPlayer", op: true });
    const tagged = __harness.addPlayer({ name: "TaggedBuilder", op: false });
    const nobody = __harness.addPlayer({ name: "Rando", op: false });
    tagged.addTag(settings().builderTag);
    assert.equal(isAdmin(op), true, "operators are admins by default (opsAreAdmins)");
    assert.equal(isBuilder(op), true, "every admin is a builder");
    assert.equal(isBuilder(tagged), true);
    assert.equal(isAdmin(tagged), false);
    assert.equal(isBuilder(nobody), false);
    assert.equal(hasPermission(nobody, "any"), true);
    assert.equal(hasPermission(nobody, "builder"), false);
    assert.equal(hasPermission(op, "admin"), true);
});

test("money.js: add/take, and the scoreboard mirror in each of its three modes", () => {
    initMoney();
    const p = __harness.addPlayer({ name: "Payer", op: false });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    assert.equal(getMoney(p), DEFAULTS.startingBalance);

    addMoney(p, 500);
    assert.equal(getMoney(p), DEFAULTS.startingBalance + 500);
    assert.equal(takeMoney(p, 10_000_000), false, "cannot take more than the balance");
    assert.equal(takeMoney(p, 100), true);
    assert.equal(getMoney(p), DEFAULTS.startingBalance + 400);

    __harness.runTicks(20); // money.mirror runs every(20, ...)
    const obj = world.scoreboard.getObjective(settings().moneyObjective);
    assert.equal(obj.getScore(p), getMoney(p), "pack -> scoreboard mirror");

    // DEFAULT ("write"): an outside edit to the score is overwritten, NOT read back as a deposit.
    // This is what stops another add-on (or one stray /scoreboard players set @a sg_money 0)
    // rewriting every balance on the server.
    assert.equal(settings().moneyMirror, "write", "the safe mirror mode is the default");
    const held = getMoney(p);
    obj.setScore(p, held + 250);
    __harness.runTicks(20);
    assert.equal(getMoney(p), held, "an outside score edit must not change the balance in write mode");
    assert.equal(obj.getScore(p), held, "and the objective is put back to the real balance");

    // Opt-in "two-way" still reads outside edits back as a deposit, for command-block economies.
    setSetting("moneyMirror", "two-way");
    __harness.runTicks(20);
    obj.setScore(p, obj.getScore(p) + 250);
    __harness.runTicks(20);
    assert.equal(getMoney(p), held + 250, "scoreboard -> pack mirror when two-way is on");
    setSetting("moneyMirror", "write");
});

test("money.js: NaN, Infinity and absurd amounts cannot enter a balance", () => {
    const p = __harness.addPlayer({ name: "Breaker", op: false });
    setMoney(p, 1000);

    for (const bad of [NaN, Infinity, -Infinity, undefined, "500", null]) {
        setMoney(p, bad);
        assert.equal(getMoney(p), 1000, `setMoney(${String(bad)}) must change nothing`);
        addMoney(p, bad, false);
        assert.equal(getMoney(p), 1000, `addMoney(${String(bad)}) must change nothing`);
        assert.equal(takeMoney(p, bad), false, `takeMoney(${String(bad)}) must refuse`);
        assert.equal(getMoney(p), 1000);
    }

    // Money has cents; above $90 trillion x 100 cents stop being exact, so the economy caps there.
    setMoney(p, 1e21);
    assert.equal(getMoney(p), MAX_MONEY, "an absurd balance is clamped, not stored as 1e21");
    assert.ok(Number.isSafeInteger(getMoney(p) * 100), "a balance is always a safe whole number of cents");

    setMoney(p, -50);
    assert.equal(getMoney(p), 0, "a balance never goes negative");
    setMoney(p, 12.7);
    assert.equal(getMoney(p), 12.7, "cents are kept");
    setMoney(p, 12.705);
    assert.equal(getMoney(p), 12.71, "anything finer than a cent is rounded to the nearest cent");
});

test("stats.js: counters accumulate and topOf ranks them, including offline snapshots", () => {
    initStats();
    const a = __harness.addPlayer({ name: "Miner" });
    const b = __harness.addPlayer({ name: "Slacker" });
    addStat(a, "mined", 30);
    addStat(b, "mined", 5);
    assert.equal(getStat(a, "mined"), 30);
    __harness.runTicks(100); // stats.flush runs every(100, ...)
    const top = topOf("mined", 5);
    assert.deepEqual(
        top.map((r) => r.name),
        ["Miner", "Slacker"],
    );
});

test("cmd.js: registers under the sg: namespace and enforces the engine's own permission level", () => {
    command({ name: "coreinfo", description: "test", params: [] }, (ctx) => ctx.reply("info"));
    command({ name: "corebuild", description: "builder-only test command", permission: "builder" }, (ctx) => ctx.reply("built"));
    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    assert.equal(__harness.getWarnings().filter((w) => w.includes("could not register")).length, 0);
    assert.ok(listCommands().some((d) => d.name === "corebuild"));
    assert.equal(usageOf("coreinfo"), "/coreinfo");

    const opBuilder = __harness.addPlayer({ name: "OpBuilder", op: true });
    const taggedBuilder = __harness.addPlayer({ name: "TaggedOnly", op: false });
    taggedBuilder.addTag(settings().builderTag);

    const okResult = __harness.runCommand(opBuilder, "corebuild");
    assert.equal(okResult.status, 0, "an operator must be able to run a builder-permission command");

    const rejected = __harness.runCommand(taggedBuilder, "corebuild");
    // DEFECT WORTH FLAGGING: cmd.js's registerAll() maps every non-"any" permission (both "builder"
    // and "admin") to CommandPermissionLevel.GameDirectors, which the engine only grants to real
    // operators - so a builder-tagged, non-op player is rejected by the ENGINE before SkyGen's own
    // tag-based hasPermission() ever runs. The builderTag system silently does nothing for anyone
    // invoking WorldEdit-style commands by slash command unless they are also a server operator.
    assert.equal(rejected.status, 1, "documents the current (likely unintended) engine-level rejection");
});

test("events.js: the shared before-chain runs in priority order and a claim stops it", () => {
    const order = [];
    onBreakBefore(PRIORITY.WAND, () => (order.push("wand"), false), "test.wand");
    onBreakBefore(PRIORITY.GENS, () => (order.push("gens"), true), "test.gens"); // claims
    onBreakBefore(PRIORITY.PROTECT, () => (order.push("protect"), false), "test.protect");
    __harness.setBlock("minecraft:overworld", { x: 20, y: 65, z: 20 }, "minecraft:stone");
    const block = __harness.dimension().getBlock({ x: 20, y: 65, z: 20 });
    const p = __harness.addPlayer({ name: "Breaker" });
    __harness.fireBefore("playerBreakBlock", { player: p, block });
    assert.deepEqual(order, ["wand", "gens"], "protect must not run once gens claims the event");
});

test("ui.js: menu's back button, modal's key mapping, and show() retrying through UserBusy", async () => {
    __uiHarness.clear();
    const p = __harness.addPlayer({ name: "Clicker" });

    let wentBack = false;
    __uiHarness.pick(p, "§l« Back");
    await menu(p, { title: "t", buttons: [{ text: "Only" }], back: () => (wentBack = true) });
    assert.equal(wentBack, true);

    __uiHarness.respond(p, { formValues: [true, "  hello  "] });
    const res = await modal(p, {
        title: "t",
        fields: [
            { key: "toggleMe", type: "toggle", value: false },
            { key: "textMe", type: "text", value: "" },
        ],
    });
    assert.deepEqual(res, { toggleMe: true, textMe: "hello" });

    __uiHarness.respond(p, { canceled: true, reason: FormCancelationReason.UserBusy });
    __uiHarness.respond(p, { selection: 0 });
    const flowPromise = menu(p, { title: "t", buttons: [{ text: "Only" }] });
    await Promise.resolve();
    await Promise.resolve();
    __harness.runTicks(10); // show() waits system.waitTicks(10) before retrying past UserBusy
    const chosen = await flowPromise;
    assert.equal(chosen.text, "Only", "show() should have retried past the busy chat screen");
});

await run();

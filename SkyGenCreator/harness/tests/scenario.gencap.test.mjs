// No gen cap unless an admin deliberately sets one: maxGensPerPlayer 0 = no limit (the default), an
// old world's stored default of 50 is migrated to 0 exactly once, and every screen that shows or
// edits the limit understands 0. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.gencap.test.mjs
// NOT covered: gens parked in an unloaded portable plot counting against a SET limit (that path is
// scenario.plotguard's; only the "is a limit set at all" gate in front of it changed).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { countOf } = await import("../../BP/scripts/gens/storage.js");
const { myGens } = await import("../../BP/scripts/gens/admin.js");
const { openAdminPanel } = await import("../../BP/scripts/menus.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
// A world from before this change: it stored the old default cap of 50.
setSetting("maxGensPerPlayer", 50);
getModule("gens").init();

const dim = __harness.dimension();
const admin = __harness.addPlayer({ name: "CapAdmin", op: true });
const inv = (who) => who.getComponent("minecraft:inventory").container;

// Place `n` cobblestone gens in a row at z, one egg click each. Returns how many landed.
function placeMany(who, n, z) {
    const before = countOf(who.id);
    inv(who).clearAll();
    inv(who).setItem(0, registry.makeGenEgg("cobblestone", 64));
    who.selectedSlotIndex = 0;
    for (let i = 0; i < n; i++) {
        const under = { x: 1000 + i, y: 63, z };
        dim.setBlockType(under, "minecraft:stone");
        __harness.fireBefore("playerInteractWithBlock", { player: who, block: dim.getBlock(under), dimension: dim, itemStack: inv(who).getItem(0), blockFace: "Up", isFirstEvent: true });
        __harness.runTicks(1);
    }
    return countOf(who.id) - before;
}

async function bodyOf(who, open) {
    const seen = ui.discover(who);
    await open();
    return String((await seen).body);
}

test("a stored 50 (the old default) became 'no limit' at init, and the migration is recorded", () => {
    assert.equal(settings().maxGensPerPlayer, 0);
    assert.equal(settings().genCapMigrated, true);
    assert.equal(registry.maxGens(), 0);
    assert.equal(registry.genLimitText(), "unlimited");
});

test("no limit by default: one player places 60 gens and every one lands", () => {
    const p = __harness.addPlayer({ name: "Sixty", op: false });
    assert.equal(placeMany(p, 60, 0), 60, p.messages.filter((m) => /limit/.test(m)).join(" | "));
    assert.ok(!p.messages.some((m) => /gen limit/.test(m)));
});

test("a limit an admin sets is still enforced", () => {
    setSetting("maxGensPerPlayer", 3);
    try {
        const p = __harness.addPlayer({ name: "Capped", op: false });
        assert.equal(placeMany(p, 4, 10), 3);
        assert.ok(p.messages.some((m) => /gen limit \(§f3/.test(m)), p.messages.join(" | "));
    } finally {
        setSetting("maxGensPerPlayer", 0);
    }
});

test("an admin who chooses 50 later keeps it: the migration never runs twice", () => {
    setSetting("maxGensPerPlayer", 50);
    assert.equal(registry.migrateGenCap(), false, "what init() runs on every later start");
    assert.equal(settings().maxGensPerPlayer, 50);
    assert.equal(registry.genLimitText(), "50");
    setSetting("maxGensPerPlayer", 0);
});

test("{maxgens} reads 'unlimited' with no limit; {gens} is always the count", () => {
    const p = __harness.addPlayer({ name: "HudGens", op: false });
    placeMany(p, 2, 20);
    assert.deepEqual(getModule("gens").hud(p), { gens: 2, maxgens: "unlimited" });
    setSetting("maxGensPerPlayer", 7);
    assert.deepEqual(getModule("gens").hud(p), { gens: 2, maxgens: "7" });
    setSetting("maxGensPerPlayer", 0);
});

test("My Gens shows just the count when there is no limit, 'X of Y' when there is", async () => {
    const p = __harness.addPlayer({ name: "MyGensCap", op: false });
    placeMany(p, 2, 30);
    const free = await bodyOf(p, () => myGens(p, undefined));
    assert.match(free, /You own §f2§7 gens\./);
    assert.ok(!/ of /.test(free.split("\n")[0]), free);
    setSetting("maxGensPerPlayer", 5);
    const capped = await bodyOf(p, () => myGens(p, undefined));
    assert.match(capped, /You own §f2§7 of §f5§7 gens\./);
    setSetting("maxGensPerPlayer", 0);
});

test("Gen settings takes 0 = no limit, and a set number", async () => {
    ui.clear();
    ui.pick(admin, "Gen settings");
    ui.respond(admin, { formValues: ["25", true, false, true, false] });
    ui.respond(admin, { canceled: true }); // back on the Gens menu
    await getModule("gens").adminMenu.open(admin, undefined);
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.equal(registry.maxGens(), 25);
    ui.pick(admin, "Gen settings");
    ui.respond(admin, { formValues: ["0", true, false, true, false] });
    ui.respond(admin, { canceled: true });
    await getModule("gens").adminMenu.open(admin, undefined);
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.equal(registry.maxGens(), 0);
    assert.ok(admin.messages.some((m) => /Gen limit: §funlimited/.test(m)), admin.messages.slice(-2).join(" | "));
});

// The gen limit is set in one place now (Gen settings, a text box): no 500 cap, no step snapping.
test("Gen settings keeps 1000 and 7 exactly, and refuses text that is not a number", async () => {
    for (const [typed, want] of [["1000", 1000], ["7", 7]]) {
        ui.clear();
        ui.pick(admin, "Gen settings");
        ui.respond(admin, { formValues: [typed, true, false, true, false] });
        ui.respond(admin, { canceled: true });
        await getModule("gens").adminMenu.open(admin, undefined);
        assert.equal(ui.takeUnansweredFailure(), null);
        assert.equal(registry.maxGens(), want);
    }
    const from = admin.messages.length;
    ui.pick(admin, "Gen settings");
    ui.respond(admin, { formValues: ["lots", true, false, true, false] });
    ui.respond(admin, { canceled: true });
    await getModule("gens").adminMenu.open(admin, undefined);
    assert.equal(registry.maxGens(), 7, "unchanged");
    assert.ok(admin.messages.slice(from).some((m) => /not a number of gens/.test(m)));
    setSetting("maxGensPerPlayer", 0);
});

test("WorldEdit > Limits (admins) saves the WorldEdit fields and still refuses 0 blocks per tick", async () => {
    await import("../../BP/scripts/we/index.js");
    const { openLimits } = await import("../../BP/scripts/we/limits.js");
    ui.clear();
    ui.respond(admin, { formValues: ["5000", "300", 12, true] });
    await openLimits(admin, () => undefined);
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.equal(settings().weMaxBlocks, 5000);
    assert.equal(settings().weBlocksPerTick, 300);
    const from = admin.messages.length;
    ui.respond(admin, { formValues: ["5000", "0", 12, true] });
    await openLimits(admin, () => undefined);
    assert.ok(admin.messages.slice(from).some((m) => /not a valid number for weBlocksPerTick/.test(m)));
    assert.equal(settings().weBlocksPerTick, 300, "nothing saved");
    assert.equal(typeof openAdminPanel, "function");
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();

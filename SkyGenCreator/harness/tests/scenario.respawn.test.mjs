// Gens respawn at once (the owner: no regrow cooldown). The per-type time is only the auto miner's
// pace: the admin's default miner time, a type's own time, 'every type', and the real
// Admin > Gens > Miner Times screens. (Split out of scenario.blockeggs.test.mjs, which covers the
// egg items and "any block as a gen", to keep both files under 500 lines.) Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.respawn.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
await import("../../BP/scripts/world/index.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const levels = await import("../../BP/scripts/gens/levels.js");
const { setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
const { respawnMenu, typeRowText } = await import("../../BP/scripts/gens/respawn.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["world", "eco", "gens"]) getModule(id).init();

const dim = __harness.dimension();
const admin = __harness.addPlayer({ name: "RespawnAdmin", op: true, location: { x: 0, y: 65, z: 0 } });
const p = __harness.addPlayer({ name: "RespawnPlayer", op: false, location: { x: 0, y: 65, z: 0 } });
const gensAdmin = getModule("gens").adminMenu;
// A gen type an admin made from a block: it follows the default miner time.
assert.equal(registry.ensureBlockType("minecraft:pale_moss_block")?.id, "pale_moss_block");

const said = (who, re, from = 0) => who.messages.slice(from).some((m) => re.test(m));
function mine(who, pos) {
    __harness.fireBefore("playerBreakBlock", { player: who, block: dim.getBlock(pos), dimension: dim });
    dim.setBlockType(pos, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: who, block: dim.getBlock(pos) });
}
function answered() {
    assert.equal(ui.takeUnansweredFailure(), null, "every form must have been answered");
}

test("the default miner time flows through baseTicks; an own time wins; 'every type' switches all; hand-mining never waits", () => {
    const pm = () => registry.getGenType("pale_moss_block");
    registry.setTypeDelay("pale_moss_block", "default");
    assert.equal(levels.baseTicks(pm()), 60, "3 s out of the box");
    registry.setDefaultDelay(50);
    assert.equal(levels.baseTicks(pm()), 50);
    for (const rec of [{}, { l: 5 }]) assert.equal(levels.delayOf(pm(), rec), levels.RESPAWN_TICKS, "hand-mining respawns at once, at any level");
    assert.equal(levels.RESPAWN_TICKS, 1);
    assert.equal(levels.minerSeconds(pm(), 0), (50 / 20) * levels.genOpts().autoMinerSlowdown, "the auto miner follows the miner time");
    assert.equal(levels.minerSeconds(pm(), 1), (Math.round(50 * levels.genOpts().speedFactor) / 20) * levels.genOpts().autoMinerSlowdown, "and levels speed it up");
    // Built-ins keep the time the roster tuned for them (gens/defaults*.js), not the admin default.
    const tuned = (id) => DEFAULT_GEN_TYPES.find((g) => g.id === id).delay;
    for (const id of ["cobblestone", "coal"]) {
        assert.notEqual(tuned(id), 50, `sanity: ${id}'s own time differs from the default set above`);
        assert.equal(levels.baseTicks(registry.getGenType(id)), tuned(id), `${id} keeps its own tuned time`);
    }
    registry.setTypeDelay("pale_moss_block", 100);
    registry.setDefaultDelay(20);
    assert.equal(levels.baseTicks(pm()), 100, "an own time ignores the default");

    const own = registry.getGenTypes().filter((t) => t.mode === "block" && !t.defaultDelay);
    assert.ok(own.length >= 20, "every built-in has its own time");
    const saved = own.map((t) => [t.id, t.delay]);
    assert.equal(registry.useDefaultDelayEverywhere(), own.length, "it reports how many changed");
    assert.ok(registry.getGenTypes().filter((t) => t.mode === "block").every((t) => t.defaultDelay));
    assert.equal(levels.baseTicks(registry.getGenType("coal")), 20);
    assert.equal(levels.baseTicks(pm()), 20);
    for (const [id, delay] of saved) registry.setTypeDelay(id, delay); // back to the tuned times
    registry.setDefaultDelay(60);
});

test("a mined gen is back a tick later whatever its miner time; a wait left over from the old regrow is cut short", () => {
    const pos = { x: 170, y: 64, z: 0 };
    deleteGen(dim, pos);
    dim.setBlockType(pos, "minecraft:pale_moss_block");
    setGen(dim, pos, { t: "pale_moss_block", o: p.id, n: p.name });
    registry.setTypeDelay("pale_moss_block", 20 * 60 * 20); // a 20-minute miner time
    mine(p, pos);
    assert.equal(dim.getBlock(pos).typeId, "minecraft:air", "broken");
    __harness.runTicks(1);
    assert.equal(dim.getBlock(pos).typeId, "minecraft:pale_moss_block", "back one tick later - the miner time does not matter");

    // A world saved while a gen was waiting out the old regrow: its readyAt is far ahead. The sweep
    // treats anything further out than the (1-tick) respawn as stale and brings it back.
    deleteGen(dim, pos);
    dim.setBlockType(pos, "minecraft:air");
    setGen(dim, pos, { t: "pale_moss_block", o: p.id, n: p.name, r: system.currentTick + 20 * 600 });
    __harness.runTicks(41); // two sweeps
    assert.equal(dim.getBlock(pos).typeId, "minecraft:pale_moss_block", "the old long wait is not kept");
    registry.setTypeDelay("pale_moss_block", "default");
    registry.setDefaultDelay(60);
});

test("Admin > Gens > Miner Times: the default, one type's own time, and 'every type'", async () => {
    ui.clear();
    ui.pick(admin, "Miner Times");
    ui.respond(admin, { selection: 0 }); // Default miner time
    ui.respond(admin, { formValues: ["2.5"] });
    ui.respond(admin, { canceled: true }); // back on Miner Times
    await gensAdmin.open(admin, undefined);
    answered();
    assert.equal(registry.defaultDelayTicks(), 50, "2.5 s is stored as 50 ticks");

    ui.pick(admin, typeRowText(registry.getGenType("coal")));
    ui.respond(admin, { formValues: [false, "4"] });
    ui.respond(admin, { canceled: true });
    await respawnMenu(admin, undefined);
    answered();
    assert.equal(levels.baseTicks(registry.getGenType("coal")), 80);

    const from = admin.messages.length;
    ui.respond(admin, { selection: 0 });
    ui.respond(admin, { formValues: ["0.1"] }); // below the 0.25 s floor
    ui.respond(admin, { canceled: true });
    await respawnMenu(admin, undefined);
    answered();
    assert.ok(said(admin, /is not a time between/, from));
    assert.equal(registry.defaultDelayTicks(), 50, "a bad value changes nothing");

    const own = registry.getGenTypes().filter((t) => t.mode === "block" && !t.defaultDelay).length;
    ui.respond(admin, { selection: 1 }); // Default for all types
    ui.respond(admin, { selection: 1 }); // confirm
    ui.respond(admin, { canceled: true });
    await respawnMenu(admin, undefined);
    answered();
    assert.ok(said(admin, new RegExp(`${own}.*now use the default`)), admin.messages.slice(-2).join(" | "));
    assert.equal(levels.baseTicks(registry.getGenType("coal")), 50);
    registry.setTypeDelay("coal", 30);
    registry.setDefaultDelay(60);
});

test("no scheduled callback threw and nothing warned", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
    const warnings = __harness.getWarnings().map(String).filter((w) => /\[SkyGen\]/.test(w) && !/gens: loaded/.test(w));
    assert.deepEqual(warnings, []);
});

await run();

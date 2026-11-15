// Per-tick cost measurements for upkeep/ (Clear Lag, Item Stacker, Mob Stacker, Mines).
// Run from ROOT:  node --import ./harness/register.mjs tools/perf_upkeep.mjs
import { system, ItemStack, __harness } from "../harness/mock/server.js";

const { registerAll } = await import("../BP/scripts/core/cmd.js");
const { getModule } = await import("../BP/scripts/core/modules.js");
await import("../BP/scripts/upkeep/index.js");
const itemstacker = await import("../BP/scripts/upkeep/itemstacker.js");
const mobstacker = await import("../BP/scripts/upkeep/mobstacker.js");
const minesReset = await import("../BP/scripts/upkeep/mines_reset.js");
const store = await import("../BP/scripts/upkeep/store.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("upkeep").init();
const dim = __harness.dimension();

function bench(label, fn, n = 1) {
    fn(); // warm up (JIT + first-call allocation)
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < n; i++) fn();
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    console.log(`${label.padEnd(58)} ${(ms / n).toFixed(3)} ms/call  (${n} call(s), ${ms.toFixed(1)} ms total)`);
}

// ---------------------------------------------------------------------------------------------
// Item Stacker: 300 dropped items (the sweep's own cap), spread so most pairs are NOT within
// radius of each other - the realistic steady state once a busy gen field has already been
// stacked once, where the sweep still has to look at everything but merges little.
// ---------------------------------------------------------------------------------------------
for (let i = 0; i < 300; i++) {
    dim.spawnItem(new ItemStack("minecraft:cobblestone", 1 + (i % 60)), { x: (i % 30) * 3, y: 64, z: Math.floor(i / 30) * 3 });
}
bench("itemstacker.sweepDimension, 300 spread items", () => itemstacker.sweepDimension(dim, 4, true));

// A worst-case cluster: 100 identical, mergeable, overlapping items in one spot.
for (let i = 0; i < 100; i++) dim.spawnItem(new ItemStack("minecraft:dirt", 1), { x: 1000, y: 64, z: 1000 });
bench("itemstacker.sweepDimension, 100-item mergeable cluster", () => itemstacker.sweepDimension(dim, 4, true), 1);
// second pass over what one merge left behind - the steady-state cost after the pile is stacked
bench("itemstacker.sweepDimension, same cluster, already stacked", () => itemstacker.sweepDimension(dim, 4, true));

// ---------------------------------------------------------------------------------------------
// Mob Stacker: 300 mobs (the sweep's own cap), spread so most are not mergeable, plus a worst
// case cluster.
// ---------------------------------------------------------------------------------------------
for (let i = 0; i < 300; i++) {
    __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 2000 + (i % 30) * 3, y: 64, z: 2000 + Math.floor(i / 30) * 3 });
}
const mobSettings = { radius: 6, maxStack: 64, allowTypes: [], denyTypes: [] };
bench("mobstacker.sweepDimension, 300 spread mobs", () => mobstacker.sweepDimension(dim, mobSettings));

for (let i = 0; i < 100; i++) __harness.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 3000, y: 64, z: 3000 });
bench("mobstacker.sweepDimension, 100-mob mergeable cluster", () => mobstacker.sweepDimension(dim, mobSettings), 1);
bench("mobstacker.sweepDimension, same cluster, already stacked", () => mobstacker.sweepDimension(dim, mobSettings));

// ---------------------------------------------------------------------------------------------
// Mines: cost of one budget-sized slice of the reset generator, fast (single block) path vs the
// weighted-mix (block-by-block) path.
// ---------------------------------------------------------------------------------------------
const BUDGET = 4000;

function timeJob(storedPattern, min, max, label) {
    const mine = { name: `perf_${label.replace(/\W+/g, "_")}`, min, max, pattern: storedPattern };
    const t0 = process.hrtime.bigint();
    minesReset.startReset(mine, dim, { budget: BUDGET });
    __harness.runTicks(1);
    while (minesReset.isResetting(mine.name)) __harness.runTicks(1);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const volume = (max.x - min.x + 1) * (max.y - min.y + 1) * (max.z - min.z + 1);
    console.log(`${label.padEnd(58)} ${ms.toFixed(2)} ms total for ${volume} blocks (${((ms / volume) * 1000).toFixed(2)} us/block)`);
}
timeJob([{ id: "minecraft:stone", states: {}, weight: 1 }], { x: 5000, y: -64, z: 5000 }, { x: 5063, y: -1, z: 5063 }, "mine reset, single-block fast path (64^3)");
timeJob(
    [
        { id: "minecraft:stone", states: {}, weight: 70 },
        { id: "minecraft:coal_ore", states: {}, weight: 30 },
    ],
    { x: 5100, y: -64, z: 5100 },
    { x: 5131, y: -33, z: 5131 },
    "mine reset, weighted mix paint path (32^3)",
);

// ---------------------------------------------------------------------------------------------
// Steady-state per-tick cost with everything enabled at once, 40 players standing around, none
// of the sweeps finding much to do (the common case on a quiet server).
// ---------------------------------------------------------------------------------------------
store.setClearlag({ enabled: true, intervalMinutes: 10 });
store.setItemStacker({ enabled: true, radius: 4, intervalSeconds: 5 });
store.setMobStacker({ enabled: true, radius: 6, intervalSeconds: 8, maxStack: 20 });
for (let i = 0; i < 40; i++) __harness.addPlayer({ name: `Perf${i}`, op: false, location: { x: 10 + i, y: 64, z: 10 } });
__harness.runTicks(20); // let every interval land once
const TICKS = 400;
const t0 = process.hrtime.bigint();
__harness.runTicks(TICKS);
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
console.log(`\nupkeep, all four features on, 40 players, quiet world: ${(ms / TICKS).toFixed(3)} ms/tick (${ms.toFixed(1)} ms / ${TICKS} ticks)`);
console.log(`exceptions: ${JSON.stringify(__harness.getExceptions().map(String))}`);

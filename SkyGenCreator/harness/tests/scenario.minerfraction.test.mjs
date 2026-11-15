// The Auto Miner banks the TRUE average of a gen whose break gives a count range with a fractional
// mean (lapis ore 4-9 = 6.5, redstone ore 4-5 = 4.5, the legacy copper ore 2-5 = 3.5): whole items go
// into storage, the unfinished part of one waits in the record (`f`) for the next batch, and Claim
// Storage only ever pays whole items. Before this the amount was floored (6 / 4 / 3), so these gens'
// miners earned 7.7-14% less than the gen is priced at. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.minerfraction.test.mjs
// NOT covered: owner-online (playtime) clock mode - it feeds the same accrue() step.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const { roundMoney } = await import("../../BP/scripts/core/util.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const { editGenType, getGenType } = await import("../../BP/scripts/gens/registry.js");
const { GEN_DROPS } = await import("../../BP/scripts/gens/drops.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
const { claimStorage } = await import("../../BP/scripts/gens/actions.js");
const levels = await import("../../BP/scripts/gens/levels.js");
const { getPrice } = await import("../../BP/scripts/eco/prices.js");
const { sellMultiplier } = await import("../../BP/scripts/eco/sell.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
for (const id of ["eco", "gens"]) getModule(id).init();

let NOW = 1_700_000_000_000;
levels.setWallClock(() => NOW);
const dim = __harness.dimension();
const owner = __harness.addPlayer({ name: "FractionOwner", op: false, location: { x: 300, y: 65, z: 300 } });

function put(pos, typeId) {
    deleteGen(dim, pos);
    dim.setBlockType(pos, getGenType(typeId).block);
    setGen(dim, pos, { t: typeId, o: owner.id, n: owner.name, m: 1 });
    const rec = getGen(dim, pos);
    levels.accrue(rec); // the first look stamps the clock and credits nothing
    return rec;
}
// Jump the wall clock n whole batches of this gen's miner ahead.
const batches = (typeId, n) => (NOW += n * levels.minerSeconds(getGenType(typeId), 0) * 1000);

test("roster: every gen whose drop has a fractional mean stores that mean as productAmount, and productOf keeps it", () => {
    const fractional = DEFAULT_GEN_TYPES.filter((t) => !Number.isInteger((GEN_DROPS[t.id].min + GEN_DROPS[t.id].max) / 2));
    assert.deepEqual(fractional.map((t) => t.id).sort(), ["copper", "lapis", "redstone"], "lapis 4-9, redstone 4-5, legacy copper 2-5");
    for (const t of fractional) {
        const mean = (GEN_DROPS[t.id].min + GEN_DROPS[t.id].max) / 2;
        assert.equal(t.productAmount, mean, `${t.id}: productAmount is the mean`);
        assert.equal(levels.productOf(getGenType(t.id)).amount, mean, `${t.id}: the live type keeps it (registry does not floor it)`);
        assert.ok(Math.abs(t.valuePerBreak - getPrice(t.product) * mean) < 1e-6, `${t.id}: the gen is priced at the same mean`);
    }
    assert.equal(levels.productOf({ productAmount: "junk" }).amount, 1, "nonsense reads as 1");
    assert.equal(levels.productOf({}).amount, 1);
});

test("lapis (6.5 a batch): whole items are stored, the half waits in the record, and nothing is lost over time", () => {
    const pos = { x: 300, y: 64, z: 300 };
    const rec = put(pos, "lapis");
    batches("lapis", 1);
    assert.equal(levels.accrue(rec), 6, "one batch: 6 whole items");
    assert.equal(rec.f, 0.5, "the half item waits");
    batches("lapis", 1);
    assert.equal(levels.accrue(rec), 13, "two batches: 13 = 2 x 6.5");
    assert.equal(rec.f, undefined, "no fraction left over");
    batches("lapis", 3);
    assert.equal(levels.accrue(rec), 32, "five batches: 32 (+ half)");
    assert.equal(rec.f, 0.5);
    batches("lapis", 95);
    assert.equal(levels.accrue(rec), 650, "100 batches bank exactly 100 x 6.5 - the floored amount banked 600");
    assert.ok(Number.isInteger(levels.storedOf(rec)));
});

test("Claim Storage pays whole items only; the fraction survives the claim and completes on the next batch", () => {
    const pos = { x: 302, y: 64, z: 300 };
    const rec = put(pos, "lapis");
    batches("lapis", 3);
    assert.equal(levels.accrue(rec), 19, "3 x 6.5 = 19.5");
    const price = getPrice("minecraft:lapis_lazuli");
    setMoney(owner, 0);
    claimStorage(owner, dim, pos);
    assert.equal(getMoney(owner), roundMoney(19 * price * sellMultiplier(owner)), "paid for 19 items, not 19.5");
    const after = getGen(dim, pos);
    assert.equal(levels.storedOf(after), 0, "storage emptied");
    assert.equal(after.f, 0.5, "the half item is still owed");
    batches("lapis", 1);
    assert.equal(levels.accrue(after), 7, "6.5 + the waiting 0.5 = 7 whole items");
    assert.equal(after.f, undefined);
});

test("redstone ore (4.5) over a long run banks the true average; a full storage keeps no fraction", () => {
    const pos = { x: 304, y: 64, z: 300 };
    const rec = put(pos, "redstone");
    batches("redstone", 99);
    assert.equal(levels.accrue(rec), 445, "99 x 4.5 = 445.5 -> 445 stored");
    assert.equal(rec.f, 0.5);
    batches("redstone", 1);
    assert.equal(levels.accrue(rec), 450, "100 x 4.5, where the floored amount banked 400");
    batches("redstone", 10_000);
    const cap = levels.capacityOf(rec);
    assert.equal(levels.accrue(rec), cap, "capped at the storage size");
    assert.equal(rec.f, undefined, "full: no fraction is kept");
});

test("a whole-number gen never gets a fraction; resetting the accrual (an admin type change, a parked plot) drops it", () => {
    const pos = { x: 306, y: 64, z: 300 };
    const rec = put(pos, "coal");
    batches("coal", 7);
    assert.equal(levels.accrue(rec), 7);
    assert.equal(rec.f, undefined);
    const lapis = put({ x: 308, y: 64, z: 300 }, "lapis");
    batches("lapis", 1);
    levels.accrue(lapis);
    assert.equal(lapis.f, 0.5);
    levels.resetAccrual(lapis);
    assert.equal(lapis.f, undefined, "less than one item, and after a type change it would be the old product's");
});

test("an older world's floored amount (the old type editor saved 6 for lapis with every Save) gives way; a real edit is kept", () => {
    editGenType("lapis", { productAmount: 6, delay: 130 });
    assert.equal(getGenType("lapis").productAmount, 6.5, "the floored 6 was never an admin's choice");
    assert.equal(getGenType("lapis").delay, 130, "the rest of the edit stays");
    editGenType("lapis", { productAmount: 7 });
    assert.equal(getGenType("lapis").productAmount, 7, "a different amount is an admin's and is kept");
    editGenType("lapis", { productAmount: 6.5, delay: DEFAULT_GEN_TYPES.find((t) => t.id === "lapis").delay });
    assert.equal(getGenType("lapis").productAmount, 6.5);
});

test("nothing threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();

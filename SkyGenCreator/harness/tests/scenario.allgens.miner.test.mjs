// EVERY default gen, part 3 of 4: the Auto Miner, Claim Storage and pick-up. For each entry of
// DEFAULT_GEN_TYPES (a loop, no subset) one gen is placed from a real egg, then:
//   buy its Auto Miner (the exact ladder price is taken), jump the wall clock ten batches ahead (like
//   scenario.genmenu does) -> storage holds 10 x productOf(type).amount of productOf(type).id; hand
//   mining is refused while it runs; Claim Storage pays count x sell price x multiplier to the cent and
//   empties it; pick up through the gen's own menu -> an egg of that type carrying the miner; placing
//   that egg again -> the gen is back with its miner.
// Every check collects every failing gen id and asserts once (allgens_lib.mjs Fails). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.allgens.miner.test.mjs
// NOT covered here: levels / storage slots / tiers per gen (their maths is per type price and is
// covered for a few gens by scenario.genmenu and scenario.gentiers), claiming in items mode.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";
import { Fails, gridPos } from "./allgens_lib.mjs";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const { roundMoney } = await import("../../BP/scripts/core/util.js");
await import("../../BP/scripts/eco/index.js");
await import("../../BP/scripts/gens/index.js");
const registry = await import("../../BP/scripts/gens/registry.js");
const { DEFAULT_GEN_TYPES } = await import("../../BP/scripts/gens/defaults.js");
const { getGen } = await import("../../BP/scripts/gens/storage.js");
const { buyAutoMiner, claimStorage } = await import("../../BP/scripts/gens/actions.js");
const { openGenMenu } = await import("../../BP/scripts/gens/menu.js");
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
const owner = __harness.addPlayer({ name: "AllGensOwner", op: false, location: { x: 2000, y: 65, z: 4000 } });
const inv = owner.getComponent("minecraft:inventory").container;
const type = (id) => registry.getGenType(id);
const GENS = DEFAULT_GEN_TYPES.map((g, i) => ({ id: g.id, pos: gridPos(i, { x: 2000, y: 64, z: 4000 }) }));
const live = new Set(); // ids whose gen stands and has a record
const claimed = new Set();

function placeEgg(egg, pos) {
    inv.clearAll();
    inv.setItem(0, egg);
    owner.selectedSlotIndex = 0;
    __harness.fireBefore("playerInteractWithBlock", {
        player: owner,
        block: dim.getBlock({ x: pos.x, y: pos.y - 1, z: pos.z }),
        dimension: dim,
        itemStack: inv.getItem(0),
        blockFace: "Up",
        isFirstEvent: true,
    });
    __harness.runTicks(1);
    return getGen(dim, pos);
}

test("miner: every gen's Auto Miner can be bought at its ladder price and banks 10 batches of its product", () => {
    const f = new Fails("auto miner");
    assert.equal(sellMultiplier(owner), 1, "the claim arithmetic below assumes the default rank/booster");
    for (const g of GENS) {
        const rec = placeEgg(registry.makeGenEgg(g.id, 1), g.pos);
        if (!rec) {
            f.add(g.id, "could not be placed from its egg", owner.messages.at(-1));
            continue;
        }
        live.add(g.id);
        const t = type(g.id);
        const cost = levels.autoMinerCost(t);
        setMoney(owner, roundMoney(cost + 12.34));
        buyAutoMiner(owner, dim, g.pos);
        const after = getGen(dim, g.pos);
        if (!levels.hasAutoMiner(after)) {
            f.add(g.id, "the Auto Miner was not installed", owner.messages.at(-1));
            continue;
        }
        if (getMoney(owner) !== 12.34) f.add(g.id, "charged the wrong amount", `left $${getMoney(owner)}, want $12.34 after $${cost}`);
        const every = levels.minerSeconds(t, 0);
        const want = Math.min(levels.capacityOf(after), 10 * levels.productOf(t).amount);
        NOW += Math.ceil(every * 10) * 1000;
        const got = levels.accrue(after);
        if (got !== want) f.add(g.id, "banked the wrong count", `${got}, want ${want} (${every}s a batch)`);
        if (levels.productOf(t).id !== t.product) f.add(g.id, "banks something other than its product", `${levels.productOf(t).id} vs ${t.product}`);
    }
    f.assert();
});

test("miner: while an Auto Miner runs, the gen cannot be broken by hand", () => {
    const f = new Fails("miner blocks mining");
    const pick = new ItemStack("minecraft:netherite_pickaxe", 1);
    for (const g of GENS) {
        if (!live.has(g.id) || !levels.minerOn(getGen(dim, g.pos) ?? {})) continue;
        const ev = __harness.fireBefore("playerBreakBlock", { player: owner, block: dim.getBlock(g.pos), dimension: dim, itemStack: pick });
        if (!ev.cancel) f.add(g.id, "the block broke with the miner running");
    }
    __harness.runTicks(1);
    f.assert();
});

test("miner: Claim Storage pays count x sell price (to the cent) and empties the storage, for every gen", () => {
    const f = new Fails("claim");
    for (const g of GENS) {
        const rec = getGen(dim, g.pos);
        if (!live.has(g.id) || !rec || !levels.hasAutoMiner(rec)) continue;
        const t = type(g.id);
        const count = levels.accrue(rec);
        const price = getPrice(levels.productOf(t).id);
        setMoney(owner, 0.01);
        owner.messages.length = 0;
        inv.clearAll(); // a product with no sell price (bedrock & co.) is paid out as items
        claimStorage(owner, dim, g.pos);
        const want = roundMoney(0.01 + roundMoney(count * price * sellMultiplier(owner)));
        if (!(count > 0)) f.add(g.id, "nothing was stored to claim");
        if (getMoney(owner) !== want) f.add(g.id, "paid the wrong amount", `$${getMoney(owner) - 0.01} for ${count} x $${price}; ${owner.messages.at(-1) ?? ""}`);
        const left = levels.storedOf(getGen(dim, g.pos));
        if (left !== 0) f.add(g.id, "storage not emptied", left);
        else claimed.add(g.id);
    }
    f.assert();
});

test("miner: every gen picks up through its menu into an egg that carries the miner, and places back with it", async () => {
    const f = new Fails("pick up");
    for (const g of GENS) {
        if (!claimed.has(g.id)) continue;
        inv.clearAll();
        ui.clear();
        ui.pick(owner, "§cPick Up Generator");
        await openGenMenu(owner, dim, g.pos);
        const unanswered = ui.takeUnansweredFailure();
        if (unanswered) f.add(g.id, "the pick-up asked something unexpected", unanswered);
        if (getGen(dim, g.pos)) {
            f.add(g.id, "still standing after Pick Up", owner.messages.at(-1));
            continue;
        }
        if (dim.getBlock(g.pos).typeId !== "minecraft:air") f.add(g.id, "the block was left behind", dim.getBlock(g.pos).typeId);
        const egg = inv.getItem(0);
        if (!egg || registry.eggTypeOf(egg) !== g.id) {
            f.add(g.id, "no egg of this gen came back", egg ? `${egg.typeId} ${registry.eggTypeOf(egg)}` : "empty");
            continue;
        }
        if (registry.eggUpgradesOf(egg)?.m !== 1) f.add(g.id, "the egg lost the Auto Miner", JSON.stringify(registry.eggUpgradesOf(egg)));
        const back = placeEgg(egg, g.pos);
        if (!back) f.add(g.id, "the picked-up egg does not place", owner.messages.at(-1));
        else if (!levels.hasAutoMiner(back)) f.add(g.id, "placed back without its Auto Miner");
        else if (dim.getBlock(g.pos).typeId !== registry.placedBlockOf(type(g.id))) f.add(g.id, "placed back as the wrong block", dim.getBlock(g.pos).typeId);
    }
    ui.clear();
    f.assert();
});

// The upgrade ladders (Auto Miner, speed levels, storage) are priced off the egg price (levels.js
// basePrice). A gen must not get them far cheaper or dearer than what it makes: measured as how many
// minutes of its own L0 Auto Miner output pay for the miner / all speed levels. The sold (USG) gens set
// the range; any gen more than 2x outside it (e.g. a legacy gen with price 0 priced as a $1000 gen)
// fails, with its numbers against the gen its `next` names (the sold gen it is priced like).
test("miner: every gen's upgrades cost about what it earns - Auto Miner and speed levels pay back in the sold gens' range", () => {
    const f = new Fails("upgrade pricing");
    const payback = (t) => {
        const perMin = (60 / levels.minerSeconds(t, 0)) * getPrice(levels.productOf(t).id) * levels.productOf(t).amount;
        const lv = [0, 1, 2, 3, 4].reduce((s, n) => s + levels.levelCost(t, n), 0);
        return { miner: levels.autoMinerCost(t) / perMin, levels: lv / perMin, cost: levels.autoMinerCost(t), lv };
    };
    const sold = DEFAULT_GEN_TYPES.filter((g) => g.price > 0).map((g) => payback(type(g.id)));
    const range = (k) => [Math.min(...sold.map((p) => p[k])), Math.max(...sold.map((p) => p[k]))];
    const [mLo, mHi] = range("miner");
    const [lLo, lHi] = range("levels");
    console.log(`# upgrade pricing: sold gens' Auto Miner pays back in ${Math.round(mLo)}-${Math.round(mHi)} min, 5 speed levels in ${Math.round(lLo)}-${Math.round(lHi)} min`);
    for (const g of DEFAULT_GEN_TYPES) {
        if (g.unobtainable === true && !(getPrice(levels.productOf(type(g.id)).id) > 0)) continue; // no cash output (scenario.unobtainable)
        const me = payback(type(g.id));
        const next = g.next && type(g.next) ? payback(type(g.next)) : undefined;
        const vs = next ? ` (${g.next}: $${next.cost}, ${Math.round(next.miner)} min)` : "";
        if (me.miner < mLo / 2 || me.miner > mHi * 2) f.add(g.id, "Auto Miner price out of line with the gen's output", `$${me.cost} pays back in ${Math.round(me.miner)} min${vs}`);
        if (me.levels < lLo / 2 || me.levels > lHi * 2) f.add(g.id, "speed levels priced out of line with the gen's output", `5 levels $${me.lv} = ${Math.round(me.levels)} min of output`);
    }
    f.assert();
});

test("miner: nothing threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();

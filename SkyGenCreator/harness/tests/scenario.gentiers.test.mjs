// Evolve = tiers (the owner: "when you evolve it it's the same gen just a V2, so it sells for a little
// more, the auto miner is faster"; "V2 to V5, keep levels"). At max level the gen menu offers
// "Evolve to V<n+1>": the SAME gen - type, level, storage slot, Auto Miner and its on/off switch kept -
// one tier up, for a price that doubles every tier (gens/levels.js tierCost: egg x 20 x 2^(tier-1)).
// Each tier above V1 sells its drops +20% (the tier rides in the "From: X Generator V2" lore, read by
// eco/sell.js - Claim Storage pays it too) and runs the Auto Miner +20% faster. The tier survives Pick
// Up and re-placing (the egg's hidden line), and a plot wipe's owed eggs. Old records read as V1.
// The old Evolve (turn into the NEXT gen type) is gone. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.gentiers.test.mjs
// NOT covered: the admin "Levels & Auto Miner" form itself (only genMaxTier's effect is), drop-mode
// machines' tier pace beyond levels.machineTicks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const genitem = await import("../../BP/scripts/core/genitem.js");
await import("../../BP/scripts/gens/index.js");
const { editGenType, getGenType, eggTypeOf, eggUpgradesOf, makeGenEgg, placedBlockOf } = await import("../../BP/scripts/gens/registry.js");
const { setPrice } = await import("../../BP/scripts/eco/prices.js");
const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
const { openGenMenu } = await import("../../BP/scripts/gens/menu.js");
const actions = await import("../../BP/scripts/gens/actions.js");
const levels = await import("../../BP/scripts/gens/levels.js");
const sell = await import("../../BP/scripts/eco/sell.js");
const plotEggs = await import("../../BP/scripts/plots/eggs.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("gens").init();

// Pinned like scenario.genmenu: a $500 coal gen whose coal sells for $4, 1.5 s a batch by hand.
editGenType("coal", { price: 500, delay: 30 });
setPrice("minecraft:coal", 4);
const COAL = () => getGenType("coal");

const dim = __harness.dimension();
let NOW = 1_700_000_000_000;
levels.setWallClock(() => NOW);
const seconds = (s) => (NOW += s * 1000);

const owner = __harness.addPlayer({ name: "TierOwner", op: false, location: { x: 0, y: 65, z: 0 } });
const stranger = __harness.addPlayer({ name: "TierStranger", op: false, location: { x: 0, y: 65, z: 0 } });
const inv = (p) => p.getComponent("minecraft:inventory").container;

function put(pos, extra = {}, block = COAL().block) {
    deleteGen(dim, pos);
    dim.setBlockType(pos, block);
    const rec = { t: "coal", o: owner.id, n: owner.name, ...extra };
    setGen(dim, pos, rec);
    return rec;
}
async function screen(player, pos) {
    const found = ui.discover(player);
    await openGenMenu(player, dim, pos);
    return await found;
}
const texts = async (player, pos) => ((await screen(player, pos)).buttons ?? []).map((b) => b.text);
// Press a button of the panel; `answers` answer what that opens (a confirm), then the panel re-opens.
async function press(player, pos, re, answers = []) {
    const text = (await texts(player, pos)).find((t) => re.test(t));
    assert.ok(text, `no button matching ${re}`);
    ui.clear();
    ui.pick(player, text);
    for (const a of answers) ui.respond(player, a);
    ui.respond(player, { canceled: true }); // the panel it re-opens
    player.messages.length = 0;
    await openGenMenu(player, dim, pos);
    assert.equal(ui.takeUnansweredFailure(), null);
    ui.clear();
    return text;
}
const said = (p, re) => p.messages.some((m) => re.test(m));

test("an old record (no tier) reads as V1: plain names, V1 prices, no Evolve below max level", async () => {
    const pos = { x: 700, y: 64, z: 0 };
    const rec = put(pos, { l: 4 });
    assert.equal(levels.tierOf(rec), 1);
    assert.equal(levels.tierOf({ t: "coal", v: "junk" }), 1, "nonsense reads as V1");
    const form = await screen(owner, pos);
    assert.equal(form.title, "Coal Ore Generator", "no tier in a V1 gen's name");
    assert.ok(!form.buttons.some((b) => /Evolve/.test(b.text)), "L4 of 5: no Evolve yet");
    assert.match(String(form.body), /At level 5 it can Evolve to V2/);
    assert.equal(rec.v, undefined, "looking at it wrote nothing");
});

test("the price: egg x 20, doubling each tier (V2 20P, V3 40P, V4 80P, V5 160P)", () => {
    assert.deepEqual([1, 2, 3, 4].map((t) => levels.tierCost(COAL(), t)), [10000, 20000, 40000, 80000]);
    assert.equal(levels.tierCost(COAL(), 1), levels.levelCost(COAL(), 4), "V2 costs what the last speed level did");
    const unsold = getGenType("bedrock"); // price 0: priced like its `next`, as its levels are
    assert.equal(levels.tierCost(unsold, 1), Math.round(levels.basePrice(unsold) * 20 * 100) / 100);
});

test("at max level: Evolve to V2 (confirm), charged, SAME gen - level, storage slot, miner and switch kept", async () => {
    const pos = { x: 701, y: 64, z: 0 };
    put(pos, { l: 5, s: 2, m: 1, p: 1, c: 10 });
    setMoney(owner, 25000);
    const list = await texts(owner, pos);
    const button = list.find((t) => /Evolve to V2/.test(t));
    assert.ok(button && /10,000/.test(button), list.join(" | "));
    // Cancel on the confirm: nothing happens
    await press(owner, pos, /Evolve to V2/, [{ selection: 0 }]);
    assert.equal(levels.tierOf(getGen(dim, pos)), 1);
    assert.equal(getMoney(owner), 25000);
    // Confirm
    await press(owner, pos, /Evolve to V2/, [{ selection: 1 }]);
    const rec = getGen(dim, pos);
    assert.equal(rec.t, "coal", "still a coal gen");
    assert.equal(levels.tierOf(rec), 2);
    assert.deepEqual([levels.levelOf(rec), levels.storageLevelOf(rec), rec.m, rec.p], [5, 2, 1, 1], "level, slot, miner, OFF switch kept");
    assert.equal(levels.storedOf(rec), 0, "the storage (made at V1) was paid out first");
    assert.equal(getMoney(owner), 25000 - 10000 + 40, "10 coal x $4 (V1 price) went to the owner first");
    assert.ok(said(owner, /Evolved to .*Coal Ore Generator V2/), owner.messages.join("\n"));
    assert.equal(dim.getBlock(pos).typeId, COAL().block, "the block is untouched");
    const form = await screen(owner, pos);
    assert.equal(form.title, "Coal Ore Generator V2");
    assert.match(String(form.body), /Tier: §aV2/);
    assert.match(String(form.body), /Each: §f\$4\.8/, "each coal is worth $4.80 now");
});

test("one tier at a time up to V5, each dearer; then Tier MAX; the admin's max tier stops it earlier", async () => {
    const pos = { x: 702, y: 64, z: 0 };
    put(pos, { l: 5 });
    setMoney(owner, 1_000_000);
    for (const [to, cost] of [[2, 10000], [3, 20000], [4, 40000], [5, 80000]]) {
        const before = getMoney(owner);
        const text = await press(owner, pos, new RegExp(`Evolve to V${to}\\n`), [{ selection: 1 }]);
        assert.ok(text.includes(cost.toLocaleString("en-US")), text);
        assert.equal(levels.tierOf(getGen(dim, pos)), to);
        assert.equal(getMoney(owner), before - cost);
    }
    const list = await texts(owner, pos);
    assert.ok(!list.some((t) => /Evolve/.test(t)), list.join(" | "));
    assert.ok(list.includes("§7Tier MAX (V5)"), list.join(" | "));
    await actions.evolveTier(owner, dim, pos);
    assert.equal(levels.tierOf(getGen(dim, pos)), 5, "no V6");
    setSetting("genMaxTier", 3);
    try {
        const at3 = { x: 703, y: 64, z: 0 };
        put(at3, { l: 5, v: 3 });
        assert.ok(!(await texts(owner, at3)).some((t) => /Evolve/.test(t)), "admin max V3");
        assert.equal(levels.tierOf(getGen(dim, pos)), 5, "a V5 gen is never cut down by a lower max");
    } finally {
        setSetting("genMaxTier", 5);
    }
});

test("refused: below max level, without the money, and for someone else's gen", async () => {
    const pos = { x: 704, y: 64, z: 0 };
    put(pos, { l: 4 });
    setMoney(owner, 1_000_000);
    await actions.evolveTier(owner, dim, pos);
    assert.ok(said(owner, /L5.*before evolving/), owner.messages.join("\n"));
    getGen(dim, pos).l = 5;
    setMoney(owner, 9999);
    owner.messages.length = 0;
    await actions.evolveTier(owner, dim, pos);
    assert.ok(said(owner, /You need .*\$1.* more/), owner.messages.join("\n"));
    assert.equal(getMoney(owner), 9999);
    setMoney(stranger, 1_000_000);
    await actions.evolveTier(stranger, dim, pos);
    assert.ok(said(stranger, /not your gen/));
    assert.equal(levels.tierOf(getGen(dim, pos)), 1);
    assert.deepEqual(await texts(stranger, pos), ["Close"], "a stranger sees no Evolve");
});

test("the confirm's price is the price: evolved or re-priced while it sat open -> refused, nothing charged", async () => {
    const pos = { x: 705, y: 64, z: 0 };
    put(pos, { l: 5 });
    setMoney(owner, 1_000_000);
    // `fn` runs while the "Evolve to V2 for $10,000" confirm is open, then the player presses Evolve.
    const meanwhile = (fn) => ({
        get selection() {
            fn();
            return 1;
        },
    });
    // (a) someone else (an admin, a co-manager) evolved it to V2 meanwhile: the V3 price is never charged
    await press(owner, pos, /Evolve to V2/, [meanwhile(() => (getGen(dim, pos).v = 2))]);
    assert.equal(levels.tierOf(getGen(dim, pos)), 2, "only the other evolve happened");
    assert.equal(getMoney(owner), 1_000_000, "nothing charged");
    assert.ok(said(owner, /V2.* now .*\$20,000.*nothing was charged/), owner.messages.join("\n"));
    // (b) an admin raised the tier cost meanwhile ($20,000 shown, $30,000 now): refused too
    try {
        await press(owner, pos, /Evolve to V3/, [meanwhile(() => setSetting("genTierCostBase", 30))]);
        assert.equal(levels.tierOf(getGen(dim, pos)), 2);
        assert.equal(getMoney(owner), 1_000_000);
        assert.ok(said(owner, /\$30,000.*nothing was charged/), owner.messages.join("\n"));
        // and the price the player DID see is honoured
        await press(owner, pos, /Evolve to V3/, [{ selection: 1 }]);
        assert.equal(levels.tierOf(getGen(dim, pos)), 3);
        assert.equal(getMoney(owner), 1_000_000 - 30000);
    } finally {
        setSetting("genTierCostBase", 20);
    }
    // a direct call with a stale expectation is refused the same way; a matching one goes through
    await actions.evolveTier(owner, dim, pos, { tier: 2, cost: 20000 });
    assert.equal(levels.tierOf(getGen(dim, pos)), 3);
    await actions.evolveTier(owner, dim, pos, { tier: 3, cost: 40000 });
    assert.equal(levels.tierOf(getGen(dim, pos)), 4);
    assert.equal(getMoney(owner), 1_000_000 - 30000 - 40000);
});

test("the Auto Miner runs +20% a tier faster (V5 = +80%)", () => {
    setSetting("genAutoMinerSlowdown", 1); // one batch per 1.5 s at L0, as scenario.genmenu pins it
    try {
        const base = levels.minerSeconds(COAL(), 0);
        assert.equal(base, 1.5);
        for (const [tier, f] of [[2, 1.2], [3, 1.4], [4, 1.6], [5, 1.8]]) {
            assert.ok(Math.abs(levels.minerSeconds(COAL(), 0, tier) - base / f) < 1e-9, `V${tier}`);
        }
        const made = [1, 2, 3, 4, 5].map((v, i) => {
            const rec = put({ x: 710 + i, y: 64, z: 0 }, { m: 1, v });
            levels.accrue(rec); // stamp the clock
            return rec;
        });
        seconds(61);
        assert.deepEqual(made.map((r) => levels.accrue(r)), [40, 48, 56, 65, 73], "61 s at 1.5 s / 1.25 / 1.07 / 0.94 / 0.83");
    } finally {
        setSetting("genAutoMinerSlowdown", 8);
    }
});

test("the lore carries the tier; eco/sell.js pays +20% a tier for it; V1 and untagged are unchanged", () => {
    assert.equal(genitem.genLore("Coal Ore", 2), "§r§7§oFrom: §f§oCoal Ore Generator V2");
    assert.equal(genitem.genLore("Coal Ore", 1), genitem.genLore("Coal Ore"), "V1 is the line it always was");
    const tagged = (n, tier) => genitem.tagGenItem(new ItemStack("minecraft:coal", n), "Coal Ore", tier);
    for (const tier of [1, 2, 3, 4, 5]) {
        const s = tagged(10, tier);
        assert.equal(genitem.genNameOf(s), "Coal Ore", `V${tier} still names its gen`);
        assert.equal(genitem.genTierOf(s), tier);
        assert.equal(sell.priceIdOf(s), "minecraft:coal");
        assert.equal(sell.tierMultiplierOf(s), [1, 1.2, 1.4, 1.6, 1.8][tier - 1]);
    }
    assert.equal(sell.tierMultiplierOf(new ItemStack("minecraft:coal", 1)), 1, "untagged: x1");
    // a name at the 24-character limit keeps its tier: " Generator" makes way
    const long = "Abcdefghij Klmnopqrst Uv";
    const line = genitem.genLore(long, 5);
    assert.ok(line.length <= 50, line);
    const ls = new ItemStack("minecraft:coal", 1);
    ls.setLore([line]);
    assert.deepEqual([genitem.genNameOf(ls), genitem.genTierOf(ls)], [long, 5]);
    // a gen an admin NAMED "... V2" is still V1
    const named = genitem.tagGenItem(new ItemStack("minecraft:coal", 1), "Coal V2", 1);
    assert.deepEqual([genitem.genNameOf(named), genitem.genTierOf(named)], ["Coal V2", 1]);

    const p = __harness.addPlayer({ name: "TierSeller", op: false });
    assert.equal(sell.sellMultiplier(p), 1);
    setMoney(p, 0);
    const res = sell.sellStacks(p, [tagged(10, 1), tagged(10, 2), tagged(10, 5)]);
    assert.equal(res.total, 40 + 48 + 72, "10 coal at $4 x1, x1.2, x1.8");
    assert.equal(getMoney(p), 160);
    // V2 and V1 items do not stack, and /sell hand pays the tier too
    inv(p).clearAll();
    inv(p).setItem(0, tagged(5, 3));
    p.selectedSlotIndex = 0;
    __harness.runCommand(p, "sell hand");
    __harness.runTicks(2);
    assert.equal(getMoney(p), 160 + 28, "5 x $4 x 1.4");
});

test("hand-mined drops of a V3 gen are tagged V3 - vanilla block and gen block alike", () => {
    const pick = new ItemStack("minecraft:netherite_pickaxe", 1);
    // (a) a gen still standing as its vanilla block: the drop entity is collected and re-tagged
    const a = { x: 720, y: 64, z: 0 };
    put(a, { v: 3 });
    inv(owner).clearAll();
    __harness.fireBefore("playerBreakBlock", { player: owner, block: dim.getBlock(a), dimension: dim, itemStack: pick });
    dim.setBlockType(a, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: owner, block: dim.getBlock(a) });
    dim.spawnItem(new ItemStack("minecraft:coal", 1), { x: a.x + 0.5, y: a.y + 0.5, z: a.z + 0.5 });
    __harness.runTicks(3);
    assert.deepEqual(inv(owner).getItem(0)?.getLore(), [genitem.genLore("Coal Ore", 3)]);
    // (b) a gen block: the drop is made in script
    const b = { x: 721, y: 64, z: 0 };
    put(b, { v: 3 }, placedBlockOf(COAL()));
    inv(owner).clearAll();
    const broken = dim.getBlock(b).permutation;
    __harness.fireBefore("playerBreakBlock", { player: owner, block: dim.getBlock(b), dimension: dim, itemStack: pick });
    dim.setBlockType(b, "minecraft:air");
    __harness.fireAfter("playerBreakBlock", { player: owner, block: dim.getBlock(b), brokenBlockPermutation: broken, itemStackBeforeBreak: pick, dimension: dim });
    __harness.runTicks(3);
    const got = inv(owner).getItem(0);
    assert.equal(got?.typeId, "minecraft:coal");
    assert.deepEqual(got.getLore(), [genitem.genLore("Coal Ore", 3)], "From: Coal Ore Generator V3");
    inv(owner).clearAll();
});

test("Claim Storage pays the tier: cash x1.4 at V3, items tagged V3", async () => {
    const pos = { x: 730, y: 64, z: 0 };
    put(pos, { m: 1, c: 100, v: 3 });
    setMoney(owner, 0);
    await press(owner, pos, /Claim Storage/);
    assert.equal(getMoney(owner), 560, "100 coal x $4 x 1.4");
    setSetting("genClaimMode", "items");
    try {
        put(pos, { m: 1, c: 10, v: 3 });
        inv(owner).clearAll();
        await press(owner, pos, /Claim Storage/);
        const got = inv(owner).getItem(0);
        assert.deepEqual([got?.typeId, got?.amount], ["minecraft:coal", 10]);
        assert.deepEqual(got.getLore(), [genitem.genLore("Coal Ore", 3)], "and they sell at V3 later");
        inv(owner).clearAll();
    } finally {
        setSetting("genClaimMode", "cash");
    }
});

test("Pick Up keeps the tier on the egg (named V4); placing it restores V4; an old egg reads V1", async () => {
    const pos = { x: 740, y: 64, z: 0 };
    put(pos, { l: 5, s: 1, m: 1, v: 4 });
    inv(owner).clearAll();
    ui.clear();
    ui.pick(owner, "§cPick Up Generator");
    await openGenMenu(owner, dim, pos);
    ui.clear();
    assert.equal(getGen(dim, pos), undefined);
    const egg = inv(owner).getItem(0);
    assert.equal(eggTypeOf(egg), "coal");
    assert.deepEqual(eggUpgradesOf(egg), { l: 5, s: 1, m: 1, v: 4 });
    assert.match(egg.nameTag, /Coal Ore Generator V4$/);
    assert.ok(egg.getLore().some((l) => /Tier §fV4/.test(l)), "readable by the player");
    assert.ok(egg.getLore().every((l) => l.length <= 50));
    owner.selectedSlotIndex = 0;
    const target = { x: 741, y: 64, z: 0 };
    __harness.fireBefore("playerInteractWithBlock", { player: owner, block: dim.getBlock({ ...target, y: 63 }), dimension: dim, itemStack: egg, blockFace: "Up", isFirstEvent: true });
    __harness.runTicks(1);
    const rec = getGen(dim, target);
    assert.ok(rec, owner.messages.slice(-2).join(" | "));
    assert.deepEqual([levels.tierOf(rec), levels.levelOf(rec), levels.storageLevelOf(rec), rec.m], [4, 5, 1, 1]);
    assert.ok(said(owner, /Coal Ore V4/), owner.messages.join("\n"));
    // an egg from before tiers: three parts on the hidden line
    const old = makeGenEgg("coal", 1, { l: 2, s: 1, m: 1 });
    assert.ok(old.getLore().includes("§8+2.1.1"), "a V1 egg keeps the old hidden line");
    assert.deepEqual(eggUpgradesOf(old), { l: 2, s: 1, m: 1 });
    assert.equal(makeGenEgg("coal", 1).nameTag.replace(/^§./, ""), "Coal Ore Generator");
    inv(owner).clearAll();
});

test("a wiped plot's owed eggs keep the tier too", () => {
    inv(owner).clearAll();
    assert.equal(plotEggs.oweEggs([{ t: "coal", o: owner.id, n: owner.name, l: 5, v: 2 }]), 1);
    const egg = inv(owner).getItem(0);
    assert.deepEqual(eggUpgradesOf(egg), { l: 5, s: 0, m: 0, v: 2 });
    inv(owner).clearAll();
});

test("the old Evolve (turn into the NEXT gen type) is gone for players and admins", () => {
    assert.equal(levels.evolveCost, undefined, "no gen-into-gen cost function");
    assert.equal(actions.evolveGen, undefined, "no gen-into-gen action");
    const admin = readFileSync(new URL("../../BP/scripts/gens/admin.js", import.meta.url), "utf8");
    assert.doesNotMatch(admin, /Upgrades into|Upgrade cost|genEvolveRequiresMaxLevel/, "the type editor has no next / upgrade cost");
    const shop = readFileSync(new URL("../../BP/scripts/eco/genshop.js", import.meta.url), "utf8");
    assert.doesNotMatch(shop, /Evolves into/);
    assert.ok(!("genEvolveRequiresMaxLevel" in levels.LEVEL_DEFAULTS));
    assert.equal(levels.LEVEL_DEFAULTS.genMaxTier, 5);
});

test("nothing threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();

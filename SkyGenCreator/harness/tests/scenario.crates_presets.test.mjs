// Scenario tests for the preset crate set (crates/presets*.js), the "classdust" reward type
// (crates/dust_reward.js) and the Key Shop (crates/keyshop.js). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.crates_presets.test.mjs
// The FIRST test is the fresh-world auto-install: it must run before anything creates a crate.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { EnchantmentTypes, ItemStack, ItemTypes, system, world, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const S = "../../BP/scripts/";
const { registerAll } = await import(`${S}core/cmd.js`);
const { getModule } = await import(`${S}core/modules.js`);
const { fmtMoney, getMoney, onMoneyChange, setMoney } = await import(`${S}core/money.js`);
const { giveReward, rewardTypes } = await import(`${S}core/rewards.js`);
await import(`${S}perkshop/rewards.js`); // the "perk" reward type (main.js imports it in game)
await import(`${S}crates/index.js`);
const store = await import(`${S}crates/store.js`);
const { keyCrateOf } = await import(`${S}crates/keys.js`);
const { PRESET_CRATES, PRESET_FLAG, PRESET_KEY_TIERS, PRESET_LADDER } = await import(`${S}crates/presets_data.js`);
const { AUTO_DELAY_TICKS, PRESET_BUTTON, autoInstallPresets, installPresets } = await import(`${S}crates/presets.js`);
const { DUST_VALUE, ENCHANTED_VALUE, ITEM_VALUE, enchantKey, evTable, presetTable, rewardValue } = await import(`${S}crates/presets_ev.js`);
const { KEYSHOP_BUTTONS, SHOP_MAX, buyKeyItems } = await import(`${S}crates/keyshop.js`);
const { DEFAULT_SHOP } = await import(`${S}eco/shop.js`);
const { getGenType } = await import(`${S}gens/registry.js`);
const { perkDef } = await import(`${S}perkshop/catalog.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { joinClass } = await import(`${S}classes/state.js`);
const { GATES } = await import(`${S}bosses/gates_data.js`);
const { BOSSES } = await import(`${S}bosses/data.js`);
const { forgeCostRange, forgeMax, forgePieces } = await import(`${S}classes/forge_data.js`);
const { DUST_REWARD_MAX } = await import(`${S}crates/dust_reward.js`);

// The mock assumes every sg: item stacks to 1; the SkyGen summons really stack to 16 - read it from
// their item JSON, so a reward of several summons is checked against the real stack size.
const SUMMON_STACK = {};
for (const name of ["summon_wraith", "summon_colossus"]) {
    const def = JSON.parse(readFileSync(new URL(`../../BP/items/bosses_new/${name}.json`, import.meta.url), "utf8"))["minecraft:item"];
    SUMMON_STACK[def.description.identifier] = def.components["minecraft:max_stack_size"];
    H.setMaxStack(def.description.identifier, def.components["minecraft:max_stack_size"]);
}

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
getModule("crates").init();

const dim = H.dimension();
const settle = async () => {
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
};
const noUnanswered = () => assert.equal(ui.takeUnansweredFailure(), null, "a form was shown that the test did not answer");
const inv = (p) => p.getComponent("minecraft:inventory").container;
const countIn = (p, pred) => {
    let n = 0;
    const c = inv(p);
    for (let i = 0; i < c.size; i++) {
        const s = c.getItem(i);
        if (s && pred(s)) n += s.amount;
    }
    return n;
};
const keysIn = (p, id) => countIn(p, (s) => keyCrateOf(s) === id);
const BANNED_COLOURS = ["§0", "§1", "§4", "§5", "§8"];
const SUMMONS = new Set(["sg:summon_wraith", "sg:summon_colossus"]);
const BUILT_IN = new Set(["money", "item", "egg", "command"]);

test("fresh world: the presets install themselves once, after the start-up delay, and set the world flag", () => {
    assert.equal(store.listCrates().length, 0, "nothing before the delay");
    H.runTicks(AUTO_DELAY_TICKS + 2);
    const ids = store.listCrates().map((c) => c.id);
    assert.deepEqual(ids, PRESET_CRATES.map((c) => c.id));
    assert.equal(world.getDynamicProperty(PRESET_FLAG), true);
    assert.equal(autoInstallPresets(), false, "never twice");
    assert.equal(store.listCrates().length, PRESET_CRATES.length);
});

test("the exported tiers are the installed ids; the Daily crate is what discord/daily.js picks", async () => {
    for (const id of Object.values(PRESET_KEY_TIERS)) assert.ok(store.getCrate(id), `${id} installed`);
    assert.deepEqual(PRESET_LADDER, ["common", "rare", "epic", "legendary", "mythic"]);
    const { dailyCrate } = await import(`${S}discord/daily.js`);
    assert.equal(dailyCrate()?.id, "daily");
    assert.equal(store.getCrate("daily").keyPrice, 0, "the Daily key is not for sale");
});

test("every preset: valid id, colour, 8-14 rewards that resolve to real items, gens, perks and crates", () => {
    const registered = new Set(rewardTypes().map((t) => t.type));
    const rank = (id) => PRESET_LADDER.indexOf(id);
    for (const c of PRESET_CRATES) {
        assert.match(c.id, store.ID_RE);
        assert.ok(store.COLOURS.some((x) => x.code === c.colour) && !BANNED_COLOURS.includes(c.colour), `${c.id} colour`);
        assert.ok(c.rewards.length >= 8 && c.rewards.length <= 14, `${c.id}: ${c.rewards.length} rewards`);
        assert.ok(c.name.length <= store.NAME_MAX);
        for (const r of c.rewards) {
            const where = `${c.id}: ${JSON.stringify(r)}`;
            assert.ok(Number.isInteger(r.weight) && r.weight > 0, `${where} weight`);
            assert.ok(BUILT_IN.has(r.type) || registered.has(r.type), `${where}: unknown reward type`);
            assert.notEqual(r.type, "command", "no command rewards in presets");
            if (r.type === "money") assert.ok(r.amount > 0);
            if (r.type === "egg") assert.ok(getGenType(r.gen)?.price > 0, `${where}: not a sold gen`);
            if (r.type === "perk") assert.ok(perkDef(r.perk) && r.hours >= 1, `${where}: a timed pass of a real perk`);
            if (r.type === "key") {
                assert.ok(PRESET_CRATES.some((x) => x.id === r.crate), `${where}: key of a preset`);
                // keys only point UP: Daily -> the ladder, the ladder -> a higher rung; no keys in Mythic or Boss
                if (c.id !== "daily") assert.ok(rank(r.crate) > rank(c.id) && rank(c.id) >= 0, `${where}: key must point up the ladder`);
            }
            if (r.type === "item") {
                const it = r.item;
                assert.ok(ItemTypes.get(it.typeId), `${where}: unknown item`);
                assert.ok(it.amount >= 1 && it.amount <= new ItemStack(it.typeId, 1).maxAmount, `${where}: amount`);
                assert.ok(!it.lore?.length, `${where}: no lore (nothing that could pass as a gen item)`);
                for (const e of it.enchants ?? []) {
                    const t = EnchantmentTypes.get(e.id);
                    assert.ok(t, `${where}: unknown enchantment`);
                    assert.ok(e.level >= 1 && e.level <= t.maxLevel, `${where}: ${e.id} over vanilla max`);
                }
                if (it.nameTag) assert.ok(!BANNED_COLOURS.some((b) => it.nameTag.includes(b)));
            }
        }
    }
    assert.ok(!PRESET_CRATES.find((c) => c.id === "mythic").rewards.some((r) => r.type === "key"));
    assert.ok(!PRESET_CRATES.find((c) => c.id === "boss").rewards.some((r) => r.type === "key"));
});

test("every reward of every installed preset is actually handed over (giveReward true)", () => {
    const p = H.addPlayer({ name: "Winner" });
    for (const c of store.listCrates()) {
        for (const r of c.rewards) {
            for (let i = 0; i < inv(p).size; i++) inv(p).setItem(i, undefined);
            assert.equal(giveReward(p, r), true, `${c.id}: ${JSON.stringify(r)}`);
        }
    }
});

test("nothing is exclusive: every item is the starter shop's own item/enchant set, or a boss summon", () => {
    const shopUnit = new Map();
    const shopEnchanted = new Map();
    for (const cat of DEFAULT_SHOP.categories) {
        for (const e of cat.entries) {
            if (e.enchants?.length) shopEnchanted.set(enchantKey({ typeId: e.item, enchants: e.enchants }), e.price);
            else shopUnit.set(e.item, e.price / e.amount);
        }
    }
    for (const [id, v] of Object.entries(ITEM_VALUE)) {
        if (SUMMONS.has(id)) continue;
        assert.equal(shopUnit.get(id), v, `${id}: the EV table must use the shop's price`);
    }
    for (const [k, v] of Object.entries(ENCHANTED_VALUE)) assert.equal(shopEnchanted.get(k), v, `${k}: not a shop entry / price`);
    // summons are valued at their gate's challenge price (a boss is open to anyone with money at a gate)
    const gatePrice = (item) => GATES.find((g) => g.item === item)?.price;
    for (const id of SUMMONS) assert.equal(ITEM_VALUE[id], gatePrice(id));
    for (const c of PRESET_CRATES) {
        for (const r of c.rewards.filter((x) => x.type === "item")) {
            const it = r.item;
            if (it.enchants?.length) assert.ok(shopEnchanted.has(enchantKey(it)), `${c.id}: ${enchantKey(it)} is not sold in the shop`);
            else assert.ok(shopUnit.has(it.typeId) || SUMMONS.has(it.typeId), `${c.id}: ${it.typeId} is not sold in the shop`);
        }
    }
});

test("expected value: every reward priced, EV climbs the ladder, keys cost 1.2-1.5x their EV", () => {
    const livePrice = (id) => getGenType(id)?.price ?? NaN;
    const evs = evTable(PRESET_CRATES, livePrice);
    for (const c of PRESET_CRATES) {
        for (const r of c.rewards) assert.ok(Number.isFinite(rewardValue(r, (id) => evs[id], livePrice)), `${c.id}: unpriced ${JSON.stringify(r)}`);
        assert.ok(evs[c.id] > 0, `${c.id} EV`);
    }
    for (let i = 1; i < PRESET_LADDER.length; i++) {
        const lo = evs[PRESET_LADDER[i - 1]];
        const hi = evs[PRESET_LADDER[i]];
        assert.ok(hi > lo * 2.5, `${PRESET_LADDER[i]} EV ${hi} should be well above ${PRESET_LADDER[i - 1]} ${lo}`);
    }
    assert.ok(evs.daily < evs.common, "the free Daily crate is below Common");
    assert.ok(evs.boss > evs.legendary && evs.boss < evs.mythic, "Boss sits between Legendary and Mythic");
    const price = (id) => PRESET_CRATES.find((c) => c.id === id).keyPrice;
    assert.ok(price("boss") > price("legendary") && price("boss") < price("mythic"), "and so does its key price");
    for (const c of PRESET_CRATES.filter((x) => x.keyPrice > 0)) {
        const ratio = c.keyPrice / evs[c.id];
        assert.ok(ratio >= 1.2 && ratio <= 1.5, `${c.id}: price/EV ${ratio.toFixed(2)} (a money sink, not a loss trap)`);
    }
    console.log("# crate        key price      EV   price/EV");
    for (const row of presetTable(livePrice)) {
        console.log(`# ${row.name.padEnd(16)} ${String(row.keyPrice || "-").padStart(8)} ${String(row.ev).padStart(8)}   ${row.ratio || "-"}`);
    }
});

test("Boss crate: premium key, premium contents - big dust, summon stacks, no cheap filler, no keys", () => {
    const boss = PRESET_CRATES.find((c) => c.id === "boss");
    const livePrice = (id) => getGenType(id)?.price ?? NaN;
    const evs = evTable(PRESET_CRATES, livePrice);
    const valueOf = (r) => rewardValue(r, (id) => evs[id], livePrice);
    // the forge's own numbers: max one piece (the same for every class) and the most any class can spend
    const onePiece = forgeCostRange(0, 5);
    const classTotal = (c) => [...forgePieces(c).values()].reduce((s, p) => s + (p.enchant ? forgeCostRange(0, forgeMax(p.enchant)) : 0), 0);
    const mostAnyClass = Math.max(...CLASSES.map(classTotal));
    assert.equal(onePiece, 124);

    const dusts = boss.rewards.filter((r) => r.type === "classdust").map((r) => r.amount);
    assert.ok(dusts.length >= 2, "dust is the Boss crate's theme");
    assert.ok(Math.min(...dusts) >= onePiece, `every dust roll maxes at least one piece (smallest: ${Math.min(...dusts)})`);
    assert.ok(Math.max(...dusts) > onePiece, "a top roll maxes more than one piece");
    assert.ok(Math.max(...dusts) <= Math.min(mostAnyClass, DUST_REWARD_MAX), "never more dust than any class can spend");

    const summons = boss.rewards.filter((r) => r.type === "item" && SUMMONS.has(r.item.typeId));
    assert.equal(new Set(summons.map((r) => r.item.typeId)).size, SUMMONS.size, "both SkyGen bosses");
    for (const r of summons) assert.ok(r.item.amount >= 4 && r.item.amount <= SUMMON_STACK[r.item.typeId], `several summons, one stack: ${r.item.amount}`);

    // money and supplies are worth a real share of the key - no golden-apple filler at $250k
    for (const r of boss.rewards.filter((x) => x.type !== "classdust" && !(x.type === "item" && SUMMONS.has(x.item.typeId)))) {
        assert.ok(valueOf(r) >= boss.keyPrice * 0.25, `${JSON.stringify(r)} is worth ${valueOf(r)} - too little for a ${boss.keyPrice} key`);
    }
    assert.ok(!boss.rewards.some((r) => r.type === "key" || r.type === "command"));

    // the dust value is the boss gates' own price per dust of the boss's pool
    const perDust = GATES.map((g) => g.price / BOSSES.find((b) => b.id === g.boss).pool);
    assert.ok(DUST_VALUE >= Math.min(...perDust) && DUST_VALUE <= Math.max(...perDust) + 1e-9, `DUST_VALUE ${DUST_VALUE} vs gates ${perDust.map((v) => v.toFixed(1))}`);
});

test("installing again adds nothing; a missing preset comes back; a crate with the same id or name is never touched", async () => {
    assert.deepEqual(installPresets().added, []);
    assert.equal(store.listCrates().length, PRESET_CRATES.length, "no duplicates");
    // the admin changed the Common crate: a re-install must keep it
    store.setRewards("common", [{ type: "money", amount: 1, weight: 1 }]);
    store.deleteCrate("rare");
    store.deleteCrate("epic");
    const mine = store.createCrate("Epic Crate"); // same NAME, another id
    assert.notEqual(mine.id, "epic");

    const admin = H.addPlayer({ name: "PresetAdmin", op: true });
    ui.pick(admin, PRESET_BUTTON);
    ui.respond(admin, { selection: 1 }); // confirm: Add
    ui.respond(admin, { canceled: true });
    H.runCommand(admin, "crate");
    H.runTicks(1);
    await settle();
    noUnanswered();
    assert.ok(store.getCrate("rare"), "the deleted preset is back");
    assert.equal(store.getCrate("epic"), undefined, "skipped: a crate already has that name");
    assert.deepEqual(store.getCrate("common").rewards, [{ type: "money", amount: 1, weight: 1 }], "never overwritten");
    const names = store.listCrates().map((c) => store.plainName(c).toLowerCase());
    assert.equal(new Set(names).size, names.length, "no two crates share a name");
    const ids = store.listCrates().map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);

    // nothing left to add: a message, no confirm screen
    ui.pick(admin, PRESET_BUTTON);
    ui.respond(admin, { canceled: true });
    H.runCommand(admin, "crate");
    H.runTicks(1);
    await settle();
    noUnanswered();
    assert.ok(admin.messages.some((m) => m.includes("already here")));
    store.deleteCrate(mine.id);
    installPresets();
    store.setRewards("common", JSON.parse(JSON.stringify(PRESET_CRATES.find((c) => c.id === "common").rewards)));
});

test("the auto-install flag: a world with its own crates gets only the missing presets, once; never again after deleting", () => {
    world.setDynamicProperty(PRESET_FLAG, undefined);
    store.deleteCrate("boss");
    store.deleteCrate("mythic");
    const own = store.createCrate("My Vote Crate");
    assert.equal(autoInstallPresets(), true, "an older world with its own crates still gets the missing presets");
    assert.equal(world.getDynamicProperty(PRESET_FLAG), true);
    assert.ok(store.getCrate("boss") && store.getCrate("mythic"), "the missing presets were added");
    assert.ok(store.getCrate(own.id), "the world's own crate is kept");
    const names = store.listCrates().map((c) => store.plainName(c).toLowerCase());
    assert.equal(new Set(names).size, names.length, "no duplicates");
    const before = store.listCrates().map((c) => c.id);
    for (const id of before) store.deleteCrate(id);
    assert.equal(autoInstallPresets(), false, "flag set: never again");
    assert.equal(store.listCrates().length, 0);
    installPresets(); // put them back for the shop tests
    assert.equal(store.listCrates().length, PRESET_CRATES.length);
});

test("class dust: the winner's own class, any class; no class = its money value", () => {
    const loner = H.addPlayer({ name: "Classless" });
    setMoney(loner, 0);
    assert.equal(giveReward(loner, { type: "classdust", amount: 8 }), true);
    assert.equal(getMoney(loner), 8 * DUST_VALUE);
    for (const c of CLASSES.slice(0, 3)) {
        H.setMaxStack(`sg:dust_${c.id}`, 64); // BP/items class_dust_*.json: max_stack_size 64 (the mock defaults sg: items to 1)
        const p = H.addPlayer({ name: `Dusty_${c.id}` });
        assert.equal(joinClass(p, c.id), true);
        assert.equal(giveReward(p, { type: "classdust", amount: 70 }), true);
        const slots = [];
        for (let i = 0; i < inv(p).size; i++) { const s = inv(p).getItem(i); if (s) slots.push(`${s.typeId}x${s.amount}`); }
        assert.equal(countIn(p, (s) => s.typeId === `sg:dust_${c.id}`), 70, `${c.id}: 70 dust in 2 stacks - ${slots.join(" ")}`);
    }
    // the Boss crate's top dust roll arrives whole: 372 = 5 full stacks + 52
    const big = H.addPlayer({ name: "DustyBig" });
    assert.equal(joinClass(big, CLASSES[0].id), true);
    assert.equal(giveReward(big, { type: "classdust", amount: 372 }), true);
    assert.equal(countIn(big, (s) => s.typeId === `sg:dust_${CLASSES[0].id}`), 372);
});

test("Key Shop: pick a crate, pick an amount, confirm - money taken once, keys as items, logged", async () => {
    const reasons = [];
    onMoneyChange((ev) => reasons.push(ev.reason));
    const p = H.addPlayer({ name: "KeyBuyer" });
    setMoney(p, 100000);
    const rare = store.getCrate("rare");
    H.runCommand(p, "crate"); // the player menu
    ui.pick(p, KEYSHOP_BUTTONS.open);
    ui.pick(p, `${store.displayName(rare)}\n§a${fmtMoney(rare.keyPrice)} §7a key`);
    ui.respond(p, { formValues: [3] }); // slider: 3 keys
    ui.respond(p, { selection: 1 }); // confirm: Buy
    ui.respond(p, { canceled: true }); // the Key Shop again
    ui.respond(p, { canceled: true }); // the crates menu
    H.runTicks(1);
    await settle();
    noUnanswered();
    assert.equal(getMoney(p), 100000 - 3 * rare.keyPrice, "charged exactly once");
    assert.equal(keysIn(p, "rare"), 3);
    assert.equal(reasons.filter((r) => r === "crate keys rare").length, 1, "one economy-log entry");

    // the Daily key is not for sale: not listed; every paid tier is
    const { openKeyShop } = await import(`${S}crates/keyshop.js`);
    const { flow } = await import(`${S}core/ui.js`);
    const seen = ui.discover(p);
    flow(p, (pl) => openKeyShop(pl));
    const texts = (await seen).buttons.map((b) => String(b.text));
    assert.ok(!texts.some((t) => t.includes("Daily")), "Daily is not sold");
    for (const id of [...PRESET_LADDER, "boss"]) assert.ok(texts.some((t) => t.includes(store.getCrate(id).name)), `${id} is sold`);
    await settle();
});

test("Key Shop: too poor, a bad amount, a disabled or changed price - nothing taken, nothing given", async () => {
    const p = H.addPlayer({ name: "KeyPoor" });
    // getCrate() hands out the live record: copy the price before an update changes it
    const common = { keyPrice: store.getCrate("common").keyPrice };
    setMoney(p, common.keyPrice * 2);
    assert.equal(buyKeyItems(p, "common", 3, common.keyPrice), false, "3 keys cost more than the balance");
    assert.equal(getMoney(p), common.keyPrice * 2);
    assert.equal(keysIn(p, "common"), 0);
    for (const n of [0, SHOP_MAX + 1, 2.5]) assert.equal(buyKeyItems(p, "common", n, common.keyPrice), false, `amount ${n}`);
    assert.equal(buyKeyItems(p, "daily", 1, 0), false, "Daily: no price, not for sale");
    assert.equal(buyKeyItems(p, "common", 1, common.keyPrice + 1), false, "the price on the form is stale");
    store.updateCrate("common", { keyPrice: 0 });
    assert.equal(buyKeyItems(p, "common", 1, common.keyPrice), false, "an admin took the key off sale");
    assert.equal(getMoney(p), common.keyPrice * 2);
    assert.equal(keysIn(p, "common"), 0);
    // an admin can sell the Daily key after all
    store.updateCrate("daily", { keyPrice: 900 });
    setMoney(p, 900 * SHOP_MAX);
    assert.equal(buyKeyItems(p, "daily", SHOP_MAX, 900), true, "64 at once");
    assert.equal(getMoney(p), 0);
    assert.equal(keysIn(p, "daily"), SHOP_MAX);
    store.updateCrate("daily", { keyPrice: 0 });
    store.updateCrate("common", { keyPrice: common.keyPrice });
});

test("Key Shop: a full inventory drops the keys at the player's feet; the crate form has the amount button", async () => {
    const p = H.addPlayer({ name: "KeyFull" });
    for (let i = 0; i < inv(p).size; i++) inv(p).setItem(i, new ItemStack("minecraft:dirt", 64));
    const boss = store.getCrate("boss");
    setMoney(p, boss.keyPrice * 2);
    assert.equal(buyKeyItems(p, "boss", 2, boss.keyPrice), true);
    const dropped = dim.getEntities({ type: "minecraft:item" }).filter((e) => keyCrateOf(e.getComponent("minecraft:item")?.itemStack) === "boss");
    assert.equal(dropped.reduce((s, e) => s + e.getComponent("minecraft:item").itemStack.amount, 0), 2);

    const { openPreview } = await import(`${S}crates/player.js`);
    const { flow } = await import(`${S}core/ui.js`);
    let seen = ui.discover(p);
    flow(p, (pl) => openPreview(pl, "boss", {}));
    assert.ok((await seen).buttons.some((b) => String(b.text) === KEYSHOP_BUTTONS.fromCrate));
    seen = ui.discover(p);
    flow(p, (pl) => openPreview(pl, "daily", {}));
    assert.ok(!(await seen).buttons.some((b) => String(b.text) === KEYSHOP_BUTTONS.fromCrate), "not for the Daily crate");
    await settle();
});

await run();

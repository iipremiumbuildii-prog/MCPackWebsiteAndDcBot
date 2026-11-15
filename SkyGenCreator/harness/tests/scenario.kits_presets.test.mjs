// Scenario tests for the preset kit set (world/kits_presets*.js): the once-per-world auto-install, the
// admin's "Add Preset Kits" (never overwrites, never duplicates), every kit priced near what its items
// cost in the shops, the fairness rules (shop items and enchant sets only), and buying / claiming one
// through the real player menu with its cooldown. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.kits_presets.test.mjs
// The FIRST test is the fresh-world auto-install: it must run before anything creates a kit.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ItemStack, ItemTypes, EnchantmentTypes, system, world, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const S = "../../BP/scripts/";
const { registerAll } = await import(`${S}core/cmd.js`);
const { getModule } = await import(`${S}core/modules.js`);
const { fmtMoney, getMoney, setMoney } = await import(`${S}core/money.js`);
const { flow } = await import(`${S}core/ui.js`);
const { getPlayerData, setPlayerData } = await import(`${S}core/db.js`);
await import(`${S}world/index.js`);
const kits = await import(`${S}world/kits.js`);
const { DEFAULT_STARTER, KIT_TAG } = await import(`${S}world/kit_rules.js`);
const { KIT_PRESET_FLAG, PRESET_KITS } = await import(`${S}world/kits_presets_data.js`);
const { AUTO_DELAY_TICKS, KIT_PRESET_BUTTON, autoInstallKitPresets, installKitPresets, missingKitPresets } = await import(`${S}world/kits_presets.js`);
const { KIT_ENCHANTED_VALUE, KIT_ITEM_VALUE, entryValue, kitEntries, kitTable, kitValue } = await import(`${S}world/kits_presets_ev.js`);
const { enchantKey } = await import(`${S}crates/presets_ev.js`);
const { DEFAULT_SHOP } = await import(`${S}eco/shop.js`);
const { DEFAULT_PRICES } = await import(`${S}eco/price_table.js`);
const { getGenType } = await import(`${S}gens/registry.js`);
const { eggTypeOf } = await import(`${S}gens/eggs.js`);
const { GATES } = await import(`${S}bosses/gates_data.js`);

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
getModule("world").init();

const settle = async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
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
const emptyInv = (p) => {
    for (let i = 0; i < inv(p).size; i++) inv(p).setItem(i, undefined);
};
const plain = (t) => String(t).replace(/§./g, "").trim().toLowerCase();
const preset = (id) => PRESET_KITS.find((k) => k.id === id);
const livePrice = (id) => getGenType(id)?.price ?? NaN;
const SUMMONS = new Set(["sg:summon_wraith", "sg:summon_colossus"]);
// Vanilla maximum levels (the mock says 5 for every enchantment, so the real ones are written out).
const VANILLA_MAX = { efficiency: 5, unbreaking: 3, fortune: 3, sharpness: 5, mending: 1, silk_touch: 1, looting: 3, protection: 4, power: 5 };
const fmtCd = (s) => (s % 86400 === 0 ? `${s / 86400}d` : `${s / 3600}h`);
const describe = (k) =>
    kitEntries(k)
        .map((e) => `${e.amount}x ${e.egg ? `${e.egg} gen` : e.typeId.replace(/^minecraft:/, "")}${e.enchants?.length ? ` (${e.enchants.map((x) => `${x.id.replace(/^minecraft:/, "")} ${x.level}`).join(", ")})` : ""}`)
        .join(", ");

test("fresh world: the presets install themselves once, after the start-up delay, and set the world flag", () => {
    assert.equal(kits.listKits().length, 0, "nothing before the delay");
    H.runTicks(AUTO_DELAY_TICKS + 2);
    assert.deepEqual(kits.listKits().map((k) => k.name), PRESET_KITS.map((k) => k.name));
    assert.equal(world.getDynamicProperty(KIT_PRESET_FLAG), true);
    assert.equal(autoInstallKitPresets(), false, "never twice");
    assert.equal(kits.listKits().length, PRESET_KITS.length);
    assert.equal(missingKitPresets().length, 0);
});

test("every installed kit carries its preset's cost and cooldown, no rank gate, and its eggs are real gen eggs", () => {
    for (const p of PRESET_KITS) {
        const k = kits.getKit(p.name);
        assert.ok(k, `${p.id} installed`);
        assert.equal(k.cost, p.cost, `${p.id} cost`);
        assert.equal(k.cooldown, p.cooldown, `${p.id} cooldown`);
        assert.equal(k.oneTime, false);
        assert.equal(k.rank, undefined, `${p.id}: open to every rank (kits.js rank gates are exact-rank only)`);
        assert.equal(k.items.length, p.items.length, `${p.id}: every item was made`);
        assert.deepEqual(Object.keys(k.armor).sort(), Object.keys(p.armor).sort());
        p.items.forEach((e, i) => {
            const got = kits.buildItem(k.items[i]);
            if (e.egg) assert.equal(eggTypeOf(got), e.egg, `${p.id}: a real ${e.egg} egg`);
            else assert.equal(got.typeId, e.typeId);
            assert.equal(got.amount, e.amount, `${p.id}: ${e.egg ?? e.typeId} amount`);
        });
    }
});

test("the Starter preset is the pack's own starter kit: free, a cooldown, the kit rules applied", () => {
    const p = preset("starter");
    assert.equal(p.cost, 0);
    assert.ok(p.cooldown >= 3600, "a free kit needs a cooldown");
    assert.deepEqual(p.items, DEFAULT_STARTER.items, "the same items as kit_rules.js DEFAULT_STARTER (the Kit Box)");
    assert.deepEqual(p.armor, DEFAULT_STARTER.armor);
    const k = kits.getKit("starter");
    for (const s of [...k.items, ...Object.values(k.armor)]) assert.ok(s.lore.includes(KIT_TAG), `${s.typeId} has the Starter Kit line`);
    assert.ok(k.items.find((s) => s.typeId === "minecraft:wooden_pickaxe").enchants.some((e) => e.id.endsWith("vanishing")));
    assert.equal(PRESET_KITS.filter((x) => x.cost === 0).length, 1, "the Starter kit is the only free one");
});

test("balance: every kit priced at 80-100% of its contents, a higher price always buys proportionally more", () => {
    console.log("# kit            price        value    price/value  cooldown  contents");
    for (const row of kitTable(livePrice)) {
        const k = preset(row.id);
        console.log(`# ${row.name.padEnd(12)} ${String(row.cost || "free").padStart(9)} ${String(row.value).padStart(10)}   ${String(row.ratio || "-").padStart(6)}     ${fmtCd(row.cooldown).padStart(4)}    ${describe(k)}`);
    }
    const values = PRESET_KITS.map((k) => kitValue(k, livePrice));
    PRESET_KITS.forEach((k, i) => {
        for (const e of kitEntries(k)) assert.ok(Number.isFinite(entryValue(e, livePrice, k.id === "starter")), `${k.id}: unpriced ${JSON.stringify(e)}`);
        assert.ok(values[i] > 0, `${k.id} value`);
        assert.ok(k.cooldown > 0 && Number.isInteger(k.cooldown), `${k.id}: a cooldown in whole seconds`);
        if (k.cost > 0) {
            const ratio = k.cost / values[i];
            assert.ok(ratio >= 0.8 && ratio <= 1, `${k.id}: price/value ${ratio.toFixed(2)} (a small discount, never a loss or a markup)`);
        }
    });
    for (let i = 1; i < PRESET_KITS.length; i++) {
        const [lo, hi] = [PRESET_KITS[i - 1], PRESET_KITS[i]];
        assert.ok(hi.cost > lo.cost, `${hi.id} costs more than ${lo.id} (the table is cheapest first)`);
        assert.ok(values[i] > values[i - 1] * 1.05, `${hi.id} is worth more than ${lo.id}`);
    }
    for (const k of PRESET_KITS) {
        assert.ok(k.cooldown >= 3600, `${k.id}: at least an hour`);
        if (k.items.some((e) => e.egg)) assert.ok(k.cooldown >= 86400, `${k.id}: a kit with gens waits at least a day`);
        if (k.cost >= 100000) assert.ok(k.cooldown >= 86400, `${k.id}: a late-game kit waits at least a day`);
    }
    const top = PRESET_KITS[PRESET_KITS.length - 1];
    assert.ok(top.cost >= 1000000 && top.cost <= 5000000, "the top kit is a late-game buy (rank Mogul is $5M)");
    assert.ok(PRESET_KITS[1].cost <= 1000, "the cheapest paid kit is in a new player's reach");
});

test("fairness: every item is the starter shop's own item and enchant set (or a Gen Shop egg / a boss summon)", () => {
    const shopUnit = new Map();
    const shopEnchanted = new Map();
    for (const cat of DEFAULT_SHOP.categories) {
        for (const e of cat.entries) {
            if (e.enchants?.length) shopEnchanted.set(enchantKey({ typeId: e.item, enchants: e.enchants }), e.price);
            else shopUnit.set(e.item, e.price / e.amount);
        }
    }
    for (const [id, v] of Object.entries(KIT_ITEM_VALUE)) {
        if (SUMMONS.has(id)) assert.equal(v, GATES.find((g) => g.item === id)?.price, `${id}: its gate's challenge price`);
        else assert.equal(shopUnit.get(id), v, `${id}: the value table must use the shop's price`);
    }
    for (const [k, v] of Object.entries(KIT_ENCHANTED_VALUE)) assert.equal(shopEnchanted.get(k), v, `${k}: not a shop entry / price`);
    for (const k of PRESET_KITS) {
        assert.ok(k.name.length <= 16 && !k.name.includes("§"), `${k.id}: a short plain name (/kit <name>)`);
        for (const e of kitEntries(k)) {
            const where = `${k.id}: ${JSON.stringify(e)}`;
            assert.ok(Number.isInteger(e.amount) && e.amount >= 1, `${where} amount`);
            assert.ok(!e.nameTag && !e.lore, `${where}: no names or lore of our own`);
            if (e.egg) {
                const t = getGenType(e.egg);
                assert.ok(t?.price > 0 && !t.unobtainable && !t.deleted, `${where}: a gen the Gen Shop sells`);
                continue;
            }
            assert.ok(ItemTypes.get(e.typeId), `${where}: unknown item`);
            assert.ok(e.amount <= new ItemStack(e.typeId, 1).maxAmount, `${where}: more than a stack`);
            for (const x of e.enchants ?? []) {
                const bare = x.id.replace(/^minecraft:/, "");
                assert.ok(EnchantmentTypes.get(x.id) && VANILLA_MAX[bare], `${where}: unknown enchantment`);
                assert.ok(x.level >= 1 && x.level <= VANILLA_MAX[bare], `${where}: ${bare} over vanilla max`);
            }
            if (k.id === "starter") continue; // the built-in starter kit (kit_rules.js), checked above
            if (e.enchants?.length) assert.ok(shopEnchanted.has(enchantKey(e)), `${where}: that enchant set is not sold`);
            else assert.ok(shopUnit.has(e.typeId) || SUMMONS.has(e.typeId), `${where}: not sold in the shop`);
        }
    }
});

test("no kit is a money machine: what it holds sells back for less than it costs", () => {
    for (const k of PRESET_KITS.filter((x) => x.cost > 0)) {
        const resale = kitEntries(k).reduce((s, e) => s + (e.egg ? 0 : (DEFAULT_PRICES[e.typeId] ?? 0) * e.amount), 0);
        assert.ok(resale < k.cost * 0.5, `${k.id}: resale ${resale} vs cost ${k.cost}`);
    }
});

test("buying a kit through the player menu: money taken once, items and armour given, then the cooldown", async () => {
    const p = H.addPlayer({ name: "KitBuyer" });
    const warrior = kits.getKit("Warrior");
    setMoney(p, warrior.cost + 500);
    H.runCommand(p, "kit");
    ui.pick(p, `Warrior §7(${fmtMoney(warrior.cost)})`);
    H.runTicks(1);
    await settle();
    noUnanswered();
    assert.equal(getMoney(p), 500, "charged exactly the kit's price");
    assert.equal(countIn(p, (s) => s.typeId === "minecraft:iron_sword"), 1);
    assert.equal(countIn(p, (s) => s.typeId === "minecraft:arrow"), 64);
    assert.equal(countIn(p, (s) => s.typeId === "minecraft:golden_apple"), 2);
    const equip = p.getComponent("minecraft:equippable");
    assert.equal(equip.getEquipment("Chest")?.typeId, "minecraft:iron_chestplate", "armour goes on");
    assert.equal(equip.getEquipment("Feet")?.typeId, "minecraft:iron_boots");
    assert.ok(p.messages.some((m) => m.includes('"Warrior" kit')));

    // on cooldown: the menu says so, a claim is refused, nothing is charged
    setMoney(p, warrior.cost * 2);
    emptyInv(p);
    assert.ok(kits.cooldownRemaining(p, warrior) > warrior.cooldown - 5);
    const before = p.messages.length;
    H.runCommand(p, "kit Warrior");
    H.runTicks(1);
    await settle();
    assert.ok(p.messages.slice(before).some((m) => /cooldown/i.test(m)), "refused while on cooldown");
    assert.equal(getMoney(p), warrior.cost * 2, "nothing charged");
    assert.equal(countIn(p, () => true), 0, "nothing given");

    // once the cooldown is over it can be bought again
    const realNow = Date.now;
    const later = realNow() + warrior.cooldown * 1000 + 1000;
    Date.now = () => later;
    try {
        assert.equal(kits.cooldownRemaining(p, warrior), 0);
        assert.equal(kits.claimKit(p, "Warrior").ok, true);
        assert.equal(getMoney(p), warrior.cost);
    } finally {
        Date.now = realNow;
    }
});

test("too poor: the kit is refused, nothing taken, nothing given, no cooldown started", () => {
    const p = H.addPlayer({ name: "KitPoor" });
    const legend = kits.getKit("Legend");
    setMoney(p, legend.cost - 1);
    const res = kits.claimKit(p, "Legend");
    assert.equal(res.ok, false);
    assert.match(res.error, /Costs/);
    assert.equal(getMoney(p), legend.cost - 1);
    assert.equal(countIn(p, () => true), 0);
    assert.equal(kits.cooldownRemaining(p, legend), 0);
});

test("the free Starter kit and the Farmer kit's gens: claimed by /kit, the Starter kit then waits its cooldown", async () => {
    const p = H.addPlayer({ name: "KitNewbie" });
    setMoney(p, 0);
    H.runCommand(p, "kit Starter");
    H.runTicks(1);
    await settle();
    assert.equal(countIn(p, (s) => s.typeId === "minecraft:wooden_pickaxe" && s.getLore().includes(KIT_TAG)), 1, "starter gear, with the Starter Kit line");
    assert.equal(countIn(p, (s) => s.typeId === "minecraft:bread"), 16);
    assert.equal(getMoney(p), 0, "free");
    const res = kits.claimKit(p, "starter");
    assert.equal(res.ok, false);
    assert.match(res.error, /cooldown/i);

    const farmer = kits.getKit("Farmer");
    setMoney(p, farmer.cost);
    assert.equal(kits.claimKit(p, "farmer").ok, true, "found by name, any case");
    assert.equal(getMoney(p), 0);
    assert.equal(countIn(p, (s) => eggTypeOf(s) === "wheat"), 2, "two real wheat gen eggs");
    assert.equal(countIn(p, (s) => eggTypeOf(s) === "carrots"), 1);
    assert.equal(countIn(p, (s) => eggTypeOf(s) === "potatoes"), 1);
});

test("a new player's first join gives the installed Starter kit (kits.js first-join gift)", async () => {
    const p = H.addPlayer({ name: "KitFirstJoin" });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    assert.equal(countIn(p, (s) => s.typeId === "minecraft:wooden_sword"), 1);
    assert.equal(p.getComponent("minecraft:equippable").getEquipment("Head")?.typeId, "minecraft:leather_helmet");
    // a player a join hands their own items back to (a duel stash a crashed server left) is no new
    // player: their items win, the starter kit is not added on top (scenario.hardening covers the restore)
    const fighter = H.addPlayer({ name: "KitRestored" });
    setPlayerData(fighter, "duelstash", { items: [{ typeId: "minecraft:diamond_pickaxe", amount: 1, lore: [], enchants: [] }], armor: [] });
    H.fireAfter("playerSpawn", { player: fighter, initialSpawn: true });
    assert.equal(countIn(fighter, (s) => s.getLore().includes(KIT_TAG)), 0, "no starter gear on top of restored items");
    assert.equal(getPlayerData(fighter, "gotStarterKit", false), true, "and not owed it later either");
    H.runTicks(40);
    await settle();
    ui.takeUnansweredFailure(); // the first-join Server Rules screen (core), not this test's business
});

test("Add Preset Kits: never overwrites, never duplicates (id or name, any case or colour), brings back a deleted one", async () => {
    assert.deepEqual(installKitPresets().added, [], "installing again adds nothing");
    assert.equal(kits.listKits().length, PRESET_KITS.length, "no duplicates");
    kits.updateKitConfig("Miner", { cost: 1 }); // the admin changed a preset: a re-install must keep it
    kits.deleteKit("Warrior");
    kits.deleteKit("Boss Hunter");
    kits.saveKit("§6Boss Hunter", { items: [], armor: {} }, { cost: 5 }); // same name, coloured: another key
    kits.deleteKit("Champion");
    kits.saveKit("champion", { items: [], armor: {} }, { cost: 7 }); // same name in lower case
    kits.deleteKit("Legend");
    kits.saveKit("legend", { items: [], armor: {} }, { cost: 9 });

    const admin = H.addPlayer({ name: "KitPresetAdmin", op: true });
    ui.pick(admin, KIT_PRESET_BUTTON);
    ui.respond(admin, { selection: 1 }); // confirm: Add
    ui.respond(admin, { canceled: true }); // the Kits admin menu again
    flow(admin, (pl) => kits.openKitsAdmin(pl));
    await settle();
    noUnanswered();
    assert.ok(kits.getKit("Warrior"), "the deleted preset is back");
    assert.equal(kits.getKit("Warrior").cost, preset("warrior").cost);
    assert.equal(kits.getKit("Boss Hunter"), undefined, "skipped: a kit already has that name (with colours)");
    assert.equal(kits.getKit("§6Boss Hunter").cost, 5, "the admin's kit is untouched");
    assert.equal(kits.getKit("champion").cost, 7, "never overwritten");
    assert.equal(kits.getKit("legend").cost, 9, "never overwritten");
    assert.equal(kits.getKit("Miner").cost, 1, "an edited preset is never reset");
    const names = kits.listKits().map((k) => plain(k.name));
    assert.equal(new Set(names).size, names.length, "no two kits share a name");
    assert.ok(admin.messages.some((m) => m.includes("Added") && m.includes("Warrior")));

    // nothing left to add: a message, no confirm screen
    ui.pick(admin, KIT_PRESET_BUTTON);
    ui.respond(admin, { canceled: true });
    flow(admin, (pl) => kits.openKitsAdmin(pl));
    await settle();
    noUnanswered();
    assert.ok(admin.messages.some((m) => m.includes("already here")));

    // a non-admin never gets the install
    const sneaky = H.addPlayer({ name: "KitSneaky" });
    kits.deleteKit("Warrior");
    ui.pick(sneaky, KIT_PRESET_BUTTON);
    flow(sneaky, (pl) => kits.openKitsAdmin(pl));
    await settle();
    assert.equal(kits.getKit("Warrior"), undefined, "a non-admin cannot add them");
    ui.takeUnansweredFailure();
});

test("the auto-install flag: a world with its own kits gets only the missing presets, once; never again after deleting", () => {
    world.setDynamicProperty(KIT_PRESET_FLAG, undefined);
    for (const n of ["§6Boss Hunter", "champion", "legend"]) kits.deleteKit(n);
    kits.updateKitConfig("Miner", { cost: preset("miner").cost });
    kits.saveKit("My Vote Kit", { items: [], armor: {} }, { cost: 0, cooldown: 60 });
    assert.equal(autoInstallKitPresets(), true, "an older world with its own kits still gets the missing presets");
    assert.equal(world.getDynamicProperty(KIT_PRESET_FLAG), true);
    for (const p of PRESET_KITS) assert.ok(kits.getKit(p.name), `${p.id} is there`);
    assert.ok(kits.getKit("My Vote Kit"), "the world's own kit is kept");
    for (const k of kits.listKits()) kits.deleteKit(k.name);
    assert.equal(autoInstallKitPresets(), false, "flag set: deleted kits never come back");
    assert.equal(kits.listKits().length, 0);
});

await run();

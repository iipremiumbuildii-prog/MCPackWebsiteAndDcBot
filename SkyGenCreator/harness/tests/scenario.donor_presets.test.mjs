// scenario.donor_presets - the donation presets (discord/donor_presets*.js, CONTRACT v3): the Donator
// I/II/III chat ranks, their weekly kits and the Discord store packages (donator_1/2/3, class_<paid
// class>). The once-per-world auto-install (at v3, with each paid class's price seeded) and the admin's
// "Add Donation Presets" (never overwrite, never double, deletions stick); the v3 tiers exactly, each
// holding everything of the one below and more, every pass a Perk Shop perk at a level it has; no crate
// keys and no money anywhere; every package delivered through the REAL /give package path (online, and
// parked for an offline player until their join) granting exactly its passes, rank, ender chest slots
// and kit access; a class package unlocking the class so its shrine allows the oath; slots +3/+6/+9
// capped at 27; re-delivery topping up. The v2 -> v3 upgrade is scenario.donor_presets_upgrade.
// Run from ROOT:
//   node harness/runall.mjs scenario.donor_presets
// The FIRST test is the fresh-world auto-install: it must run before anything else installs presets.
// NOT covered: what a real client shows; the bot's side (discord-bot/ has its own tests).
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, world, command, hello, out, take, resultOf, join, leave, rejoin, said } = L;
const S = "../../BP/scripts/";
const { getMoney } = await import(`${S}core/money.js`);
const { describeReward } = await import(`${S}core/rewards.js`);
const { openAdminPanel } = await import(`${S}menus.js`);
const packages = await import(`${S}discord/packages.js`);
const deliver = await import(`${S}discord/deliver.js`);
const { ADMIN_BUTTONS } = await import(`${S}discord/menu_admin.js`);
const presets = await import(`${S}discord/donor_presets.js`);
const D = await import(`${S}discord/donor_presets_data.js`);
const cr = await import(`${S}social/chatranks.js`);
const kits = await import(`${S}world/kits.js`);
const { PRESET_KITS } = await import(`${S}world/kits_presets_data.js`);
const { KIT_ENCHANTED_VALUE, entryValue, kitEntries, kitValue } = await import(`${S}world/kits_presets_ev.js`);
const { enchantKey } = await import(`${S}crates/presets_ev.js`);
const { keyCrateOf } = await import(`${S}crates/keys.js`);
const { MAX_PASS_HOURS, perkDef } = await import(`${S}perkshop/catalog.js`);
const { perkSummary, setPerkClock } = await import(`${S}perkshop/perks.js`);
const { echestCfg, setUnlockedCount, unlockedCount } = await import(`${S}echest/config.js`);
const { SLOTS } = await import(`${S}echest/ids.js`);
const shrines = await import(`${S}classes/shrines.js`);
const prices = await import(`${S}classes/prices.js`);
const { getClassId } = await import(`${S}classes/state.js`);
const { classById } = await import(`${S}classes/data.js`);
const { PAID_CLASSES } = await import(`${S}classes/data_paid.js`);

const admin = join("Boss", { op: true });
hello();
take();
const HOUR = 3600 * 1000;
const WEEK = 7 * 24 * 3600;
const SERVER_SETUP = "§lServer & Setup§r\n§8settings, tools, wizard";
const DISCORD = "Discord Link\n§8bot, packages, links";
const tier = (id) => D.DONOR_TIERS.find((t) => t.id === id);
const target = (p) => ({ playerId: p.id, name: p.name });
const rankTags = (p) => p.getTags().filter((t) => t.startsWith("rank:"));
const VANILLA_MAX = { efficiency: 5, unbreaking: 3, fortune: 3, sharpness: 5, mending: 1, silk_touch: 1, looting: 3, protection: 4, power: 5 };
const ALLOWED_TYPES = new Set(["perk", "echestslots", "classunlock"]);
// CONTRACT v3, written out: pass length, ender chest slots and { perk: level } in the order the tier lists them
const V3 = {
    donator_1: { days: 7, slots: 3, perks: { autosell: 1, haste: 1, speed: 1, nightvision: 1, magnet: 1, autosmelt: 1 } },
    donator_2: {
        days: 14,
        slots: 6,
        perks: { autosell: 1, haste: 2, speed: 1, nightvision: 1, magnet: 1, autosmelt: 1, jump: 1, fireres: 1, waterbreath: 1, sellboost: 1, unbreakable: 1 },
    },
    donator_3: {
        days: 30,
        slots: 9,
        perks: {
            autosell: 1,
            haste: 3,
            speed: 2,
            nightvision: 1,
            magnet: 2,
            autosmelt: 1,
            jump: 1,
            fireres: 1,
            waterbreath: 1,
            sellboost: 2,
            unbreakable: 1,
            doubledrops: 1,
            keepinv: 1,
        },
    },
};
let clock = 1_900_000_000_000;
setPerkClock(() => clock);

/** What a tier's passes must be, given the clock when it was delivered: { perk: { l, u } }. */
function passesOf(t, at) {
    const out = {};
    for (const r of t.rewards.filter((x) => x.type === "perk")) out[r.perk] = { l: r.level, u: at + r.hours * HOUR };
    return out;
}
const kitAccess = (p) => D.DONOR_KITS.filter((k) => kits.canClaim(p, kits.getKit(k.name)).ok).map((k) => k.name);
function keysIn(p) {
    const c = p.getComponent("minecraft:inventory").container;
    let n = 0;
    for (let i = 0; i < c.size; i++) if (c.getItem(i) && keyCrateOf(c.getItem(i))) n++;
    return n;
}
function give(p, pkg) {
    const id = command("give.package", { target: target(p), package: pkg });
    return resultOf(id);
}
async function newPlayer(name) {
    const p = join(name);
    H.runTicks(deliver.JOIN_DELAY_TICKS + 5);
    return p;
}

// -------------------------------------------------------------------------------------------
test("fresh world: ranks, kits and packages install themselves once, after the delay, and set the flag", () => {
    assert.equal(packages.getPackage("donator_1"), undefined, "nothing before the delay");
    assert.equal(cr.findChatRank("donator1"), undefined);
    H.runTicks(presets.AUTO_DELAY_TICKS + 2);
    for (const r of D.DONOR_RANKS) assert.deepEqual(cr.findChatRank(r.id), r, `rank ${r.id}`);
    assert.deepEqual(D.DONOR_RANKS.map((r) => cr.rankDisplay(r)), ["§a[Donator I]§r", "§b[Donator II]§r", "§6§l[Donator III]§r"]);
    for (const k of D.DONOR_KITS) {
        const kit = kits.getKit(k.name);
        assert.ok(kit, `kit ${k.name}`);
        assert.deepEqual([kit.cost, kit.cooldown, kit.oneTime, kit.chatRanks], [0, WEEK, false, k.chatRanks]);
        assert.equal(kit.items.length, k.items.length);
    }
    const ids = ["donator_1", "donator_2", "donator_3", ...PAID_CLASSES.map((c) => `class_${c.id}`)];
    assert.deepEqual(D.DONOR_PACKAGES.map((p) => p.id), ids, "the ids the bot sells");
    assert.deepEqual(D.DONOR_PACKAGES.map((p) => p.name), ["Donator I", "Donator II", "Donator III", "Hollowborn Class", "Galeborn Class", "Starwright Class"]);
    for (const p of D.DONOR_PACKAGES) {
        const got = packages.getPackage(p.id);
        assert.deepEqual(got, { id: p.id, name: p.name, about: p.about, rewards: p.rewards, ranks: p.ranks }, p.id);
        assert.equal(packages.findPackage(p.name)?.id, p.id, "found by its name too");
        assert.ok(p.about.length <= packages.PACKAGE_ABOUT_MAX && p.name.length <= packages.PACKAGE_NAME_MAX, `${p.id}: fits`);
    }
    const told = out("packages").at(-1)?.list.map((p) => p.id) ?? [];
    for (const id of ids) assert.ok(told.includes(id), `Discord was told about ${id}`);
    assert.equal(world.getDynamicProperty(D.DONOR_PRESET_FLAG), true);
    assert.equal(world.getDynamicProperty(D.DONOR_PRESET_VERSION_KEY), 3, "a fresh world starts at v3");
    assert.equal(presets.donorPresetsVersion(), 3);
    assert.equal(D.CLASS_PRICE, "$4.99");
    assert.deepEqual(PAID_CLASSES.map((c) => prices.priceOf(c.id)), PAID_CLASSES.map(() => "$4.99"), "every paid class got the store price");
    assert.deepEqual(presets.outdatedDonorPresets(), [], "nothing to update on a fresh world");
    assert.equal(presets.autoInstallDonorPresets(), false, "never twice");
    const m = presets.missingDonorPresets();
    assert.equal(m.ranks.length + m.kits.length + m.packages.length, 0);
});

test("never overwrites, never doubles (id or name); deletions stick; the admin button brings them back", async () => {
    packages.updatePackage("donator_1", { about: "changed by the owner" });
    cr.updateChatRank("donator1", { color: "c" }, admin);
    packages.deletePackage("donator_2");
    kits.deleteKit("Supporter II");
    packages.deletePackage("class_starwright");
    const own = packages.createPackage("starwright class", "the owner's own"); // same name, any case
    assert.ok(own.ok);
    assert.equal(presets.autoInstallDonorPresets(), false, "the flag is set: a deleted preset is not pushed back");
    assert.equal(packages.getPackage("donator_2"), undefined);

    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.packages);
    ui.pick(admin, presets.DONOR_PRESET_BUTTON);
    ui.respond(admin, { selection: 1 }); // Add
    ui.respond(admin, { selection: 0 }); // the edited donator_1 is offered "Update to v3": Cancel
    ui.respond(admin, { canceled: true }); // the Packages screen again
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.ok(said(admin, "Added 0 chat rank(s), 1 kit(s) and 1 package(s)."), L.last(admin));
    assert.deepEqual(packages.getPackage("donator_2").rewards, tier("donator_2").rewards, "brought back");
    assert.ok(kits.getKit("Supporter II"));
    assert.equal(packages.getPackage("donator_1").about, "changed by the owner", "an edited preset stays as edited");
    assert.deepEqual(presets.outdatedDonorPresets().map((p) => p.id), ["donator_1"], "declined: still offered next time");
    assert.equal(cr.findChatRank("donator1").color, "c", "an edited rank stays as edited");
    assert.equal(packages.getPackage("class_starwright"), undefined, "a package already has that name");
    assert.equal(packages.listPackages().filter((p) => p.name.toLowerCase() === "starwright class").length, 1);

    packages.updatePackage("donator_1", { about: tier("donator_1").about }); // the owner puts it back
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.packages);
    ui.pick(admin, presets.DONOR_PRESET_BUTTON);
    ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.ok(said(admin, "Every donation preset is already here (same id or name) and at v3."), L.last(admin));

    // back to the presets for the tests below
    packages.deletePackage(own.pkg.id);
    cr.updateChatRank("donator1", { color: "a" }, admin);
    assert.deepEqual(presets.installDonorPresets().packages, ["class_starwright"]);
});

test("each tier is strictly better: longer passes, never a lower level, more perks, slots, kits and rank", () => {
    const perks = (t) => new Map(t.rewards.filter((r) => r.type === "perk").map((r) => [r.perk, r]));
    const slots = (t) => t.rewards.find((r) => r.type === "echestslots").slots;
    const kitsFor = (t) => D.DONOR_KITS.filter((k) => k.chatRanks.includes(t.ranks[0])).map((k) => k.id);
    const rank = (t) => D.DONOR_RANKS.find((r) => r.id === t.ranks[0]);
    for (const t of D.DONOR_TIERS) {
        assert.equal(t.ranks.length, 1, `${t.id}: one rank`);
        for (const r of perks(t).values()) {
            const def = perkDef(r.perk);
            assert.ok(def, `${t.id}: ${r.perk} is a Perk Shop perk`);
            assert.ok(r.level >= 1 && r.level <= def.max, `${t.id}: ${r.perk} level`);
            assert.ok(r.hours >= 1 && r.hours <= MAX_PASS_HOURS && r.topUp === true, `${t.id}: ${r.perk} a pass the perk system takes`);
            if (["sellboost", "doubledrops"].includes(r.perk)) assert.ok(r.level < def.max, `${t.id}: never the top ${r.perk}`);
        }
    }
    for (let i = 1; i < D.DONOR_TIERS.length; i++) {
        const lo = D.DONOR_TIERS[i - 1];
        const hi = D.DONOR_TIERS[i];
        const a = perks(lo);
        const b = perks(hi);
        assert.ok(b.size > a.size, `${hi.id} has more perks than ${lo.id}`);
        for (const [id, r] of a) {
            assert.ok(b.has(id), `${hi.id} keeps ${id}`);
            assert.ok(b.get(id).level >= r.level && b.get(id).hours > r.hours, `${hi.id}: ${id} longer, never weaker`);
        }
        assert.ok(slots(hi) > slots(lo), `${hi.id}: more slots`);
        assert.ok(kitsFor(lo).every((k) => kitsFor(hi).includes(k)) && kitsFor(hi).length > kitsFor(lo).length, `${hi.id}: every kit of ${lo.id} and more`);
        assert.ok(rank(hi).priority > rank(lo).priority, `${hi.id}: its rank shows over ${lo.id}'s`);
        assert.ok(!rank(lo).nick || rank(hi).nick, `${hi.id}: keeps /nick`);
    }
    assert.deepEqual(D.DONOR_RANKS.map((r) => r.nick), [false, true, true], "Donator II and III may /nick");
});

test("CONTRACT v3 exactly: each tier's passes, levels, days, slots, rank and kits; the Perk Shop names them", () => {
    for (const t of D.DONOR_TIERS) {
        const want = V3[t.id];
        const passes = Object.entries(want.perks).map(([perk, level]) => ({ type: "perk", perk, level, hours: want.days * 24, topUp: true }));
        assert.deepEqual(t.rewards, [...passes, { type: "echestslots", slots: want.slots }], t.id);
        for (const [perk, level] of Object.entries(want.perks)) assert.ok(level <= perkDef(perk).max, `${t.id}: ${perk} ${level} exists in the Perk Shop`);
    }
    assert.deepEqual(D.DONOR_TIERS.map((t) => t.ranks), [["donator1"], ["donator2"], ["donator3"]]);
    assert.deepEqual(Object.keys(V3.donator_3.perks).length, 13, "Donator III: all 13 perks");
    assert.deepEqual(D.DONOR_KITS.map((k) => [k.name, k.chatRanks]), [
        ["Supporter", ["donator1", "donator2", "donator3"]],
        ["Supporter II", ["donator2", "donator3"]],
        ["Supporter III", ["donator3"]],
    ]);
    // what the package screen and the Discord delivery line show (perkshop/rewards.js names)
    assert.deepEqual(packages.packageLines(packages.getPackage("donator_2")).slice(0, 3), ["§dAuto-Sell 14-day pass", "§dHaste II 14-day pass", "§dSpeed I 14-day pass"]);
    assert.ok(packages.packageLines(packages.getPackage("donator_3")).includes("§b+9 ender chest slots"));
    assert.ok(D.DONOR_TIERS.find((t) => t.id === "donator_3").about.includes("+1 class of choice"), "the class of choice is in the description, not the package");
    assert.ok(!D.DONOR_TIERS.some((t) => t.rewards.some((r) => r.type === "classunlock")), "every Donator III buyer gets the same package");
});

test("donor kits: shop items and enchant sets only (vanilla max), valued like the preset kits, each better, worth more than free kits", () => {
    const values = D.DONOR_KITS.map((k) => kitValue(k));
    console.log(`# donor kit values: ${D.DONOR_KITS.map((k, i) => `${k.name} $${Math.round(values[i])}`).join(", ")}`);
    for (const k of D.DONOR_KITS) {
        for (const e of kitEntries(k)) {
            assert.ok(Number.isFinite(entryValue(e)), `${k.id}: ${e.typeId} has a shop price`);
            assert.ok(e.typeId.startsWith("minecraft:"), `${k.id}: vanilla items only (no keys, no sg: items)`);
            for (const x of e.enchants ?? []) assert.ok(x.level <= VANILLA_MAX[x.id.replace(/^minecraft:/, "")], `${k.id}: ${x.id} ${x.level} over vanilla max`);
            if (e.enchants?.length) assert.ok(KIT_ENCHANTED_VALUE[enchantKey(e)], `${k.id}: the shop sells that enchant set`);
        }
        assert.equal(k.cost, 0);
        assert.equal(k.cooldown, WEEK);
    }
    for (let i = 1; i < values.length; i++) assert.ok(values[i] > values[i - 1], `${D.DONOR_KITS[i].name} worth more than ${D.DONOR_KITS[i - 1].name}`);
    // per day of cooldown, against every free kit the world gets (the Starter kit)
    for (const free of PRESET_KITS.filter((k) => k.cost === 0)) {
        const perDay = kitValue(free) / (free.cooldown / 86400);
        for (let i = 0; i < values.length; i++) assert.ok(values[i] / 7 > perDay, `${D.DONOR_KITS[i].name} beats a week of ${free.name}`);
    }
    // bounded: the best weekly kit is worth less than the Champion kit the shop sells every day
    assert.ok(values.at(-1) < 7 * kitValue(PRESET_KITS.find((k) => k.id === "champion")));
});

test("no donor package holds crate keys, money, items or commands - only passes, slots and class unlocks", () => {
    for (const p of [...D.DONOR_PACKAGES, ...D.DONOR_PACKAGES.map((x) => packages.getPackage(x.id))]) {
        for (const r of p.rewards) {
            assert.ok(ALLOWED_TYPES.has(r.type), `${p.id}: a "${r.type}" reward`);
            assert.doesNotMatch(describeReward(r), /unknown|key|\$/i, `${p.id}: ${describeReward(r)}`);
        }
    }
    for (const c of D.CLASS_PACKAGES) {
        assert.deepEqual(c.rewards, [{ type: "classunlock", class: c.id.replace(/^class_/, "") }], `${c.id}: the unlock only`);
        assert.deepEqual(c.ranks, []);
    }
});

test("Donator I, II and III through the real /give package (online): exactly the passes, rank, slots and kit access", async () => {
    const start = echestCfg().start;
    const expectKits = { donator_1: ["Supporter"], donator_2: ["Supporter", "Supporter II"], donator_3: ["Supporter", "Supporter II", "Supporter III"] };
    for (const t of D.DONOR_TIERS) {
        const p = await newPlayer(`Fan${t.id.slice(-1)}`);
        assert.deepEqual(kitAccess(p), [], "no kit before");
        assert.match(kits.canClaim(p, kits.getKit("Supporter")).error, /Requires the Donator I \/ Donator II \/ Donator III chat rank/);
        const money = getMoney(p);
        const keys = keysIn(p);
        const res = give(p, t.id);
        assert.equal(res.status, "done", res.detail);
        assert.doesNotMatch(res.detail, /not given/, res.detail);
        assert.deepEqual(perkSummary(p), { l: {}, p: passesOf(t, clock), off: {} }, `${t.id}: exactly its passes`);
        assert.deepEqual(rankTags(p), [`rank:${t.ranks[0]}`], `${t.id}: exactly its rank`);
        assert.equal(unlockedCount(p), start + t.rewards.find((r) => r.type === "echestslots").slots, `${t.id}: slots`);
        assert.deepEqual(kitAccess(p), expectKits[t.id], `${t.id}: kit access`);
        assert.equal(cr.canNickByRank(p), t.id !== "donator_1", `${t.id}: /nick`);
        assert.equal(getMoney(p), money, "no money");
        assert.equal(keysIn(p), keys, "no crate keys");
        assert.ok(said(p, `You received §fthe ${t.name} package`), L.last(p));
        leave(p);
    }
});

test("a donor kit is claimed through /kit once a week: its items, armour, then the 7-day cooldown", async () => {
    const p = await newPlayer("KitFan");
    give(p, "donator_1");
    const res = L.cmd(p, "kit Supporter");
    assert.equal(res.status, 0, res.message);
    assert.equal(L.countItem(p, "minecraft:iron_pickaxe"), 1);
    assert.equal(L.countItem(p, "minecraft:golden_apple"), 4);
    // worn if the chest slot was free, else in the inventory (the first-join Starter kit wears leather)
    const worn = p.getComponent("minecraft:equippable").getEquipment("Chest")?.typeId === "minecraft:iron_chestplate";
    assert.equal((worn ? 1 : 0) + L.countItem(p, "minecraft:iron_chestplate"), 1);
    assert.match(kits.claimKit(p, "Supporter").error, /On cooldown for (7d 0h|6d 23h)/);
    assert.match(kits.claimKit(p, "Supporter II").error, /Requires the Donator II \/ Donator III chat rank/);
    // the gate reads ranks the way chatranks.js does: vanilla /tag with the rank's NAME counts too
    p.addTag("rank:Donator II");
    assert.equal(kits.canClaim(p, kits.getKit("Supporter II")).ok, true);
    p.removeTag("rank:Donator II");
    leave(p);
});

test("an offline buyer: the package waits and everything arrives on their next join", async () => {
    const p = await newPlayer("Away");
    leave(p);
    const id = command("give.package", { target: target(p), package: "Donator III" });
    assert.equal(resultOf(id).status, "queued");
    rejoin(p);
    assert.deepEqual(perkSummary(p).p, {}, "nothing yet: it waits for the join's own messages");
    H.runTicks(deliver.JOIN_DELAY_TICKS + 1);
    assert.equal(resultOf(id).status, "delivered", resultOf(id).detail);
    assert.doesNotMatch(resultOf(id).detail, /not given/);
    assert.deepEqual(perkSummary(p).p, passesOf(tier("donator_3"), clock));
    assert.deepEqual(rankTags(p), ["rank:donator3"]);
    assert.equal(unlockedCount(p), echestCfg().start + 9);
    assert.equal(kitAccess(p).length, 3);
    leave(p);
});

test("a class package unlocks the paid class (online and offline) and the shrine then lets them swear the oath", async () => {
    const before = JSON.stringify(PAID_CLASSES);
    const p = await newPlayer("Seeker");
    const c = classById("hollowborn");
    const shrine = shrines.placeShrine("minecraft:overworld", { x: 40, y: 64, z: 40 }, c.id, "minecraft:lodestone");
    assert.ok(shrines.paidLocked(p, c));
    assert.equal(shrines.swearOath(p, c.id).ok, false, "locked before");
    const res = give(p, "class_hollowborn");
    assert.equal(res.status, "done", res.detail);
    assert.ok(p.hasTag(shrines.PAID_TAG(c.id)));
    assert.equal(shrines.paidLocked(p, c), false);
    ui.pick(p, "§l§aSwear the Oath"); // the shrine page now offers the oath (a classless player: no confirm)
    await shrines.openShrine(p, shrine);
    await L.settle();
    L.answered();
    assert.equal(getClassId(p), c.id, "sworn at the shrine");
    const again = give(p, "class_hollowborn");
    assert.equal(again.status, "done", "already unlocked: nothing to give, nothing failed");
    assert.ok(said(p, "You already have the"), L.last(p));
    leave(p);

    const q = await newPlayer("Wanderer");
    leave(q);
    const id = command("give.package", { target: target(q), package: "class_galeborn" });
    assert.equal(resultOf(id).status, "queued");
    rejoin(q);
    H.runTicks(deliver.JOIN_DELAY_TICKS + 1);
    assert.equal(resultOf(id).status, "delivered");
    assert.ok(q.hasTag("classes:galeborn") && !q.hasTag("classes:hollowborn"), "that class only");
    assert.equal(JSON.stringify(PAID_CLASSES), before, "the classes' power is untouched");
    leave(q);
});

test("ender chest slots never go past 27; a full chest still counts as delivered", async () => {
    const p = await newPlayer("Hoarder");
    setUnlockedCount(p, 24);
    const res = give(p, "donator_3");
    assert.equal(res.status, "done");
    assert.equal(unlockedCount(p), SLOTS);
    assert.ok(said(p, `(${SLOTS} is the most there is)`), L.last(p));
    const more = give(p, "donator_3");
    assert.equal(more.status, "done");
    assert.doesNotMatch(more.detail, /not given/, more.detail);
    assert.equal(unlockedCount(p), SLOTS);
    assert.ok(said(p, `You already have all ${SLOTS} ender chest slots`));
    leave(p);
});

test("re-delivery stacks: time on top, the better level kept, filled up to the 30-day cap; slots add; one rank", async () => {
    const p = await newPlayer("Loyal");
    const t0 = clock;
    const start = unlockedCount(p);
    give(p, "donator_1");
    clock += 24 * HOUR; // a day later, the same tier again
    give(p, "donator_1");
    const week = 7 * 24 * HOUR;
    const twoWeeks = Object.fromEntries(Object.keys(V3.donator_1.perks).map((id) => [id, { l: 1, u: t0 + 2 * week }]));
    assert.deepEqual(perkSummary(p).p, twoWeeks, "a second week on top of all six passes");
    assert.deepEqual(rankTags(p), ["rank:donator1"]);
    assert.equal(unlockedCount(p), start + 6, "+3 and +3");

    const res = give(p, "donator_3"); // 13 days left + 30 days > the 30-day cap
    assert.doesNotMatch(res.detail, /not given/, res.detail);
    const cap = clock + MAX_PASS_HOURS * HOUR;
    const pass = perkSummary(p).p;
    assert.deepEqual(Object.keys(pass).sort(), Object.keys(V3.donator_3.perks).sort(), "all 13 passes run");
    for (const id of Object.keys(V3.donator_3.perks)) assert.equal(pass[id].u, cap, `${id}: up to the cap`);
    assert.deepEqual([pass.haste.l, pass.speed.l, pass.magnet.l, pass.sellboost.l, pass.doubledrops.l], [3, 2, 2, 2, 1], "the better level");
    assert.ok(said(p, "Haste III§a pass is topped up to the 30-day maximum"), p.messages.slice(-20).join(" | "));
    assert.equal(unlockedCount(p), start + 15, "+9 on top");
    assert.deepEqual(rankTags(p).sort(), ["rank:donator1", "rank:donator3"]);
    assert.equal(cr.topChatRank(p).id, "donator3", "the higher rank shows");

    clock += HOUR;
    const low = give(p, "donator_1"); // a lower tier on top: the better level stays, nothing fails
    assert.doesNotMatch(low.detail, /not given/, low.detail);
    assert.equal(perkSummary(p).p.haste.l, 3);
    assert.equal(perkSummary(p).p.haste.u, clock + MAX_PASS_HOURS * HOUR);
    assert.equal(perkSummary(p).p.keepinv.u, cap, "a perk the lower tier lacks is left as it was");
    assert.equal(unlockedCount(p), start + 18);
    leave(p);
});

test("the reward editor can add ender chest slots and a class unlock to any package (admins building their own)", async () => {
    const { PACKAGE_BUTTONS } = await import(`${S}discord/menu_packages.js`);
    const { REWARD_EDITOR_BUTTONS } = await import(`${S}core/rewards_ui.js`);
    const made = packages.createPackage("Custom Store", "slots and a class");
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.packages);
    ui.pick(admin, "Custom Store\n§80 things in it");
    ui.pick(admin, PACKAGE_BUTTONS.contents);
    ui.pick(admin, REWARD_EDITOR_BUTTONS.addType("Ender chest slots"));
    ui.respond(admin, { formValues: [3] });
    ui.pick(admin, REWARD_EDITOR_BUTTONS.addType("Class unlock"));
    ui.respond(admin, { formValues: [2] }); // the third paid class
    for (let i = 0; i < 4; i++) ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    const pkg = packages.getPackage(made.pkg.id);
    assert.deepEqual(pkg.rewards, [{ type: "echestslots", slots: 3 }, { type: "classunlock", class: PAID_CLASSES[2].id }]);
    assert.deepEqual(packages.packageLines(pkg), ["§b+3 ender chest slots", `${PAID_CLASSES[2].color}${PAID_CLASSES[2].name}§d class unlock`]);
    packages.deletePackage(made.pkg.id);
});

test("no scheduled callback threw", () => {
    setPerkClock(undefined);
    L.noExceptions();
});

await run();

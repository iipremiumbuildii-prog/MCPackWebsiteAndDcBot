// scenario.donor_presets_upgrade - a world that installed the v2 donation presets (discord/donor_presets.js
// VERSIONS) moving to CONTRACT v3 on its next start, once: every preset package still exactly as v2
// installed it becomes v3; one an admin edited is never overwritten and a deleted one stays deleted;
// each paid class with no price gets the store price ("$4.99") and an admin's own price stays. Then the
// admin's "Add Donation Presets" brings back the deleted one and offers "Update to v3" for the edited
// one (declined: nothing changes; confirmed: v3 is put back and logged). An upgraded package delivers
// the v3 contents. A restart upgrades in the module's start, before the first queued give or code; v2
// packages on a world without the auto-install flag are upgraded too. Run from ROOT:
//   node harness/runall.mjs scenario.donor_presets_upgrade
// The v2 world is set up before the auto-install's delay runs out: the FIRST test is the upgrade.
// NOT covered: the fresh-world install and the tiers themselves (scenario.donor_presets); the bot's side.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, world, command, hello, out, take, resultOf, join, leave, said } = L;
const S = "../../BP/scripts/";
const { openAdminPanel } = await import(`${S}menus.js`);
const packages = await import(`${S}discord/packages.js`);
const deliver = await import(`${S}discord/deliver.js`);
const codes = await import(`${S}discord/codes.js`);
const { ADMIN_BUTTONS } = await import(`${S}discord/menu_admin.js`);
const presets = await import(`${S}discord/donor_presets.js`);
const D = await import(`${S}discord/donor_presets_data.js`);
const prices = await import(`${S}classes/prices.js`);
const { readLog } = await import(`${S}staff/logs.js`);
const { perkSummary, setPerkClock } = await import(`${S}perkshop/perks.js`);
const { echestCfg, unlockedCount } = await import(`${S}echest/config.js`);

const admin = join("Boss", { op: true });
hello();
const SERVER_SETUP = "§lServer & Setup§r\n§8settings, tools, wizard";
const DISCORD = "Discord Link\n§8bot, packages, links";
const v2 = (id) => D.DONOR_PACKAGES_V2.find((p) => p.id === id);
const v3 = (id) => D.DONOR_PACKAGES.find((p) => p.id === id);
/** A package exactly as packages.js keeps it for this preset (all the presets' texts fit uncut). */
const stored = (def) => ({ id: def.id, name: def.name, about: def.about, rewards: def.rewards, ranks: def.ranks });
const MY_TEXT = "Donator II - the owner's own words";
let clock = 1_900_000_000_000;
setPerkClock(() => clock);

// The world as the v2 build left it: ranks, kits and the v2 packages, the auto-install flag, no version.
presets.installDonorPresets();
for (const def of D.DONOR_PACKAGES_V2) packages.updatePackage(def.id, { about: def.about, rewards: def.rewards, ranks: def.ranks });
world.setDynamicProperty(D.DONOR_PRESET_FLAG, true);
// what the owner did there: edited one preset, deleted another, priced one class
packages.updatePackage("donator_2", { about: MY_TEXT });
packages.deletePackage("donator_3");
prices.setPrice("galeborn", "3 EUR");
take();

function openPresets() {
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.packages);
    ui.pick(admin, presets.DONOR_PRESET_BUTTON);
}

// -------------------------------------------------------------------------------------------
test("a v2 world moves to v3 once: untouched presets updated, an edited one kept, a deleted one stays deleted", () => {
    assert.equal(presets.donorPresetsVersion(), 2, "the auto-install flag alone = v2");
    assert.deepEqual(packages.getPackage("donator_1"), stored(v2("donator_1")), "set up as v2 installed it");
    assert.deepEqual(presets.outdatedDonorPresets().map((p) => p.id), ["donator_1", "donator_2"]);
    H.runTicks(presets.AUTO_DELAY_TICKS + 2);
    assert.equal(world.getDynamicProperty(D.DONOR_PRESET_VERSION_KEY), 3);
    assert.deepEqual(packages.getPackage("donator_1"), stored(v3("donator_1")), "untouched v2 -> v3");
    assert.deepEqual(packages.getPackage("donator_2"), { ...stored(v2("donator_2")), about: MY_TEXT }, "edited: never overwritten");
    assert.equal(packages.getPackage("donator_3"), undefined, "deleted on purpose: not pushed back");
    for (const c of D.CLASS_PACKAGES) assert.deepEqual(packages.getPackage(c.id), stored(c), `${c.id}: the same in v2 and v3`);
    assert.deepEqual(presets.outdatedDonorPresets().map((p) => p.id), ["donator_2"]);
    const told = out("packages").at(-1)?.list.find((p) => p.id === "donator_1");
    assert.equal(told?.about, v3("donator_1").about, "Discord hears the new description");
    const log = readLog("mod", "Donation presets")[0]?.x ?? "";
    assert.equal(log, "v2 to v3: updated donator_1; edited, left alone: donator_2");
    assert.equal(presets.autoInstallDonorPresets(), false, "once per world");
    assert.deepEqual(packages.getPackage("donator_1"), stored(v3("donator_1")));
});

test("class prices: the classes with no price get the store price once; the admin's own price stays", () => {
    assert.deepEqual([prices.priceOf("hollowborn"), prices.priceOf("galeborn"), prices.priceOf("starwright")], ["$4.99", "3 EUR", "$4.99"]);
    prices.setPrice("starwright", ""); // hidden by the admin afterwards
    world.setDynamicProperty(D.DONOR_PRESET_VERSION_KEY, 3);
    assert.equal(presets.autoInstallDonorPresets(), false);
    assert.equal(prices.priceOf("starwright"), "", "never seeded again");
    prices.setPrice("starwright", D.CLASS_PRICE);
});

test("an upgraded package delivers the v3 contents through /give package", async () => {
    const p = join("Fan");
    H.runTicks(deliver.JOIN_DELAY_TICKS + 5);
    const start = unlockedCount(p);
    const id = command("give.package", { target: { playerId: p.id, name: p.name }, package: "donator_1" });
    assert.equal(resultOf(id).status, "done", resultOf(id).detail);
    assert.deepEqual(Object.keys(perkSummary(p).p), ["autosell", "haste", "speed", "nightvision", "magnet", "autosmelt"]);
    assert.equal(unlockedCount(p), start + 3);
    assert.equal(start, echestCfg().start);
    leave(p);
});

test("Add Donation Presets brings back the deleted one, then offers 'Update to v3' for the edited one; Cancel keeps it", async () => {
    openPresets();
    ui.respond(admin, { selection: 1 }); // Add donator_3
    ui.respond(admin, { selection: 0 }); // "Update to v3": Cancel
    ui.respond(admin, { canceled: true }); // the Packages screen again
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.ok(said(admin, "Added 0 chat rank(s), 0 kit(s) and 1 package(s)."), L.last(admin));
    assert.deepEqual(packages.getPackage("donator_3"), stored(v3("donator_3")), "brought back at v3");
    assert.equal(packages.getPackage("donator_2").about, MY_TEXT, "declined: still the owner's");

    // what the offer says (the next form is only looked at, then closed)
    const seen = ui.discover(admin);
    void presets.donorPresetsFlow(admin, () => undefined);
    const form = await seen;
    await L.settle();
    assert.equal(form.title, "Donation Presets v3");
    assert.match(form.body, /It was edited in this world, so the automatic v3 update left it alone:\n\n§7- package §fDonator II§7 \(donator_2\)\n/);
    assert.match(form.body, /Update to v3 puts the v3 name, description, rewards and ranks back \(your edits are lost\)/);
    assert.equal(form.button2, "Update to v3");
});

test("'Update to v3' puts the v3 preset back and logs it; then nothing is left to offer", async () => {
    openPresets();
    ui.respond(admin, { selection: 1 }); // Update to v3
    ui.respond(admin, { canceled: true }); // the Packages screen again
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.ok(said(admin, "Updated to v3: donator_2."), L.last(admin));
    assert.deepEqual(packages.getPackage("donator_2"), stored(v3("donator_2")));
    assert.equal(readLog("mod", admin.name)[0]?.x, "updated donation presets to v3: donator_2");
    assert.deepEqual(presets.outdatedDonorPresets(), []);

    openPresets();
    ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.ok(said(admin, "Every donation preset is already here (same id or name) and at v3."), L.last(admin));
});

test("a v2 world nobody touched: all three tiers move to v3 at once", () => {
    for (const def of D.DONOR_PACKAGES_V2) packages.updatePackage(def.id, { about: def.about, rewards: def.rewards, ranks: def.ranks });
    world.setDynamicProperty(D.DONOR_PRESET_VERSION_KEY, undefined);
    assert.equal(presets.donorPresetsVersion(), 2);
    assert.equal(presets.autoInstallDonorPresets(), true);
    for (const def of D.DONOR_PACKAGES) assert.deepEqual(packages.getPackage(def.id), stored(def), def.id);
    assert.equal(readLog("mod", "Donation presets")[0]?.x, "v2 to v3: updated donator_1, donator_2, donator_3");
});

test("a v2 world's restart upgrades in the module's start, before a give or code the bot queued arrives", () => {
    const p = join("Early");
    H.runTicks(deliver.JOIN_DELAY_TICKS + 5);
    for (const def of D.DONOR_PACKAGES_V2) packages.updatePackage(def.id, { about: def.about, rewards: def.rewards, ranks: def.ranks });
    world.setDynamicProperty(D.DONOR_PRESET_VERSION_KEY, undefined);
    assert.equal(presets.donorPresetsVersion(), 2);
    presets.scheduleDonorAutoInstall(); // what the discord module's init() runs; no tick passes
    for (const def of D.DONOR_PACKAGES) assert.deepEqual(packages.getPackage(def.id), stored(def), `${def.id}: at once`);
    assert.equal(world.getDynamicProperty(D.DONOR_PRESET_VERSION_KEY), 3);
    // the first commands after the start snapshot the package: they must carry v3
    const code = command("code.create", { code: "SG-EARL-YYYY", rewards: [{ kind: "package", package: "donator_3" }], uses: 1, expiresAt: L.clockNow() + 86400000 });
    assert.equal(resultOf(code).status, "done", resultOf(code).detail);
    const give = command("give.package", { target: { playerId: p.id, name: p.name }, package: "donator_2" });
    assert.equal(resultOf(give).status, "done", resultOf(give).detail);
    assert.deepEqual(Object.keys(perkSummary(p).p), v3("donator_2").rewards.filter((r) => r.type === "perk").map((r) => r.perk), "the v3 passes");
    assert.deepEqual(codes.findCode("SG-EARL-YYYY").rec.rewards[0].d.snap.rewards, v3("donator_3").rewards, "the code holds the v3 tier");
    leave(p);
});

test("v2 packages on a world without the auto-install flag (the button pressed before it ran) are upgraded too", () => {
    for (const def of D.DONOR_PACKAGES_V2) packages.updatePackage(def.id, { about: def.about, rewards: def.rewards, ranks: def.ranks });
    packages.updatePackage("donator_1", { about: MY_TEXT });
    world.setDynamicProperty(D.DONOR_PRESET_FLAG, undefined);
    world.setDynamicProperty(D.DONOR_PRESET_VERSION_KEY, undefined);
    assert.equal(presets.donorPresetsVersion(), 0);
    presets.scheduleDonorAutoInstall();
    assert.deepEqual(packages.getPackage("donator_2"), stored(v2("donator_2")), "a world that looks fresh waits for the delay");
    H.runTicks(presets.AUTO_DELAY_TICKS + 2);
    assert.deepEqual([world.getDynamicProperty(D.DONOR_PRESET_FLAG), world.getDynamicProperty(D.DONOR_PRESET_VERSION_KEY)], [true, 3]);
    for (const id of ["donator_2", "donator_3"]) assert.deepEqual(packages.getPackage(id), stored(v3(id)), `${id}: untouched v2 -> v3`);
    assert.deepEqual(packages.getPackage("donator_1"), { ...stored(v2("donator_1")), about: MY_TEXT }, "edited: never overwritten");
    assert.equal(readLog("mod", "Donation presets")[0]?.x, "v0 to v3: updated donator_2, donator_3; edited, left alone: donator_1");
    assert.equal(packages.listPackages().filter((x) => x.id.startsWith("donator_")).length, 3, "nothing doubled");
    presets.updateDonorPresets(["donator_1"]);
});

test("no scheduled callback threw", () => {
    setPerkClock(undefined);
    L.noExceptions();
});

await run();

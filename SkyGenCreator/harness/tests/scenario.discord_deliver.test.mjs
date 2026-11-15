// scenario.discord_deliver - gives for players who are not online: parked in the world, delivered on
// their next join with a chat line and a "delivered" result, never twice; banned players wait; the
// Packages admin screens (made with the shared reward editor) and give.package; cancelling a waiting
// delivery from the admin screen; the "discord" reset part. Run from ROOT:
//   node harness/runall.mjs scenario.discord_deliver
// NOT covered: what a real client shows; the HTTP side.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, command, hello, out, take, resultOf, resultsOf, join, leave, rejoin, said, sendIn } = L;
const S = "../../BP/scripts/";
const { ItemStack } = await import("../mock/server.js");
const { getMoney } = await import(`${S}core/money.js`);
const { resetPlayer } = await import(`${S}core/reset.js`);
const { banPlayer, unban } = await import(`${S}staff/punish.js`);
const { openAdminPanel } = await import(`${S}menus.js`);
const deliver = await import(`${S}discord/deliver.js`);
const packages = await import(`${S}discord/packages.js`);
const links = await import(`${S}discord/links.js`);
const { ADMIN_BUTTONS } = await import(`${S}discord/menu_admin.js`);
const { PACKAGE_BUTTONS } = await import(`${S}discord/menu_packages.js`);
const { REWARD_EDITOR_BUTTONS } = await import(`${S}core/rewards_ui.js`);

const admin = join("Boss", { op: true });
const amy = join("Amy");
H.runTicks(80);
hello();
take();
const target = (p) => ({ playerId: p.id, name: p.name });
const SERVER_SETUP = "§lServer & Setup§r\n§8settings, tools, wizard";
const DISCORD = "Discord Link\n§8bot, packages, links";

// -------------------------------------------------------------------------------------------
test("an offline player's give is parked (queued), then delivered on their next join with a chat line", () => {
    const before = getMoney(amy);
    leave(amy);
    const id = command("give.money", { target: target(amy), amount: 500 });
    assert.deepEqual([resultOf(id).ok, resultOf(id).status], [true, "queued"]);
    assert.match(resultOf(id).detail, /Amy is offline - \$500 waits for their next join/);
    assert.equal(deliver.pendingCount(), 1);
    H.runTicks(2);
    assert.equal(typeof L.world.getDynamicProperty("sg:discord_pending"), "number", "parked in the world");

    const again = { id, type: "give.money", by: "Mod#1", target: target(amy), amount: 500 };
    sendIn(again);
    assert.deepEqual(resultsOf(id).map((r) => r.status), ["queued", "queued"], "a re-send is answered, not parked twice");
    assert.equal(deliver.pendingCount(), 1);

    rejoin(amy);
    H.runTicks(deliver.JOIN_DELAY_TICKS - 5);
    assert.equal(getMoney(amy), before, "not straight away: after the join's own messages");
    H.runTicks(10);
    assert.equal(getMoney(amy), before + 500);
    assert.ok(said(amy, "You received §f$500"), L.last(amy));
    assert.deepEqual([resultOf(id).ok, resultOf(id).status], [true, "delivered"]);
    assert.equal(deliver.pendingCount(), 0);

    sendIn(again);
    H.runTicks(1);
    assert.equal(getMoney(amy), before + 500, "a re-send after delivery is not applied again");
    assert.equal(resultOf(id).status, "delivered");
});

test("a name that never joined: parked by name, delivered when that name joins", () => {
    const id = command("give.item", { target: { name: "Newcomer" }, item: "minecraft:emerald", amount: 3 });
    assert.equal(resultOf(id).status, "queued");
    assert.match(resultOf(id).detail, /Newcomer has never joined this server - check the spelling; 3x Emerald waits in case they do join/);
    const money = command("give.money", { target: { name: "NEWCOMER" }, amount: 25 });
    assert.equal(resultOf(money).status, "queued");
    const p = join("Newcomer");
    H.runTicks(deliver.JOIN_DELAY_TICKS + 1);
    assert.equal(L.countItem(p, "minecraft:emerald"), 3);
    assert.equal(getMoney(p), 125, "starting balance + 25");
    assert.deepEqual([resultOf(id).status, resultOf(money).status], ["delivered", "delivered"]);
    assert.equal(p.messages.filter((m) => m.includes("You received")).length, 2, "one line per delivery");
});

test("a banned player: the give waits (even online) and arrives once the ban is lifted", () => {
    const rex = join("Rex");
    H.runTicks(70);
    banPlayer({ id: rex.id, name: rex.name }, { seconds: 0, reason: "test", byName: "Boss" });
    const before = getMoney(rex);
    const id = command("give.money", { target: target(rex), amount: 10 });
    assert.deepEqual([resultOf(id).status], ["queued"]);
    assert.match(resultOf(id).detail, /Rex is banned/);
    H.runTicks(220);
    assert.equal(getMoney(rex), before, "not while banned");
    unban("Rex", "Boss");
    H.runTicks(101);
    assert.equal(getMoney(rex), before + 10, "the sweep delivers it once the ban is gone");
    assert.equal(resultOf(id).status, "delivered");
    leave(rex);
});

// -------------------------------------------------------------------------------------------
test("Packages: an admin makes one in game - item from the hand, money, a chat rank - and Discord gets the list", async () => {
    const c = admin.getComponent("minecraft:inventory").container;
    const sword = new ItemStack("minecraft:diamond_sword", 1);
    sword.nameTag = "§6Store Sword";
    c.setItem(admin.selectedSlotIndex, sword);
    take();
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.packages);
    ui.pick(admin, PACKAGE_BUTTONS.add);
    ui.respond(admin, { formValues: ["VIP Starter", "the VIP rank, a sword and $5k"] });
    ui.pick(admin, PACKAGE_BUTTONS.contents);
    ui.pick(admin, REWARD_EDITOR_BUTTONS.addHand);
    ui.pick(admin, REWARD_EDITOR_BUTTONS.addMoney);
    ui.respond(admin, { formValues: ["5000"] });
    ui.pick(admin, "§l« Back");
    ui.pick(admin, PACKAGE_BUTTONS.ranks);
    // one toggle per rank, highest first (the Donator presets - scenario.donor_presets - are there too)
    ui.respond(admin, { formValues: packages.rankChoices().map((r) => r.id === "VIP") });
    ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();

    const pkg = packages.findPackage("vip starter");
    assert.ok(pkg, "made");
    assert.equal(pkg.id, "vip_starter");
    assert.deepEqual(pkg.rewards.map((r) => r.type), ["item", "money"]);
    assert.equal(pkg.rewards[0].item.nameTag, "§6Store Sword");
    assert.equal(pkg.rewards[1].amount, 5000);
    assert.deepEqual(pkg.ranks, ["VIP"]);
    const sent = out("packages").at(-1);
    const { DONOR_PACKAGES } = await import(`${S}discord/donor_presets_data.js`);
    const presets = new Set(DONOR_PACKAGES.map((p) => p.id));
    assert.deepEqual(sent.list.filter((p) => !presets.has(p.id)), [{ id: "vip_starter", name: "VIP Starter", about: "the VIP rank, a sword and $5k" }]);
    const listed = command("packages.list");
    assert.equal(resultOf(listed).detail, `sent the list of ${packages.listPackages().length} package(s)`);
    assert.equal(packages.createPackage("vip starter").ok, false, "names are unique, any case");
});

test("give.package: everything in it to an online player; by name or id; an unknown package is refused", () => {
    const zed = join("Zed");
    H.runTicks(70);
    const before = getMoney(zed);
    const id = command("give.package", { target: target(zed), package: "VIP Starter" });
    assert.equal(resultOf(id).status, "done", resultOf(id).detail);
    assert.equal(getMoney(zed), before + 5000);
    assert.equal(L.countItem(zed, "minecraft:diamond_sword"), 1);
    assert.ok(zed.hasTag("rank:VIP"));
    assert.ok(said(zed, "You received §fthe VIP Starter package"), L.last(zed));
    const bad = command("give.package", { target: target(zed), package: "Mega" });
    assert.deepEqual([resultOf(bad).ok, resultOf(bad).detail], [false, 'there is no package called "Mega"']);
    leave(zed);
});

test("a package with crate keys and a server command (added in the editor) hands out real keys and runs the command", async () => {
    const crates = await import(`${S}crates/store.js`);
    const { keyCrateOf } = await import(`${S}crates/keys.js`);
    const made = crates.createCrate("Vote");
    assert.ok(made.ok ?? made, "a crate to take keys from");
    const pkg = packages.createPackage("Voter Pack", "3 vote keys").pkg;
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.packages);
    ui.pick(admin, "Voter Pack\n§80 things in it");
    ui.pick(admin, PACKAGE_BUTTONS.contents);
    ui.pick(admin, REWARD_EDITOR_BUTTONS.addType("Crate key"));
    ui.respond(admin, { formValues: [0, "3", false] }); // crate, how many, virtual
    ui.pick(admin, REWARD_EDITOR_BUTTONS.addCommand);
    ui.respond(admin, { formValues: ["say {player} voted", "a shout-out"] });
    for (let i = 0; i < 4; i++) ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.deepEqual(packages.getPackage(pkg.id).rewards.map((r) => r.type), ["key", "command"]);

    const una = join("Una");
    H.runTicks(70);
    const rec = L.recordCommands(() => ({ successCount: 1 }));
    try {
        const id = command("give.package", { target: target(una), package: "Voter Pack" });
        assert.equal(resultOf(id).status, "done", resultOf(id).detail);
        assert.ok(rec.ran.includes('say "Una" voted'), rec.ran.join(" | "));
    } finally {
        rec.restore();
    }
    const c = una.getComponent("minecraft:inventory").container;
    const keys = [...Array(c.size).keys()].map((i) => c.getItem(i)).filter((s) => s && keyCrateOf(s));
    assert.equal(keys.reduce((n, s) => n + s.amount, 0), 3, "three real crate keys");
    leave(una);
});

test("give.package to an offline player keeps the package as it was sent, even if it is edited before they join", () => {
    const yan = join("Yan");
    H.runTicks(70);
    const before = getMoney(yan);
    leave(yan);
    const id = command("give.package", { target: target(yan), package: "vip_starter" });
    assert.equal(resultOf(id).status, "queued");
    const pkg = packages.findPackage("vip_starter");
    packages.updatePackage(pkg.id, { rewards: pkg.rewards.filter((r) => r.type !== "money") });
    rejoin(yan);
    H.runTicks(deliver.JOIN_DELAY_TICKS + 1);
    assert.equal(getMoney(yan), before + 5000, "the money that was in it when it was sent");
    assert.equal(L.countItem(yan, "minecraft:diamond_sword"), 1);
    assert.equal(resultOf(id).status, "delivered");
});

test("an admin cancels a waiting delivery from the screen; Discord is told", async () => {
    const wes = join("Wes");
    H.runTicks(70);
    leave(wes);
    const id = command("give.money", { target: target(wes), amount: 77 });
    const entry = deliver.pendingList().find((e) => e.c === id);
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.pending(1));
    ui.pick(admin, `${entry.name}\n§8${entry.what}`);
    ui.pick(admin, ADMIN_BUTTONS.cancel);
    ui.respond(admin, { selection: 1 });
    ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.equal(deliver.pendingCount(), 0);
    assert.deepEqual([resultOf(id).ok, resultOf(id).status, resultOf(id).detail], [false, "failed", "cancelled in game: by Boss"]);
    const before = getMoney(wes);
    rejoin(wes);
    H.runTicks(deliver.JOIN_DELAY_TICKS + 1);
    assert.equal(getMoney(wes), before, "nothing arrives");
    leave(wes);
});

test("the reset part (unticked by default): drops the Discord link (the bot is told) and what waits for them", () => {
    const vic = join("Vic");
    H.runTicks(70);
    command("link.result", { code: "ABC123", playerId: vic.id, ok: true, discordTag: "vic#0001" });
    assert.equal(links.linkOf(vic.id)?.tag, "vic#0001");
    leave(vic);
    const id = command("give.money", { target: target(vic), amount: 5 });
    take();
    const outcome = resetPlayer({ id: vic.id, name: vic.name }, ["discord"]);
    assert.deepEqual(outcome.done, ["Discord link and waiting deliveries"]);
    assert.equal(links.linkOf(vic.id), undefined);
    assert.deepEqual(out("unlink").map((e) => [e.playerId, e.name]), [[vic.id, "Vic"]]);
    assert.deepEqual([resultOf(id).status, resultOf(id).detail], ["failed", "cancelled in game: the player was reset"]);
    assert.equal(deliver.pendingCount(), 0);
});

test("no scheduled callback threw", () => {
    L.noExceptions();
});

await run();

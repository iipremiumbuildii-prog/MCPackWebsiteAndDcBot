// Scenario tests for King of the Hill (koth/): capture, contest, team capture, the percentage
// reward, the anti-abuse rules, holder-must-stay, the event schedule, Pulse Dust, the player view and
// the floating labels across a script reload. AFK zones are in scenario.afk.test.mjs. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.koth.test.mjs
//
// Time: the module does one pass a second (every 20 ticks), so sec(n) = runTicks(20 * n) is exactly
// n passes whatever the phase. Players listed as "active" turn their view each second; anyone else
// is standing still and becomes idle after the idle limit, exactly as in game.
//
// NOT covered here (be blunt): what the action bar / labels look like on a real screen, the real
// engine's chunk-loading order for label entities (the grace period is only read, not raced), and
// whether a real server counts world/antiidle.js's nudge as activity (irrelevant to KOTH by design).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { GameMode, ItemStack, system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const KOTH_INDEX = fileURLToPath(new URL("../../BP/scripts/koth/index.js", import.meta.url));
if (!existsSync(KOTH_INDEX)) {
    test("SKIP koth (no BP/scripts/koth/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { initStats, getStat } = await import("../../BP/scripts/core/stats.js");
    const { initMoney, getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { REWARD_EDITOR_BUTTONS, editRewards } = await import("../../BP/scripts/core/rewards_ui.js");
    await import("../../BP/scripts/gens/index.js");
    await import("../../BP/scripts/eco/index.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/social/index.js");
    await import("../../BP/scripts/server/index.js");
    await import("../../BP/scripts/koth/index.js");
    const { sellMultiplier } = await import("../../BP/scripts/eco/sell.js");
    const { getPrice } = await import("../../BP/scripts/eco/prices.js");
    const teams = await import("../../BP/scripts/social/teams.js");
    const regions = await import("../../BP/scripts/world/regions.js");
    const wand = await import("../../BP/scripts/world/zonewand.js");
    const common = await import("../../BP/scripts/server/common.js");
    const store = await import("../../BP/scripts/koth/store.js");
    const hills = await import("../../BP/scripts/koth/hills.js");
    const admin = await import("../../BP/scripts/koth/admin.js");
    const pulse = await import("../../BP/scripts/koth/pulse.js");
    const view = await import("../../BP/scripts/koth/player.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    initStats();
    initMoney();
    for (const id of ["gens", "eco", "social", "server", "koth"]) getModule(id).init();

    let T = Date.UTC(2026, 8, 22, 12, 0, 0);
    common.setServerClock(() => T);

    const dim = __harness.dimension();
    const DUST = "sg:pulse_dust";
    const OFF = { x: 500.5, y: 65, z: 500.5 }; // far from every hill
    const ON = { x: 0.5, y: 65, z: 0.5 }; // the middle of Main Hill
    const boss = __harness.addPlayer({ name: "Boss", op: true, location: { ...ON } });

    // --- helpers ------------------------------------------------------------------------------
    async function flush() {
        for (let i = 0; i < 100; i++) await Promise.resolve();
    }
    async function drive(opener, label) {
        __uiHarness.clear();
        __harness.clearExceptions();
        await opener();
        await flush();
        const ex = __harness.getExceptions();
        assert.deepEqual(ex, [], `${label} threw: ${ex[0]?.stack ?? ex[0]}`);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
    }
    function look(p) {
        const r = p.getRotation();
        p.setRotation({ x: r.x, y: (r.y + 10) % 360 });
    }
    function sec(n = 1, active = []) {
        for (let i = 0; i < n; i++) {
            for (const p of active) look(p);
            __harness.runTicks(20);
        }
    }
    function put(p, pos) {
        p.teleport({ ...pos });
    }
    function inv(p) {
        return p.getComponent("minecraft:inventory").container;
    }
    function countOf(p, typeId) {
        const c = inv(p);
        let n = 0;
        for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === typeId) n += c.getItem(i).amount;
        return n;
    }
    function labelsOf(hill) {
        return dim.getEntities({ type: "sg:hologram", tags: [`sgkoth:${hill.id}`] });
    }
    // A hill's label text with the colour codes stripped.
    function labelText(hill) {
        return String(labelsOf(hill)[0]?.nameTag ?? "").replace(/§./g, "");
    }
    function said(text) {
        return __harness.worldMessages().some((m) => String(m).includes(text));
    }
    function lastMsg(p) {
        return String(p.messages[p.messages.length - 1] ?? "");
    }
    const players = {};
    function newPlayer(name, money = 100000) {
        const p = __harness.addPlayer({ name, location: { ...OFF } });
        setMoney(p, money);
        players[name] = p;
        return p;
    }
    function stone(pos) {
        dim.setBlockType(pos, "minecraft:stone");
        return dim.getBlock(pos);
    }
    // Two Zone Wand clicks, exactly as world/zonewand.js receives them (see scenario.zonewand).
    function markWithWand(p, a, b) {
        inv(p).setItem(0, new ItemStack("sg:zone_wand", 1));
        p.selectedSlotIndex = 0;
        __harness.runTicks(10);
        __harness.fireBefore("playerBreakBlock", { player: p, block: stone(a), dimension: dim, itemStack: inv(p).getItem(0) });
        __harness.runTicks(1);
        __harness.fireBefore("playerInteractWithBlock", { player: p, block: stone(b), blockFace: "Up", faceLocation: b, itemStack: inv(p).getItem(0), isFirstEvent: true });
        __harness.runTicks(1);
    }
    async function settings(values) {
        await drive(async () => {
            __uiHarness.respond(boss, { formValues: values });
            await admin.openKothSettings(boss, () => undefined);
        }, "KOTH settings");
    }

    // ---------------------------------------------------------------------------------------------
    // Making hills (admin screens, never typed coordinates)
    // ---------------------------------------------------------------------------------------------

    let main; // "Main Hill": around Boss at 0,65,0, radius 4 -> -4..4, 61..69, -4..4
    let north; // "North Hill": Zone Wand clicks on 100,64,100 and 104,64,104
    test("an admin makes a hill 'around me' through the screens; it is also a PvP-on protected zone", async () => {
        await drive(async () => {
            __uiHarness.pick(boss, "§aNew hill");
            __uiHarness.pick(boss, "Around me\n§r§8a square around you");
            __uiHarness.respond(boss, { formValues: [4] });
            __uiHarness.respond(boss, { formValues: ["Main Hill", 10, 60, true] });
            __uiHarness.respond(boss, { canceled: true }); // the new hill's own screen
            await admin.openHills(boss, undefined);
        }, "new hill around me");
        main = store.findHillByName("Main Hill");
        assert.ok(main, "the hill exists");
        assert.deepEqual([main.min, main.max], [{ x: -4, y: 61, z: -4 }, { x: 4, y: 69, z: 4 }]);
        assert.deepEqual([main.captureSeconds, main.payoutSeconds, main.mustStay], [10, 60, true]);
        assert.deepEqual(main.rewards.map((r) => r.type), ["balancepercent", "item"], "default: % of balance + Pulse Dust");
        const zone = regions.getRegion(main.zone);
        assert.ok(zone, `the protected zone "${main.zone}" exists`);
        assert.equal(zone.priority, 10, "it wins over an enclosing (PvP-off) spawn zone");
        assert.equal(zone.flags.pvp, undefined, "PvP allowed");
        assert.equal(zone.flags.invincible, undefined, "players can be hurt");
        assert.equal(zone.flags.build, false, "no building on the hill");
        assert.ok(boss.messages.some((m) => m.includes("PvP-on protected zone")), "the admin is told");
        assert.equal(labelsOf(main).length, 1, "the label is up straight away");
        assert.match(labelText(main), /Main Hill[\s\S]*Uncaptured[\s\S]*Stand here 10s/);
        put(boss, OFF);
    });

    test("an admin makes a hill from the Zone Wand selection; the box gets standing room and the selection is used up", async () => {
        markWithWand(boss, { x: 100, y: 64, z: 100 }, { x: 104, y: 64, z: 104 });
        assert.ok(wand.getZoneSelection(boss), "two clicks made a selection");
        await drive(async () => {
            __uiHarness.pick(boss, "§aNew hill");
            __uiHarness.pick(boss, "From my wand selection\n§r§85 x 5 blocks");
            __uiHarness.respond(boss, { formValues: ["North Hill", 20, 120, true] });
            __uiHarness.respond(boss, { canceled: true });
            await admin.openHills(boss, undefined);
        }, "new hill from wand");
        north = store.findHillByName("North Hill");
        assert.deepEqual([north.min, north.max], [{ x: 100, y: 64, z: 100 }, { x: 104, y: 67, z: 104 }]);
        assert.deepEqual([north.captureSeconds, north.payoutSeconds], [20, 120]);
        assert.equal(wand.getZoneSelection(boss), undefined, "the wand box was used up");
        assert.equal(labelsOf(north).length, 1);
    });

    test("a hill cannot overlap another hill", () => {
        const res = admin.createHill(boss, { dimension: dim, min: { x: 3, y: 60, z: 3 }, max: { x: 8, y: 66, z: 8 } }, { name: "Clash" });
        assert.equal(res.ok, false);
        assert.match(res.error, /overlaps the hill "Main Hill"/);
    });

    // ---------------------------------------------------------------------------------------------
    // Capture, payout, contest
    // ---------------------------------------------------------------------------------------------

    test("capture takes the hill's capture time, shown on the action bar; then the holder is paid every interval", () => {
        const alice = newPlayer("Alice");
        __harness.clearWorldMessages();
        put(alice, ON);
        sec(9, [alice]);
        assert.equal(main.holder, undefined, "not after 9 seconds");
        assert.equal(alice.hud.actionBar, "§eCapturing §6Main Hill§e: §f9/10s");
        assert.match(labelText(main), /Capturing: Alice 9\/10s/);
        sec(1, [alice]);
        assert.equal(main.holder?.name, "Alice", "captured on the 10th second");
        assert.ok(said("Alice§7 captured §6Main Hill"), "the server is told");
        assert.deepEqual(getModule("koth").hud(alice), { koth: "Alice", kothtime: "1:00", afktime: "none", afkfor: "none" });

        const earned = getStat(alice, "earned");
        sec(59, [alice]);
        assert.equal(getMoney(alice), 100000, "no payout before the interval");
        assert.match(labelText(main), /King: Alice[\s\S]*Next reward in 0:01/);
        sec(1, [alice]);
        assert.equal(getMoney(alice), 101000, "1% of $100,000");
        assert.equal(countOf(alice, DUST), 1, "plus one Pulse Dust");
        assert.equal(getStat(alice, "earned"), earned, "a KOTH payout never counts as earned");
        assert.equal(getStat(alice, "kothpaid"), 1);
    });

    test("a second player on the hill contests it: the payout clock stops and nobody is paid", () => {
        const alice = players.Alice;
        const bob = newPlayer("Bob");
        __harness.clearWorldMessages();
        sec(20, [alice]);
        assert.equal(hills.payLeftOf(main), 40);
        put(bob, { x: -2.5, y: 65, z: -2.5 });
        sec(1, [alice, bob]);
        assert.equal(hills.isContested(main), true);
        assert.ok(said("Main Hill§c is contested!"), "the server is told");
        assert.match(bob.hud.actionBar, /contested/);
        sec(60, [alice, bob]);
        assert.equal(hills.payLeftOf(main), 40, "the payout clock stood still");
        assert.equal(getMoney(alice), 101000, "nobody was paid while contested");
        assert.equal(getMoney(bob), 100000);
        assert.equal(main.holder?.name, "Alice", "the holder keeps the hill while contesting it");
        assert.equal(__harness.worldMessages().filter((m) => String(m).includes("contested")).length, 1, "one broadcast, not one a second");
        assert.match(labelText(main), /Contested!/);
        put(bob, OFF);
        sec(40, [alice]);
        assert.equal(getMoney(alice), 102010, "payout resumes once one side is left");
    });

    test("a contested capture pauses (it is not reset); the capturer finishes once alone", () => {
        const [alice, bob] = [players.Alice, players.Bob];
        const cara = newPlayer("Cara");
        put(alice, OFF);
        sec(1);
        assert.equal(main.holder, undefined, "holder must stay: Alice stepped off and lost it");
        assert.match(lastMsg(alice), /You left .*Main Hill.* up for grabs/);
        put(bob, ON);
        sec(5, [bob]);
        put(cara, { x: 2.5, y: 65, z: 2.5 });
        sec(10, [bob, cara]);
        assert.equal(main.holder, undefined, "nobody captures while contested");
        put(cara, OFF);
        sec(4, [bob]);
        assert.equal(main.holder, undefined, "5 + 4 seconds is not 10");
        sec(1, [bob]);
        assert.equal(main.holder?.name, "Bob", "the paused 5 seconds still counted");
        put(bob, OFF);
        sec(1);
    });

    // ---------------------------------------------------------------------------------------------
    // Teams
    // ---------------------------------------------------------------------------------------------

    test("teammates capture together, never contest each other, and each one on the hill is paid", async () => {
        const tia = newPlayer("Tia", 200000);
        const tom = newPlayer("Tom", 0);
        const tex = newPlayer("Tex", 50000);
        assert.equal(teams.createTeam(tia, "Reds", "RED").ok, true);
        for (const mate of [tom, tex]) {
            __uiHarness.respond(mate, { selection: 1 }); // the invite prompt: accept
            assert.equal(teams.inviteToTeam(tia, mate.name).ok, true);
            await flush();
        }
        assert.equal(teams.sameTeam(tia, tom) && teams.sameTeam(tia, tex), true, "one team of three");
        put(tia, ON);
        put(tom, { x: 1.5, y: 65, z: 0.5 });
        sec(10, [tia, tom]);
        assert.deepEqual([main.holder?.kind, main.holder?.name], ["team", "Reds"], "one team, one capture");
        assert.equal(hills.isContested(main), false);
        sec(60, [tia, tom]); // Tex is a teammate but is not on the hill
        assert.equal(getMoney(tia), 202000, "Tia: 1% of $200,000");
        assert.equal(getMoney(tom), 500, "Tom has nothing: the $500 minimum");
        assert.equal(getMoney(tex), 50000, "a teammate who is not on the hill is not paid");
        assert.equal(countOf(tia, DUST) + countOf(tom, DUST), 2);
    });

    test("a team is paid for at most 'teamPaidMax' members per payout (alt-account teams), longest on the hill first", () => {
        const [tia, tom, tex] = [players.Tia, players.Tom, players.Tex];
        store.setKothCfg({ teamPaidMax: 2 });
        put(tex, { x: -1.5, y: 65, z: 0.5 });
        const before = [getMoney(tia), getMoney(tom), getMoney(tex)];
        sec(60, [tia, tom, tex]);
        assert.equal(getMoney(tia) - before[0], 2020, "Tia (on the hill longest) is paid");
        assert.equal(getMoney(tom) - before[1], 500, "Tom (next longest) is paid");
        assert.equal(getMoney(tex), before[2], "Tex, the third, is not");
        store.setKothCfg({ teamPaidMax: store.KOTH_DEFAULTS.teamPaidMax });
        for (const p of [tia, tom, tex]) put(p, OFF);
        sec(1);
        assert.equal(main.holder, undefined);
    });

    // ---------------------------------------------------------------------------------------------
    // The percentage reward
    // ---------------------------------------------------------------------------------------------

    test("percent of balance: 1% by default, never more than the cap nor less than the minimum", () => {
        const r = { type: "balancepercent", ...store.PERCENT_DEFAULT };
        assert.equal(pulse.percentAmount(100000, r), 1000);
        assert.equal(pulse.percentAmount(0, r), 500, "the minimum");
        assert.equal(pulse.percentAmount(1e9, r), 250000, "a billionaire is capped at $250k");
        assert.equal(pulse.percentAmount(1e9, { ...r, min: 300000 }), 250000, "min > cap: the cap still holds");
    });

    test("a billionaire holding the hill gets exactly the cap per payout", () => {
        const rich = newPlayer("Rich", 1e9);
        put(rich, ON);
        sec(10, [rich]);
        assert.equal(main.holder?.name, "Rich");
        sec(60, [rich]);
        assert.equal(getMoney(rich), 1e9 + 250000);
        put(rich, OFF);
        sec(1);
    });

    test("the reward editor offers '% of balance' through the type's own pick form", async () => {
        let saved;
        await drive(async () => {
            __uiHarness.pick(boss, REWARD_EDITOR_BUTTONS.addType("% of balance"));
            __uiHarness.respond(boss, { formValues: ["2.5", "100k", "1000"] });
            __uiHarness.respond(boss, { canceled: true }); // the list again
            await editRewards(boss, { title: "Test", rewards: [], save: (list) => (saved = list) });
        }, "pick");
        assert.deepEqual(saved, [{ type: "balancepercent", percent: 2.5, cap: 100000, min: 1000 }]);
    });

    // ---------------------------------------------------------------------------------------------
    // Anti-abuse
    // ---------------------------------------------------------------------------------------------

    test("a vanished, creative or spectator player can neither capture, contest nor be paid", () => {
        const ghost = newPlayer("Ghost");
        ghost.setDynamicProperty("sg:vanish", true);
        const maker = newPlayer("Maker");
        maker.setGameMode(GameMode.Creative);
        const spec = newPlayer("Spec");
        spec.setGameMode(GameMode.Spectator);
        for (const p of [ghost, maker, spec]) put(p, ON);
        sec(15, [ghost, maker, spec]);
        assert.equal(main.holder, undefined, "none of them captured");
        const dana = newPlayer("Dana");
        put(dana, { x: 1.5, y: 65, z: 1.5 });
        sec(10, [dana, ghost, maker, spec]);
        assert.equal(main.holder?.name, "Dana", "and they did not contest a real player either");
        sec(60, [dana, ghost, maker, spec]);
        assert.equal(getMoney(dana), 101000);
        assert.equal(getMoney(ghost) + getMoney(maker) + getMoney(spec), 300000, "none of them was paid");
        for (const p of [ghost, maker, spec, dana]) put(p, OFF);
        sec(1);
    });

    test("an idle player (view not turned) stops counting: an AFK machine cannot hold a hill; the anti-idle nudge does not wake it", () => {
        store.setKothCfg({ idleSeconds: 30 });
        const afk = newPlayer("Afker");
        put(afk, ON);
        sec(10); // standing still from here on
        assert.equal(main.holder?.name, "Afker", "captured while still fresh");
        for (let i = 0; i < 25; i++) {
            afk.teleport({ x: 0.5 + (i % 2), y: 65, z: 0.5 }); // a water stream pushing them about
            sec(1);
        }
        assert.equal(main.holder, undefined, "idle for 30s: treated as gone, so holder-must-stay took the hill");
        const r = afk.getRotation();
        afk.setRotation({ x: r.x, y: r.y + 0.5 }); // world/antiidle.js's nudge
        sec(12);
        assert.equal(main.holder, undefined, "the half-degree nudge is not activity");
        sec(10, [afk]);
        assert.equal(main.holder?.name, "Afker", "really looking around counts again");
        store.setKothCfg({ idleSeconds: store.KOTH_DEFAULTS.idleSeconds });
        put(afk, OFF);
        sec(1);
    });

    // ---------------------------------------------------------------------------------------------
    // Holder must stay: off
    // ---------------------------------------------------------------------------------------------

    test("holder-must-stay OFF (admin edit screen): the hill stays theirs while away, but they are only paid on it", async () => {
        await drive(async () => {
            __uiHarness.pick(boss, "Main Hill\n§r§8uncaptured");
            __uiHarness.pick(boss, "Edit name and timing");
            __uiHarness.respond(boss, { formValues: ["Main Hill", 10, 60, false] });
            __uiHarness.respond(boss, { canceled: true }); // the hill screen again
            await admin.openHills(boss, undefined);
        }, "edit hill");
        assert.equal(main.mustStay, false);
        const eve = newPlayer("Eve");
        put(eve, ON);
        sec(10, [eve]);
        assert.equal(main.holder?.name, "Eve");
        put(eve, OFF);
        sec(130, [eve]);
        assert.equal(main.holder?.name, "Eve", "the hill is still hers");
        assert.equal(getMoney(eve), 100000, "but she is not paid while away");
        const finn = newPlayer("Finn");
        put(finn, ON);
        sec(10, [finn]);
        assert.equal(main.holder?.name, "Finn", "until someone else captures it");
        put(finn, OFF);
        main.mustStay = true;
        store.save();
        sec(1);
        assert.equal(main.holder, undefined, "back ON: an empty hill is lost at once");
    });

    // ---------------------------------------------------------------------------------------------
    // Schedule: events only
    // ---------------------------------------------------------------------------------------------

    test("schedule 'only during events': hills sleep until /koth start; the event ends on time and clears the kings", async () => {
        await settings([1, 30, 90, 3, true]);
        assert.equal(store.kothCfg().mode, "event");
        const gus = newPlayer("Gus");
        put(gus, ON);
        sec(15, [gus]);
        assert.equal(main.holder, undefined, "no event running: nothing to capture");
        assert.match(labelText(main), /Opens with the next KOTH event/);
        assert.equal(getModule("koth").hud(gus).koth, "none");

        __harness.runCommand(gus, "koth start 5");
        __harness.runTicks(1);
        assert.match(lastMsg(gus), /is for admins/);
        assert.equal(store.getEvent(), undefined, "a player cannot start one");

        __harness.clearWorldMessages();
        __harness.runCommand(boss, "koth start 5");
        __harness.runTicks(1);
        assert.ok(said("is live for §f5m"), "announced");
        sec(10, [gus]);
        assert.equal(main.holder?.name, "Gus", "captures while the event runs");
        T += 5 * 60000;
        sec(1, [gus]);
        assert.equal(store.getEvent(), undefined, "the event ended on time");
        assert.ok(said("King of the Hill is over"));
        assert.equal(main.holder, undefined, "kings are cleared");
        __harness.runCommand(boss, "koth stop");
        __harness.runTicks(1);
        assert.match(lastMsg(boss), /No King of the Hill event is running/);
        await settings([0, 30, 90, 3, true]);
        assert.equal(store.kothCfg().mode, "always");
        put(gus, OFF);
        sec(1);
    });

    // ---------------------------------------------------------------------------------------------
    // Pulse Dust
    // ---------------------------------------------------------------------------------------------

    test("Pulse Dust: the default price is written once; an admin's price is never overwritten", async () => {
        assert.equal(getPrice(DUST), 2500);
        assert.equal(world.getDynamicProperty("sg:koth_pulse_price_set"), true);
        await drive(async () => {
            __uiHarness.pick(boss, "Change the price");
            __uiHarness.respond(boss, { formValues: ["4k"] });
            __uiHarness.respond(boss, { canceled: true });
            await admin.openPulseDust(boss, undefined);
        }, "pulse price");
        assert.equal(getPrice(DUST), 4000);
        assert.equal(pulse.ensurePulsePrice(), false, "running init again (a restart) does nothing");
        assert.equal(getPrice(DUST), 4000);
    });

    test("Pulse Dust sells at its price with /sell hand, although no generator made it (and only Pulse Dust is exempt)", () => {
        const seller = newPlayer("Seller", 0);
        inv(seller).setItem(0, new ItemStack(DUST, 3));
        seller.selectedSlotIndex = 0;
        __harness.runCommand(seller, "sell hand");
        __harness.runTicks(1);
        assert.equal(getMoney(seller), Math.round(3 * 4000 * sellMultiplier(seller)));
        assert.equal(countOf(seller, DUST), 0);
        inv(seller).setItem(0, new ItemStack("minecraft:diamond", 2)); // priced, but no gen made it
        __harness.runCommand(seller, "sell hand");
        __harness.runTicks(1);
        assert.equal(countOf(seller, "minecraft:diamond"), 2, "the 'gen items only' rule still holds for everything else");
    });

    // ---------------------------------------------------------------------------------------------
    // Player view
    // ---------------------------------------------------------------------------------------------

    test("the player view shows the hills, their kings and pay, and teleports to one through the warm-up", async () => {
        stone({ x: 0, y: 64, z: 0 }); // something to land on
        const hana = newPlayer("Hana");
        const seen = __uiHarness.discover(hana);
        await view.openKothPlayer(hana, undefined);
        const declared = await seen;
        assert.match(declared.body, /always on/);
        assert.match(declared.body, /Main Hill§7 at §f0, 61, 0 in the overworld/);
        assert.match(declared.body, /of your balance/);
        await drive(async () => {
            __uiHarness.pick(hana, "Go to Main Hill\n§8capture in 10s");
            await view.openKothPlayer(hana, undefined);
        }, "player view");
        __harness.runTicks(3 * 20 + 15);
        assert.deepEqual({ ...hana.location }, { x: 0.5, y: 65, z: 0.5 }, "on the hill, on its floor");
        put(hana, OFF);
        sec(1);
    });

    // ---------------------------------------------------------------------------------------------
    // Labels
    // ---------------------------------------------------------------------------------------------

    test("labels: a duplicate is removed, an orphan goes, other modules' holograms are never touched", () => {
        const extra = dim.spawnEntity("sg:hologram", { x: 0.5, y: 71, z: 0.5 });
        extra.addTag("sgkoth");
        extra.addTag(`sgkoth:${main.id}`);
        const crate = dim.spawnEntity("sg:hologram", { x: 0.5, y: 71, z: 0.5 });
        crate.addTag("sgcrate");
        crate.addTag("sgcrate:test");
        const orphan = dim.spawnEntity("sg:hologram", { x: 50.5, y: 70, z: 50.5 });
        orphan.addTag("sgkoth");
        orphan.addTag("sgkoth:h999");
        sec(1);
        assert.equal(labelsOf(main).length, 1, "one label per hill");
        assert.equal(crate.isValid, true, "a crate label is not ours");
        assert.equal(orphan.isValid, false, "a label for a hill that does not exist goes");
    });

    test("after a script reload: no duplicate labels; hills, the holder and the admin's Pulse Dust price all survive", async () => {
        const ivy = newPlayer("Ivy");
        put(ivy, ON);
        sec(12, [ivy]);
        assert.equal(main.holder?.name, "Ivy");
        const ids = [main.id, north.id];

        __harness.fireShutdown();
        __harness.reloadScripts();
        const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=1");
        await import("../../BP/scripts/koth/index.js?sgreload=1");
        const store2 = await import("../../BP/scripts/koth/store.js?sgreload=1");
        const admin2 = await import("../../BP/scripts/koth/admin.js?sgreload=1");
        const prices2 = await import("../../BP/scripts/eco/prices.js?sgreload=1");
        const regions2 = await import("../../BP/scripts/world/regions.js?sgreload=1");
        __harness.fireWorldLoad();
        modules2.getModule("koth").init();
        sec(5, [ivy]); // well past the respawn grace: a missed label would have been spawned twice by now

        const main2 = store2.getHill(ids[0]);
        const north2 = store2.getHill(ids[1]);
        assert.equal(labelsOf(main2).length, 1, "Main Hill: still exactly one label");
        assert.equal(labelsOf(north2).length, 1, "North Hill: still exactly one label");
        assert.equal(main2.holder?.name, "Ivy", "the holder was saved");
        assert.match(labelText(main2), /King: Ivy/);
        assert.equal(prices2.getPrice(DUST), 4000, "the restart did not overwrite the admin's price");

        // Deleting a hill takes its label and its protected zone with it.
        await drive(async () => {
            __uiHarness.pick(boss, "North Hill\n§r§8uncaptured");
            __uiHarness.pick(boss, "§cDelete this hill");
            __uiHarness.respond(boss, { selection: 1 });
            __uiHarness.respond(boss, { canceled: true }); // the hill list again
            await admin2.openHills(boss, undefined);
        }, "delete hill");
        assert.equal(store2.getHill(ids[1]), undefined);
        assert.equal(regions2.getRegion(north2.zone), undefined, "its protected zone is gone");
        assert.equal(labelsOf(north2).length, 0, "its label is gone");
    });

    test("nothing in koth/ threw or logged a failure during any of the ticks above", () => {
        const mine = (x) => /koth/i.test(String(x?.stack ?? x));
        assert.deepEqual(__harness.getExceptions().filter(mine).map(String), []);
        assert.deepEqual(__harness.getWarnings().filter((w) => /\[SkyGen\] koth/.test(String(w))), []);
    });

    await run();
}

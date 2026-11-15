// Scenario tests for the anti combat-log rule (world/combatlog.js) and the combat tag it hangs off
// (world/combat.js). SKIPs cleanly if the file has not been written yet. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.combatlog.test.mjs   (from ROOT)
//
// pvp/ and social/ are imported too, because the rules cross module lines: a duellist is exempt,
// and the teleport block has to reach /spawn, /warp (world/warps.js) and /tpa (social/tpa.js).
//
// NOT covered here (time-boxed out of this pass, verified only by reading):
//   - a real script-engine restart between the drop and the rejoin (__harness.reloadScripts() over
//     the same dynamic properties); the record is asserted to be on disk, which is the half a
//     restart would depend on.
//   - the Combat settings FORM writing the new settings (scenario.menus.test.mjs walks the button;
//     these tests set the values through setSetting()).
//   - a bounty payout whose tax is non-zero: pvp/bountyTaxPercent defaults to 0 and the arithmetic
//     is shared with the ordinary entityDie payout, which scenario.pvp.test.mjs covers.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { EquipmentSlot, GameMode, ItemStack, system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const COMBATLOG = fileURLToPath(new URL("../../BP/scripts/world/combatlog.js", import.meta.url));
if (!existsSync(COMBATLOG)) {
    test("SKIP combatlog (no BP/scripts/world/combatlog.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { loadJSON } = await import("../../BP/scripts/core/db.js");
    const { addMoney, getMoney } = await import("../../BP/scripts/core/money.js");
    const { getStat } = await import("../../BP/scripts/core/stats.js");
    const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/pvp/index.js");
    await import("../../BP/scripts/social/index.js");
    const { combatSecondsLeft, inCombat } = await import("../../BP/scripts/world/combat.js");
    const { setWarp } = await import("../../BP/scripts/world/warps.js");
    const { pendingDrop } = await import("../../BP/scripts/world/combatlog.js");
    const { inDuel } = await import("../../BP/scripts/pvp/duels.js");
    const { getBounty, placeBounty } = await import("../../BP/scripts/pvp/bounties.js");
    const teams = await import("../../BP/scripts/social/teams.js");
    const tpa = await import("../../BP/scripts/social/tpa.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();
    getModule("pvp").init();
    getModule("social").init();

    const dim = __harness.dimension();
    const NIGHT = 14000; // inside 13000..23000
    const DAY = 1000;

    async function flush() {
        for (let i = 0; i < 20; i++) await Promise.resolve(); // flow()/menu()/show() chains
    }
    function spawnPlayer(name, location, opts = {}) {
        return __harness.addPlayer({ name, op: false, location, ...opts });
    }
    function give(player, slot, typeId, amount) {
        player.getComponent("minecraft:inventory").container.setItem(slot, new ItemStack(typeId, amount));
    }
    function wear(player, slot, typeId) {
        player.getComponent("minecraft:equippable").setEquipment(slot, new ItemStack(typeId, 1));
    }
    function container(player) {
        return player.getComponent("minecraft:inventory").container;
    }
    function hit(victim, attacker) {
        __harness.fireAfter("entityHurt", { hurtEntity: victim, damageSource: { damagingEntity: attacker } });
    }
    function itemsAt(location) {
        const here = (e) => e.location.x === location.x && e.location.y === location.y && e.location.z === location.z;
        return dim.getEntities({ type: "minecraft:item" }).filter(here);
    }
    function stacksAt(location) {
        return itemsAt(location).map((e) => e.getComponent("minecraft:item").itemStack);
    }
    // A real quit: the before event with a live player, then the player is gone, then the tick that
    // world/combatlog.js deferred its drop to.
    function leave(player) {
        __harness.fireBefore("playerLeave", { player });
        __harness.removePlayer(player);
        __harness.fireAfter("playerLeave", { playerId: player.id, playerName: player.name });
        __harness.runTicks(1);
    }
    function rejoin(player) {
        __harness.rejoinPlayer(player);
        __harness.fireAfter("playerSpawn", { player, initialSpawn: true });
        __harness.runTicks(1);
    }

    // Shared between the "drops" test and the "rejoin" test that follows it.
    let victim;
    let attacker;
    let dropSpot;
    let victimDeaths;

    // ---------------------------------------------------------------------------------------------
    // Anti combat-log
    // ---------------------------------------------------------------------------------------------

    test("tagged at night: leaving drops every stack and armour piece where you stood, and records it", () => {
        world.setTimeOfDay(NIGHT);
        dropSpot = { x: 300, y: 65, z: 300 };
        victim = spawnPlayer("Clogger", dropSpot);
        attacker = spawnPlayer("ClogHunter", { x: 302, y: 65, z: 300 });
        give(victim, 0, "minecraft:diamond_sword", 1);
        give(victim, 5, "minecraft:cobblestone", 32);
        wear(victim, EquipmentSlot.Head, "minecraft:diamond_helmet");
        wear(victim, EquipmentSlot.Chest, "minecraft:iron_chestplate");

        hit(victim, attacker);
        assert.equal(inCombat(victim), true, "sanity: the hit tagged them");
        assert.ok(
            victim.messages.some((m) => /logging out now drops your inventory/i.test(m)),
            "becoming tagged while the rule is live should warn them once",
        );

        victimDeaths = getStat(victim, "deaths");
        const kills = getStat(attacker, "kills");
        const streak = getStat(attacker, "streak");
        const money = getMoney(attacker);
        __harness.clearWorldMessages();

        leave(victim);

        const dropped = new Map(stacksAt(dropSpot).map((s) => [s.typeId, s.amount]));
        assert.equal(dropped.size, 4, "two container stacks plus two armour pieces");
        assert.equal(dropped.get("minecraft:diamond_sword"), 1);
        assert.equal(dropped.get("minecraft:cobblestone"), 32);
        assert.equal(dropped.get("minecraft:diamond_helmet"), 1);
        assert.equal(dropped.get("minecraft:iron_chestplate"), 1);

        const record = pendingDrop(victim.id);
        assert.ok(record, "a record must be waiting for their next join");
        assert.deepEqual(record.slots, [0, 5], "exactly the container slots that were dropped");
        assert.deepEqual(record.equip, [EquipmentSlot.Head, EquipmentSlot.Chest], "and exactly the armour slots");
        assert.equal(record.killerName, "ClogHunter");
        assert.ok(
            loadJSON("combatlog", {})[victim.id],
            "the record must be flushed to disk immediately - a debounced write could duplicate the items",
        );

        assert.equal(getStat(attacker, "kills"), kills + 1, "the tagger is credited with the kill");
        assert.equal(getStat(attacker, "streak"), streak + 1);
        assert.equal(getMoney(attacker), money + settings().killReward, "and paid the kill reward once");
        assert.ok(
            __harness.worldMessages().some((m) => /Clogger .*combat logged and dropped their items/.test(m)),
            "the server should be told",
        );
    });

    test("rejoining clears exactly those slots, deletes the record, and explains", () => {
        rejoin(victim);

        assert.equal(container(victim).getItem(0), undefined, "the dropped hotbar slot is emptied");
        assert.equal(container(victim).getItem(5), undefined);
        const equippable = victim.getComponent("minecraft:equippable");
        assert.equal(equippable.getEquipment(EquipmentSlot.Head), undefined, "armour is cleared too");
        assert.equal(equippable.getEquipment(EquipmentSlot.Chest), undefined);
        assert.equal(pendingDrop(victim.id), undefined, "the record is gone");
        assert.equal(loadJSON("combatlog", {})[victim.id], undefined, "and gone from disk");
        assert.ok(
            victim.messages.some((m) => /dropped where you stood/i.test(m)),
            "they should be told why their gear is missing",
        );
        assert.equal(getStat(victim, "deaths"), victimDeaths + 1, "the death they logged out of counts");
        assert.equal(getStat(victim, "streak"), 0);
    });

    test("leaving without a combat tag drops nothing", () => {
        world.setTimeOfDay(NIGHT);
        const spot = { x: 310, y: 65, z: 300 };
        const quitter = spawnPlayer("Quitter", spot);
        give(quitter, 0, "minecraft:cobblestone", 10);

        leave(quitter);

        assert.equal(itemsAt(spot).length, 0);
        assert.equal(pendingDrop(quitter.id), undefined);
        rejoin(quitter);
        assert.equal(container(quitter).getItem(0)?.amount, 10, "and nothing is taken off them later");
    });

    test('daytime is exempt in "night" mode, while "always" drops whatever the clock says', () => {
        world.setTimeOfDay(DAY);
        const daySpot = { x: 320, y: 65, z: 300 };
        const dayLogger = spawnPlayer("DayLogger", daySpot);
        const hunter = spawnPlayer("DayHunter", { x: 322, y: 65, z: 300 });
        give(dayLogger, 0, "minecraft:cobblestone", 10);
        hit(dayLogger, hunter);

        leave(dayLogger);
        assert.equal(itemsAt(daySpot).length, 0, '"night" has to mean night only');
        assert.equal(pendingDrop(dayLogger.id), undefined);
        rejoin(dayLogger);
        assert.equal(container(dayLogger).getItem(0)?.amount, 10, "their gear is untouched");

        setSetting("antiClog", "always");
        const alwaysSpot = { x: 330, y: 65, z: 300 };
        const alwaysLogger = spawnPlayer("AlwaysLogger", alwaysSpot);
        give(alwaysLogger, 2, "minecraft:iron_ingot", 3);
        hit(alwaysLogger, hunter);

        leave(alwaysLogger);
        assert.equal(stacksAt(alwaysSpot).length, 1, '"always" drops in broad daylight');
        assert.equal(stacksAt(alwaysSpot)[0].amount, 3);
        assert.deepEqual(pendingDrop(alwaysLogger.id).slots, [2]);
        setSetting("antiClog", "night");
    });

    test('"off" never drops anything', () => {
        setSetting("antiClog", "off");
        world.setTimeOfDay(NIGHT);
        const spot = { x: 340, y: 65, z: 300 };
        const player = spawnPlayer("OffLogger", spot);
        const hunter = spawnPlayer("OffHunter", { x: 342, y: 65, z: 300 });
        give(player, 0, "minecraft:cobblestone", 10);
        hit(player, hunter);

        leave(player);

        assert.equal(itemsAt(spot).length, 0);
        assert.equal(pendingDrop(player.id), undefined);
        setSetting("antiClog", "night");
    });

    test("a fighter who leaves mid-duel is left to pvp/duels.js", async () => {
        world.setTimeOfDay(NIGHT);
        const admin = __harness.addPlayer({ name: "ClogAdmin", op: true, location: { x: 400, y: 65, z: 400 } });
        __harness.runCommand(admin, "duelarena create clogring");
        __harness.runTicks(1);
        __harness.runCommand(admin, "duelarena pos1 clogring");
        __harness.runTicks(1);
        admin.location = { x: 410, y: 65, z: 400 };
        __harness.runCommand(admin, "duelarena pos2 clogring");
        __harness.runTicks(1);

        const one = spawnPlayer("DuelClogA", { x: 350, y: 65, z: 300 });
        const two = spawnPlayer("DuelClogB", { x: 352, y: 65, z: 300 });
        __uiHarness.pick(two, "§aAccept");
        __harness.runCommand(one, "duel DuelClogB");
        __harness.runTicks(1);
        await flush();
        assert.ok(inDuel(one), "sanity: the duel started");

        give(one, 0, "minecraft:cobblestone", 10);
        hit(one, two);
        const spot = { ...one.location };
        leave(one);

        assert.equal(itemsAt(spot).length, 0, "a duel owns the inventory of a fighter who leaves");
        assert.equal(pendingDrop(one.id), undefined);
    });

    test("an admin in creative is exempt, but an admin in survival is not", () => {
        world.setTimeOfDay(NIGHT);
        const creativeSpot = { x: 360, y: 65, z: 300 };
        const creative = __harness.addPlayer({ name: "CreativeAdmin", op: true, location: creativeSpot });
        creative.setGameMode(GameMode.Creative);
        const hunter = spawnPlayer("AdminHunter", { x: 362, y: 65, z: 300 });
        give(creative, 0, "minecraft:cobblestone", 10);
        hit(creative, hunter);

        leave(creative);
        assert.equal(itemsAt(creativeSpot).length, 0, "a creative admin cannot lose items they never had");
        assert.equal(pendingDrop(creative.id), undefined);

        const survivalSpot = { x: 365, y: 65, z: 300 };
        const survival = __harness.addPlayer({ name: "SurvivalAdmin", op: true, location: survivalSpot });
        give(survival, 0, "minecraft:cobblestone", 10);
        hit(survival, hunter);

        leave(survival);
        assert.equal(stacksAt(survivalSpot).length, 1, "being an admin is not on its own an exemption");
    });

    test("a failed first spawn aborts the whole drop: no items, no record, inventory intact", () => {
        world.setTimeOfDay(NIGHT);
        const spot = { x: 800, y: 65, z: 800 };
        const player = spawnPlayer("LostChunk", spot);
        const hunter = spawnPlayer("ChunkHunter", { x: 802, y: 65, z: 800 });
        give(player, 0, "minecraft:cobblestone", 16);
        give(player, 1, "minecraft:iron_ingot", 2);
        hit(player, hunter);

        __harness.markUnloaded(dim.id, 50, 50); // 800 >> 4 == 50: spawnItem throws there
        leave(player);
        __harness.markLoaded(dim.id, 50, 50);

        assert.equal(itemsAt(spot).length, 0, "nothing landed");
        assert.equal(pendingDrop(player.id), undefined, "so nothing may be recorded");

        rejoin(player);
        assert.equal(container(player).getItem(0)?.amount, 16, "the player keeps everything");
        assert.equal(container(player).getItem(1)?.amount, 2);
    });

    test("a second leave/rejoin cycle never touches a fresh inventory", () => {
        world.setTimeOfDay(NIGHT);
        const spot = { x: 380, y: 65, z: 300 };
        const player = spawnPlayer("Repeat", spot);
        const hunter = spawnPlayer("RepeatHunter", { x: 382, y: 65, z: 300 });
        give(player, 0, "minecraft:cobblestone", 10);
        hit(player, hunter);

        leave(player);
        assert.equal(stacksAt(spot).length, 1);
        rejoin(player);
        assert.equal(container(player).getItem(0), undefined);

        // New gear, a quiet logout: nothing is dropped, and nothing is wiped on the way back in.
        give(player, 0, "minecraft:gold_ingot", 5);
        give(player, 3, "minecraft:bread", 7);
        leave(player);
        assert.equal(pendingDrop(player.id), undefined);
        rejoin(player);
        assert.equal(container(player).getItem(0)?.typeId, "minecraft:gold_ingot");
        assert.equal(container(player).getItem(0)?.amount, 5);
        assert.equal(container(player).getItem(3)?.amount, 7);
    });

    // ---------------------------------------------------------------------------------------------
    // Bounties: quitting mid-fight must not keep the price on your head (pvp/bounties.js payBounty)
    // ---------------------------------------------------------------------------------------------

    function fundedBounty(placer, target, amount) {
        addMoney(placer, amount);
        placeBounty(placer, target, String(amount));
    }

    test("a combat log pays the bounty to the tagger - once, and the head is cleared", () => {
        world.setTimeOfDay(NIGHT);
        const spot = { x: 900, y: 65, z: 300 };
        const leaver = spawnPlayer("BountyClogger", spot);
        const tagger = spawnPlayer("BountyHunter", { x: 902, y: 65, z: 300 });
        const placer = spawnPlayer("BountyPlacer", { x: 905, y: 65, z: 300 });
        give(leaver, 0, "minecraft:cobblestone", 10);
        fundedBounty(placer, leaver, 500);
        assert.equal(getBounty(leaver.id), 500, "sanity: the head has a price on it");

        hit(leaver, tagger);
        const money = getMoney(tagger);
        __harness.clearWorldMessages();

        leave(leaver);

        assert.equal(getBounty(leaver.id), 0, "the combat log clears the bounty");
        assert.equal(
            getMoney(tagger),
            money + 500 + settings().killReward,
            "the tagger is paid the bounty once, on top of world/combat.js's ordinary kill reward",
        );
        assert.ok(
            __harness.worldMessages().some((m) => /BountyHunter claimed the .*bounty on BountyClogger/.test(m)),
            "the server should be told who claimed it",
        );

        const afterLog = getMoney(tagger);
        rejoin(leaver);
        assert.equal(getMoney(tagger), afterLog, "rejoining must not pay it a second time");

        // ...and the entityDie subscription cannot find anything left to pay either. The kill
        // reward is gone too: world/combat.js's repeat-kill cooldown covers the combat log the
        // tagger was just credited with (see scenario.protect.test.mjs for that rule on its own).
        __harness.fireAfter("entityDie", { deadEntity: leaver, damageSource: { damagingEntity: tagger } });
        assert.equal(getMoney(tagger), afterLog, "killing the same head again straight away pays neither bounty nor reward");
    });

    test("a team-mate who combat logs keeps the price on their head", () => {
        world.setTimeOfDay(NIGHT);
        const mate = spawnPlayer("TeamClogger", { x: 910, y: 65, z: 300 });
        const friend = spawnPlayer("TeamHunter", { x: 912, y: 65, z: 300 });
        const placer = spawnPlayer("TeamPlacer", { x: 915, y: 65, z: 300 });
        addMoney(friend, 10000); // creating a team may cost money
        const made = teams.createTeam(friend, "Cloggers", "CLG");
        assert.equal(made.ok, true, `sanity: team not created (${made.error ?? ""})`);
        teams.inviteToTeam(friend, "TeamClogger");
        const joined = teams.acceptInvite(mate);
        assert.equal(joined.ok, true, `sanity: invite not accepted (${joined.error ?? ""})`);

        give(mate, 0, "minecraft:cobblestone", 10);
        fundedBounty(placer, mate, 500);
        hit(mate, friend);
        const money = getMoney(friend);

        leave(mate);

        assert.equal(getBounty(mate.id), 500, "no farming a team-mate's head, not even by making them quit");
        assert.equal(getMoney(friend), money + settings().killReward, "the kill reward is still paid; the bounty is not");
    });

    test("a combat log with no bounty pays the kill reward and nothing else", () => {
        world.setTimeOfDay(NIGHT);
        const leaver = spawnPlayer("PlainClogger", { x: 920, y: 65, z: 300 });
        const tagger = spawnPlayer("PlainHunter", { x: 922, y: 65, z: 300 });
        give(leaver, 0, "minecraft:cobblestone", 10);
        hit(leaver, tagger);
        const money = getMoney(tagger);
        __harness.clearWorldMessages();

        leave(leaver);

        assert.equal(getMoney(tagger), money + settings().killReward);
        assert.equal(
            __harness.worldMessages().some((m) => /claimed the/.test(m)),
            false,
            "nothing to claim, so nothing is announced",
        );
    });

    test("an offline tagger claims nothing: the bounty stays on the head", () => {
        world.setTimeOfDay(NIGHT);
        const leaver = spawnPlayer("GhostClogger", { x: 930, y: 65, z: 300 });
        const tagger = spawnPlayer("GhostHunter", { x: 932, y: 65, z: 300 });
        const placer = spawnPlayer("GhostPlacer", { x: 935, y: 65, z: 300 });
        give(leaver, 0, "minecraft:cobblestone", 10);
        fundedBounty(placer, leaver, 400);
        hit(leaver, tagger);
        __harness.removePlayer(tagger); // the hunter quit first, so there is nobody to pay

        leave(leaver);

        assert.equal(getBounty(leaver.id), 400, "the price waits for whoever finishes the job");
    });

    // ---------------------------------------------------------------------------------------------
    // The 15s tag and the teleport block
    // ---------------------------------------------------------------------------------------------

    test("the tag lasts 15 seconds, counts down on the action bar, and a fresh hit restarts it", () => {
        world.setTimeOfDay(DAY);
        const player = spawnPlayer("Timer", { x: 500, y: 65, z: 500 });
        const hunter = spawnPlayer("TimerHunter", { x: 502, y: 65, z: 500 });

        hit(player, hunter);
        assert.equal(combatSecondsLeft(player), 15, "the default tag is 15s, not the old 10s");
        __harness.runTicks(10);
        assert.match(String(player.hud.actionBar), /In combat §f\d+s/, "the countdown belongs on the action bar");
        assert.equal(player.hud.title, undefined, "never the title channel - the scoreboard owns it");

        __harness.runTicks(14 * 20 - 10);
        assert.equal(inCombat(player), true, "still tagged a second before the end");
        __harness.runTicks(20);
        assert.equal(inCombat(player), false, "clear once the 15s are up");
        __harness.runTicks(10); // the next countdown pass is the one that notices it lapsed
        assert.match(String(player.hud.actionBar), /out of combat/i, "and told so, once");

        hit(player, hunter);
        __harness.runTicks(10 * 20);
        assert.equal(combatSecondsLeft(player), 5);
        hit(player, hunter);
        assert.equal(combatSecondsLeft(player), 15, "every new hit restarts the full 15s");
    });

    test("at night a tagged player cannot /spawn or /warp, and is told how long is left", () => {
        const admin = __harness.addPlayer({ name: "TpAdmin", op: true, location: { x: 600, y: 65, z: 600 } });
        __harness.runCommand(admin, "setspawn");
        __harness.runCommand(admin, "setwarp arena");
        __harness.runTicks(1);

        const start = { x: 610, y: 65, z: 610 };
        const player = spawnPlayer("NoTp", start);
        const hunter = spawnPlayer("NoTpHunter", { x: 612, y: 65, z: 610 });
        world.setTimeOfDay(NIGHT);

        for (const cmd of ["spawn", "warp arena"]) {
            hit(player, hunter); // keep the tag live across the whole loop
            const before = player.messages.length;
            __harness.runCommand(player, cmd);
            __harness.runTicks(70); // longer than the 3s warm-up: it must never fire
            assert.deepEqual(player.location, start, `/${cmd} must be refused while tagged at night`);
            assert.ok(
                player.messages.slice(before).some((m) => /can teleport in §f\d+s/.test(m)),
                `/${cmd} should say how many seconds are left`,
            );
        }
    });

    test("at night a tagged player cannot send or accept a /tpa either", async () => {
        const one = spawnPlayer("TpaClog1", { x: 620, y: 65, z: 620 });
        const two = spawnPlayer("TpaClog2", { x: 630, y: 65, z: 630 });
        const hunter = spawnPlayer("TpaClogHunter", { x: 622, y: 65, z: 620 });
        world.setTimeOfDay(NIGHT);

        hit(one, hunter);
        const sent = await tpa.sendRequest(one, "TpaClog2", "to");
        assert.equal(sent.ok, false, "the sender is in combat");
        assert.match(sent.error, /can teleport in §f\d+s/);

        // The target is the one in combat: refused at request time...
        const clean = spawnPlayer("TpaClog3", { x: 640, y: 65, z: 640 });
        hit(two, hunter);
        const atTarget = await tpa.sendRequest(clean, "TpaClog2", "to");
        assert.equal(atTarget.ok, false);
        assert.match(atTarget.error, /TpaClog2 is in combat/);

        // ...and again at accept time, when the fight started after the request went out.
        world.setTimeOfDay(DAY);
        const ok = await tpa.sendRequest(clean, "TpaClog2", "to");
        assert.equal(ok.ok, true, "sanity: it goes out during the day");
        world.setTimeOfDay(NIGHT);
        hit(two, hunter);
        const accepted = await tpa.acceptRequest(two);
        assert.equal(accepted.ok, false, "accepting is checked again");
        assert.match(accepted.error, /combat/i);
    });

    test('the same tag is ignored during the day, enforced by "always", and skipped by "off"', () => {
        const home = { x: 650, y: 65, z: 650 };
        const away = { x: 660, y: 65, z: 660 };
        const player = spawnPlayer("ModeTp", home);
        const hunter = spawnPlayer("ModeTpHunter", { x: 652, y: 65, z: 650 });
        setWarp("den", player.dimension.id, home, { x: 0, y: 0 });
        __harness.runTicks(1);

        // "night" (the default) during the day: allowed, through the ordinary 3s warm-up.
        world.setTimeOfDay(DAY);
        hit(player, hunter);
        player.location = { ...away };
        __harness.runCommand(player, "warp den");
        __harness.runTicks(70);
        assert.deepEqual(player.location, home, "daytime teleports are exactly what the owner asked for");

        // "always": the same daytime tag now blocks it.
        setSetting("combatTeleportBlock", "always");
        hit(player, hunter);
        player.location = { ...away };
        __harness.runCommand(player, "warp den");
        __harness.runTicks(70);
        assert.deepEqual(player.location, away, '"always" blocks in daylight too');

        // "off": not even at night.
        setSetting("combatTeleportBlock", "off");
        world.setTimeOfDay(NIGHT);
        hit(player, hunter);
        __harness.runCommand(player, "warp den");
        __harness.runTicks(70);
        assert.deepEqual(player.location, home, '"off" means the tag never stops a teleport');
        setSetting("combatTeleportBlock", "night");
    });

    test("a warm-up already counting down is cancelled the moment the fight starts", () => {
        world.setTimeOfDay(DAY);
        const home = { x: 700, y: 65, z: 700 };
        const standing = { x: 705, y: 65, z: 705 };
        const player = spawnPlayer("WarmUp", home);
        setWarp("camp", player.dimension.id, home, { x: 0, y: 0 });
        __harness.runTicks(1);

        player.location = { ...standing };
        __harness.runCommand(player, "warp camp");
        __harness.runTicks(10);
        assert.deepEqual(player.location, standing, "sanity: still counting down");

        world.setTimeOfDay(NIGHT);
        const hunter = spawnPlayer("WarmUpHunter", { x: 707, y: 65, z: 705 });
        hit(player, hunter);
        __harness.runTicks(10);
        assert.deepEqual(player.location, standing, "the warm-up must be cancelled");
        assert.ok(player.messages.some((m) => /can teleport in §f\d+s/.test(m)));
        __harness.runTicks(80);
        assert.deepEqual(player.location, standing, "and it must not fire late either");
    });

    test("once the tag runs out the teleport goes through", () => {
        world.setTimeOfDay(NIGHT);
        const home = { x: 710, y: 65, z: 710 };
        const player = spawnPlayer("Waiter", home);
        const hunter = spawnPlayer("WaiterHunter", { x: 712, y: 65, z: 710 });
        setWarp("hut", player.dimension.id, home, { x: 0, y: 0 });
        __harness.runTicks(1);

        hit(player, hunter);
        player.location = { x: 720, y: 65, z: 720 };
        __harness.runTicks(15 * 20 + 20);
        assert.equal(inCombat(player), false, "sanity: the tag has lapsed");

        __harness.runCommand(player, "warp hut");
        __harness.runTicks(70);
        assert.deepEqual(player.location, home);
    });

    test("a hit where PvP is off (a No PvP plot, spawn) tags nobody - no griefing a plot owner's teleports", async () => {
        const regions = await import("../../BP/scripts/world/regions.js");
        world.setTimeOfDay(NIGHT);
        regions.createRegion("nopvp_test", dim, { x: 800, y: 0, z: 800 }, { x: 820, y: 200, z: 820 });
        regions.setFlag("nopvp_test", "pvp", false);
        const owner = spawnPlayer("PlotOwner", { x: 810, y: 65, z: 810 });
        const poker = spawnPlayer("Poker", { x: 822, y: 65, z: 810 }); // just outside, poking in
        hit(owner, poker);
        assert.equal(inCombat(owner), false, "the player on the no-PvP plot is not tagged");
        assert.equal(inCombat(poker), false, "and neither is the one poking them");
        poker.location = { x: 830, y: 65, z: 830 };
        owner.location = { x: 832, y: 65, z: 830 };
        hit(owner, poker);
        assert.equal(inCombat(owner), true, "an ordinary PvP hit outside still tags as before");
        regions.deleteRegion("nopvp_test");
        world.setTimeOfDay(DAY);
    });

    // Last: the shutdown flag is one-way, so anything after this would be exempt for the wrong reason.
    test("a server shutdown is not a combat log", () => {
        world.setTimeOfDay(NIGHT);
        const spot = { x: 370, y: 65, z: 300 };
        const player = spawnPlayer("Shutdown", spot);
        const hunter = spawnPlayer("ShutdownHunter", { x: 372, y: 65, z: 300 });
        give(player, 0, "minecraft:cobblestone", 10);
        hit(player, hunter);

        __harness.fireShutdown();
        leave(player);

        assert.equal(itemsAt(spot).length, 0, "closing the server must not cost anyone their gear");
        assert.equal(pendingDrop(player.id), undefined);
    });

    await run();
}

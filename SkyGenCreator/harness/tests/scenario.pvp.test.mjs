// Scenario tests for pvp/ (duels + bounties). SKIPs cleanly if the module has not been written yet.
// Run:  node --import ./harness/register.mjs harness/tests/scenario.pvp.test.mjs   (from ROOT)
//
// world/index.js is imported too, because half of what is being checked here is the INTEGRATION:
// world/combat.js must stay out of a duel death, and world/warps.js must not drag a returning
// fighter to world spawn.
//
// NOT covered here (time-boxed out of this pass, verified only by reading):
//   - a fighter logging off mid-duel (beforeEvents.playerLeave -> the other one wins, the leaver's
//     stash waits for their next join).
//   - armour/equippable slots in the kit-mode stash (the container slots are covered below).
//   - sameTeam() actually blocking a bounty payout - social/teams.js has no team fixture here.
//   - the arena/bounty admin GUIs beyond what scenario.menus.test.mjs walks.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const DUELS = fileURLToPath(new URL("../../BP/scripts/pvp/duels.js", import.meta.url));
if (!existsSync(DUELS)) {
    test("SKIP pvp (no BP/scripts/pvp/duels.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { getStat } = await import("../../BP/scripts/core/stats.js");
    const { settings } = await import("../../BP/scripts/core/settings.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/pvp/index.js");
    const { getArena } = await import("../../BP/scripts/pvp/arenas.js");
    const { inDuel, incomingRequest } = await import("../../BP/scripts/pvp/duels.js");
    const { getBounty } = await import("../../BP/scripts/pvp/bounties.js");
    const { setPvp } = await import("../../BP/scripts/pvp/config.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();
    getModule("pvp").init();

    // /duel and the request form both hop through flow()/await, so a few microtask turns have to
    // drain before the world has caught up.
    async function flush() {
        for (let i = 0; i < 20; i++) await Promise.resolve();
    }
    function spawn(name, location) {
        return __harness.addPlayer({ name, op: false, location });
    }

    test("duelarena create + pos1 + pos2 builds a usable arena", () => {
        const admin = __harness.addPlayer({ name: "PvpAdmin", op: true, location: { x: 100, y: 65, z: 100 } });
        __harness.runCommand(admin, "duelarena create ring");
        __harness.runTicks(1);
        __harness.runCommand(admin, "duelarena pos1 ring");
        __harness.runTicks(1);
        admin.location = { x: 110, y: 65, z: 100 };
        __harness.runCommand(admin, "duelarena pos2 ring");
        __harness.runTicks(1);

        const arena = getArena("ring");
        assert.ok(arena, "the arena should be stored under its lowercase name");
        assert.deepEqual(arena.a, { x: 100, y: 65, z: 100 });
        assert.deepEqual(arena.b, { x: 110, y: 65, z: 100 });
        assert.equal(arena.kit, undefined, "no kit means fight with your own gear");
    });

    test("challenge -> accept -> countdown -> kill: winner paid, both returned, combat stats untouched", async () => {
        const alice = spawn("Alice", { x: 0, y: 65, z: 0 });
        const bob = spawn("Bob", { x: 20, y: 70, z: 20 });
        setMoney(alice, 1000);
        setMoney(bob, 1000);
        const aliceKills = getStat(alice, "kills");
        const bobDeaths = getStat(bob, "deaths");

        __uiHarness.pick(bob, "§aAccept"); // the request form is pushed at the target
        __harness.runCommand(alice, "duel Bob 250");
        __harness.runTicks(1);
        await flush();

        const arena = getArena("ring");
        assert.equal(getMoney(alice), 750, "the challenger's wager goes into escrow on accept");
        assert.equal(getMoney(bob), 750, "and so does the target's");
        assert.ok(inDuel(alice) && inDuel(bob), "both fighters are in a duel");
        assert.deepEqual(alice.location, arena.a, "fighter 1 stands on spawn 1");
        assert.deepEqual(bob.location, arena.b, "fighter 2 stands on spawn 2");

        __harness.runTicks(20);
        assert.match(String(alice.hud.actionBar), /[1-5]/, "the countdown belongs on the action bar");
        __harness.runTicks(100);
        assert.match(String(alice.hud.actionBar), /FIGHT/, "the countdown should have finished");
        assert.equal(alice.hud.title, undefined, "the title channel belongs to the scoreboard - never setTitle");

        __harness.fireAfter("entityDie", { deadEntity: bob, damageSource: { damagingEntity: alice } });
        __harness.runTicks(1);

        assert.equal(getMoney(alice), 1250, "the winner takes both wagers");
        assert.equal(getMoney(bob), 750, "the loser pays no extra death penalty");
        assert.deepEqual(alice.location, { x: 0, y: 65, z: 0 }, "the winner goes back where they stood");
        assert.equal(getStat(alice, "duelWins"), 1);
        assert.equal(getStat(bob, "duelLosses"), 1);
        assert.equal(getStat(alice, "kills"), aliceKills, "a duel kill must not count as a PvP kill");
        assert.equal(getStat(bob, "deaths"), bobDeaths, "a duel death must not count as a death");

        assert.equal(inDuel(alice), false);
        assert.equal(inDuel(bob), true, "the loser counts as duelling until they are back on their feet");
        __harness.fireAfter("playerSpawn", { player: bob, initialSpawn: false });
        __harness.runTicks(1);
        assert.deepEqual(bob.location, { x: 20, y: 70, z: 20 }, "the dead fighter is returned on respawn");
        assert.equal(inDuel(bob), false);
    });

    test("denying a request costs nobody anything, and the request is gone", async () => {
        const carl = spawn("Carl", { x: 1, y: 65, z: 1 });
        const dana = spawn("Dana", { x: 2, y: 65, z: 2 });
        setMoney(carl, 500);
        setMoney(dana, 500);

        __uiHarness.respond(dana, { canceled: true }); // she closes the form and answers by command
        __harness.runCommand(carl, "duel Dana 100");
        __harness.runTicks(1);
        await flush();
        assert.equal(getMoney(carl), 500, "nothing is charged before the duel is accepted");

        __harness.runCommand(dana, "dueldeny");
        __harness.runTicks(1);
        await flush();
        assert.equal(getMoney(carl), 500, "a denied wager is never taken");
        assert.equal(getMoney(dana), 500);
        assert.equal(inDuel(carl), false);

        __harness.runCommand(dana, "duelaccept");
        __harness.runTicks(1);
        await flush();
        assert.ok(
            dana.messages.some((m) => /no duel request/i.test(m)),
            "accepting after a deny should say there is nothing to accept",
        );
    });

    test("an unanswered request expires on its own and charges nobody", async () => {
        setPvp("duelRequestSeconds", 5);
        const eve = spawn("Eve", { x: 3, y: 65, z: 3 });
        const finn = spawn("Finn", { x: 4, y: 65, z: 4 });
        setMoney(eve, 400);
        setMoney(finn, 400);

        __uiHarness.respond(finn, { canceled: true });
        __harness.runCommand(eve, "duel Finn 100");
        __harness.runTicks(1);
        await flush();
        assert.ok(incomingRequest(finn.id), "the request should be pending");

        __harness.runTicks(5 * 20 + 20);
        assert.equal(incomingRequest(finn.id), undefined, "the request should have expired");
        assert.equal(getMoney(eve), 400, "an expired wager is never taken");
        assert.equal(getMoney(finn), 400);
        assert.ok(eve.messages.some((m) => /expired/i.test(m)));
    });

    test("the time limit ends a duel in a draw and refunds both wagers", async () => {
        setPvp("duelCountdownSeconds", 1);
        setPvp("duelTimeLimitSeconds", 30);
        const gil = spawn("Gil", { x: 5, y: 65, z: 5 });
        const hana = spawn("Hana", { x: 6, y: 65, z: 6 });
        setMoney(gil, 600);
        setMoney(hana, 600);

        __uiHarness.pick(hana, "§aAccept");
        __harness.runCommand(gil, "duel Hana 200");
        __harness.runTicks(1);
        await flush();
        assert.equal(getMoney(gil), 400, "escrow taken");

        __harness.runTicks(20 + 30 * 20 + 20);
        assert.equal(getMoney(gil), 600, "a draw refunds the wager");
        assert.equal(getMoney(hana), 600);
        assert.equal(inDuel(gil), false);
        assert.deepEqual(gil.location, { x: 5, y: 65, z: 5 }, "both fighters go back where they stood");
        assert.deepEqual(hana.location, { x: 6, y: 65, z: 6 });
    });

    test("an own-gear loser's drops are collected and handed back on respawn", async () => {
        setPvp("duelCountdownSeconds", 1);
        setPvp("duelTimeLimitSeconds", 300);
        const nic = spawn("Nic", { x: 9, y: 65, z: 9 });
        const ola = spawn("Ola", { x: 10, y: 65, z: 10 });

        __uiHarness.pick(ola, "§aAccept");
        __harness.runCommand(nic, "duel Ola");
        __harness.runTicks(1);
        await flush();
        __harness.runTicks(40); // through the 1s countdown

        // keepInventory off: the game drops her gear where she fell
        const dim = __harness.dimension();
        dim.spawnItem(new ItemStack("minecraft:diamond_sword", 1), ola.location);
        __harness.fireAfter("entityDie", { deadEntity: ola, damageSource: { damagingEntity: nic } });
        __harness.runTicks(12); // the sweep runs at +1..+8 ticks

        assert.equal(dim.getEntities({ type: "minecraft:item" }).length, 0, "the arena floor is left clean");
        __harness.fireAfter("playerSpawn", { player: ola, initialSpawn: false });
        __harness.runTicks(1);
        const container = ola.getComponent("minecraft:inventory").container;
        assert.equal(container.getItem(0)?.typeId, "minecraft:diamond_sword", "her drop should be back in her inventory");
    });

    test("bounties stack, are taken up front, and pay out on a kill", () => {
        const ivy = spawn("Ivy", { x: 30, y: 65, z: 30 });
        const jon = spawn("Jon", { x: 31, y: 65, z: 31 });
        const kim = spawn("Kim", { x: 32, y: 65, z: 32 });
        setMoney(ivy, 2000);
        setMoney(jon, 2000);
        setMoney(kim, 0);

        __harness.runCommand(ivy, "bounty Kim 500");
        __harness.runTicks(1);
        assert.equal(getBounty(kim.id), 500);
        assert.equal(getMoney(ivy), 1500, "the money is taken when the bounty is placed");

        __harness.runCommand(jon, "bounty Kim 300");
        __harness.runTicks(1);
        assert.equal(getBounty(kim.id), 800, "a second bounty stacks onto the same head");

        __harness.runCommand(ivy, "bounty Ivy 500");
        __harness.runTicks(1);
        assert.ok(ivy.messages.some((m) => /own head/i.test(m)), "no bounty on yourself");
        assert.equal(getMoney(ivy), 1500, "a refused bounty charges nothing");

        const jonMoney = getMoney(jon);
        const jonKills = getStat(jon, "kills");
        __harness.fireAfter("entityDie", { deadEntity: kim, damageSource: { damagingEntity: jon } });
        assert.equal(getBounty(kim.id), 0, "the bounty is cleared once claimed");
        assert.equal(
            getMoney(jon),
            jonMoney + 800 + settings().killReward,
            "the killer gets the whole bounty plus world/combat.js's ordinary kill reward - once",
        );
        assert.equal(getStat(jon, "kills"), jonKills + 1, "the bounty subscription must not count a second kill");
    });

    test("a duel death pays no bounty and no kill reward", async () => {
        setPvp("duelCountdownSeconds", 1);
        const lee = spawn("Lee", { x: 7, y: 65, z: 7 });
        const mia = spawn("Mia", { x: 8, y: 65, z: 8 });
        setMoney(lee, 1000);
        setMoney(mia, 1000);

        __harness.runCommand(lee, "bounty Mia 500");
        __harness.runTicks(1);
        assert.equal(getBounty(mia.id), 500);

        __uiHarness.pick(mia, "§aAccept");
        __harness.runCommand(lee, "duel Mia");
        __harness.runTicks(1);
        await flush();
        assert.ok(inDuel(lee), "the duel should have started");
        __harness.runTicks(40);

        const leeMoney = getMoney(lee);
        const leeKills = getStat(lee, "kills");
        __harness.fireAfter("entityDie", { deadEntity: mia, damageSource: { damagingEntity: lee } });
        __harness.runTicks(1);
        assert.equal(getBounty(mia.id), 500, "a duel death is not a bounty claim");
        assert.equal(getMoney(lee), leeMoney, "no bounty payout and no kill reward for a duel kill");
        assert.equal(getStat(lee, "kills"), leeKills, "and no kill on the scoreboard either");
    });

    test("a kit duel stashes the real items, hands out the kit, and gives everything back", async () => {
        const { captureFromPlayer, saveKit } = await import("../../BP/scripts/world/kits.js");
        const { setArenaKit } = await import("../../BP/scripts/pvp/arenas.js");
        setPvp("duelCountdownSeconds", 1);

        const source = spawn("KitSource", { x: 0, y: 65, z: 0 });
        source.getComponent("minecraft:inventory").container.setItem(0, new ItemStack("minecraft:stone_sword", 1));
        saveKit("arena", captureFromPlayer(source), {});
        assert.ok(setArenaKit("ring", "arena").ok);

        const pat = spawn("Pat", { x: 40, y: 65, z: 40 });
        const quin = spawn("Quin", { x: 41, y: 65, z: 41 });
        const patInv = pat.getComponent("minecraft:inventory").container;
        const quinInv = quin.getComponent("minecraft:inventory").container;
        patInv.setItem(0, new ItemStack("minecraft:golden_apple", 3));
        quinInv.setItem(0, new ItemStack("minecraft:emerald", 7));

        __uiHarness.pick(quin, "§aAccept");
        __harness.runCommand(pat, "duel Quin");
        __harness.runTicks(1);
        await flush();
        assert.equal(patInv.getItem(0)?.typeId, "minecraft:stone_sword", "the kit replaces the fighter's own gear");
        assert.equal(quinInv.getItem(0)?.typeId, "minecraft:stone_sword");

        __harness.runTicks(40);
        __harness.fireAfter("entityDie", { deadEntity: quin, damageSource: { damagingEntity: pat } });
        __harness.runTicks(12);
        assert.equal(patInv.getItem(0)?.typeId, "minecraft:golden_apple", "the winner's own items come straight back");
        assert.equal(patInv.getItem(0)?.amount, 3);

        __harness.fireAfter("playerSpawn", { player: quin, initialSpawn: false });
        __harness.runTicks(1);
        assert.equal(quinInv.getItem(0)?.typeId, "minecraft:emerald", "the loser's own items come back on respawn");
        assert.equal(quinInv.getItem(0)?.amount, 7);
        setArenaKit("ring", undefined); // leave the arena as the earlier tests set it up
    });

    await run();
}

// Regression tests for the world/ + pvp/ + social/ review pass. Every test here reproduces a
// specific defect: each one fails on the code as it stood before this pass. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.hardening.test.mjs   (from ROOT)
//
// NOT covered here: the duel drop-sweep's ownership problem (left alone on purpose - see the
// report), and anything that needs a real script-engine restart mid-duel (the crash fallback is
// checked through the dynamic property it writes, which is the half a restart depends on).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, system, world, __harness } from "../mock/server.js";

const WORLD_INDEX = fileURLToPath(new URL("../../BP/scripts/world/index.js", import.meta.url));
if (!existsSync(WORLD_INDEX)) {
    test("SKIP hardening (no BP/scripts/world/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { getMoney, addMoney } = await import("../../BP/scripts/core/money.js");
    const { getStat } = await import("../../BP/scripts/core/stats.js");
    const { getPlayerData, setPlayerData } = await import("../../BP/scripts/core/db.js");
    const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/pvp/index.js");
    await import("../../BP/scripts/social/index.js");
    const { inCombat } = await import("../../BP/scripts/world/combat.js");
    const { pendingDrop } = await import("../../BP/scripts/world/combatlog.js");
    const { buildItem, saveKit, claimKit, getKit } = await import("../../BP/scripts/world/kits.js");
    const { setWarp } = await import("../../BP/scripts/world/warps.js");
    const { createLeaderboard, deleteHologram, MAX_ROWS } = await import("../../BP/scripts/world/holograms.js");
    const { inDuel } = await import("../../BP/scripts/pvp/duels.js");
    const teams = await import("../../BP/scripts/social/teams.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();
    getModule("pvp").init();
    getModule("social").init();

    const dim = __harness.dimension();
    const NIGHT = 14000;

    function spawnPlayer(name, location = { x: 0, y: 64, z: 0 }) {
        return __harness.addPlayer({ name, op: false, location });
    }
    function container(player) {
        return player.getComponent("minecraft:inventory").container;
    }
    function hit(victim, attacker) {
        __harness.fireAfter("entityHurt", { hurtEntity: victim, damageSource: { damagingEntity: attacker } });
    }
    function die(victim, killer) {
        __harness.fireAfter("entityDie", { deadEntity: victim, damageSource: { damagingEntity: killer } });
    }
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

    // ---------------------------------------------------------------------------------------------
    // world/combat.js — the tag, and what a kill is worth
    // ---------------------------------------------------------------------------------------------

    test("dying ends the combat tag, so quitting from the respawn screen is not a second kill", () => {
        world.setTimeOfDay(NIGHT);
        setSetting("antiClog", "always");
        const victim = spawnPlayer("TagDier", { x: 100, y: 64, z: 100 });
        const killer = spawnPlayer("TagKiller", { x: 102, y: 64, z: 100 });
        container(victim).setItem(0, new ItemStack("minecraft:diamond", 3));

        hit(victim, killer);
        assert.equal(inCombat(victim), true, "sanity: the hit tagged them");
        const kills = getStat(killer, "kills");
        die(victim, killer);
        assert.equal(getStat(killer, "kills"), kills + 1, "sanity: the kill is scored once");
        assert.equal(inCombat(victim), false, "the tag must not outlive the death");

        // With keepInventory on, a player who quits from the death screen still has everything.
        leave(victim);
        assert.equal(pendingDrop(victim.id), undefined, "a death is not also a combat log");
        assert.equal(getStat(killer, "kills"), kills + 1, "and the tagger is not paid for the same body twice");
        setSetting("antiClog", "night");
    });

    test("killing the same player again straight away pays no reward and does not extend the streak", () => {
        const victim = spawnPlayer("Farmed", { x: 110, y: 64, z: 100 });
        const killer = spawnPlayer("Farmer", { x: 112, y: 64, z: 100 });
        const reward = settings().killReward;

        const money = getMoney(killer);
        die(victim, killer);
        assert.equal(getMoney(killer), money + reward, "the first kill pays");
        assert.equal(getStat(killer, "streak"), 1);

        die(victim, killer);
        die(victim, killer);
        assert.equal(getMoney(killer), money + reward, "an alt farmed three times over still pays once");
        assert.equal(getStat(killer, "streak"), 1, "and the streak does not move");
        assert.equal(getStat(killer, "kills"), 3, "the kills themselves still happened, so they are still counted");

        // A different victim is a real kill again.
        const other = spawnPlayer("SomeoneElse", { x: 114, y: 64, z: 100 });
        die(other, killer);
        assert.equal(getMoney(killer), money + reward * 2, "someone else's death pays normally");
    });

    test("your own arrow coming back down is a death, not a kill", () => {
        const player = spawnPlayer("SelfShot", { x: 120, y: 64, z: 100 });
        const money = getMoney(player);
        const kills = getStat(player, "kills");
        die(player, player);
        assert.equal(getStat(player, "kills"), kills, "nobody killed anybody");
        assert.equal(getMoney(player), money, "and nobody is paid for it");
        assert.equal(getStat(player, "deaths") > 0, true, "it is still a death");
    });

    // ---------------------------------------------------------------------------------------------
    // world/combatlog.js — what is dropped, and what the rejoin wipe is allowed to touch
    // ---------------------------------------------------------------------------------------------

    test("a combat log drops the loot but leaves the pack's own tools alone", () => {
        world.setTimeOfDay(NIGHT);
        const leaver = spawnPlayer("ToolCarrier", { x: 200, y: 64, z: 200 });
        const tagger = spawnPlayer("ToolTagger", { x: 202, y: 64, z: 200 });
        container(leaver).setItem(0, new ItemStack("minecraft:diamond", 5));
        container(leaver).setItem(1, new ItemStack("sg:menu", 1));

        hit(leaver, tagger);
        leave(leaver);

        const record = pendingDrop(leaver.id);
        assert.ok(record, "sanity: the combat log was recorded");
        assert.deepEqual(record.slots, [0], "only the loot slot is dropped");
        // sg:menu is handed out ONCE per player (menus.js remembers), so dropping it loses it forever.
        assert.equal(container(leaver).getItem(1)?.typeId, "sg:menu", "the menu item is still in their inventory");
        rejoin(leaver);
        assert.equal(container(leaver).getItem(1)?.typeId, "sg:menu", "and it survives the rejoin wipe too");
        assert.equal(container(leaver).getItem(0), undefined, "while the dropped stack is taken off them");
    });

    test("the rejoin wipe will not empty a slot another join handler has already refilled", () => {
        world.setTimeOfDay(NIGHT);
        const leaver = spawnPlayer("RaceCarrier", { x: 210, y: 64, z: 200 });
        const tagger = spawnPlayer("RaceTagger", { x: 212, y: 64, z: 200 });
        container(leaver).setItem(0, new ItemStack("minecraft:diamond", 5));

        hit(leaver, tagger);
        leave(leaver);
        assert.deepEqual(pendingDrop(leaver.id).slots, [0], "sanity: slot 0 is the recorded one");

        // A starter kit / duel restore / another add-on got to the slot first.
        container(leaver).setItem(0, new ItemStack("minecraft:bread", 2));
        rejoin(leaver);
        assert.equal(container(leaver).getItem(0)?.typeId, "minecraft:bread", "what someone else gave them is not destroyed");
        assert.equal(pendingDrop(leaver.id), undefined, "the record is still consumed either way");
    });

    // ---------------------------------------------------------------------------------------------
    // world/warps.js — a destination whose ground has been mined away
    // ---------------------------------------------------------------------------------------------

    test("teleporting to a warp that is now empty sky brings the player back instead of dropping them into the void", () => {
        const player = spawnPlayer("SkyFaller", { x: 300, y: 64, z: 300 });
        dim.setBlockType({ x: 300, y: 63, z: 300 }, "minecraft:stone"); // where they are standing now
        setWarp("island", dim.id, { x: 400, y: 100, z: 400 }, { x: 0, y: 0 });

        __harness.runCommand(player, "warp island");
        __harness.runTicks(1); // the command handler runs a tick late
        __harness.runTicks(70); // 3s warm-up
        assert.deepEqual(player.location, { x: 400, y: 100, z: 400 }, "sanity: the teleport itself happened");

        __harness.runTicks(11); // the landing check, once the destination chunk is in
        assert.deepEqual(player.location, { x: 300, y: 64, z: 300 }, "nothing to stand on: they are put back where they were");
        assert.ok(
            player.messages.some((m) => /nothing left to stand on/i.test(m)),
            "and told why",
        );
    });

    test("a warp with ground under it is left alone", () => {
        const player = spawnPlayer("SafeLander", { x: 310, y: 64, z: 300 });
        dim.setBlockType({ x: 410, y: 99, z: 410 }, "minecraft:stone");
        setWarp("solid", dim.id, { x: 410, y: 100, z: 410 }, { x: 0, y: 0 });

        __harness.runCommand(player, "warp solid");
        __harness.runTicks(1);
        __harness.runTicks(81);
        assert.deepEqual(player.location, { x: 410, y: 100, z: 410 }, "a normal teleport must not be undone");
    });

    // ---------------------------------------------------------------------------------------------
    // world/kits.js
    // ---------------------------------------------------------------------------------------------

    test("a kit item enchanted past the vanilla maximum is clamped, not thrown away", () => {
        // An admin can capture a /give-made Sharpness 10 sword; addEnchantment throws above maxLevel,
        // which used to take the whole claim - and the player's money - down with it.
        saveKit("overkill", {
            items: [{ typeId: "minecraft:diamond_sword", amount: 1, enchants: [{ id: "sharpness", level: 99 }] }],
            armor: {},
        });
        assert.ok(getKit("overkill"), "sanity: the kit is stored");

        // Clamped, not dropped: an item handed over without the enchantment it was captured with
        // would be just as broken as no item at all. Checked on buildItem() rather than through the
        // inventory because the mock's Container.addItem does not carry enchantments across.
        const rebuilt = buildItem({ typeId: "minecraft:diamond_sword", amount: 1, enchants: [{ id: "sharpness", level: 99 }] });
        assert.ok(rebuilt, "the item is still built");
        assert.deepEqual(
            rebuilt.getComponent("minecraft:enchantable").getEnchantments().map((e) => [e.type.id, e.level]),
            [["minecraft:sharpness", 5]],
            "the level is pulled down to the vanilla maximum instead of throwing",
        );

        const player = spawnPlayer("KitClaimer", { x: 320, y: 64, z: 300 });
        const res = claimKit(player, "overkill");
        assert.equal(res.ok, true, `claiming must not fail: ${res.error ?? ""}`);
        assert.equal(container(player).getItem(0)?.typeId, "minecraft:diamond_sword", "the sword is handed over");
    });

    // ---------------------------------------------------------------------------------------------
    // world/holograms.js
    // ---------------------------------------------------------------------------------------------

    test("/leaderboard cannot be asked for thousands of rows", () => {
        const made = createLeaderboard("money", dim.id, { x: 330, y: 64, z: 300 }, 100000);
        // The cap is 50 rows since the floating-display rework (the coordinator asked for 3-50); it is still a cap.
        assert.equal(MAX_ROWS, 50, "the leaderboard row cap");
        assert.equal(made.def.board.count, MAX_ROWS, "the row count is clamped to something a name tag can hold");
        deleteHologram(made.def.id);
    });

    // ---------------------------------------------------------------------------------------------
    // pvp/ — duel spam, a fighter who vanishes, and the crash fallback
    // ---------------------------------------------------------------------------------------------

    test("duel requests cannot be used to keep a form on someone's screen", async () => {
        const { challenge, denyDuel } = await import("../../BP/scripts/pvp/duels.js");
        const { createArena, setArenaPoint } = await import("../../BP/scripts/pvp/arenas.js");
        const spammer = spawnPlayer("Spammer", { x: 400, y: 64, z: 400 });
        const victim = spawnPlayer("Spammed", { x: 402, y: 64, z: 400 });
        createArena("spamarena", dim.id);
        setArenaPoint("spamarena", "a", spammer);
        setArenaPoint("spamarena", "b", victim);

        challenge(spammer, victim, "");
        denyDuel(victim);
        const before = spammer.messages.length;
        challenge(spammer, victim, "");
        assert.ok(
            spammer.messages.slice(before).some((m) => /Wait \d+s before challenging/i.test(m)),
            "a second challenge straight after a denial is refused",
        );
    });

    test("a duel whose fighter vanishes without a leave event is written off instead of sticking forever", async () => {
        const { challenge, acceptDuel } = await import("../../BP/scripts/pvp/duels.js");
        const { createArena, setArenaPoint } = await import("../../BP/scripts/pvp/arenas.js");
        const a = spawnPlayer("Vanisher", { x: 500, y: 64, z: 500 });
        const b = spawnPlayer("LeftBehind", { x: 502, y: 64, z: 500 });
        addMoney(a, 1000);
        addMoney(b, 1000);
        createArena("ghostarena", dim.id);
        setArenaPoint("ghostarena", "a", a);
        setArenaPoint("ghostarena", "b", b);

        challenge(a, b, "100");
        acceptDuel(b);
        assert.equal(inDuel(a), true, "sanity: the duel started");
        const pot = getMoney(b);

        // Gone, with no playerLeave: a connection that died rather than a player who quit.
        __harness.removePlayer(a);
        __harness.runTicks(30);
        assert.equal(inDuel(b), true, "a short absence must not end a duel");
        __harness.runTicks(220);
        assert.equal(inDuel(b), false, "after the grace period the duel is over");
        assert.equal(getMoney(b), pot + 200, "and the player who was still there is paid the pot");
    });

    test("a kit duel writes a crash fallback for each fighter, and clears it when the real items come back", async () => {
        const { stashInventory, restoreStash } = await import("../../BP/scripts/pvp/inv.js");
        const player = spawnPlayer("Crasher", { x: 510, y: 64, z: 500 });
        container(player).setItem(0, new ItemStack("minecraft:netherite_sword", 1));
        container(player).setItem(1, new ItemStack("minecraft:golden_apple", 8));

        stashInventory(player);
        const snap = getPlayerData(player, "duelstash", undefined);
        assert.ok(snap, "the snapshot is written the moment the real items are taken away");
        assert.deepEqual(
            snap.items.map((i) => i.typeId),
            ["minecraft:netherite_sword", "minecraft:golden_apple"],
            "every stack is in it",
        );

        restoreStash(player);
        assert.equal(getPlayerData(player, "duelstash", undefined), undefined, "and it is gone once the real stash is handed back");
        assert.equal(container(player).getItem(0)?.typeId, "minecraft:netherite_sword", "which is what the player actually gets");
    });

    test("a fighter whose server died mid-duel gets their items back on their next join", async () => {
        const { stashInventory } = await import("../../BP/scripts/pvp/inv.js");
        const donor = spawnPlayer("StashShape", { x: 520, y: 64, z: 500 });
        container(donor).setItem(0, new ItemStack("minecraft:diamond_pickaxe", 1));
        stashInventory(donor);
        const snapshot = getPlayerData(donor, "duelstash", undefined);

        // What a dead script engine leaves behind: the snapshot is still on the player, and the
        // in-memory stash that would normally own these items is not (it died with the engine).
        const restarted = spawnPlayer("Restarted", { x: 522, y: 64, z: 500 });
        setPlayerData(restarted, "duelstash", snapshot);
        __harness.fireAfter("playerSpawn", { player: restarted, initialSpawn: true });
        __harness.runTicks(1);
        assert.equal(container(restarted).getItem(0)?.typeId, "minecraft:diamond_pickaxe", "their own gear is back");
        assert.equal(getPlayerData(restarted, "duelstash", undefined), undefined, "and cannot be claimed twice");

        __harness.fireAfter("playerSpawn", { player: restarted, initialSpawn: true });
        __harness.runTicks(1);
        assert.equal(container(restarted).getItem(1), undefined, "a second join hands out nothing at all");
    });

    // ---------------------------------------------------------------------------------------------
    // social/teams.js
    // ---------------------------------------------------------------------------------------------

    test("a team name cannot carry colour codes, newlines or a fake staff prefix", () => {
        const faker = spawnPlayer("Faker", { x: 600, y: 64, z: 600 });
        const made = teams.createTeam(faker, "§4[ADMIN]§r Staff\nsecond line");
        assert.equal(made.ok, true, `the team should still be created: ${made.error ?? ""}`);
        assert.equal(made.team.name.includes("§"), false, "no formatting codes survive");
        assert.equal(/[\n\r]/.test(made.team.name), false, "and no newlines");
        assert.equal(made.team.name, "[ADMIN] Staff second lin", "what is left is plain text, cut at 24 characters");
        teams.disbandTeamById(made.team.id);

        const empty = teams.createTeam(faker, "§a§b§c");
        assert.equal(empty.ok, false, "a name that is nothing but colour codes is not a name");
    });

    test("an offline member can be kicked from a team", () => {
        const owner = spawnPlayer("TeamKeeper", { x: 610, y: 64, z: 600 });
        const idler = spawnPlayer("Idler", { x: 612, y: 64, z: 600 });
        addMoney(owner, 10000);
        const made = teams.createTeam(owner, "Keepers");
        assert.equal(made.ok, true, made.error ?? "");
        teams.inviteToTeam(owner, idler.name);
        assert.equal(teams.acceptInvite(idler).ok, true, "sanity: they joined");

        __harness.removePlayer(idler); // they stopped playing months ago
        const res = teams.kickMember(owner, "Idler");
        assert.equal(res.ok, true, `an owner must be able to clear out an empty seat: ${res.error ?? ""}`);
        assert.equal(teams.getTeam(owner).members.length, 1, "the seat is free again");
    });

    await run();
}

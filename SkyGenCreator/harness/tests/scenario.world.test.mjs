// Scenario tests for world/. SKIPs cleanly if the module has not been written yet. Run:
//   node --import ../register.mjs harness/tests/scenario.world.test.mjs
// NOT covered here (time-boxed out of this pass): explosion filtering by region flag, hologram
// spawn/respawn + leaderboard text refresh.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const WORLD_INDEX = fileURLToPath(new URL("../../BP/scripts/world/index.js", import.meta.url));
if (!existsSync(WORLD_INDEX)) {
    test("SKIP world (no BP/scripts/world/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getStat } = await import("../../BP/scripts/core/stats.js");
    const { getMoney } = await import("../../BP/scripts/core/money.js");
    const { settings } = await import("../../BP/scripts/core/settings.js");
    await import("../../BP/scripts/world/index.js");
    const regions = await import("../../BP/scripts/world/regions.js");
    const { setWarp } = await import("../../BP/scripts/world/warps.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("world").init();

    const dim = __harness.dimension();

    // This has to run before anything else in the file touches canBuild()/regionAt() (see the
    // caching DEFECT documented in scenario.gens.test.mjs) - here it's the first thing that does.
    test("a non-owner's break is cancelled inside a no-build region; the owner may still build", () => {
        const owner = __harness.addPlayer({ name: "Owner", op: false });
        regions.createRegion("spawnTest", dim, { x: 900, y: 60, z: 900 }, { x: 905, y: 70, z: 905 });
        regions.setFlag("spawnTest", "build", false);
        regions.addOwner("spawnTest", owner.id, owner.name);
        assert.equal(regions.regionAt(dim, { x: 901, y: 64, z: 901 }).name, "spawnTest", "sanity: the region is visible on its very first read");

        const stranger = __harness.addPlayer({ name: "Stranger", op: false });
        dim.setBlockType({ x: 901, y: 64, z: 901 }, "minecraft:stone");
        const ev1 = __harness.fireBefore("playerBreakBlock", { player: stranger, block: dim.getBlock({ x: 901, y: 64, z: 901 }), dimension: dim });
        assert.equal(ev1.cancel, true, "a non-owner must not be able to break inside a no-build region");

        const ev2 = __harness.fireBefore("playerBreakBlock", { player: owner, block: dim.getBlock({ x: 901, y: 64, z: 901 }), dimension: dim });
        assert.equal(ev2.cancel, false, "the region owner should be exempt");
    });

    test("warp/spawn round-trip an admin instantly (no warmup)", () => {
        // commands run a tick later (system.run) and read ctx.player.location at THAT time, so the
        // player must not move again before each one has had a chance to flush.
        const admin = __harness.addPlayer({ name: "WorldAdmin", op: true, location: { x: 1, y: 65, z: 1 } });
        __harness.runCommand(admin, "setspawn");
        __harness.runTicks(1);
        admin.location = { x: 500, y: 70, z: 500 };
        __harness.runCommand(admin, "setwarp base");
        __harness.runTicks(1);

        admin.location = { x: 0, y: 0, z: 0 };
        __harness.runCommand(admin, "spawn");
        __harness.runTicks(1);
        assert.deepEqual(admin.location, { x: 1, y: 65, z: 1 });

        admin.location = { x: 0, y: 0, z: 0 };
        __harness.runCommand(admin, "warp base");
        __harness.runTicks(1);
        assert.deepEqual(admin.location, { x: 500, y: 70, z: 500 });
    });

    // settings().combatTeleportBlock defaults to "night", so the world clock is part of this rule.
    // scenario.combatlog.test.mjs covers "always"/"off" and the warm-up cancellation.
    test("a combat tag blocks teleporting at night, and lets it through during the day", () => {
        const p = __harness.addPlayer({ name: "Tagged", op: false, location: { x: 2, y: 65, z: 2 } });
        setWarp("nest", p.dimension.id, { x: 2, y: 65, z: 2 }, { x: 0, y: 0 });
        const attacker = __harness.addPlayer({ name: "Attacker", op: false });
        world.setTimeOfDay(14000);
        __harness.fireAfter("entityHurt", { hurtEntity: p, damageSource: { damagingEntity: attacker } });

        p.location = { x: 9, y: 9, z: 9 };
        __harness.runCommand(p, "warp nest");
        __harness.runTicks(1);
        assert.deepEqual(p.location, { x: 9, y: 9, z: 9 }, "must not have moved while tagged");
        assert.ok(
            p.messages.some((m) => /can teleport in/i.test(m)),
            "the refusal should say how many seconds are left on the tag",
        );

        // Same live tag, daytime: allowed, through the ordinary 3s warm-up.
        world.setTimeOfDay(1000);
        __harness.runCommand(p, "warp nest");
        __harness.runTicks(70);
        assert.deepEqual(p.location, { x: 2, y: 65, z: 2 }, "during the day a tagged player may still teleport");
        world.setTimeOfDay(0);
    });

    test("kit create -> claim -> cooldown", async () => {
        async function flush() {
            for (let i = 0; i < 10; i++) await Promise.resolve(); // kitcreate/kit both go through flow(), an async chain
        }
        const { updateKitConfig, getKit } = await import("../../BP/scripts/world/kits.js");
        const admin = __harness.addPlayer({ name: "KitAdmin", op: true });
        __uiHarness.respond(admin, { formValues: ["0", "0", false, ""] }); // /kitcreate prompts a config modal
        __harness.runCommand(admin, "kitcreate starter");
        __harness.runTicks(1);
        await flush();
        assert.ok(getKit("starter"), "the kit should exist after /kitcreate");
        updateKitConfig("starter", { cooldown: 30 }); // /kitcreate itself leaves cooldown at 0

        const player = __harness.addPlayer({ name: "KitTaker", op: false });
        const before = player.messages.length;
        __harness.runCommand(player, "kit starter");
        __harness.runTicks(1);
        await flush();
        assert.ok(player.messages.some((m) => m.includes('"starter" kit')), "claiming should have confirmed the kit, not an error");

        const beforeSecond = player.messages.length;
        __harness.runCommand(player, "kit starter");
        __harness.runTicks(1);
        await flush();
        assert.ok(
            player.messages.slice(beforeSecond).some((m) => /cooldown|already|wait/i.test(m)),
            "an immediate second claim should be refused with a cooldown-shaped message",
        );
    });

    test("a PvP kill pays the reward and extends the streak", () => {
        const killer = __harness.addPlayer({ name: "Killer", op: false });
        const victim = __harness.addPlayer({ name: "Victim", op: false });
        const beforeMoney = getMoney(killer);
        const beforeKills = getStat(killer, "kills");
        __harness.fireAfter("entityDie", { deadEntity: victim, damageSource: { damagingEntity: killer } });
        assert.equal(getStat(killer, "kills"), beforeKills + 1);
        assert.equal(getStat(killer, "streak"), 1);
        assert.equal(getMoney(killer), beforeMoney + settings().killReward);
    });

    await run();
}

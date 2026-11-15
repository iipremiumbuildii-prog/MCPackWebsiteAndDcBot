// Scenario tests for AFK zones (koth/afk.js, koth/afk_admin.js): the zone as a safe protected zone,
// the payout interval, the reset on leaving, the prestige ("rebirth") multiplier and its cap, the
// bonus tiers, the daily limit, and world/antiidle.js's nudge running alongside. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.afk.test.mjs
//
// Time: one pass a second (every 20 ticks), so sec(n) = runTicks(20 * n) is exactly n passes.
//
// NOT covered here (be blunt): the look of the action bar on a real screen, and whether the real
// protection sweep's weakness/resistance effects actually stop every hit inside the safe zone (that
// is world/protect.js's own, already-documented limit - no cancellable hurt event in 2.1.0).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { GameMode, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const KOTH_INDEX = fileURLToPath(new URL("../../BP/scripts/koth/index.js", import.meta.url));
if (!existsSync(KOTH_INDEX)) {
    test("SKIP afk (no BP/scripts/koth/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { initStats, getStat } = await import("../../BP/scripts/core/stats.js");
    const { initMoney, getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
    const { REWARD_EDITOR_BUTTONS } = await import("../../BP/scripts/core/rewards_ui.js");
    await import("../../BP/scripts/gens/index.js");
    await import("../../BP/scripts/eco/index.js");
    await import("../../BP/scripts/world/index.js");
    await import("../../BP/scripts/social/index.js");
    await import("../../BP/scripts/server/index.js");
    await import("../../BP/scripts/koth/index.js");
    const { initAntiIdle } = await import("../../BP/scripts/world/antiidle.js");
    const { setPrestigeLevel } = await import("../../BP/scripts/server/prestige.js");
    const regions = await import("../../BP/scripts/world/regions.js");
    const wand = await import("../../BP/scripts/world/zonewand.js");
    const common = await import("../../BP/scripts/server/common.js");
    const store = await import("../../BP/scripts/koth/store.js");
    const afk = await import("../../BP/scripts/koth/afk.js");
    const afkAdmin = await import("../../BP/scripts/koth/afk_admin.js");
    const admin = await import("../../BP/scripts/koth/admin.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    initStats();
    initMoney();
    for (const id of ["gens", "eco", "social", "server", "koth"]) getModule(id).init();
    initAntiIdle(); // the idle-kick nudge runs exactly as it does in game (world module init)

    store.setAfkCfg({ power: { enabled: false } }); // the lucky roll has its own tests (scenario.afk_power*); exact sums here
    let T = Date.UTC(2026, 8, 22, 12, 0, 0);
    common.setServerClock(() => T);

    const dim = __harness.dimension();
    const DUST = "sg:pulse_dust";
    const OFF = { x: 600.5, y: 65, z: 600.5 };
    const IN = { x: 203.5, y: 65, z: 203.5 }; // the middle of "AFK Room"
    const boss = __harness.addPlayer({ name: "Boss", op: true, location: { x: 190.5, y: 65, z: 190.5 } });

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
    function sec(n = 1) {
        for (let i = 0; i < n; i++) __harness.runTicks(20);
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
    function bar(p) {
        return String(p.hud.actionBar ?? "").replace(/§./g, "");
    }
    function lastMsg(p) {
        return String(p.messages[p.messages.length - 1] ?? "").replace(/§./g, "");
    }
    function newPlayer(name, rebirth = 0) {
        const p = __harness.addPlayer({ name, location: { ...OFF } });
        setMoney(p, 0);
        setPrestigeLevel(p, rebirth);
        return p;
    }
    function stone(pos) {
        dim.setBlockType(pos, "minecraft:stone");
        return dim.getBlock(pos);
    }
    function markWithWand(p, a, b) {
        inv(p).setItem(0, new ItemStack("sg:zone_wand", 1));
        p.selectedSlotIndex = 0;
        __harness.runTicks(10);
        __harness.fireBefore("playerBreakBlock", { player: p, block: stone(a), dimension: dim, itemStack: inv(p).getItem(0) });
        __harness.runTicks(1);
        __harness.fireBefore("playerInteractWithBlock", { player: p, block: stone(b), blockFace: "Up", faceLocation: b, itemStack: inv(p).getItem(0), isFirstEvent: true });
        __harness.runTicks(1);
    }
    const hud = (p) => getModule("koth").hud(p).afktime;

    // ---------------------------------------------------------------------------------------------
    // Making an AFK zone
    // ---------------------------------------------------------------------------------------------

    let room;
    test("an admin makes an AFK zone from the Zone Wand selection; it becomes a safe protected zone", async () => {
        markWithWand(boss, { x: 200, y: 64, z: 200 }, { x: 206, y: 64, z: 206 });
        await drive(async () => {
            __uiHarness.pick(boss, "§aNew AFK zone");
            __uiHarness.pick(boss, "From my wand selection\n§r§87 x 7 blocks");
            __uiHarness.respond(boss, { formValues: ["AFK Room"] });
            __uiHarness.respond(boss, { canceled: true }); // the new zone's own screen
            await afkAdmin.openAfkAdmin(boss, undefined);
        }, "new AFK zone");
        room = store.findAfkZoneByName("AFK Room");
        assert.ok(room);
        assert.deepEqual([room.min, room.max], [{ x: 200, y: 64, z: 200 }, { x: 206, y: 67, z: 206 }], "the clicked floor plus standing room");
        assert.equal(wand.getZoneSelection(boss), undefined, "the wand box was used up");
        const zone = regions.getRegion(room.zone);
        assert.ok(zone, `protected zone "${room.zone}"`);
        assert.equal(zone.flags.pvp, false, "no PvP");
        assert.equal(zone.flags.invincible, true, "no damage");
        assert.equal(zone.flags.build, false, "no building");
        assert.equal(zone.priority, 10);
        assert.ok(boss.messages.some((m) => m.includes("safe protected zone")), "the admin is told");
    });

    test("an AFK zone and a hill can never overlap", () => {
        const area = { dimension: dim, min: { x: 205, y: 60, z: 205 }, max: { x: 210, y: 70, z: 210 } };
        const hill = admin.createHill(boss, area, { name: "Sneaky Hill" });
        assert.equal(hill.ok, false);
        assert.match(hill.error, /overlaps the AFK zone "AFK Room"/);
        const again = afkAdmin.createAfkZone(boss, area, "Second Room");
        assert.equal(again.ok, false);
        assert.match(again.error, /overlaps the AFK zone "AFK Room"/);
    });

    // ---------------------------------------------------------------------------------------------
    // The timer
    // ---------------------------------------------------------------------------------------------

    let zero;
    test("a player standing in the zone for the full 5 minutes gets the AFK reward; the action bar counts down", () => {
        zero = newPlayer("Zero", 0);
        put(zero, IN);
        sec(1);
        assert.equal(bar(zero), "AFK reward in 4:59 | AFK time 0:01");
        assert.equal(hud(zero), "4:59", "{afktime} for the scoreboard");
        sec(298);
        assert.equal(getMoney(zero), 0, "nothing before the full interval");
        const earned = getStat(zero, "earned");
        sec(1);
        assert.equal(getMoney(zero), 1000, "$1,000 at rebirth 0");
        assert.match(lastMsg(zero), /AFK reward: \+\$1,000/);
        assert.equal(getStat(zero, "afkpaid"), 1, "per-player AFK payouts are tracked");
        assert.equal(getStat(zero, "afkmoney"), 1000);
        assert.equal(getStat(zero, "earned"), earned, "a reward is not 'earned'");
        assert.equal(hud(zero), "5:00", "the next one starts straight away");
    });

    test("leaving the zone resets that player's timer", () => {
        sec(200);
        put(zero, OFF);
        sec(1);
        assert.equal(bar(zero), "You left the AFK zone - the AFK timer was reset");
        assert.equal(hud(zero), "none");
        put(zero, IN);
        sec(299);
        assert.equal(getMoney(zero), 1000, "200 seconds before leaving did not count");
        sec(1);
        assert.equal(getMoney(zero), 2000);
    });

    // ---------------------------------------------------------------------------------------------
    // Rebirth scaling
    // ---------------------------------------------------------------------------------------------

    let three;
    test("rewards scale with rebirth: rebirth 0 gets $1,000, rebirth 3 gets x2.5 = $2,500", () => {
        three = newPlayer("Three", 3);
        put(three, IN); // Zero's timer restarted on the same pass, so both are due together
        sec(300);
        assert.equal(getMoney(zero), 3000, "rebirth 0: +$1,000");
        assert.equal(getMoney(three), 2500, "rebirth 3: +$2,500");
        assert.match(lastMsg(three), /Rebirth 3: x2\.5 money/);
        assert.equal(afk.afkMultiplier(3), 2.5);
        assert.equal(afk.afkMultiplier(20), 5, "the default cap is x5");
    });

    test("the admin settings screen changes the time, the bonus per rebirth and the cap", async () => {
        await drive(async () => {
            __uiHarness.pick(boss, "Settings\n§8time, bonus and limits");
            __uiHarness.respond(boss, { formValues: [2, 100, "3", 0] }); // 2 minutes, +100% a level, cap x3
            __uiHarness.respond(boss, { canceled: true });
            await afkAdmin.openAfkAdmin(boss, undefined);
        }, "AFK settings");
        const cfg = store.afkCfg();
        assert.deepEqual([cfg.intervalSeconds, cfg.perLevel, cfg.maxMult], [120, 1, 3]);
        sec(119);
        assert.deepEqual([getMoney(zero), getMoney(three)], [3000, 2500], "a shorter interval applies to running timers");
        sec(1);
        assert.equal(getMoney(zero), 4000, "rebirth 0 is never multiplied");
        assert.equal(getMoney(three), 5500, "rebirth 3 would be x4, but the cap holds it at x3");
    });

    test("bonus tiers: an admin fills 'Rebirth 3+' with the reward editor; only rebirth 3 and up get it", async () => {
        inv(boss).setItem(0, new ItemStack(DUST, 1));
        boss.selectedSlotIndex = 0;
        await drive(async () => {
            __uiHarness.pick(boss, "Rebirth bonus tiers\n§8extra rewards by rebirth");
            __uiHarness.pick(boss, "Rebirth 3+\n§r§8nothing yet");
            __uiHarness.pick(boss, "Rewards");
            __uiHarness.pick(boss, REWARD_EDITOR_BUTTONS.addHand);
            __uiHarness.respond(boss, { canceled: true }); // the reward list again
            await afkAdmin.openAfkAdmin(boss, undefined);
        }, "tier rewards");
        const tiers = store.afkCfg().tiers;
        assert.deepEqual(tiers.map((t) => t.level), [1, 3, 5], "three slots by default: R1+, R3+, R5+");
        assert.equal(tiers[1].rewards[0]?.item?.typeId, DUST);
        sec(120);
        assert.equal(countOf(three, DUST), 1, "rebirth 3 gets the R3+ bonus");
        assert.equal(countOf(zero, DUST), 0, "rebirth 0 does not");
        assert.equal(getMoney(three), 8500, "on top of the normal (multiplied) money");
    });

    // ---------------------------------------------------------------------------------------------
    // Anti-idle nudge, anti-abuse, daily limit
    // ---------------------------------------------------------------------------------------------

    test("world/antiidle.js's nudge runs on a player standing still in the zone and never costs them the reward", () => {
        store.setAfkCfg({ intervalSeconds: 300, perLevel: 0.5, maxMult: 5 });
        const still = newPlayer("Still", 0);
        put(still, IN);
        const yaw = still.getRotation().y;
        sec(200);
        assert.equal(Math.abs(still.getRotation().y - yaw), 0.5, "the nudge turned their view (after 3 minutes still)");
        sec(99);
        assert.equal(getMoney(still), 0);
        sec(1);
        assert.equal(getMoney(still), 1000, "paid on time: the nudge never moved them out or reset the timer");
    });

    test("vanished staff and creative / spectator players get no AFK timer or reward", () => {
        const ghost = newPlayer("Ghost");
        ghost.setDynamicProperty("sg:vanish", true);
        const maker = newPlayer("Maker");
        maker.setGameMode(GameMode.Creative);
        const spec = newPlayer("Spec");
        spec.setGameMode(GameMode.Spectator);
        for (const p of [ghost, maker, spec]) put(p, IN);
        sec(305);
        for (const p of [ghost, maker, spec]) {
            assert.equal(getMoney(p), 0, `${p.name} was not paid`);
            assert.equal(hud(p), "none");
        }
        for (const p of [ghost, maker, spec]) put(p, OFF);
    });

    test("the daily limit stops AFK rewards for the rest of the (UTC) day", () => {
        store.setAfkCfg({ intervalSeconds: 60, dailyCap: 1 });
        const dee = newPlayer("Dee", 0);
        put(dee, IN);
        sec(60);
        assert.equal(getMoney(dee), 1000);
        sec(60);
        assert.equal(getMoney(dee), 1000, "the second one today is refused");
        assert.match(lastMsg(dee), /all 1 AFK rewards for today/);
        T += 24 * 3600 * 1000;
        sec(60);
        assert.equal(getMoney(dee), 2000, "a new day, a new reward");
        store.setAfkCfg({ intervalSeconds: 300, dailyCap: 0 });
        put(dee, OFF);
    });

    test("deleting an AFK zone takes its protected zone with it", async () => {
        for (const p of [zero, three]) put(p, OFF);
        await drive(async () => {
            __uiHarness.pick(boss, "AFK Room\n§r§8203, 64, 203, overworld");
            __uiHarness.pick(boss, "§cDelete this AFK zone");
            __uiHarness.respond(boss, { selection: 1 });
            __uiHarness.respond(boss, { canceled: true }); // the AFK admin screen again
            await afkAdmin.openAfkAdmin(boss, undefined);
        }, "delete AFK zone");
        assert.equal(store.getAfkZone(room.id), undefined);
        assert.equal(regions.getRegion(room.zone), undefined);
    });

    test("nothing in koth/ threw or logged a failure during any of the ticks above", () => {
        const mine = (x) => /koth/i.test(String(x?.stack ?? x));
        assert.deepEqual(__harness.getExceptions().filter(mine).map(String), []);
        assert.deepEqual(__harness.getWarnings().filter((w) => /\[SkyGen\] koth/.test(String(w))), []);
    });

    await run();
}

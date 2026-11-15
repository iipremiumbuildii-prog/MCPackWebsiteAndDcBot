// Scenario tests for /afk (koth/afk_cmd.js): the teleport to the admin's AFK area (warm-up, the
// anti-cheat "move" exemption), going back with /afk again, walking out ending it, the refusals (no
// AFK area, combat, duel, boss arena), the "/afk goes to" picker, the action bar and HUD lines, and
// world/antiidle.js still nudging AFK players when the nudge is switched off for everyone else.
// Run from ROOT:  node --import ./harness/register.mjs harness/tests/scenario.afk_cmd.test.mjs
// NOT covered: whether a real server counts the anti-idle nudge as activity (world/antiidle.js says so).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { world } from "../mock/server.js";
import * as L from "./afk_lib.mjs";

const { __harness, __uiHarness, boss, cmd, store, sec, put, IN, OFF, room, newPlayer, bar, said, near, lastMsg } = L;
store.setAfkCfg({ power: { enabled: false } }); // rewards are scenario.afk_power's; here: the trip

const WARMUP = 3 * 20 + 5; // world/warps.js: a 3 s warm-up, checked every 5 ticks

test("/afk with no AFK area is refused with a clear message (and does nothing)", () => {
    const zones = store.listAfkZones().splice(0); // hide the zone for a moment
    const p = newPlayer("Early");
    __harness.runCommand(p, "afk");
    __harness.runTicks(1);
    assert.match(lastMsg(p), /There is no AFK area yet\. An admin makes one under Admin > Rewards & Events > AFK Zones\./);
    __harness.runTicks(WARMUP);
    assert.ok(near(p, OFF), "not moved");
    store.listAfkZones().push(...zones);
});

let walker;
test("/afk teleports to the AFK area after the warm-up; the anti-cheat is told (core.js exempt 'move')", () => {
    walker = newPlayer("Walker");
    __harness.runCommand(walker, "afk");
    __harness.runTicks(1);
    assert.ok(said(walker, /Teleporting to AFK Room \(AFK\) in 3s/), walker.messages.join("|"));
    __harness.runTicks(WARMUP);
    assert.ok(near(walker, IN, 1), `landed in the AFK room (at ${JSON.stringify(walker.location)})`);
    assert.equal(L.isExempt(walker, "move"), true, "movement checks paused for the teleport");
    sec(1);
    assert.equal(cmd.afkSession(walker)?.active, true);
    assert.ok(said(walker, /You are AFK\. A reward every 5:00/));
});

test("the action bar and the HUD show AFK time and the next reward countdown", () => {
    sec(9);
    assert.match(bar(walker), /^AFK reward in 4:\d\d \| AFK time 0:\d\d$/);
    const hud = L.getModule("koth").hud(walker);
    assert.match(hud.afktime, /^4:\d\d$/);
    assert.match(hud.afkfor, /^0:1\d$/);
    const t = Number(hud.afkfor.split(":")[1]);
    sec(5);
    assert.equal(L.getModule("koth").hud(walker).afkfor, `0:${t + 5}`, "AFK time counts up");
});

test("/afk again takes the player back to where they typed it and ends AFK", () => {
    __harness.runCommand(walker, "afk");
    __harness.runTicks(1);
    assert.ok(said(walker, /AFK stopped - taking you back/));
    assert.equal(cmd.afkSession(walker), undefined);
    __harness.runTicks(WARMUP);
    assert.ok(near(walker, OFF, 1), `back where they were (at ${JSON.stringify(walker.location)})`);
    sec(1);
    assert.equal(L.getModule("koth").hud(walker).afkfor, "none");
});

test("walking out of the AFK area ends /afk", () => {
    const p = newPlayer("Strider");
    __harness.runCommand(p, "afk");
    __harness.runTicks(1 + WARMUP);
    sec(2);
    assert.equal(cmd.afkSession(p)?.active, true);
    put(p, { x: 220.5, y: 65, z: 203.5 });
    sec(1);
    assert.equal(cmd.afkSession(p), undefined);
    assert.ok(said(p, /You left the AFK area - AFK stopped/));
});

test("/afk while already standing in the AFK area just says so", () => {
    const p = newPlayer("Already", { at: IN });
    __harness.runCommand(p, "afk");
    __harness.runTicks(1);
    assert.match(lastMsg(p), /already in the AFK area/);
});

test("refused in combat (world/combat.js), with the seconds left", () => {
    const a = newPlayer("Fighter", { at: { x: 700.5, y: 65, z: 700.5 } });
    const b = newPlayer("Hitter", { at: { x: 701.5, y: 65, z: 700.5 } });
    __harness.fireAfter("entityHurt", { hurtEntity: a, damageSource: { damagingEntity: b } });
    __harness.runTicks(1);
    __harness.runCommand(a, "afk");
    __harness.runTicks(1);
    assert.match(lastMsg(a), /You are in combat - you can go AFK in \d+s\./);
    __harness.runTicks(WARMUP);
    assert.ok(near(a, { x: 700.5, z: 700.5 }), "not moved");
});

test("refused during a duel (pvp/duels.js)", async () => {
    __harness.runCommand(boss, "duelarena create afkring");
    __harness.runTicks(1);
    boss.location = { x: 400, y: 65, z: 400 };
    __harness.runCommand(boss, "duelarena pos1 afkring");
    __harness.runTicks(1);
    boss.location = { x: 410, y: 65, z: 400 };
    __harness.runCommand(boss, "duelarena pos2 afkring");
    __harness.runTicks(1);
    boss.location = { x: 190.5, y: 65, z: 190.5 };
    const one = newPlayer("DuelA", { at: { x: 350.5, y: 65, z: 300.5 } });
    const two = newPlayer("DuelB", { at: { x: 352.5, y: 65, z: 300.5 } });
    __uiHarness.pick(two, "§aAccept");
    __harness.runCommand(one, "duel DuelB");
    __harness.runTicks(1);
    await L.flush();
    assert.ok(L.inDuel(one), "sanity: the duel started");
    __harness.runCommand(one, "afk");
    __harness.runTicks(1);
    assert.ok(said(one, /You cannot go AFK during a duel\./), one.messages.join("|"));
    assert.equal(cmd.afkSession(one), undefined);
});

test("refused in a boss arena fight (bosses/gates_session.js)", () => {
    const fighter = newPlayer("Slayer", { at: { x: 900.5, y: 65, z: 900.5 } });
    for (let x = 895; x <= 925; x++) for (let z = 895; z <= 925; z++) L.dim.setBlockType({ x, y: 64, z }, "minecraft:stone");
    const back = { ...boss.location };
    boss.location = { x: 900.5, y: 65, z: 900.5 };
    assert.ok(L.arenas.setArenaPoint("shadow_golem", "spawn", boss).ok);
    boss.location = { x: 910.5, y: 65, z: 910.5 };
    assert.ok(L.arenas.setArenaPoint("shadow_golem", "boss", boss).ok);
    boss.location = back;
    const s = L.sess.startSession(fighter, { gate: { id: "g_afk", boss: "shadow_golem", dim: L.dim.id, x: 0, y: 65, z: 0, rot: 0 }, paid: 0 });
    assert.equal(typeof s, "object", `sanity: the fight started (${s})`);
    assert.equal(cmd.inBossArena(fighter), true);
    __harness.runCommand(fighter, "afk");
    __harness.runTicks(1);
    assert.match(lastMsg(fighter), /You cannot go AFK in a boss arena/);
    L.sess.clearSessions();
    L.arenas.clearArenas();
    assert.equal(cmd.inBossArena(fighter), false);
});

test("the admin picks which AFK zone /afk goes to (AFK Zones > /afk goes to)", async () => {
    for (let x = 248; x <= 258; x++) for (let z = 248; z <= 258; z++) L.dim.setBlockType({ x, y: 64, z }, "minecraft:stone");
    const second = L.afkAdmin.createAfkZone(boss, { dimension: L.dim, min: { x: 250, y: 64, z: 250 }, max: { x: 256, y: 67, z: 256 }, fromWand: false }, "Lounge");
    assert.ok(second.ok, second.error);
    assert.equal(cmd.afkDestination().id, room.id, "the first zone by default");
    await L.drive(async () => {
        __uiHarness.pick(boss, "/afk goes to\n§7pick the AFK zone");
        __uiHarness.respond(boss, { formValues: [1] });
        __uiHarness.respond(boss, { canceled: true });
        await L.afkAdmin.openAfkAdmin(boss, undefined);
    }, "/afk goes to");
    assert.equal(cmd.afkDestination().id, second.zone.id);
    const p = newPlayer("Lounger");
    __harness.runCommand(p, "afk");
    __harness.runTicks(1 + WARMUP);
    assert.ok(near(p, { x: 253.5, z: 253.5 }, 1), `landed in the Lounge (at ${JSON.stringify(p.location)})`);
    cmd.setAfkDestination(room.id);
    put(p, OFF);
});

test("anti-idle: with the nudge switched OFF, a still player in the AFK area is still nudged; one outside is not", () => {
    L.setSetting("antiIdleNudge", false);
    const inside = newPlayer("Napper", { at: IN });
    const outside = newPlayer("Statue", { at: { x: 640.5, y: 65, z: 640.5 } });
    const yIn = inside.getRotation().y;
    const yOut = outside.getRotation().y;
    sec(200);
    assert.equal(Math.abs(inside.getRotation().y - yIn), 0.5, "the AFK player's view was turned (idle-kick guard)");
    assert.deepEqual([inside.location.x, inside.location.z], [IN.x, IN.z], "and never moved out of the area");
    assert.equal(outside.getRotation().y, yOut, "everyone else follows the admin's OFF");
    assert.ok(afkInZone(inside), "still AFK");
    L.setSetting("antiIdleNudge", true);
    put(inside, OFF);
});

function afkInZone(p) {
    return L.afk.afkZoneAt(p) !== undefined;
}

test("the player's AFK Rewards screen has a Go AFK button that does what /afk does", async () => {
    const p = newPlayer("Clicker");
    await L.drive(async () => {
        __uiHarness.pick(p, "Go AFK\n§7same as /afk");
        await L.kothPlayer.openAfkPlayer(p, undefined);
    }, "Go AFK");
    __harness.runTicks(WARMUP);
    assert.ok(near(p, IN, 1));
    sec(1);
    assert.equal(cmd.afkSession(p)?.active, true);
});

test("nothing in koth/ threw or logged a failure", () => {
    const mine = (x) => /koth/i.test(String(x?.stack ?? x));
    assert.deepEqual(__harness.getExceptions().filter(mine).map(String), []);
    assert.deepEqual(__harness.getWarnings().filter((w) => /\[SkyGen\] koth/.test(String(w))), []);
    void world;
});

await run();

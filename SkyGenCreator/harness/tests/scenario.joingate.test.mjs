// Regression: the first-join Server Rules form (social/rules.js) waits for the join cutscene
// (cinema/play.js afterJoinCutscene) instead of opening on top of it, and with no join cutscene it
// still opens in the same tick. Run (from ROOT):
//   node --import ./harness/register.mjs harness/tests/scenario.joingate.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { initStats } = await import("../../BP/scripts/core/stats.js");
await import("../../BP/scripts/hud/index.js");
const rules = await import("../../BP/scripts/social/rules.js");
await import("../../BP/scripts/cinema/index.js");
const data = await import("../../BP/scripts/cinema/data.js");
const play = await import("../../BP/scripts/cinema/play.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
initStats();
getModule("hud").init();
getModule("cinema").init();
rules.rulesData().showOnFirstJoin = true;
rules.saveRules();

async function flush() {
    for (let i = 0; i < 60; i++) await Promise.resolve();
}

const tour = data.createScene("Join Tour", "minecraft:overworld");
tour.points = [
    { pos: { x: 0, y: 80, z: 0 }, rot: { x: 10, y: 0 }, travel: 0, hold: 1 },
    { pos: { x: 20, y: 80, z: 0 }, rot: { x: 0, y: 90 }, travel: 2, hold: 0.5 },
].map(data.normPoint);
data.save();

test("no join cutscene: the rules form opens in the same tick, as before", async () => {
    data.setJoinConfig({ id: tour.id, mode: "off", delay: 0 });
    const p = __harness.addPlayer({ name: "NoScene", op: false, location: { x: 0, y: 70, z: 0 } });
    __uiHarness.respond(p, { selection: 0 }); // "I agree"
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    await flush();
    assert.equal(rules.hasAcceptedRules(p), true, "shown and accepted without any tick passing");
    assert.equal(__uiHarness.hasUnansweredForm(), false);
});

test("join cutscene set: no form during the delay or the cutscene, then the rules form", async () => {
    data.setJoinConfig({ id: tour.id, mode: "every", delay: 2 });
    const p = __harness.addPlayer({ name: "Watcher", op: false, location: { x: 0, y: 70, z: 0 } });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    await flush();
    // Nothing is queued for this player yet: a form shown now would register as unanswered.
    assert.equal(__uiHarness.hasUnansweredForm(), false, "no form during the join delay");
    __harness.runTicks(45);
    await flush();
    assert.equal(play.isWatching(p), true, "the cutscene is playing");
    assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
    assert.equal(rules.hasAcceptedRules(p), false);

    __uiHarness.respond(p, { selection: 0 }); // answer queued for when the form does appear
    const total = Math.ceil(data.sceneDuration(tour) * 20) + 60;
    for (let i = 0; i < total && !rules.hasAcceptedRules(p); i += 10) {
        __harness.runTicks(10);
        await flush();
    }
    assert.equal(play.isWatching(p), false, "the cutscene is over");
    assert.equal(rules.hasAcceptedRules(p), true, "the rules form came right after it");
    assert.equal(__uiHarness.hasUnansweredForm(), false);
    assert.deepEqual(__harness.getExceptions(), []);
});

test("a player who leaves during the wait gets nothing and nothing throws", async () => {
    data.setJoinConfig({ id: tour.id, mode: "every", delay: 2 });
    const p = __harness.addPlayer({ name: "Blink", op: false, location: { x: 0, y: 70, z: 0 } });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.fireBefore("playerLeave", { player: p });
    __harness.removePlayer(p);
    __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    assert.deepEqual(__harness.runTicks(200), []);
    await flush();
    assert.equal(__uiHarness.hasUnansweredForm(), false);
});

await run();

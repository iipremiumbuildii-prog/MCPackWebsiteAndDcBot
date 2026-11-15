// Scenario tests for world/antiidle.js - the view nudge for players standing still. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.antiidle.test.mjs
// What this CANNOT prove: that a real server counts the changed rotation as activity.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";

const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { initAntiIdle, idleSeconds } = await import("../../BP/scripts/world/antiidle.js");

__harness.fireStartup();
__harness.fireWorldLoad();
initAntiIdle();

const SECOND = 20;
const yawOf = (p) => p.getRotation().y;

test("a player who keeps moving is never nudged", () => {
    const p = __harness.addPlayer({ name: "Walker", location: { x: 0, y: 64, z: 0 } });
    const start = yawOf(p);
    for (let i = 0; i < 12; i++) {
        p.teleport({ x: i + 1, y: 64, z: 0 }); // stands in for walking
        __harness.runTicks(30 * SECOND);
    }
    assert.equal(yawOf(p), start, "view untouched while the player is active");
    assert.ok(idleSeconds(p) < 60, "and they are not counted as idle");
});

test("standing still for three minutes turns the view by half a degree, then back", () => {
    const p = __harness.addPlayer({ name: "Afk", location: { x: 50, y: 64, z: 50 } });
    const start = yawOf(p);
    const where = { ...p.location };
    __harness.runTicks(170 * SECOND);
    assert.equal(yawOf(p), start, "nothing before the three minutes are up");
    __harness.runTicks(20 * SECOND);
    assert.equal(Math.abs(yawOf(p) - start), 0.5, "first nudge");
    assert.deepEqual({ ...p.location }, where, "the player is never moved, only turned");
    __harness.runTicks(125 * SECOND);
    assert.equal(yawOf(p), start, "second nudge turns it back, so the view never drifts");
    assert.ok(idleSeconds(p) >= 300, "our own nudges do not reset the idle clock");
});

test("a sleeping player is left alone", () => {
    const p = __harness.addPlayer({ name: "Sleeper", location: { x: 90, y: 64, z: 90 } });
    p.isSleeping = true;
    const start = yawOf(p);
    __harness.runTicks(400 * SECOND);
    assert.equal(yawOf(p), start);
});

test("switching the setting off stops the nudges", () => {
    const p = __harness.addPlayer({ name: "OptOut", location: { x: 130, y: 64, z: 130 } });
    setSetting("antiIdleNudge", false);
    const start = yawOf(p);
    __harness.runTicks(400 * SECOND);
    assert.equal(yawOf(p), start);
    setSetting("antiIdleNudge", true);
});

await run();

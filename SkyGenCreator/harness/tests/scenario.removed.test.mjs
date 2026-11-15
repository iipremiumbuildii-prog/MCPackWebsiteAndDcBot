// Features the owner had REMOVED on 2026-09-22 must stay removed in the real, whole-pack boot
// (main.js, every module): backpacks, graves, launchpads, /feed /repair /smelt /near /back /rtp
// and homes, team homes included ("there are plots, nothing to explore"). Warps, spawn, plots
// (with their own plot home, which moves with the plot), tpa and the Perk Shop stay. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.removed.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { getModules } = await import("../../BP/scripts/core/modules.js");
__harness.fireStartup();
__harness.fireWorldLoad();

const REMOVED = ["backpack", "graves", "launchpad", "feed", "repair", "smelt", "near", "back", "rtp", "home", "sethome", "delhome", "homes"];

test("none of the removed slash commands is registered with the game", () => {
    const names = __harness.listCommands().map((c) => String(c.name).replace(/^sg:/, ""));
    for (const name of REMOVED) assert.ok(!names.includes(name), `/${name} must not be registered`);
    for (const name of ["warp", "spawn", "plot", "tpa", "perks"]) assert.ok(names.includes(name), `/${name} stays`);
});

test("team homes are gone too (a team's base is a portable plot), and custom menus cannot link to homes", async () => {
    const { listCommands } = await import("../../BP/scripts/core/cmd.js");
    const team = listCommands().find((d) => d.name === "team");
    const actions = team.params.find((p) => p.name === "action").values;
    assert.ok(!actions.includes("home") && !actions.includes("sethome"), `/team actions: ${actions}`);
    const { SCREENS } = await import("../../BP/scripts/server/cmenus.js");
    assert.ok(!SCREENS.some((s) => s.id === "homes"));
    const { teamInfoText } = await import("../../BP/scripts/social/teams.js");
    assert.doesNotMatch(teamInfoText({ name: "T", tag: "T", ownerId: "x", members: [] }), /Home/);
});

test("no menu entry for a removed feature, in the player menu or the admin panel", () => {
    const texts = getModules().flatMap((m) => [m.playerMenu ?? [], m.adminMenu ?? []].flat().map((e) => e?.text));
    for (const text of ["Homes", "Backpack", "My Graves", "Graves", "Launchpads", "Perks"]) {
        assert.ok(!texts.includes(text), `no "${text}" entry`);
    }
    assert.ok(texts.includes("Perk Shop"), "the Perk Shop stays");
    assert.ok(texts.includes("Warps"), "warps stay");
    assert.equal(getModules().some((m) => m.id === "perks"), false, "the utility perks module is not loaded");
});

test("the whole pack still boots cleanly without them", () => {
    const p = __harness.addPlayer({ name: "AfterRemoval", location: { x: 0, y: 100, z: 0 } });
    __uiHarness.respond(p, { selection: 0 }); // the first-join Server Rules form: "I agree"
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    assert.deepEqual(__harness.runTicks(200).map(String), []);
});

await run();

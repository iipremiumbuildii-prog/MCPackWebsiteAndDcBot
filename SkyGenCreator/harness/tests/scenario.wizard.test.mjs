// The first-run Setup Wizard, driven end to end through the form mock. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.wizard.test.mjs
// Every screen is answered; an unanswered form fails the test. Each step is checked by asking the
// module that owns the setting what it now holds, not by trusting the wizard's own summary.
// NOT covered: the plot wand's own tap-to-place behaviour (scenario.plots owns that).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { settings, setSetting } = await import("../../BP/scripts/core/settings.js");
const { openWizard, setupDone } = await import("../../BP/scripts/wizard.js");
const { getSpawn } = await import("../../BP/scripts/world/warps.js");
const { getRegion } = await import("../../BP/scripts/world/regions.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();

// The wizard's steps each await a form AND a dynamic import(), and a dynamic import does not
// resolve on the microtask queue alone - it needs the event loop to turn. Draining with setTimeout
// (not just Promise.resolve) is what lets one wizard run finish before the next test starts.
const settle = async () => {
    for (let i = 0; i < 40; i++) {
        __harness.runTicks(1);
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
};
const heldStacks = (p) => {
    const c = p.getComponent("minecraft:inventory").container;
    const out = [];
    for (let i = 0; i < c.size; i++) if (c.getItem(i)) out.push(c.getItem(i));
    return out;
};
const held = (p) => heldStacks(p).map((s) => s.typeId);

test("a fresh world reports that setup has not been done", () => {
    assert.equal(setupDone(), false, "a brand new world must not claim to be set up");
});

test("the whole wizard, every screen answered, every step doing the real thing", async () => {
    const admin = __harness.addPlayer({ name: "Owner", op: true, location: { x: 128, y: 71, z: -64 } });

    ui.respond(admin, { selection: 1 }); // "Ready?" -> yes
    ui.respond(admin, { formValues: ["§bMY§fSERVER", "€", "750"] }); // 1 name / currency / start balance
    ui.respond(admin, { formValues: [1] }); // 2 scoreboard -> action bar
    ui.respond(admin, { selection: 1 }); // 3 set spawn here -> yes
    ui.respond(admin, { formValues: [40, false] }); // 4 protect 40 blocks, PvP off
    ui.respond(admin, { selection: 1 }); // 5 plots -> yes, hand over the Zone Wand
    ui.respond(admin, { formValues: [1, 0] }); // 6 anti-clog always, teleport block night
    ui.respond(admin, { canceled: true }); // the finish screen

    openWizard(admin, undefined);
    await settle();

    assert.equal(ui.takeUnansweredFailure(), null, "every wizard screen must have been answered");
    assert.deepEqual(__harness.getExceptions(), [], `the wizard must not throw: ${__harness.getExceptions()[0]?.stack ?? ""}`);

    // 1. identity
    assert.equal(settings().serverName, "§bMY§fSERVER");
    assert.equal(settings().currency, "€");
    assert.equal(settings().startingBalance, 750);

    // 2. scoreboard - the resource-pack-free mode
    assert.equal(settings().hudEnabled, true);
    assert.equal(settings().hudMode, "actionbar", "picking the action bar must actually switch the HUD");

    // 3. spawn, from where the admin stood - no typed coordinates anywhere
    const spawn = getSpawn();
    assert.ok(spawn, "a spawn must have been recorded");
    assert.deepEqual(spawn.pos, { x: 128, y: 71, z: -64 }, "spawn is where the admin was standing");
    assert.equal(spawn.dim, "minecraft:overworld");

    // 4. a real protected zone through world/zones.js, not a private copy of the idea
    const zone = getRegion("spawn");
    assert.ok(zone, "a zone called \"spawn\" must exist");
    assert.equal(zone.min.x, 88, "40 blocks west of x=128");
    assert.equal(zone.max.x, 168, "40 blocks east");
    assert.equal(zone.flags.build, false, "nobody but staff may build in it");
    assert.equal(zone.flags.explosions, false);
    assert.equal(zone.flags.gens, false);
    assert.equal(zone.flags.pvp, false, "PvP was switched off on the form");
    assert.ok(zone.min.y <= -64 && zone.max.y >= 318, "the zone reaches sky to bedrock");

    // 5. plots are placed from Admin > Plots; the step hands over the Zone Wand for big areas.
    // (There is no Plot Wand and no public-mines step any more - both removed at the owner's request.)
    const items = held(admin);
    assert.ok(items.includes("sg:zone_wand"), `the zone wand should be in the inventory: ${items.join(", ")}`);
    assert.ok(!items.includes("sg:plot_wand"));

    // 6. combat rules
    assert.equal(settings().antiClog, "always");
    assert.equal(settings().combatTeleportBlock, "night");

    // and it records that it finished
    assert.equal(setupDone(), true, "the wizard must record completion so it is not offered again");
});

test("every screen is skippable, and skipping changes nothing", async () => {
    const admin = __harness.addPlayer({ name: "Skipper", op: true, location: { x: 9000, y: 80, z: 9000 } });
    const before = { ...settings() };
    const spawnBefore = JSON.stringify(getSpawn());

    ui.respond(admin, { selection: 1 }); // start
    for (let i = 0; i < 6; i++) ui.respond(admin, { canceled: true }); // close every step
    ui.respond(admin, { canceled: true }); // finish screen

    openWizard(admin, undefined);
    await settle();

    assert.equal(ui.takeUnansweredFailure(), null, "closing a screen must not leave a form hanging");
    assert.deepEqual(__harness.getExceptions(), [], "skipping must not throw");
    assert.equal(settings().serverName, before.serverName, "a skipped screen changes nothing");
    assert.equal(settings().antiClog, before.antiClog);
    assert.equal(JSON.stringify(getSpawn()), spawnBefore, "the spawn must not have moved");
    assert.equal(getRegion("spawn_2"), undefined, "no second zone was created");
    assert.equal(held(admin).length, 0, "a skipped pointer hands over nothing");
});

test("declining the opening question leaves the world untouched and unmarked", async () => {
    setSetting("setupDone", false);
    const admin = __harness.addPlayer({ name: "NotNow", op: true });
    ui.respond(admin, { selection: 0 }); // "Ready?" -> no
    openWizard(admin, undefined);
    await settle();
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.equal(setupDone(), false, "saying no must not mark the world as set up");
    setSetting("setupDone", true);
});

test("a non-admin cannot run the wizard, even through the command", async () => {
    const plain = __harness.addPlayer({ name: "Nobody", op: false });
    const res = __harness.runCommand(plain, "setup");
    __harness.runTicks(1);
    assert.equal(res.status, 1, "the engine's own permission gate should refuse it");

    // ...and calling the export directly (the stale-form route) is refused too.
    openWizard(plain, undefined);
    await settle();
    assert.equal(ui.takeUnansweredFailure(), null, "a refused wizard must not open any form at all");
    assert.ok(plain.messages.some((m) => /not an admin/i.test(m)), `expected a refusal, got ${JSON.stringify(plain.messages)}`);
});

test("the wizard is re-runnable and is offered only once automatically", async () => {
    const { offerWizardOnce } = await import("../../BP/scripts/wizard.js");
    setSetting("setupDone", false);
    setSetting("setupOffered", false);
    const admin = __harness.addPlayer({ name: "FirstIn", op: true });

    let opened = 0;
    assert.equal(offerWizardOnce(admin, () => opened++), true, "the first admin into an unset world gets the offer");
    assert.equal(opened, 1);
    assert.equal(offerWizardOnce(admin, () => opened++), false, "it is not offered a second time");
    assert.equal(opened, 1, "and nothing opens on the second join");
    setSetting("setupDone", true);
});

test("a missing module costs that one step, not the wizard", async () => {
    // world/zones.js is there, so the honest version of this is the wizard's own contract: every
    // cross-module call is a runtime import inside a try, and a step that fails is recorded and
    // walked past. Force one to fail by handing the protect step a dimension with no heightRange.
    const admin = __harness.addPlayer({ name: "Broken", op: true });
    Object.defineProperty(admin, "dimension", {
        get() {
            throw new Error("simulated module failure");
        },
        configurable: true,
    });

    ui.respond(admin, { selection: 1 }); // start
    ui.respond(admin, { canceled: true }); // 1 skip
    ui.respond(admin, { canceled: true }); // 2 skip
    ui.respond(admin, { selection: 1 }); // 3 set spawn -> yes, and this is the one that blows up
    ui.respond(admin, { formValues: [40, false] }); // 4 protect -> also blows up
    ui.respond(admin, { canceled: true }); // 5 skip
    ui.respond(admin, { canceled: true }); // 6 skip
    ui.respond(admin, { canceled: true }); // finish screen must still be reached

    openWizard(admin, undefined);
    await settle();

    assert.equal(ui.takeUnansweredFailure(), null, "the wizard must reach its finish screen even after a step failed");
});

await run();

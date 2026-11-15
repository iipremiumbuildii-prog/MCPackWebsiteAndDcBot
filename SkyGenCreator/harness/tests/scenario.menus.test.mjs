// Walks the admin panel and player menu one level deep, clicking every top-level button once and
// asserting no exception and no unanswered form. Run:
//   node --import ../register.mjs harness/tests/scenario.menus.test.mjs
//
// SCOPE (time-boxed): this walks one level of buttons, not a full breadth-first traversal of every
// screen. Any submenu a button opens is answered with a safety-net {canceled:true} so it does not
// register as an unanswered form and does not hang the walk; it is not itself explored further.
// A real exhaustive walker would recurse using the same __uiHarness.discover() trick used here.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { openPlayerMenu, openAdminPanel } = await import("../../BP/scripts/menus.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();

const admin = __harness.addPlayer({ name: "MenuAdmin", op: true, location: { x: 0, y: 65, z: 0 } });
__harness.fireAfter("playerSpawn", { player: admin, initialSpawn: true });
__harness.runTicks(1);

async function discoverButtons(opener) {
    const discovered = __uiHarness.discover(admin);
    await opener(admin); // the spy cancels it immediately - this resolves right away
    const declared = await discovered;
    return (declared.buttons ?? []).map((b) => b?.text).filter((t) => typeof t === "string");
}

async function walkOneLevel(label, opener) {
    const texts = await discoverButtons(opener);
    assert.ok(texts.length > 0, `${label} should have at least one button`);
    for (const text of texts) {
        if (/Back/.test(text)) continue; // clicking Back just re-opens the parent - nothing to learn
        __uiHarness.clear();
        __harness.clearExceptions();
        __uiHarness.pick(admin, text);
        for (let i = 0; i < 8; i++) __uiHarness.respond(admin, { canceled: true }); // absorb a few levels of submenu this button might open
        await opener(admin);
        const exceptions = __harness.getExceptions();
        assert.deepEqual(exceptions, [], `${label} -> "${text}" threw: ${exceptions[0]?.stack ?? exceptions[0]}`);
        assert.equal(__uiHarness.hasUnansweredForm(), false, `${label} -> "${text}": ${__uiHarness.takeUnansweredFailure()}`);
    }
    return texts;
}

test("walk every top-level player-menu button", async () => {
    const texts = await walkOneLevel("player menu", openPlayerMenu);
    console.log(`  player menu buttons: ${texts.join(", ")}`);
});

test("walk every top-level admin-panel button", async () => {
    const texts = await walkOneLevel("admin panel", openAdminPanel);
    console.log(`  admin panel buttons: ${texts.join(", ")}`);
});

await run();

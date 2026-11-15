// Regression: vanished staff (staff/control.js setVanish) do not show up in other modules' player
// pickers and cannot be found by name for a teleport request. Run (from ROOT):
//   node --import ./harness/register.mjs harness/tests/scenario.vanishlists.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const rules = await import("../../BP/scripts/social/rules.js");
const tpa = await import("../../BP/scripts/social/tpa.js");
const { setVanish } = await import("../../BP/scripts/staff/control.js");

__harness.fireStartup();
__harness.fireWorldLoad();
rules.rulesData().showOnFirstJoin = false;

const asker = __harness.addPlayer({ name: "Asker", op: false, location: { x: 0, y: 70, z: 0 } });
const mod = __harness.addPlayer({ name: "HiddenMod", op: true, location: { x: 5, y: 70, z: 0 } });
const other = __harness.addPlayer({ name: "Visible", op: false, location: { x: 9, y: 70, z: 0 } });

async function pickerButtons() {
    const seen = __uiHarness.discover(asker);
    tpa.openTpaMenu(asker, () => {});
    const form = await seen;
    return (form?.buttons ?? []).map((b) => (typeof b === "string" ? b : b.text));
}

test("a vanished player is left out of the TPA picker and cannot be requested by name", async () => {
    tpa.tpaSettings().enabled = true;
    let names = await pickerButtons();
    assert.ok(names.some((t) => t.includes("HiddenMod")), `listed before vanish: ${names}`);

    setVanish(mod, true);
    names = await pickerButtons();
    assert.ok(!names.some((t) => t.includes("HiddenMod")), `hidden after vanish: ${names}`);
    assert.ok(names.some((t) => t.includes("Visible")), "everyone else is still listed");
    const r = await tpa.sendRequest(asker, "HiddenMod", "to");
    assert.equal(r.ok, false);
    assert.match(r.error, /not online/);

    setVanish(mod, false);
    names = await pickerButtons();
    assert.ok(names.some((t) => t.includes("HiddenMod")), "listed again after unvanish");
    assert.equal(other.isValid, true);
});

await run();

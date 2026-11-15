// Boots the real pack against the mock end-to-end. Run with:
//   node --import ../register.mjs harness/tests/boot.test.mjs
// A module folder with no index.js yet is stubbed by harness/loader.mjs, which prints
// "SKIP <module>" itself - this file just has to not choke on that module being a no-op.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";

const BAD_WARNING = /\[SkyGen\].*(failed|error|could not|exception)/i;

test("main.js imports cleanly while still in early phase (no premature world access)", async () => {
    await import("../../BP/scripts/main.js");
});

test("startup registers every command with no rejection warning", () => {
    __harness.fireStartup();
    const bad = __harness.getWarnings().filter((w) => BAD_WARNING.test(w));
    assert.deepEqual(bad, [], "a command failed to register");
    const names = __harness.listCommands()
        .map((c) => c.name)
        .sort();
    assert.ok(names.length > 0, "expected at least one command to be registered");
    console.log(`  ${names.length} commands registered: ${names.join(", ")}`);
});

test("worldLoad initializes every module with no failure warning", () => {
    __harness.clearWarnings();
    __harness.fireWorldLoad();
    const bad = __harness.getWarnings().filter((w) => BAD_WARNING.test(w));
    assert.deepEqual(bad, [], `module init logged a failure: ${bad.join(" | ")}`);
});

let admin, guest;
test("an operator and a normal player can join without incident", () => {
    admin = __harness.addPlayer({ name: "Admin", op: true, location: { x: 0, y: 65, z: 0 } });
    guest = __harness.addPlayer({ name: "Guest", op: false, location: { x: 5, y: 65, z: 5 } });
    __harness.clearWarnings();
    __harness.fireAfter("playerSpawn", { player: admin, initialSpawn: true });
    __harness.fireAfter("playerSpawn", { player: guest, initialSpawn: true });
    const errs = __harness.getExceptions();
    assert.deepEqual(errs, [], "playerSpawn handlers must not throw");
    const bad = __harness.getWarnings().filter((w) => BAD_WARNING.test(w));
    assert.deepEqual(bad, [], `playerSpawn logged a failure: ${bad.join(" | ")}`);
});

test("600 ticks pass with no exception and no [SkyGen] failure warning", () => {
    __harness.clearWarnings();
    __harness.clearExceptions();
    const errs = __harness.runTicks(600);
    assert.deepEqual(errs, [], "an interval/timeout/job threw during steady-state ticking");
    const bad = __harness.getWarnings().filter((w) => BAD_WARNING.test(w));
    assert.deepEqual(bad, [], `ticking logged a failure: ${bad.join(" | ")}`);
    assert.equal(admin.isValid, true);
    assert.equal(guest.isValid, true);
});

await run();

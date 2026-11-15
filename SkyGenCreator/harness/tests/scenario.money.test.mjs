// /money (eco/balance.js): give / take / set / reset a balance, for players holding the Owner or Admin
// chat rank (rank:Owner / rank:Admin tags) even when they are not operators, and for pack admins.
// Anyone else is refused and never sees it in /commands. Run from ROOT:
//   node harness/runall.mjs scenario.money
// NOT covered: the game's own wording for its selector errors.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { CommandPermissionLevel, __harness } from "../mock/server.js";

await import("../../BP/scripts/main.js");
const { getMoney, setMoney } = await import("../../BP/scripts/core/money.js");
const { canUseMoney } = await import("../../BP/scripts/eco/balance.js");
const { visibleCommands } = await import("../../BP/scripts/menus.js");
const { setSetting, settings } = await import("../../BP/scripts/core/settings.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");

__harness.fireStartup();
__harness.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

function join(name, tags = []) {
    const p = __harness.addPlayer({ name, op: false });
    for (const t of tags) p.addTag(t);
    return p;
}
function cmd(player, text) {
    const res = __harness.runCommand(player, text);
    __harness.runTicks(1);
    return res;
}
const last = (p) => p.messages.at(-1) ?? "";

const owner = join("TheOwner", ["rank:Owner"]);
const rankAdmin = join("RankAdmin", ["rank:admin"]); // any case, as /tag might write it
const packAdmin = join("PackAdmin", [settings().adminTag]);
const mod = join("Moddy", ["rank:Mod"]);
const plain = join("Plain");
const target = join("Target");
__harness.runTicks(5);

test("registered for everyone (so non-operators can run it) - the rank check is the script's", () => {
    const def = __harness.listCommands().find((c) => c.name === "sg:money");
    assert.ok(def, "sg:money is registered, typed as /money");
    assert.equal(def.permissionLevel, CommandPermissionLevel.Any);
});

test("the Owner rank gives, takes, sets and resets a balance without being an operator", () => {
    setMoney(target, 100);
    cmd(owner, "/money give Target 250.50");
    assert.equal(getMoney(target), 350.5);
    assert.match(last(owner), /Target's balance is now \$350\.50/);
    cmd(owner, "/money take Target 50");
    assert.equal(getMoney(target), 300.5);
    cmd(owner, "/money take Target 1k");
    assert.equal(getMoney(target), 0, "taking more than they have leaves 0");
    cmd(owner, "/money set Target 1.5k");
    assert.equal(getMoney(target), 1500);
    cmd(owner, "/money reset Target");
    assert.equal(getMoney(target), settings().startingBalance);
});

test("the Admin rank (tag in any case) and the pack's own admins may use it too", () => {
    setMoney(target, 0);
    cmd(rankAdmin, "/money give Target 10");
    assert.equal(getMoney(target), 10);
    cmd(packAdmin, "/money give Target 5");
    assert.equal(getMoney(target), 15);
});

test("anyone else is refused and nothing changes: no rank, or another rank (Mod)", () => {
    setMoney(target, 42);
    for (const p of [plain, mod]) {
        cmd(p, "/money set Target 999999");
        assert.equal(getMoney(target), 42, `${p.name} must not change a balance`);
        assert.match(last(p), /Only players with the Owner or Admin rank can use \/money/);
    }
    const own = getMoney(plain);
    cmd(plain, "/money give Plain 100");
    assert.equal(getMoney(plain), own, "not even for themselves");
});

test("bad input: a bad amount, a selector that matches several players", () => {
    setMoney(target, 42);
    cmd(owner, "/money give Target lots");
    assert.equal(getMoney(target), 42);
    assert.match(last(owner), /is not a valid amount/);
    const before = getMoney(plain);
    cmd(owner, "/money give @a 100");
    assert.match(last(owner), /Pick one player/);
    assert.equal(getMoney(target), 42, "nobody was paid");
    assert.equal(getMoney(plain), before);
});

test("/commands shows /money only to the players who may use it", () => {
    const has = (p) => visibleCommands(p).some((d) => d.name === "money");
    assert.equal(has(owner), true);
    assert.equal(has(rankAdmin), true);
    assert.equal(has(packAdmin), true);
    assert.equal(has(plain), false);
    assert.equal(has(mod), false);
    assert.equal(canUseMoney(undefined), false);
    // losing the rank takes it away at once
    owner.removeTag("rank:Owner");
    assert.equal(has(owner), false);
    cmd(owner, "/money give Target 1");
    assert.match(last(owner), /Only players with the Owner or Admin rank/);
    owner.addTag("rank:Owner");
});

test("no scheduled callback threw", () => {
    assert.deepEqual(__harness.getExceptions().map(String), []);
});

await run();

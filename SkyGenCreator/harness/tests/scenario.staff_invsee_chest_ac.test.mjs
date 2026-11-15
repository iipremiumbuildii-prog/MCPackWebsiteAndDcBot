// /invsee chest x the anti-cheat's Illegal Items check (anticheat/items_scan.js): the viewer's own
// items are never "illegal" (not even when an admin lists one - the chest removes strays itself, with no
// Taken Items record), and an item staff move through the chest is not confiscated afterwards: a put
// lands on the player's keep list, a take on the admin's. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.staff_invsee_chest_ac.test.mjs
import { addPlayer, assert, fresh, H, M, S, setupAntiCheat } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";
import { drop, ids, pickUp, st, startOpen, stash, ticks } from "./invsee_chest_lib.mjs";

await setupAntiCheat({ also: ["staff"] });
const scan = await import(`${S}anticheat/items_scan.js`);
const items = await import(`${S}anticheat/items.js`);
const list = await import(`${S}anticheat/items_list.js`);
const { keptItems } = await import(`${S}anticheat/items_permit.js`);
const U = ids.UI_ITEMS;

test("viewer items are never Illegal Items - not even when an admin puts one on the list", () => {
    fresh();
    assert.equal(list.addListedId(U.filler, "extra"), "", "the list accepts the id...");
    for (const id of ids.UI_ITEM_IDS) assert.equal(scan.isIllegalId(id), false, `...but ${id} is never illegal`);
    const p = addPlayer("Holder", { exact: true });
    p._container.setItem(0, st(U.close));
    assert.deepEqual(items.scanPlayer(p).removed, [], "the scan leaves it (no Taken Items record to give back)");
    H.fireAfter("playerInventoryItemChange", { player: p, itemStack: p._container.getItem(0), slot: 0 });
    assert.equal(p._container.getItem(0), undefined, "the chest's own strip removes it");
    list.removeListedId(U.filler, "extra");
});

test("items moved through the chest are not confiscated: a put goes on the player's keep list, a take on the admin's", () => {
    fresh();
    M.core.setAcCfg({ ...M.core.GLOBAL_DEFAULTS, exemptAdmins: false }); // the admin is scanned too
    const admin = addPlayer("Boss", { exact: true, admin: true, op: true, location: { x: 10, y: 70, z: 10 } }); // op: the engine's gate on /invsee
    const target = addPlayer("Builder", { exact: true, location: { x: 30, y: 70, z: 30 } });
    const v = startOpen(admin, target);
    assert.ok(v, "the chest opened");

    admin._cursor = st("minecraft:barrier", 4);
    drop(admin, v.vc, 3);
    ticks(1);
    assert.equal(target._container.getItem(3)?.typeId, "minecraft:barrier");
    assert.ok(keptItems(target).has("minecraft:barrier"));
    assert.deepEqual(items.scanPlayer(target).removed, [], "staff gave it on purpose: kept");
    assert.equal(target._container.getItem(3)?.amount, 4);

    target._container.setItem(5, st("minecraft:command_block"));
    ticks(1);
    pickUp(admin, v.vc, 5);
    ticks(1);
    stash(admin);
    assert.ok(keptItems(admin).has("minecraft:command_block"));
    assert.deepEqual(items.scanPlayer(admin).removed, [], "the admin keeps what they took");
    assert.ok(admin._container.__slots.some((s) => s?.typeId === "minecraft:command_block"));

    admin._cursor = st("minecraft:dirt", 2);
    drop(admin, v.vc, 6);
    ticks(1);
    assert.ok(!keptItems(target).has("minecraft:dirt"), "an ordinary item goes on no keep list");
});

test("nothing above threw", () => {
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), []);
});

await run();

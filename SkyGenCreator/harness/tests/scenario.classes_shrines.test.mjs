// Classes, SHRINES fixes (classes/shrines.js): the first-find dust is forge.js dustStack (same lore as
// boss-drop dust, so the two piles stack); explosions leave shrine blocks standing while other blocks
// still go; a class page only calls a zone "<Class>-only" when a keep-out box is set.
// Boots the whole pack. Run from ROOT:
//   node harness/runall.mjs scenario.classes_shrines
// NOT covered: pistons and endermen moving a shrine block (not handled, see the shrines.js header).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness as H } from "../mock/server.js";

await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const shrines = await import(`${S}classes/shrines.js`);
const forge = await import(`${S}classes/forge.js`);
const { dustLore } = await import(`${S}classes/forge_data.js`);
const zones = await import(`${S}classes/zones.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const OW = "minecraft:overworld";
const dim = H.dimension();
const [A, B] = CLASSES.filter((c) => !c.paid);
for (const c of CLASSES) {
    H.knownItemIds.add(`sg:dust_${c.id}`);
    H.setMaxStack(`sg:dust_${c.id}`, 64); // BP/items/class_dust_*.json max_stack_size (the mock assumes 1 for sg:)
}
const plain = (s) => String(s ?? "").replace(/§./g, "");
const inv = (p) => p.getComponent("minecraft:inventory").container;
const dustSlots = (p, id) => Array.from({ length: 36 }, (_, i) => inv(p).getItem(i)).filter((s) => s?.typeId === id);
function clean(label = "") {
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
}

test("first-find dust carries the forge lore and stacks with boss-drop dust", () => {
    const p = H.addPlayer({ name: "Finder", location: { x: 0, y: 65, z: 0 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    const line = shrines.claimFirstFind(p, B);
    assert.match(plain(line), /First find!/);
    const id = `sg:dust_${B.id}`;
    const [gift] = dustSlots(p, id);
    assert.ok(gift, "the dust was given");
    assert.deepEqual(gift.getLore(), dustLore(B), "same lore as forge.js dustStack");
    const had = gift.amount;
    inv(p).addItem(forge.dustStack(B.id, 3)); // what a boss payout hands out
    const piles = dustSlots(p, id);
    assert.equal(piles.length, 1, "one pile, not two");
    assert.equal(piles[0].amount, had + 3);
    clean();
});

test("explosions leave shrine blocks standing; other blocks still go", () => {
    const pos = { x: 60, y: 64, z: 60 };
    const other = { x: 61, y: 64, z: 60 };
    H.setBlock(OW, pos, "minecraft:lodestone");
    H.setBlock(OW, other, "minecraft:stone");
    shrines.placeShrine(OW, pos, A.id, "minecraft:lodestone");
    let list = [dim.getBlock(pos), dim.getBlock(other)];
    let sets = 0;
    H.fireBefore("explosion", {
        dimension: dim,
        getImpactedBlocks: () => list,
        setImpactedBlocks: (b) => {
            sets++;
            list = b;
        },
    });
    assert.deepEqual(list.map((b) => b.x), [61], "the shrine block is kept out of the blast");
    assert.ok(sets >= 1);
    // A blast with no shrine in it is left alone by the shrine handler.
    const far = { x: 90, y: 64, z: 90 };
    H.setBlock(OW, far, "minecraft:stone");
    let list2 = [dim.getBlock(far)];
    H.fireBefore("explosion", { dimension: dim, getImpactedBlocks: () => list2, setImpactedBlocks: (b) => (list2 = b) });
    assert.deepEqual(list2.map((b) => b.x), [90]);
    clean();
});

test("class page: a teleport point alone is not called a members-only area", () => {
    assert.ok(zones.setZoneTeleport(A.id, OW, { x: 505.5, y: 65, z: 505.5 }, { x: 0, y: 0 }).ok);
    const tpOnly = plain(shrines.zoneText(A));
    assert.ok(!tpOnly.includes(`${A.name}-only`), tpOnly);
    assert.match(tpOnly, /Class Zone: a teleport point for members \(no members-only area marked yet\)\./);
    assert.ok(zones.setZoneBox(A.id, OW, { x: 500, y: 60, z: 500 }, { x: 510, y: 70, z: 510 }).ok);
    assert.match(plain(shrines.zoneText(A)), new RegExp(`Class Zone: yes - a ${A.name}-only area; members teleport there from My Class\\.`));
    zones.clearClassZone(A.id);
    assert.match(plain(shrines.zoneText(A)), /not set up on this server yet/);
    clean();
});

await run();

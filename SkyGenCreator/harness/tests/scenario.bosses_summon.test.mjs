// Bosses, where a summoned boss appears (bosses/spot.js) and what the player is told (bosses/summon.js):
// the Hollow Wraith hovers, so a small island, a one-wide walkway or a ledge is enough - a clear 2x2x3 space
// with something under it within HOVER_GROUND blocks - but never the open void; both bosses look right, left
// and behind when the front is blocked; grass, flowers, a slab underfoot or the game's float position
// (64.99999) never block a summon; every refusal says how to fix it; a boss the world removes at once gives
// the item back; and no boss form or prop has a spawn egg (the summon item is the only way to a boss).
// From ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses_summon.test.mjs
// NOT covered: which blocks the real game counts as free (the SOFT list in spot.js is by id), and that the
// real engine removes monster-family bosses on Peaceful (summon.js refuses before spawning either way).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { Difficulty, ItemStack, world, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";
import * as L from "./bosses_new_lib.mjs";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const data = await import(`${S}bosses/data.js`);
const summon = await import(`${S}bosses/summon.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { createRegion, deleteRegion, setFlag } = await import(`${S}world/regions.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const OW = "minecraft:overworld";
const dim = H.dimension(OW);
const WRAITH = "sg:summon_wraith";
const COLOSSUS = "sg:summon_colossus";
H.setMaxStack(WRAITH, 16);
H.setMaxStack(COLOSSUS, 16);

const inv = (p) => p.getComponent("minecraft:inventory").container;
const give = (p, id, amount = 1) => inv(p).setItem(p.selectedSlotIndex, new ItemStack(id, amount));
const hand = (p) => inv(p).getItem(p.selectedSlotIndex);
const count = (p, id) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i)).reduce((n, s) => n + (s?.typeId === id ? s.amount : 0), 0);
const said = (p, re) => p.messages.some((m) => re.test(L.plain(m)));
const bossesNear = (p, type, r = 8) => dim.getEntities({ type, location: p.location, maxDistance: r });
let n = 0;
/** A player in the air at y 65 (feet), facing +z, with nothing around: build what the test needs. */
function caller(y = 65) {
    const p = H.addPlayer({ name: `Sum${++n}`, location: { x: 500000 + 1000 * n + 0.5, y, z: 0.5 } });
    p.messages.length = 0;
    return p;
}
/** `type` over the box x0..x1, z0..z1 (relative to the player's block) at height y. */
function fill(p, x0, x1, z0, z1, y, type = "minecraft:grass_block") {
    const bx = Math.floor(p.location.x);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) H.setBlock(OW, { x: bx + x, y, z }, type);
}
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    assert.deepEqual(H.getWarnings().filter((w) => String(w).includes("bosses")), [], `${label} bosses warnings`);
    ui.clear();
}

// ------------------------------------------------------------------------------------ the Wraith hovers
test("the Wraith on a small 3x3 island: it appears over the island's edge, the item is taken", () => {
    const p = caller();
    fill(p, -1, 1, -1, 1, 64); // the island the player stands on
    give(p, WRAITH);
    assert.equal(summon.trySummon(p, WRAITH), "ok", p.messages.join("|"));
    const [w] = bossesNear(p, "sg:boss_wraith");
    assert.ok(w, "spawned");
    assert.equal(w.location.y, 65, "at the player's level");
    assert.equal(hand(p), undefined, "the item is taken");
    assert.ok(said(p, /Hollow Wraith tears free/), p.messages.join("|"));
    clean();
});

test("the Wraith on a one-wide walkway (where the Colossus has no room) and over ground a few blocks down", () => {
    const p = caller();
    fill(p, 0, 0, -3, 6, 64); // one block wide, along the look direction
    give(p, COLOSSUS);
    assert.equal(summon.trySummon(p, COLOSSUS), "room", "the Colossus walks: 2x2 solid ground");
    H.runTicks(11); // past the one-click dedupe
    give(p, WRAITH);
    assert.equal(summon.trySummon(p, WRAITH), "ok", p.messages.join("|"));
    assert.equal(bossesNear(p, "sg:boss_wraith").length, 1);
    // a player flying over their island: ground HOVER_GROUND blocks under the spot is enough, one more is not
    const q = caller(80);
    fill(q, -3, 3, -3, 6, 80 - summon.HOVER_GROUND);
    assert.ok(summon.spawnSpot(q, 3, 2, "hover"), `ground ${summon.HOVER_GROUND} blocks down`);
    const r = caller(80);
    fill(r, -3, 3, -3, 6, 80 - summon.HOVER_GROUND - 1);
    assert.equal(summon.spawnSpot(r, 3, 2, "hover"), undefined, `ground ${summon.HOVER_GROUND + 1} blocks down is the void`);
    // water counts as something under it
    const s = caller(70);
    fill(s, -3, 3, -3, 6, 67, "minecraft:water");
    assert.ok(summon.spawnSpot(s, 3, 2, "hover"), "over water");
    clean();
});

test("the Wraith never appears over the open void: refused, the item kept, the line says what to do", () => {
    const p = caller(); // nothing anywhere under or around
    give(p, WRAITH);
    assert.equal(summon.trySummon(p, WRAITH), "room");
    assert.equal(hand(p)?.typeId, WRAITH, "a refused use keeps the item");
    assert.equal(bossesNear(p, "sg:boss_wraith").length, 0);
    assert.ok(
        said(p, new RegExp(`No room for the Hollow Wraith: it needs a clear space 2 blocks wide and 3 high.*at most ${summon.HOVER_GROUND} blocks down.*never over the open void.*use the item again`)),
        p.messages.join("|"),
    );
    // boxed in by walls on every side of a 1x1 hole: nowhere is clear
    const q = caller();
    fill(q, -4, 4, -4, 4, 64, "minecraft:stone");
    for (const y of [65, 66, 67]) {
        fill(q, -4, 4, -4, 4, y, "minecraft:stone");
        H.setBlock(OW, { x: Math.floor(q.location.x), y, z: 0 }, "minecraft:air");
    }
    give(q, WRAITH);
    assert.equal(summon.trySummon(q, WRAITH), "room");
    clean();
});

test("the Wraith hovers over a two-high wall all around: up to 2 blocks above the player's level (the Colossus can't)", () => {
    const p = caller();
    fill(p, -4, 4, -4, 6, 64); // wide ground
    for (const y of [65, 66]) {
        fill(p, -4, 4, -4, 6, y, "minecraft:stone"); // walled in at feet and head height...
        H.setBlock(OW, { x: Math.floor(p.location.x), y, z: 0 }, "minecraft:air"); // ...but for the player's own hole
    }
    const spot = summon.spawnSpot(p, 3, 2, "hover");
    assert.deepEqual(spot, { x: p.location.x + 0.5, y: 67, z: 4 }, "3 ahead, on top of the wall");
    assert.equal(summon.spawnSpot(p, 4, 2, "ground"), undefined, "a walker only steps up one block");
    clean();
});

// ------------------------------------------------------------------------------ both: robust spot search
test("grass, flowers and snow in the way never block a summon; neither do a slab underfoot or a float position", () => {
    for (const [item, entity] of [[COLOSSUS, "sg:boss_colossus"], [WRAITH, "sg:boss_wraith"]]) {
        const p = caller();
        fill(p, -4, 4, -4, 6, 64);
        fill(p, -4, 4, 1, 6, 65, "minecraft:short_grass");
        H.setBlock(OW, { x: Math.floor(p.location.x), y: 65, z: 3 }, "minecraft:poppy");
        H.setBlock(OW, { x: Math.floor(p.location.x) + 1, y: 65, z: 4 }, "minecraft:snow_layer");
        give(p, item);
        assert.equal(summon.trySummon(p, item), "ok", `${item} over grass: ${p.messages.join("|")}`);
        const [b] = bossesNear(p, entity);
        assert.deepEqual({ x: b.location.x, y: b.location.y, z: b.location.z }, { x: p.location.x + 0.5, y: 65, z: 4 }, "3 ahead, in the grass");
    }
    // the game reads a player on the ground at 65 as 64.99999: still the level above the ground
    const q = caller(64.99999);
    fill(q, -4, 4, -4, 6, 64);
    assert.deepEqual(summon.spawnSpot(q, 4, 2, true), { x: q.location.x + 0.5, y: 65, z: 4 });
    // standing on a slab (feet at 65.5): the ground boss stands on the slabs, one level up
    const r = caller(65.5);
    fill(r, -4, 4, -4, 6, 64, "minecraft:stone");
    fill(r, -4, 4, -4, 6, 65, "minecraft:smooth_stone_slab");
    assert.deepEqual(summon.spawnSpot(r, 4, 2, true), { x: r.location.x + 0.5, y: 66, z: 4 });
    clean();
});

test("every facing (+x, -x, +z, -z, diagonal): the same distance out, never on the player, never behind a wall", () => {
    const FACES = [["+z", 0, 1], ["-z", 0, -1], ["+x", 1, 0], ["-x", -1, 0], ["-x-z", -0.7071, -0.7071], ["+x-z", 0.7071, -0.7071]];
    const dist = {};
    for (const [label, dx, dz] of FACES) {
        for (const [mode, h] of [["hover", 3], ["ground", 4]]) {
            // open ground: the far spot, the same number of free blocks out whichever way the player faces
            const p = caller();
            p._viewDirection = { x: dx, y: 0, z: dz };
            fill(p, -8, 8, -8, 8, 64);
            const s = summon.spawnSpot(p, h, 2, mode);
            assert.ok(s, `${label} ${mode}: a spot on open ground`);
            const gap = Math.max(Math.abs(s.x - p.location.x), Math.abs(s.z - p.location.z));
            if (dx === 0 || dz === 0) (dist[mode] ??= new Set()).add(gap);
            // a one-thick wall 2 blocks ahead: never on its far side, never over the player
            const q = caller();
            q._viewDirection = { x: dx, y: 0, z: dz };
            fill(q, -8, 8, -8, 8, 64);
            const bx = Math.floor(q.location.x);
            for (let y = 65; y <= 70; y++) H.setBlock(OW, { x: bx + Math.round(dx * 2), y, z: Math.round(dz * 2) }, "minecraft:stone");
            const w = summon.spawnSpot(q, h, 2, mode);
            assert.ok(w, `${label} ${mode}: a spot beside the wall`);
            const cols = [w.x - 1, w.z - 1]; // the 2x2 columns start here
            const onPlayer = q.location.x + 0.3 > cols[0] && q.location.x - 0.3 < cols[0] + 2 && q.location.z + 0.3 > cols[1] && q.location.z - 0.3 < cols[1] + 2;
            assert.ok(!onPlayer, `${label} ${mode}: the spot ${JSON.stringify(w)} covers the player at ${JSON.stringify(q.location)}`);
            const ahead = (w.x - q.location.x) * dx + (w.z - q.location.z) * dz;
            assert.ok(ahead < 2, `${label} ${mode}: ${JSON.stringify(w)} is beyond the wall 2 ahead`);
        }
    }
    assert.deepEqual([...dist.hover], [3.5], "the far spot is 3.5 blocks out in every straight direction");
    assert.deepEqual([...dist.ground], [3.5]);
    // lava is never free space
    const r = caller();
    fill(r, -8, 8, -8, 8, 64);
    fill(r, -8, 8, 1, 8, 65, "minecraft:lava");
    const l = summon.spawnSpot(r, 4, 2, true);
    assert.ok(l && l.z < 1, `not into the lava: ${JSON.stringify(l)}`);
    clean();
});

test("the edge of a small island: the front is the void, so the boss appears beside or behind the player", () => {
    for (const [item, entity] of [[COLOSSUS, "sg:boss_colossus"], [WRAITH, "sg:boss_wraith"]]) {
        const p = caller();
        fill(p, -4, 4, -6, 0, 64); // the island is all behind the player (z <= 0); in front (+z) is the void
        give(p, item);
        assert.equal(summon.trySummon(p, item), "ok", `${item}: ${p.messages.join("|")}`);
        const [b] = bossesNear(p, entity);
        assert.ok(b.location.z <= 1, `${item} over the island, not the void: z ${b.location.z}`);
    }
    clean();
});

// --------------------------------------------------------------------------- refusals say how to fix it
test("every refusal says why and what to do; admins skip the place rules", () => {
    const p = caller();
    fill(p, -6, 6, -6, 8, 64);
    const bx = Math.floor(p.location.x);
    createRegion("sgsum_zone", dim, { x: bx - 10, y: 0, z: -10 }, { x: bx + 10, y: 120, z: 10 });
    setFlag("sgsum_zone", "build", false);
    try {
        give(p, WRAITH);
        assert.equal(summon.trySummon(p, WRAITH), "protected");
        assert.ok(said(p, /where you may build.*Go to your own plot.*use the item again/), p.messages.join("|"));
        const op = H.addPlayer({ name: `SumOp${n}`, location: { x: p.location.x + 2, y: 65, z: 0.5 } });
        op.addTag("sgadmin");
        give(op, WRAITH);
        assert.equal(summon.trySummon(op, WRAITH), "ok", "an admin summons in a protected zone");
        // a boss fighting 2 blocks away: crowded, and the line says how far to go
        H.runTicks(11);
        give(p, COLOSSUS);
        deleteRegion("sgsum_zone");
        assert.equal(summon.trySummon(p, COLOSSUS), "crowded");
        assert.ok(said(p, new RegExp(`fighting within ${summon.LIVE_NEAR} blocks.*move at least ${summon.LIVE_NEAR} blocks away`)), p.messages.join("|"));
    } finally {
        deleteRegion("sgsum_zone");
    }
    // their own boss still alive: the line says where it is
    const q = caller();
    fill(q, -6, 6, -6, 8, 64);
    give(q, WRAITH, 2);
    assert.equal(summon.trySummon(q, WRAITH), "ok");
    H.runTicks(summon.SUMMON_COOLDOWN_TICKS + 1);
    assert.equal(summon.trySummon(q, WRAITH), "waiting");
    assert.ok(said(q, /still alive\. It is at -?\d+, -?\d+, -?\d+\. Defeat it/), q.messages.join("|"));
    clean();
});

test("a boss the world removes the moment it appears gives the item back and starts no cooldown", () => {
    const p = caller();
    fill(p, -4, 4, -4, 6, 64);
    give(p, WRAITH);
    const orig = p.dimension.spawnEntity;
    p.dimension.spawnEntity = (id, loc) => {
        const e = orig.call(p.dimension, id, loc);
        e.remove(); // what the engine does to a monster-family mob it will not keep
        return e;
    };
    try {
        assert.equal(summon.trySummon(p, WRAITH), "ok");
    } finally {
        p.dimension.spawnEntity = orig;
    }
    assert.equal(hand(p), undefined, "taken when it appeared");
    H.runTicks(summon.VANISH_CHECK_TICKS + 1);
    assert.equal(count(p, WRAITH), 1, "given back");
    assert.ok(said(p, /The Hollow Wraith vanished the moment it appeared\..*Your item was given back/), p.messages.join("|"));
    H.runTicks(11);
    inv(p).clearAll();
    give(p, WRAITH);
    assert.equal(summon.trySummon(p, WRAITH), "ok", "no cooldown, no 'last boss' left behind");
    // a boss that is still there two ticks later keeps the item taken
    H.runTicks(summon.VANISH_CHECK_TICKS + 1);
    assert.equal(count(p, WRAITH), 0);
    clean();
});

// --------------------------------------------------------------------------------------- spawn eggs
test("no spawn egg for any boss form or prop: the summon item is the only way to a boss", () => {
    const BP = L.defs("BP/entities", "minecraft:entity");
    const boss = (id) => /^sg:(boss_|hollow_shade$|colossus_|wraith_)/.test(id) || id.startsWith("tnt:") || data.formOf(id) || summon.SEALED_TYPES.has(id);
    const eggs = [...BP].filter(([id, e]) => boss(id) && e.def.description.is_spawnable !== false).map(([id, e]) => `${id} (${e.file})`);
    assert.deepEqual(eggs, [], "is_spawnable must be false");
    // every boss form is still summonable: the summon items (spawnEntity) and admins' /summon need it
    const forms = data.BOSSES.flatMap((b) => [...b.fight, ...b.between, ...b.props, ...b.sealed]);
    for (const id of [...forms, ...Object.values(summon.SUMMONS).map((d) => d.entity)]) {
        assert.ok(BP.get(id), `${id} is defined`);
        assert.equal(BP.get(id).def.description.is_summonable, true, `${id} is summonable`);
    }
    // and the summon items themselves are in the creative inventory
    const items = L.defs("BP/items", "minecraft:item");
    for (const id of Object.keys(summon.SUMMONS)) assert.ok(items.get(id)?.def.description.menu_category, `${id} has a menu category`);
});

await run();

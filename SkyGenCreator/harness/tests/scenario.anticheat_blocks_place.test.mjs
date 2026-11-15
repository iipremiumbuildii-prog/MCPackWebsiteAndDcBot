// scenario.anticheat_blocks_place - the BLOCKS checks, placing / using side (anticheat/blocks.js):
// Fast Place, Scaffold, Block Reach for placing and for using blocks, Ore Alerts (blocks_ores.js) and
// the pure geometry (blocks_geo.js). Breaking: scenario.anticheat_blocks; plots: _plots.
import { addPlayer, alertsTo, assert, block, breakAfter, breakBefore, fresh, H, look, move, noCooldown, placeAfter, S, setBlock, setCfg, ticks, vl, flagsFor, advanceMs, setupAntiCheat } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat({ also: ["gens"] });
const B = await import(`${S}anticheat/blocks.js`);
const O = await import(`${S}anticheat/blocks_ores.js`);
const G = await import(`${S}anticheat/blocks_geo.js`);
const { setGen } = await import(`${S}gens/storage.js`);
const { addMine, deleteMine } = await import(`${S}upkeep/mines_store.js`);
const { flushAll } = await import(`${S}core/db.js`);
const { FAST_PLACE, SCAFFOLD, REACH } = B;
const { ORES } = O;

const DOWN = { x: 0, y: -1, z: 0 };
const EAST = { x: 1, y: 0, z: 0 };
const dim = H.dimension();
const FACE_POINT = {
    Up: { x: 0.5, y: 1, z: 0.5 },
    Down: { x: 0.5, y: 0, z: 0.5 },
    East: { x: 1, y: 0.5, z: 0.5 },
    West: { x: 0, y: 0.5, z: 0.5 },
    South: { x: 0.5, y: 0.5, z: 1 },
    North: { x: 0.5, y: 0.5, z: 0 },
};

function reset() {
    fresh();
    B.resetBlocksState();
    O.resetOreState();
}

/**
 * A placement through world.beforeEvents.playerPlaceBlock: `target` is where the new block goes, on
 * `face` of the block behind it (made stone unless support: false). True = cancelled.
 */
function place(p, target, face = "Up", { typeId = "minecraft:stone", support = true, faceLocation } = {}) {
    const n = G.FACE[face];
    const sup = { x: target.x - n.x, y: target.y - n.y, z: target.z - n.z };
    if (support) setBlock(sup, "minecraft:stone");
    const ev = H.fireBefore("playerPlaceBlock", {
        player: p,
        block: block(target),
        dimension: dim,
        face,
        faceLocation: faceLocation ?? FACE_POINT[face],
        permutationToPlace: { type: { id: typeId }, typeId },
    });
    return ev.cancel === true;
}

/** Block use (chest, door, egg) through the core/events.js interact chain. True = cancelled. */
function use(p, loc, isFirstEvent = true) {
    const b = setBlock(loc, "minecraft:chest");
    return H.fireBefore("playerInteractWithBlock", { player: p, block: b, dimension: dim, blockFace: "West", isFirstEvent }).cancel === true;
}

// Targets on top of a 5x5 floor under a player at 0.5 65 0.5 looking down.
const FLOOR = [];
for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) FLOOR.push({ x, y: 65, z });

/**
 * The player has been building along, one block a tick for `n` ticks, and the last of it was two
 * ticks ago: no idle credit (blocks_rate.js) and nothing left in the 0.1 s burst window. Returns the
 * next FLOOR index.
 */
function warm(p, n = 4, k = 0) {
    for (let i = 0; i < n; i++) {
        assert.equal(place(p, FLOOR[k++ % FLOOR.length]), false, `warm-up ${i}`);
        ticks(1);
    }
    ticks(1);
    return k;
}

// --- Fast Place -----------------------------------------------------------------------------------

test("fast place: one block a tick for 3 s (the honest max) and jittery clicking are silent", () => {
    reset();
    const p = addPlayer("Builder", { view: DOWN });
    const jitter = [1, 2, 0, 1, 1, 2, 0, 1];
    let k = 0;
    for (let t = 0; t < 120; t++) {
        for (let i = 0; i < jitter[t % jitter.length]; i++) assert.equal(place(p, FLOOR[k++ % FLOOR.length]), false, `place ${k}`);
        ticks(1);
    }
    for (const id of [FAST_PLACE, SCAFFOLD, REACH]) assert.equal(vl(p, id), 0, id);
});

test("fast place: building along at 20/s for 3 s, then 40/s - the window passes 44 and the next is cancelled", () => {
    reset();
    const p = addPlayer("Spammer", { view: DOWN });
    let k = 0;
    for (let t = 0; t < 60; t++) {
        assert.equal(place(p, FLOOR[k++ % FLOOR.length]), false, "the honest 20/s first");
        ticks(1);
    }
    let first = -1;
    let n = 0;
    for (let t = 0; t < 40 && first < 0; t++) {
        for (let i = 0; i < 2; i++) {
            n++;
            if (place(p, FLOOR[k++ % FLOOR.length]) && first < 0) first = n;
        }
        ticks(1);
    }
    // the 2 s window holds 39 of the 20/s blocks; at 40/s it grows by one a tick (two in, one out), so
    // the 45th within 2 s is the 10th click
    assert.equal(first, 10, "22/s over 2 s = 44");
    assert.equal(vl(p, FAST_PLACE), 1);
    assert.match(flagsFor(FAST_PLACE, p)[0].d, /\/s over 2 s/);
});

test("fast place: 21/s for 6 s is silent, 24/s is flagged", () => {
    reset();
    const ok = addPlayer("TwentyOne", { view: DOWN });
    let k = 0;
    for (let t = 0; t < 120; t++) {
        for (let i = 0; i < (t % 20 === 0 ? 2 : 1); i++) assert.equal(place(ok, FLOOR[k++ % FLOOR.length]), false);
        ticks(1);
    }
    assert.equal(vl(ok, FAST_PLACE), 0);
    const fast = addPlayer("TwentyFour", { view: DOWN });
    for (let t = 0; t < 120; t++) {
        for (let i = 0; i < (t % 5 === 0 ? 2 : 1); i++) place(fast, FLOOR[k++ % FLOOR.length]);
        ticks(1);
    }
    assert.ok(vl(fast, FAST_PLACE) >= 1);
});

test("fast place: building along, 6 blocks at once pass, the 7th is a burst", () => {
    reset();
    const p = addPlayer("Multi", { view: DOWN });
    warm(p, 4, 10);
    const results = FLOOR.slice(0, 10).map((t) => place(p, t));
    assert.deepEqual(results.slice(0, 6), Array(6).fill(false));
    assert.ok(results.slice(6).every(Boolean));
    assert.equal(vl(p, FAST_PLACE), 1);
    assert.match(flagsFor(FAST_PLACE, p)[0].d, /7 blocks in 0\.1 s/);
});

// --- Block Reach: placing and using ---------------------------------------------------------------

test("reach: placing 7.5 away is fine, 8.5 is cancelled (nearest of the clicked block and the target)", () => {
    reset();
    const p = addPlayer("LongArm", { view: EAST });
    assert.equal(place(p, { x: 8, y: 66, z: 0 }, "West"), false, "target 7.5 away (clicked block 8.5)");
    assert.equal(place(p, { x: 9, y: 66, z: 0 }, "West"), true, "target 8.5, clicked block 9.5");
    assert.equal(vl(p, REACH), 1);
    assert.match(flagsFor(REACH, p)[0].d, /^place 8\.5 > 7\.5 blocks$/);
});

test("reach: using a chest 9.5 away is cancelled; a held button repeats the answer without VL", () => {
    reset();
    const p = addPlayer("FarUse", { view: EAST });
    assert.equal(use(p, { x: 6, y: 66, z: 0 }), false, "5.5 away");
    assert.equal(use(p, { x: 10, y: 66, z: 0 }), true);
    assert.equal(vl(p, REACH), 1);
    ticks(1);
    assert.equal(use(p, { x: 10, y: 66, z: 0 }, false), true, "repeat while held");
    assert.equal(vl(p, REACH), 1, "no new VL for a repeat");
    setCfg(REACH, { interact: false });
    ticks(1);
    assert.equal(use(p, { x: 10, y: 66, z: 0 }), false, "block use not checked when the toggle is off");
    setCfg(REACH, { interact: true, action: "alert" });
    ticks(1);
    assert.equal(use(p, { x: 10, y: 66, z: 0 }), false, "alert: flagged, not cancelled");
    assert.equal(vl(p, REACH), 2);
});

test("reach: on a mount the limit grows by a block", () => {
    reset();
    const p = addPlayer("Rider", { view: EAST });
    p.getComponent = ((orig) => (id) => (id === "minecraft:riding" ? { entityRidingOn: {} } : orig(id)))(p.getComponent);
    assert.equal(place(p, { x: 9, y: 66, z: 0 }, "West"), false, "8.5 < 8.5 + ... (7.5 + 1)");
    assert.equal(place(p, { x: 10, y: 66, z: 0 }, "West"), true, "9.5 > 8.5");
});

test("reach: in a fast boat the slack follows the BOAT's speed (a passenger's own velocity reads 0), capped at 6 + 1", () => {
    reset();
    const p = addPlayer("IceBoat", { view: EAST });
    const boat = { getVelocity: () => ({ x: 2.5, y: 0, z: 0 }) }; // packed ice: 2.5 blocks a tick
    p.getComponent = ((orig) => (id) => (id === "minecraft:riding" ? { entityRidingOn: boat } : orig(id)))(p.getComponent);
    assert.equal(dimReach(p, 14), false, "13.5 = 7.5 + min(6, 2 x 2.5) + 1: exactly the limit");
    assert.equal(dimReach(p, 15), true, "14.5 > 13.5");
    assert.equal(vl(p, REACH), 1);
    boat.getVelocity = () => ({ x: 3.6, y: 0, z: 0 }); // blue ice: the cap (6) + 1
    ticks(1);
    assert.equal(dimReach(p, 15), false, "14.5 = 7.5 + 6 + 1");
    assert.equal(dimReach(p, 16), true, "15.5 > 14.5");
});

// Place a block on the west face of a stone at x - 1 (the target x is `x`): true = cancelled.
function dimReach(p, x) {
    return place(p, { x, y: 66, z: 0 }, "West");
}

// --- Scaffold -------------------------------------------------------------------------------------

test("scaffold: placing against air flags on the 3rd within 3 s; alert never cancels, block does", () => {
    reset();
    const p = addPlayer("AirPlace", { view: DOWN });
    const targets = [{ x: 2, y: 65, z: 0 }, { x: -2, y: 65, z: 0 }, { x: 0, y: 65, z: 2 }, { x: 0, y: 65, z: -2 }];
    assert.equal(place(p, targets[0], "Up", { support: false }), false);
    assert.equal(place(p, targets[1], "Up", { support: false }), false);
    assert.equal(vl(p, SCAFFOLD), 0);
    assert.equal(place(p, targets[2], "Up", { support: false }), false, "alert: placed anyway");
    assert.equal(vl(p, SCAFFOLD), 1);
    assert.match(flagsFor(SCAFFOLD, p)[0].d, /placed against air/);
    setCfg(SCAFFOLD, { action: "block" });
    ticks(1);
    assert.equal(place(p, targets[3], "Up", { support: false }), true, "block: cancelled");
});

test("scaffold: honest bridging at the edge, looking at the side face, is silent for 30 blocks", () => {
    reset();
    const p = addPlayer("Bridger", { view: DOWN });
    for (let i = 0; i < 30; i++) {
        setBlock({ x: i, y: 64, z: 0 }, "minecraft:stone"); // the block they stand on
        move(p, { x: i + 1.15, y: 65, z: 0.5 }, { velocity: { x: 0.1, y: 0, z: 0 } }); // sneaking over the edge
        look(p, { x: -0.15, y: 64.5 - 66.62, z: 0 }); // down at the middle of the side face
        assert.equal(place(p, { x: i + 1, y: 64, z: 0 }, "East"), false, `block ${i}`);
        ticks(4);
    }
    assert.equal(vl(p, SCAFFOLD), 0);
});

// Bedrock's forward placement: looking out over an edge with no face under the crosshair places the
// block against the side of the block underfoot - a click about 94 deg off a level view.
test("scaffold: forward bridging, looking straight ahead or back from the middle of the block, is silent", () => {
    reset();
    const p = addPlayer("Forward", { view: EAST });
    for (let i = 0; i < 20; i++) {
        setBlock({ x: i, y: 64, z: 0 }, "minecraft:stone");
        // standing still: at the edge (level view: 94 deg off) or mid-block (the face 0.5 in front of the eyes:
        // a hidden face by the usual rule; looking back: 103 deg off)
        move(p, { x: i + (i % 2 ? 1.15 : 0.5), y: 65, z: 0.5 });
        look(p, i % 4 === 2 ? { x: -1, y: 0, z: 0 } : { x: 1, y: 0, z: 0 });
        assert.equal(place(p, { x: i + 1, y: 64, z: 0 }, "East"), false, `block ${i}`);
        ticks(3);
    }
    assert.equal(vl(p, SCAFFOLD), 0, "no hidden-face or angle hits on the block underfoot");
});

test("scaffold: bridging while looking up at the sky (over 150 deg off) still flags", () => {
    reset();
    const p = addPlayer("Scaffolder", { view: { x: 0.2, y: 1, z: 0 } });
    for (let i = 0; i < 3; i++) {
        setBlock({ x: i, y: 64, z: 0 }, "minecraft:stone");
        move(p, { x: i + 1.15, y: 65, z: 0.5 }, { velocity: { x: 0.28, y: 0, z: 0 } });
        place(p, { x: i + 1, y: 64, z: 0 }, "East");
        ticks(2);
    }
    assert.equal(vl(p, SCAFFOLD), 1);
    assert.match(flagsFor(SCAFFOLD, p)[0].d, /^1[5-7]\d deg off the view$/);
});

test("scaffold: a side face NOT underfoot is still judged on the usual 90 deg (a block placed behind the player)", () => {
    reset();
    const p = addPlayer("Behind", { view: EAST });
    for (let i = 0; i < 3; i++) {
        const support = { x: -4, y: 66, z: i * 2 };
        setBlock(support, "minecraft:stone");
        place(p, { x: -3, y: 66, z: i * 2 }, "East"); // the side of a block 4 behind, at head height
        ticks(2);
    }
    assert.equal(vl(p, SCAFFOLD), 1);
    assert.match(flagsFor(SCAFFOLD, p)[0].d, /deg off the view/);
});

test("scaffold: a face the eyes are behind (the top of a block above the head) flags", () => {
    reset();
    const p = addPlayer("Hidden", { view: EAST });
    for (let i = 0; i < 3; i++) {
        const target = { x: 3, y: 69, z: i };
        look(p, { x: 3.5 - 0.5, y: 69 - 66.62, z: i + 0.5 - 0.5 }); // aimed right at the click point
        place(p, target, "Up");
    }
    assert.equal(vl(p, SCAFFOLD), 1);
    assert.equal(flagsFor(SCAFFOLD, p)[0].d, "hidden Up face");
});

test("scaffold: touch taps 57 deg off the view, slab tops and replacing grass are honest", () => {
    reset();
    const p = addPlayer("Touch", { view: EAST });
    for (let i = 0; i < 4; i++) {
        assert.equal(place(p, { x: 2, y: 66, z: 3 + i }, "Up"), false); // on a block off to the side
        assert.equal(place(p, { x: 1, y: 65, z: -1 - i }, "Up", { faceLocation: { x: 0.5, y: 0.5, z: 0.5 } }), false); // a bottom slab's top
        const grass = { x: 2, y: 65, z: -3 - i };
        setBlock(grass, "minecraft:short_grass"); // replaced in place: the grass IS the clicked block
        assert.equal(place(p, grass, "South", { support: false }), false, "the face towards the player");
        ticks(2);
    }
    assert.equal(vl(p, SCAFFOLD), 0);
});

test("scaffold: placing on a block with fire on it (the fire cell is replaced, the block below was clicked) is honest", () => {
    reset();
    const p = addPlayer("FireStarter", { location: { x: 0.5, y: 64, z: 0.5 } }); // eyes at 65.62
    for (let i = 0; i < 4; i++) {
        const fire = { x: 3, y: 65, z: i };
        setBlock({ x: 3, y: 64, z: i }, "minecraft:stone");
        setBlock(fire, "minecraft:fire");
        look(p, { x: 3, y: 65 - 65.62, z: i }); // at the top of the stone under the fire
        assert.equal(place(p, fire, "Up", { support: false }), false);
        ticks(2);
    }
    assert.equal(vl(p, SCAFFOLD), 0, "the fire cell's own top (y 66) is above the eyes, the stone's (y 65) is not");
});

test("scaffold: scaffolding lands at the top of its column and is never judged on position", () => {
    reset();
    const p = addPlayer("Scaffolding", { view: EAST });
    for (let i = 0; i < 5; i++) assert.equal(place(p, { x: -3, y: 75 + i, z: 0 }, "Up", { typeId: "minecraft:scaffolding", support: false }), false);
    assert.equal(vl(p, SCAFFOLD) + vl(p, REACH), 0);
});

test("scaffold: each signal has its own toggle", () => {
    reset();
    setCfg(SCAFFOLD, { air: false, face: false, look: false });
    const p = addPlayer("Toggles", { view: EAST });
    for (let i = 0; i < 4; i++) {
        place(p, { x: 3, y: 69, z: i }, "Up", { support: false }); // on air, hidden face
        place(p, { x: -3, y: 66, z: i }, "Up"); // behind the player
        ticks(2);
    }
    assert.equal(vl(p, SCAFFOLD) + vl(p, FAST_PLACE), 0);
    setCfg(SCAFFOLD, { look: true });
    for (let i = 0; i < 3; i++) place(p, { x: -3, y: 66, z: i }, "Up");
    assert.equal(vl(p, SCAFFOLD), 1, "only the angle signal is back on");
});

test("exempt: creative, ac:bypass and admins place freely; exempt(blocks) too", () => {
    reset();
    const players = [
        addPlayer("Creative", { view: DOWN, gameMode: "Creative" }),
        addPlayer("Tagged", { view: DOWN, tags: ["ac:bypass"] }),
        addPlayer("Admin", { view: DOWN, admin: true }),
        addPlayer("Exempt", { view: DOWN }),
    ];
    A.core.exempt(players[3], "blocks", 100);
    for (const p of players) {
        const cancelled = FLOOR.map((t) => place(p, t)).filter(Boolean).length;
        assert.equal(cancelled, 0, p.name);
        assert.equal(place(p, { x: 20, y: 66, z: 0 }, "West"), false, `${p.name} far`);
        for (let i = 0; i < 3; i++) place(p, { x: 4, y: 65, z: i }, "Up", { support: false });
        assert.equal(vl(p, FAST_PLACE) + vl(p, REACH) + vl(p, SCAFFOLD), 0, p.name);
    }
});

// --- Ore Alerts -----------------------------------------------------------------------------------

function mineOre(p, loc, typeId = "minecraft:diamond_ore") {
    const ev = breakBefore(p, loc, typeId);
    dim.setBlockType(loc, "minecraft:air");
    breakAfter(p, loc, typeId);
    return ev.cancel === true;
}

test("ore alerts: the 12th diamond ore within 5 min alerts staff once and nothing is ever cancelled", () => {
    reset();
    noCooldown();
    setCfg(ORES, { decay: 0 }); // 1100+ ticks pass: VL must not decay on the way (the global decay timer)
    const staff = addPlayer("Mod", { admin: true, location: { x: 50.5, y: 65, z: 0.5 } });
    const p = addPlayer("XRay", { view: DOWN });
    for (let i = 0; i < 11; i++) {
        assert.equal(mineOre(p, { x: (i % 3) - 1, y: 64 - Math.floor(i / 3), z: 0 }, i % 2 ? "minecraft:deepslate_diamond_ore" : "minecraft:diamond_ore"), false);
        ticks(100);
    }
    assert.equal(vl(p, ORES), 0, "11 is under the default");
    assert.equal(mineOre(p, { x: 0, y: 60, z: 0 }), false, "never cancelled");
    ticks(2);
    assert.equal(vl(p, ORES), 1);
    assert.match(alertsTo(staff).join("\n"), new RegExp(`${p.name} failed Ore Alerts \\(12 diamond ore in \\d+ min\\)`));
    setCfg(ORES, { action: "block" });
    ticks(1);
    for (let i = 0; i < 11; i++) {
        assert.equal(mineOre(p, { x: 1, y: 62, z: i - 5 }), false, "an admin's block action still never cancels");
        ticks(2);
    }
    assert.equal(vl(p, ORES), 1, "the count starts again after an alert");
});

test("ore alerts: the same ores spread over more than 5 minutes stay silent", () => {
    reset();
    const p = addPlayer("Patient", { view: DOWN });
    for (let i = 0; i < 24; i++) {
        mineOre(p, { x: 0, y: 63, z: 1 }, "minecraft:ancient_debris");
        advanceMs(30000); // one every 30 s: 10 within any 5 minutes
        ticks(1);
    }
    assert.equal(vl(p, ORES), 0);
});

test("ore alerts: diamond gens and ore the player placed are never counted", () => {
    reset();
    const p = addPlayer("GenOwner", { view: DOWN, location: { x: 300.5, y: 65, z: 300.5 } });
    const gen = { x: 300, y: 64, z: 300 };
    setGen(dim, gen, { t: "diamond", o: p.id, n: p.name }); // an older gen standing as the vanilla ore
    for (let i = 0; i < 30; i++) {
        mineOre(p, gen);
        ticks(2);
    }
    const spot = { x: 301, y: 64, z: 301 };
    for (let i = 0; i < 30; i++) {
        placeAfter(p, spot, "minecraft:emerald_ore"); // silk-touched and placed again
        mineOre(p, spot, "minecraft:emerald_ore");
        ticks(2);
    }
    assert.equal(vl(p, ORES), 0);
});

test("ore alerts: an admin's resettable mine full of diamond ore is never counted (same box, same dimension)", () => {
    reset();
    noCooldown();
    const name = `orebox${Math.floor(Math.random() * 1e6)}`;
    addMine({ name, dim: "minecraft:overworld", min: { x: 500, y: 50, z: 500 }, max: { x: 510, y: 60, z: 510 }, pattern: [{ id: "minecraft:diamond_ore", states: {}, weight: 1 }] });
    try {
        const p = addPlayer("MineWorker", { view: DOWN, location: { x: 505.5, y: 61, z: 505.5 } });
        for (let i = 0; i < 30; i++) {
            mineOre(p, { x: 500 + (i % 10), y: 60, z: 500 + Math.floor(i / 10) }, i % 2 ? "minecraft:deepslate_diamond_ore" : "minecraft:diamond_ore");
            ticks(2);
        }
        assert.equal(vl(p, ORES), 0, "30 inside the mine");
        for (let i = 0; i < 12; i++) {
            assert.equal(mineOre(p, { x: 511, y: 59 + (i % 2), z: 503 + Math.floor(i / 2) }), false); // one block outside the box
            ticks(1);
        }
        assert.equal(vl(p, ORES), 1, "12 just outside it");
    } finally {
        deleteMine(name);
    }
});

test("ore alerts: ore a player placed still counts as placed after a restart", () => {
    reset();
    const p = addPlayer("SilkTouch", { view: DOWN, location: { x: 400.5, y: 65, z: 400.5 } });
    const spots = [];
    for (let i = 0; i < 12; i++) spots.push({ x: 398 + (i % 5), y: 64, z: 398 + Math.floor(i / 5) });
    for (const s of spots) placeAfter(p, s, "minecraft:diamond_ore");
    ticks(1);
    flushAll(); // the batched save lands
    O.reloadOreState(); // a script restart: nothing in memory
    for (const s of spots) {
        assert.equal(mineOre(p, s), false);
        ticks(1);
    }
    assert.equal(vl(p, ORES), 0, "the 12 placed before the restart are not counted");
    for (const s of spots) {
        mineOre(p, s); // natural again after the first mining
        ticks(1);
    }
    assert.equal(vl(p, ORES), 1, "the spot is forgotten once mined");
});

test("ore alerts: kind toggles and the check toggle", () => {
    reset();
    setCfg(ORES, { diamond: false, count: 3 });
    const p = addPlayer("Toggled", { view: DOWN });
    const near = (i, z) => ({ x: (i % 3) - 1, y: 63, z: z - 1 });
    for (let i = 0; i < 5; i++) mineOre(p, near(i, 0));
    assert.equal(vl(p, ORES), 0, "diamond not counted");
    for (let i = 0; i < 3; i++) mineOre(p, near(i, 1), "minecraft:emerald_ore");
    assert.equal(vl(p, ORES), 1, "3 emerald with count 3");
    setCfg(ORES, { on: false });
    ticks(2);
    for (let i = 0; i < 6; i++) mineOre(p, near(i, 2), "minecraft:emerald_ore");
    assert.equal(vl(p, ORES), 1);
    const creative = addPlayer("Creative", { view: DOWN, gameMode: "Creative" });
    setCfg(ORES, { on: true });
    for (let i = 0; i < 6; i++) mineOre(creative, near(i, 0), "minecraft:emerald_ore");
    assert.equal(vl(creative, ORES), 0);
});

// --- geometry -------------------------------------------------------------------------------------

test("geometry: distances, angles, hidden faces and click points", () => {
    const eye = { x: 0.5, y: 66.62, z: 0.5 };
    assert.equal(G.distToBlock(eye, { x: 8, y: 66, z: 0 }), 7.5);
    assert.equal(G.distToBlock(eye, { x: 0, y: 66, z: 0 }), 0, "inside");
    assert.ok(Math.abs(G.angleTo(eye, EAST, { x: 5, y: 66.62, z: 5 }) - 45) < 1e-9);
    assert.equal(G.angleToBlock(eye, EAST, { x: 0, y: 66, z: 0 }), 0, "the eye inside the block");
    assert.ok(G.angleToBlock(eye, EAST, { x: -5, y: 66, z: 0 }) > 160);
    // East face of a full block at x 0: the plane is x = 1
    assert.equal(G.faceHidden({ x: 1.1, y: 66, z: 0.5 }, { x: 0, y: 64, z: 0 }, "East", { x: 1, y: 0.5, z: 0.5 }, 0.3), false);
    assert.equal(G.faceHidden({ x: 0.5, y: 66, z: 0.5 }, { x: 0, y: 64, z: 0 }, "East", { x: 1, y: 0.5, z: 0.5 }, 0.3), true);
    // a ladder on the west wall (its east face at 0.1875): a climber inside the cell can click it
    assert.equal(G.faceHidden({ x: 0.3, y: 66, z: 0.5 }, { x: 0, y: 66, z: 0 }, "East", { x: 0.1875, y: 0.5, z: 0.5 }, 0.3), false);
    // a made-up click point cannot drag the plane behind the player
    assert.equal(G.faceHidden({ x: -1, y: 66, z: 0.5 }, { x: 0, y: 66, z: 0 }, "East", { x: 0, y: 0.5, z: 0.5 }, 0.3), true);
    assert.deepEqual(G.relativeClick({ x: 10, y: 64, z: 3 }, { x: 10.5, y: 65, z: 3.5 }), { x: 0.5, y: 1, z: 0.5 }, "absolute accepted");
    assert.deepEqual(G.relativeClick({ x: 10, y: 64, z: 3 }, { x: 0.5, y: 1, z: 0.5 }), { x: 0.5, y: 1, z: 0.5 });
    assert.equal(G.relativeClick({ x: 10, y: 64, z: 3 }, { x: 40, y: 1, z: 0 }), undefined);
    assert.equal(G.relativeClick({ x: 0, y: 0, z: 0 }, undefined), undefined);
    assert.ok(Math.abs(G.clickAngle(eye, DOWN, { x: 0, y: 64, z: 0 }, { x: 0.5, y: 1, z: 0.5 })) < 1e-9);
});

await run();

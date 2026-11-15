// scenario.anticheat_blocks_lag - the BLOCKS checks when time and position are not what they seem
// (anticheat/blocks.js, blocks_rate.js, blocks_track.js): an honest player's connection stalling (the
// client keeps mining or bridging and everything lands in one tick), the server freezing, the wall
// clock stepping back or forward, and warps / setbacks while clicks are still in flight.
// Breaking: scenario.anticheat_blocks; placing, ores: _place; plots: _plots.
import { addPlayer, advanceMs, assert, breakAfter, breakBefore, fresh, H, ItemStack, look, move, S, setBlock, setCfg, ticks, vl, flagsFor, setupAntiCheat } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

await setupAntiCheat({ also: ["gens"] });
const B = await import(`${S}anticheat/blocks.js`);
const O = await import(`${S}anticheat/blocks_ores.js`);
const G = await import(`${S}anticheat/blocks_geo.js`);
const { NUKER, FAST_BREAK, REACH, FAST_PLACE, SCAFFOLD, BREAK_ANGLE } = B;
const ALL = [NUKER, FAST_BREAK, REACH, FAST_PLACE, SCAFFOLD, BREAK_ANGLE];

const DOWN = { x: 0, y: -1, z: 0 };
const EAST = { x: 1, y: 0, z: 0 };
const WEST = { x: -1, y: 0, z: 0 };
const dim = H.dimension();
const pick = () => new ItemStack("minecraft:netherite_pickaxe", 1);
const PAD = [];
for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) PAD.push({ x, y: 64, z });

function reset() {
    fresh();
    B.resetBlocksState();
    O.resetOreState();
}

const dig = (p, loc) => breakBefore(p, loc, "minecraft:stone", pick()).cancel === true;
const total = (p) => ALL.reduce((n, id) => n + vl(p, id), 0);

/** Mine `pattern[t % length]` blocks each tick for `n` ticks; how many were cancelled. */
function mine(p, n, k, pattern = [1]) {
    let cancelled = 0;
    for (let t = 0; t < n; t++) {
        for (let i = 0; i < pattern[t % pattern.length]; i++) if (dig(p, PAD[k.i++ % PAD.length])) cancelled++;
        ticks(1);
    }
    return cancelled;
}

// --- the player's connection stalls -----------------------------------------------------------------

test("client stall mining at 20/s: the 10 or 20 breaks of a 0.5 / 1 s stall land in one tick - nothing cancelled, then or 3 s later", () => {
    for (const stall of [10, 20]) {
        reset();
        const p = addPlayer("Wifi", { view: DOWN });
        const k = { i: 0 };
        let cancelled = mine(p, 70, k);
        ticks(stall - 1); // silence: the client keeps mining one a tick on its own
        for (let i = 0; i < stall; i++) if (dig(p, PAD[k.i++ % PAD.length])) cancelled++;
        ticks(1);
        cancelled += mine(p, 80, k); // the next tick, and on until the flush has left the 3 s window
        assert.equal(cancelled, 0, `${stall} ticks: ${cancelled} cancelled`);
        assert.equal(total(p), 0, `${stall} ticks`);
    }
});

test("client stall: idle credit is capped at a 1 s stall - 40 breaks at once after a long pause are still a nuker", () => {
    reset();
    const p = addPlayer("Burst", { view: DOWN, location: { x: 0.5, y: 65, z: 0.5 } });
    const cells = [];
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) cells.push({ x, y: 64, z });
    const results = cells.slice(0, 40).map((c) => dig(p, c));
    assert.equal(results.filter((c) => !c).length, 28, "8 + 20 pass");
    assert.equal(vl(p, NUKER), 1);
});

/** One bridging click: standing at the edge of block x-1, placing on its east face. True = cancelled. */
function bridge(p, x) {
    setBlock({ x: x - 1, y: 64, z: 0 }, "minecraft:stone"); // placed by the click before (or the start)
    move(p, { x: x + 0.15, y: 65, z: 0.5 });
    look(p, { x: -0.15, y: 64.5 - 66.62, z: 0 }); // down at the middle of the side face
    const ev = H.fireBefore("playerPlaceBlock", {
        player: p,
        block: dim.getBlock({ x, y: 64, z: 0 }),
        dimension: dim,
        face: "East",
        faceLocation: { x: 1, y: 0.5, z: 0.5 },
        permutationToPlace: { type: { id: "minecraft:stone" }, typeId: "minecraft:stone" },
    });
    return ev.cancel === true;
}

test("client stall bridging at ~7/s: the 10 placements of a 1.4 s stall land together - none cancelled (no fall into the void)", () => {
    reset();
    const p = addPlayer("Bridger", { view: DOWN, location: { x: 0.15, y: 65, z: 0.5 } });
    let x = 1;
    let cancelled = 0;
    for (let i = 0; i < 20; i++) {
        if (bridge(p, x++)) cancelled++;
        ticks(3);
    }
    ticks(27); // 1.4 s without a packet; the client bridges on: ten blocks, each on the one before
    for (let i = 0; i < 10; i++) if (bridge(p, x++)) cancelled++;
    for (let i = 0; i < 30; i++) {
        ticks(3);
        if (bridge(p, x++)) cancelled++;
    }
    assert.equal(cancelled, 0);
    assert.equal(vl(p, FAST_PLACE) + vl(p, SCAFFOLD) + vl(p, REACH), 0);
});

test("a refused placement leaves no 'placed against air' hits on the blocks the client then places against it", () => {
    reset();
    setCfg(FAST_PLACE, { burst: 3 });
    setCfg(SCAFFOLD, { face: false, look: false, buffer: 1 }); // any air hit flags at once
    const p = addPlayer("Ghost", { view: DOWN, location: { x: 0.15, y: 65, z: 0.5 } });
    let x = 1;
    for (let i = 0; i < 5; i++) {
        assert.equal(bridge(p, x++), false);
        ticks(1);
    }
    const results = [];
    for (let i = 0; i < 5; i++) results.push(bridge(p, x++)); // 5 in one tick: the 3rd onwards is refused
    assert.deepEqual(results, [false, false, true, true, true]);
    assert.equal(vl(p, FAST_PLACE), 1);
    const ghosts = [x - 3, x - 2, x - 1];
    for (const g of ghosts) dim.setBlockType({ x: g, y: 64, z: 0 }, "minecraft:air"); // refused: air on the server ...
    move(p, { x: 5.5, y: 65, z: 0.5 }); // back on a block that really was placed
    const onTop = (g) =>
        H.fireBefore("playerPlaceBlock", {
            player: p,
            block: dim.getBlock({ x: g, y: 65, z: 0 }),
            dimension: dim,
            face: "Up", // ... but still standing on the client, which places on top of it
            faceLocation: { x: 0.5, y: 1, z: 0.5 },
            permutationToPlace: { type: { id: "minecraft:stone" }, typeId: "minecraft:stone" },
        }).cancel === true;
    for (const g of ghosts) {
        ticks(2);
        assert.equal(onTop(g), false);
    }
    assert.equal(vl(p, SCAFFOLD), 0, "no air hits on the refused blocks");
    ticks(40); // the client has long been corrected: against that air again is a hit
    assert.equal(onTop(ghosts[2]), false, "alert: placed anyway");
    assert.equal(vl(p, SCAFFOLD), 1);
});

// --- the server freezes ---------------------------------------------------------------------------------

test("server freeze of 0.5 / 1 / 2 s while a gen wall is mined at 20/s (jitter): nothing cancelled, then or 3 s later", () => {
    for (const ms of [500, 1000, 2000]) {
        reset();
        const p = addPlayer("Freeze", { view: DOWN });
        const k = { i: 0 };
        let cancelled = mine(p, 80, k, [1, 2, 0, 1]);
        advanceMs(ms); // the server is stuck: the clicks of `ms` queue up
        for (let i = 0; i < ms / 50; i++) if (dig(p, PAD[k.i++ % PAD.length])) cancelled++;
        cancelled += mine(p, 100, k, [1, 2, 0, 1]);
        assert.equal(cancelled, 0, `${ms} ms: ${cancelled} cancelled`);
        assert.equal(total(p), 0, `${ms} ms`);
    }
});

// --- the wall clock steps ------------------------------------------------------------------------------

test("the wall clock stepping back 60 s mid-mining (15/s) cancels nothing and flags nobody", () => {
    reset();
    const p = addPlayer("NtpBack", { view: DOWN });
    const k = { i: 0 };
    let cancelled = mine(p, 100, k, [1, 1, 1, 0]);
    advanceMs(-60000);
    cancelled += mine(p, 400, k, [1, 1, 1, 0]);
    assert.equal(cancelled, 0);
    assert.equal(total(p), 0);
    // and the checks still work on the stepped clock
    const nuke = PAD.map((c) => dig(p, { ...c, y: 63 }));
    assert.ok(nuke.some(Boolean), "a nuker after the step is still caught");
});

test("ore alerts: a backward clock step does not keep old ores in the count", () => {
    reset();
    const p = addPlayer("Steady", { view: DOWN });
    const ore = (i) => {
        const loc = { x: (i % 3) - 1, y: 63, z: (Math.floor(i / 3) % 3) - 1 };
        breakBefore(p, loc, "minecraft:diamond_ore");
        dim.setBlockType(loc, "minecraft:air");
        breakAfter(p, loc, "minecraft:diamond_ore");
    };
    for (let i = 0; i < 6; i++) {
        ore(i);
        advanceMs(30000); // one every 30 s: 10 in any 5 minutes at most (the alert is at 12)
        ticks(1);
    }
    advanceMs(-60000); // the 6 just mined now look 0-30 s in the future
    for (let i = 0; i < 10; i++) {
        ore(i);
        advanceMs(30000);
        ticks(1);
    }
    assert.equal(vl(p, O.ORES), 0);
});

test("the wall clock stepping forward an hour gives at most 100 blocks of room, gone after 10 s", () => {
    reset();
    const p = addPlayer("NtpForward", { view: DOWN });
    const k = { i: 0 };
    mine(p, 20, k);
    advanceMs(3_600_000);
    assert.equal(B.lagAllowance(), 100, "capped at 5 s behind");
    ticks(1);
    assert.ok(B.lagAllowance() <= 100);
    mine(p, 210, k); // 10.5 s of honest mining
    assert.equal(B.lagAllowance(), 0);
    let cancelled = 0;
    for (let t = 0; t < 80; t++) {
        for (let i = 0; i < 2; i++) if (dig(p, PAD[k.i++ % PAD.length])) cancelled++;
        ticks(1);
    }
    assert.ok(cancelled > 20 && vl(p, FAST_BREAK) >= 1, `a 40/s miner is caught again (${cancelled} cancelled)`);
});

// --- teleports while clicks are in flight -----------------------------------------------------------------

test("a warp mid-mining: clicks sent before it are measured from where the player was, for a second", () => {
    reset();
    const p = addPlayer("Warper", { view: EAST });
    ticks(2); // sampled where they stand
    const target = { x: 6, y: 66, z: 0 }; // 5.5 away
    assert.equal(dig(p, target), false);
    move(p, { x: 300.5, y: 80, z: 300.5 }); // /warp ran this tick; the next click was sent before it
    assert.equal(dig(p, target), false, "in flight: measured from the old eyes");
    ticks(10);
    assert.equal(dig(p, target), false, "still within the second");
    ticks(15);
    assert.equal(dig(p, target), true, "a second later it really is out of reach");
    assert.equal(vl(p, REACH), 1);
});

test("a movement setback 3 blocks back: the clicks still in flight pass", () => {
    reset();
    const p = addPlayer("SetBack", { view: EAST, location: { x: 10.5, y: 65, z: 0.5 } });
    ticks(2);
    const target = { x: 17, y: 66, z: 0 }; // 6.5 away
    assert.equal(dig(p, target), false);
    ticks(1);
    move(p, { x: 7.5, y: 65, z: 0.5 }); // set back: 9.5 from here
    ticks(1);
    assert.equal(dig(p, target), false, "measured from before the setback");
    assert.equal(vl(p, REACH), 0);
});

test("the aim checks pause for a second after a teleport (the view may have been turned), then count again", () => {
    reset();
    const p = addPlayer("Turned", { view: EAST });
    ticks(2);
    move(p, { x: 50.5, y: 65, z: 0.5 });
    look(p, WEST); // the warp faces them west; clicks in flight were aimed east
    ticks(1);
    for (let i = 0; i < 3; i++) dig(p, { x: 54, y: 66, z: i - 1 }); // behind the new view
    assert.equal(vl(p, BREAK_ANGLE), 0);
    ticks(25);
    for (let i = 0; i < 3; i++) dig(p, { x: 54, y: 65, z: i - 1 });
    assert.equal(vl(p, BREAK_ANGLE), 1, "a second later they count");
});

test("steady fast flight (2.5 blocks a tick) is no teleport: reach is measured from where the player is", () => {
    reset();
    const p = addPlayer("Elytra", { view: EAST, location: { x: 0.5, y: 100, z: 0.5 } });
    ticks(1);
    for (let t = 1; t <= 25; t++) {
        move(p, { x: 0.5 + 2.5 * t, y: 100, z: 0.5 }, { velocity: { x: 2.5, y: 0, z: 0 } });
        ticks(1);
    }
    // eyes at x 63; slack 3 (two ticks at 2.5, capped): limit 10.5
    assert.equal(dig(p, { x: 73, y: 101, z: 0 }), false, "10 ahead");
    assert.equal(dig(p, { x: 51, y: 101, z: 0 }), true, "11 behind: passed 5 ticks ago, out of reach now");
});

// --- geometry used above --------------------------------------------------------------------------------

test("geometry: the bridging click is on the side face the eyes look down at", () => {
    const eye = { x: 1.15, y: 66.62, z: 0.5 };
    assert.equal(G.faceHidden(eye, { x: 0, y: 64, z: 0 }, "East", { x: 1, y: 0.5, z: 0.5 }, 0.3), false);
    assert.ok(G.clickAngle(eye, { x: -0.15, y: -2.12, z: 0 }, { x: 0, y: 64, z: 0 }, { x: 1, y: 0.5, z: 0.5 }) < 1);
});

await run();

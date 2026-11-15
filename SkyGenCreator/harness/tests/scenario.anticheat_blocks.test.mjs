// scenario.anticheat_blocks - the BLOCKS checks, breaking side (anticheat/blocks.js): Nuker, Fast
// Break, Block Reach (break), Break Angle; honest gen mining through the real gens/ chain, WorldEdit
// wand clicks, exemptions, off / alert / block. Placing, block use, Scaffold, Ore Alerts and plots
// building: scenario.anticheat_blocks_place / _plots.
// Not covered: the check screens themselves (core renders every check's settings - core's tests).
import { addPlayer, advanceMs, alertsTo, assert, block, breakAfter, breakBefore, fresh, H, ItemStack, look, M, move, noCooldown, S, setBlock, setCfg, ticks, vl, flagsFor, setupAntiCheat } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat({ also: ["gens", "we"] });
const B = await import(`${S}anticheat/blocks.js`);
const { setGen } = await import(`${S}gens/storage.js`);
const { getGenType, placedBlockOf } = await import(`${S}gens/registry.js`);
const { brokeRecently } = await import(`${S}gens/mine.js`);
const { posKey } = await import(`${S}core/util.js`);
const { NUKER, FAST_BREAK, REACH, BREAK_ANGLE } = B;
const ALL = [NUKER, FAST_BREAK, REACH, BREAK_ANGLE];

const DOWN = { x: 0, y: -1, z: 0 };
const EAST = { x: 1, y: 0, z: 0 };
const dim = H.dimension();
const pick = () => new ItemStack("minecraft:netherite_pickaxe", 1);

// A 5x5 pad under a player standing at 0.5 65 0.5 (all within reach and in view when looking down).
const PAD = [];
for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) PAD.push({ x, y: 64, z });

function reset() {
    fresh();
    B.resetBlocksState();
}

/** One break attempt through the real chain: true = cancelled. */
function dig(p, loc, typeId = "minecraft:stone", item = pick()) {
    return breakBefore(p, loc, typeId, item).cancel === true;
}

const total = (p) => ALL.reduce((n, id) => n + vl(p, id), 0);

/**
 * The player has been mining along, one block a tick (pad shifted by dx), and the last of it was two
 * ticks ago: no idle credit (blocks_rate.js) and nothing left in the 0.1 s burst window. A burst
 * after a pause of a second or more could be a lag spike's flush and gets up to 20 blocks more.
 */
function warm(p, dx = 0, dz = 0) {
    for (let i = 0; i < 4; i++) {
        const c = PAD[12 + i];
        assert.equal(dig(p, { x: c.x + dx, y: c.y, z: c.z + dz }), false, "warm-up break");
        ticks(1);
    }
    ticks(1);
}

// --- Nuker ----------------------------------------------------------------------------------------

test("nuker: mining along, 8 blocks in one tick pass, the rest of that burst is cancelled - one flag, not 17", () => {
    reset();
    const p = addPlayer("Nuke", { view: DOWN });
    warm(p);
    const cancelled = PAD.map((loc) => dig(p, loc));
    assert.deepEqual(cancelled.slice(0, 8), Array(8).fill(false), "the default allows 8 within two ticks");
    assert.ok(cancelled.slice(8).every(Boolean), "every block past the 8th is cancelled");
    assert.equal(vl(p, NUKER), 1, "one offence per tick");
    assert.equal(vl(p, FAST_BREAK), 0, "25 blocks is not a sustained rate");
    assert.equal(flagsFor(NUKER, p).length, 1);
    ticks(2); // the burst window (0.1 s) is over
    assert.equal(dig(p, PAD[0]), false, "mining carries on normally afterwards");
});

test("nuker: an honest instant miner (1 a tick, jitter up to 2) never trips anything", () => {
    reset();
    const p = addPlayer("Honest", { view: DOWN });
    const jitter = [1, 2, 0, 1, 1, 2, 0, 1]; // 1 per tick on average, 3 at most in two ticks
    let k = 0;
    for (let t = 0; t < 200; t++) {
        for (let i = 0; i < jitter[t % jitter.length]; i++) assert.equal(dig(p, PAD[k++ % PAD.length]), false, `break ${k}`);
        ticks(1);
    }
    assert.equal(total(p), 0);
    assert.equal(flagsFor(NUKER).length + flagsFor(FAST_BREAK).length, 0);
});

test("nuker: just under the burst limit is silent, one over is flagged", () => {
    reset();
    const p = addPlayer("Edge", { view: DOWN });
    warm(p);
    for (let i = 0; i < 4; i++) assert.equal(dig(p, PAD[i]), false);
    ticks(1);
    for (let i = 4; i < 8; i++) assert.equal(dig(p, PAD[i]), false); // 8 within two ticks: the limit
    assert.equal(vl(p, NUKER), 0);
    assert.equal(dig(p, PAD[8]), true, "the 9th within two ticks");
    assert.equal(vl(p, NUKER), 1);
});

test("nuker: a server freeze lets queued blocks land together without a flag", () => {
    reset();
    const p = addPlayer("Laggy", { view: DOWN });
    ticks(1);
    advanceMs(1000); // the server was stuck for a second: 20 client ticks of clicks arrive at once
    for (let i = 0; i < 20; i++) assert.equal(dig(p, PAD[i]), false, `queued break ${i + 1}`);
    assert.equal(vl(p, NUKER), 0);
    assert.ok(B.lagAllowance() >= 18, `allowance ${B.lagAllowance()}`);
    for (let i = 0; i < 80; i++) {
        dig(p, PAD[i % PAD.length]); // the server has caught up and the allowance fades; mining goes on
        ticks(1);
    }
    assert.equal(B.lagAllowance(), 0);
    assert.equal(vl(p, NUKER) + vl(p, FAST_BREAK), 0);
    const burst = PAD.map((loc) => dig(p, loc));
    assert.ok(burst.some(Boolean), "the same burst with no lag behind it is a nuker");
    assert.equal(vl(p, NUKER), 1);
});

// --- Fast Break -----------------------------------------------------------------------------------

test("fast break: from 20/s, two blocks every tick (40/s) is flagged within 8 ticks and the excess cancelled", () => {
    reset();
    const p = addPlayer("Speedy", { view: DOWN });
    let k = 0;
    for (let t = 0; t < 70; t++) {
        assert.equal(dig(p, PAD[k++ % PAD.length]), false, "the honest 20/s first");
        ticks(1);
    }
    // 3 s of 1 a tick fill the window to 60: +1 a tick at 40/s, so the 67th within 3 s is at most 7 ticks away
    let cancelled = 0;
    let firstCancel = -1;
    for (let t = 0; t < 80; t++) {
        for (let i = 0; i < 2; i++) {
            if (dig(p, PAD[k++ % PAD.length])) {
                cancelled++;
                if (firstCancel < 0) firstCancel = t;
            }
        }
        ticks(1);
    }
    assert.ok(firstCancel >= 4 && firstCancel <= 7, `first cancel at tick ${firstCancel}`);
    assert.ok(cancelled > 30, `${cancelled} cancelled`);
    assert.ok(vl(p, FAST_BREAK) >= 2, `VL ${vl(p, FAST_BREAK)}`);
    assert.match(flagsFor(FAST_BREAK, p)[0].d, /\/s over 3 s/);
    assert.equal(vl(p, NUKER), 0, "2 per tick is not a burst");
});

test("fast break: after a pause (a possible lag spike) the first 3 s get up to 20 blocks more - 40/s is still caught", () => {
    reset();
    const p = addPlayer("Rested", { view: DOWN });
    let k = 0;
    let firstCancel = -1;
    for (let t = 0; t < 60 && firstCancel < 0; t++) {
        for (let i = 0; i < 2; i++) if (dig(p, PAD[k++ % PAD.length]) && firstCancel < 0) firstCancel = k;
        ticks(1);
    }
    assert.equal(firstCancel, 87, "66 + 20 pass, the 87th does not");
});

test("fast break: 21 blocks/s for 6 s is silent; 24/s is flagged", () => {
    reset();
    const slow = addPlayer("TwentyOne", { view: DOWN });
    let k = 0;
    for (let t = 0; t < 120; t++) {
        const n = t % 20 === 0 ? 2 : 1;
        for (let i = 0; i < n; i++) assert.equal(dig(slow, PAD[k++ % PAD.length]), false);
        ticks(1);
    }
    assert.equal(vl(slow, FAST_BREAK), 0);

    const fast = addPlayer("TwentyFour", { view: DOWN, location: { x: 20.5, y: 65, z: 0.5 } });
    const pad2 = PAD.map((l) => ({ ...l, x: l.x + 20 }));
    for (let t = 0; t < 120; t++) {
        const n = t % 5 === 0 ? 2 : 1;
        for (let i = 0; i < n; i++) dig(fast, pad2[k++ % pad2.length]);
        ticks(1);
    }
    assert.ok(vl(fast, FAST_BREAK) >= 1);
});

test("fast break: the slider moves the cap (bps 10 flags an honest-looking 15/s)", () => {
    reset();
    setCfg(FAST_BREAK, { bps: 10 });
    const p = addPlayer("Capped", { view: DOWN });
    let k = 0;
    for (let t = 0; t < 80; t++) {
        if (t % 4 !== 0) dig(p, PAD[k++ % PAD.length]);
        ticks(1);
    }
    assert.ok(vl(p, FAST_BREAK) >= 1);
});

// --- gens: the real chain -------------------------------------------------------------------------

function genFarm(owner, origin) {
    const genBlock = placedBlockOf(getGenType("cobblestone"));
    const gens = [];
    for (let x = -1; x <= 1; x++) {
        for (let z = -1; z <= 1; z++) {
            const pos = { x: origin.x + x, y: origin.y, z: origin.z + z };
            setGen(dim, pos, { t: "cobblestone", o: owner.id, n: owner.name });
            setBlock(pos, genBlock);
            gens.push(pos);
        }
    }
    return { gens, genBlock };
}

test("gens: mining your own gens as fast as the game allows (1-tick regrow) never trips a check", () => {
    reset();
    const owner = addPlayer("GenMiner", { view: DOWN, location: { x: 100.5, y: 65, z: 100.5 } });
    const { gens, genBlock } = genFarm(owner, { x: 100, y: 64, z: 100 });
    const jitter = [1, 2, 0, 1];
    let mined = 0;
    let k = 0;
    for (let t = 0; t < 200; t++) {
        for (let i = 0; i < jitter[t % jitter.length]; i++) {
            const pos = gens[k++ % gens.length]; // 9 gens, at most 2 a tick: each has regrown again
            assert.equal(block(pos).typeId, genBlock, `gen regrown at tick ${t}`);
            const item = pick();
            const ev = H.fireBefore("playerBreakBlock", { player: owner, block: block(pos), dimension: dim, itemStack: item });
            assert.equal(ev.cancel, false, `gen break at tick ${t}`);
            dim.setBlockType(pos, "minecraft:air"); // vanilla removes the block
            breakAfter(owner, pos, genBlock, item);
            mined++;
        }
        ticks(1);
    }
    assert.ok(mined >= 190, `mined ${mined}`);
    assert.equal(total(owner), 0, JSON.stringify(A.core.vlOf(owner)));
    assert.ok(gens.every((g) => block(g).typeId === genBlock), "every gen regrew");
});

test("gens: a nuker on a gen farm is stopped BEFORE gens handles the break", () => {
    reset();
    const owner = addPlayer("GenNuker", { view: DOWN, location: { x: 200.5, y: 65, z: 200.5 } });
    const { gens, genBlock } = genFarm(owner, { x: 200, y: 64, z: 200 });
    const more = genFarm(owner, { x: 203, y: 64, z: 200 }).gens.slice(0, 3);
    warm(owner, 200, 200); // mining along nearby, then the nuker is switched on
    const all = [...gens, ...more]; // 12 gens in one tick
    const results = all.map((pos) => H.fireBefore("playerBreakBlock", { player: owner, block: block(pos), dimension: dim, itemStack: pick() }).cancel);
    assert.equal(results.filter(Boolean).length, 4, "8 pass, 4 cancelled");
    assert.equal(vl(owner, NUKER), 1);
    assert.equal(brokeRecently(owner.id, posKey(dim, all[7])), true, "gens saw the 8th break");
    assert.equal(brokeRecently(owner.id, posKey(dim, all[11])), false, "the cancelled break never reached gens");
    assert.equal(block(all[11]).typeId, genBlock);
});

// --- WorldEdit ------------------------------------------------------------------------------------

test("WorldEdit: wand clicks are claimed before the anti-cheat and never counted", () => {
    reset();
    const b = addPlayer("Builder", { view: DOWN, tags: ["sgbuilder"] });
    const wand = new ItemStack("sg:wand", 1);
    for (const loc of PAD) assert.equal(dig(b, loc, "minecraft:stone", wand), true, "the wand cancels its own clicks");
    assert.equal(total(b), 0);
    for (let i = 0; i < 8; i++) assert.equal(dig(b, PAD[i]), false, "the wand clicks are not in the burst count");
    ticks(2);
});

// --- Block Reach (breaking) -----------------------------------------------------------------------

test("reach: breaking 6.5 blocks away is fine, 8.5 is cancelled; a fast-moving player gets slack", () => {
    reset();
    const p = addPlayer("Reacher", { view: EAST });
    assert.equal(dig(p, { x: 7, y: 66, z: 0 }), false, "6.5 to the nearest edge");
    assert.equal(dig(p, { x: 8, y: 66, z: 0 }), false, "7.5: exactly the limit");
    assert.equal(dig(p, { x: 9, y: 66, z: 0 }), true, "8.5");
    assert.equal(vl(p, REACH), 1);
    ticks(1);
    move(p, p.location, { velocity: { x: 0.6, y: 0, z: 0 } }); // +1.2 slack
    assert.equal(dig(p, { x: 9, y: 66, z: 0 }), false, "moving: 8.5 < 8.7");
    assert.equal(dig(p, { x: 10, y: 66, z: 0 }), true, "moving: 9.5 > 8.7");
});

test("reach: a player the pack just launched (exempt move) gets 3 blocks more reach, not a free pass", () => {
    reset();
    const p = addPlayer("Launched", { view: EAST });
    A.core.exempt(p, "move", 40);
    assert.equal(dig(p, { x: 11, y: 66, z: 0 }), false, "10.5 = 7.5 + 3");
    assert.equal(dig(p, { x: 12, y: 66, z: 0 }), true, "11.5: a knockback or wind charge is no reach bypass");
    assert.equal(vl(p, REACH), 1);
    assert.match(flagsFor(REACH, p)[0].d, /^break 11\.5 > 10\.5 blocks$/);
    ticks(41);
    assert.equal(dig(p, { x: 10, y: 66, z: 0 }), true, "9.5 after the exemption");
});

// --- Break Angle ----------------------------------------------------------------------------------

test("break angle: blocks behind the player flag on the 3rd within 3 s (alert: never cancelled)", () => {
    reset();
    const p = addPlayer("Behind", { view: EAST });
    const behind = [{ x: -4, y: 66, z: 0 }, { x: -4, y: 65, z: 1 }, { x: -4, y: 66, z: -1 }];
    assert.equal(dig(p, behind[0]), false);
    assert.equal(dig(p, behind[1]), false);
    assert.equal(vl(p, BREAK_ANGLE), 0, "two hits are not enough");
    assert.equal(dig(p, behind[2]), false, "alert by default: the break goes ahead");
    assert.equal(vl(p, BREAK_ANGLE), 1);
});

test("break angle: in front, at the edge of a touch screen (60 deg) and right beside the head never count", () => {
    reset();
    const p = addPlayer("Front", { view: EAST });
    for (let i = 0; i < 6; i++) {
        dig(p, { x: 4, y: 66, z: 0 }); // straight ahead
        dig(p, { x: 3, y: 66, z: 5 }); // ~59 deg to the side
        dig(p, { x: -1, y: 66, z: 0 }); // behind, but touching the head: any angle on screen
        ticks(5);
    }
    assert.equal(vl(p, BREAK_ANGLE), 0);
    look(p, { x: -1, y: 0, z: 0 }); // turned round: the same blocks behind are now in front
    for (let i = 0; i < 4; i++) dig(p, { x: -4, y: 66, z: i - 2 });
    assert.equal(vl(p, BREAK_ANGLE), 0);
});

test("break angle: two hits, then a pause longer than 3 s, then two more is still silent", () => {
    reset();
    const p = addPlayer("Spread", { view: EAST });
    dig(p, { x: -4, y: 66, z: 0 });
    dig(p, { x: -4, y: 66, z: 1 });
    ticks(61);
    dig(p, { x: -4, y: 66, z: 0 });
    dig(p, { x: -4, y: 66, z: 1 });
    assert.equal(vl(p, BREAK_ANGLE), 0);
});

// --- exemptions -----------------------------------------------------------------------------------

function nukes(p) {
    return PAD.map((loc) => dig(p, loc)).filter(Boolean).length;
}

test("exempt: creative, ac:bypass, admins (exempt admins on) and exempt(blocks) are never checked", () => {
    reset();
    const creative = addPlayer("Creative", { view: DOWN, gameMode: "Creative" });
    const tagged = addPlayer("Tagged", { view: DOWN, tags: ["ac:bypass"], location: { x: 10.5, y: 65, z: 0.5 } });
    const admin = addPlayer("Admin", { view: DOWN, admin: true, location: { x: 20.5, y: 65, z: 0.5 } });
    const exempted = addPlayer("Exempted", { view: DOWN, location: { x: 30.5, y: 65, z: 0.5 } });
    A.core.exempt(exempted, "blocks", 100);
    assert.equal(nukes(creative), 0);
    const shift = (p, dx) => PAD.map((l) => dig(p, { ...l, x: l.x + dx })).filter(Boolean).length;
    assert.equal(shift(tagged, 10), 0);
    assert.equal(shift(admin, 20), 0);
    assert.equal(shift(exempted, 30), 0);
    for (const p of [creative, tagged, admin, exempted]) assert.equal(total(p), 0, p.name);
    ticks(101);
    warm(exempted, 30);
    assert.ok(PAD.map((l) => dig(exempted, { ...l, x: l.x + 30 })).some(Boolean), "the blocks exemption ran out");
});

test("exempt: an admin in Test me, and any admin with Exempt admins off, IS checked", () => {
    reset();
    const tester = addPlayer("Tester", { view: DOWN, admin: true });
    A.core.setTesterMode(tester, true);
    warm(tester);
    assert.ok(nukes(tester) > 0);
    assert.equal(vl(tester, NUKER), 1);
    A.core.setTesterMode(tester, false);
    ticks(2);
    const admin = addPlayer("Admin2", { view: DOWN, admin: true, location: { x: 40.5, y: 65, z: 0.5 } });
    A.core.setAcCfg({ exemptAdmins: false });
    warm(admin, 40);
    assert.ok(PAD.map((l) => dig(admin, { ...l, x: l.x + 40 })).some(Boolean));
});

test("exempt: the anti-cheat switched off globally checks nobody", () => {
    reset();
    A.core.setAcCfg({ enabled: false });
    const p = addPlayer("Free", { view: DOWN });
    assert.equal(nukes(p), 0);
    assert.equal(total(p), 0);
});

// --- off / alert / block --------------------------------------------------------------------------

// A clear cheat for each check: [how many events were cancelled, the player].
const CHEATS = {
    [NUKER]: (p) => {
        warm(p);
        return PAD.map((loc) => dig(p, loc)).filter(Boolean).length;
    },
    [FAST_BREAK]: (p) => {
        let n = 0;
        for (let t = 0; t < 50; t++) {
            for (let i = 0; i < 3; i++) n += dig(p, PAD[(t * 3 + i) % PAD.length]) ? 1 : 0;
            ticks(1);
        }
        return n;
    },
    [REACH]: (p) => [9, 10, 11].map((x) => dig(p, { x, y: 66, z: 0 })).filter(Boolean).length,
    [BREAK_ANGLE]: (p) => [0, 1, 2, 3].map((z) => dig(p, { x: -5, y: 66, z })).filter(Boolean).length,
};
const VIEW = { [NUKER]: DOWN, [FAST_BREAK]: DOWN, [REACH]: EAST, [BREAK_ANGLE]: EAST };

for (const id of ALL) {
    test(`modes: ${id} - off does nothing, alert flags without cancelling, block flags and cancels`, () => {
        reset();
        if (id === FAST_BREAK) setCfg(NUKER, { on: false });
        setCfg(id, { on: false });
        const off = addPlayer("Off", { view: VIEW[id] });
        assert.equal(CHEATS[id](off), 0);
        assert.equal(vl(off, id), 0, "off");
        ticks(80);

        setCfg(id, { on: true, action: "alert" });
        const alert = addPlayer("Alert", { view: VIEW[id] });
        assert.equal(CHEATS[id](alert), 0, "alert never cancels");
        assert.ok(vl(alert, id) >= 1, "alert flags");
        ticks(80);

        setCfg(id, { action: "block" });
        const blocker = addPlayer("Block", { view: VIEW[id] });
        assert.ok(CHEATS[id](blocker) >= 1, "block cancels");
        assert.ok(vl(blocker, id) >= 1, "block flags");
    });
}

test("alerts: staff get one [AC] line for a nuker burst", () => {
    reset();
    noCooldown();
    const staff = addPlayer("Staff", { admin: true, location: { x: 50.5, y: 65, z: 0.5 } });
    const p = addPlayer("Nuke", { view: DOWN });
    warm(p);
    nukes(p);
    ticks(2);
    const lines = alertsTo(staff);
    assert.equal(lines.length, 1, lines.join("\n"));
    assert.match(lines[0], new RegExp(`${p.name} failed Nuker \\(\\d+ blocks in 0\\.1 s\\)`));
    assert.ok(M.log, "core_log loaded");
});

await run();

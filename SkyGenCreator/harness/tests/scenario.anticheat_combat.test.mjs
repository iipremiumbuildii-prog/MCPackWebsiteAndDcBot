// Scenario tests for anticheat/combat.js, part 1: clicks - the CPS cap (the owner's own example), the
// autoclicker rhythm and no-swing checks - plus who is checked and the pack damage that is never a melee
// hit (class abilities, relic powers, projectiles). Reach / aim / multi-aura / walls / fast bow are in
// scenario.anticheat_combat_hits.test.mjs.
// Run:  node --import ./harness/register.mjs harness/tests/scenario.anticheat_combat.test.mjs   (from ROOT)
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { addPlayer, assert, breakAfter, fresh, H, hit, hurtBefore, M, S, setCfg, setupAntiCheat, swing, ticks, vl } from "./anticheat_lib.mjs";

await setupAntiCheat();
const C = await import(`${S}anticheat/combat.js`);
const core = M.core;
/** The player's VL of the combat checks only. */
const combatVl = (p) => Object.fromEntries(Object.entries(core.vlOf(p)).filter(([id]) => id.startsWith("combat.")));

// Only the combat checks run here: the other groups (movement, items, ...) have their own suites, and a
// player standing in the mock's empty air or in creative must not trip them in the middle of a combat test.
function reset() {
    fresh();
    C.resetCombat();
    for (const c of core.listChecks()) if (c.group !== "combat") setCfg(c.id, { on: false });
}
const zombie = (loc = { x: 0.5, y: 65, z: 2.5 }) => H.spawnEntity("minecraft:zombie", "minecraft:overworld", loc);

/** Click at the given tick offsets (sorted): "swing" (a miss), "hit" (entityHitEntity only) or "both". */
function clicks(p, at, how = "swing", target) {
    let t = 0;
    for (const when of at) {
        if (when > t) {
            ticks(when - t);
            t = when;
        }
        if (how !== "hit") swing(p);
        if (how !== "swing") hit(p, target);
    }
}
/** n click ticks at a fixed rate (a machine): click i lands on tick floor(i * 20 / cps). */
const even = (n, cps) => Array.from({ length: n }, (_, i) => Math.floor((i * 20) / cps));

// A hand: tempo `meanMs` that wanders by `driftMs` per click, each click `jitterMs` off it (seeded).
function hand(n, meanMs, jitterMs, driftMs, seed) {
    let s = seed;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) || 1e-9;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
    let t = rnd() * 50;
    let mu = meanMs;
    const out = [];
    for (let i = 0; i < n; i++) {
        out.push(Math.floor(t / 50));
        mu = Math.max(45, mu + gauss() * driftMs);
        t += Math.max(20, mu + gauss() * jitterMs);
    }
    return out;
}

test("the eight combat checks: safe defaults, block only where a false positive is harmless", () => {
    const ids = core.listChecks("combat").map((c) => c.id);
    assert.deepEqual(ids, [C.CPS, C.AUTOCLICK, C.NOSWING, C.REACH, C.AURA, C.MULTI, C.WALLS, C.FASTBOW]);
    const action = Object.fromEntries(ids.map((id) => [id, core.checkCfg(id).action]));
    assert.deepEqual(action, {
        [C.CPS]: "block",
        [C.AUTOCLICK]: "alert",
        [C.NOSWING]: "alert",
        [C.REACH]: "block",
        [C.AURA]: "block",
        [C.MULTI]: "block",
        [C.WALLS]: "block",
        [C.FASTBOW]: "alert",
    });
    for (const id of ids) {
        const c = core.checkCfg(id);
        assert.equal(c.on, true, id);
        assert.equal(c.punish, "none", `${id} never kicks or bans by default`);
    }
    assert.equal(core.checkCfg(C.CPS).cap, 20);
    assert.deepEqual(H.getWarnings().filter((w) => w.includes("anti-cheat check")), []);
});

test("CPS cap: 25 clicks in a second (misses count) - flagged once a second, the melee hit is cancelled", () => {
    reset();
    const p = addPlayer("Clicker");
    const z = zombie();
    clicks(p, even(25, 25));
    assert.equal(C.cpsOf(p), 25);
    assert.equal(vl(p, C.CPS), 1, "one flag for the second, not one per click");
    const ev = hurtBefore(p, z);
    assert.equal(ev.cancel, true, "a hit above the cap is cancelled");
    assert.equal(vl(p, C.CPS), 1);
    ticks(25);
    clicks(p, even(25, 25));
    assert.equal(vl(p, C.CPS), 2, "the next second over the cap flags again");
});

test("CPS cap: exactly 20 in a second is fine, 21 is over; the slider moves the cap", () => {
    reset();
    const honest = addPlayer("Butterfly");
    const z = zombie();
    clicks(honest, even(20, 20));
    assert.equal(C.cpsOf(honest), 20);
    assert.equal(hurtBefore(honest, z).cancel, false);
    assert.equal(vl(honest, C.CPS), 0);
    const over = addPlayer("Macro");
    clicks(over, even(21, 21));
    assert.equal(vl(over, C.CPS), 1);
    assert.equal(hurtBefore(over, z).cancel, true);
    setCfg(C.CPS, { cap: 10 });
    const slow = addPlayer("Jitter");
    clicks(slow, even(10, 10));
    assert.equal(vl(slow, C.CPS), 0, "10 at a cap of 10");
    ticks(25);
    clicks(slow, even(12, 12));
    assert.equal(vl(slow, C.CPS), 1, "12 at a cap of 10");
});

test("CPS: a swing and the hit of the same click count once, even across a tick; hits with no swing count", () => {
    reset();
    const p = addPlayer("Fighter");
    const z = zombie();
    clicks(p, even(15, 15), "both", z);
    assert.equal(C.cpsOf(p), 15, "15 swing+hit pairs are 15 clicks");
    swing(p);
    ticks(1);
    hit(p, z);
    assert.equal(C.cpsOf(p), 16, "a swing on one tick and its hit on the next is one click");
    assert.equal(vl(p, C.CPS), 0);
    const aura = addPlayer("NoSwingAura");
    clicks(aura, even(25, 25), "hit", z);
    assert.equal(C.cpsOf(aura), 25, "a killaura that skips the swing is still counted");
    assert.equal(vl(aura, C.CPS), 1);
    assert.equal(hurtBefore(aura, z).cancel, true);
});

test("CPS: mining, building and using are not clicks (gens players break a block every tick)", () => {
    reset();
    const p = addPlayer("GenMiner");
    for (let t = 0; t < 20; t++) {
        swing(p, "Mine");
        swing(p, "Mine");
        swing(p, "Build");
        swing(p, "Interact");
        breakAfter(p, { x: 5, y: 64, z: t });
        swing(p, "Attack"); // a swing reported with the break itself
        ticks(1);
    }
    assert.equal(C.cpsOf(p), 0);
    assert.deepEqual(combatVl(p), {}, "no combat VL at all");
});

test("CPS: off does nothing, alert flags without cancelling, block cancels", () => {
    reset();
    const z = zombie();
    setCfg(C.CPS, { on: false });
    const a = addPlayer("Off");
    clicks(a, even(30, 30));
    assert.equal(vl(a, C.CPS), 0);
    assert.equal(hurtBefore(a, z).cancel, false);
    setCfg(C.CPS, { on: true, action: "alert" });
    const b = addPlayer("Alert");
    clicks(b, even(30, 30));
    assert.equal(vl(b, C.CPS), 1);
    assert.equal(hurtBefore(b, z).cancel, false, "alert only tells staff");
    setCfg(C.CPS, { action: "block" });
    const c = addPlayer("Block");
    clicks(c, even(30, 30));
    assert.equal(hurtBefore(c, z).cancel, true);
});

test("exempt: creative, spectator, ac:bypass, admins (unless Test me), exempt(combat|all), global off", () => {
    reset();
    const z = zombie();
    const cheat = (p) => {
        clicks(p, even(30, 30), "both", z);
        return hurtBefore(p, z).cancel;
    };
    const quiet = [
        addPlayer("Creative", { gameMode: "Creative" }),
        addPlayer("Spectator", { gameMode: "Spectator" }),
        addPlayer("Tagged", { tags: ["ac:bypass"] }),
        addPlayer("Admin", { admin: true }),
    ];
    for (const p of quiet) {
        assert.equal(cheat(p), false, p.name);
        assert.deepEqual(combatVl(p), {}, p.name);
    }
    const ex = addPlayer("Exempt");
    core.exempt(ex, "combat", 100);
    assert.equal(cheat(ex), false);
    const exAll = addPlayer("ExemptAll");
    core.exempt(exAll, "all", 100);
    assert.equal(cheat(exAll), false);
    assert.equal(vl(ex, C.CPS) + vl(exAll, C.CPS), 0);
    const tester = addPlayer("Owner", { admin: true });
    core.setTesterMode(tester, true);
    assert.equal(cheat(tester), true, "an admin in Test me is checked like anyone");
    assert.equal(vl(tester, C.CPS), 1);
    core.setAcCfg({ enabled: false });
    const off = addPlayer("GlobalOff");
    assert.equal(cheat(off), false);
    assert.equal(vl(off, C.CPS), 0);
});

test("pack damage is never a melee hit: ability / relic magic and projectiles pass even over the cap", () => {
    reset();
    const p = addPlayer("Mage");
    const far = zombie({ x: 0.5, y: 65, z: -30.5 }); // 31 blocks away, behind
    clicks(p, even(30, 30));
    assert.equal(vl(p, C.CPS), 1, "over the cap");
    // abilities_prims / relics / abilities_passive: entity.applyDamage(n, { cause: magic, damagingEntity: player })
    for (let i = 0; i < 6; i++) assert.equal(hurtBefore(p, zombie({ x: i, y: 65, z: -20 }), 6, "magic").cancel, false);
    const arrow = H.spawnEntity("minecraft:arrow", "minecraft:overworld", { x: 0.5, y: 66, z: -30 });
    const shot = H.fireBefore("entityHurt", { hurtEntity: far, damage: 4, damageSource: { cause: "projectile", damagingEntity: p, damagingProjectile: arrow } });
    assert.equal(shot.cancel, false, "an arrow is not a melee hit: no reach, no cap");
    const thrown = H.fireBefore("entityHurt", { hurtEntity: far, damage: 8, damageSource: { cause: "entityAttack", damagingEntity: p, damagingProjectile: arrow } });
    assert.equal(thrown.cancel, false, "an entityAttack with a projectile (thrown trident) is not melee either");
    const vls = combatVl(p);
    assert.deepEqual(Object.keys(vls), [C.CPS], `only the clicking itself: ${JSON.stringify(vls)}`);
});

test("every scripted damage in the pack (applyDamage with a damaging entity) uses a cause other than entityAttack", () => {
    const root = fileURLToPath(new URL("../../BP/scripts/", import.meta.url));
    const calls = [];
    for (const ent of readdirSync(root, { withFileTypes: true, recursive: true })) {
        if (!ent.isFile() || !ent.name.endsWith(".js")) continue;
        const file = `${ent.parentPath ?? ent.path}/${ent.name}`;
        readFileSync(file, "utf8")
            .split("\n")
            .forEach((line, i) => {
                if (line.trim().startsWith("//")) return;
                if (line.includes(".applyDamage(") && line.includes("damagingEntity")) calls.push({ where: `${ent.name}:${i + 1}`, line });
            });
    }
    assert.ok(calls.length >= 4, `the class / relic damage calls are found (${calls.length})`);
    const melee = calls.filter((c) => /entityAttack/.test(c.line) || !/cause:\s*EntityDamageCause\.\w+/.test(c.line));
    assert.deepEqual(melee.map((c) => c.where), [], "a scripted hit as entityAttack would be judged as a melee hit");
});

test("autoclicker: a fixed-rate clicker is flagged (alert, nothing cancelled); hands are not", () => {
    reset();
    const z = zombie();
    const bot = addPlayer("Clicker125");
    clicks(bot, even(60, 12.5), "both", z);
    assert.equal(vl(bot, C.AUTOCLICK), 1);
    assert.equal(vl(bot, C.CPS), 0, "12.5 CPS is under the cap");
    assert.equal(hurtBefore(bot, z).cancel, false, "alert by default");
    const ten = addPlayer("Clicker10");
    clicks(ten, even(120, 10));
    assert.equal(vl(ten, C.AUTOCLICK), 2, "one flag per 60-click sample");
    for (const [mean, jitter, drift, seed] of [[100, 15, 2, 7], [100, 10, 1, 11], [80, 12, 2, 3], [70, 10, 1, 5], [110, 20, 3, 9]]) {
        const h = addPlayer("Hand");
        clicks(h, hand(300, mean, jitter, drift, seed), "both", z);
        assert.equal(vl(h, C.AUTOCLICK), 0, `a hand at ${mean} ms (jitter ${jitter}, drift ${drift})`);
        ticks(15);
    }
});

test("autoclicker: under the minimum CPS and bursts shorter than a sample are never judged; off and block", () => {
    reset();
    const z = zombie();
    const slow = addPlayer("Slow8");
    clicks(slow, even(120, 8));
    assert.equal(vl(slow, C.AUTOCLICK), 0, "8 CPS is below the 9 CPS minimum (the game's own hold-to-attack is slower)");
    const bursts = addPlayer("Bursts");
    for (let b = 0; b < 4; b++) {
        clicks(bursts, even(40, 12.5));
        ticks(12); // a 0.6 s pause starts a new sample
    }
    assert.equal(vl(bursts, C.AUTOCLICK), 0);
    setCfg(C.AUTOCLICK, { on: false });
    const off = addPlayer("Off");
    clicks(off, even(60, 12.5));
    assert.equal(vl(off, C.AUTOCLICK), 0);
    setCfg(C.AUTOCLICK, { on: true, action: "block", samples: 40 });
    const blk = addPlayer("Block");
    clicks(blk, even(40, 12.5), "both", z);
    assert.equal(vl(blk, C.AUTOCLICK), 1, "40-click samples when the slider says so");
    assert.equal(hurtBefore(blk, z).cancel, true, "block: melee hits cancelled right after the flag");
    ticks(61);
    assert.equal(hurtBefore(blk, z).cancel, false, "... for 3 s");
});

test("no swing: 4 melee hits in 2 s without one arm swing is flagged; any swing or 3 hits is fine", () => {
    reset();
    const z = zombie();
    const aura = addPlayer("SilentAura");
    clicks(aura, [0, 5, 10, 15], "hit", z);
    assert.equal(vl(aura, C.NOSWING), 1);
    assert.equal(hurtBefore(aura, z).cancel, false, "alert by default");
    const three = addPlayer("Three");
    clicks(three, [0, 5, 10], "hit", z);
    assert.equal(vl(three, C.NOSWING), 0);
    const honest = addPlayer("Honest");
    swing(honest, "Interact"); // any swing at all in the window
    clicks(honest, [0, 5, 10, 15, 20, 25], "hit", z);
    assert.equal(vl(honest, C.NOSWING), 0);
    const normal = addPlayer("Normal");
    clicks(normal, [0, 4, 8, 12, 16, 20, 24], "both", z);
    assert.equal(vl(normal, C.NOSWING), 0);
    setCfg(C.NOSWING, { action: "block" });
    const blocked = addPlayer("Blocked");
    clicks(blocked, [0, 5, 10, 15], "hit", z);
    assert.equal(hurtBefore(blocked, z).cancel, true);
    setCfg(C.NOSWING, { on: false });
    const off = addPlayer("Off");
    clicks(off, [0, 5, 10, 15, 18], "hit", z);
    assert.equal(vl(off, C.NOSWING), 0);
    assert.equal(hurtBefore(off, z).cancel, false);
});

test("a flag reaches staff as an [AC] alert and the anti-cheat log; leaving forgets the click history", () => {
    reset();
    const staff = addPlayer("Mod", { staff: true });
    const p = addPlayer("Clicky");
    clicks(p, even(30, 30));
    ticks(2);
    const lines = staff.messages.filter((m) => m.includes("[AC]"));
    assert.equal(lines.length, 1);
    assert.match(lines[0].replace(/§./g, ""), /Clicky\d* failed CPS Cap \(\d+ cps > 20\) VL 1/);
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    assert.equal(C.cpsOf(p), 0);
});

await run();

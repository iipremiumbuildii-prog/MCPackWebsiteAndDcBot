// scenario.anticheat_movement_pack - what must NEVER trip a movement check: vanilla mechanics that
// throw or carry a player (knockback, explosions, wind charges, riptide, pearls, elytra, riding,
// levitation, climbing, water, cobweb, respawn, game mode changes) and the pack's own features that
// launch or move players (class dash / leap / blink, WorldEdit /up and /thru, the world border
// push-back), plus a guard that every pack call site still calls acExempt().
// Not covered by a live test (their triggers need whole modules running): staff freeze pin, mine
// reset teleport-out, class zone push-out, combat no-glide knockback, class aoe push / pull - the
// call-site guard at the end covers that their exempt line is there.
import { readFileSync } from "node:fs";
import { addPlayer, assert, effect, fresh, gameModeAfter, H, hit, hurtAfter, ItemStack, look, setBlock, setupAntiCheat, spawn, ticks, useComplete, useRelease, vl, world } from "./anticheat_lib.mjs";
import { ALL_IDS, at, drift, floor, grounded, stand, totalVl, walk } from "./anticheat_movement_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat();
const core = A.core;
const HOME = { x: 0.5, y: 65, z: 0.5 };
const S = "../../BP/scripts/";

// Thrown up 3 blocks and 6 forward in a second, then a long fall back: every check would object.
function launched(p) {
    let s = drift(p, HOME, 10, { dx: 0.6, dy: 0.3 });
    s = drift(p, s, 25, { dx: 0.5, dy: 0 });
    return drift(p, s, 6, { dy: -0.5 });
}

function silent(p, label) {
    const vls = Object.fromEntries(ALL_IDS.map((id) => [id, vl(p, id)]).filter(([, v]) => v));
    assert.equal(totalVl(p), 0, `${label}: ${JSON.stringify(vls)}`);
}

test("the launch used below IS flagged with no reason (so the silences below mean something)", () => {
    fresh();
    const p = grounded("Plain");
    launched(p);
    assert.ok(totalVl(p) > 0);
});

test("vanilla: knockback, explosions, wind charges, riptide, a mace hit, fireworks, pearls, chorus", () => {
    fresh();
    const a = grounded("Knocked");
    hurtAfter(addPlayer("Hitter"), a, 2, "entityAttack");
    launched(a);
    silent(a, "melee knockback");

    const b = grounded("Blasted");
    H.fireAfter("explosion", { dimension: b.dimension, source: { location: { x: 3, y: 65, z: 0 } }, getImpactedBlocks: () => [] });
    launched(b);
    silent(b, "explosion");

    const c = grounded("Windy");
    H.fireAfter("projectileHitBlock", { dimension: c.dimension, location: { x: 1, y: 64, z: 0 }, projectile: { typeId: "minecraft:wind_charge_projectile" }, source: c });
    launched(c);
    silent(c, "wind charge");

    const d = grounded("Riptide");
    useRelease(d, "minecraft:trident");
    launched(d);
    silent(d, "riptide");

    const e = grounded("Mace");
    e._equipment.set("Mainhand", new ItemStack("minecraft:mace"));
    hit(e, addPlayer("Target"));
    assert.equal(core.isExempt(e, "move"), false, "a mace hit from the ground is a plain hit");
    setBlock({ x: 1, y: 64, z: 0 }, "minecraft:air"); // a pit to drop into
    const edge = walk(e, HOME, 4, { dx: 0.25 }); // x 1.5, over the pit
    drift(e, edge, 3, { dy: -0.7 }); // 2.1 into the fall
    hit(e, addPlayer("Target"));
    assert.equal(core.isExempt(e, "move"), true, "a smash throws the attacker up");
    launched(e);
    silent(e, "mace wind burst");

    const f = grounded("Rocket");
    f.isGliding = true; // a rocket only boosts a glide
    H.fireAfter("itemUse", { source: f, itemStack: new ItemStack("minecraft:firework_rocket") });
    f.isGliding = false;
    launched(f);
    silent(f, "firework");

    const g = grounded("Pearl");
    H.fireAfter("projectileHitBlock", { dimension: g.dimension, location: { x: 6, y: 65, z: 0 }, projectile: { typeId: "minecraft:ender_pearl" }, source: g });
    at(g, { x: 6.5, y: 65, z: 0.5 }, { onGround: true }); // 6 blocks in one tick, through anything
    stand(g, 5);
    silent(g, "ender pearl");

    const h = grounded("Chorus");
    useComplete(h, "minecraft:chorus_fruit");
    at(h, { x: 4.5, y: 66, z: 2.5 }, { onGround: true });
    silent(h, "chorus fruit");

    const k = grounded("Snowballed");
    H.fireAfter("projectileHitEntity", { dimension: k.dimension, location: k.location, projectile: { typeId: "minecraft:snowball" }, source: addPlayer("Thrower"), getEntityHit: () => ({ entity: k }) });
    launched(k);
    silent(k, "snowball knockback (no damage event)");
});

test("vanilla: elytra, riding, levitation, slow falling, climbing, water, cobweb", () => {
    fresh();
    const a = grounded("Glider");
    a.isGliding = true;
    const s = drift(a, { x: 0.5, y: 66, z: 0.5 }, 100, { dx: 1.5, dy: -0.02 }); // fast and nearly level
    a.isGliding = false;
    drift(a, s, 8, { dy: -0.6 }); // out of the glide: the fall and the momentum
    walk(a, { ...s, y: s.y - 4.8 }, 10, { dx: 0.9 });
    silent(a, "elytra");

    const b = grounded("Rider");
    b.getComponent = ((orig) => (id) => (id === "minecraft:riding" ? { entityRidingOn: {} } : orig(id)))(b.getComponent);
    launched(b);
    silent(b, "riding");

    const c = grounded("Floaty");
    effect(c, "levitation", 1);
    drift(c, HOME, 60, { dy: 0.1 });
    silent(c, "levitation");

    const d = grounded("Feather");
    at(d, { x: 0.5, y: 100, z: 0.5 }, { onGround: false });
    effect(d, "slow_falling", 0);
    drift(d, { x: 0.5, y: 100, z: 0.5 }, 80, { dy: -0.05 });
    silent(d, "slow falling");

    const e = grounded("Climber");
    e.isClimbing = true;
    drift(e, HOME, 60, { dy: 0.15 });
    e.isClimbing = false;
    silent(e, "ladder");

    const f = grounded("Swimmer");
    f.isInWater = true;
    drift(f, HOME, 60, { dx: 0.3, dy: 0.05 });
    f.isInWater = false;
    silent(f, "water");

    const g = grounded("Webbed");
    for (let y = 65; y <= 70; y++) setBlock({ x: 0, y, z: 0 }, "minecraft:web");
    at(g, { x: 0.5, y: 69, z: 0.5 }, { onGround: false });
    drift(g, { x: 0.5, y: 69, z: 0.5 }, 60, { dy: -0.03 });
    silent(g, "cobweb");
});

test("vanilla: respawn, a dimension change and a game mode change start the player over", () => {
    fresh();
    const a = grounded("Dead");
    spawn(a);
    at(a, { x: 3.5, y: 70, z: 0.5 }, { onGround: false }); // the respawn point, 5 blocks away, in the air
    drift(a, a.location, 30, { dy: 0 });
    silent(a, "respawn");

    const b = grounded("Builder");
    gameModeAfter(b, "Survival", "Creative"); // was flying in creative a moment ago
    drift(b, HOME, 50, { dx: 0.4 });
    silent(b, "game mode change");

    const c = grounded("Traveller");
    H.fireAfter("playerDimensionChange", { player: c, fromDimension: c.dimension, toDimension: world.getDimension("minecraft:nether"), fromLocation: HOME, toLocation: HOME });
    c.teleport({ x: 0.5, y: 70, z: 0.5 }, { dimension: world.getDimension("minecraft:nether") });
    drift(c, c.location, 30, { dy: 0 });
    silent(c, "dimension change");
});

// --- pack features ------------------------------------------------------------------------------------

test("classes: dash, leap and blink exempt the caster, so the throw / teleport is never a flag", async () => {
    fresh();
    const prims = await import(`${S}classes/abilities_prims.js`);
    const a = grounded("Dasher");
    look(a, { x: 1, y: 0, z: 0 });
    assert.equal(prims.runSteps(a, [{ type: "dash", power: 2.5 }]).ok, true);
    assert.equal(core.isExempt(a, "move"), true, "dash exempts");
    walk(a, HOME, 12, { dx: 1.1 });
    silent(a, "dash");

    const b = grounded("Leaper");
    look(b, { x: 1, y: 0, z: 0 });
    assert.equal(prims.runSteps(b, [{ type: "leap", power: 2 }]).ok, true);
    launched(b);
    silent(b, "leap");

    floor(-3, 12, -2, 2);
    const c = grounded("Blinker");
    look(c, { x: 1, y: 0, z: 0 });
    const before = { ...c.location };
    assert.equal(prims.runSteps(c, [{ type: "blink", distance: 6 }]).ok, true);
    assert.ok(c.location.x > before.x + 2, "the blink moved them");
    assert.equal(core.isExempt(c, "move"), true, "blink exempts");
    stand(c, 4);
    silent(c, "blink");
});

test("WorldEdit /up and /thru, and the world border push-back, are never a flag", async () => {
    fresh();
    const nav = await import(`${S}we/nav.js`);
    const a = grounded("Builder");
    assert.equal(nav.doUp(a, 4), true);
    assert.equal(core.isExempt(a, "move"), true);
    stand(a, 6);
    silent(a, "/up 4");

    const b = grounded("Tunneler");
    floor(-3, 8, -2, 2);
    for (const y of [65, 66]) setBlock({ x: 2, y, z: 0 }, "minecraft:stone");
    look(b, { x: 1, y: 0, z: 0 });
    assert.equal(nav.doThru(b), true);
    stand(b, 4);
    silent(b, "/thru");

    const border = await import(`${S}server/border.js`);
    const c = grounded("Edge");
    walk(c, HOME, 3, { dx: 0.25 });
    border.pushBack(c, { on: true, cx: 0.5, cz: 0.5, r: 2 }, "edge");
    walk(c, c.location, 3, { dx: 0.25 });
    border.pushBack(c, { on: true, cx: 0.5, cz: 0.5, r: 2 }, "edge");
    walk(c, c.location, 3, { dx: 0.25 });
    border.pushBack(c, { on: true, cx: 0.5, cz: 0.5, r: 2 }, "edge");
    stand(c, 4);
    silent(c, "border push-back x3");
});

test("an unexempted short teleport over open ground (an admin's /tp next door) is never a flag", () => {
    fresh();
    floor(-3, 12, -3, 3);
    const p = grounded("Visitor");
    walk(p, HOME, 4, { dx: 0.25 });
    at(p, { x: 7.5, y: 65, z: 2.5 }, { onGround: true });
    walk(p, p.location, 10, { dz: -0.2 });
    silent(p, "short teleport");
});

test("call sites: every pack feature that launches or moves a player calls acExempt()", () => {
    const sites = {
        "classes/abilities_prims.js": 3, // dash, leap, push (aoe knockback and pull)
        "classes/abilities_blink.js": 1,
        "classes/zones.js": 1, // pushed out of a class zone
        "world/combat.js": 1, // knocked out of an elytra glide while combat-tagged
        "server/border.js": 1, // put back inside the border
        "staff/control.js": 2, // a frozen player pinned back; a moderator back from spectating
        "we/nav.js": 1, // /up /thru /ascend /descend /unstuck
        "upkeep/mines_reset.js": 1, // moved out of a resetting mine
        // Teleports that can be a few blocks long (a short teleport through a wall is a phase, one up
        // onto a ledge a step): every one exempts the player it moves.
        // (applyTeleport also carries plots/nearplot.js's trip to a far plot: save, upgrade, abandon, delete)
        "world/warps.js": 3, // warps / spawn / plot home / koth / class zones (applyTeleport), default spawn, void rescue
        "social/tpa.js": 1,
        "staff/card.js": 2, // a moderator teleporting to a player; bring
        "staff/reports.js": 1, // a moderator going to a report's scene
        "plots/runtime.js": 1, // turned away from a closed plot
        "plots/blockops.js": 1, // evacuated from a plot that is about to change
        "plots/claim.js": 1, // lifted out of a wall built on the plot home it was teleported to
        "pvp/duels.js": 3, // both fighters onto the arena, put back afterwards
        "cinema/play.js": 1, // where a cutscene ends
    };
    for (const [file, n] of Object.entries(sites)) {
        const text = readFileSync(new URL(`${S}${file}`, import.meta.url), "utf8");
        assert.match(text, /import \{ acExempt \} from "\.\.\/anticheat\/movement_exempt\.js";/, `${file} imports acExempt`);
        assert.equal((text.match(/\bacExempt\((?:player|p|entity|staff|target|a|b), "move", \d+\)/g) ?? []).length, n, `${file}: ${n} call(s)`);
    }
    assert.equal(H.getExceptions().length, 0);
});

await run();

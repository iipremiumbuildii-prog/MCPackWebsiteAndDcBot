// Bosses, the rules around SkyGen's own bosses (sg: Hollow Wraith, Seedstone Colossus) and every boss's
// payout: a fight whose boss died in the void, or where players dealt under half of the damage it took
// (lava, golems), pays nobody and says why (tracker.js other / voided, data.js unpaidReason, payout.js);
// the Colossus's summon needs a free spot on solid ground for its whole 2x2 footprint - never over the void,
// in a one-wide slot or at the player's feet - and no boss is summoned on Peaceful (the game removes
// monster-family mobs there); refused uses keep the item. The Wraith's summon (it hovers) is in
// scenario.bosses_summon.test.mjs. Design: one solo kill never maxes a forge piece,
// and the Colossus's summon recipe costs at least the Wraith's (the bigger pool). From ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses_new_rules.test.mjs
// NOT covered: which damage cause the real game reports for the void (EntityDamageCause.void assumed).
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
const state = await import(`${S}classes/state.js`);
const fd = await import(`${S}classes/forge_data.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { DEFAULT_PRICES } = await import(`${S}eco/prices.js`);
const { getStat } = await import(`${S}core/stats.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
for (const c of CLASSES) H.setMaxStack(fd.DUST_ID(c.id), 64);

const OW = "minecraft:overworld";
const dim = H.dimension(OW);
const WRAITH = data.bossById("hollow_wraith");
const COLOSSUS = data.bossById("seedstone_colossus");
const ITEMS = { wraith: "sg:summon_wraith", colossus: "sg:summon_colossus" };
H.setMaxStack(ITEMS.wraith, 16);
H.setMaxStack(ITEMS.colossus, 16);

let spot = 300000;
const arena = () => ({ x: (spot += 500), y: 65, z: 0 });
const inv = (p) => p.getComponent("minecraft:inventory").container;
const dust = (p, classId) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i)).reduce((n, s) => n + (s?.typeId === fd.DUST_ID(classId) ? s.amount : 0), 0);
const said = (p, re) => p.messages.some((m) => re.test(L.plain(m)));
function join(name, classId) {
    const p = H.addPlayer({ name, location: { x: spot, y: 65, z: 0 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    H.runTicks(2);
    inv(p).clearAll();
    p.messages.length = 0;
    return p;
}
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    assert.deepEqual(H.getWarnings().filter((w) => String(w).includes("bosses")), [], `${label} bosses warnings`);
    ui.clear();
}
/** A summoned boss form with a health component (the mock's entities have none). */
function boss(typeId, hp) {
    const e = H.spawnEntity(typeId, OW, arena());
    e.__hp = { currentValue: hp, effectiveMax: hp };
    e.getComponent = (id) => (id === "minecraft:health" ? e.__hp : undefined);
    H.fireAfter("entitySpawn", { entity: e, cause: "Spawned" });
    return e;
}
function hit(entity, source, damage, cause = "entityAttack") {
    entity.__hp.currentValue = Math.max(0, entity.__hp.currentValue - damage);
    H.fireAfter("entityHurt", { hurtEntity: entity, damage, damageSource: { cause, ...source } });
}
function die(entity, cause = "entityAttack") {
    entity.isValid = false;
    H.fireAfter("entityDie", { deadEntity: entity, damageSource: { cause } });
}

// ------------------------------------------------------------------------------------------- payout
test("unpaidReason: the void never pays; players must deal at least half of the damage", () => {
    const f = (dmg, other = 0, voided = false) => data.unpaidReason({ dmg: new Map(Object.entries(dmg)), other, voided });
    assert.equal(f({ a: 50 }, 50), undefined, "exactly half pays");
    assert.equal(f({ a: 30, b: 20 }, 51), "unearned");
    assert.equal(f({ a: 3000 }, 0, true), "void", "even a real fight that ends in the void");
    assert.equal(f({ a: 10 }), undefined, "no other damage at all");
    assert.equal(data.MIN_PLAYER_DAMAGE, 0.5);
});

test("a boss hit once and then lost to the void pays nothing (no free pool), and the line says why", () => {
    const a = join("Void", "ironroot");
    const kills = getStat(a, "bosskills");
    const c = boss("sg:boss_colossus", 3200);
    hit(c, { damagingEntity: a }, 20);
    hit(c, {}, 400, "void");
    die(c, "void");
    assert.equal(dust(a, "ironroot"), 0);
    assert.equal(getStat(a, "bosskills"), kills, "no boss kill either");
    assert.ok(said(a, /Seedstone Colossus fell into the void.*No drops/), a.messages.join("|"));
    // a ported boss too
    const g = boss("tnt:golem_shadow", 2400);
    hit(g, { damagingEntity: a }, 2300);
    die(g, "void");
    assert.equal(dust(a, "ironroot"), 0, "the void never pays");
    clean();
});

test("lava or golems doing most of the damage pays nothing; a little help still pays in full", () => {
    const a = join("Lure", "cinderscribe");
    const w = boss("sg:boss_wraith", 2400);
    hit(w, { damagingEntity: a }, 400);
    hit(w, {}, 2000, "lava");
    die(w);
    assert.equal(dust(a, "cinderscribe"), 0);
    assert.ok(said(a, /Hollow Wraith was mostly beaten by something else.*50%/), a.messages.join("|"));
    const golem = H.spawnEntity("minecraft:iron_golem", OW, arena());
    const c = boss("sg:boss_colossus", 3200);
    hit(c, { damagingEntity: a }, 2900);
    hit(c, { damagingEntity: golem }, 300);
    die(c);
    assert.equal(dust(a, "cinderscribe"), COLOSSUS.pool, "90% by the player: the whole pool");
    clean();
});

// ------------------------------------------------------------------------------------------- summons
let n = 0;
const caller = () => H.addPlayer({ name: `Rule${++n}`, location: { x: 400000 + 1000 * n + 0.5, y: 65, z: 0.5 } });
const give = (p, id) => inv(p).setItem(p.selectedSlotIndex, new ItemStack(id, 1));
const hand = (p) => inv(p).getItem(p.selectedSlotIndex);
const near = (p, type) => dim.getEntities({ type, location: p.location, maxDistance: 8 });
/** Stone at y 64 under columns x (player x + dx for each dx in `xs`), z -3..6. */
function floor(p, xs = [-3, -2, -1, 0, 1, 2, 3]) {
    const x = Math.floor(p.location.x);
    for (const dx of xs) for (let z = -3; z <= 6; z++) H.setBlock(OW, { x: x + dx, y: 64, z }, "minecraft:stone");
}

test("the Colossus walks: solid ground under its whole 2x2 spot, never over the void or in a one-wide slot", () => {
    const [item, entity] = [ITEMS.colossus, "sg:boss_colossus"];
    const p = caller(); // nothing under or around: the void
    give(p, item);
    assert.equal(summon.trySummon(p, item), "room", "over the void");
    assert.equal(hand(p)?.typeId, item, "a refused use keeps the item");
    assert.equal(near(p, entity).length, 0);
    assert.ok(said(p, /No room for the Seedstone Colossus: it needs 2x2 blocks of solid ground with 4 free blocks above.*use the item again/), p.messages.join("|"));
    const q = caller();
    floor(q, [0]); // a one-wide walkway
    give(q, item);
    assert.equal(summon.trySummon(q, item), "room", "on a one-wide walkway");
    assert.equal(summon.spawnSpot(q, summon.SUMMONS[item].height, 2, true), undefined, "no feet fallback");
    floor(q, [1]);
    H.runTicks(11); // past the one-click dedupe
    assert.equal(summon.trySummon(q, item), "ok", "on two-wide ground");
    assert.equal(near(q, entity).length, 1);
    // a sealed boss never moves: its summon still falls back to the player's feet
    const r = caller();
    assert.deepEqual(summon.spawnSpot(r), { x: r.location.x, y: 65, z: r.location.z + 3 }, "air ahead is fine for a statue");
    clean();
});

test("no boss is summoned on Peaceful (admins included): the line says to switch to Easy or harder; the item is kept", () => {
    const saved = world.getDifficulty;
    world.getDifficulty = () => Difficulty.Peaceful;
    try {
        for (const item of [ITEMS.wraith, ITEMS.colossus, "tnt:invocar_boss"]) {
            const p = caller();
            p.addTag("sgadmin");
            floor(p);
            give(p, item);
            assert.equal(summon.trySummon(p, item), "peaceful", item);
            assert.equal(hand(p)?.typeId, item);
            assert.ok(said(p, /can't be summoned on Peaceful.*Switch the world to Easy or harder.*use the item again/), p.messages.join("|"));
        }
    } finally {
        world.getDifficulty = saved;
    }
    clean();
});

// ------------------------------------------------------------------------------------------- entities
test("entity JSON: shots hurt players, one blink per hit, knockback that keeps players on their island", () => {
    const BP = L.defs("BP/entities", "minecraft:entity");
    for (const [id, e] of [...BP].filter(([, v]) => v.file.startsWith("BP/entities/bosses_new/"))) {
        const proj = e.def.components?.["minecraft:projectile"];
        if (!proj) continue;
        // impact_damage.filter = "only this entity type takes the damage" (vanilla snowball: blaze only)
        assert.equal(proj.on_hit?.impact_damage?.filter, undefined, `${id}: no impact_damage filter`);
        assert.equal(e.def.description.runtime_identifier, "minecraft:snowball", `${id}: a projectile runtime (smooth flight)`);
    }
    const blink = BP.get("sg:boss_wraith").def.component_groups["sg:blinking"];
    const tp = blink["minecraft:teleport"];
    const win = blink["minecraft:timer"].time;
    assert.ok(tp.min_random_teleport_time <= tp.max_random_teleport_time && tp.max_random_teleport_time < win && win < 2 * tp.min_random_teleport_time, `one teleport per blink window: [${tp.min_random_teleport_time}, ${tp.max_random_teleport_time}] in ${win}s`);
    for (const [g, c] of Object.entries(BP.get("sg:boss_colossus").def.component_groups)) {
        const roar = c["minecraft:behavior.knockback_roar"];
        if (roar) assert.ok(roar.knockback_horizontal_strength <= 1.5, `${g}: horizontal knockback ${roar.knockback_horizontal_strength} <= 1.5`);
    }
});

// -------------------------------------------------------------------------------------------- design
test("design: one solo kill of any boss never maxes a forge piece; the Colossus's recipe costs the most of the two", () => {
    const top = Math.max(...data.BOSSES.map((b) => b.pool));
    assert.ok(top < fd.forgeCostRange(0, 4), `the biggest pool (${top}) < an armour piece to +4 (${fd.forgeCostRange(0, 4)})`);
    assert.ok(WRAITH.pool < COLOSSUS.pool && WRAITH.money < COLOSSUS.money);
    const recipes = L.recipesByResult();
    const cost = (id) => {
        const r = recipes.get(id).recipe;
        return r.pattern.join("").split("").reduce((sum, ch) => sum + (ch === " " ? 0 : (DEFAULT_PRICES[r.key[ch].item] ?? 0)), 0);
    };
    const [cw, cc] = [cost(ITEMS.wraith), cost(ITEMS.colossus)];
    assert.ok(cc >= cw, `Colossus recipe $${cc} >= Wraith recipe $${cw}`);
    for (const id of Object.values(ITEMS)) {
        for (const k of Object.values(recipes.get(id).recipe.key)) assert.notEqual(k.item, "minecraft:amethyst_shard", `${id}: no amethyst shards (nothing in the pack makes them)`);
    }
});

await run();

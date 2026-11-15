// Bosses, the FIGHT TRACKER (BP/scripts/bosses/tracker.js) when two fights of the same boss run close
// together: a chain's first form is always a new boss (woken and summoned bosses arrive as Transformed),
// the death prop / between forms after the final death stay with the dying fight, a boss that dies
// unhit keeps its next forms to itself, and the grace fallback never takes another group's boss as the
// next form. The tracker's handlers are called directly (no payout wiring); the fight records are
// checked. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses_tracker.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness as H } from "../mock/server.js";

const S = "../../BP/scripts/";
const data = await import(`${S}bosses/data.js`);
const tracker = await import(`${S}bosses/tracker.js`);

const OW = "minecraft:overworld";
let spot = 0;
function arena() {
    spot += 500;
    return { x: spot, y: 65, z: 0 };
}
const near = (at, dx) => ({ x: at.x + dx, y: at.y, z: at.z });
let pid = 0;
const player = (name) => ({ typeId: "minecraft:player", id: `p${++pid}`, name });

function form(typeId, at, hp = 100) {
    const e = H.spawnEntity(typeId, OW, at);
    e.__hp = { currentValue: hp, effectiveMax: hp };
    e.getComponent = (id) => (id === "minecraft:health" ? e.__hp : undefined);
    return e;
}
function spawned(e, cause) {
    tracker.onBossSpawn({ entity: e, cause });
    return e;
}
function hit(e, p, damage) {
    e.__hp.currentValue = Math.max(0, e.__hp.currentValue - damage);
    return tracker.onBossHurt({ hurtEntity: e, damage, damageSource: { cause: "entityAttack", damagingEntity: p } });
}
function die(e) {
    e.isValid = false;
    tracker.onBossDie({ deadEntity: e, damageSource: { cause: "entityAttack" } });
}
function transform(from, typeId, hp) {
    from.isValid = false;
    return spawned(form(typeId, from.location, hp), "Transformed");
}
const fightOf = (e) => tracker.fightOfEntity(e);

test("a chain's first form (woken from its seal / out of the rift: cause Transformed) is a fight of its own", () => {
    for (const b of data.BOSSES) {
        const at = arena();
        const [x, y] = [player("X"), player("Y")];
        const a = form(b.fight[0], at);
        hit(a, x, 10);
        const f1 = fightOf(a);
        const two = spawned(form(b.fight[0], near(at, 20)), "Transformed");
        hit(two, y, 30);
        const f2 = fightOf(two);
        assert.ok(f2 && f2 !== f1, `${b.name}: not merged into the running fight`);
        assert.deepEqual([...f1.dmg], [[x.id, 10]], `${b.name}: the first fight keeps only its own damage`);
        assert.deepEqual([...f2.dmg], [[y.id, 30]], `${b.name}: the new boss's damage is its own`);
        assert.equal(f1.pos.x, at.x, `${b.name}: the first fight did not move`);
    }
});

test("the death prop after the final death stays with the dying fight, never a neighbour's", () => {
    // Shadow Golem: death event first, then golem_shadow_morte
    let at = arena();
    const [x, y] = [player("X"), player("Y")];
    // two golems summoned (the engine announces each: Spawned) 10 blocks apart, two groups
    const a = spawned(form("tnt:golem_shadow", at, 600), "Spawned");
    const b = spawned(form("tnt:golem_shadow", near(at, 10), 600), "Spawned");
    hit(b, y, 50);
    const fb = fightOf(b);
    hit(a, x, 600);
    const fa = fightOf(a);
    die(a);
    assert.ok(fa.closedAt !== undefined, "a's fight is paid");
    const prop = transform(a, "tnt:golem_shadow_morte", 1158);
    assert.equal(fightOf(prop), fa, "the prop joins the paid fight");
    assert.equal(fb.closedAt, undefined, "b's fight is still open");
    assert.equal(fb.pos.x, at.x + 10, "b's fight did not move onto the dead golem");
    hit(b, y, 50);
    assert.equal(fb.dmg.get(y.id), 100, "b's hits still count");
    die(b);
    assert.ok(fb.closedAt !== undefined, "b's own death pays b's fight");

    // Ender Warlord: luva dies, then boss_trocar_arma_6 -> tnt:bau, next to another open luva fight
    at = arena();
    const chain = data.bossById("ender_warlord");
    const last = chain.fight.at(-1);
    const l1 = spawned(form(last, at, 150), "Spawned");
    const l2 = spawned(form(last, near(at, 15), 150), "Spawned");
    hit(l2, y, 20);
    const f2 = fightOf(l2);
    hit(l1, x, 150);
    const f1 = fightOf(l1);
    die(l1);
    const swap = transform(l1, "tnt:boss_trocar_arma_6", 1158);
    H.runTicks(60);
    const chest = transform(swap, "tnt:bau", 1158);
    assert.equal(fightOf(swap), f1);
    assert.equal(fightOf(chest), f1);
    assert.equal(f2.closedAt, undefined, "the other warlord's fight is still open");
});

test("a boss killed unhit keeps its next forms to itself; an old paid fight on the spot does not take them", () => {
    const at = arena();
    const [x, y, z] = [player("X"), player("Y"), player("Z")];
    // an earlier Demon Lord paid right here
    const old = form("tnt:lord_demon_v2", at);
    hit(old, z, 100);
    die(old);
    const fOld = fightOf(old);
    assert.ok(fOld.closedAt !== undefined);
    const t0 = system.currentTick;
    H.runTicks(20);
    assert.equal(system.currentTick, t0 + 20, "the mock's clock runs");
    // another group's Demon Lord, 12 blocks away
    const other = spawned(form("tnt:lord_demon", near(at, 12)), "Transformed");
    hit(other, y, 40);
    const fOther = fightOf(other);
    // a new Demon Lord woken on the same spot dies to lava: no player hit it
    const lord = spawned(form("tnt:lord_demon", at), "Transformed");
    die(lord);
    const cut = transform(lord, "tnt:lord_demon_trasformar", 1158);
    assert.notEqual(fightOf(cut), fOther, "not the neighbour's fight");
    assert.notEqual(fightOf(cut), fOld, "not the old paid fight");
    H.runTicks(200);
    const v2 = transform(cut, "tnt:lord_demon_v2");
    const fNew = fightOf(v2);
    assert.ok(fNew && fNew !== fOther && fNew !== fOld && fNew.closedAt === undefined, "phase 2 is a live fight of its own");
    hit(v2, x, 100);
    assert.equal(fNew.dmg.get(x.id), 100, "phase 2's damage counts");
    die(v2);
    assert.ok(fNew.closedAt !== undefined, "and pays");
    assert.equal(fOther.closedAt, undefined, "the neighbour's fight is untouched");
    assert.deepEqual([...fOther.dmg], [[y.id, 40]]);
});

test("the grace fallback never takes another group's unhit boss as the dead form's next form", () => {
    const at = arena();
    const x = player("X");
    const a = form("tnt:lord_demon", at);
    hit(a, x, 100);
    const fa = fightOf(a);
    const woken = spawned(form("tnt:lord_demon", near(at, 8)), "Transformed"); // another group's, unhit
    const egg = spawned(form("tnt:lord_demon_v2", near(at, 14)), "Spawned"); // a spawn egg, unhit
    die(a); // a runtime where on_death does not transform: no next form comes
    H.runTicks(data.DEATH_GRACE_TICKS + 5);
    assert.ok(fa.closedAt !== undefined, "no next form: the fight ends after the grace");
    assert.equal(fightOf(woken), undefined, "the woken boss was not taken");
    assert.equal(fightOf(egg), undefined, "the spawn-egg boss was not taken");
});

await run();

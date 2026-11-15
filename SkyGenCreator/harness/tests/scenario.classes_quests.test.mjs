// Scenario tests for classes/quests*.js (class questlines + daily bounties). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_quests.test.mjs
// CORE's classes/state.js and LORE's classes/data.js are STUBBED here: a module hook (below) sends
// the quests files' "./state.js" / "./data.js" imports to tiny modules that call globalThis.__classStub,
// so this file tests QUESTS against the contract's API names with a 2-act stub class, whatever
// state the other agents' files are in. The stub keeps CORE's shape: a live cached record, written
// to a player dynamic property only by saveProgress / addClassXp / unlock / join.
// NOT covered: real data.js content (LORE's tests), CORE's menu wiring, a real server's time zone,
// a gen block standing in for its vanilla block on a "mine <block>" objective (needs GEN_BLOCKS ids).
import assert from "node:assert/strict";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

// --- the stubs --------------------------------------------------------------------------------
const STATE_NAMES = ["getClassId", "getClassState", "addClassXp", "unlock", "saveProgress", "onClassChange", "activeAbilities", "passiveAbility", "emitClassEvent", "onClassEvent"];
const STATE_SRC = STATE_NAMES.map((n) => `export function ${n}(...a) { return globalThis.__classStub.${n}(...a); }`).join("\n");
const DATA_SRC = `export const CLASSES = globalThis.__classStub.CLASSES;\nexport function classById(id) { return globalThis.__classStub.classById(id); }`;
const HOOK = `
const STUBS = ${JSON.stringify({ "./state.js": STATE_SRC, "./data.js": DATA_SRC })};
export async function resolve(specifier, context, next) {
    if (STUBS[specifier] && /\\/BP\\/scripts\\/classes\\/quests[^/]*\\.js/.test(context.parentURL ?? "")) {
        return { url: "data:text/javascript," + encodeURIComponent(STUBS[specifier]), shortCircuit: true };
    }
    return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(HOOK)}`);

const Q = (id, name, objective, money = 100, xp = 10, extra = {}) => ({ id, name, story: `The tale of ${name}.`, objective, reward: { money, xp, ...extra } });
const perk = (effect, seconds, amplifier) => ({ effect, seconds, amplifier });
const TESTA = {
    id: "testa", name: "Tester", title: "the Tested", color: "§6", paid: false, role: "Tank",
    lore: ["One.", "Two."], shrine: { name: "Shrine of Tests", vibe: "", hint: "" }, stats: [], abilities: [],
    acts: [
        { name: "Act I - First Steps", story: "Act one begins in the rain.", quests: [
            Q("testa_1_1", "Zombie Cull", { type: "kill", target: "minecraft:zombie", count: 2 }),
            Q("testa_1_2", "Monster Hunt", { type: "kill", target: "hostile", count: 2 }),
            Q("testa_1_3", "Stonecutter", { type: "mine", target: "minecraft:stone", count: 2 }),
            Q("testa_1_4", "Gen Grinder", { type: "mine", target: "gen", count: 3 }),
            Q("testa_1_5", "First Coin", { type: "earn", count: 100 }, 500, 50, { unlock: "ability2" }),
        ] },
        { name: "Act II - The Road", story: "Act two walks the long road.", quests: [
            Q("testa_2_1", "Market Day", { type: "sell", count: 5 }),
            Q("testa_2_2", "Practice", { type: "ability", count: 2 }),
            Q("testa_2_3", "Pilgrim", { type: "visit_shrine", target: "testb", count: 1 }),
            Q("testa_2_4", "Stay Awhile", { type: "playtime", count: 2 }),
            Q("testa_2_5", "Builder", { type: "place_gen", count: 1 }),
            Q("testa_2_6", "Hunter's Board", { type: "bounty", count: 1 }),
            Q("testa_2_7", "Duelist", { type: "kill", target: "player", count: 2 }, 1000, 100, { unlock: "weapon" }),
        ] },
    ],
    bounties: [
        { id: "testa_b1", name: "Witch Bounty", objective: { type: "kill", target: "minecraft:witch", count: 1 }, reward: { money: 50, xp: 5, perk: perk("speed", 60, 0) } },
        { id: "testa_b2", name: "Spider Bounty", objective: { type: "kill", target: "minecraft:spider", count: 1 }, reward: { money: 60, xp: 6, perk: perk("haste", 999, 5) } },
        { id: "testa_b3", name: "Dirt Bounty", objective: { type: "mine", target: "minecraft:dirt", count: 2 }, reward: { money: 70, xp: 7, perk: perk("levitation", 30, 0) } },
        { id: "testa_b4", name: "Sand Bounty", objective: { type: "mine", target: "sand", count: 1 }, reward: { money: 80, xp: 8, perk: perk("minecraft:strength", 30, 1) } },
    ],
};
const TESTB = {
    ...TESTA, id: "testb", name: "Other", title: "the Second", color: "§b", shrine: { name: "Shrine of Others", vibe: "", hint: "" },
    acts: [
        { name: "Act I - Elsewhere", story: "B one.", quests: [Q("testb_1_1", "B Mine", { type: "mine", target: "gen", count: 50 }), Q("testb_1_2", "B Cull", { type: "kill", target: "minecraft:zombie", count: 5 })] },
        { name: "Act II - Later", story: "B two.", quests: [Q("testb_2_1", "B Sell", { type: "sell", count: 5 })] },
    ],
    bounties: [{ id: "testb_b1", name: "B Bounty", objective: { type: "sell", count: 1000 }, reward: { money: 1, xp: 1 } }],
};

const DISK = "test:cls";
const stub = {
    CLASSES: [TESTA, TESTB],
    cache: new Map(),
    changeFns: [],
    eventFns: [],
    xp: [],
    unlocks: [],
    classById(id) {
        return this.CLASSES.find((c) => c.id === id);
    },
    rec(p) {
        let r = this.cache.get(p.id);
        if (!r) {
            const raw = p.getDynamicProperty(DISK);
            r = typeof raw === "string" ? JSON.parse(raw) : { classes: {} };
            this.cache.set(p.id, r);
        }
        return r;
    },
    write(p) {
        p.setDynamicProperty(DISK, JSON.stringify(this.rec(p)));
    },
    disk(p) {
        return JSON.parse(p.getDynamicProperty(DISK) ?? "{}");
    },
    getClassId(p) {
        return this.rec(p).cur;
    },
    getClassState(p) {
        const r = this.rec(p);
        if (!r.cur) return undefined;
        const e = r.classes[r.cur];
        return { id: r.cur, xp: e.xp, level: 1, unlocked: { ...e.unlocked }, freeWill: undefined, progress: e.progress };
    },
    addClassXp(p, n) {
        const r = this.rec(p);
        r.classes[r.cur].xp += n;
        this.xp.push([r.cur, n]);
        this.write(p);
    },
    unlock(p, what) {
        const r = this.rec(p);
        r.classes[r.cur].unlocked[what] = true;
        this.unlocks.push([r.cur, what]);
        this.write(p);
        return true;
    },
    saveProgress(p, bag) {
        const r = this.rec(p);
        if (!r.cur) return false;
        r.classes[r.cur].progress = bag;
        this.write(p);
        return true;
    },
    onClassChange(fn) {
        this.changeFns.push(fn);
    },
    onClassEvent(fn) {
        this.eventFns.push(fn);
    },
    emitClassEvent(p, type, data) {
        for (const fn of this.eventFns) fn(p, type, data);
    },
    activeAbilities: () => [],
    passiveAbility: () => undefined,
    join(p, id) {
        const r = this.rec(p);
        const old = r.cur;
        r.cur = id;
        r.classes[id] ??= { xp: 0, unlocked: {}, progress: {} };
        this.write(p);
        for (const fn of this.changeFns) fn(p, old, id);
    },
    bag(p, id = this.getClassId(p)) {
        return this.rec(p).classes[id]?.progress;
    },
};
globalThis.__classStub = stub;

// --- the pack -----------------------------------------------------------------------------------
const { addStat } = await import("../../BP/scripts/core/stats.js");
const { addMoney, getMoney, onMoneyChange } = await import("../../BP/scripts/core/money.js");
const { setGen } = await import("../../BP/scripts/gens/storage.js");
const clock = await import("../../BP/scripts/quests/clock.js");
const cq = await import("../../BP/scripts/classes/quests.js");
const logic = await import("../../BP/scripts/classes/quests_logic.js");

const at = (y, mo, d, h) => new Date(y, mo - 1, d, h, 0, 0, 0).getTime();
let T = at(2026, 9, 26, 12);
clock.setClock(() => T);
__harness.fireStartup();
__harness.fireWorldLoad();
cq.initClassQuests();

const dim = __harness.dimension();
const reasons = [];
onMoneyChange((ev) => reasons.push(ev.reason));

const effectsOf = new Map();
function newPlayer(name) {
    const p = __harness.addPlayer({ name });
    const list = [];
    effectsOf.set(p.id, list);
    p.addEffect = (effect, duration, options) => list.push({ effect, duration, options });
    return p;
}
let spot = 0;
function kill(killer, typeId, extra = {}) {
    __harness.fireAfter("entityDie", { deadEntity: { typeId, id: `e${++spot}`, ...extra }, damageSource: { cause: "entityAttack", damagingEntity: killer } });
}
function brk(player, id, pos = { x: ++spot, y: 64, z: 3 }) {
    __harness.fireAfter("playerBreakBlock", { player, dimension: dim, block: { location: pos, dimension: dim }, brokenBlockPermutation: { type: { id } } });
}
function placeAt(player, pos, typeId = "minecraft:stone") {
    __harness.fireAfter("playerPlaceBlock", { player, dimension: dim, block: { typeId, location: pos, dimension: dim } });
}
const tick = (n = 1) => assert.deepEqual(__harness.runTicks(n), [], "no exceptions");
const sweep = () => tick(20);
const cur = (p) => stub.bag(p).i;
const said = (p, part) => p.messages.some((m) => m.includes(part));
// Fire whatever event completes one unit of a bounty's objective.
function work(p, obj) {
    if (obj.type === "kill") kill(p, obj.target);
    else if (obj.type === "mine") brk(p, obj.target.includes(":") ? obj.target : `minecraft:${obj.target}`);
}

const hero = newPlayer("Hero");
const rival = newPlayer("Rival");

test("joining a class rolls three bounties for today and tells the first quest", () => {
    stub.join(hero, "testa");
    tick(1);
    const bag = stub.bag(hero);
    assert.equal(bag.i, "testa_1_1");
    assert.equal(bag.k, logic.dayKey());
    assert.equal(bag.b.length, 3);
    assert.equal(new Set(bag.b.map((b) => b.i)).size, 3, "three different bounties");
    for (const b of bag.b) assert.ok(TESTA.bounties.some((d) => d.id === b.i), `${b.i} comes from the class list`);
    assert.ok(said(hero, "Your story begins") && said(hero, "Zombie Cull"), "the first quest is told");
});

test("quest order: only the current quest moves; a kill needs the right mob and a player killer", () => {
    addStat(hero, "sold", 10);
    brk(hero, "minecraft:stone");
    sweep();
    assert.equal(cur(hero), "testa_1_1");
    assert.equal(stub.bag(hero).p ?? 0, 0, "later quests' events do nothing yet");
    kill(hero, "minecraft:cow");
    __harness.fireAfter("entityDie", { deadEntity: { typeId: "minecraft:zombie" }, damageSource: { cause: "fall" } });
    kill(rival, "minecraft:zombie"); // rival is classless
    assert.equal(stub.bag(hero).p ?? 0, 0);
    const money = getMoney(hero);
    kill(hero, "minecraft:zombie");
    assert.equal(stub.bag(hero).p, 1);
    kill(hero, "minecraft:zombie");
    assert.equal(cur(hero), "testa_1_2", "advanced to the next quest");
    assert.equal(stub.bag(hero).p, 0);
    assert.equal(getMoney(hero) - money, 100, "quest money paid");
    assert.deepEqual(stub.xp.at(-1), ["testa", 10], "class XP paid");
    assert.equal(reasons.at(-1), "classquest", "money is labelled classquest");
    assert.equal(stub.disk(hero).classes.testa.progress.i, "testa_1_2", "the advance is written at once");
    assert.ok(said(hero, "Quest complete: §fZombie Cull") && said(hero, "Next: §fMonster Hunt"));
});

test("kill hostile: listed hostile mobs and the monster family count, passive mobs do not", () => {
    kill(hero, "minecraft:pig");
    kill(hero, "custom:bunny", { getComponent: () => ({ hasTypeFamily: () => false }) });
    assert.equal(stub.bag(hero).p ?? 0, 0);
    kill(hero, "minecraft:skeleton");
    assert.equal(stub.bag(hero).p, 1);
    kill(hero, "custom:ghoul", { getComponent: (id) => (id === "minecraft:type_family" ? { hasTypeFamily: (f) => f === "monster" } : undefined) });
    assert.equal(cur(hero), "testa_1_3");
});

test("mine a block id: placed blocks do not count, a gen standing there does, other blocks do not", () => {
    const pos = { x: 500, y: 64, z: 5 };
    placeAt(hero, pos);
    brk(hero, "minecraft:stone", pos);
    brk(hero, "minecraft:gravel");
    assert.equal(stub.bag(hero).p ?? 0, 0, "a placed block and a different block do not count");
    const genPos = { x: 501, y: 64, z: 5 };
    placeAt(hero, genPos);
    setGen(dim, genPos, { t: "stone", o: "someone-else", n: "Else" });
    brk(hero, "minecraft:stone", genPos);
    assert.equal(stub.bag(hero).p, 1, "a gen block always counts");
    brk(hero, "minecraft:stone");
    assert.equal(cur(hero), "testa_1_4");
});

test("mine gen: counted from the mined stat gens/mine.js keeps (only while in a class)", () => {
    addStat(hero, "mined", 2);
    sweep();
    assert.equal(stub.bag(hero).p, 2);
    addStat(hero, "mined", 1);
    sweep();
    assert.equal(cur(hero), "testa_1_5");
});

test("earn: positive money that counts as earned; transfers do not; act I end grants ability2 once", async () => {
    addMoney(hero, 1000, false); // a /pay transfer, a refund, a reward
    tick(2);
    assert.equal(stub.bag(hero).p ?? 0, 0, "money that is not earned does not count");
    addMoney(hero, 60);
    tick(2);
    assert.equal(stub.bag(hero).p, 60);
    const titles = hero.hud.titles.length;
    const unlocks = stub.unlocks.length;
    addMoney(hero, 40);
    tick(2);
    assert.equal(cur(hero), "testa_2_1", "act II starts");
    assert.deepEqual(stub.unlocks.slice(unlocks), [["testa", "ability2"]], "the ladder rung, exactly once");
    const t = hero.hud.titles.slice(titles);
    assert.ok(t.some((x) => x.text.includes("Act I Complete") && x.options.subtitle.includes("First Steps")), "act celebration title");
    assert.ok(said(hero, "Act two walks the long road."), "the next act's story is told");
    tick(100); // the scoreboard pause ends
});

test("sell, ability, visit_shrine and playtime objectives", () => {
    addStat(hero, "sold", 4);
    sweep();
    assert.equal(stub.bag(hero).p, 4);
    addStat(hero, "sold", 1);
    sweep();
    assert.equal(cur(hero), "testa_2_2");

    stub.emitClassEvent(hero, "ability", { id: "testa_a1" });
    stub.emitClassEvent(hero, "level", { id: "testa", level: 2 }); // other class events are ignored
    tick(1);
    assert.equal(stub.bag(hero).p, 1);
    stub.emitClassEvent(hero, "ability", { id: "testa_a1" });
    tick(1);
    assert.equal(cur(hero), "testa_2_3");

    stub.emitClassEvent(hero, "visit_shrine", { id: "testa" });
    tick(1);
    assert.equal(cur(hero), "testa_2_3", "the wrong shrine does not count");
    stub.emitClassEvent(hero, "visit_shrine", { id: "testb" });
    tick(1);
    assert.equal(cur(hero), "testa_2_4");

    addStat(hero, "playtime", 119);
    sweep();
    assert.equal(cur(hero), "testa_2_4", "1 min 59 s is not 2 minutes");
    addStat(hero, "playtime", 1);
    sweep();
    assert.equal(cur(hero), "testa_2_5");
});

test("place_gen: a new gen the player owns counts", () => {
    setGen(dim, { x: 600, y: 64, z: 5 }, { t: "stone", o: hero.id, n: hero.name });
    sweep();
    assert.equal(cur(hero), "testa_2_6");
});

test("bounties pay money + XP + a clamped perk once, and count toward the bounty objective", () => {
    const bag = stub.bag(hero);
    const expected = {
        testa_b1: { effect: "speed", duration: 1200, amp: 0 },
        testa_b2: { effect: "haste", duration: 12000, amp: 1 }, // 999 s / V clamped to 600 s / II
        testa_b3: undefined, // levitation is not a stat effect: no perk
        testa_b4: { effect: "strength", duration: 600, amp: 1 },
    };
    const first = bag.b[0];
    const def = TESTA.bounties.find((d) => d.id === first.i);
    const money = getMoney(hero);
    const effects = effectsOf.get(hero.id);
    const e0 = effects.length;
    for (let i = 0; i < def.objective.count; i++) work(hero, def.objective);
    assert.equal(first.c, 1, "bounty done");
    assert.equal(getMoney(hero) - money, def.reward.money + 100, "the bounty, then the bounty quest it finished");
    assert.deepEqual(reasons.slice(-2), ["classbounty", "classquest"]);
    assert.deepEqual(stub.xp.slice(-2), [["testa", def.reward.xp], ["testa", 10]]);
    const want = expected[def.id];
    const got = effects.slice(e0);
    if (want) assert.deepEqual(got.map((e) => [e.effect, e.duration, e.options.amplifier]), [[want.effect, want.duration, want.amp]]);
    else assert.equal(got.length, 0);
    assert.equal(bag.n, 1);
    assert.equal(cur(hero), "testa_2_7", "the bounty finished the bounty quest");
    // Done for today: doing it again pays nothing.
    const again = getMoney(hero);
    work(hero, def.objective);
    work(hero, def.objective);
    assert.equal(getMoney(hero), again);
    // The other two, for the perk rules.
    for (const b of bag.b.slice(1)) {
        const d = TESTA.bounties.find((x) => x.id === b.i);
        const before = effects.length;
        for (let i = 0; i < d.objective.count; i++) work(hero, d.objective);
        assert.equal(b.c, 1, `${d.id} done`);
        const w = expected[d.id];
        const g = effects.slice(before);
        if (w) assert.deepEqual(g.map((e) => [e.effect, e.duration, e.options.amplifier]), [[w.effect, w.duration, w.amp]]);
        else assert.equal(g.length, 0, `${d.id} gives no perk`);
    }
    assert.equal(bag.n, 3);
    assert.ok(said(hero, "Every bounty is done for today"));
});

test("kill player (no self-kill, no farming the same victim); the last act grants weapon + passive and celebrates", () => {
    stub.join(rival, "testb");
    tick(1);
    kill(hero, "minecraft:player", { id: hero.id });
    assert.equal(stub.bag(hero).p ?? 0, 0, "killing yourself is not a kill");
    const unlocks = stub.unlocks.length;
    const titles = hero.hud.titles.length;
    __harness.clearWorldMessages();
    kill(hero, "minecraft:player", { id: rival.id });
    assert.equal(stub.bag(hero).p, 1);
    kill(hero, "minecraft:player", { id: rival.id });
    assert.equal(stub.bag(hero).p, 1, "the same victim again within two minutes does not count");
    assert.equal(stub.unlocks.length, unlocks);
    kill(hero, "minecraft:player", { id: "player:Third" });
    const bag = stub.bag(hero);
    assert.equal(bag.a, 2, "past the last act");
    assert.equal(bag.i, undefined);
    assert.deepEqual(stub.unlocks.slice(unlocks), [["testa", "weapon"], ["testa", "passive"]]);
    assert.ok(hero.hud.titles.slice(titles).some((x) => x.text.includes("Tester") && x.options.subtitle.includes("questline complete")));
    assert.ok(__harness.worldMessages().some((m) => m.includes("Hero") && m.includes("questline")), "announced");
    // Nothing moves once the story is done; bounties still work.
    kill(hero, "minecraft:zombie");
    assert.equal(stub.bag(hero).a, 2);
    tick(100);
});

test("daily bounties re-roll at the server's day line; yesterday's leftovers come first", () => {
    const bag = stub.bag(hero);
    const oldKey = bag.k;
    const yesterday = bag.b.map((b) => b.i);
    const unused = TESTA.bounties.map((d) => d.id).filter((id) => !yesterday.includes(id));
    T = at(2026, 9, 26, 23);
    sweep();
    assert.deepEqual(stub.bag(hero).b.map((b) => b.i), yesterday, "same day: no re-roll");
    T = at(2026, 9, 27, 0) + 60000; // just past midnight (quests/ reset hour 0)
    sweep();
    const now = stub.bag(hero);
    assert.equal(now.k, logic.dayKey());
    assert.notEqual(now.k, oldKey);
    assert.equal(now.b.length, 3);
    for (const id of unused) assert.ok(now.b.some((b) => b.i === id), `${id} (not offered yesterday) is offered today`);
    assert.ok(now.b.every((b) => !b.c && !b.p), "fresh progress");
    assert.ok(said(hero, "New bounties are posted"));
});

test("progress survives a rejoin (written on leave), bounties included", () => {
    const p = newPlayer("Returner");
    stub.join(p, "testa");
    tick(1);
    kill(p, "minecraft:zombie");
    assert.equal(stub.bag(p).p, 1);
    assert.notEqual(stub.disk(p).classes.testa.progress.p, 1, "not written yet (batched)");
    const rolled = stub.bag(p).b.map((b) => b.i);
    __harness.fireBefore("playerLeave", { player: p });
    __harness.removePlayer(p);
    stub.cache.delete(p.id); // CORE drops its cache on leave
    assert.equal(stub.disk(p).classes.testa.progress.p, 1, "written on the way out");
    __harness.rejoinPlayer(p);
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    tick(1);
    assert.equal(stub.bag(p).i, "testa_1_1");
    assert.equal(stub.bag(p).p, 1);
    assert.deepEqual(stub.bag(p).b.map((b) => b.i), rolled);
    kill(p, "minecraft:zombie");
    assert.equal(stub.bag(p).i, "testa_1_2");
});

test("switching class keeps each class's progress and never hands one class's work to another", () => {
    const p = newPlayer("Switcher");
    stub.join(p, "testa");
    tick(1);
    kill(p, "minecraft:zombie");
    assert.equal(stub.bag(p, "testa").p, 1);
    stub.join(p, "testb");
    tick(1);
    assert.equal(stub.bag(p).i, "testb_1_1");
    assert.equal(stub.bag(p).b[0].i, "testb_b1", "the new class's own bounty list");
    addStat(p, "mined", 2);
    sweep();
    kill(p, "minecraft:zombie"); // testa's quest, but testa is not the class now
    assert.equal(stub.bag(p, "testb").p, 2);
    assert.equal(stub.bag(p, "testa").p, 1, "the old class did not move");
    stub.join(p, "testa");
    tick(1);
    addStat(p, "mined", 7); // mined while back in testa: testb's gen quest must never see it
    sweep();
    kill(p, "minecraft:zombie");
    assert.equal(stub.bag(p).i, "testa_1_2", "testa carried on from 1/2");
    stub.join(p, "testb");
    tick(1);
    assert.equal(stub.bag(p).i, "testb_1_1");
    assert.equal(stub.bag(p).p, 2, "testb kept its progress, and nothing mined as testa");
    assert.ok(said(p, "You pick up where you left off"));
    stub.join(p, "testa");
    tick(1);
    assert.equal(stub.bag(p).i, "testa_1_2", "testa kept its progress");
});

test("screens: quest story + progress + rewards, completed list, bounties with the re-roll timer", async () => {
    const p = newPlayer("Reader");
    let seen = __uiHarness.discover(p);
    await cq.openClassQuests(p);
    assert.ok((await seen).body.includes("not joined a class"), "classless players are pointed at the shrines");
    stub.join(p, "testa");
    tick(1);
    kill(p, "minecraft:zombie");
    kill(p, "minecraft:zombie");
    kill(p, "minecraft:skeleton");
    seen = __uiHarness.discover(p);
    await cq.openClassQuests(p, () => {});
    let form = await seen;
    for (const part of ["Act I - First Steps", "Act one begins in the rain.", "Monster Hunt", "The tale of Monster Hunt.", "Slay 2 hostile mobs", "§f1§7/§f2", "$100", "+10 class XP"]) {
        assert.ok(form.body.includes(part), `quest screen shows ${part}`);
    }
    const texts = form.buttons.map((b) => b.text ?? "");
    assert.ok(texts.some((t) => t.includes("Completed")) && texts.some((t) => t.includes("Bounties")) && texts.some((t) => t.includes("Back")));
    seen = __uiHarness.discover(p);
    await cq.openCompletedQuests(p);
    form = await seen;
    assert.ok(form.body.includes("Zombie Cull") && form.body.includes("The tale of Zombie Cull."));
    seen = __uiHarness.discover(p);
    await cq.openClassBounties(p);
    form = await seen;
    assert.ok(form.body.includes("new ones in"), "re-roll timer");
    for (const b of stub.bag(p).b) assert.ok(form.body.includes(TESTA.bounties.find((d) => d.id === b.i).name));
    // A finished questline says so.
    seen = __uiHarness.discover(hero);
    await cq.openClassQuests(hero);
    assert.ok((await seen).body.includes("Questline complete"));
    // A real click-through: quests -> bounties -> back -> close.
    __uiHarness.pick(p, "§lBounties§r\n§8" + `${stub.bag(p).b.filter((b) => b.c).length}/3 done today`);
    __uiHarness.respond(p, { canceled: true });
    await cq.openClassQuests(p);
    assert.equal(__uiHarness.takeUnansweredFailure(), null);
});

await run();

// Bosses, DROPS CORE (BP/scripts/bosses/: data.js, tracker.js, payout.js, config.js, admin.js, index.js):
// the form chains checked against the boss entity JSON, damage tracked per fight across every form
// (melee, projectile owners, ability shots and wolves, no overkill credit), one payout per fight at the
// last form's death / the death prop / a death with no next form, the shares (multi-player, the 3%
// floor, max(1, round(pool * share))), each player's OWN class's dust + beginner items (the real
// loot_data.js), classless money + hint, overflow at the feet, offline contributors skipped, bosses of a
// kind side by side (woken, summoned: separate fights; a death prop or a missed spawn event touches only
// its own), the admin screen (per-boss pool, money, on/off) and its place in the admin tree. From ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses.test.mjs
// NOT covered: the engine's real event order around a transformation (both orders tested), the boss
// entities' own behaviour, and a script reload mid-fight (damage is in memory: that fight pays nobody).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const data = await import(`${S}bosses/data.js`);
const tracker = await import(`${S}bosses/tracker.js`);
const config = await import(`${S}bosses/config.js`);
const admin = await import(`${S}bosses/admin.js`);
const loot = await import(`${S}bosses/loot_data.js`);
const state = await import(`${S}classes/state.js`);
const safety = await import(`${S}classes/abilities_safety.js`);
const { DUST_ID } = await import(`${S}classes/forge_data.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { getMoney } = await import(`${S}core/money.js`);
const { buttonText } = await import(`${S}core/ui.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { adminTree } = await import(`${S}menus_admin.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
for (const c of CLASSES) H.setMaxStack(DUST_ID(c.id), 64);

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const OW = "minecraft:overworld";
let spot = 0; // every test fights far from the last one

function join(name, classId, op = false) {
    const p = H.addPlayer({ name, op, location: { x: spot, y: 65, z: 0 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    H.runTicks(2);
    inv(p).clearAll(); // the class sigil and the like: only the boss drops are counted below
    p.messages.length = 0;
    return p;
}
const micro = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
};
async function settle(ticks = 2) {
    for (let i = 0; i < 3; i++) {
        await micro();
        H.runTicks(ticks);
    }
    await micro();
}
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    const warns = H.getWarnings().filter((w) => String(w).includes("bosses"));
    assert.deepEqual(warns, [], `${label} bosses warnings`);
    ui.clear();
}
const inv = (p) => p.getComponent("minecraft:inventory").container;
const slots = (p) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i));
const count = (p, id) => slots(p).reduce((n, s) => n + (s?.typeId === id ? s.amount : 0), 0);
const dust = (p, classId) => count(p, DUST_ID(classId));
const anyDust = (p) => CLASSES.reduce((n, c) => n + dust(p, c.id), 0);
const said = (p, re) => p.messages.some((m) => re.test(m.replace(/§./g, "")));
const nonDust = (p) => slots(p).filter((s) => s && !s.typeId.startsWith("sg:dust_"));
// Beginner-item rolls in these stacks: two random rolls of one entry stack into ONE slot, so count by amount.
const entryOf = (table, s) => table.find((x) => x.id === s.typeId && String(s.nameTag ?? "").endsWith(x.name));
const rollsIn = (stacks, table) => stacks.reduce((n, s) => n + s.amount / (entryOf(table, s)?.amount ?? NaN), 0);

// A boss form with a health component (the mock's entities have none).
function form(typeId, at, hp) {
    const e = H.spawnEntity(typeId, OW, at);
    const max = hp ?? 100;
    e.__hp = { currentValue: max, effectiveMax: max };
    e.getComponent = (id) => (id === "minecraft:health" ? e.__hp : undefined);
    return e;
}
function hit(entity, source, damage) {
    entity.__hp.currentValue = Math.max(0, entity.__hp.currentValue - damage);
    H.fireAfter("entityHurt", { hurtEntity: entity, damage, damageSource: { cause: "entityAttack", ...source } });
}
const by = (player) => ({ damagingEntity: player });
function die(entity) {
    entity.isValid = false;
    H.fireAfter("entityDie", { deadEntity: entity, damageSource: { cause: "entityAttack" } });
}
/** The engine's transformation: the old entity goes, a new one of `typeId` appears where it stood. */
function transform(from, typeId, hp) {
    from.isValid = false;
    const to = form(typeId, from.location, hp);
    H.fireAfter("entitySpawn", { entity: to, cause: "Transformed" });
    return to;
}
function arena() {
    spot += 500;
    return { x: spot, y: 65, z: 0 };
}
/** Kill a form: hits from `plan` [[player, damage], ...] until its health is gone, then its death. */
function fight(entity, plan) {
    for (const [p, d] of plan) hit(entity, by(p), d);
    die(entity);
}

// -------------------------------------------------------------------------------------------------
/** tnt: / sg: entity id -> its "into" transformations, for the entity files under `dir`. `strict`: one file per id. */
function entityFiles(dir, strict, out = new Map()) {
    for (const n of existsSync(dir) ? readdirSync(dir) : []) {
        const f = pathJoin(dir, n);
        if (statSync(f).isDirectory()) entityFiles(f, strict, out);
        else if (n.endsWith(".json")) {
            const text = readFileSync(f, "utf8");
            const id = /"identifier"\s*:\s*"([^"]+)"/.exec(text)?.[1];
            if (!/^(tnt|sg):/.test(id ?? "") || (out.has(id) && !strict)) continue;
            assert.ok(!out.has(id), `${id}: a second entity file, ${f}`);
            out.set(id, [...text.matchAll(/"into"\s*:\s*"([^"]+)"/g)].map((m) => m[1]));
        }
    }
    return out;
}

test("data: every form has an entity file IN THE PACK, the chains match its transformations, BOSS_IDS = last forms", () => {
    const files = entityFiles(pathJoin(ROOT, "BP/entities"), true); // the pack only: what the game loads
    const source = entityFiles(pathJoin(ROOT, "../bosses/be/all bosses BE/entities"), false); // a cross-check, when unpacked
    for (const b of data.BOSSES) {
        const all = [...b.fight, ...b.between, ...b.props, ...b.sealed];
        for (const id of all) {
            assert.ok(files.has(id), `${id} has an entity file under BP/entities`);
            if (source.has(id)) assert.deepEqual(files.get(id), source.get(id), `${id}: the pack's transformations = the add-on's`);
        }
        const is = (id, kinds) => kinds.includes(data.formOf(id)?.kind) && data.formOf(id).boss === b;
        const last = b.fight.at(-1);
        for (const id of b.fight) {
            const into = files.get(id);
            // every form but a last one with no death prop (the Hollow Wraith just dies) turns into the next
            if (id !== last || b.props.length) assert.ok(into.length > 0, `${id} transforms on death`);
            else assert.deepEqual(into, [], `${id} has no death prop to turn into`);
            for (const t of into) assert.ok(is(t, id === last ? ["between", "prop"] : ["between", "fight"]), `${id} -> ${t}`);
        }
        for (const id of b.between) for (const t of files.get(id)) assert.ok(is(t, ["fight", "prop"]), `${id} -> ${t}`);
        for (const id of b.sealed) for (const t of files.get(id)) assert.ok(is(t, ["sealed", "fight"]), `${id} -> ${t}`);
        // chainOf / prev / next are exactly the entity JSON's transformations, sealed start to prop
        const chain = data.chainOf(b);
        assert.equal(new Set(chain).size, all.length, `${b.name}: the chain holds every form once`);
        chain.forEach((id, i) => {
            if (i + 1 < chain.length) assert.deepEqual(files.get(id), [chain[i + 1]], `${id} -> ${chain[i + 1]}`);
            assert.equal(data.formOf(id).prev, chain[i - 1], `${id}.prev`);
            assert.equal(data.formOf(id).next, chain[i + 1], `${id}.next`);
        });
        // the ENTRY form (first fight form) is reached only from a sealed form: never out of a running fight
        const entry = b.fight[0];
        assert.ok(data.formOf(entry).entry && b.fight.slice(1).every((id) => !data.formOf(id).entry), `${b.name}: entry flag`);
        for (const [from, into] of files) if (into.includes(entry)) assert.equal(data.formOf(from)?.kind, "sealed", `${from} -> ${entry}`);
        // walking the chain from the first fight form meets every fight form, in order, and ends in a prop
        const seen = [];
        for (let id = b.fight[0], n = 0; id && n < 20; n++) {
            const k = data.formOf(id)?.kind;
            if (k === "fight") seen.push(id);
            if (k === "prop") break;
            id = files.get(id)?.[0];
        }
        assert.deepEqual(seen, b.fight, `${b.name}: the chain walks every fight form`);
    }
    assert.deepEqual(data.BOSS_IDS, ["tnt:lord_demon_v2", "tnt:golem_shadow", "tnt:boss_enderman_luva", "sg:boss_wraith", "sg:boss_colossus"]);
    assert.deepEqual(data.bossById("ender_warlord").sealed, ["tnt:pedra", ...[1, 2, 3, 4, 5, 6].map((n) => `tnt:pedra_${n}`)], "the portal stone chain");
    assert.equal(data.bossById("demon_lord").name, "Demon King", "the name the items, lang and eggs use");
    assert.ok(data.TRANSFORM_RADIUS > 0 && data.TRANSFORM_RADIUS <= 8 && data.TRANSFORM_RADIUS < data.LINK_RADIUS, "a transformation links only where the old form stood");
    const pools = data.BOSSES.map((b) => b.pool);
    assert.equal(Math.min(...pools), 12, "weakest ~12");
    assert.equal(Math.max(...pools), data.bossById("seedstone_colossus").pool, "the strongest pool is the Seedstone Colossus's");
});

test("data: shares, the 3% floor and max(1, round(pool * share))", () => {
    const s = data.sharesOf(new Map([["a", 60], ["b", 38], ["c", 2], ["d", 0]]));
    assert.deepEqual(s.map((e) => [e.id, e.rank]), [["a", 1], ["b", 2], ["c", 3]], "no-damage players left out");
    assert.equal(s[0].share, 0.6);
    assert.equal(data.dustFor(12, 0.6), 7);
    assert.equal(data.dustFor(12, 0.03), 1, "a 3% share still gets one");
    assert.equal(data.dustFor(40, 0.029), 0, "under 3%: nothing");
    assert.equal(data.dustFor(40, 1), 40);
    assert.equal(data.moneyFor(1200, 0.5), 600);
    assert.equal(data.moneyFor(1200, 0.03), 36);
    assert.equal(data.moneyFor(500, 0.03), data.MIN_MONEY, "a small share still gets the minimum");
    assert.equal(data.moneyFor(1200, 0.01), 0);
});

test("Demon Lord, 3 players: damage carries over both forms, each gets their OWN class's drops, once", async () => {
    const at = arena();
    const a = join("Ash", "ironroot");
    const b = join("Bree", "galeborn");
    const c = join("Cato", "starwright"); // a paid class: exactly the same rules
    let boss = form("tnt:lord_demon", at);
    fight(boss, [[a, 30], [b, 20], [c, 10], [a, 40]]); // phase 1: a 70, b 20, c 10
    const f = tracker.fightOfEntity(boss);
    assert.ok(f && f.closedAt === undefined, "a fight is open after phase 1");
    boss = transform(boss, "tnt:lord_demon_trasformar", 1158);
    H.runTicks(200); // the 10 s cutscene: longer than the grace, the fight must not end here
    assert.equal(f.closedAt, undefined, "the transformation kept the fight open");
    assert.equal(anyDust(a) + anyDust(b) + anyDust(c), 0, "nothing paid mid-fight");
    boss = transform(boss, "tnt:lord_demon_v2");
    assert.equal(tracker.fightOfEntity(boss), f, "phase 2 joins the same fight");
    fight(boss, [[b, 50], [c, 30], [a, 20]]); // totals: a 90, b 70, c 40 (of 200)
    assert.ok(f.closedAt !== undefined, "the last form's death ends the fight");
    assert.deepEqual([dust(a, "ironroot"), dust(b, "galeborn"), dust(c, "starwright")], [5, 4, 2], "12 * 45% / 35% / 20%");
    assert.equal(dust(a, "galeborn") + dust(a, "starwright") + dust(b, "ironroot") + dust(c, "ironroot"), 0, "only their own class's dust");
    // beginner items: loot_data's rolls, from their own class's table
    for (const [p, id, share] of [[a, "ironroot", 0.45], [b, "galeborn", 0.35], [c, "starwright", 0.2]]) {
        const got = nonDust(p);
        assert.equal(rollsIn(got, loot.BEGINNER_TABLES[id]), loot.rollCount(share), `${p.name}: ${loot.rollCount(share)} beginner roll(s)`);
        const ids = new Set(loot.BEGINNER_TABLES[id].map((e) => e.id));
        for (const s of got) assert.ok(ids.has(s.typeId), `${p.name}: ${s.typeId} is from the ${id} table`);
    }
    assert.ok(said(a, /Demon King slain!.*45%.*#1 of 3.*5 Ironroot Dust/), "a's summary");
    assert.ok(said(c, /20%.*#3 of 3.*2 Starwright Dust/), "c's summary");
    assert.equal(a.messages.filter((m) => m.includes("slain!")).length, 1, "one summary each");
    // the death prop and a repeated death pay nothing more
    const before = [dust(a, "ironroot"), dust(b, "galeborn"), dust(c, "starwright")];
    transform(boss, "tnt:lord_demon_morte", 1158);
    die(boss);
    H.runTicks(100);
    assert.deepEqual([dust(a, "ironroot"), dust(b, "galeborn"), dust(c, "starwright")], before, "no double payout");
    assert.equal(a.messages.filter((m) => m.includes("slain!")).length, 1);
    clean();
});

test("the death prop can come first: it pays, the last form's death after it pays nothing", () => {
    const at = arena();
    const a = join("Dex", "hushblade");
    const golem = form("tnt:golem_shadow", at, 600);
    hit(golem, by(a), 100);
    transform(golem, "tnt:golem_shadow_morte", 1158); // spawn event before the death event
    assert.equal(dust(a, "hushblade"), 24, "solo: the Shadow Golem's whole pool");
    die(golem);
    H.runTicks(100);
    assert.equal(dust(a, "hushblade"), 24, "paid once");
    clean();
});

test("Ender Warlord: five weapon forms, one fight, paid at the last form (the chest pays nothing more)", () => {
    const at = arena();
    const a = join("Eve", "gapwalker");
    const b = join("Fin", "cinderscribe");
    const chain = data.bossById("ender_warlord");
    let boss = form(chain.fight[0], at);
    let f;
    for (let i = 0; i < chain.fight.length; i++) {
        fight(boss, [[a, 60], [b, 40]]);
        f ??= tracker.fightOfEntity(boss);
        if (i === chain.fight.length - 1) break;
        assert.equal(f.closedAt, undefined, `still open after form ${i + 1}`);
        boss = transform(transform(boss, chain.between[i], 1158), chain.fight[i + 1]);
        assert.equal(tracker.fightOfEntity(boss), f, `form ${i + 2} joins the fight`);
    }
    assert.ok(f.closedAt !== undefined);
    assert.deepEqual([dust(a, "gapwalker"), dust(b, "cinderscribe")], [24, 16], "40 * 60% / 40%");
    transform(transform(boss, "tnt:boss_trocar_arma_6", 1158), "tnt:bau", 1158);
    H.runTicks(100);
    assert.deepEqual([dust(a, "gapwalker"), dust(b, "cinderscribe")], [24, 16], "the chest pays nothing more");
    clean();
});

test("a fight form that dies without a next form is the end (after the grace), and pays once", () => {
    const at = arena();
    const a = join("Gil", "hollowborn");
    const boss = form("tnt:lord_demon", at);
    fight(boss, [[a, 100]]);
    H.runTicks(data.DEATH_GRACE_TICKS - 5);
    assert.equal(dust(a, "hollowborn"), 0, "waits for a next form first");
    H.runTicks(10);
    assert.equal(dust(a, "hollowborn"), 12, "no next form came: the whole pool");
    H.runTicks(200);
    assert.equal(dust(a, "hollowborn"), 12);
    clean();
});

test("the 3% floor: a sliver of damage gets no drops, and a line saying so", () => {
    const at = arena();
    const a = join("Hal", "ironroot");
    const b = join("Ivo", "galeborn");
    const boss = form("tnt:golem_shadow", at, 600);
    fight(boss, [[a, 98], [b, 2]]);
    assert.equal(dust(a, "ironroot"), 24, "round(24 * 0.98)");
    assert.equal(anyDust(b) + nonDust(b).length, 0, "2%: nothing");
    assert.ok(said(b, /2%.*Under 3%, so no drops/), "told why");
    clean();
});

test("the 3% floor: 2.8% is shown as 2%, never a rounded-up 3% next to 'Under 3%'", async () => {
    const { lowPct } = await import(`${S}bosses/payout.js`);
    assert.equal(lowPct(0.028), "2%");
    assert.equal(lowPct(0.0299999), "2%");
    assert.equal(lowPct(0.005), "<1%");
    const at = arena();
    const a = join("Hap", "ironroot");
    const b = join("Ivy", "galeborn");
    const boss = form("tnt:golem_shadow", at, 600);
    fight(boss, [[a, 97.2], [b, 2.8]]);
    assert.equal(anyDust(b) + nonDust(b).length, 0, "2.8%: nothing");
    assert.ok(said(b, /damage: 2% .*Under 3%, so no drops/), "floored share");
    assert.ok(!said(b, /damage: 3%/), "no self-contradicting 3%");
    clean();
});

test("classless: a little money and a hint to choose a class in My Class, no dust", () => {
    const at = arena();
    const a = join("Jo");
    const b = join("Kit", "ironroot");
    const money0 = getMoney(a);
    const boss = form("tnt:golem_shadow", at, 600);
    fight(boss, [[a, 50], [b, 50]]);
    assert.equal(getMoney(a) - money0, 1200, "half of the Shadow Golem's $2400 money pool");
    assert.equal(anyDust(a), 0);
    assert.ok(said(a, /Choose a class in My Class/), "the hint");
    assert.equal(dust(b, "ironroot"), 12, "the member's share is unchanged");
    clean();
});

test("a full inventory: the drops land at the player's feet", () => {
    const at = arena();
    const a = join("Lux", "starwright");
    for (let i = 0; i < inv(a).size; i++) inv(a).setItem(i, new ItemStack("minecraft:stone", 64));
    const boss = form("tnt:golem_shadow", at, 600);
    fight(boss, [[a, 600]]);
    const near = H.dimension(OW)
        .getEntities({ type: "minecraft:item", location: a.location, maxDistance: 1 })
        .map((e) => e.getComponent("minecraft:item").itemStack);
    const dropped = near.filter((s) => s.typeId === DUST_ID("starwright")).reduce((n, s) => n + s.amount, 0);
    assert.equal(dropped, 24, "all the dust dropped");
    assert.equal(near.length - near.filter((s) => s.typeId === DUST_ID("starwright")).length, loot.rollCount(1), "the beginner items too");
    assert.ok(said(a, /Inventory full/));
    clean();
});

test("an offline contributor is skipped; the others' shares stay as earned", () => {
    const at = arena();
    const a = join("Max", "ironroot");
    const b = join("Nia", "galeborn");
    const boss = form("tnt:golem_shadow", at, 600);
    hit(boss, by(a), 50);
    hit(boss, by(b), 50);
    H.removePlayer(b);
    die(boss);
    assert.equal(dust(a, "ironroot"), 12, "half the pool, not all of it");
    assert.equal(anyDust(b), 0, "nothing given to a player who left");
    H.rejoinPlayer(b);
    H.runTicks(10);
    assert.equal(anyDust(b), 0);
    clean();
});

test("credit: arrows by their owner, ability shots and wolves by their caster, overkill capped", () => {
    const at = arena();
    const a = join("Oz", "gapwalker");
    const b = join("Pip", "cinderscribe");
    const c = join("Quin", "hushblade");
    const boss = form("tnt:golem_shadow", at, 600);
    const arrow = H.spawnEntity("minecraft:arrow", OW, at);
    arrow.getComponent = (id) => (id === "minecraft:projectile" ? { owner: a } : undefined);
    hit(boss, { damagingProjectile: arrow }, 100);
    const bolt = H.spawnEntity("sg:ember_bolt", OW, at);
    safety.recordShot(bolt, b.id, 999999);
    bolt.isValid = false; // an ember bolt is gone by the time its hit arrives
    hit(boss, { damagingProjectile: bolt }, 100);
    const wolf = H.spawnEntity("minecraft:wolf", OW, at);
    wolf.setDynamicProperty(safety.OWNER_PROP, c.id);
    hit(boss, { damagingEntity: wolf }, 100);
    hit(boss, { cause: "lava" }, 100); // nobody's
    const f = tracker.fightOfEntity(boss);
    assert.deepEqual([...f.dmg].sort(), [[a.id, 100], [b.id, 100], [c.id, 100]].sort());
    hit(boss, by(a), 5000); // 200 health left: the killing blow counts for 200, not 5000
    assert.equal(f.dmg.get(a.id), 300);
    die(boss);
    // players' damage: a 300, b 100, c 100 (the lava's 100 counts for nobody and is no share)
    assert.deepEqual([dust(a, "gapwalker"), dust(b, "cinderscribe"), dust(c, "hushblade")], [14, 5, 5], "24 * 60% / 20% / 20%");
    clean();
});

/** Woken the real way: its seal (`<id>_selado`) TRANSFORMS into the first fight form, a new boss. */
const woken = (id, at, hp) => transform(form(`${id}_selado`, at), id, hp);
const off = (at, dx) => ({ x: at.x + dx, y: at.y, z: at.z });
/** A golem's end in the engine's usual order: its death, then its death prop where it stood. */
const slay = (golem, plan) => (fight(golem, plan), transform(golem, "tnt:golem_shadow_morte", 1158));

test("bosses of a kind side by side (woken, summoned): own fights, a death prop ends only its own", () => {
    const at = arena();
    const [a, b, c] = [join("Rae", "ironroot"), join("Sol", "galeborn"), join("Tam", "hushblade")];
    const paid = () => [dust(a, "ironroot"), dust(b, "galeborn"), dust(c, "hushblade")];
    const one = woken("tnt:golem_shadow", at, 600);
    hit(one, by(a), 100);
    const two = woken("tnt:golem_shadow", off(at, 3), 600); // woken right next to a running fight
    hit(two, by(b), 100);
    const three = form("tnt:golem_shadow", off(at, 20), 600);
    H.fireAfter("entitySpawn", { entity: three, cause: "Spawned" }); // a spawn egg or /summon
    hit(three, by(c), 100);
    const fs = [one, two, three].map((g) => tracker.fightOfEntity(g));
    assert.ok(fs.every(Boolean), "each has a fight");
    assert.equal(new Set(fs).size, 3, "none merged into another");
    slay(three, [[c, 500]]); // its prop appears 17-20 blocks from two open fights
    assert.deepEqual(paid(), [0, 0, 24], "three: c alone");
    assert.deepEqual([fs[0].closedAt, fs[1].closedAt], [undefined, undefined], "three's prop ended no other fight");
    H.runTicks(data.CLOSED_KEEP_TICKS + 400); // three's paid fight is let go; one and two still stand
    hit(one, by(a), 100);
    hit(two, by(b), 100);
    assert.deepEqual([one, two].map((g) => tracker.fightOfEntity(g)), fs.slice(0, 2), "still their first fights");
    slay(two, [[b, 400]]);
    assert.deepEqual(paid(), [0, 24, 24], "two: b alone, and its prop 3 blocks from one ends nothing else");
    slay(one, [[a, 400]]);
    assert.deepEqual(paid(), [24, 24, 24], "one: a alone");
    // a boss woken right where an earlier one was just paid is a new fight too
    slay(woken("tnt:golem_shadow", at, 600), [[a, 600]]);
    assert.deepEqual(paid(), [48, 24, 24], "paid again for the new boss");
    H.runTicks(data.CLOSED_KEEP_TICKS + 400);
    assert.deepEqual(paid(), [48, 24, 24], "each golem paid once");
    clean();
});

test("Demon King woken beside another: a missed next-form event never borrows the untouched one", () => {
    const at = arena();
    const [a, b] = [join("Uma", "hollowborn"), join("Val", "starwright")];
    const l1 = woken("tnt:lord_demon", at);
    const l2 = woken("tnt:lord_demon", off(at, 20));
    fight(l1, [[a, 100]]); // and no spawn event for its next form: the grace looks around
    const f1 = tracker.fightOfEntity(l1);
    H.runTicks(data.DEATH_GRACE_TICKS + 5);
    assert.notEqual(tracker.fightOfEntity(l2), f1, "l2, a first form, is not l1's next form");
    assert.equal(dust(a, "hollowborn"), 12, "l1's fight ended with no next form: a alone");
    fight(l2, [[b, 100]]);
    const v2 = transform(transform(l2, "tnt:lord_demon_trasformar", 1158), "tnt:lord_demon_v2");
    fight(v2, [[b, 100]]);
    transform(v2, "tnt:lord_demon_morte", 1158);
    H.runTicks(100);
    assert.deepEqual([dust(a, "hollowborn"), dust(b, "starwright")], [12, 12], "each paid once, alone");
    clean();
});

test("admin: per-boss dust pool, money pool and on/off (Admin > Classes & PvP > Bosses)", async () => {
    const boss = data.bossById("demon_lord");
    const op = join("Una", undefined, true);
    const entry = adminTree(() => {}).find((e) => e.key === "bosses");
    assert.ok(entry, "the Bosses entry is in the admin tree");
    assert.equal(entry.cat, "pvp", "under Classes & PvP");
    const cfg = config.bossConfig(boss.id);
    ui.pick(op, buttonText(`${boss.name}\n§7${cfg.pool} dust a fight`));
    ui.respond(op, { formValues: [true, "30", "500"] });
    ui.respond(op, { canceled: true }); // the list again
    await admin.openBossesAdmin(op, undefined);
    await settle();
    assert.deepEqual(config.bossConfig(boss.id), { on: true, pool: 30, money: 500 });
    // the new pool pays
    const a = join("Vic", "ironroot");
    let at = arena();
    fight(form("tnt:lord_demon_v2", at), [[a, 100]]);
    assert.equal(dust(a, "ironroot"), 30, "the admin's pool");
    // out-of-range values are clamped, junk keeps the old value
    assert.equal(config.setBossConfig(boss.id, { pool: 9999 }).pool, data.POOL_MAX);
    assert.equal(config.setBossConfig(boss.id, { pool: "abc" }).pool, data.POOL_MAX);
    // off: this boss pays nothing
    config.setBossConfig(boss.id, { on: false });
    at = arena();
    fight(form("tnt:lord_demon_v2", at), [[a, 100]]);
    assert.equal(dust(a, "ironroot"), 30, "drops off: nothing");
    // a non-admin cannot save
    const pleb = join("Wes");
    ui.pick(pleb, buttonText(`${boss.name}\n§cdrops off`));
    await admin.openBossesAdmin(pleb, undefined);
    await settle();
    assert.equal(config.bossConfig(boss.id).on, false, "unchanged by a non-admin");
    config.resetBossConfig();
    assert.deepEqual(config.bossConfig(boss.id), { on: true, pool: boss.pool, money: boss.money });
    clean();
});

test("sweep: a paid fight is let go after a while, and a late event for it pays nothing", () => {
    const at = arena();
    const a = join("Xan", "galeborn");
    const boss = form("tnt:golem_shadow", at, 600);
    fight(boss, [[a, 600]]);
    assert.equal(dust(a, "galeborn"), 24);
    H.runTicks(data.CLOSED_KEEP_TICKS + 400);
    assert.equal(tracker.fightOfEntity(boss), undefined, "forgotten");
    die(boss);
    transform(boss, "tnt:golem_shadow_morte", 1158);
    H.runTicks(100);
    assert.equal(dust(a, "galeborn"), 24, "still paid once");
    clean();
});

test("boss kills: +1 for every paid contributor (3% or more, online); a sliver or an offline player gets none", async () => {
    const { getStat } = await import(`${S}core/stats.js`);
    const at = arena();
    const a = join("Kai", "ironroot");
    const b = join("Lux"); // classless: paid in money, counted too
    const c = join("Moe", "galeborn");
    const d = join("Ned", "galeborn");
    const before = [a, b, c, d].map((p) => getStat(p, "bosskills"));
    const boss = form("tnt:golem_shadow", at, 600);
    hit(boss, by(a), 60);
    hit(boss, by(b), 36);
    hit(boss, by(c), 2); // 2%: under the floor
    hit(boss, by(d), 2);
    H.removePlayer(d);
    die(boss);
    const after = [a, b, c].map((p) => getStat(p, "bosskills"));
    assert.deepEqual(after, [before[0] + 1, before[1] + 1, before[2]], "a and b paid, c under 3%");
    H.rejoinPlayer(d);
    H.runTicks(10);
    assert.equal(getStat(d, "bosskills"), before[3], "offline when it fell: not counted");
    clean();
});

await run();

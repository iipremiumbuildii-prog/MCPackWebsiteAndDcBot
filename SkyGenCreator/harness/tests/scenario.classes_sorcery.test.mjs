// Classes, SORCERY weapons: the five classes' sorcery weapon as their class weapon (data_free.js /
// data_paid.js `weapon` + a `gear` rung at act2), casting with it (not with the bow), the relic powers
// (classes/relics.js + relics_data.js: Backstab, Skyburst, Reap, Starlight Mend, Tempest) with their
// safety (team-mates, no-PvP regions, passive mobs, other classes), cooldowns and no chains, the class
// page line, and tools/merge_sorcery.mjs on a temp copy of the RP files. Runs the real classes module;
// QUESTS' files are stubbed (they have their own tests). The sorc item JSONs are not needed: the mock
// accepts any sg: id. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_sorcery.test.mjs
// NOT covered: the 3D models, real arrow flight and the engine's hurt cooldown (the extra damage's
// 10-tick wait is only checked for its timing), trusted-on-plot allies (plots are not set up here).
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join as pjoin } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const HOOK = `
let stub = "";
export function initialize(d) { stub = (d && d.stub) || ""; }
export async function resolve(spec, ctx, next) {
    if (spec === "./quests.js" && ctx.parentURL && ctx.parentURL.includes("/BP/scripts/classes/")) {
        return { url: "data:text/javascript," + encodeURIComponent(stub), shortCircuit: true };
    }
    return next(spec, ctx);
}`;
const QUESTS_STUB = `
export function initClassQuests() {}
export function openClassQuests(player, back) { return back?.(); }
export function openClassBounties(player, back) { return back?.(); }`;
register(`data:text/javascript,${encodeURIComponent(HOOK)}`, import.meta.url, { data: { stub: QUESTS_STUB } });

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
await import("../../BP/scripts/classes/index.js");
const S = "../../BP/scripts/";
const state = await import(`${S}classes/state.js`);
const relics = await import(`${S}classes/relics.js`);
const { relicFor, relicText } = await import(`${S}classes/relics_data.js`);
const { classPage } = await import(`${S}classes/shrines.js`);
const { classById } = await import(`${S}classes/data.js`);
const { PROJ_TAG } = await import(`${S}classes/abilities_safety.js`);
const { markOf, setMark } = await import(`${S}classes/abilities_passive.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const teams = await import(`${S}social/teams.js`);
const { createRegion, setFlag } = await import(`${S}world/regions.js`);
const { mergeSorcery } = await import("../../tools/merge_sorcery.mjs");

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OW = "minecraft:overworld";
const dim = H.dimension();
const W = { hushblade: "sg:sorc_blade", gapwalker: "sg:sorc_bow", hollowborn: "sg:sorc_scythe", starwright: "sg:sorc_staff", galeborn: "sg:sorc_axe" };
const events = [];
state.onClassEvent((player, type, data) => events.push({ name: player.name, type, data }));
// A no-PvP zone at x 3000..3100 (the region flag plots use for "No PvP on this plot").
createRegion("sorc_nopvp", OW, { x: 3000, y: -64, z: -100 }, { x: 3100, y: 319, z: 100 });
setFlag("sorc_nopvp", "pvp", false);

// --- helpers ------------------------------------------------------------------------------------------
const flush = async () => {
    for (let i = 0; i < 60; i++) await Promise.resolve();
};
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    ui.clear();
}
function watch(e) {
    e.__calls = [];
    for (const name of ["applyDamage", "addEffect"]) {
        const orig = e[name];
        e[name] = function (...args) {
            e.__calls.push({ name, args });
            return orig.apply(this, args);
        };
    }
    return e;
}
const dmg = (e) => e.__calls.filter((c) => c.name === "applyDamage");
const fx = (e, id) => e.__calls.filter((c) => c.name === "addEffect" && c.args[0] === id);
const reset = (...es) => es.forEach((e) => (e.__calls.length = 0));
const quiet = (e) => dmg(e).length === 0 && ["blindness", "wither", "levitation"].every((id) => fx(e, id).length === 0);

let n = 0;
function join(name, classId, loc = { x: 0, y: 65, z: 0 }) {
    const p = watch(H.addPlayer({ name: `${name}${++n}`, location: loc }));
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    p._viewDirection = { x: 0, y: 0, z: 1 };
    return p;
}
function mob(loc, { hostile = true, hp = 20, facing = { x: 0, y: 0, z: 1 } } = {}) {
    const e = watch(dim.spawnEntity("minecraft:zombie", loc));
    const health = { currentValue: hp, effectiveMax: 20, setCurrentValue(v) { this.currentValue = v; return true; } };
    const comps = { "minecraft:type_family": { hasTypeFamily: (f) => hostile && f === "monster" }, "minecraft:health": health };
    e.getComponent = (id) => comps[id];
    e._viewDirection = facing;
    return e;
}
const inv = (p) => p.getComponent("minecraft:inventory").container;
const slots = (p) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i));
const count = (p, id) => slots(p).filter((s) => s?.typeId === id).length;
const said = (p, part) => p.messages.some((m) => m.includes(part));
function hold(p, id) {
    inv(p).setItem(0, new ItemStack(id, 1));
    p.selectedSlotIndex = 0;
}
const hit = (attacker, victim, damage = 7) => H.fireAfter("entityHurt", { hurtEntity: victim, damage, damageSource: { cause: "entityAttack", damagingEntity: attacker } });
async function team(owner, ...mates) {
    assert.ok(teams.createTeam(owner, `Sorc${++n}`).ok, "sanity: team made");
    for (const mate of mates) {
        ui.respond(mate, { selection: 1 });
        assert.ok(teams.inviteToTeam(owner, mate.name).ok);
        await flush();
        assert.ok(teams.sameTeam(owner, mate), "sanity: in the team");
    }
}
// An arrow leaving `p`'s bow (the game reports its owner), and its landing on `victim`.
function shoot(p, { seen = true } = {}) {
    const arrow = dim.spawnEntity("minecraft:arrow", { x: p.location.x, y: p.location.y + 1.5, z: p.location.z });
    arrow.getComponent = (id) => (id === "minecraft:projectile" ? { owner: p } : undefined);
    if (seen) H.fireAfter("entitySpawn", { entity: arrow, cause: "Spawned" });
    return arrow;
}
function land(p, arrow, victim) {
    const location = { ...victim.location };
    H.fireAfter("projectileHitEntity", { source: p, projectile: arrow, dimension: victim.dimension, location, hitVector: { x: 0, y: 0, z: 1 }, getEntityHit: () => ({ entity: victim }) });
}
function floor(x0, x1, z0, z1, y = 64) {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) dim.setBlockType({ x, y, z }, "minecraft:stone");
}

// -------------------------------------------------------------------------------------------------
test("data: the five classes wield their sorcery weapon from an act2 gear rung; the page names the relic", () => {
    for (const [cls, id] of Object.entries(W)) {
        const c = classById(cls);
        assert.equal(c.weapon.id, id, cls);
        assert.deepEqual(c.gear, [{ at: "act2", items: [id] }], `${cls}: gear`);
        assert.ok(c.weapon.name.replace(/§./g, "").length <= 24 && c.weapon.lore.length >= 1, `${cls}: name + lore`);
        assert.equal(existsSync(pjoin(ROOT, `BP/items/class_${cls}_weapon.json`)), false, `${cls}: the generated weapon item is gone`);
        const r = relicFor(c);
        assert.equal(r?.cls, cls, `${cls}: relic`);
        const page = classPage(c);
        assert.ok(page.includes(r.name) && page.includes(relicText(r)), `${cls}: the class page shows the power`);
    }
    assert.equal(classById("gapwalker").weapon.base, "minecraft:bow", "the bow is budgeted (and treated) as a bow");
    assert.equal(relicFor(classById("ironroot")), undefined, "no relic for the Crusader warhammer");
    assert.ok(!classPage(classById("ironroot")).includes("Relic power"));
});

test("each class gets its sorcery weapon at act 2 (not at act 1), once, with its lore", () => {
    for (const [cls, id] of Object.entries(W)) {
        const p = join(`Heir_${cls}`, cls);
        state.unlock(p, "ability2");
        assert.equal(count(p, id), 0, `${cls}: nothing at act 1`);
        state.unlock(p, "weapon");
        assert.equal(count(p, id), 1, `${cls}: the weapon at act 2`);
        const stack = slots(p).find((s) => s?.typeId === id);
        assert.ok(stack.getLore().at(-1).includes(`${classById(cls).name} only`), `${cls}: class lore line`);
        assert.equal(said(p, "not in this pack"), false);
    }
    clean();
});

test("blade, scythe, staff and axe cast ability 1; the bow does not (the sigil does)", () => {
    floor(-4, 4, -4, 16);
    for (const [cls, id] of Object.entries(W)) {
        const p = join(`Caster_${cls}`, cls);
        const before = events.length;
        H.fireAfter("itemUse", { source: p, itemStack: { typeId: id } });
        const cast = events.slice(before).find((e) => e.name === p.name && e.type === "ability");
        if (cls === "gapwalker") assert.equal(cast, undefined, "the bow shoots, it does not cast");
        else assert.equal(cast?.data?.id, state.activeAbilities(p)[0].id, `${cls} casts ability 1`);
    }
    const g = join("Sigil", "gapwalker");
    const before = events.length;
    H.fireAfter("itemUse", { source: g, itemStack: { typeId: "sg:class_sigil" } });
    assert.equal(events.slice(before).find((e) => e.name === g.name && e.type === "ability")?.data?.id, "gapwalker_skyshot");
    clean();
});

test("Backstab: from behind (60 degrees of the back) +40% and 2s blindness, once per target every 6s", async () => {
    const hb = join("Knife", "hushblade", { x: 100, y: 65, z: 0 });
    hold(hb, W.hushblade);
    const back = mob({ x: 100, y: 65, z: 2 }); // faces +z, away from the knife
    const front = mob({ x: 100, y: 65, z: -2 }); // faces +z, at the knife
    const side = mob({ x: 102, y: 65, z: 0 }); // the knife is at its left (90 degrees)
    const oblique = mob({ x: 101, y: 65, z: 2 }, { facing: { x: 0, y: 0, z: 1 } }); // 45 degrees off its back
    hit(hb, back);
    assert.equal(fx(back, "blindness").length, 1);
    assert.equal(fx(back, "blindness")[0].args[1], 40, "2 s");
    assert.equal(dmg(back).length, 0, "the extra waits out the hurt cooldown");
    H.runTicks(relics.HURT_GAP + 1);
    assert.equal(dmg(back).length, 1);
    const [amount, opts] = dmg(back)[0].args;
    assert.ok(Math.abs(amount - 2.8) < 1e-9, `+40% of 7, got ${amount}`);
    assert.equal(opts.cause, "magic");
    assert.equal(opts.damagingEntity, hb, "credited to the wielder");
    assert.ok(hb.hud.actionBar.includes("Backstab"), "action bar cue");
    for (const m of [front, side]) hit(hb, m);
    hit(hb, oblique);
    H.runTicks(relics.HURT_GAP + 1);
    assert.ok(quiet(front) && quiet(side), "not from the front or the side");
    assert.equal(fx(oblique, "blindness").length, 1, "45 degrees off the back counts");
    // cooldown: per target, 6 s
    reset(back);
    hit(hb, back);
    H.runTicks(relics.HURT_GAP + 1);
    assert.ok(quiet(back), "same target within 6 s: nothing");
    H.runTicks(6 * 20);
    hit(hb, back);
    assert.equal(fx(back, "blindness").length, 1, "again after 6 s");
    // safety: a team-mate, a player in a no-PvP region, a passive mob, another class holding it
    const mate = join("KnifeMate", undefined, { x: 110, y: 65, z: 2 });
    await team(hb, mate);
    hb.teleport({ x: 110, y: 65, z: 0 });
    hit(hb, mate);
    const cow = mob({ x: 110, y: 65, z: 3 }, { hostile: false });
    hit(hb, cow);
    hb.teleport({ x: 3050, y: 65, z: 0 });
    const safe = join("NoPvp", undefined, { x: 3050, y: 65, z: 2 });
    hit(hb, safe);
    H.runTicks(relics.HURT_GAP + 1);
    assert.ok(fx(mate, "blindness").length === 0 && fx(safe, "blindness").length === 0 && quiet(cow), "never a team-mate, a no-PvP player or a passive mob");
    hb.teleport({ x: 120, y: 65, z: 0 });
    const foe = join("Foe", undefined, { x: 120, y: 65, z: 2 });
    hit(hb, foe);
    assert.equal(fx(foe, "blindness").length, 1, "an enemy player where PvP is on: yes");
    const thief = join("Thief", "gapwalker", { x: 130, y: 65, z: 0 });
    hold(thief, W.hushblade);
    const prey = mob({ x: 130, y: 65, z: 2 });
    hit(thief, prey);
    assert.ok(quiet(prey), "another class holding the blade: nothing");
    clean();
});

test("Skyburst: an arrow from the bow bursts for 3 on OTHER enemies within 2.5 blocks, 1.5s cooldown", async () => {
    const g = join("Bow", "gapwalker", { x: 200, y: 65, z: 0 });
    hold(g, W.gapwalker);
    const target = mob({ x: 200, y: 65, z: 10 });
    const near = mob({ x: 201.5, y: 65, z: 11 });
    const far = mob({ x: 204, y: 65, z: 10 });
    const cow = mob({ x: 200, y: 65, z: 11.5 }, { hostile: false });
    const mate = join("BowMate", undefined, { x: 199, y: 65, z: 10 });
    const foe = join("BowFoe", undefined, { x: 201, y: 65, z: 9 });
    await team(g, mate);
    reset(target, near, far, cow, mate, foe);
    land(g, shoot(g), target);
    assert.deepEqual(dmg(near).map((c) => [c.args[0], c.args[1].cause, c.args[1].damagingEntity]), [[3, "magic", g]]);
    assert.equal(dmg(foe).length, 1, "an enemy player where PvP is on");
    assert.ok(quiet(target) && quiet(far) && quiet(cow) && quiet(mate), "not the one hit, not out of range, not a cow, not a team-mate");
    assert.ok(g.hud.actionBar.includes("Skyburst"));
    reset(near);
    land(g, shoot(g), target);
    assert.equal(dmg(near).length, 0, "1.5 s cooldown");
    H.runTicks(30);
    land(g, shoot(g), target);
    assert.equal(dmg(near).length, 1, "after the cooldown");
    // an arrow seen leaving the bow bursts though the bow was put away; one that was not never does
    H.runTicks(30);
    const seen = shoot(g);
    hold(g, "minecraft:stone");
    land(g, seen, target);
    assert.equal(dmg(near).length, 2, "seen leaving the bow");
    H.runTicks(30);
    land(g, shoot(g, { seen: false }), target);
    assert.equal(dmg(near).length, 2, "a vanilla arrow with the bow not in hand");
    // an ability's own arrow (Skyshot) never bursts; another class's shot never does
    hold(g, W.gapwalker);
    const skyshot = shoot(g);
    skyshot.addTag(PROJ_TAG);
    land(g, skyshot, target);
    assert.equal(dmg(near).length, 2, "an ability arrow");
    const other = join("OtherBow", "hushblade", { x: 200, y: 65, z: 0 });
    hold(other, W.gapwalker);
    land(other, shoot(other), target);
    assert.equal(dmg(near).length, 2, "another class");
    // in a no-PvP region: mobs yes, players no
    const g2 = join("BowSafe", "gapwalker", { x: 3010, y: 65, z: 0 });
    hold(g2, W.gapwalker);
    const t2 = mob({ x: 3010, y: 65, z: 10 });
    const m2 = mob({ x: 3011, y: 65, z: 11 });
    const p2 = join("SafePlayer", undefined, { x: 3009, y: 65, z: 11 });
    land(g2, shoot(g2), t2);
    assert.equal(dmg(m2).length, 1, "a mob in the region is hit");
    assert.equal(dmg(p2).length, 0, "a player in the no-PvP region is not");
    clean();
});

test("Reap: hits wither 3s (once per target every 6s); a kill heals 3 hearts, 20s cooldown", async () => {
    const h = join("Reaper", "hollowborn", { x: 300, y: 65, z: 0 });
    hold(h, W.hollowborn);
    const z = mob({ x: 300, y: 65, z: 2 });
    hit(h, z);
    const w = fx(z, "wither");
    assert.equal(w.length, 1);
    assert.deepEqual([w[0].args[1], w[0].args[2].amplifier], [60, 0], "Wither I, 3 s");
    hit(h, z);
    assert.equal(fx(z, "wither").length, 1, "not again within 6 s");
    H.runTicks(6 * 20);
    hit(h, z);
    assert.equal(fx(z, "wither").length, 2, "again after 6 s");
    h._health.current = 8;
    hit(h, mob({ x: 300, y: 65, z: 3 }, { hp: 12 }));
    assert.equal(h._health.current, 8, "a hit that does not kill heals nothing");
    hit(h, mob({ x: 300, y: 65, z: 3 }, { hp: 0 }));
    assert.equal(h._health.current, 14, "a kill: +3 hearts");
    assert.ok(h.hud.actionBar.includes("Reap"));
    hit(h, mob({ x: 300, y: 65, z: 3 }, { hp: 0 }));
    assert.equal(h._health.current, 14, "20 s cooldown");
    H.runTicks(20 * 20);
    hit(h, mob({ x: 300, y: 65, z: 3 }, { hp: 0 }));
    assert.equal(h._health.current, 20, "after the cooldown (capped at max)");
    // safety
    const mate = join("ReapMate", undefined, { x: 300, y: 65, z: 2 });
    await team(h, mate);
    hit(h, mate);
    h.teleport({ x: 3060, y: 65, z: 0 });
    const safe = join("ReapSafe", undefined, { x: 3060, y: 65, z: 2 });
    hit(h, safe);
    assert.ok(fx(mate, "wither").length === 0 && fx(safe, "wither").length === 0, "never a team-mate or a no-PvP player");
    clean();
});

test("Starlight Mend: a hit heals you and allies within 6 blocks by 1 heart, 5s cooldown", async () => {
    const s = join("Lamp", "starwright", { x: 400, y: 65, z: 0 });
    hold(s, W.starwright);
    const mate = join("LampMate", undefined, { x: 403, y: 65, z: 0 });
    const farMate = join("FarMate", undefined, { x: 408, y: 65, z: 0 });
    const stranger = join("Stranger", undefined, { x: 401, y: 65, z: 1 });
    await team(s, mate, farMate);
    const all = [s, mate, farMate, stranger];
    for (const p of all) p._health.current = 10;
    const z = mob({ x: 400, y: 65, z: 2 });
    hit(s, z);
    assert.deepEqual(all.map((p) => p._health.current), [12, 12, 10, 10], "self + mate in range; not the far mate or a stranger");
    assert.ok(s.hud.actionBar.includes("Starlight Mend"));
    hit(s, z);
    assert.deepEqual(all.map((p) => p._health.current), [12, 12, 10, 10], "5 s cooldown");
    H.runTicks(5 * 20);
    hit(s, mob({ x: 400, y: 65, z: 2 }, { hostile: false }));
    hit(s, mate, 0); // 0: social/teams.js refunds friendly-fire damage, which is not a heal of ours
    assert.deepEqual(all.map((p) => p._health.current), [12, 12, 10, 10], "hitting a passive mob or a team-mate heals nobody");
    hit(s, z);
    assert.deepEqual(all.map((p) => p._health.current), [14, 14, 10, 10], "after the cooldown");
    clean();
});

test("Tempest: every 4th hit on enemies within 8s -> 3 damage + 1s levitation within 3 blocks, 6s rest", async () => {
    const a = join("Gale", "galeborn", { x: 500, y: 65, z: 0 });
    hold(a, W.galeborn);
    const z = mob({ x: 500, y: 65, z: 2 });
    const z2 = mob({ x: 502, y: 65, z: 2 });
    const far = mob({ x: 500, y: 65, z: 6 });
    const mate = join("GaleMate", undefined, { x: 499, y: 65, z: 2 });
    await team(a, mate);
    reset(mate);
    for (let i = 0; i < 3; i++) {
        hit(a, z);
        H.runTicks(10);
    }
    assert.ok(quiet(z) && quiet(z2), "3 hits: nothing yet");
    hit(a, z);
    assert.deepEqual([fx(z, "levitation").length, fx(z2, "levitation").length], [1, 1]);
    assert.equal(fx(z2, "levitation")[0].args[1], 20, "1 s");
    assert.deepEqual(dmg(z2).map((c) => [c.args[0], c.args[1].cause]), [[3, "magic"]], "the others at once");
    assert.equal(dmg(z).length, 0, "the one just hit after its hurt cooldown");
    H.runTicks(relics.HURT_GAP + 1);
    assert.equal(dmg(z).length, 1);
    assert.ok(quiet(far) && quiet(mate), "not out of range, not a team-mate");
    assert.ok(a.hud.actionBar.includes("Tempest"));
    // the rest: hits within 6 s neither trigger nor count
    reset(z, z2);
    for (let i = 0; i < 4; i++) {
        hit(a, z);
        H.runTicks(10);
    }
    assert.ok(quiet(z) && quiet(z2), "resting");
    H.runTicks(6 * 20);
    for (let i = 0; i < 4; i++) hit(a, z2);
    assert.equal(fx(z, "levitation").length, 1, "4 counted hits after the rest");
    // the window: hits older than 8 s drop out
    H.runTicks(6 * 20);
    reset(z, z2);
    for (let i = 0; i < 3; i++) hit(a, z);
    H.runTicks(8 * 20 + 1);
    hit(a, z);
    assert.ok(quiet(z2), "3 old hits + 1: nothing");
    hit(a, z);
    hit(a, z);
    hit(a, z);
    assert.equal(fx(z2, "levitation").length, 1, "4 within 8 s");
    clean();
});

test("no chains: relic damage is magic; delivered as a hit it fires no relic power and uses no mark", () => {
    relics.forgetRelics();
    const hb = join("Chain", "hushblade", { x: 600, y: 65, z: 0 });
    hold(hb, W.hushblade);
    const z = mob({ x: 600, y: 65, z: 2 });
    hit(hb, z);
    H.runTicks(relics.HURT_GAP + 1);
    const [amount, opts] = dmg(z)[0].args;
    // the engine delivers it back as a hurt (before + after event), cause magic, from the wielder
    const relicHit = { hurtEntity: z, damage: amount, damageSource: { cause: opts.cause, damagingEntity: opts.damagingEntity } };
    reset(z);
    setMark(hb, z, 6);
    H.runTicks(6 * 20 + 1); // Backstab's per-target cooldown is over: only the cause stops a chain now
    setMark(hb, z, 6);
    const before = H.fireBefore("entityHurt", { ...relicHit });
    assert.equal(before.damage, amount, "the mark does not multiply relic damage");
    assert.ok(markOf(hb.id), "and is not used up by it");
    assert.equal(relics.relicHurtAfter(relicHit), false);
    H.fireAfter("entityHurt", relicHit);
    H.runTicks(relics.HURT_GAP + 1);
    assert.ok(quiet(z), "no Backstab from Backstab's own damage");
    // Tempest's shockwave damage never counts toward the next shockwave
    const a = join("ChainGale", "galeborn", { x: 610, y: 65, z: 0 });
    hold(a, W.galeborn);
    const t = mob({ x: 610, y: 65, z: 2 });
    const t2 = mob({ x: 611, y: 65, z: 2 });
    for (let i = 0; i < 4; i++) hit(a, t);
    H.runTicks(relics.HURT_GAP + 1);
    const wave = [...dmg(t), ...dmg(t2)].map((c, i) => ({ hurtEntity: i ? t2 : t, damage: c.args[0], damageSource: { cause: c.args[1].cause, damagingEntity: c.args[1].damagingEntity } }));
    assert.equal(wave.length, 2);
    H.runTicks(6 * 20);
    reset(t, t2);
    for (const ev of [...wave, ...wave]) H.fireAfter("entityHurt", ev);
    hit(a, t);
    assert.ok(quiet(t2), "4 shockwave hits + 1 real hit: no shockwave");
    // Skyburst's damage is magic too (no projectile, so no new burst)
    const g = join("ChainBow", "gapwalker", { x: 620, y: 65, z: 0 });
    hold(g, W.gapwalker);
    const b1 = mob({ x: 620, y: 65, z: 10 });
    const b2 = mob({ x: 621, y: 65, z: 10 });
    land(g, shoot(g), b1);
    assert.equal(dmg(b2)[0].args[1].cause, "magic");
    clean();
});

test("merge_sorcery.mjs: icon + name added/updated idempotently, nothing else touched (temp copy)", () => {
    const atlasSrc = pjoin(ROOT, "RP/textures/item_texture.json");
    const langSrc = pjoin(ROOT, "RP/texts/en_US.lang");
    const realAtlas = readFileSync(atlasSrc, "utf8");
    const realLang = readFileSync(langSrc, "utf8");
    const tmp = mkdtempSync(pjoin(tmpdir(), "sg_sorc_"));
    try {
        for (const d of ["RP/textures", "RP/texts", "tools/sorcery"]) mkdirSync(pjoin(tmp, d), { recursive: true });
        const atlasFile = pjoin(tmp, "RP/textures/item_texture.json");
        const langFile = pjoin(tmp, "RP/texts/en_US.lang");
        copyFileSync(atlasSrc, atlasFile);
        // the copy already knows the bow, under an old texture and an old name; its lang uses CRLF
        // (the real pack's own sorcery entries are taken out first, so the blade is always new here)
        const withBow = JSON.parse(realAtlas);
        for (const k of Object.keys(withBow.texture_data)) if (k.startsWith("sg_sorc_")) delete withBow.texture_data[k];
        withBow.texture_data.sg_sorc_bow = { textures: "textures/items/old_bow" };
        writeFileSync(atlasFile, `${JSON.stringify(withBow, null, 2)}\n`);
        const baseLang = realLang.replace(/\r?\n/g, "\n").split("\n").filter((l) => !l.startsWith("item.sg:sorc_")).join("\n");
        writeFileSync(langFile, `${baseLang.replace(/\n/g, "\r\n")}item.sg:sorc_bow.name=Old Bow\r\n`);
        const meta = (w, name) => ({ id: `sg:sorc_${w}`, name, iconKey: `sg_sorc_${w}`, iconPath: `textures/items/sorc/sorc_${w}`, lore: ["a", "b"], class: "x", look: "y" });
        writeFileSync(pjoin(tmp, "tools/sorcery/sorc_blade.meta.json"), JSON.stringify(meta("blade", "The Quiet Edge")));
        writeFileSync(pjoin(tmp, "tools/sorcery/sorc_bow.meta.json"), JSON.stringify(meta("bow", "Ashstring")));
        writeFileSync(pjoin(tmp, "tools/sorcery/sorc_axe.meta.json"), "{ not json");
        const atlas0 = readFileSync(atlasFile, "utf8");
        const lang0 = readFileSync(langFile, "utf8");
        const res = mergeSorcery(tmp);
        assert.deepEqual(res.metas.map((m) => m.id), ["sg:sorc_blade", "sg:sorc_bow"]);
        assert.equal(res.warnings.length, 1, "the broken meta is skipped with a warning");
        assert.deepEqual([...res.changed].sort(), ["RP/texts/en_US.lang", "RP/textures/item_texture.json"]);
        const atlas1 = readFileSync(atlasFile, "utf8");
        const lang1 = readFileSync(langFile, "utf8");
        const td = JSON.parse(atlas1).texture_data;
        assert.equal(td.sg_sorc_blade.textures, "textures/items/sorc/sorc_blade");
        assert.equal(td.sg_sorc_bow.textures, "textures/items/sorc/sorc_bow");
        for (const [k, v] of Object.entries(withBow.texture_data)) if (k !== "sg_sorc_bow") assert.deepEqual(td[k], v, k);
        assert.equal(atlas1.split("\n").length, atlas0.split("\n").length + 3, "one 3-line entry added, the file not re-formatted");
        assert.ok(lang1.includes("\r\nitem.sg:sorc_blade.name=The Quiet Edge\r\n") && lang1.includes("\r\nitem.sg:sorc_bow.name=Ashstring\r\n"));
        assert.ok(!lang1.includes("Old Bow") && !/[^\r]\n/.test(lang1), "updated in place, CRLF kept");
        assert.equal(lang1.split("\r\n").length, lang0.split("\r\n").length + 1, "one line added");
        assert.ok(lang1.startsWith(lang0.slice(0, lang0.indexOf("item.sg:sorc_bow.name="))), "everything before it unchanged");
        const again = mergeSorcery(tmp);
        assert.deepEqual(again.changed, [], "a second run changes nothing");
        assert.equal(readFileSync(atlasFile, "utf8"), atlas1);
        assert.equal(readFileSync(langFile, "utf8"), lang1);
    } finally {
        rmSync(tmp, { recursive: true, force: true });
    }
    assert.equal(readFileSync(atlasSrc, "utf8"), realAtlas, "the real pack's files are untouched");
    assert.equal(readFileSync(langSrc, "utf8"), realLang);
});

await run();

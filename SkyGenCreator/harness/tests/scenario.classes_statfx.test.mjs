// Classes, STAT OWNERSHIP (classes/index.js syncStats): the class sweep takes off only the effects it
// recorded putting on (player data "clsFx"), never another long effect of the same kind - staff god
// mode's Resistance V / Fire Resistance (staff/control.js, 20,000,000 ticks) or an admin's /effect.
// Also: switching class still strips the old class's stats, and a player from before the record
// (old duration-only rule) has those stats adopted once so they can still come off.
// Runs the real classes + staff modules; QUESTS' files are stubbed. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_statfx.test.mjs
import assert from "node:assert/strict";
import { register } from "node:module";
import { test, run } from "./lib.mjs";
import { __harness as H } from "../mock/server.js";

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
const S = "../../BP/scripts/";
const cindex = await import(`${S}classes/index.js`);
const state = await import(`${S}classes/state.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { setGod } = await import(`${S}staff/control.js`);
const { getPlayerData, setPlayerData } = await import(`${S}core/db.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const key = (id) => String(id).replace(/^minecraft:/, "");
const statsOf = (c) => new Map(c.stats.map((s) => [key(s.effect), s.amplifier]));
// Ironroot-like: a free class whose stats hold Resistance I; and a class with neither god-mode effect.
const RES = CLASSES.find((c) => !c.paid && statsOf(c).get("resistance") === 0);
const PLAIN = CLASSES.find((c) => !statsOf(c).has("resistance") && !statsOf(c).has("fire_resistance"));
const NO_NV = CLASSES.find((c) => !statsOf(c).has("night_vision"));

// The mock's effects are stubs; model them (the game keeps the stronger amplifier) and count removals.
function withEffects(p) {
    const fx = new Map();
    p.fx = fx;
    p.removed = [];
    p.getEffect = (id) => fx.get(key(id));
    p.getEffects = () => [...fx.values()];
    p.addEffect = (id, duration, opts = {}) => {
        const cur = fx.get(key(id));
        const amplifier = opts.amplifier ?? 0;
        if (cur && cur.amplifier > amplifier) return undefined;
        const e = { typeId: key(id), duration, amplifier, showParticles: opts.showParticles };
        fx.set(key(id), e);
        return e;
    };
    p.removeEffect = (id) => {
        p.removed.push(key(id));
        return fx.delete(key(id));
    };
    return p;
}
let n = 0;
function join() {
    const p = withEffects(H.addPlayer({ name: `Fx${++n}`, location: { x: n * 50, y: 65, z: 0 } }));
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    return p;
}
const clean = (label = "") => assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);

test("data: a class with Resistance I and a class with neither god-mode effect exist", () => {
    assert.ok(RES, "a free class with Resistance I");
    assert.ok(PLAIN, "a class without resistance / fire_resistance");
    assert.ok(NO_NV, "a class without night vision");
});

test("god mode on a Resistance I class member keeps Resistance V through the class sweeps", () => {
    // God mode first: staff/control.js topUp only re-adds on a short duration, so turned on over the
    // class's 20,000,000-tick Resistance I it would not raise it (reported to the staff owner).
    const p = join();
    setGod(p, true, "Admin");
    state.joinClass(p, RES.id);
    assert.equal(p.fx.get("resistance")?.amplifier, 4, "god mode's Resistance V");
    H.runTicks(200);
    assert.equal(p.fx.get("resistance")?.amplifier, 4, "still Resistance V after several sweeps");
    assert.equal(p.fx.get("fire_resistance")?.amplifier, 0);
    // God mode off: the class's Resistance I comes back on the next sweep.
    setGod(p, false, "Admin");
    H.runTicks(61);
    assert.equal(p.fx.get("resistance")?.amplifier, 0, "class Resistance I back");
    clean();
});

test("god mode on a class without those effects: never stripped by the sweep", () => {
    const p = join();
    state.joinClass(p, PLAIN.id);
    setGod(p, true, "Admin");
    p.removed.length = 0;
    H.runTicks(200);
    assert.deepEqual(p.removed.filter((e) => e === "resistance" || e === "fire_resistance"), [], "no removals");
    assert.equal(p.fx.get("resistance")?.amplifier, 4);
    assert.equal(p.fx.get("fire_resistance")?.amplifier, 0);
    setGod(p, false, "Admin");
    clean();
});

test("an admin's long /effect the class does not give is left alone", () => {
    const p = join();
    state.joinClass(p, NO_NV.id);
    p.fx.set("night_vision", { typeId: "night_vision", duration: 1999980, amplifier: 0 }); // /effect ... 99999
    H.runTicks(200);
    assert.ok(p.fx.get("night_vision"), "night vision stays");
    clean();
});

test("switching class still takes the old class's stats off; leaving takes them all off", () => {
    const p = join();
    state.joinClass(p, RES.id);
    for (const [e, a] of statsOf(RES)) assert.equal(p.fx.get(e)?.amplifier, a, `${e} on`);
    state.joinClass(p, PLAIN.id);
    for (const e of statsOf(RES).keys()) if (!statsOf(PLAIN).has(e)) assert.equal(p.fx.get(e), undefined, `${e} off after switch`);
    for (const [e, a] of statsOf(PLAIN)) assert.equal(p.fx.get(e)?.amplifier, a, `${e} from the new class`);
    state.wipeClasses(p);
    for (const e of cindex.STAT_EFFECTS) assert.equal(p.fx.get(e), undefined, `${e} off when classless`);
    assert.deepEqual(getPlayerData(p, cindex.FX_KEY), {}, "the record is empty again");
    clean();
});

test("a player from before the record: old-rule stats are adopted once and still come off", () => {
    const p = join();
    setPlayerData(p, cindex.FX_KEY, undefined);
    // An old-rule stat from a class they no longer have, and an admin's 99,999 s effect.
    p.fx.set("haste", { typeId: "haste", duration: 19000000, amplifier: 0 });
    p.fx.set("night_vision", { typeId: "night_vision", duration: 1999980, amplifier: 0 });
    cindex.syncStats(p);
    assert.equal(p.fx.get("haste"), undefined, "the old-rule leftover comes off");
    assert.ok(p.fx.get("night_vision"), "the admin effect stays");
    assert.deepEqual(getPlayerData(p, cindex.FX_KEY), {}, "the record is saved, so adoption runs once");
    clean();
});

await run();

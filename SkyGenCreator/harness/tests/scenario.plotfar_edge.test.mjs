// A plot action from too far away (plots/nearplot.js), the edges: what can go wrong between "Teleporting
// you to your plot to load it" and the action. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.plotfar_edge.test.mjs
//
// Covered: a hit on the last tick of the warm-up, and /plot save spammed while tagged -> never moved;
// dying during the warm-up -> not moved; logging off during the warm-up or the wait -> the trip is
// dropped and nothing runs; the plot deleted on the way -> not taken to the freed space; walking off
// (or being pulled back from the void) before it loads -> told at once; already standing on the plot
// -> no teleport; the simulation distance (the landing loads the chunks round it, not the far corners
// of the cell) -> a short-lived ticking area over the cell, removed afterwards; a wall built on the
// landing (unseen from far away) -> lifted to the first gap above; an admin (no warm-up) -> moved at once.
// NOT covered: real chunk streaming and its timing (the mock's chunks load when the test says).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness as H, __uiHarness as ui, boot, dim, flush, join, leave, loadPack, makeTeam, placeAndGo, plain, rejoin, said } from "./plotlib.mjs";

const mods = await loadPack();
boot(mods);
const { claim, plots, keys, saves, grid } = mods;
const S = "../../BP/scripts/";
const near = await import(`${S}plots/nearplot.js`);
const jobs = await import(`${S}plots/jobs.js`);
const force = await import(`${S}plots/forceload.js`);
const { workBox } = await import(`${S}plots/cells.js`);
const { inCombat } = await import(`${S}world/combat.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { setExemptHook } = await import(`${S}anticheat/movement_exempt.js`);

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
plots.setCfg("autosaveSeconds", 1e9); // only the saves the tests ask for
for (let i = 0; i < 14; i++) assert.ok(grid.createSpaceAt(dim(), { x: 3000 + i * 128, y: 64, z: 3000 }, 0).ok);
const FAR = { x: -6000.5, y: 65, z: -6000.5 };
const WARMUP = 60; // world/warps.js: 3 s
const exempted = [];
setExemptHook((p, kind, ticks) => exempted.push(`${p.name}:${kind}:${ticks}`));
const finished = new Map(); // space id -> plot jobs finished on it
jobs.onJobFinished((ids) => ids.forEach((id) => finished.set(id, (finished.get(id) ?? 0) + 1)));

function chunks(slot) {
    const b = workBox(slot);
    const out = [];
    for (let cx = Math.floor(b.min.x / 16); cx <= Math.floor(b.max.x / 16); cx++) {
        for (let cz = Math.floor(b.min.z / 16); cz <= Math.floor(b.max.z / 16); cz++) out.push([dim().id, cx, cz]);
    }
    return out;
}
const unload = (slot) => chunks(slot).forEach((c) => H.markUnloaded(...c));
const load = (slot) => chunks(slot).forEach((c) => H.markLoaded(...c));
/** What the engine does round a player: the cell's chunks within `r` chunks of theirs, not the rest. */
function loadAround(p, slot, r) {
    const pcx = Math.floor(p.location.x / 16);
    const pcz = Math.floor(p.location.z / 16);
    for (const [d, cx, cz] of chunks(slot)) if (Math.abs(cx - pcx) <= r && Math.abs(cz - pcz) <= r) H.markLoaded(d, cx, cz);
}
function onPlot(p, slot) {
    const b = workBox(slot);
    const l = p.location;
    return p.dimension.id === slot.dim && l.x >= b.min.x && l.x < b.max.x + 1 && l.z >= b.min.z && l.z < b.max.z + 1;
}
/** Ticks as in the game: once the player stands in the cell, the chunks within `r` of them come in. */
function playNear(ticks, p, slot, r = 1) {
    for (let i = 0; i < ticks; i++) {
        H.runTicks(1);
        if (onPlot(p, slot)) loadAround(p, slot, r);
    }
}
function goFar(p, slot) {
    p.location = { ...FAR };
    unload(slot);
    H.runTicks(20);
    assert.equal(jobs.jobCount(), 0);
    p.messages.length = 0;
}
function farOwner(name, opts) {
    const p = join(name, opts);
    const slot = placeAndGo(mods, p);
    goFar(p, slot);
    return { p, slot, jobsBefore: finished.get(slot.id) ?? 0 };
}
const jobsOn = (o) => (finished.get(o.slot.id) ?? 0) - o.jobsBefore;
const count = (p, re) => p.messages.filter((m) => re.test(plain(m))).length;
const told = (p) => p.messages.map(plain).join(" | ");
function cmd(p, text) {
    H.runCommand(p, text);
    H.runTicks(1);
}
function tag(p) {
    const q = join(`${p.name}Foe`);
    q.location = { x: p.location.x + 1, y: p.location.y, z: p.location.z };
    H.fireAfter("entityHurt", { hurtEntity: p, damageSource: { damagingEntity: q }, damage: 1 });
    assert.ok(inCombat(p), "sanity: tagged");
}
const holdAreas = () => H.tickingAreas().filter((a) => a.name.startsWith("sgplot_hold_"));

test("combat: /plot save spammed while tagged never moves them; a hit on the last tick of the warm-up cancels the move", () => {
    setSetting("combatTeleportBlock", "off"); // any tag counts for a trip, whatever this rule says
    const o = farOwner("Spammer");
    const { p, slot } = o;
    tag(p);
    for (let i = 0; i < 6; i++) {
        cmd(p, "plot save");
        H.runTicks(10);
    }
    H.runTicks(WARMUP);
    assert.equal(count(p, /and you are in combat - wait \d+s/), 6, told(p));
    assert.ok(!said(p, /Teleporting/), told(p));
    assert.deepEqual(p.location, FAR);
    assert.equal(near.tripOf(p.id), undefined);
    H.runTicks(16 * 20); // the tag runs out

    p.messages.length = 0;
    cmd(p, "plot save");
    H.runTicks(WARMUP - 2); // the move is due on the next warm-up pass
    assert.deepEqual(p.location, FAR, "sanity: not moved yet");
    tag(p);
    playNear(40, p, slot);
    assert.ok(said(p, /You are in combat — you can teleport in \d+s\./), told(p));
    assert.ok(said(p, /You did not reach your plot, so nothing was done\./), told(p));
    assert.deepEqual(p.location, FAR, "the combat check is made at the moment of the move");
    assert.equal(jobsOn(o), 0);
    setSetting("combatTeleportBlock", "night");
    H.runTicks(16 * 20);
});

test("dying during the warm-up (standing still): not moved, nothing done", () => {
    const o = farOwner("Doomed");
    const { p, slot } = o;
    cmd(p, "plot save");
    H.runTicks(20);
    p.getComponent("minecraft:health").setCurrentValue(0);
    playNear(WARMUP + 20, p, slot);
    assert.deepEqual(p.location, FAR, "a dead player is not teleported");
    assert.ok(said(p, /You did not reach your plot, so nothing was done\./), told(p));
    assert.equal(jobsOn(o), 0);
    assert.equal(near.tripOf(p.id), undefined);
    p.getComponent("minecraft:health").setCurrentValue(20);
});

test("logging off during the warm-up, or while the plot loads: the trip is dropped, nothing runs; back online it starts afresh", async () => {
    const boss = join("LogBoss");
    const mate = join("LogMate");
    await makeTeam(mods, boss, "Log Crew", [mate]);
    const slot = placeAndGo(mods, boss);
    boss.location = { ...FAR, x: FAR.x - 50 };
    goFar(mate, slot);
    const before = finished.get(slot.id) ?? 0;

    cmd(mate, "plot save");
    H.runTicks(20);
    leave(mate);
    H.runTicks(WARMUP + 20);
    assert.equal(near.tripOf(mate.id), undefined, "dropped with the warm-up");
    assert.equal(finished.get(slot.id) ?? 0, before);

    rejoin(mate);
    mate.location = { ...FAR };
    mate.messages.length = 0;
    cmd(mate, "plot save");
    H.runTicks(WARMUP + 5); // there; the chunks have not come yet
    assert.ok(onPlot(mate, slot), told(mate));
    leave(mate);
    H.runTicks(near.POLL * 2);
    load(slot);
    H.runTicks(40);
    assert.equal(near.tripOf(mate.id), undefined, "dropped while waiting");
    assert.equal(finished.get(slot.id) ?? 0, before, "nothing ran for a player who left");

    rejoin(mate);
    mate.location = { ...FAR };
    unload(slot);
    mate.messages.length = 0;
    cmd(mate, "plot save");
    playNear(WARMUP + 60, mate, slot, 9);
    assert.equal(count(mate, /^\[SkyGen\] Plot saved\.$/), 1, told(mate));
});

test("the plot deleted while a member is on the way: not taken to the freed space, nothing done", async () => {
    const boss = join("DelBoss");
    const mate = join("DelMate");
    await makeTeam(mods, boss, "Del Crew", [mate]);
    const key = keys.plotKeyOf(boss.id);
    const slot = placeAndGo(mods, boss);
    goFar(mate, slot);
    cmd(mate, "plot save");
    H.runTicks(10);
    // Meanwhile the owner, standing on it, deletes it for ever (both confirms).
    load(slot);
    ui.respond(boss, { selection: 1 });
    ui.respond(boss, { formValues: ["Del Crew"] });
    cmd(boss, "plot delete");
    await flush();
    H.runTicks(20);
    assert.ok(said(boss, /The plot was deleted for ever\./), told(boss));
    assert.equal(saves.manifestOf(key), undefined);
    H.runTicks(WARMUP + 20);
    assert.ok(said(mate, /Your plot moved or changed on the way, so nothing was done\./), told(mate));
    assert.deepEqual(mate.location, FAR, "not moved to a space that is not their plot any more");
    assert.equal(near.tripOf(mate.id), undefined);
});

test("walked off (or pulled back from the void) before it loaded: nothing done, told at once, no ticking area", () => {
    const o = farOwner("Wanderer");
    const { p, slot } = o;
    cmd(p, "plot save");
    H.runTicks(WARMUP + 5); // there; nothing loads
    assert.ok(onPlot(p, slot));
    p.location = { ...FAR };
    H.runTicks(near.HOLD_AFTER + 2 * near.POLL);
    assert.ok(said(p, /You are not on your plot any more, so nothing was done\./), told(p));
    assert.equal(near.tripOf(p.id), undefined);
    assert.deepEqual(holdAreas(), []);
    load(slot);
    H.runTicks(20);
    // (runtime.js's own "walked out of your plot" save may run now; the trip's never does)
    assert.ok(!said(p, /Saving your plot|Plot saved/), told(p));
});

test("already standing on the plot, its far corners unreadable: no teleport, a ticking area after 2 s, saved once, the area gone after", () => {
    const o = farOwner("OnIt");
    const { p, slot } = o;
    const home = claim.homeDest(slot).pos;
    p.location = { ...home };
    loadAround(p, slot, 1); // the chunks round them, not the whole 64x64 cell
    assert.equal(jobs.slotLoaded(slot), false, "sanity: still unreadable");
    cmd(p, "plot save");
    assert.ok(said(p, /Your plot is still loading - waiting for it, to save it\.\.\./), told(p));
    assert.ok(!said(p, /Teleporting/), told(p));
    H.runTicks(near.HOLD_AFTER - 10);
    assert.deepEqual(holdAreas(), [], "not before HOLD_AFTER");
    H.runTicks(20);
    assert.equal(holdAreas().length, 1, "a ticking area over the cell");
    H.runTicks(20);
    assert.equal(count(p, /^\[SkyGen\] Plot saved\.$/), 1, told(p));
    assert.equal(jobsOn(o), 1);
    assert.deepEqual(p.location, home, "nobody was moved");
    H.runTicks(31 * 20);
    assert.deepEqual(holdAreas(), [], "removed once its time is up and no job runs");
    assert.deepEqual(force.forceStatus().areas, [], "and nothing is left on the to-remove list");
});

test("from far, the landing only loads the chunks round it (the simulation distance): the hold reads the rest, saved once", () => {
    const o = farOwner("BigPlot");
    const { p, slot } = o;
    cmd(p, "plot save");
    playNear(WARMUP + 20, p, slot, 1);
    assert.ok(onPlot(p, slot), told(p));
    assert.equal(jobsOn(o), 0, "not readable from the landing alone");
    playNear(near.HOLD_AFTER + 20, p, slot, 1);
    assert.equal(count(p, /^\[SkyGen\] Plot saved\.$/), 1, told(p));
    assert.equal(jobsOn(o), 1);
    H.runTicks(31 * 20);
    assert.deepEqual(holdAreas(), []);
});

test("a wall built on the landing, unseen from far away: lifted on TOP of the column (not into the room above), the anti-cheat told", () => {
    const o = farOwner("Walled");
    const { p, slot } = o;
    const pos = claim.homeDest(slot).pos; // worked out while unloaded, as the trip does
    const x = Math.floor(pos.x);
    const z = Math.floor(pos.z);
    const solid = [pos.y, pos.y + 1, pos.y + 4]; // a wall, a two-high room, its roof
    for (const y of solid) H.setBlock(dim().id, { x, y, z }, "minecraft:stone");
    const before = exempted.length;
    cmd(p, "plot save");
    playNear(WARMUP + 40, p, slot, 9);
    assert.equal(p.location.y, pos.y + 5, `lifted onto the roof: ${JSON.stringify(p.location)}`);
    assert.ok(exempted.slice(before).filter((e) => e === "Walled:move:40").length >= 2, "the teleport and the lift were both exempted");
    assert.equal(count(p, /^\[SkyGen\] Plot saved\.$/), 1, told(p));
    for (const y of solid) H.setBlock(dim().id, { x, y, z }, "minecraft:air");
});

test("TP to Plot (no trip) gets the same lift; a landing in the open is left alone", () => {
    const o = farOwner("TpWalled");
    const { p, slot } = o;
    const pos = claim.homeDest(slot).pos;
    const x = Math.floor(pos.x);
    const z = Math.floor(pos.z);
    H.setBlock(dim().id, { x, y: pos.y + 1, z }, "minecraft:stone"); // head height only
    cmd(p, "plot tp");
    playNear(WARMUP + 40, p, slot, 9);
    assert.equal(p.location.y, pos.y + 2, JSON.stringify(p.location));
    H.setBlock(dim().id, { x, y: pos.y + 1, z }, "minecraft:air");

    goFar(p, slot);
    cmd(p, "plot tp");
    playNear(WARMUP + 40, p, slot, 9);
    assert.equal(p.location.y, pos.y, "nothing in the way: not moved after landing");
});

test("an admin (no warm-up): moved at once, saved once it loads; still refused while tagged", () => {
    const o = farOwner("FarAdmin", { op: true });
    const { p, slot } = o;
    cmd(p, "plot save");
    assert.ok(onPlot(p, slot), "no warm-up for an admin");
    playNear(30, p, slot, 9);
    assert.equal(count(p, /^\[SkyGen\] Plot saved\.$/), 1, told(p));
    goFar(p, slot);
    tag(p);
    cmd(p, "plot save");
    assert.deepEqual(p.location, FAR);
    assert.ok(said(p, /and you are in combat/), told(p));
});

test("no scheduled callback threw; no form was left unanswered", () => {
    assert.deepEqual(H.getExceptions().map(String), []);
    assert.equal(ui.hasUnansweredForm(), false, ui.takeUnansweredFailure());
});

await run();

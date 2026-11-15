// A plot action from too far away (plots/nearplot.js). The owner: "when you save your plot and you are
// too far make it teleport you to your plot to load it, only if you are not in combat". Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.plotfar.test.mjs
//
// The mock never loads a chunk by itself, so play() stands in for the engine: once the player stands
// in their plot's cell, its chunks come in a few ticks later. Everything goes through the real flows:
// /plot save, /plot abandon, /plot delete, the plot menu's Save Plot and Upgrade Plot buttons.
// Covered: too far and not in combat -> TP to Plot's teleport (warm-up, anti-cheat exemption), the
// save runs once when the plot has loaded, nobody is moved back; combat-tagged (any tag, the teleport
// rule off) -> not moved, told the seconds left; a duel / a boss arena fight -> not moved; the plot
// never loads (the hold's ticking area neither) -> a clean failure; asked again on the way (same or another action) -> one
// trip, one save; already near -> no teleport; moving or getting hit during the warm-up -> nothing
// done; Upgrade (charged once, after the load), Abandon (counted after the load, then the confirm),
// Delete Forever (after both confirms); a member is taken to the TEAM plot to save it but refused
// Abandon without a teleport; leaving the team on the way -> not moved, nothing done.
// The rest (dying, logging off, the plot deleted on the way, standing on it, the simulation-distance
// hold, a wall on the landing, a hit on the last tick) is in scenario.plotfar_edge.
// NOT covered: real chunk streaming and its timing (the mock's chunks load when play() says).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness as H, __uiHarness as ui, boot, dim, flush, join, loadPack, makeTeam, placeAndGo, plain, said } from "./plotlib.mjs";

const mods = await loadPack();
// Before boot(): /duel and /duelarena register at the startup event; bosses wires its arena check.
await import("../../BP/scripts/pvp/index.js");
await import("../../BP/scripts/bosses/index.js");
boot(mods);
mods.modules.getModule("pvp").init();
const { claim, plots, keys, saves, grid, menu, money } = mods;
const S = "../../BP/scripts/";
const near = await import(`${S}plots/nearplot.js`);
const jobs = await import(`${S}plots/jobs.js`);
const { workBox } = await import(`${S}plots/cells.js`);
const { upgradeCost } = await import(`${S}plots/upgrade_build.js`);
const { inCombat } = await import(`${S}world/combat.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { inDuel } = await import(`${S}pvp/duels.js`);
const { setExemptHook } = await import(`${S}anticheat/movement_exempt.js`);
const arenas = await import(`${S}bosses/gates_arena.js`);
const sess = await import(`${S}bosses/gates_session.js`);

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
function onPlot(p, slot) {
    const b = workBox(slot);
    const l = p.location;
    return p.dimension.id === slot.dim && l.x >= b.min.x && l.x < b.max.x + 1 && l.z >= b.min.z && l.z < b.max.z + 1;
}
/** Ticks as in the game: `delay` ticks after the player stands in the cell, its chunks are in. */
function play(ticks, p, slot, delay = 10) {
    let since;
    for (let i = 0; i < ticks; i++) {
        H.runTicks(1);
        if (since === undefined && onPlot(p, slot)) since = 0;
        else if (since !== undefined && ++since === delay) load(slot);
    }
}
/** Away from the plot, its chunks gone. runtime.js's "walked out of your own plot" save runs (and fails: unloaded) first. */
function goFar(p, slot) {
    p.location = { ...FAR };
    unload(slot);
    H.runTicks(20);
    assert.equal(jobs.jobCount(), 0);
    p.messages.length = 0;
}
/** A player whose plot is placed, standing far away from it. */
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
async function saveButton(p) {
    ui.pick(p, menu.MENU_BUTTONS[0]);
    await menu.openPlotMenu(p);
    await flush();
}
function tag(p) {
    const q = join(`${p.name}Foe`);
    q.location = { x: p.location.x + 1, y: p.location.y, z: p.location.z };
    H.fireAfter("entityHurt", { hurtEntity: p, damageSource: { damagingEntity: q }, damage: 1 });
    assert.ok(inCombat(p), "sanity: tagged");
}

test("Save Plot from too far, not in combat: TP to Plot's teleport, saved once when it has loaded, not moved back", async () => {
    const o = farOwner("FarSaver");
    const { p, slot } = o;
    const before = slot.lastSave;
    await saveButton(p);
    assert.ok(said(p, /^\[SkyGen\] Your plot is too far away to save from here\. Teleporting you to your plot to load it\.\.\.$/), told(p));
    assert.ok(said(p, /Teleporting to .* in 3s\. Don't move\./), "the usual warm-up");
    assert.ok(near.tripOf(p.id));
    H.runTicks(WARMUP - 10);
    assert.deepEqual(p.location, FAR, "still counting down");
    play(120, p, slot);
    assert.ok(onPlot(p, slot), `on the plot: ${JSON.stringify(p.location)}`);
    assert.ok(exempted.includes("FarSaver:move:40"), "the anti-cheat was told (warps.js applyTeleport)");
    assert.equal(count(p, /^\[SkyGen\] Plot saved\.$/), 1, told(p));
    assert.equal(jobsOn(o), 1, "exactly one save job");
    assert.ok(slot.lastSave > before);
    assert.equal(near.tripOf(p.id), undefined);
    const at = { ...p.location };
    H.runTicks(200);
    assert.deepEqual(p.location, at, "not moved back");
    assert.equal(jobsOn(o), 1);
});

test("/plot save while combat-tagged (any tag, the teleport rule off): not moved, told the seconds left; once it lapses it goes", () => {
    setSetting("combatTeleportBlock", "off");
    const o = farOwner("Tagged");
    const { p, slot } = o;
    tag(p);
    p.messages.length = 0;
    cmd(p, "plot save");
    H.runTicks(WARMUP + 40);
    const m = /Your plot is too far away to save from here, and you are in combat - wait (\d+)s, then try again\./.exec(told(p));
    assert.ok(m && +m[1] >= 1 && +m[1] <= 15, told(p));
    assert.deepEqual(p.location, FAR, "not moved");
    assert.equal(near.tripOf(p.id), undefined);
    assert.equal(jobsOn(o), 0, "nothing saved");
    H.runTicks(16 * 20); // the 15 s tag runs out
    assert.ok(!inCombat(p));
    cmd(p, "plot save");
    play(WARMUP + 40, p, slot);
    assert.ok(onPlot(p, slot) && jobsOn(o) === 1, told(p));
    setSetting("combatTeleportBlock", "night");
});

test("in a duel: not moved, told to leave the duel first", async () => {
    const op = join("DuelOp", { op: true });
    op.location = { x: 9000, y: 65, z: 9000 };
    cmd(op, "duelarena create farring");
    cmd(op, "duelarena pos1 farring");
    op.location = { x: 9010, y: 65, z: 9000 };
    cmd(op, "duelarena pos2 farring");
    const o = farOwner("Duelist");
    const rival = join("DuelRival");
    ui.pick(rival, "§aAccept");
    cmd(o.p, "duel DuelRival");
    await flush();
    assert.ok(inDuel(o.p), "sanity: the duel started");
    const at = { ...o.p.location };
    o.p.messages.length = 0;
    cmd(o.p, "plot save");
    H.runTicks(WARMUP + 20);
    assert.ok(said(o.p, /Your plot is too far away to save from here\. Leave the duel first\./), told(o.p));
    assert.deepEqual(o.p.location, at, "not moved");
    assert.equal(jobsOn(o), 0);
});

test("in a boss arena fight: not moved, told to leave the arena first", () => {
    const op = join("ArenaOp", { op: true });
    for (let x = 11995; x <= 12025; x++) for (let z = 11995; z <= 12025; z++) dim().setBlockType({ x, y: 64, z }, "minecraft:stone");
    op.location = { x: 12000.5, y: 65, z: 12000.5 };
    assert.ok(arenas.setArenaPoint("shadow_golem", "spawn", op).ok);
    op.location = { x: 12010.5, y: 65, z: 12010.5 };
    assert.ok(arenas.setArenaPoint("shadow_golem", "boss", op).ok);
    const o = farOwner("Slayer");
    const s = sess.startSession(o.p, { gate: { id: "g_far", boss: "shadow_golem", dim: dim().id, x: 0, y: 65, z: 0, rot: 0 }, paid: 0 });
    assert.equal(typeof s, "object", `sanity: the fight started (${s})`);
    const at = { ...o.p.location };
    o.p.messages.length = 0;
    cmd(o.p, "plot save");
    H.runTicks(WARMUP + 20);
    assert.ok(said(o.p, /Your plot is too far away to save from here\. Leave the boss arena first\./), told(o.p));
    assert.deepEqual(o.p.location, at, "not moved");
    assert.equal(jobsOn(o), 0);
    sess.clearSessions();
    arenas.clearArenas();
});

test("the plot never loads (not even under the ticking area): a clean failure, nothing saved; a later save starts afresh", () => {
    const o = farOwner("Stuck");
    const { p, slot } = o;
    H.setTickingAreaDelay(Infinity); // the hold's area never brings the chunks in either
    cmd(p, "plot save");
    H.runTicks(WARMUP + near.HOLD_AFTER + near.LOAD_TICKS + 4 * near.POLL); // no play(): the chunks never come
    assert.ok(onPlot(p, slot), "teleported");
    assert.ok(said(p, /Your plot did not load in time, so nothing was done\. Try again\./), told(p));
    assert.equal(jobsOn(o), 0);
    assert.equal(near.tripOf(p.id), undefined, "the trip is over");
    H.runTicks(40 * 20);
    assert.deepEqual(H.tickingAreas(), [], "the hold's area is gone again");
    H.setTickingAreaDelay(2);
    load(slot);
    p.messages.length = 0;
    cmd(p, "plot save");
    H.runTicks(20);
    assert.ok(!said(p, /Teleporting/), "standing on it now: no second trip");
    assert.equal(jobsOn(o), 1);
});

test("asked again on the way (the menu during the warm-up, /plot save and Upgrade while it loads): one trip, one save", async () => {
    const o = farOwner("Twice");
    const { p, slot } = o;
    cmd(p, "plot save");
    H.runTicks(20);
    await saveButton(p);
    play(WARMUP, p, slot, 40); // there, the chunks 40 ticks away
    assert.ok(onPlot(p, slot));
    cmd(p, "plot save");
    ui.pick(p, menu.MENU_BUTTONS[menu.UPGRADE_BUTTON]);
    ui.respond(p, { selection: 0 });
    money.setMoney(p, upgradeCost(0));
    await menu.openPlotMenu(p);
    await flush();
    assert.equal(count(p, /You are already being taken to your plot - wait for it\./), 3, told(p));
    play(80, p, slot, 1);
    assert.equal(count(p, /^\[SkyGen\] Plot saved\.$/), 1, told(p));
    assert.equal(jobsOn(o), 1);
    assert.equal(money.getMoney(p), upgradeCost(0), "the upgrade asked on the way never ran");
});

test("already near: saved at once, nobody is moved", () => {
    const o = farOwner("NearBy");
    const { p, slot } = o;
    load(slot);
    const home = claim.homeDest(slot).pos;
    p.location = { ...home };
    cmd(p, "plot save");
    H.runTicks(20);
    assert.ok(!said(p, /Teleporting/), told(p));
    assert.deepEqual(p.location, home);
    assert.equal(count(p, /^\[SkyGen\] Plot saved\.$/), 1);
});

test("moving, or a hit (teleport rule off), during the warm-up: no teleport, nothing done", () => {
    setSetting("combatTeleportBlock", "off");
    for (const how of ["move", "hit"]) {
        const o = farOwner(how === "move" ? "Fidget" : "Ambushed");
        const { p, slot } = o;
        cmd(p, "plot save");
        H.runTicks(20);
        if (how === "move") p.location = { ...FAR, x: FAR.x + 3 };
        else tag(p);
        play(WARMUP + 40, p, slot);
        assert.ok(said(p, how === "move" ? /Teleport cancelled - you moved\./ : /You are in combat — you can teleport in \d+s\./), told(p));
        assert.ok(said(p, /You did not reach your plot, so nothing was done\./), told(p));
        assert.ok(!onPlot(p, slot) && jobsOn(o) === 0 && !near.tripOf(p.id), told(p));
    }
    setSetting("combatTeleportBlock", "night");
});

test("Upgrade Plot from too far: teleported, built and charged once after the load; in combat: not moved, nothing charged", async () => {
    const o = farOwner("FarUpgrader");
    const { p, slot } = o;
    const price = upgradeCost(0);
    money.setMoney(p, price + 5);
    ui.pick(p, menu.MENU_BUTTONS[menu.UPGRADE_BUTTON]);
    ui.respond(p, { selection: 0 }); // Upgrade once
    await menu.openPlotMenu(p);
    await flush();
    assert.ok(said(p, /Your plot is too far away to upgrade from here\. Teleporting you to your plot to load it\.\.\./), told(p));
    assert.equal(money.getMoney(p), price + 5, "nothing charged before the load");
    play(WARMUP + 60, p, slot);
    assert.equal(slot.level, 1, told(p));
    assert.equal(money.getMoney(p), 5, "charged once");
    assert.equal(count(p, /Plot upgraded to/), 1);

    const q = farOwner("TaggedUpgrader");
    money.setMoney(q.p, 1e9);
    tag(q.p);
    q.p.messages.length = 0;
    ui.pick(q.p, menu.MENU_BUTTONS[menu.UPGRADE_BUTTON]);
    ui.respond(q.p, { selection: 0 });
    await menu.openPlotMenu(q.p);
    await flush();
    H.runTicks(WARMUP + 20);
    assert.ok(said(q.p, /too far away to upgrade from here, and you are in combat - wait \d+s/), told(q.p));
    assert.deepEqual(q.p.location, FAR);
    assert.equal(money.getMoney(q.p), 1e9);
    assert.equal(q.slot.level ?? 0, 0);
});

test("/plot abandon from too far: counted after the trip, then the confirm (cancelled: nothing changed)", async () => {
    const o = farOwner("FarAbandon");
    const { p, slot } = o;
    ui.respond(p, { selection: 0 }); // the Abandon confirm, when it comes: Cancel
    cmd(p, "plot abandon");
    assert.ok(said(p, /too far away to reset from here\. Teleporting you to your plot to load it/), told(p));
    play(WARMUP + 40, p, slot);
    await flush();
    assert.ok(said(p, /Counting what is on your plot/) && said(p, /Nothing was changed\./), told(p));
    assert.equal(slot.ownerId, p.id, "still placed and theirs");
    assert.equal(ui.hasUnansweredForm(), false);
});

test("/plot delete from too far, after both confirms: the trip, then deleted once (the wipe sends them to spawn)", async () => {
    const o = farOwner("FarDeleter");
    const { p, slot } = o;
    ui.respond(p, { selection: 1 }); // Continue
    ui.respond(p, { formValues: [p.name] }); // the name typed
    cmd(p, "plot delete");
    await flush();
    assert.ok(said(p, /too far away to delete from here\. Teleporting you to your plot to load it/), told(p));
    assert.ok(saves.manifestOf(p.id), "nothing deleted before the load");
    play(WARMUP + 200, p, slot);
    assert.equal(count(p, /The plot was deleted for ever\./), 1, told(p));
    assert.equal(saves.manifestOf(p.id), undefined);
    assert.equal(slot.ownerId, undefined, "the space is free");
});

test("a team member: taken to the TEAM plot to save it; Abandon is the owner's and refused without a teleport; leaving the team on the way: nothing done", async () => {
    const boss = join("FarBoss");
    const mate = join("FarMate");
    await makeTeam(mods, boss, "Far Crew", [mate]);
    const key = keys.plotKeyOf(boss.id);
    const slot = placeAndGo(mods, boss);
    boss.location = { ...FAR };
    goFar(mate, slot);
    cmd(mate, "plot abandon");
    H.runTicks(WARMUP + 20);
    assert.ok(said(mate, /Only the team owner \(FarBoss\)/) && !said(mate, /Teleporting/), told(mate));
    assert.deepEqual(mate.location, FAR, "not moved for a plot that is not theirs to wipe");

    const jobsBefore = finished.get(slot.id) ?? 0;
    cmd(mate, "plot save");
    play(WARMUP + 40, mate, slot);
    assert.ok(onPlot(mate, slot) && said(mate, /^\[SkyGen\] Plot saved\.$/), told(mate));
    assert.equal((finished.get(slot.id) ?? 0) - jobsBefore, 1);

    goFar(mate, slot);
    const saved = finished.get(slot.id) ?? 0;
    cmd(mate, "plot save");
    H.runTicks(20);
    assert.ok(mods.teams.leaveTeam(mate).ok !== false);
    assert.notEqual(keys.plotKeyOf(mate.id), key);
    play(WARMUP + 40, mate, slot);
    assert.ok(said(mate, /Your plot moved or changed on the way, so nothing was done\./), told(mate));
    assert.deepEqual(mate.location, FAR, "asked again right before the move: an ex-member is not taken to the team's plot");
    assert.equal(finished.get(slot.id) ?? 0, saved, "the team plot was not saved for an ex-member");
});

test("no scheduled callback threw; no form was left unanswered", () => {
    assert.deepEqual(H.getExceptions().map(String), []);
    assert.equal(ui.hasUnansweredForm(), false, ui.takeUnansweredFailure());
});

await run();

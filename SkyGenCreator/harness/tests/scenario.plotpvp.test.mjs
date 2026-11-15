// PvP on plots. The owner (2026-09-27): "make it so when you go into plots you dont get weakness
// unless the plot is closed pvp will always be on but you still have to pay to close your plot".
// Run:  node --import ./harness/register.mjs harness/tests/scenario.plotpvp.test.mjs
//
// Covered: an OPEN plot is PvP on - no pvp:false on its region, no weakness (nor resistance) from
// the protection sweep, a hit is not refunded and combat-tags both players, class abilities may
// hit (abilities_safety.js pvpAllowed reads the same region flag); a player carrying the sweep's
// weakness from a no-PvP zone loses it on walking in, an ordinary weakness potion is kept; an old
// saved "No PvP" rule, an old pvp:false region flag and the old admin default are ignored; a
// CLOSED plot (paid, plots/lock.js) is no-PvP as before - the flag at once, weakness, hits refunded,
// nobody tagged; the closing running out (wall clock) and "Open Now" both bring PvP back without a
// restart; Plot Settings and Admin > Plots > Settings have no PvP toggle, setRule("noPvp") does
// nothing and no manifest stores the rule; the closing prices are unchanged. Review round: the last
// block row on a plot's +x/+z side counts as the plot (world/regions.js floors a float location);
// a player-on-player hit to OR from a closed plot is cancelled in the beta before event (arrows by
// their shooter) and refunded without it; a visitor there may not throw splash/lingering potions;
// a combat-tagged owner cannot close an open plot; the Close Plot form says the no-PvP weakness hits
// the team too.
// The clock is Date.now(), frozen here and moved by hand.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness, __uiHarness, boot, dim, flush, join, loadPack, peekForm, placeAndGo, plain, settle, stand } from "./plotlib.mjs";

let clock = Date.now();
Date.now = () => clock;
const MIN = 60000;

const mods = await loadPack();
boot(mods);
const { plots, keys, saves, grid, money, settingsMenu, claim } = mods;
const lock = await import("../../BP/scripts/plots/lock.js");
const { createRegion, deleteRegion, getRegion, regionAt, setFlag } = await import("../../BP/scripts/world/regions.js");
const { inCombat } = await import("../../BP/scripts/world/combat.js");
const { openPlotsAdmin } = await import("../../BP/scripts/plots/admin.js");
const { pvpAllowed } = await import("../../BP/scripts/classes/abilities_safety.js");

mods.warps.setSpawn(dim().id, { x: 0, y: 65, z: 0 }, { x: 0, y: 0 });
for (let i = 0; i < 4; i++) assert.ok(grid.createSpaceAt(dim(), { x: 3000 + i * 128, y: 64, z: 3000 }, 0).ok);

// Effects the way the game keeps them: one per type, the last addEffect wins.
function withEffects(p) {
    const fx = new Map();
    const id = (t) => String(t).replace(/^minecraft:/, "");
    p.addEffect = (t, duration, opts) => {
        const e = { typeId: id(t), duration, amplifier: opts?.amplifier ?? 0, isValid: true };
        fx.set(id(t), e);
        return e;
    };
    p.getEffect = (t) => fx.get(id(t));
    p.getEffects = () => [...fx.values()];
    p.removeEffect = (t) => fx.delete(id(t));
    p.fx = fx;
    return p;
}

const weak = (p) => p.fx.get("weakness");
const sweepWeak = (p) => weak(p)?.amplifier === 255; // the protection sweep's no-PvP weakness

/** A hit from `attacker` on `victim` for 5: true when the plot gave the damage back. */
function hit(victim, attacker) {
    victim._health.current = 10;
    __harness.fireAfter("entityHurt", { hurtEntity: victim, damageSource: { damagingEntity: attacker }, damage: 5 });
    return victim._health.current === 15;
}

/** Let every combat tag run out (15 s) so the next hit starts from nothing. */
function untag(...players) {
    settle(320);
    for (const p of players) assert.equal(inCombat(p), false, `${p.name} is out of combat`);
}

const alice = withEffects(join("Alice")); // the plot owner
const vic = withEffects(join("Vic")); // a visitor
const carl = withEffects(join("Carl")); // someone who picks a fight
const boss = join("Boss", { op: true });
const slotA = placeAndGo(mods, alice);
const keyA = keys.plotKeyOf(alice.id);
const region = () => getRegion(slotA.region);

function allOnPlot() {
    stand(alice, slotA, { x: 4, y: 6, z: 4 });
    stand(vic, slotA, { x: 5, y: 6, z: 5 });
    stand(carl, slotA, { x: 6, y: 6, z: 6 });
}

test("an OPEN plot is PvP on: no pvp:false, no weakness or resistance, a hit lands and tags both", () => {
    assert.equal(lock.isClosed(keyA), false, "a plot starts open");
    assert.notEqual(region().flags.pvp, false, "the plot's region does not switch PvP off");
    assert.equal(keys.rulesOf(keyA).noPvp, false);
    allOnPlot();
    settle(12); // the protection sweep runs every 10 ticks
    for (const p of [alice, vic, carl]) {
        assert.equal(weak(p), undefined, `${p.name} has no weakness on an open plot`);
        assert.equal(p.fx.get("resistance"), undefined, `${p.name} has no resistance either`);
    }
    untag(vic, carl);
    assert.equal(hit(vic, carl), false, "the damage is not given back");
    assert.equal(inCombat(vic), true, "the victim is combat-tagged");
    assert.equal(inCombat(carl), true, "and so is the attacker");
    assert.equal(hit(alice, vic), false, "the owner can be hit on her own open plot too");
    assert.equal(pvpAllowed(vic, carl), true, "class abilities may hit players here (same region flag)");
});

test("walking onto an open plot takes off the no-PvP weakness a player brings along; a real potion stays", () => {
    createRegion("pvp_test_spawn", dim(), { x: -20, y: 0, z: -20 }, { x: 20, y: 200, z: 20 });
    setFlag("pvp_test_spawn", "pvp", false);
    vic.location = { x: 0.5, y: 65, z: 0.5 };
    settle(11);
    assert.ok(sweepWeak(vic), "at a no-PvP spawn the sweep gives weakness, as before");
    stand(vic, slotA);
    settle(11);
    assert.equal(weak(vic), undefined, "gone within one sweep of stepping onto the open plot");
    vic.addEffect("weakness", 600, { amplifier: 0 });
    settle(11);
    assert.equal(weak(vic)?.amplifier, 0, "a weakness potion (or a class debuff) is not the sweep's to remove");
    vic.removeEffect("weakness");
    deleteRegion("pvp_test_spawn");
});

test("an old saved 'No PvP' rule, an old pvp:false flag and the old admin default are all ignored", () => {
    const m = saves.manifestOf(keyA);
    m.rules = { ...m.rules, noPvp: true }; // saved while the free owner toggle was ON
    plots.setCfg("defaultNoPvp", true); // the old default, still in an old world's config
    setFlag(slotA.region, "pvp", false); // and the region as the old version left it
    assert.equal(keys.rulesOf(keyA).noPvp, false, "the stored rule is ignored");
    settle(25);
    assert.notEqual(region().flags.pvp, false, "the region is put right without a restart");
    allOnPlot();
    settle(12);
    assert.equal(weak(vic), undefined, "no weakness");
    untag(vic, carl);
    assert.equal(hit(vic, carl), false, "no refund");
    assert.equal(inCombat(vic), true, "and the hit tags");
    const fresh = saves.ensureManifest("pvp-test-new-player", "Newbie");
    assert.equal(fresh.rules?.noPvp, undefined, "a new plot does not store a PvP rule");
});

test("a CLOSED plot is no-PvP as before: the flag at once, weakness, hits refunded, nobody tagged", () => {
    money.setMoney(alice, 1000000);
    const price = lock.closePrice(30);
    const res = lock.closePlot(alice, keyA, 30);
    assert.ok(res.ok, res.error);
    assert.equal(money.getMoney(alice), 1000000 - price, "closing is still paid for");
    assert.equal(region().flags.pvp, false, "PvP off the moment it is closed");
    assert.equal(keys.rulesOf(keyA).noPvp, true);
    allOnPlot();
    settle(11);
    for (const p of [alice, vic, carl]) assert.ok(sweepWeak(p), `${p.name} gets the no-PvP weakness`);
    untag(vic, carl);
    assert.equal(hit(vic, carl), true, "the damage is given back");
    assert.equal(inCombat(vic), false, "nobody is tagged by a hit on a closed plot");
    assert.equal(inCombat(carl), false);
    carl.location = { x: 0.5, y: 65, z: 900.5 }; // out on open ground, hitting in
    assert.equal(hit(vic, carl), true, "a hit from outside is given back too");
    assert.equal(pvpAllowed(vic, carl), false, "class abilities leave a player on a closed plot alone");
});

test("the paid closing runs out: PvP comes back by itself, no restart", () => {
    allOnPlot();
    clock += 31 * MIN;
    assert.equal(lock.isClosed(keyA), false);
    assert.equal(keys.rulesOf(keyA).noPvp, false, "the rule follows the clock at once");
    settle(25);
    assert.notEqual(region().flags.pvp, false, "the region follows within a second");
    settle(11);
    for (const p of [alice, vic, carl]) assert.equal(weak(p), undefined, `${p.name}'s weakness is taken off`);
    untag(vic, carl);
    assert.equal(hit(vic, carl), false, "hits land again");
    assert.equal(inCombat(vic), true);
    assert.equal(pvpAllowed(vic, carl), true);
});

test("'Open Now' brings PvP back at once", () => {
    assert.ok(lock.closePlot(alice, keyA, 15).ok);
    assert.equal(region().flags.pvp, false);
    assert.ok(lock.openNow(alice, keyA).ok);
    assert.notEqual(region().flags.pvp, false, "no waiting for the sweep");
    assert.equal(keys.rulesOf(keyA).noPvp, false);
});

test("Plot Settings has no PvP toggle; it says PvP is on while open, off while closed", async () => {
    const d = await peekForm(alice, () => settingsMenu.openPlotSettings(alice, () => undefined));
    assert.ok(!d.buttons.some((b) => /pvp/i.test(b.text)), d.buttons.map((b) => b.text).join(" | "));
    assert.match(plain(d.body), /PvP on this plot: on/);
    assert.match(plain(claim.describeMyPlot(alice)), /PvP: on/);
    assert.ok(lock.closePlot(alice, keyA, 15).ok);
    const c = await peekForm(alice, () => settingsMenu.openPlotSettings(alice, () => undefined));
    assert.ok(!c.buttons.some((b) => /pvp/i.test(b.text)));
    assert.match(plain(c.body), /PvP on this plot: off while it is closed/);
    assert.match(plain(claim.describeMyPlot(alice)), /PvP: off/);
    assert.ok(lock.openNow(alice, keyA).ok);
});

test("setRule('noPvp') does nothing, and no manifest keeps the rule", () => {
    keys.setRule(keyA, "noPvp", true);
    assert.equal(keys.rulesOf(keyA).noPvp, false);
    assert.notEqual(region().flags.pvp, false);
    keys.setRule(keyA, "shareGens", false);
    assert.equal(saves.manifestOf(keyA).rules.noPvp, undefined, "the old stored value is dropped on the next write");
    assert.equal(keys.rulesOf(keyA).shareGens, false, "other rules still save");
    keys.setRule(keyA, "shareGens", true);
});

test("Admin > Plots > Settings has no 'No PvP' default any more", async () => {
    __uiHarness.pick(boss, "Settings");
    __uiHarness.respond(boss, { canceled: true }); // the admin menu opens again after the form
    const running = openPlotsAdmin(boss, () => undefined);
    const form = await __uiHarness.discover(boss);
    await running;
    await flush();
    assert.ok(form?.fields?.length, "the settings form was shown");
    assert.ok(!form.fields.some((f) => /pvp/i.test(f.label ?? "")), form.fields.map((f) => f.label).join(" | "));
    assert.equal(plots.CFG_DEFAULTS.defaultNoPvp, undefined, "and no default for it");
});

test("closing prices are unchanged", () => {
    assert.equal(lock.DEFAULT_PRICE_PER_HOUR, 15000);
    assert.equal(lock.DEFAULT_STEEPNESS, 1.2);
    assert.equal(lock.closePrice(60), 15000);
});

// --- review round: edges, shots out of a closed plot, closing mid-fight, the form's wording --------

/** The 2.11 beta's cancellable hurt event, as the engine fires it before the damage lands. */
function hurtBefore(victim, damageSource) {
    return __harness.fireBefore("entityHurt", { hurtEntity: victim, damage: 5, damageSource });
}
/** An arrow whose hit names only the projectile; its owner is the shooter. */
const arrowFrom = (shooter) => ({ typeId: "minecraft:arrow", getComponent: (id) => (id === "minecraft:projectile" ? { owner: shooter } : undefined) });
const road = (p, x = 0.5) => (p.location = { x, y: 65, z: 900.5 }); // open ground, no region

test("the last block row on a plot's +x and +z side is the plot: no weakness there from a no-PvP zone around it", () => {
    const s = slotA;
    createRegion("pvp_edge_zone", dim(), { x: s.min.x - 30, y: s.min.y - 10, z: s.min.z - 30 }, { x: s.max.x + 30, y: s.max.y + 10, z: s.max.z + 30 });
    setFlag("pvp_edge_zone", "pvp", false);
    assert.equal(lock.isClosed(keyA), false, "the plot is open");
    const y = s.min.y + 6;
    const edges = [
        { x: s.max.x + 0.5, y, z: s.min.z + 5.5 }, // last row on the +x side
        { x: s.min.x + 5.5, y, z: s.max.z + 0.99 }, // last row on the +z side
        { x: s.max.x + 0.01, y: y + 0.5, z: s.max.z + 0.5 }, // the +x +z corner block, on a slab
    ];
    for (const loc of edges) {
        vic.location = loc;
        assert.equal(regionAt(dim(), loc)?.name, s.region, `x ${loc.x}, z ${loc.z} (block ${Math.floor(loc.x)}, ${Math.floor(loc.z)}) is the plot's region`);
        settle(11);
        assert.equal(weak(vic), undefined, `no weakness on the open plot's edge at x ${loc.x}, z ${loc.z}`);
        assert.equal(pvpAllowed(vic, carl), true, "and class abilities see PvP on there too");
    }
    vic.location = { x: s.max.x + 1.5, y, z: s.min.z + 5.5 }; // one block past the edge
    assert.equal(regionAt(dim(), vic.location)?.name, "pvp_edge_zone");
    settle(11);
    assert.ok(sweepWeak(vic), "one block past the edge is the no-PvP zone again");
    vic.location = { x: s.min.x - 0.5, y, z: s.min.z + 5.5 }; // just past the -x side (block min.x - 1)
    assert.equal(regionAt(dim(), vic.location)?.name, "pvp_edge_zone", "the -x side was already right and stays so");
    deleteRegion("pvp_edge_zone");
    settle(11);
    assert.equal(weak(vic), undefined);
});

test("a closed plot is no shelter to shoot from: a hit to OR from it is cancelled, arrows too, and nobody is tagged", () => {
    untag(alice, vic, carl);
    assert.ok(lock.closePlot(alice, keyA, 15).ok);
    stand(alice, slotA); // the owner, on her closed plot
    road(carl);
    assert.equal(hurtBefore(carl, { cause: "entityAttack", damagingEntity: alice }).cancel, true, "her melee out of the plot does not land");
    assert.equal(hurtBefore(carl, { cause: "projectile", damagingProjectile: arrowFrom(alice) }).cancel, true, "nor her arrow");
    assert.equal(hurtBefore(alice, { cause: "projectile", damagingProjectile: arrowFrom(carl) }).cancel, true, "and an arrow shot in is cancelled before it lands (a killing one too)");
    assert.equal(hurtBefore(alice, { cause: "entityAttack", damagingEntity: carl }).cancel, true, "a hit from the road as well");
    // Without the beta event the damage is given back afterwards, whichever side stands on the plot.
    assert.equal(hit(carl, alice), true, "a hit from the closed plot is given back");
    assert.equal(hit(alice, carl), true, "a hit on the closed plot is given back");
    assert.equal(inCombat(carl), false, "and nobody is tagged by either");
    assert.equal(inCombat(alice), false);
    road(vic, 2.5);
    assert.equal(hurtBefore(vic, { cause: "entityAttack", damagingEntity: carl }).cancel, false, "two players on open ground are none of the plot's business");
    const zombie = dim().spawnEntity("minecraft:zombie", { x: 1.5, y: 65, z: 900.5 });
    assert.equal(hurtBefore(alice, { cause: "entityAttack", damagingEntity: zombie }).cancel, false, "a mob still hurts her");
    zombie.remove();
    assert.ok(lock.openNow(alice, keyA).ok);
    assert.equal(hurtBefore(carl, { cause: "entityAttack", damagingEntity: alice }).cancel, false, "open again: her hit lands");
    assert.equal(hurtBefore(alice, { cause: "projectile", damagingProjectile: arrowFrom(carl) }).cancel, false, "and so does one on her");
});

test("a visitor on a closed plot cannot throw a splash or lingering potion; on an open plot they can", () => {
    assert.ok(lock.closePlot(alice, keyA, 15).ok);
    stand(vic, slotA);
    const throwIt = (typeId) => __harness.fireBefore("itemUse", { source: vic, itemStack: { typeId, amount: 1 } }).cancel === true;
    assert.equal(throwIt("minecraft:splash_potion"), true, "splash potion refused");
    assert.equal(throwIt("minecraft:lingering_potion"), true, "lingering potion refused");
    assert.equal(throwIt("minecraft:potion"), false, "drinking one is fine");
    assert.ok(lock.openNow(alice, keyA).ok);
    assert.equal(throwIt("minecraft:splash_potion"), false, "open plot: allowed");
});

test("a combat-tagged owner cannot close an open plot (no escaping a fight); adding time to a closed one is allowed", async () => {
    untag(alice, carl);
    money.setMoney(alice, 1000000);
    road(alice);
    road(carl, 1.5);
    hit(alice, carl); // a fight on open ground tags both
    assert.equal(inCombat(alice), true, "sanity: she is in combat");
    const before = money.getMoney(alice);
    const res = lock.closePlot(alice, keyA, 15);
    assert.equal(res.ok, false, "refused while tagged");
    assert.match(plain(res.error), /in combat.*close your plot in \d+s/);
    assert.equal(money.getMoney(alice), before, "and nothing is charged");
    assert.equal(lock.isClosed(keyA), false);
    assert.notEqual(region().flags.pvp, false, "PvP stays on");
    alice.messages.length = 0;
    await lock.openClosePlot(alice, keyA, () => undefined); // the menu button says why and shows no form
    assert.ok(alice.messages.some((m) => /in combat/.test(plain(m))), alice.messages.join(" | "));
    untag(alice, carl);
    assert.ok(lock.closePlot(alice, keyA, 15).ok, "out of combat it closes");
    hit(alice, carl); // both on the road again: tagged
    assert.equal(inCombat(alice), true);
    assert.ok(lock.closePlot(alice, keyA, 15).ok, "already closed: more time changes no PvP, so it is allowed");
    assert.ok(lock.openNow(alice, keyA).ok, "'Open Now' is never refused for combat");
});

test("the Close Plot form does not say the team is spared the no-PvP weakness", async () => {
    untag(alice, carl);
    if (lock.isClosed(keyA)) assert.ok(lock.openNow(alice, keyA).ok); // the first-close form, not "Add Closing Time"
    const d = await peekForm(alice, () => lock.openClosePlot(alice, keyA, () => undefined));
    const label = plain(d.fields?.[0]?.label ?? "");
    assert.match(label, /PvP is off for everyone on it while it is closed, you and your team too/, label);
    assert.match(label, /melee does no damage there/);
    assert.ok(!/trusted players are not affected/.test(label), "the old blanket 'not affected' line is gone");
    assert.ok(label.indexOf("trusted players") < label.indexOf("PvP is off"), "the team sentence is about clicks and comes before the PvP one");
});

await run();

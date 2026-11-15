// Shared set-up for the team-plot scenario tests (scenario.plotteams / plotmenu / plotupgrade).
// Loads world + gens + social + plots exactly as main.js would, and gives the tests the small
// helpers they all need. Each test file is its own Node process, so this runs once per file.
import assert from "node:assert/strict";
import { ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

export async function loadPack(q = "") {
    const mods = {};
    mods.modules = await import(`../../BP/scripts/core/modules.js${q}`);
    const { registerAll } = await import(`../../BP/scripts/core/cmd.js${q}`);
    await import(`../../BP/scripts/world/index.js${q}`);
    mods.warps = await import(`../../BP/scripts/world/warps.js${q}`);
    await import(`../../BP/scripts/gens/index.js${q}`);
    await import(`../../BP/scripts/social/index.js${q}`);
    await import(`../../BP/scripts/plots/index.js${q}`);
    mods.plots = await import(`../../BP/scripts/plots/plots.js${q}`);
    mods.claim = await import(`../../BP/scripts/plots/claim.js${q}`);
    mods.keys = await import(`../../BP/scripts/plots/keys.js${q}`);
    mods.saves = await import(`../../BP/scripts/plots/saves.js${q}`);
    mods.grid = await import(`../../BP/scripts/plots/grid.js${q}`);
    mods.labels = await import(`../../BP/scripts/plots/labels.js${q}`);
    mods.menu = await import(`../../BP/scripts/plots/menu.js${q}`);
    mods.settingsMenu = await import(`../../BP/scripts/plots/menu_settings.js${q}`);
    mods.teamsync = await import(`../../BP/scripts/plots/teamsync.js${q}`);
    mods.teams = await import(`../../BP/scripts/social/teams.js${q}`);
    mods.genStorage = await import(`../../BP/scripts/gens/storage.js${q}`);
    mods.genRegistry = await import(`../../BP/scripts/gens/registry.js${q}`);
    mods.money = await import(`../../BP/scripts/core/money.js${q}`);
    mods.prices = await import(`../../BP/scripts/eco/prices.js${q}`);
    mods.rules = await import(`../../BP/scripts/social/rules.js${q}`);
    mods.registerAll = registerAll;
    return mods;
}

// `baseWidth`: these suites were written for a 20-wide plot and place blocks up to 11 in from its
// corner, so they set the global base width (an admin setting: Admin > Plots > Plot size) to 20.
// The shipped default is 6 (scenario.plotcells runs on it: baseWidth 0 keeps the default).
export function boot(mods, { startup = true, baseWidth = 20 } = {}) {
    if (startup) {
        system.beforeEvents.startup.subscribe((ev) => mods.registerAll(ev.customCommandRegistry));
        __harness.fireStartup();
    }
    __harness.fireWorldLoad();
    for (const id of ["world", "gens", "social", "plots"]) mods.modules.getModule(id).init();
    if (baseWidth) mods.plots.setCfg("size", { x: baseWidth, y: 15, z: baseWidth });
    // The server rules form would take the first queued answer of every player who joins.
    mods.rules.rulesData().showOnFirstJoin = false;
    mods.rules.saveRules();
}

export const dim = () => __harness.dimension();

export function join(name, { op = false } = {}) {
    const p = __harness.addPlayer({ name, op, location: { x: 0, y: 65, z: 0 } });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(1);
    return p;
}

export function rejoin(p) {
    __harness.rejoinPlayer(p);
    p.location = { x: 0, y: 65, z: 0 };
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(1);
    return p;
}

export function leave(p) {
    __harness.fireBefore("playerLeave", { player: p });
    __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    __harness.removePlayer(p);
}

export function settle(n = 60) {
    __harness.runTicks(n);
}

export async function flush() {
    for (let i = 0; i < 30; i++) await Promise.resolve();
}

export function at(slot, off) {
    return { x: slot.min.x + off.x, y: slot.min.y + off.y, z: slot.min.z + off.z };
}

export function stand(p, slot, off = { x: 5, y: 6, z: 5 }) {
    const pos = at(slot, off);
    p.location = { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 };
}

export function typeAt(slot, off) {
    return dim().getBlock(at(slot, off))?.typeId;
}

// A real break attempt through the shared before-event chain: true = something cancelled it. The
// player holds a pickaxe, so a gen (which needs its tool) is judged on permission alone.
export function blocked(player, pos, setStone = true) {
    const d = dim();
    if (setStone) d.setBlockType(pos, "minecraft:stone");
    const ev = __harness.fireBefore("playerBreakBlock", { player, block: d.getBlock(pos), dimension: d, itemStack: new ItemStack("minecraft:netherite_pickaxe", 1) });
    return ev.cancel === true;
}

export function tapBlock(player, pos, itemStack) {
    const d = dim();
    const ev = __harness.fireBefore("playerInteractWithBlock", { player, block: d.getBlock(pos), dimension: d, itemStack, blockFace: "Up", isFirstEvent: true });
    __harness.runTicks(1);
    return ev.cancel === true;
}

/** The next form shown to this player, declared but not answered (the spy cancels it). */
export async function peekForm(player, open) {
    const seen = __uiHarness.discover(player);
    await open();
    return seen;
}

export const plain = (t) => String(t ?? "").replace(/§./g, "");

export function said(p, re) {
    return p.messages.some((m) => re.test(plain(m)));
}

/** owner creates a team, every other player accepts through the real invite prompt. */
export async function makeTeam(mods, owner, name, members) {
    const r = mods.teams.createTeam(owner, name);
    assert.ok(r.ok, r.error);
    for (const m of members) {
        __uiHarness.respond(m, { selection: 1 });
        const inv = mods.teams.inviteToTeam(owner, m.name);
        assert.ok(inv.ok, inv.error);
        await flush();
    }
    return r.team;
}

/** TP to Plot for a player whose plot is packed away: placed, then (after the warm-up) there. */
export function placeAndGo(mods, player) {
    const res = mods.claim.tpToPlot(player);
    assert.ok(res.ok, res.error);
    settle(90);
    const slot = mods.plots.slotOf(mods.keys.plotKeyOf(player.id));
    assert.ok(slot, `${player.name}'s plot should be placed`);
    return slot;
}

export function genAt(mods, slot, off, owner, extra = {}) {
    const pos = at(slot, off);
    dim().setBlockType(pos, mods.genRegistry.getGenType("cobblestone").block);
    mods.genStorage.setGen(dim(), pos, { t: "cobblestone", o: owner.id, n: owner.name, ...extra });
    return pos;
}

export function eggsIn(player, typeId = "cobblestone") {
    const c = player.getComponent("minecraft:inventory").container;
    let n = 0;
    for (let i = 0; i < c.size; i++) {
        const s = c.getItem(i);
        if (s && (s.getLore?.() ?? []).some((l) => l === `§8#${typeId}`)) n += s.amount;
    }
    return n;
}

export function labelsOf(mods, slot) {
    return dim()
        .getEntities({ type: "sg:hologram", tags: [`sgplotlbl:${slot.id}`] })
        .filter((e) => e.isValid !== false);
}

export { ItemStack, __harness, __uiHarness };

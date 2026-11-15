// Shared setup for scenario.afk_cmd / scenario.afk_power (koth/afk_cmd.js, koth/afk_power.js): every
// module /afk touches (gens, eco, world, social, server, pvp, crates, bosses, koth, the anti-cheat's
// movement hook), the preset crates, an admin and one AFK zone "AFK Room" with a stone floor.
// Time: koth ticks once a second (every 20 ticks), so sec(n) = runTicks(20 * n) is exactly n passes.
import assert from "node:assert/strict";
import { system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const S = "../../BP/scripts/";
export const { registerAll } = await import(S + "core/cmd.js");
export const { getModule } = await import(S + "core/modules.js");
export const { initStats, getStat } = await import(S + "core/stats.js");
export const { initMoney, getMoney, setMoney } = await import(S + "core/money.js");
export const { setSetting } = await import(S + "core/settings.js");
await import(S + "gens/index.js");
await import(S + "eco/index.js");
await import(S + "world/index.js");
await import(S + "social/index.js");
await import(S + "pvp/index.js");
await import(S + "crates/index.js");
await import(S + "server/index.js");
await import(S + "anticheat/movement.js"); // plugs anticheat/core.js exempt() into movement_exempt.js
await import(S + "koth/index.js");
await import(S + "bosses/index.js");
export const { initAntiIdle } = await import(S + "world/antiidle.js");
export const { setPrestigeLevel } = await import(S + "server/prestige.js");
export const { setPlayerRank, listRanks } = await import(S + "eco/ranks.js");
export const { isExempt } = await import(S + "anticheat/core.js");
export const { installPresets } = await import(S + "crates/presets.js");
export const { getCrate } = await import(S + "crates/store.js");
export const { keyCrateOf } = await import(S + "crates/keys.js");
export const { setGen } = await import(S + "gens/storage.js");
export const { eggTypeOf, isGenEgg } = await import(S + "gens/registry.js");
export const { genShopTypes } = await import(S + "eco/genshop.js");
export const { genOpts } = await import(S + "gens/levels.js");
export const { inDuel } = await import(S + "pvp/duels.js");
export const common = await import(S + "server/common.js");
export const store = await import(S + "koth/store.js");
export const afk = await import(S + "koth/afk.js");
export const cmd = await import(S + "koth/afk_cmd.js");
export const power = await import(S + "koth/afk_power.js");
export const powerAdmin = await import(S + "koth/afk_power_admin.js");
export const afkAdmin = await import(S + "koth/afk_admin.js");
export const kothPlayer = await import(S + "koth/player.js");
export const arenas = await import(S + "bosses/gates_arena.js");
export const sess = await import(S + "bosses/gates_session.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
initStats();
initMoney();
for (const id of ["gens", "eco", "world", "social", "server", "pvp", "koth"]) getModule(id).init();
initAntiIdle();
installPresets(); // the preset crates the key prizes default to

export const dim = __harness.dimension();
export const OFF = { x: 600.5, y: 65, z: 600.5 };
export const IN = { x: 203.5, y: 65, z: 203.5 };
export const boss = __harness.addPlayer({ name: "Boss", op: true, location: { x: 190.5, y: 65, z: 190.5 } });

for (let x = 198; x <= 208; x++) for (let z = 198; z <= 208; z++) dim.setBlockType({ x, y: 64, z }, "minecraft:stone");
const made = afkAdmin.createAfkZone(boss, { dimension: dim, min: { x: 200, y: 64, z: 200 }, max: { x: 206, y: 67, z: 206 }, fromWand: false }, "AFK Room");
assert.ok(made.ok, made.error);
export const room = made.zone;

export async function flush() {
    for (let i = 0; i < 100; i++) await Promise.resolve();
}
export async function drive(opener, label) {
    __uiHarness.clear();
    __harness.clearExceptions();
    await opener();
    await flush();
    const ex = __harness.getExceptions();
    assert.deepEqual(ex, [], `${label} threw: ${ex[0]?.stack ?? ex[0]}`);
    assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
}
export function sec(n = 1) {
    for (let i = 0; i < n; i++) __harness.runTicks(20);
}
export function put(p, pos) {
    p.teleport({ ...pos });
}
export function inv(p) {
    return p.getComponent("minecraft:inventory").container;
}
export function stacks(p) {
    const c = inv(p);
    const out = [];
    for (let i = 0; i < c.size; i++) if (c.getItem(i)) out.push(c.getItem(i));
    return out;
}
export function keysOf(p, crateId) {
    return stacks(p).filter((s) => keyCrateOf(s) === crateId).reduce((n, s) => n + s.amount, 0);
}
export function plain(t) {
    return String(t ?? "").replace(/§./g, "");
}
export function bar(p) {
    return plain(p.hud.actionBar);
}
export function msgs(p) {
    return p.messages.map(plain);
}
export function lastMsg(p) {
    return plain(p.messages[p.messages.length - 1]);
}
export function said(p, re) {
    return msgs(p).some((m) => re.test(m));
}
export function near(p, pos, r = 1.5) {
    return Math.hypot(p.location.x - pos.x, p.location.z - pos.z) <= r && p.dimension.id === dim.id;
}
let n = 0;
export function newPlayer(name, { rebirth = 0, rank, at = OFF } = {}) {
    const p = __harness.addPlayer({ name: name ?? `P${++n}`, location: { ...at } });
    setMoney(p, 0);
    setPrestigeLevel(p, rebirth);
    if (rank) assert.ok(setPlayerRank(p, rank), rank);
    return p;
}
let gx = 1000;
/** Give `p` `count` gens of `typeId` at `level` / `tier` (records only - what the score reads). */
export function giveGens(p, typeId, count, level = 0, tier = 1) {
    for (let i = 0; i < count; i++) setGen(dim, { x: gx++, y: 70, z: 1000 }, { t: typeId, o: p.id, n: p.name, l: level, v: tier });
}
/** A deterministic dice (LCG), so a roll distribution is the same on every run. */
export function lcg(seed = 12345) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
export { __harness, __uiHarness };

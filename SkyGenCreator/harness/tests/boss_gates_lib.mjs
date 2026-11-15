// Shared set-up for scenario.boss_gates*.test.mjs (bosses/gates*.js): the pack loaded over the mock, the
// modules the tests poke at, and small world helpers (players far apart, a floor, forms, settling).
// Importing this file boots the pack once per test process.
import assert from "node:assert/strict";
import { ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
export const gd = await import(`${S}bosses/gates_data.js`);
export const store = await import(`${S}bosses/gates_store.js`);
export const rm = await import(`${S}bosses/gates_remove.js`);
export const arenas = await import(`${S}bosses/gates_arena.js`);
export const sess = await import(`${S}bosses/gates_session.js`);
export const ch = await import(`${S}bosses/gates_challenge.js`);
export const gm = await import(`${S}bosses/gates_menu.js`);
export const gates = await import(`${S}bosses/gates.js`);
export const ga = await import(`${S}bosses/gates_admin.js`);
export const ids = await import(`${S}bosses/gate_ids.js`);
export const slayers = await import(`${S}bosses/slayers.js`);
export const data = await import(`${S}bosses/data.js`);
export const admin = await import(`${S}bosses/admin.js`);
export const payout = await import(`${S}bosses/payout.js`);
export const summon = await import(`${S}bosses/summon.js`);
export const state = await import(`${S}classes/state.js`);
export const money = await import(`${S}core/money.js`);
export const stats = await import(`${S}core/stats.js`);
const { setSetting } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { DUST_ID } = await import(`${S}classes/forge_data.js`);
const { CLASSES } = await import(`${S}classes/data.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);
for (const c of CLASSES) H.setMaxStack(DUST_ID(c.id), 64);
for (const g of gd.GATES) H.setMaxStack(g.item, 16);

export const OW = "minecraft:overworld";
export const dim = H.dimension(OW);
export const plain = (s) => String(s ?? "").replace(/§./g, "");

let area = 0;
/** A fresh spot far from every other test's: { x, z } (block corner). */
export function nextArea() {
    area += 1;
    return { x: 100000 + area * 2000, z: 0 };
}

/** A player standing at `at` (feet y 65) looking along +Z; `op` makes them an admin. */
export function join(name, { at = nextArea(), op = false, classId } = {}) {
    const p = H.addPlayer({ name, op, location: { x: at.x + 0.5, y: 65, z: at.z + 0.5 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    H.runTicks(2);
    inv(p).clearAll();
    p._viewDirection = { x: 0, y: 0, z: 1 };
    p.messages.length = 0;
    return p;
}

/** Grass at y 64 over the square x0..x1, z0..z1 (absolute block coordinates). */
export function floor(x0, x1, z0, z1, y = 64, type = "minecraft:grass_block") {
    for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let z = Math.floor(z0); z <= Math.floor(z1); z++) H.setBlock(OW, { x, y, z }, type);
}

/** A floor of 21 x 21 blocks centred on the player (the gate and the boss's spot stand on it). */
export function arena(p, r = 10) {
    floor(p.location.x - r, p.location.x + r, p.location.z - r, p.location.z + r);
}

export const inv = (p) => p.getComponent("minecraft:inventory").container;
export const count = (p, id) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i)).reduce((n, s) => n + (s?.typeId === id ? s.amount : 0), 0);
export const give = (p, id, amount = 1, slot = 5) => inv(p).setItem(slot, new ItemStack(id, amount));
export const said = (p, re) => p.messages.some((m) => re.test(plain(m)));
export const near = (type, at, r = 1) => dim.getEntities({ type, location: at, maxDistance: r });

const micro = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
};
/** Let timers, system.run and the menu promises run. */
export async function settle(ticks = 2) {
    for (let i = 0; i < 4; i++) {
        await micro();
        H.runTicks(ticks);
    }
    await micro();
}

/** Every form answered, no exceptions, no boss warnings; the answer queue emptied. */
export function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    const warns = H.getWarnings().filter((w) => /bosses/.test(String(w)) && !/spawned it again/.test(String(w)));
    assert.deepEqual(warns, [], `${label} bosses warnings`);
    ui.clear();
}

/** Place `bossId`'s gate in front of admin `op` (asserts it worked); returns { gate, entity }. */
export function place(op, bossId) {
    const res = store.placeGate(op, bossId);
    assert.ok(res.ok, res.msg);
    return res;
}

/** Tap a gate like a player: the before event (cancelled by the gates), then the menu next tick. */
export function tap(p, entity) {
    return H.fireBefore("playerInteractWithEntity", { player: p, target: entity });
}

/** The next form `p` is shown, captured (and auto-closed) while `fn` runs. */
export async function capture(p, fn) {
    const shown = ui.discover(p);
    await fn();
    await settle();
    return shown;
}

export { H, ui };

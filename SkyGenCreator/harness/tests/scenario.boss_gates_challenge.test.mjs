// Boss gates, part 2 (bosses/gates_challenge.js, gates_session.js, gates_arena*.js, gates_menu.js,
// slayers.js; part 1 is scenario.boss_gates, removing is scenario.boss_gates_remove). The owner: "I dont
// want it to need a summon to spawn the boss, make it cost money and it should teleport them to a set boss
// arena not just summon the boss." A CHALLENGE takes exactly the gate's money price (no summon item), sends
// the challenger to the boss's arena spawn (set by an admin standing there, from Admin > Bosses > Boss Gates
// > <boss> > Arena; the anti-cheat is told), counts down, then the boss's FIRST FIGHT form appears at the
// arena's boss spawn facing the players. Refused with nothing taken: no arena, Peaceful, the arena busy, the
// cooldown, short of money. Refunded (and sent back) when the fight can't start. After the fight (boss gone,
// or nobody left in the arena) players get Leave Arena and are sent back to the return point or the gate.
// Join Fight lets others follow when the gate brings nearby players. Payout/slayers are unchanged. From ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.boss_gates_challenge.test.mjs
// NOT covered: the real game's title / particle / sound drawing, chunk loading on a far teleport (the
// mock answers getBlock everywhere; an unloaded boss spawn is refunded like a blocked one), and real deaths
// and respawns (a player outside the arena radius stands in for a dead or departed one).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { Difficulty, world } from "../mock/server.js";
import { arena, arenas, capture, ch, clean, dim, floor, ga, gd, H, join, money, near, payout, place, plain, said, sess, settle, slayers, stats, store, tap, ui } from "./boss_gates_lib.mjs";

const { buttonText } = await import("../../BP/scripts/core/ui.js");
const { isExempt } = await import("../../BP/scripts/anticheat/core.js");

/** An admin, a gate of `bossId` on a floor, a challenger by the gate, and (unless `noArena`) the boss's arena 300 blocks east. */
function setup(bossId, name, { noArena = false } = {}) {
    const op = join(`${name}Op`, { op: true });
    arena(op, 12);
    const { gate, entity } = place(op, bossId);
    const p = join(name, { at: { x: op.location.x + 1.5, z: op.location.z - 0.5 } });
    const home = { ...op.location };
    const A = { x: home.x + 300, y: 65, z: home.z };
    const B = { x: home.x + 300, y: 65, z: home.z + 10 };
    floor(A.x - 20, A.x + 20, A.z - 20, A.z + 30);
    if (!noArena) setArena(op, bossId, A, B);
    op.location = home;
    return { op, p, gate, entity, spec: gd.gateOfBoss(bossId), A, B, home };
}
/** The admin stands at each point and sets it (what the Arena screen's buttons do). */
function setArena(op, bossId, A, B) {
    const back = { ...op.location };
    op.location = { ...A };
    assert.ok(arenas.setArenaPoint(bossId, "spawn", op).ok);
    op.location = { ...B };
    assert.ok(arenas.setArenaPoint(bossId, "boss", op).ok);
    op.location = back;
}
function done(gate, entity) {
    ch.forgetGate(gate.id);
    sess.clearSessions();
    store.clearGates();
    arenas.clearArenas();
    entity.remove();
}
const bossAt = (type, at) => near(type, at, 0.01)[0];
const at = (p, q, r = 0.01) => Math.hypot(p.location.x - q.x, p.location.y - q.y, p.location.z - q.z) <= r;

// ------------------------------------------------------------------------------------------ the fight
test("Challenge: the price taken once, teleported to the arena spawn, countdown, the fight form at the boss spawn; Leave Arena", async () => {
    const { op, p, gate, entity, spec, A, B } = setup("demon_lord", "Chal", { noArena: true });
    // the admin sets the arena from the menu, standing on each spot
    op.location = { ...A };
    ui.pick(op, buttonText("Arena\n§7where the fight happens"));
    ui.pick(op, buttonText("Set arena spawn here\n§7where players land"));
    ui.respond(op, { canceled: true });
    await ga.openBossGates(op, spec, undefined);
    await settle();
    op.location = { ...B };
    ui.pick(op, buttonText("Arena\n§7where the fight happens"));
    ui.pick(op, buttonText("Set boss spawn here\n§7where the boss appears"));
    ui.respond(op, { canceled: true });
    await ga.openBossGates(op, spec, undefined);
    await settle();
    assert.deepEqual(arenas.arenaMissing("demon_lord"), [], "arena ready");
    money.setMoney(p, 800);
    ui.pick(p, buttonText("Challenge: $500\n§aready - teleports you"));
    tap(p, entity);
    await settle(1);
    assert.equal(money.getMoney(p), 300, "exactly $500, once");
    assert.ok(at(p, A), `at the arena spawn ${JSON.stringify(A)}: ${JSON.stringify(p.location)}`);
    assert.ok(isExempt(p, "move"), "the anti-cheat was told about the pack teleport");
    assert.ok(p.hud.titles.some((t) => t.text === "§e3"), "the countdown");
    assert.equal(near("tnt:lord_demon", B, 2).length, 0, "not out yet");
    H.runTicks(sess.COUNTDOWN_S * 20 + 2);
    const boss = bossAt("tnt:lord_demon", B);
    assert.ok(boss, "the first FIGHT form at the boss spawn");
    assert.equal(near("tnt:lord_demon_selado", B, 6).length, 0, "no seal");
    assert.equal(boss.getRotation().y, gd.yawOf({ x: A.x - B.x, z: A.z - B.z }), "facing the arena spawn");
    assert.ok(p.hud.titles.some((t) => t.text === "§cFIGHT!"));
    assert.ok(said(p, /pulled into the Demon King's arena/), p.messages.join("|"));
    assert.equal(near("tnt:lord_demon", store.posOf(gate), 20).length, 0, "nothing at the gate itself");
    // one fight per arena: busy for everyone, nothing taken
    const q = join("ChalTwo", { at: { x: p.location.x - 300, z: p.location.z + 3 } });
    money.setMoney(q, 900);
    const qForm = await capture(q, () => tap(q, entity));
    assert.equal(plain(qForm.buttons[0].text), "Challenge: $500\nfight in progress");
    assert.ok(!qForm.buttons.some((b) => /Join Fight/.test(plain(b.text))), "Bring nearby players is off by default");
    assert.equal(ch.challengeGate(q, gate), "busy");
    assert.equal(money.getMoney(q), 900);
    // the boss falls: Leave Arena, back in front of the gate (no return point set)
    ui.pick(p, buttonText("Leave Arena\n§7go back now"));
    boss.remove();
    H.runTicks(sess.GONE_S * 20 + 40);
    await settle();
    assert.ok(said(p, /Demon King is defeated/), p.messages.join("|"));
    const front = gd.bossSpot(spec, store.posOf(gate), gate.rot);
    assert.ok(at(p, front), `back in front of the gate: ${JSON.stringify(p.location)}`);
    assert.equal(money.getMoney(p), 300, "no refund for a fight that happened");
    H.runTicks(21);
    assert.equal(sess.sessionOf("demon_lord"), undefined, "everyone left: the arena is free at once");
    assert.equal(ch.challengeStatus(p, gate).code, "cooldown", "the gate's cooldown");
    H.runTicks(60 * 20);
    assert.equal(ch.challengeStatus(p, gate).code, "cost", "cooldown over; $300 is short of $500");
    money.setMoney(p, 500);
    assert.equal(ch.challengeStatus(p, gate).code, "ready");
    done(gate, entity);
    clean();
});

test("after the fight: a return point; nobody left in the arena ends it (boss removed, no refund); players outside are not moved", async () => {
    const { op, p, gate, entity, A, B, home } = setup("shadow_golem", "Ret");
    store.setGateCost(gate.id, { price: 0, cooldown: 0 });
    const R = { x: home.x + 40, y: 65, z: home.z + 40 };
    op.location = { ...R };
    arenas.setArenaPoint("shadow_golem", "ret", op);
    assert.equal(ch.challengeGate(p, gate), "ok", "free: no money needed");
    H.runTicks(sess.COUNTDOWN_S * 20 + 2);
    assert.ok(bossAt("tnt:golem_shadow", B));
    // the challenger runs off (or dies and respawns at home): after ABANDON_S the fight ends, the boss goes
    p.location = { x: home.x, y: 65, z: home.z };
    H.runTicks(sess.ABANDON_S * 20 + 40);
    assert.equal(near("tnt:golem_shadow", B, 50).length, 0, "the boss went back");
    assert.ok(said(p, /Nobody was left fighting/));
    H.runTicks(sess.RETURN_S * 20 + 40);
    assert.ok(at(p, { x: home.x, y: 65, z: home.z }), "a player outside the arena is left where they are");
    assert.equal(sess.sessionOf("shadow_golem"), undefined, "the arena is free again");
    // a second fight: they stay to the end and are sent to the return point after RETURN_S
    assert.equal(ch.challengeGate(p, gate), "ok");
    H.runTicks(sess.COUNTDOWN_S * 20 + 2);
    ui.respond(p, { canceled: true }); // "Stay a moment"
    bossAt("tnt:golem_shadow", B).remove();
    H.runTicks(sess.GONE_S * 20 + 40);
    await settle();
    assert.ok(at(p, A), "still in the arena for now");
    H.runTicks(sess.RETURN_S * 20 + 20);
    assert.ok(at(p, R), `sent to the return point: ${JSON.stringify(p.location)}`);
    done(gate, entity);
    clean();
});

test("Bring nearby players: others who tap the gate during the fight can Join Fight for free (opt in)", async () => {
    const { op, p, gate, entity, A } = setup("hollow_wraith", "Bring");
    ui.pick(op, buttonText("Price & Cooldown\n§7money, bring players"));
    ui.respond(op, { formValues: ["750", "0", true] });
    ui.respond(op, { canceled: true }); // the gate's screen again
    await ga.openGateEdit(op, gate, undefined);
    await settle();
    assert.deepEqual(store.costOf(gate), { price: 750, cooldown: 0, bring: true });
    money.setMoney(p, 1000);
    const q = join("BringTwo", { at: { x: p.location.x - 0.5, z: p.location.z + 2 } });
    money.setMoney(q, 50);
    assert.equal(ch.challengeGate(p, gate), "ok");
    assert.equal(money.getMoney(p), 250);
    assert.ok(said(q, /pick Join Fight to go too/), q.messages.join("|"));
    ui.pick(q, buttonText("Join Fight\n§afree, opt in"));
    tap(q, entity);
    await settle(1);
    assert.ok(at(q, A), "joined: at the arena spawn");
    assert.equal(money.getMoney(q), 50, "free");
    assert.equal(ch.canJoin(q, gate), false, "once");
    // clamped: junk keeps the old values
    assert.deepEqual(store.setGateCost(gate.id, { price: 99e9, cooldown: -5 }), { price: 1000000, cooldown: 0, bring: true });
    for (const e of near("sg:boss_wraith", arenas.arenaOf("hollow_wraith").boss, 5)) e.remove();
    done(gate, entity);
    clean();
});

// ------------------------------------------------------------------------------------------ refusals
test("refused with nothing taken and nobody moved: no arena, Peaceful, short of money, the arena busy, the cooldown", () => {
    const { op, p, gate, entity, A, B } = setup("shadow_golem", "Refuse", { noArena: true });
    const where = { ...p.location };
    money.setMoney(p, 400);
    assert.equal(ch.challengeStatus(p, gate).line, "§cno arena set yet");
    assert.equal(ch.challengeGate(p, gate), "noarena");
    assert.ok(said(p, /no arena yet.*Ask an admin/), p.messages.join("|"));
    assert.equal(ch.challengeGate(op, gate), "noarena");
    assert.ok(said(op, /Set the arena spawn and the boss spawn in Admin > Classes & PvP > Bosses > Boss Gates > Shadow Golem > Arena/), op.messages.join("|"));
    setArena(op, "shadow_golem", A, B);
    const real = world.getDifficulty;
    world.getDifficulty = () => Difficulty.Peaceful;
    try {
        assert.equal(ch.challengeStatus(p, gate).line, "§cPeaceful world");
        assert.equal(ch.challengeGate(p, gate), "peaceful");
    } finally {
        world.getDifficulty = real;
    }
    assert.equal(ch.challengeStatus(p, gate).line, "§cyou have $400");
    assert.equal(ch.challengeGate(p, gate), "cost");
    assert.ok(said(p, /costs \$1,000 and you have \$400/), p.messages.join("|"));
    money.setMoney(p, 5000);
    const awake = H.spawnEntity("tnt:golem_shadow", "minecraft:overworld", { x: B.x + 4, y: 65, z: B.z }); // summoned in the arena by hand
    assert.equal(ch.challengeGate(p, gate), "busy");
    awake.remove();
    assert.equal(money.getMoney(p), 5000, "nothing taken by any refusal");
    assert.ok(at(p, where), "and nobody moved");
    assert.equal(ch.challengeGate(p, gate), "ok");
    assert.equal(money.getMoney(p), 4000);
    sess.clearSessions();
    for (const e of near("tnt:golem_shadow", B, 5)) e.remove();
    H.runTicks(sess.COUNTDOWN_S * 20 + 2);
    for (const e of near("tnt:golem_shadow", B, 5)) e.remove();
    assert.equal(ch.challengeGate(p, gate), "cooldown");
    assert.equal(money.getMoney(p), 4000);
    done(gate, entity);
    clean();
});

test("refunded and sent back when the fight can't start: boss spawn blocked, the game refusing it, the world removing it, the teleport failing", () => {
    const { p, gate, entity, spec, B } = setup("seedstone_colossus", "Refund");
    const front = gd.bossSpot(spec, store.posOf(gate), gate.rot);
    money.setMoney(p, 3000);
    // blocked
    const cell = { x: Math.floor(B.x), y: 66, z: Math.floor(B.z) };
    H.setBlock("minecraft:overworld", cell, "minecraft:stone");
    assert.equal(ch.challengeGate(p, gate), "ok");
    assert.equal(money.getMoney(p), 500);
    H.runTicks(sess.COUNTDOWN_S * 20 + 2);
    assert.equal(money.getMoney(p), 3000, "refunded");
    assert.ok(said(p, /boss spawn is blocked.*price was given back/), p.messages.join("|"));
    assert.ok(at(p, front), "sent back");
    assert.equal(ch.challengeStatus(p, gate).code, "ready", "no cooldown after a refund");
    H.setBlock("minecraft:overworld", cell, "minecraft:air");
    // the game refuses the entity
    const real = dim.spawnEntity;
    dim.spawnEntity = (id, ...rest) => {
        if (id === "sg:boss_colossus") throw new Error("Spawn failed");
        return real(id, ...rest);
    };
    try {
        assert.equal(ch.challengeGate(p, gate), "ok");
        H.runTicks(sess.COUNTDOWN_S * 20 + 2);
    } finally {
        dim.spawnEntity = real;
    }
    assert.equal(money.getMoney(p), 3000);
    assert.ok(said(p, /refused to spawn the Seedstone Colossus/));
    assert.ok(H.getWarnings().some((w) => /bosses\.arena: sg:boss_colossus: Error: Spawn failed/.test(String(w))), "logged for the admin");
    H.clearWarnings();
    // the world removes it the moment it appears
    assert.equal(ch.challengeGate(p, gate), "ok");
    H.runTicks(sess.COUNTDOWN_S * 20);
    bossAt("sg:boss_colossus", B)?.remove();
    H.runTicks(sess.VANISH_CHECK_TICKS + 2);
    assert.equal(money.getMoney(p), 3000);
    assert.ok(said(p, /removed the boss the moment it came out/));
    // the teleport itself fails: nothing taken
    const tp = p.teleport;
    p.teleport = () => {
        throw new Error("no");
    };
    try {
        assert.equal(ch.challengeGate(p, gate), "failed");
    } finally {
        p.teleport = tp;
    }
    assert.equal(money.getMoney(p), 3000);
    assert.equal(sess.sessionOf("seedstone_colossus"), undefined);
    H.clearWarnings();
    done(gate, entity);
    clean();
});

// ------------------------------------------------------------------------------------------ slayers
test("kills per boss: payout credits the boss's own count (and still {bosskills}); the gate lists its top slayers", async () => {
    const { p, gate, entity } = setup("shadow_golem", "Slay");
    const b = join("SlayTwo", { at: { x: p.location.x + 1, z: p.location.z } });
    const c = join("SlayThree", { at: { x: p.location.x + 2, z: p.location.z } });
    const fight = (dmg) => payout.payFight({ boss: "shadow_golem", dmg: new Map(dmg), other: 0, voided: false });
    fight([[p.id, 900], [b.id, 90], [c.id, 10]]); // c: 1% - below the 3% floor, not paid, not counted
    fight([[p.id, 500], [b.id, 500]]);
    fight([[b.id, 1000]]);
    assert.equal(slayers.slayerKills(p, "shadow_golem"), 2);
    assert.equal(slayers.slayerKills(b, "shadow_golem"), 3);
    assert.equal(slayers.slayerKills(c, "shadow_golem"), 0, "under the floor");
    assert.equal(stats.getStat(b, "bosskills"), 3, "{bosskills} stays the total");
    payout.payFight({ boss: "shadow_golem", dmg: new Map([[p.id, 100]]), other: 0, voided: true });
    assert.equal(slayers.slayerKills(p, "shadow_golem"), 2, "a void death counts for nobody");
    assert.deepEqual(slayers.topSlayers("shadow_golem").map((r) => [r.name, r.kills]), [["SlayTwo", 3], ["Slay", 2]]);
    H.runTicks(12);
    const menu = await capture(p, () => tap(p, entity));
    assert.match(plain(menu.body), /Top slayers:\n1\. SlayTwo - 3 kills\n2\. Slay - 2 kills/);
    H.runTicks(12);
    ui.pick(p, buttonText("Top Slayers\n§7the top 10"));
    ui.respond(p, { canceled: true });
    tap(p, entity);
    await settle();
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.equal(slayers.forgetSlayer(b.id), true);
    assert.deepEqual(slayers.topSlayers("shadow_golem").map((r) => r.name), ["Slay"]);
    done(gate, entity);
    clean();
});

await run();

// Scenario tests for social/. SKIPs cleanly if the module has not been written yet. Run:
//   node --import ../register.mjs harness/tests/scenario.social.test.mjs
// NOT covered here (time-boxed out of this pass): team leaderboard math beyond what the "combined
// kills" helper already gets from core/stats.js, bank interest accrual (real-time gated, and the
// GUI paths for every feature (scenario.menus.test.mjs already walks one level of every module's
// buttons, including this one's).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const SOCIAL_INDEX = fileURLToPath(new URL("../../BP/scripts/social/index.js", import.meta.url));
if (!existsSync(SOCIAL_INDEX)) {
    test("SKIP social (no BP/scripts/social/index.js yet)", () => {});
    await run();
} else {
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getMoney, addMoney } = await import("../../BP/scripts/core/money.js");
    const { setPlayerData } = await import("../../BP/scripts/core/db.js");
    await import("../../BP/scripts/social/index.js");
    const teams = await import("../../BP/scripts/social/teams.js");
    const tpa = await import("../../BP/scripts/social/tpa.js");
    const rules = await import("../../BP/scripts/social/rules.js");
    const daily = await import("../../BP/scripts/social/daily.js");
    const bank = await import("../../BP/scripts/social/bank.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    getModule("social").init();

    async function flush() {
        for (let i = 0; i < 10; i++) await Promise.resolve(); // flow()/menu()/confirm()/show() chains
    }

    // -------------------------------------------------------------------------------------------
    // Teams
    // -------------------------------------------------------------------------------------------

    test("team: create -> invite -> accept -> sameTeam, chat reaches members, then leave/disband", async () => {
        const owner = __harness.addPlayer({ name: "Owner1", op: false });
        const other = __harness.addPlayer({ name: "Mate1", op: false });

        const created = teams.createTeam(owner, "Sky Pirates", "SKY");
        assert.ok(created.ok, created.error);
        assert.equal(teams.getTeam(owner).tag, "SKY");

        // The invite also proactively shows the target a form (see teams.js promptInvite) - queue
        // its answer ("yes") before sending so the accept happens through that real code path.
        __uiHarness.respond(other, { selection: 1 });
        const invite = teams.inviteToTeam(owner, "Mate1");
        assert.ok(invite.ok, invite.error);
        await flush();

        assert.ok(teams.sameTeam(owner, other), "owner and the accepted member should be on the same team");
        assert.equal(__uiHarness.hasUnansweredForm(), false);

        const before = other.messages.length;
        const chat = teams.sendTeamChat(owner, "hello team");
        assert.ok(chat.ok, chat.error);
        assert.ok(
            other.messages.slice(before).some((m) => m.includes("hello team") && m.includes("Team")),
            "team chat should reach the other member",
        );

        const left = teams.leaveTeam(other);
        assert.ok(left.ok, left.error);
        assert.equal(left.disbanded, false, "the team should survive a non-owner leaving");
        assert.equal(teams.getTeam(other), undefined);

        const disbanded = teams.disbandTeam(owner);
        assert.ok(disbanded.ok, disbanded.error);
        assert.equal(teams.getTeam(owner), undefined, "the owner should have no team after disbanding");
    });

    test("the name tag composes [rank prefix] name [team tag]", () => {
        const p = __harness.addPlayer({ name: "TagCheck", op: false });
        const r = teams.createTeam(p, "Tag Team", "TAG");
        assert.ok(r.ok, r.error);
        assert.ok(p.nameTag.includes("Rookie"), `expected the default rank prefix in "${p.nameTag}"`);
        assert.ok(p.nameTag.includes("TAG"), `expected the team tag in "${p.nameTag}"`);
        assert.ok(p.nameTag.includes(p.name), `expected the player's name in "${p.nameTag}"`);
    });

    // -------------------------------------------------------------------------------------------
    // Teleport requests
    // -------------------------------------------------------------------------------------------

    test("tpa: request -> accept -> warm-up teleport", async () => {
        const a = __harness.addPlayer({ name: "Tpa1", op: false, location: { x: 0, y: 65, z: 0 } });
        const b = __harness.addPlayer({ name: "Tpa2", op: false, location: { x: 50, y: 70, z: 50 } });

        const sent = await tpa.sendRequest(a, "Tpa2", "to");
        assert.ok(sent.ok, sent.error);
        const accepted = await tpa.acceptRequest(b);
        assert.ok(accepted.ok, accepted.error);

        __harness.runTicks(65); // past the 3s (60-tick) warm-up
        assert.deepEqual(a.location, b.location, "the requester should have arrived at the target");
    });

    test("tpa: an unanswered request expires after 60s", async () => {
        const a = __harness.addPlayer({ name: "TpaExp1", op: false });
        const b = __harness.addPlayer({ name: "TpaExp2", op: false });

        const sent = await tpa.sendRequest(a, "TpaExp2", "here");
        assert.ok(sent.ok, sent.error);
        __harness.runTicks(60 * 20 + 5);

        const accepted = await tpa.acceptRequest(b);
        assert.equal(accepted.ok, false);
        assert.match(accepted.error, /no pending/i);
    });

    // settings().combatTeleportBlock is "night" by default, so the world clock decides whether a
    // combat tag stops a teleport request. scenario.combatlog.test.mjs covers the other modes.
    test("tpa: refused while either side is in combat (at night, the default rule)", async () => {
        const a = __harness.addPlayer({ name: "TpaCombat1", op: false });
        const b = __harness.addPlayer({ name: "TpaCombat2", op: false });
        const attacker = __harness.addPlayer({ name: "TpaAttacker", op: false });
        world.setTimeOfDay(14000);
        __harness.fireAfter("entityHurt", { hurtEntity: a, damageSource: { damagingEntity: attacker } });

        const sent = await tpa.sendRequest(a, "TpaCombat2", "to");
        assert.equal(sent.ok, false);
        assert.match(sent.error, /combat/i);
        assert.match(sent.error, /can teleport in/i, "the refusal should say how long is left");

        // Daytime with the same live tag: the owner asked for this to be a night-time rule.
        world.setTimeOfDay(1000);
        const day = await tpa.sendRequest(a, "TpaCombat2", "to");
        assert.equal(day.ok, true, "during the day a tagged player may still send a request");
        tpa.denyRequest(b);
        world.setTimeOfDay(0);
    });

    // -------------------------------------------------------------------------------------------
    // Rules
    // -------------------------------------------------------------------------------------------

    test("rules: shown once on first join, and never shown again once accepted", async () => {
        rules.rulesData().showOnFirstJoin = true;
        rules.saveRules();
        const p = __harness.addPlayer({ name: "RulesGuy", op: false });
        assert.equal(rules.hasAcceptedRules(p), false);

        __uiHarness.respond(p, { selection: 0 }); // the only button on the rules form is "I agree"
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        await flush();
        assert.equal(rules.hasAcceptedRules(p), true, "accepting should be recorded");
        assert.equal(__uiHarness.hasUnansweredForm(), false);

        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        await flush();
        assert.equal(__uiHarness.hasUnansweredForm(), false, "an already-accepted player must not be shown the form again");
    });

    // -------------------------------------------------------------------------------------------
    // Daily reward
    // -------------------------------------------------------------------------------------------

    test("daily: claim, then refusal, then a streak bump the next day", () => {
        const p = __harness.addPlayer({ name: "DailyGuy", op: false });
        const before = getMoney(p);

        const first = daily.claimDaily(p);
        assert.ok(first.ok, first.error);
        assert.equal(first.streak, 1);
        assert.ok(getMoney(p) > before, "the reward should have been paid");

        const again = daily.claimDaily(p);
        assert.equal(again.ok, false);
        assert.equal(again.error, "not_ready");

        // Simulate a day having passed (still inside the 48h streak window) by backdating the
        // player's own "daily" record - Date.now() itself cannot be mocked here.
        setPlayerData(p, "daily", { last: Date.now() - 86400000 - 1000, streak: 1 });
        const second = daily.claimDaily(p);
        assert.ok(second.ok, second.error);
        assert.equal(second.streak, 2, "claiming again after 24h+ should extend the streak");
    });

    // -------------------------------------------------------------------------------------------
    // Bank
    // -------------------------------------------------------------------------------------------

    test("bank: deposit and withdraw respect wallet/bank bounds", () => {
        const p = __harness.addPlayer({ name: "BankGuy", op: false });
        addMoney(p, 500, false);

        const dep = bank.deposit(p, 200);
        assert.ok(dep.ok, dep.error);
        assert.equal(bank.getBank(p), 200);
        assert.equal(getMoney(p), 300);

        const overDeposit = bank.deposit(p, 10000);
        assert.equal(overDeposit.ok, false, "cannot deposit more than the wallet holds");

        const withdrawal = bank.withdraw(p, 50);
        assert.ok(withdrawal.ok, withdrawal.error);
        assert.equal(bank.getBank(p), 150);
        assert.equal(getMoney(p), 350);

        const overWithdraw = bank.withdraw(p, 10000);
        assert.equal(overWithdraw.ok, false, "cannot withdraw more than the bank holds");

        const badAmount = bank.deposit(p, -5);
        assert.equal(badAmount.ok, false, "a non-positive amount must be rejected");
    });

    await run();
}

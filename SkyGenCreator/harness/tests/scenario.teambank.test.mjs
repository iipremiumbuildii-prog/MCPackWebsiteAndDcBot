// Team bank (social/teambank.js + teambank_menu.js): deposits, withdrawals and who may make them,
// simple (never compounding) daily interest on the PRINCIPAL, the threshold, withdrawals vs
// principal, missed days, disband payouts, restarts, /team bank|deposit|withdraw and the screens.
// Time comes from quests/clock.js's injectable clock, so a test "waits a day" by moving it.
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.teambank.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { initStats } = await import("../../BP/scripts/core/stats.js");
const { getMoney, setMoney, initMoney } = await import("../../BP/scripts/core/money.js");
const { loadJSON } = await import("../../BP/scripts/core/db.js");
const { roundMoney } = await import("../../BP/scripts/core/util.js");
const clock = await import("../../BP/scripts/quests/clock.js");
await import("../../BP/scripts/social/index.js");
const teams = await import("../../BP/scripts/social/teams.js");
const tb = await import("../../BP/scripts/social/teambank.js");
const tbMenu = await import("../../BP/scripts/social/teambank_menu.js");

// The server clock: 10:00 on a fixed day, moved forward by the tests.
let T = new Date(2026, 8, 24, 10, 0, 0, 0).getTime();
clock.setClock(() => T);

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
initStats();
initMoney();
getModule("social").init();

// --- helpers --------------------------------------------------------------------------------------
const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
};
function clean(label = "") {
    assert.equal(ui.hasUnansweredForm(), false, `${label}${ui.takeUnansweredFailure()}`);
    const ex = H.getExceptions();
    assert.deepEqual(ex.map((e) => e?.stack ?? String(e)), [], `${label}exceptions`);
}
/** Move the clock just past the next payout (plus `extraDays` more), then let the periodic pass run. */
function passDays(days = 1) {
    for (let i = 0; i < days; i++) T = tb.nextPayoutAt(T) + 60000;
    H.runTicks(600); // social.teambank.interest runs every 600 ticks
}
let n = 0;
async function makeTeam(prefix, members = 1) {
    const owner = H.addPlayer({ name: `${prefix}Boss${++n}`, location: { x: 0, y: 70, z: 0 } });
    const r = teams.createTeam(owner, `${prefix} Team ${n}`);
    assert.ok(r.ok, r.error);
    const mates = [];
    for (let i = 0; i < members; i++) {
        const m = H.addPlayer({ name: `${prefix}Mate${n}_${i}`, location: { x: 0, y: 70, z: 0 } });
        ui.respond(m, { selection: 1 }); // yes to the invite form
        assert.ok(teams.inviteToTeam(owner, m.name).ok);
        await settle();
        assert.ok(teams.sameTeam(owner, m), "the mate joined");
        mates.push(m);
    }
    return { owner, mates, team: teams.getTeam(owner) };
}
const view = (team) => tb.teamBankView(team.id);
const total = (players, team) => roundMoney(players.reduce((s, p) => s + getMoney(p), 0) + (team ? view(team).bal : 0));

// --- tests ------------------------------------------------------------------------------------------

test("defaults are the owner's numbers: 3% a day from $10,000 deposited, paid at 00:00", () => {
    const s = tb.teamBankSettings();
    assert.deepEqual([s.tbOn, s.tbThreshold, s.tbRate, s.tbHour], [true, 10000, 3, 0]);
    assert.equal(tb.dailyInterest(10000), 300, "exactly $10,000 counts (the owner's example)");
    assert.equal(tb.dailyInterest(9999.99), 0);
    assert.equal(tb.dailyInterest(12345.67), 370.37, "3% rounded DOWN to the cent");
    assert.equal(new Date(tb.nextPayoutAt(T)).getHours(), 0);
});

test("any member deposits (cents too); only the owner withdraws until the owner allows members", async () => {
    const { owner, mates, team } = await makeTeam("Perm");
    const mate = mates[0];
    setMoney(owner, 1000);
    setMoney(mate, 5000.5);
    const start = total([owner, mate], team);

    let r = tb.deposit(mate, 5000.25);
    assert.ok(r.ok, r.error);
    assert.equal(getMoney(mate), 0.25);
    assert.deepEqual([view(team).bal, view(team).principal], [5000.25, 5000.25]);
    assert.equal(tb.deposit(mate, 1).ok, false, "cannot deposit money the wallet does not have");
    assert.equal(tb.deposit(mate, 0).ok, false);
    assert.equal(tb.deposit(mate, NaN).ok, false);

    r = tb.withdraw(mate, 100);
    assert.equal(r.ok, false, "a member may not withdraw by default");
    assert.match(r.error, /owner/);
    assert.equal(view(team).bal, 5000.25);

    r = tb.withdraw(owner, 100.25);
    assert.ok(r.ok, r.error);
    assert.equal(getMoney(owner), 1100.25);
    assert.equal(tb.withdraw(owner, 999999).ok, false, "never more than the bank holds");

    assert.equal(tb.setMembersMayWithdraw(mate, true).ok, false, "only the owner flips the switch");
    assert.ok(tb.setMembersMayWithdraw(owner, true).ok);
    r = tb.withdraw(mate, 900);
    assert.ok(r.ok, r.error);
    assert.equal(getMoney(mate), 900.25);
    assert.equal(view(team).bal, 4000);
    assert.equal(total([owner, mate], team), start, "no money was created or lost");

    const outsider = H.addPlayer({ name: "NoTeam", location: { x: 0, y: 70, z: 0 } });
    setMoney(outsider, 50);
    assert.equal(tb.deposit(outsider, 10).ok, false, "not in a team");
    assert.equal(getMoney(outsider), 50);
    clean();
});

test("interest never compounds: $10,000 deposited pays $300 on day 1, day 2, day 3 ... (never 3% of $10,300)", async () => {
    const { owner, mates, team } = await makeTeam("Simple");
    setMoney(owner, 10000);
    assert.ok(tb.deposit(owner, 10000).ok);
    passDays(1);
    assert.equal(view(team).bal, 10300);
    assert.equal(view(team).principal, 10000, "interest is not principal");
    assert.ok(owner.messages.some((m) => m.includes("Team bank interest") && m.includes("+$300")), "members online are told");
    assert.ok(mates[0].messages.some((m) => m.includes("Team bank interest")));
    passDays(1);
    assert.equal(view(team).bal, 10600, "day 2: $300 again, not $309");
    passDays(3);
    assert.equal(view(team).bal, 11500, "five days: 5 x $300 (compounding would be $11,592.74)");
    H.runTicks(600);
    assert.equal(view(team).bal, 11500, "one payout per day - running on inside the same day pays nothing more");
    clean();
});

test("the threshold is on the PRINCIPAL: $9,999.99 earns nothing; one more cent and it earns", async () => {
    const { owner, team } = await makeTeam("Thresh");
    setMoney(owner, 20000);
    assert.ok(tb.deposit(owner, 9999.99).ok);
    passDays(2);
    assert.equal(view(team).bal, 9999.99, "below the threshold nothing is paid");
    assert.ok(tb.deposit(owner, 0.01).ok);
    passDays(1);
    assert.equal(view(team).bal, 10300);
    clean();
});

test("withdrawals take the earned interest first, then principal", async () => {
    const { owner, team } = await makeTeam("Order");
    setMoney(owner, 10000);
    assert.ok(tb.deposit(owner, 10000).ok);
    passDays(2);
    assert.deepEqual([view(team).bal, view(team).principal, view(team).earned], [10600, 10000, 600]);
    assert.ok(tb.withdraw(owner, 600).ok, "taking the interest out...");
    assert.deepEqual([view(team).bal, view(team).principal], [10000, 10000], "...leaves the principal alone");
    passDays(1);
    assert.equal(view(team).bal, 10300, "so tomorrow still pays $300");
    assert.ok(tb.withdraw(owner, 400).ok, "$300 of interest + $100 of principal");
    assert.deepEqual([view(team).bal, view(team).principal], [9900, 9900]);
    passDays(1);
    assert.equal(view(team).bal, 9900, "now below $10,000 deposited: nothing");
    assert.ok(tb.deposit(owner, 100).ok);
    passDays(1);
    assert.equal(view(team).bal, 10300);
    clean();
});

test("money put in before a payout earns that payout; missed days are paid on the old principal, at most 7", async () => {
    const { owner, team } = await makeTeam("Catch");
    setMoney(owner, 100000);
    T = tb.nextPayoutAt(T) - 60000; // a minute before the payout
    assert.ok(tb.deposit(owner, 10000).ok);
    passDays(1);
    assert.equal(view(team).bal, 10300, "a deposit made before the payout time earns that payout");

    // The world is not running for three payouts (no ticks), then someone deposits $5,000 first
    // thing: the three missed days are paid on the $10,000 that was there, not on $15,000.
    for (let i = 0; i < 3; i++) T = tb.nextPayoutAt(T) + 60000;
    assert.ok(tb.deposit(owner, 5000).ok);
    assert.equal(view(team).bal, 10300 + 900 + 5000);
    assert.equal(view(team).principal, 15000);

    // Twenty days away: only seven are paid.
    for (let i = 0; i < 20; i++) T = tb.nextPayoutAt(T) + 60000;
    H.runTicks(600);
    assert.equal(view(team).bal, 16200 + 7 * 450);
    clean();
});

test("disband pays the whole bank to the owner; an offline owner is paid on their next join", async () => {
    const a = await makeTeam("Split", 1);
    setMoney(a.owner, 0);
    setMoney(a.mates[0], 2500.5);
    assert.ok(tb.deposit(a.mates[0], 2500.5).ok);
    const before = total([a.owner, a.mates[0]], a.team);
    assert.ok(teams.disbandTeam(a.owner).ok);
    assert.equal(getMoney(a.owner), 2500.5, "the owner got it at once");
    assert.equal(total([a.owner, a.mates[0]]), before, "nothing created or lost");
    assert.ok(a.mates[0].messages.some((m) => m.includes("went to")), "the members are told where it went");
    assert.equal(tb.teamBankView(a.team.id).bal, 0, "the bank record is gone");

    // An admin disbands a team whose owner is offline.
    const b = await makeTeam("Away", 1);
    setMoney(b.mates[0], 777.77);
    assert.ok(tb.deposit(b.mates[0], 777.77).ok);
    const ownerId = b.owner.id;
    const ownerName = b.owner.name;
    setMoney(b.owner, 10);
    H.fireBefore("playerLeave", { player: b.owner });
    H.removePlayer(b.owner);
    H.fireAfter("playerLeave", { playerId: ownerId, playerName: ownerName });
    assert.ok(teams.disbandTeamById(b.team.id).ok);
    assert.deepEqual(tb.owedPayouts()[ownerId], { n: ownerName, m: 777.77 });
    assert.deepEqual(loadJSON("social_teambank", {}).owed[ownerId], { n: ownerName, m: 777.77 }, "on disk at once");
    const back = b.owner; // the same save comes back online
    H.rejoinPlayer(back);
    ui.respond(back, { canceled: true }); // the first-join Server Rules form
    H.fireAfter("playerSpawn", { player: back, initialSpawn: true });
    await settle();
    assert.equal(getMoney(back), 787.77);
    assert.equal(tb.owedPayouts()[ownerId], undefined, "paid once");
    ui.respond(back, { canceled: true });
    H.fireAfter("playerSpawn", { player: back, initialSpawn: true });
    await settle();
    assert.equal(getMoney(back), 787.77, "and never twice");
    clean();
});

test("the last member leaving disbands the team and takes the bank; a leaver's deposit stays", async () => {
    const { owner, mates, team } = await makeTeam("Leave", 1);
    setMoney(mates[0], 300);
    assert.ok(tb.deposit(mates[0], 300).ok);
    assert.ok(teams.leaveTeam(mates[0]).ok);
    assert.equal(view(team).bal, 300, "a member who leaves leaves their deposit behind");
    setMoney(owner, 0);
    const r = teams.leaveTeam(owner);
    assert.equal(r.disbanded, true);
    assert.equal(getMoney(owner), 300);
    clean();
});

test("/team deposit, /team withdraw (amounts, cents, all) and /team bank", async () => {
    const { owner, mates, team } = await makeTeam("Cmd", 1);
    setMoney(owner, 100);
    setMoney(mates[0], 50);
    assert.equal(H.runCommand(owner, "team deposit 12.50").status, 0);
    H.runTicks(1);
    assert.equal(view(team).bal, 12.5);
    assert.equal(getMoney(owner), 87.5);
    H.runCommand(owner, "team deposit 0.001");
    H.runTicks(1);
    assert.equal(view(team).bal, 12.5, "finer than a cent is refused");
    assert.ok(owner.messages.some((m) => m.includes("is not an amount")));
    H.runCommand(mates[0], "team deposit all");
    H.runTicks(1);
    assert.deepEqual([view(team).bal, getMoney(mates[0])], [62.5, 0]);
    H.runCommand(mates[0], "team withdraw 5");
    H.runTicks(1);
    assert.equal(view(team).bal, 62.5, "members cannot withdraw by default");
    H.runCommand(owner, "team withdraw all");
    H.runTicks(1);
    assert.deepEqual([view(team).bal, getMoney(owner)], [0, 150]);
    ui.pick(owner, "§l« Back"); // /team bank opens the screen; close it
    H.runCommand(owner, "team bank");
    H.runTicks(1);
    await settle();
    clean();
});

test("the Team Bank screen shows the balance, the next payout and its amount; deposit/withdraw/toggle work from it", async () => {
    const { owner, mates, team } = await makeTeam("Gui", 1);
    setMoney(owner, 20000);
    assert.ok(tb.deposit(owner, 10000).ok);
    const seen = ui.discover(owner);
    tbMenu.openTeamBank(owner, undefined);
    const form = await seen;
    assert.match(form.body, /Team bank: §a\$10,000/);
    assert.match(form.body, /Next payout in §f\d+h \d+m§7: §a\+\$300/);
    assert.match(form.body, /3%/);
    const texts = form.buttons.map((b) => b.text);
    assert.ok(texts.some((t) => t.startsWith("Members Withdraw: ")), texts.join(" | "));

    // Deposit 250.75 through the form.
    ui.pick(owner, "§aDeposit...");
    ui.respond(owner, { formValues: ["250.75"] });
    ui.respond(owner, { canceled: true });
    tbMenu.openTeamBank(owner, undefined);
    await settle();
    assert.equal(view(team).bal, 10250.75);
    // Owner lets members withdraw; the member then sees the Withdraw buttons.
    ui.pick(owner, "Members Withdraw: §cOFF");
    ui.respond(owner, { canceled: true });
    tbMenu.openTeamBank(owner, undefined);
    await settle();
    assert.equal(view(team).open, true);
    const seenMate = ui.discover(mates[0]);
    tbMenu.openTeamBank(mates[0], undefined);
    const mateForm = await seenMate;
    assert.ok(mateForm.buttons.some((b) => b.text === "Withdraw..."), "open to members now");
    ui.pick(mates[0], "Withdraw...");
    ui.respond(mates[0], { formValues: ["0.75"] });
    ui.respond(mates[0], { canceled: true });
    tbMenu.openTeamBank(mates[0], undefined);
    await settle();
    assert.equal(view(team).bal, 10250);

    // Below the threshold the screen says how much more is needed.
    const low = await makeTeam("GuiLow");
    setMoney(low.owner, 500);
    assert.ok(tb.deposit(low.owner, 400).ok);
    const seenLow = ui.discover(low.owner);
    tbMenu.openTeamBank(low.owner, undefined);
    assert.match((await seenLow).body, /deposit \$9,600 more to reach \$10,000/);
    clean();
});

test("admin settings: threshold, rate and payout hour are editable; bad input saves nothing", async () => {
    const admin = H.addPlayer({ name: "BankAdmin", op: true, location: { x: 0, y: 70, z: 0 } });
    ui.pick(admin, "Interest Settings");
    ui.respond(admin, { formValues: [true, "5k", "2.5", 6] });
    ui.respond(admin, { canceled: true });
    tbMenu.openTeamBankAdmin(admin, undefined);
    await settle();
    let s = tb.teamBankSettings();
    assert.deepEqual([s.tbOn, s.tbThreshold, s.tbRate, s.tbHour], [true, 5000, 2.5, 6]);
    assert.equal(tb.dailyInterest(5000), 125);
    assert.equal(new Date(tb.nextPayoutAt(T)).getHours(), 6);

    ui.pick(admin, "Interest Settings");
    ui.respond(admin, { formValues: [false, "abc", "0", 3] });
    ui.respond(admin, { canceled: true });
    tbMenu.openTeamBankAdmin(admin, undefined);
    await settle();
    s = tb.teamBankSettings();
    assert.deepEqual([s.tbOn, s.tbThreshold, s.tbRate, s.tbHour], [true, 5000, 2.5, 6], "nothing saved");
    assert.ok(admin.messages.some((m) => m.includes("Nothing saved")));

    // Off: no interest at all.
    tb.setTeamBankSettings({ tbOn: false });
    const { owner, team } = await makeTeam("Off");
    setMoney(owner, 50000);
    assert.ok(tb.deposit(owner, 50000).ok);
    passDays(2);
    assert.equal(view(team).bal, 50000);
    tb.setTeamBankSettings({ ...tb.TEAM_BANK_DEFAULTS }); // back to the owner's numbers for the tests below
    clean();
});

test("every change is on disk the moment it happens: a crash right after a deposit loses nothing", async () => {
    const { owner, team } = await makeTeam("Crash");
    setMoney(owner, 5000);
    H.runTicks(60); // the team itself is saved on the normal ~2 s timer
    assert.ok(tb.deposit(owner, 1234.56).ok);
    assert.equal(loadJSON("social_teambank", {}).banks[team.id].bal, 1234.56, "flushed, not waiting for the timer");
    assert.ok(tb.withdraw(owner, 34.56).ok);
    assert.equal(loadJSON("social_teambank", {}).banks[team.id].bal, 1200);
    const wallet = getMoney(owner);

    // Hard stop - no shutdown event, so nothing gets a last chance to save - and a fresh script load.
    H.reloadScripts();
    const clock2 = await import("../../BP/scripts/quests/clock.js?sgreload=2");
    clock2.setClock(() => T);
    const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=2");
    await import("../../BP/scripts/social/index.js?sgreload=2");
    const tb2 = await import("../../BP/scripts/social/teambank.js?sgreload=2");
    const money2 = await import("../../BP/scripts/core/money.js?sgreload=2");
    H.fireWorldLoad();
    modules2.getModule("social").init();
    assert.equal(tb2.teamBankView(team.id).bal, 1200, "the bank came back exactly");
    assert.equal(money2.getMoney(owner), wallet, "and so did the wallet");
    assert.ok(tb2.withdraw(owner, 1200).ok, "and it still works after the restart");
    assert.equal(money2.getMoney(owner), roundMoney(wallet + 1200));
    clean();
});

await run();

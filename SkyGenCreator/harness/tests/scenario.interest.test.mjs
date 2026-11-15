// Scenario tests for bank interest (social/bank.js). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.interest.test.mjs
// Interest counts ONLINE seconds on the social module's own 20-tick interval, so the mock's tick
// clock drives it; most tests shorten the interval to one minute through the real settings.
//
// A test "already had N in the bank" by writing the bank property before the player's first tick,
// the way a balance saved in an earlier session looks. Money moved through deposit()/withdraw()/
// setBank() goes through the real code.
//
// NOT covered here: the interest numbers on a real scoreboard (the lead adds the catalog entries),
// and a real server's tick rate (a lagging server stretches an "online minute" the same way it
// stretches every other tick-based timer in the pack).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness as H } from "../mock/server.js";
import { ActionFormData, ModalFormData, __uiHarness as ui } from "../mock/server-ui.js";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { getStat, initStats } = await import("../../BP/scripts/core/stats.js");
const { addMoney, getMoney, initMoney, onMoneyChange } = await import("../../BP/scripts/core/money.js");
const { getPlayerData } = await import("../../BP/scripts/core/db.js");
await import("../../BP/scripts/social/index.js");
const bank = await import("../../BP/scripts/social/bank.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
initStats();
initMoney();
getModule("social").init();

// --- forms --------------------------------------------------------------------------------------
const lastForm = new Map();
for (const Cls of [ActionFormData, ModalFormData]) {
    const show = Cls.prototype.show;
    Cls.prototype.show = function (p) {
        lastForm.set(p.id, this);
        return show.call(this, p);
    };
}
const textOf = (b) => (typeof b?.text === "string" ? b.text : "");
function pick(p, part) {
    ui.respond(p, {
        get text() {
            const form = lastForm.get(p.id);
            const hit = form?._buttons?.find((b) => textOf(b).includes(part));
            if (!hit) throw new Error(`no button containing "${part}" on ${JSON.stringify(form?._title)}: ${form?._buttons?.map(textOf).join(" | ")}`);
            return hit.text;
        },
    });
}
const values = (p, list) => ui.respond(p, { formValues: list });
const close = (p) => ui.respond(p, { canceled: true });
function clean(label = "") {
    assert.equal(ui.hasUnansweredForm(), false, `${label}${ui.takeUnansweredFailure()}`);
    const ex = H.getExceptions();
    assert.deepEqual(ex.map((e) => e?.stack ?? String(e)), [], `${label}exceptions`);
}

// --- helpers --------------------------------------------------------------------------------------
const runSeconds = (s) => H.runTicks(Math.round(s * 20));
const bankEvents = [];
bank.onBankChange((ev) => bankEvents.push({ name: ev.player.name, before: ev.before, after: ev.after, reason: ev.reason }));
const walletEvents = [];
onMoneyChange((ev) => walletEvents.push({ name: ev.player.name, reason: ev.reason }));

let n = 0;
// A player who already had `savings` in the bank when this session's interval started.
function saver(savings, name = `Saver${++n}`) {
    const p = H.addPlayer({ name, location: { x: 0, y: 70, z: 0 } });
    p.setDynamicProperty("sg:bank", savings);
    return p;
}
function leave(p) {
    H.fireBefore("playerLeave", { player: p });
    H.removePlayer(p);
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
}
const interestLines = (p) => p.messages.filter((m) => m.includes("Bank interest"));
const ONE_MINUTE = { intOn: true, intMin: 10000, intRate: 0.5, intMinutes: 1, intMaxPay: 25000 };

// -------------------------------------------------------------------------------------------------

test("defaults: on, from $10,000, 0.5% per 30 minutes online, at most $25,000 a payout", () => {
    assert.deepEqual(bank.interestSettings(), { intOn: true, intMin: 10000, intRate: 0.5, intMinutes: 30, intMaxPay: 25000 });
    assert.equal(bank.interestFor(20000), 100);
    assert.equal(bank.interestFor(9999), 0);
    assert.equal(bank.interestFor(100000000), 25000);
});

test("the default interval: nothing before 30 online minutes, 0.5% of the balance at 30", () => {
    const p = saver(20000);
    runSeconds(30 * 60 - 3);
    assert.equal(bank.getBank(p), 20000, "not paid before the interval is up");
    runSeconds(4);
    assert.equal(bank.getBank(p), 20100, "0.5% of $20,000");
    assert.deepEqual(interestLines(p), ["§8[§bSkyGen§8]§r §7Bank interest: §a+$100"], "one quiet line");
    clean();
    leave(p);
});

test("paid at the interval on the LOWEST balance: money taken out and put back mid-interval earns less", () => {
    bank.setInterestSettings(ONE_MINUTE);
    const p = saver(20000);
    runSeconds(20);
    assert.ok(bank.withdraw(p, 5000).ok);
    assert.equal(bank.getBank(p), 15000);
    assert.ok(bank.deposit(p, 5000).ok, "and straight back in");
    assert.equal(bank.getBank(p), 20000);
    runSeconds(36);
    assert.equal(bank.getBank(p), 20000, "not before the minute is up");
    runSeconds(6);
    assert.equal(bank.getBank(p), 20075, "0.5% of the $15,000 low, not of $20,000");
    assert.deepEqual(interestLines(p), ["§8[§bSkyGen§8]§r §7Bank interest: §a+$75"]);
    // The next interval starts from the full balance again.
    runSeconds(60);
    assert.equal(bank.getBank(p), 20175.37, "0.5% of $20,075 = $100.375, rounded DOWN to the cent");
    clean();
    leave(p);
});

test("depositing a fortune just before the payout earns nothing extra (it counts from the next one)", () => {
    bank.setInterestSettings(ONE_MINUTE);
    const p = saver(10000);
    addMoney(p, 1000000, false);
    runSeconds(57);
    assert.ok(bank.deposit(p, 1000000).ok);
    runSeconds(5);
    assert.equal(bank.getBank(p), 1010000 + 50, "only 0.5% of the $10,000 that was there all minute");
    runSeconds(60);
    assert.equal(bank.getBank(p), 1010050 + 5050.25, "the deposit earns from the following interval (cents kept)");
    clean();
    leave(p);
});

test("a brand-new saver's first deposit waits a full interval too", () => {
    bank.setInterestSettings(ONE_MINUTE);
    const p = H.addPlayer({ name: "Newbie", location: { x: 0, y: 70, z: 0 } });
    addMoney(p, 50000, false);
    runSeconds(5);
    assert.ok(bank.deposit(p, 50000).ok);
    runSeconds(58);
    assert.equal(bank.getBank(p), 50000, "the balance at the start of the interval was $0");
    runSeconds(60);
    assert.equal(bank.getBank(p), 50250);
    clean();
    leave(p);
});

test("one payout is capped", () => {
    bank.setInterestSettings(ONE_MINUTE);
    const p = saver(10000000); // 0.5% would be $50,000
    runSeconds(62);
    assert.equal(bank.getBank(p), 10025000);
    assert.deepEqual(interestLines(p), ["§8[§bSkyGen§8]§r §7Bank interest: §a+$25,000"]);
    clean();
    leave(p);
});

test("below the minimum earns nothing (and says nothing)", () => {
    bank.setInterestSettings(ONE_MINUTE);
    const p = saver(9999);
    runSeconds(125);
    assert.equal(bank.getBank(p), 9999);
    assert.deepEqual(interestLines(p), []);
    assert.equal(bank.hud(p).interest, "0");
    clean();
    leave(p);
});

test("offline earns nothing: time away does not count, progress made online is kept", () => {
    bank.setInterestSettings(ONE_MINUTE);
    const p = saver(20000, "Traveller");
    runSeconds(30);
    leave(p);
    const saved = getPlayerData(p, "bank_int", undefined);
    assert.ok(saved && saved.e >= 29 && saved.e <= 31, `online seconds saved on leave: ${JSON.stringify(saved)}`);
    runSeconds(10 * 60);
    H.rejoinPlayer(p);
    assert.equal(bank.getBank(p), 20000, "nothing was paid while away");
    runSeconds(25);
    assert.equal(bank.getBank(p), 20000, "about 55 online seconds so far - not a minute yet");
    runSeconds(8);
    assert.equal(bank.getBank(p), 20100, "paid once a full minute ONLINE has passed");
    clean();
    leave(p);
});

test("interest is not earned money: no earned stat, the wallet is untouched, the reason is 'interest'", () => {
    bank.setInterestSettings(ONE_MINUTE);
    const p = saver(40000, "Hoarder");
    runSeconds(1);
    const earned = getStat(p, "earned");
    const wallet = getMoney(p);
    bankEvents.length = 0;
    walletEvents.length = 0;
    runSeconds(62);
    assert.equal(bank.getBank(p), 40200);
    assert.equal(getStat(p, "earned"), earned, "earning quests and achievements must not see it");
    assert.equal(getMoney(p), wallet);
    assert.deepEqual(walletEvents.filter((e) => e.name === "Hoarder"), [], "no wallet change at all");
    assert.deepEqual(bankEvents.filter((e) => e.name === "Hoarder"), [{ name: "Hoarder", before: 40000, after: 40200, reason: "interest" }]);
    clean();
    leave(p);
});

test("switched off: nothing is paid and the HUD says off", () => {
    bank.setInterestSettings({ ...ONE_MINUTE, intOn: false });
    const p = saver(50000);
    runSeconds(130);
    assert.equal(bank.getBank(p), 50000);
    assert.deepEqual(bank.hud(p), { bank: "50,000", interest: "0", interesttime: "off" });
    bank.setInterestSettings(ONE_MINUTE);
    clean();
    leave(p);
});

test("the bank screen and the HUD show the rate, the minimum, the time left and the payout now", async () => {
    bank.setInterestSettings({ ...ONE_MINUTE, intMinutes: 30 });
    const p = saver(30000, "Reader");
    runSeconds(10);
    const h = bank.hud(p);
    assert.equal(h.bank, "30,000");
    assert.equal(h.interest, "150");
    assert.match(h.interesttime, /^29m [45]\ds$/);
    ui.clear();
    close(p);
    await bank.openBank(p);
    const body = lastForm.get(p.id)._body;
    for (const part of ["0.5%", "30m 0s", "$10,000", "$25,000", "Next payout in §f29m", "§a+$150", "LOWEST"]) {
        assert.ok(body.includes(part), `bank screen should mention ${part}: ${body}`);
    }
    clean();
    leave(p);
});

test("an admin edits every interest value through the bank admin form; bad input saves nothing", async () => {
    const admin = H.addPlayer({ name: "BankAdmin", op: true });
    ui.clear();
    pick(admin, "Interest Settings");
    values(admin, [true, "5k", "1.5", "10", "999"]);
    close(admin); // the bank admin screen comes back
    await bank.openBankAdmin(admin, undefined);
    clean("edit: ");
    assert.deepEqual(bank.interestSettings(), { intOn: true, intMin: 5000, intRate: 1.5, intMinutes: 10, intMaxPay: 999 });

    pick(admin, "Interest Settings");
    values(admin, [false, "5000", "lots", "0", "999"]);
    close(admin);
    await bank.openBankAdmin(admin, undefined);
    clean("bad input: ");
    assert.equal(bank.interestSettings().intOn, true, "a form with a bad value changes nothing");
    assert.ok(admin.messages.some((m) => m.includes("Nothing saved") && m.includes("interest %") && m.includes("minutes")));

    const player = H.addPlayer({ name: "NotAdmin" });
    await bank.openBankAdmin(player, undefined);
    assert.ok(player.messages.some((m) => m.includes("Admins only")));
    bank.setInterestSettings(ONE_MINUTE);
    clean();
});

await run();

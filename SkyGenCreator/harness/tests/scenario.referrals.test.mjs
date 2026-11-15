// Scenario tests for referral rewards (social/referrals.js + referrals_menu.js). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.referrals.test.mjs
// Players join through the real spawn events, so the staff module's known-players register (first
// join, playtime) and core/stats.js (joins, playtime) are the real ones. Staff act through the real
// forms (__uiHarness answers queued before the form shows; an unanswered form fails) and players
// through the real /invitedby command.
//
// Date.now() is frozen and moved by hand: the claim window and "who joined first" run on it.
//
// NOT covered here: the "Add Crate key" reward button (the crates module is not loaded in this file;
// core/rewards_ui.js lists every registered reward type, see scenario.crates), and name changes of
// a player between the claim and the approval (ids are stored, names are only display).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, world, __harness as H } from "../mock/server.js";
import { ActionFormData, ModalFormData, __uiHarness as ui } from "../mock/server-ui.js";

const realNow = Date.now.bind(Date);
let clock = realNow();
Date.now = () => clock;
const advance = (ms) => (clock += ms);
const HOUR = 3600000;

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { getStat, initStats, setStat } = await import("../../BP/scripts/core/stats.js");
const { getMoney, initMoney } = await import("../../BP/scripts/core/money.js");
await import("../../BP/scripts/social/index.js");
await import("../../BP/scripts/staff/index.js");
const R = await import("../../BP/scripts/social/referrals.js");
const M = await import("../../BP/scripts/social/referrals_menu.js");
const rules = await import("../../BP/scripts/social/rules.js");
const logs = await import("../../BP/scripts/staff/logs.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
initStats();
initMoney();
getModule("social").init();
getModule("staff").init();
rules.rulesData().showOnFirstJoin = false; // the rules form on first join is scenario.social's business
rules.saveRules();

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
const yes = (p) => ui.respond(p, { selection: 1 });
const close = (p) => ui.respond(p, { canceled: true });
const settle = () => new Promise((r) => setImmediate(r));
function clean(label = "") {
    assert.equal(ui.hasUnansweredForm(), false, `${label}${ui.takeUnansweredFailure()}`);
    const ex = H.getExceptions();
    assert.deepEqual(ex.map((e) => e?.stack ?? String(e)), [], `${label}exceptions`);
}

// --- players --------------------------------------------------------------------------------------
function join(p) {
    if (!p.isValid) H.rejoinPlayer(p);
    H.fireAfter("playerJoin", { playerId: p.id, playerName: p.name });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
}
function leave(p) {
    H.fireBefore("playerLeave", { player: p });
    H.removePlayer(p);
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
}
function mk(name, { op = false, mod = false } = {}) {
    const p = H.addPlayer({ name, op, location: { x: 10, y: 70, z: 10 } });
    if (mod) p.addTag("sgmod");
    join(p);
    return p;
}
const said = (p, part) => p.messages.some((m) => m.includes(part));
function invitedby(p, name) {
    const before = p.messages.length;
    const res = H.runCommand(p, `invitedby ${name}`);
    assert.equal(res.status, 0, JSON.stringify(res));
    H.runTicks(1);
    return p.messages.slice(before).join("\n");
}
const pendingOf = (member) => R.pendingList().find((e) => e.m === member.id);
const REWARD = 25000;

const owner = mk("Owner", { op: true });
const mod = mk("ModA", { mod: true });

// -------------------------------------------------------------------------------------------------

test("defaults: on, 48h to claim, 30 minutes of playtime, $25,000 for the inviter; menus are registered", () => {
    const s = R.referralSettings();
    assert.equal(s.enabled, true);
    assert.equal(s.windowHours, 48);
    assert.equal(s.minMinutes, 30);
    assert.deepEqual(s.rewards, [{ type: "money", amount: REWARD }]);
    const social = getModule("social");
    // admins reach Referrals through Players & Staff > Moderation (the Staff Menu), not a root copy
    assert.ok(!social.adminMenu.some((e) => e.text.startsWith("Referrals")), "no second admin panel entry");
    assert.ok(getModule("staff").adminMenu.some((e) => e.id === "staff"), "the Staff Menu entry that holds it");
    assert.ok(social.playerMenu.some((e) => e.text.startsWith("Referrals") && e.group === "social"), "player menu entry");
});

test("/invitedby: a pending claim with both playtimes; only once; only within 48h of first joining", () => {
    const alice = mk("Alice");
    setStat(alice, "playtime", 7200);
    advance(HOUR);
    const bob = mk("Bob");
    setStat(bob, "playtime", 120);
    const out = invitedby(bob, "Alice");
    assert.match(out, /You said Alice invited you/);
    const e = pendingOf(bob);
    assert.ok(e, "a pending referral");
    assert.equal(e.i, alice.id);
    assert.equal(e.mpt, 120);
    assert.equal(e.ipt, 7200);
    assert.equal(e.tog, true, "both were online when Bob claimed");
    assert.ok(said(alice, "Bob says you invited them"), "the inviter hears about it");
    assert.ok(said(owner, "Bob") && said(owner, "/referrals"), "online staff hear about it");

    assert.match(invitedby(bob, "Owner"), /only be done once/, "a second claim is refused");
    assert.equal(R.pendingList().filter((x) => x.m === bob.id).length, 1);

    const cal = mk("Cal");
    advance(49 * HOUR);
    assert.match(invitedby(cal, "Alice"), /within 48 hours/, "too late");
    assert.equal(pendingOf(cal), undefined);

    // A player older than the register (more joins on their own stats than it has seen) is not new.
    const vet = mk("Veteran");
    setStat(vet, "joins", 40);
    assert.match(invitedby(vet, "Alice"), /within 48 hours/);
    clean();
});

test("no self, no obvious alt, nobody who joined later, no loops", async () => {
    const dan = mk("Dan");
    assert.match(invitedby(dan, "Dan"), /own referral/);
    advance(60000);
    const dan2 = mk("Dan_2");
    assert.match(invitedby(dan2, "Dan"), /same person/);
    assert.match(invitedby(dan2, "Nobody_Here"), /Nobody called "Nobody_Here"/);

    const eve = mk("Eve");
    advance(60000);
    mk("Fay");
    assert.match(invitedby(eve, "Fay"), /first joined after you/);

    // Same join moment, so only the loop rule is left to stop it.
    const gil = mk("Gil");
    const hal = mk("Hal");
    assert.match(invitedby(hal, "Gil"), /You said Gil invited you/);
    assert.match(invitedby(gil, "Hal"), /cannot go back the other way/);
    const loop = R.checkManual(owner, hal.id, "Gil");
    assert.equal(loop.ok, false);
    assert.match(loop.error, /cannot go back the other way/, "the manual path refuses a loop too");
    assert.equal(pendingOf(gil), undefined);
    clean();
});

test("approve through the staff menu pays once; a second approval (or a manual one) is refused", async () => {
    const ivy = mk("Ivy");
    advance(HOUR);
    const jon = mk("Jon");
    invitedby(jon, "Ivy");
    const id = pendingOf(jon).id;
    setStat(jon, "playtime", 1800);
    const before = getMoney(ivy);
    const earned = getStat(ivy, "earned");

    ui.clear();
    pick(mod, "Pending queue");
    pick(mod, "Jon");
    pick(mod, "Approve");
    yes(mod);
    close(mod); // the queue comes back
    await M.openStaffReferrals(mod, undefined);
    clean();

    assert.equal(getMoney(ivy), before + REWARD, "the inviter is paid");
    assert.equal(getStat(ivy, "earned"), earned, "a reward is not earned money");
    assert.equal(getStat(ivy, "referrals"), 1);
    assert.equal(getModule("social").hud(ivy).referrals, 1);
    assert.ok(said(ivy, "Referral reward for inviting Jon"));
    assert.ok(said(jon, "Your referral was approved"));
    assert.ok(logs.readLog("mod", "Jon").some((l) => l.n === "ModA" && l.x.startsWith("approved referral: Ivy invited Jon")), "staff log");
    assert.equal(pendingOf(jon), undefined);

    const again = R.approveReferral(owner, id);
    assert.equal(again.ok, false);
    assert.match(again.error, /no longer pending/);
    const manual = R.manualReferral(owner, ivy.id, "Jon");
    assert.equal(manual.ok, false);
    assert.match(manual.error, /only counts once/);
    assert.equal(getMoney(ivy), before + REWARD, "still paid exactly once");
    assert.equal(R.countFor(ivy.id), 1);

    // A staff member cannot approve a referral they are part of.
    advance(HOUR);
    const kit = mk("Kit");
    invitedby(kit, "ModA");
    setStat(kit, "playtime", 1800);
    const own = R.approveReferral(mod, pendingOf(kit).id);
    assert.equal(own.ok, false);
    assert.match(own.error, /Another staff member/);
    assert.equal(R.approveReferral(owner, pendingOf(kit).id).ok, true, "another staff member can");
    clean();
});

test("the new member's minimum playtime (30 minutes) gates approval", () => {
    const nat = mk("Nat");
    advance(HOUR);
    const oli = mk("Oli");
    invitedby(oli, "Nat");
    const id = pendingOf(oli).id;
    setStat(oli, "playtime", 5 * 60);
    const early = R.approveReferral(owner, id);
    assert.equal(early.ok, false);
    assert.match(early.error, /played 5m 0s so far - they need 30m 0s/);
    assert.ok(R.getPending(id), "still pending");
    assert.ok(R.warningsFor(R.getPending(id)).some((w) => w.includes("has not played")));
    setStat(oli, "playtime", 30 * 60);
    assert.equal(R.approveReferral(owner, id).ok, true);
    assert.equal(getStat(nat, "referrals"), 1);
    clean();
});

test("deny with a reason: both players are told (an offline one on their next join), and the claim stays used", async () => {
    const pam = mk("Pam");
    advance(HOUR);
    const quinn = mk("Quinn");
    invitedby(quinn, "Pam");
    leave(quinn);

    ui.clear();
    pick(owner, "Pending queue");
    pick(owner, "Quinn");
    pick(owner, "Deny");
    values(owner, [1, ""]); // "It looks like an alt account"
    close(owner);
    await M.openStaffReferrals(owner, undefined);
    clean();

    assert.equal(pendingOf(quinn), undefined);
    assert.ok(said(pam, "was not approved: It looks like an alt account"), "the inviter is told");
    join(quinn);
    H.runTicks(110);
    assert.ok(said(quinn, "was not approved: It looks like an alt account"), "the member is told on joining");
    assert.match(invitedby(quinn, "Owner"), /only be done once/);
    assert.ok(R.historyList().some((h) => h.k === "denied" && h.mn === "Quinn" && h.x === "It looks like an alt account"));
    assert.ok(logs.readLog("mod", "Quinn").some((l) => l.x.startsWith("denied referral: Pam invited Quinn")));
    clean();
});

test("an excluded inviter is never paid: not at the claim, not at approval, not on delivery", async () => {
    const rex = mk("Rex");
    ui.clear();
    pick(mod, "Exclusion list");
    pick(mod, "Exclude a player");
    values(mod, ["Rex"]);
    pick(mod, "Rex");
    yes(mod);
    close(mod); // the exclusion list comes back
    await M.openStaffReferrals(mod, undefined);
    clean();
    assert.equal(R.isExcluded(rex.id), true);
    advance(HOUR);
    const sue = mk("Sue");
    assert.match(invitedby(sue, "Rex"), /cannot receive referral rewards/);

    // Excluded while a claim is pending: approving is refused.
    const wes = mk("Wes");
    advance(HOUR);
    const xan = mk("Xan");
    invitedby(xan, "Wes");
    setStat(xan, "playtime", 3600);
    R.excludePlayer(owner, wes.id, "Wes");
    const r = R.approveReferral(owner, pendingOf(xan).id);
    assert.equal(r.ok, false);
    assert.match(r.error, /cannot receive referral rewards/);

    // Excluded after an approval that is still owed to an offline inviter: dropped on delivery.
    const tom = mk("Tom");
    advance(HOUR);
    const una = mk("Una");
    invitedby(una, "Tom");
    setStat(una, "playtime", 3600);
    leave(tom);
    const before = getMoney(tom);
    assert.equal(R.approveReferral(owner, pendingOf(una).id).paidNow, false);
    R.excludePlayer(owner, tom.id, "Tom");
    join(tom);
    H.runTicks(110);
    assert.equal(getMoney(tom), before, "nothing paid");
    assert.equal(getStat(tom, "referrals"), 0);
    assert.ok(R.historyList().some((h) => h.k === "dropped" && h.in === "Tom"));

    // Only an admin can take someone off the list.
    assert.equal(R.unexcludePlayer(mod, rex.id).ok, false);
    assert.equal(R.unexcludePlayer(owner, rex.id).ok, true);
    assert.equal(R.isExcluded(rex.id), false);
    clean();
});

test("an offline inviter gets the rewards the next time they join - once", () => {
    const yan = mk("Yan");
    advance(HOUR);
    const zed = mk("Zed");
    invitedby(zed, "Yan");
    setStat(zed, "playtime", 3600);
    leave(yan);
    const before = getMoney(yan);
    const r = R.approveReferral(owner, pendingOf(zed).id);
    assert.equal(r.ok, true);
    assert.equal(r.paidNow, false);
    assert.equal(getMoney(yan), before, "not paid while offline");
    join(yan);
    H.runTicks(110);
    assert.equal(getMoney(yan), before + REWARD);
    assert.equal(getStat(yan, "referrals"), 1);
    assert.ok(said(yan, "Referral reward for inviting Zed"));
    H.runTicks(300);
    assert.equal(getMoney(yan), before + REWARD, "and never a second time");
    clean();
});

test("reward a referral manually through the staff menu (evidence from outside the game)", async () => {
    const ada = mk("Ada");
    advance(HOUR);
    const bea = mk("Bea");
    setStat(bea, "playtime", 3600);
    const before = getMoney(ada);

    ui.clear();
    pick(owner, "Reward manually");
    values(owner, ["Ada"]);
    pick(owner, "Ada");
    values(owner, ["Bea"]);
    yes(owner);
    close(owner); // the staff screen comes back
    await M.openStaffReferrals(owner, undefined);
    clean();

    assert.equal(getMoney(ada), before + REWARD);
    assert.ok(logs.readLog("mod", "Bea").some((l) => l.x.startsWith("rewarded referral: Ada invited Bea")));
    assert.match(invitedby(bea, "Ada"), /already been counted/, "the member cannot then claim as well");
    assert.equal(R.manualReferral(owner, ada.id, "Bea").ok, false, "nor be rewarded a second time");

    const cyd = mk("Cyd");
    const young = R.checkManual(owner, ada.id, "Cyd");
    assert.equal(young.ok, false);
    assert.match(young.error, /need 30m 0s/, "the playtime rule holds here too");
    assert.match(R.checkManual(owner, ada.id, "NeverJoined").error, /has to join first/);
    setStat(cyd, "playtime", 3600);
    assert.match(R.checkManual(owner, owner.id, "Cyd").error, /Another staff member/, "no rewarding yourself");
    assert.equal(getMoney(ada), before + REWARD);
    clean();
});

test("the player's Referrals screen: pick who invited you from the online list", async () => {
    const dot = mk("Dot");
    advance(HOUR);
    const eli = mk("Eli");
    ui.clear();
    pick(eli, "Who invited me?");
    pick(eli, "Dot");
    yes(eli);
    close(eli); // back on the Referrals screen
    await M.openReferrals(eli, undefined);
    await settle();
    clean();
    assert.equal(pendingOf(eli)?.i, dot.id);
    assert.ok(lastForm.get(eli.id)._body.includes("You said §fDot§7 invited you"));
    assert.ok(!lastForm.get(eli.id)._buttons.some((b) => textOf(b).includes("Who invited me?")), "no second claim offered");
    // A moderator sees the staff button on the same screen.
    close(mod);
    await M.openReferrals(mod, undefined);
    assert.ok(lastForm.get(mod.id)._buttons.some((b) => textOf(b).includes("Staff: referrals")));
    assert.ok(!lastForm.get(dot.id), "nothing was shown to the inviter");
    clean();
});

test("admins edit the settings and the rewards; moderators do not get those buttons", async () => {
    close(mod);
    await M.openStaffReferrals(mod, undefined);
    const modButtons = lastForm.get(mod.id)._buttons.map(textOf);
    assert.ok(!modButtons.some((t) => t.includes("Settings") || t.includes("Rewards")), modButtons.join(" | "));

    ui.clear();
    pick(owner, "Settings");
    values(owner, [true, "24", "10"]);
    close(owner);
    await M.openStaffReferrals(owner, undefined);
    clean("settings: ");
    const s = R.referralSettings();
    assert.equal(s.windowHours, 24);
    assert.equal(s.minMinutes, 10);
    assert.ok(lastForm.get(owner.id)._body.includes("Invite Crate"), "the admin screen points at the Invite Crate idea");

    pick(owner, "Rewards");
    pick(owner, "Add money");
    values(owner, ["5k"]);
    close(owner); // the reward list comes back
    await M.openStaffReferrals(owner, undefined);
    clean("rewards: ");
    assert.deepEqual(R.referralSettings().rewards, [{ type: "money", amount: REWARD }, { type: "money", amount: 5000 }]);

    pick(owner, "Settings");
    values(owner, [false, "24", "10"]);
    close(owner);
    await M.openStaffReferrals(owner, undefined);
    const fresh = mk("LateComer");
    assert.match(invitedby(fresh, "Owner"), /switched off/);
    clean();
});

await run();

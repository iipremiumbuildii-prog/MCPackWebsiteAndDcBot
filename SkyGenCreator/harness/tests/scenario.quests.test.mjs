// Scenario tests for quests/ (quests, achievements, redeem codes) and the reward track added to
// social/daily.js. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.quests.test.mjs
// The clock is injected (quests/clock.js setClock) and uses LOCAL time, like the server does.
// NOT covered here: the "gens owned" achievement objective (it needs placed gens - countGens is
// read-only from gens/registry.js), a real server's time zone, the rarely used admin screens
// (enable/disable, delete, limits) beyond what the menus walk reaches, and the anti-farm memory
// surviving a restart (it deliberately does not).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { initStats, addStat } = await import("../../BP/scripts/core/stats.js");
const { initMoney, getMoney, addMoney } = await import("../../BP/scripts/core/money.js");
const { saveJSON, setPlayerData } = await import("../../BP/scripts/core/db.js");
const { REWARD_EDITOR_BUTTONS: RB } = await import("../../BP/scripts/core/rewards_ui.js");
const quests = await import("../../BP/scripts/quests/index.js");
await import("../../BP/scripts/social/index.js");
const clock = await import("../../BP/scripts/quests/clock.js");
const defs = await import("../../BP/scripts/quests/defs.js");
const progress = await import("../../BP/scripts/quests/progress.js");
const ach = await import("../../BP/scripts/quests/achievements.js");
const redeem = await import("../../BP/scripts/quests/redeem.js");
const state = await import("../../BP/scripts/quests/state.js");
const ui = await import("../../BP/scripts/quests/ui_player.js");
const adminQ = await import("../../BP/scripts/quests/admin_quests.js");
const adminMore = await import("../../BP/scripts/quests/admin_more.js");
const daily = await import("../../BP/scripts/social/daily.js");

const DAY = 86400000;
const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
let T = at(2026, 9, 22, 12); // Tuesday 12:00 on the server clock
clock.setClock(() => T);

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
// The daily settings exactly as a v1.1 world stored them (money only, no track).
saveJSON("social_daily_settings", { enabled: true, base: 100, bonus: 20, cap: 2000 });
initStats();
initMoney();
getModule("quests").init();
getModule("social").init();

const dim = __harness.dimension();
const admin = __harness.addPlayer({ name: "QAdmin", op: true });

async function settle() {
    for (let i = 0; i < 20; i++) await Promise.resolve();
}
function noUnanswered() {
    const f = __uiHarness.takeUnansweredFailure();
    assert.equal(f, null, f ?? "");
}
function brk(player, x, id) {
    __harness.fireAfter("playerBreakBlock", {
        player,
        dimension: dim,
        block: { location: { x, y: 64, z: 7 }, dimension: dim },
        brokenBlockPermutation: { type: { id } },
    });
}
function place(player, x, typeId) {
    __harness.fireAfter("playerPlaceBlock", { player, dimension: dim, block: { typeId, location: { x, y: 64, z: 7 }, dimension: dim } });
}
function kill(killer, typeId) {
    __harness.fireAfter("entityDie", { deadEntity: { typeId }, damageSource: { cause: "entityAttack", damagingEntity: killer } });
}
const stack = (typeId, food) => ({ typeId, getComponent: (id) => (id === "minecraft:food" && food ? {} : undefined) });
const cash = (amount) => [{ type: "money", amount }];
const mk = (name, type, target, period = "daily", extra = {}) => defs.addTemplate({ name, type, target, period, rewards: cash(100), ...extra });
const rowsOf = (player, period = "daily") => Object.fromEntries(progress.questList(player, period).map((r) => [r.def.id, r]));
const ids = {};

test("a fresh world ships a sensible default quest pool and default achievements", () => {
    const list = defs.questTemplates();
    const has = (type, target, period) => list.some((d) => d.type === type && d.target === target && d.period === period);
    assert.ok(has("mine", 500, "daily"), "mine 500 gen blocks");
    assert.ok(has("earn", 10000, "daily"), "earn $10k");
    assert.ok(has("kill_players", 3, "daily"), "kill 3 players");
    assert.ok(has("playtime", 30, "daily"), "play 30 minutes");
    assert.ok(has("place", 100, "daily"), "place 100 blocks");
    assert.ok(list.some((d) => d.period === "weekly") && list.some((d) => d.period === "once"));
    for (const d of list) assert.ok(d.rewards.length && d.rewards.every((r) => r.type === "money" && r.amount > 0), `${d.id} pays money`);
    const a = ach.achievements().map((d) => `${d.type}:${d.target}`);
    for (const want of ["mine:1000", "mine:10000", "mine:100000", "playtime:60", "playtime:600", "playtime:6000", "earn:1000000", "kill_players:25", "gens:5", "gens:100"]) {
        assert.ok(a.includes(want), `default achievement ${want}`);
    }
});

test("admin makes a quest through the GUI: details form + the shared reward editor", async () => {
    for (const d of [...defs.questTemplates()]) defs.deleteTemplate(d.id);
    // Auto-claim is off for the tests that walk the claim screens; it has its own test further down.
    defs.saveQuestSettings({ dailyCount: 10, weeklyCount: 10, resetHour: 6, weeklyDay: 1, achievements: false, autoClaim: false });
    __uiHarness.pick(admin, "§2+ New quest");
    __uiHarness.pick(admin, defs.OBJECTIVES.break.label);
    // name, target, period (0 = daily), block ids, add-held toggle, ranks, enabled
    __uiHarness.respond(admin, { formValues: ["Lumberjack", "3", 0, "oak_log, birch_log", false, "", true] });
    __uiHarness.pick(admin, RB.addMoney);
    __uiHarness.respond(admin, { formValues: ["1000"] });
    __uiHarness.respond(admin, { canceled: true }); // leave the reward list
    await adminQ.openQuestAdmin(admin);
    await settle();
    noUnanswered();
    const made = defs.questTemplates().find((d) => d.name === "Lumberjack");
    assert.ok(made, "the quest was created");
    assert.deepEqual(made.ids, ["minecraft:oak_log", "minecraft:birch_log"]);
    assert.equal(made.target, 3);
    assert.equal(made.period, "daily");
    assert.deepEqual(made.rewards, cash(1000));
    ids.break = made.id;
});

test("every objective type progresses and completes; claim pays exactly once", async () => {
    ids.mine = mk("Miner", "mine", 5).id;
    ids.sell = mk("Seller", "sell", 10).id;
    ids.earn = mk("Earner", "earn", 500).id;
    ids.place = mk("Placer", "place", 2, "daily", { ids: ["minecraft:stone"] }).id;
    ids.kill_players = mk("Slayer", "kill_players", 2).id;
    ids.kill_mobs = mk("Zombies", "kill_mobs", 2, "daily", { ids: ["minecraft:zombie"] }).id;
    ids.playtime = mk("Sitter", "playtime", 2).id;
    ids.consume = mk("Snacker", "consume", 1, "daily", { ids: ["minecraft:bread"] }).id;
    ids.weekly = mk("Weekly Miner", "mine", 50, "weekly").id;
    ids.once = mk("First Sale", "sell", 1, "once").id;
    ids.legend = mk("Legends Only", "mine", 1, "daily", { ranks: ["legend"] }).id;

    const p = __harness.addPlayer({ name: "Quester" });
    __uiHarness.respond(p, { selection: 0 }); // social's first-join rules form: "I agree"
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true }); // the join hands out quests
    await settle();
    noUnanswered();
    let rows = rowsOf(p);
    for (const [type, id] of Object.entries(ids)) {
        if (type === "weekly" || type === "once" || type === "legend") continue;
        assert.ok(rows[id], `${type} quest assigned`);
        assert.equal(rows[id].done, false, `${type} not done yet`);
    }
    assert.equal(rows[ids.legend], undefined, "a rank-limited quest is not dealt to a Rookie");
    assert.ok(rowsOf(p, "weekly")[ids.weekly] && rowsOf(p, "once")[ids.once]);

    // stat objectives: measured as the change since the quest started
    addStat(p, "mined", 5);
    addStat(p, "sold", 10);
    addMoney(p, 500);
    addStat(p, "kills", 2);
    addStat(p, "playtime", 120);
    // event objectives
    brk(p, 1, "minecraft:oak_log");
    brk(p, 2, "minecraft:stone"); // not on the list
    brk(p, 3, "minecraft:birch_log");
    place(p, 10, "minecraft:stone");
    brk(p, 10, "minecraft:oak_log"); // a block somebody just placed: not work
    place(p, 10, "minecraft:stone"); // same spot again: not work either
    rows = rowsOf(p);
    assert.equal(rows[ids.break].progress, 2, "only fresh oak/birch breaks count");
    assert.equal(rows[ids.place].progress, 1, "re-placing on the same spot does not count");
    place(p, 11, "minecraft:stone");
    brk(p, 4, "minecraft:oak_log");
    kill(p, "minecraft:zombie");
    kill(p, "minecraft:skeleton"); // not on the list
    __harness.fireAfter("entityDie", { deadEntity: { typeId: "minecraft:zombie" }, damageSource: { cause: "fall" } }); // nobody killed it
    kill(p, "minecraft:zombie");
    __harness.fireAfter("itemCompleteUse", { source: p, itemStack: stack("minecraft:crossbow", false), useDuration: 20 });
    assert.equal(rowsOf(p)[ids.consume].progress, 0, "loading a crossbow is not eating");
    __harness.fireAfter("itemCompleteUse", { source: p, itemStack: stack("minecraft:bread", true), useDuration: 32 });

    quests.sweepNow();
    rows = rowsOf(p);
    for (const type of ["mine", "sell", "earn", "break", "place", "kill_players", "kill_mobs", "playtime", "consume"]) {
        assert.equal(rows[ids[type]].done, true, `${type} quest complete (progress ${rows[ids[type]].progress})`);
    }
    assert.ok(p.messages.some((m) => m.includes("Quest complete: §fLumberjack")), "the player is told when a quest is done");
    assert.equal(progress.claimQuest(p, "weekly", ids.weekly).ok, false, "an unfinished quest cannot be claimed");

    // claim one through the quest screen
    const earnBefore = state.rawStat(p, "earn");
    const before = getMoney(p);
    __uiHarness.pick(p, "§a§lClaim§r §fLumberjack");
    __uiHarness.respond(p, { canceled: true }); // the refreshed quest screen
    await ui.openQuests(p);
    await settle();
    noUnanswered();
    assert.equal(getMoney(p), before + 1000, "the reward was paid");
    assert.equal(state.rawStat(p, "earn"), earnBefore, "reward money does not count towards 'earn' quests");
    const again = progress.claimQuest(p, "daily", ids.break);
    assert.equal(again.ok, false);
    assert.match(again.error, /already claimed/);
    assert.equal(getMoney(p), before + 1000, "claiming twice pays nothing");

    // everything else in one tap: eight daily quests plus the one-time "First Sale" (sold 10 >= 1)
    __uiHarness.pick(p, "§a§lClaim all§r §8(9)");
    __uiHarness.respond(p, { canceled: true });
    await ui.openQuests(p);
    await settle();
    noUnanswered();
    assert.equal(getMoney(p), before + 1000 + 900, "nine $100 quests paid once each");
    assert.deepEqual(progress.claimAll(p), [], "nothing left to claim");
});

test("a deleted quest template disappears cleanly", async () => {
    const p = __harness.addPlayer({ name: "Deleter" });
    quests.sweepNow();
    assert.ok(rowsOf(p)[ids.sell]);
    defs.deleteTemplate(ids.sell);
    assert.equal(rowsOf(p)[ids.sell], undefined, "gone from the list at once");
    quests.sweepNow();
    assert.ok(!state.questState(p).d.q.some((e) => e.i === ids.sell), "and from the stored state");
    const seen = __uiHarness.discover(p);
    await ui.openQuests(p);
    const form = await seen;
    assert.ok(!form.body.includes("Seller"));
    noUnanswered();
});

test("daily and weekly quests re-roll at the reset boundary; a finished quest is paid once at the reset", () => {
    const cfg = { resetHour: 6, weeklyDay: 1 };
    assert.equal(clock.periodKey("daily", at(2026, 9, 23, 5, 59), cfg), clock.periodKey("daily", at(2026, 9, 22, 6, 0), cfg));
    assert.notEqual(clock.periodKey("daily", at(2026, 9, 23, 6, 0), cfg), clock.periodKey("daily", at(2026, 9, 23, 5, 59), cfg));
    assert.equal(clock.nextReset("daily", at(2026, 9, 22, 12), cfg), at(2026, 9, 23, 6));
    assert.equal(clock.nextReset("weekly", at(2026, 9, 22, 12), cfg), at(2026, 9, 28, 6), "weekly resets on Monday 06:00");

    T = at(2026, 9, 22, 12);
    const r = __harness.addPlayer({ name: "Roller" });
    quests.sweepNow();
    const s = state.questState(r);
    const dayKey = s.d.k;
    const weekKey = s.w.k;
    addStat(r, "mined", 5); // finishes "Miner", never claimed

    T = at(2026, 9, 23, 5, 59);
    quests.sweepNow();
    assert.equal(state.questState(r).d.k, dayKey, "no re-roll a minute before the reset hour");
    const before = getMoney(r);
    T = at(2026, 9, 23, 6, 0);
    quests.sweepNow();
    assert.notEqual(state.questState(r).d.k, dayKey, "re-rolled at the reset hour");
    assert.equal(state.questState(r).w.k, weekKey, "the weekly quests stay until Monday");
    assert.equal(getMoney(r), before + 100, "the finished-but-unclaimed quest was paid at the reset");
    assert.ok(r.messages.some((m) => m.includes("did not claim it before the reset")));
    assert.equal(rowsOf(r)[ids.mine].progress, 0, "the new day's quest starts from zero");
    quests.sweepNow();
    assert.equal(getMoney(r), before + 100, "and paid only once");

    T = at(2026, 9, 28, 5, 59);
    quests.sweepNow();
    assert.equal(state.questState(r).w.k, weekKey);
    T = at(2026, 9, 28, 6, 0);
    quests.sweepNow();
    assert.notEqual(state.questState(r).w.k, weekKey, "weekly quests re-roll on Monday at the reset hour");
    T = at(2026, 9, 28, 12);
});

test("achievements unlock once, broadcast, and ignore reward money", async () => {
    defs.saveQuestSettings({ achievements: true, announce: true });
    const a = __harness.addPlayer({ name: "Achiever" });
    addStat(a, "mined", 999);
    quests.sweepNow();
    assert.equal(ach.hasAchievement(a, "mined_1k"), false);
    __harness.clearWorldMessages();
    const m0 = getMoney(a);
    addStat(a, "mined", 1);
    quests.sweepNow();
    assert.equal(ach.hasAchievement(a, "mined_1k"), true);
    assert.equal(getMoney(a), m0 + 1000);
    assert.ok(__harness.worldMessages().some((m) => m.includes("Achiever") && m.includes("Rookie Miner")), "broadcast in chat");
    quests.sweepNow();
    assert.equal(getMoney(a), m0 + 1000, "unlocked once, paid once");
    assert.equal(__harness.worldMessages().length, 1);

    const z = ach.addAchievement({ name: "Zombie Slayer", type: "kill_mobs", target: 2, ids: ["minecraft:zombie"], rewards: cash(50) });
    kill(a, "minecraft:zombie");
    kill(a, "minecraft:zombie");
    assert.equal(ach.hasAchievement(a, z.id), true, "an admin-made event achievement");
    kill(a, "minecraft:zombie");
    assert.equal(getMoney(a), m0 + 1000 + 50, "no second payout");

    addMoney(a, 9999); // net earnings 9,999 - the $1,050 of rewards above must not count
    quests.sweepNow();
    assert.equal(ach.hasAchievement(a, "earn_10k"), false);
    addMoney(a, 1);
    quests.sweepNow();
    assert.equal(ach.hasAchievement(a, "earn_10k"), true);

    const seen = __uiHarness.discover(a);
    await ui.openAchievements(a);
    const form = await seen;
    const [next, unlocked] = form.body.split("Unlocked§r");
    assert.ok(unlocked.includes("Rookie Miner") && unlocked.includes("Zombie Slayer"), "earned ones listed");
    assert.ok(next.includes("Gen Grinder") && next.includes("1,000§7/§f10,000"), "the next tier is listed with progress");
    noUnanswered();
});

test("redeem codes: GUI-made, case-insensitive, total limit, once per player, expiry, wrong-try lockout", async () => {
    __uiHarness.pick(admin, "§2+ New code");
    __uiHarness.respond(admin, { formValues: ["Summer", "2", "0"] }); // code, total uses, days
    __uiHarness.pick(admin, RB.addMoney);
    __uiHarness.respond(admin, { formValues: ["500"] });
    __uiHarness.respond(admin, { canceled: true });
    await adminMore.openCodeAdmin(admin);
    await settle();
    noUnanswered();
    const code = redeem.findCode("SUMMER");
    assert.ok(code, "code made");
    assert.deepEqual(code.rewards, cash(500));

    const [c1, c2, c3] = ["Coder1", "Coder2", "Coder3"].map((name) => __harness.addPlayer({ name }));
    const m1 = getMoney(c1);
    __harness.runCommand(c1, "redeem summer");
    __harness.runTicks(1);
    assert.equal(getMoney(c1), m1 + 500);
    __harness.runCommand(c1, "redeem SUMMER");
    __harness.runTicks(1);
    assert.equal(getMoney(c1), m1 + 500, "one use per player");
    assert.match(c1.messages.at(-1), /already redeemed/);
    assert.equal(redeem.redeemCode(c2, "SuMmEr").ok, true, "capitals do not matter");
    const full = redeem.redeemCode(c3, "summer");
    assert.equal(full.ok, false);
    assert.match(full.error, /used up/);
    assert.equal(redeem.findCode("summer").uses, 2);

    assert.ok(redeem.createCode("weekend", { days: 1, rewards: cash(10) }).ok);
    assert.equal(redeem.redeemCode(c3, "weekend").ok, true);
    T += DAY + 1;
    const late = redeem.redeemCode(c2, "weekend");
    assert.equal(late.ok, false);
    assert.match(late.error, /expired/);

    assert.ok(redeem.createCode("lucky", { rewards: cash(7) }).ok);
    const g = __harness.addPlayer({ name: "Guesser" });
    for (let i = 1; i <= 5; i++) {
        const r = redeem.redeemCode(g, `nope${i}`);
        assert.equal(r.ok, false);
        if (i === 5) assert.match(r.error, /Too many/);
    }
    const gm = getMoney(g);
    const locked = redeem.redeemCode(g, "lucky");
    assert.equal(locked.ok, false, "even a real code is refused while locked out");
    assert.match(locked.error, /Too many wrong codes/);
    assert.equal(redeem.redeemCode(g, "weekend").error.includes("expired"), false, "an expired code is not even looked at while locked");
    T += 10 * 60 * 1000;
    assert.equal(redeem.redeemCode(g, "lucky").ok, true, "the lockout ends after 10 minutes");
    assert.equal(getMoney(g), gm + 7);

    const h = __harness.addPlayer({ name: "GuiRedeemer" });
    __uiHarness.respond(h, { formValues: ["LUCKY"] });
    const hm = getMoney(h);
    await ui.openRedeem(h);
    noUnanswered();
    assert.equal(getMoney(h), hm + 7, "the GUI path redeems too");

    redeem.deleteCode(redeem.findCode("lucky").id);
    const gone = redeem.redeemCode(__harness.addPlayer({ name: "TooLate" }), "lucky");
    assert.match(gone.error, /does not exist/);
});

test("daily: an old stored streak carries on; 7-day track, weekly bonus, streak freeze, admin track edit", async () => {
    const dp = __harness.addPlayer({ name: "DailyTrack" });
    setPlayerData(dp, "daily", { last: T - DAY - 1000, streak: 12 }); // exactly what v1.1 stored
    const m0 = getMoney(dp);
    const r = daily.claimDaily(dp);
    assert.ok(r.ok, r.error);
    assert.equal(r.streak, 13);
    assert.equal(r.day, 6);
    assert.equal(r.reward, 360, "streak money is unchanged: 100 + 20 x 13");
    assert.equal(getMoney(dp), m0 + 360 + 1000, "plus the day-6 track reward");
    assert.equal(daily.claimDaily(dp).error, "not_ready");

    const seen = __uiHarness.discover(dp);
    await daily.openDaily(dp);
    const body = (await seen).body;
    assert.ok(body.includes("Tomorrow") && body.includes("Day 7") && body.includes("7-day track"), "the screen shows the track and tomorrow");

    T += DAY + 1000;
    const m1 = getMoney(dp);
    const r2 = daily.claimDaily(dp);
    assert.equal(r2.streak, 14);
    assert.equal(r2.weekly, true, "7 days in a row");
    assert.equal(getMoney(dp), m1 + 380 + 2500 + 5000, "streak money + day-7 money + weekly bonus");
    const inv = dp.getComponent("minecraft:inventory").container;
    let eggs = 0;
    // A gen egg is the gen's own generator block item (sg:genblock_coal) carrying the gen tag in its lore (gens/eggs.js).
    const { eggTypeOf } = await import("../../BP/scripts/gens/eggs.js");
    for (let i = 0; i < inv.size; i++) if (eggTypeOf(inv.getItem(i)) === "coal") eggs++;
    assert.equal(eggs, 1, "the day-7 coal gen egg");

    setPlayerData(dp, "daily", { last: T - 2.5 * DAY, streak: 5 });
    assert.equal(daily.claimDaily(dp).streak, 1, "freeze off: more than 48h idle resets the streak");
    daily.dailySettings().freezeDays = 1;
    setPlayerData(dp, "daily", { last: T - 2.5 * DAY, streak: 5 });
    const frozen = daily.claimDaily(dp);
    assert.equal(frozen.streak, 6);
    assert.equal(frozen.froze, true, "one missed day forgiven");
    daily.dailySettings().freezeDays = 0;

    __uiHarness.pick(admin, "§lDay 1§r\n§81 reward");
    __uiHarness.pick(admin, RB.addMoney);
    __uiHarness.respond(admin, { formValues: ["777"] });
    __uiHarness.respond(admin, { canceled: true });
    await daily.dailyAdminMenu.open(admin, undefined);
    await settle();
    noUnanswered();
    assert.deepEqual(daily.dailySettings().track[0].at(-1), { type: "money", amount: 777 });
});

test("auto-claim (the default): a finished quest pays at once; the sidebar {quests} counter counts it", async () => {
    assert.equal(defs.QUEST_DEFAULTS.autoClaim, true, "on unless an admin turns it off");
    const achOn = defs.questSettings().achievements;
    defs.saveQuestSettings({ autoClaim: true, achievements: false }); // only quest money below
    const p = __harness.addPlayer({ name: "AutoQ" });
    quests.sweepNow(); // deals the quests
    const hud = (pl) => getModule("quests").hud(pl).quests;
    const total = progress.questList(p, "daily").length + progress.questList(p, "weekly").length;
    assert.ok(total > 2);
    assert.equal(hud(p), `0/${total}`);
    const m0 = getMoney(p);

    // an event quest: Lumberjack, 3 logs for $1,000
    brk(p, 201, "minecraft:oak_log");
    brk(p, 202, "minecraft:oak_log");
    assert.equal(getMoney(p), m0, "not finished, nothing paid");
    brk(p, 203, "minecraft:birch_log");
    assert.equal(getMoney(p), m0 + 1000, "paid the moment it finished - no trip to /quests");
    assert.equal(rowsOf(p)[ids.break].e.c, 1, "recorded as claimed");
    assert.ok(p.messages.some((m) => m.includes("Quest complete: §fLumberjack") && m.includes("You got")));
    assert.ok(!p.messages.some((m) => m.includes("Claim the reward")), "no 'go and claim it' message");
    assert.equal(hud(p), `1/${total}`);
    brk(p, 204, "minecraft:oak_log");
    quests.sweepNow();
    assert.equal(getMoney(p), m0 + 1000, "paid once");

    // a stat quest is seen by the sweep: Miner, 5 gen blocks for $100
    addStat(p, "mined", 5);
    quests.sweepNow();
    assert.equal(getMoney(p), m0 + 1100);
    assert.equal(hud(p), `2/${total}`);
    quests.sweepNow();
    assert.equal(getMoney(p), m0 + 1100, "the sweep pays it once");

    // finished while auto-claim was off, then switched on: the next sweep pays it
    defs.saveQuestSettings({ autoClaim: false });
    kill(p, "minecraft:zombie");
    kill(p, "minecraft:zombie");
    assert.equal(getMoney(p), m0 + 1100, "off: waits in /quests");
    assert.ok(p.messages.some((m) => m.includes("Quest complete: §fZombies") && m.includes("Claim the reward")));
    defs.saveQuestSettings({ autoClaim: true });
    quests.sweepNow();
    assert.equal(getMoney(p), m0 + 1200, "on again: the sweep claimed it");
    assert.deepEqual(progress.claimAll(p), [], "nothing left waiting");

    // on the board: a "{?}Quests" line shows the counter and hides while quests are off
    const { renderBoard } = await import("../../BP/scripts/hud/render.js");
    const line = ["{?}§6Quests: §f{quests}"];
    assert.deepEqual(renderBoard(p, line, [p]), [`§6Quests: §f3/${total}`]);
    defs.saveQuestSettings({ enabled: false });
    assert.deepEqual(renderBoard(p, line, [p]), [], "hidden while quests are off");
    defs.saveQuestSettings({ enabled: true, autoClaim: false, achievements: achOn });
    assert.deepEqual(__harness.getExceptions(), []);
});

// Last: it reloads the scripts, so every module imported above is dead afterwards.
test("quest progress survives a relog and a simulated restart", async () => {
    const d = __harness.addPlayer({ name: "Durable" });
    quests.sweepNow();
    brk(d, 101, "minecraft:oak_log");
    brk(d, 102, "minecraft:oak_log");
    addStat(d, "mined", 3);
    assert.equal(rowsOf(d)[ids.break].progress, 2);

    __harness.fireBefore("playerLeave", { player: d });
    __harness.removePlayer(d);
    __harness.rejoinPlayer(d);
    assert.equal(rowsOf(d)[ids.break].progress, 2, "a relog keeps event progress");

    brk(d, 103, "minecraft:birch_log"); // 3/3, then the server stops before the next sweep
    __harness.fireShutdown();
    __harness.reloadScripts();
    const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=2");
    const stats2 = await import("../../BP/scripts/core/stats.js?sgreload=2");
    await import("../../BP/scripts/quests/index.js?sgreload=2");
    const clock2 = await import("../../BP/scripts/quests/clock.js?sgreload=2");
    const progress2 = await import("../../BP/scripts/quests/progress.js?sgreload=2");
    clock2.setClock(() => T);
    __harness.fireWorldLoad();
    stats2.initStats();
    modules2.getModule("quests").init();

    const rows = Object.fromEntries(progress2.questList(d, "daily").map((x) => [x.def.id, x]));
    assert.equal(rows[ids.break]?.progress, 3, "event progress written at shutdown");
    assert.equal(rows[ids.mine]?.progress, 3, "stat progress (baseline + the stat) survived too");
    const m = getMoney(d);
    assert.equal(progress2.claimQuest(d, "daily", ids.break).ok, true);
    assert.equal(getMoney(d), m + 1000);
    assert.deepEqual(__harness.getExceptions(), []);
});

await run();

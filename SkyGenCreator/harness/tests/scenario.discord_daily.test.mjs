// scenario.discord_daily - the free daily crate key for players whose account is linked to Discord
// (discord/daily.js): idles with no crates, once per (server-local) day on join or while online, the
// next day again (midnight, while online), not when unlinked, relinking another Discord account the
// same day cannot claim twice, a full inventory (kept drop), the settings (on/off, crate, 1-10 keys),
// the Link Discord screen's mention and the reset part. Run from ROOT:
//   node harness/runall.mjs scenario.discord_daily
// NOT covered: what a real client shows.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, command, hello, join, leave, rejoin, said } = L;
const S = "../../BP/scripts/";
const { openAdminPanel } = await import(`${S}menus.js`);
const { createCrate } = await import(`${S}crates/store.js`);
const { keyCrateOf } = await import(`${S}crates/keys.js`);
const { KEEP_TAG } = await import(`${S}world/vanish_items.js`);
const { resetPlayer } = await import(`${S}core/reset.js`);
const { openLinkScreen } = await import(`${S}discord/menu_player.js`);
const { ADMIN_BUTTONS, openDiscordAdmin } = await import(`${S}discord/menu_admin.js`);
const { dset, setDset } = await import(`${S}discord/config.js`);
const links = await import(`${S}discord/links.js`);
const daily = await import(`${S}discord/daily.js`);

const DAY = 86400000;
const admin = join("Boss", { op: true });
const amy = join("Amy");
H.runTicks(80);
hello();

/** The link pack says this player is linked (what the bot answers after /link CODE). */
let tagN = 0;
function link(p, tag = `disc_${++tagN}`) {
    const id = command("link.result", { code: "ABC123", playerId: p.id, ok: true, discordTag: tag });
    assert.equal(L.resultOf(id).status, "done");
}

/** Keys of a crate in the inventory. */
function keys(p, crateId) {
    const c = p.getComponent("minecraft:inventory").container;
    let n = 0;
    for (let i = 0; i < c.size; i++) {
        const s = c.getItem(i);
        if (s && keyCrateOf(s) === crateId) n += s.amount;
    }
    return n;
}

/** Let the sweep run (every 100 ticks). */
const sweep = () => H.runTicks(101);
const rewardLines = (p) => p.messages.filter((m) => m.includes("Daily Discord reward")).length;

/** Move the clock to `hh:mm` local time of the next day (or today when still ahead). */
function goTo(hh, mm, nextDay = true) {
    const d = new Date(L.clockNow());
    const target = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (nextDay ? 1 : 0), hh, mm, 0).getTime();
    assert.ok(target > L.clockNow());
    L.tick(target - L.clockNow());
    hello(); // the link pack is still there
}

// -------------------------------------------------------------------------------------------
test("no crates: the feature idles (nothing given, no error) and the admin screens say so", async () => {
    goTo(12, 0);
    link(amy);
    sweep();
    assert.equal(rewardLines(amy), 0);
    assert.equal(daily.claimDaily(amy).why, "no crate");
    assert.match(daily.dailyStatusLine(), /idle.*there are no crates yet/);
    let seen = ui.discover(admin);
    openDiscordAdmin(admin, undefined);
    let form = await seen;
    assert.ok(form.body.includes("Daily key for linked players: §eidle§7 - there are no crates yet"), form.body);
    seen = ui.discover(amy);
    openLinkScreen(amy, undefined);
    form = await seen;
    assert.ok(!form.body.includes("daily crate key"), "no promise of a key that cannot be given");
    await L.settle();
    ui.clear();
    L.noExceptions();
});

let vote;
let dailyCrate;

test("the automatic crate: one named 'daily', else the first", () => {
    vote = createCrate("Vote");
    assert.equal(daily.dailyCrate().id, vote.id, "only one crate: that one");
    dailyCrate = createCrate("§bDaily Rewards");
    assert.equal(daily.dailyCrate().id, dailyCrate.id);
    assert.match(daily.dailyStatusLine(), /on.*1x Daily Rewards Key/);
});

test("a linked player gets ONE key a day while online (the sweep), with the chat line; never twice that day", () => {
    sweep();
    assert.equal(keys(amy, dailyCrate.id), 1);
    assert.ok(said(amy, "Daily Discord reward: §f1x Daily Rewards Key§7 - thanks for linking!"), L.last(amy));
    sweep();
    sweep();
    leave(amy);
    rejoin(amy);
    H.runTicks(200);
    assert.equal(keys(amy, dailyCrate.id), 1, "a rejoin the same day gives nothing");
    assert.equal(rewardLines(amy), 1);
    assert.equal(daily.lastDaily(amy), daily.today());
});

test("the next day: at midnight to anyone online, and on join for someone who was away", () => {
    const ben = join("Ben");
    H.runTicks(80);
    link(ben);
    sweep();
    assert.equal(keys(ben, dailyCrate.id), 1, "linked today: today's key");
    leave(ben);
    goTo(0, 0); // midnight
    sweep();
    assert.equal(keys(amy, dailyCrate.id), 2, "midnight, online: the new day's key");
    rejoin(ben);
    H.runTicks(70);
    assert.equal(keys(ben, dailyCrate.id), 2, "the join (after its own messages) gives the new day's key");
    sweep();
    assert.equal(keys(ben, dailyCrate.id), 2);
});

test("unlinked: nothing; relinking another Discord account the same day cannot claim twice", () => {
    goTo(9, 0);
    links.removeLink(amy.id, "Amy");
    sweep();
    assert.equal(keys(amy, dailyCrate.id), 2, "not linked today: no key");
    assert.equal(daily.claimDaily(amy).why, "unlinked");
    link(amy, "other_account");
    sweep();
    assert.equal(keys(amy, dailyCrate.id), 3, "linked again: today's key");
    links.removeLink(amy.id, "Amy");
    link(amy, "third_account");
    sweep();
    assert.equal(keys(amy, dailyCrate.id), 3, "another Discord account the same day: still once");
});

test("a full inventory: the keys drop at the player's feet, kept, and they are told", async () => {
    const p = join("Packed");
    H.runTicks(80);
    await L.fillInventory(p);
    link(p);
    sweep();
    const drops = H.dimension().getEntities({ type: "minecraft:item" }).filter((e) => keyCrateOf(e.getComponent("minecraft:item")?.itemStack) === dailyCrate.id);
    assert.equal(drops.length, 1);
    assert.ok(drops[0].hasTag(KEEP_TAG), "kept: it never vanishes");
    assert.ok(said(p, "1 key didn't fit and dropped at your feet"), p.messages.join("\n"));
});

test("settings: off stops it; another crate and 3 keys a day; old forms leave the daily settings alone", async () => {
    const base = ["§lServer & Setup§r\n§8settings, tools, wizard", "Discord Link\n§8bot, packages, links", ADMIN_BUTTONS.settings];
    const open = async (values) => {
        for (const b of base) ui.pick(admin, b);
        ui.respond(admin, { formValues: values });
        ui.respond(admin, { canceled: true }); // the Discord Link screen again
        await openAdminPanel(admin);
        await L.settle();
        L.answered();
    };
    const s = dset();
    const keep = [s.chatToDiscord, s.chatToGame, s.joinLeave, s.banLog, s.console, s.deliveryMsg];
    await open([...keep, false, 0, 1]); // off
    assert.equal(dset().dailyKey, false);
    assert.match(daily.dailyStatusLine(), /off/);
    goTo(10, 0);
    sweep();
    assert.equal(keys(amy, dailyCrate.id), 3, "switched off: no key today");

    await open([...keep, true, 1, 3]); // on, crate 1 = Vote (0 is Automatic), 3 keys
    assert.deepEqual([dset().dailyKey, dset().dailyCrate, dset().dailyKeys], [true, vote.id, 3]);
    sweep();
    assert.equal(keys(amy, vote.id), 3);
    assert.ok(said(amy, "Daily Discord reward: §f3x Vote Key§7"), L.last(amy));

    await open(keep); // an older form without the daily fields
    assert.deepEqual([dset().dailyKey, dset().dailyCrate, dset().dailyKeys], [true, vote.id, 3]);
    setDset("dailyCrate", "");
    setDset("dailyKeys", 1);
});

test("the Link Discord screen mentions the daily key, linked or not", async () => {
    const carl = join("Carl");
    H.runTicks(80);
    let seen = ui.discover(carl);
    openLinkScreen(carl, undefined);
    let form = await seen;
    assert.ok(form.body.includes("Link to get a free daily crate key!"), form.body);
    seen = ui.discover(amy);
    openLinkScreen(amy, undefined);
    form = await seen;
    assert.ok(form.body.includes("You get a free daily crate key"), form.body);
    setDset("dailyKey", false);
    seen = ui.discover(carl);
    openLinkScreen(carl, undefined);
    form = await seen;
    assert.ok(!form.body.includes("daily crate key"), "not offered while it is off");
    setDset("dailyKey", true);
    await L.settle();
    ui.clear();
});

test("the reset part forgets today's claim (the player gets today's key again)", () => {
    goTo(11, 0);
    sweep();
    const before = keys(amy, dailyCrate.id);
    assert.equal(daily.lastDaily(amy), daily.today());
    const out = resetPlayer({ id: amy.id, name: amy.name, player: amy }, ["discord_daily"]);
    assert.deepEqual(out.failed ?? [], []);
    assert.equal(daily.lastDaily(amy), "");
    sweep();
    assert.equal(keys(amy, dailyCrate.id), before + 1);
    L.noExceptions();
});

await run();

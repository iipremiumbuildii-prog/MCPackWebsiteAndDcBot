// Scenario tests for "Play it once for new players when they join": the toggle in the New cutscene
// form and on each cutscene's own screen (the one sneak + use with the Camera Wand opens), and the
// first-join-only rule behind it (cinema/data.js firstJoin*, cinema/play.js). Run (from ROOT):
//   node --import ./harness/register.mjs harness/tests/scenario.cinemajoin.test.mjs
//
// Covered: the toggle's default (on with no join cutscene, off once one is set), on / off, replacing
// an existing join cutscene (first-join or every-join) and saying so, the cutscene screen's button
// and its 24-character budget, first join only = one showing per player (relogs, a player who
// joined before, leaving during the delay or mid-cutscene, the 3-try cap, skip / stop count as
// seen, a join cutscene with no points), forms waiting for a re-owed showing, and a restart.
// NOT covered (cannot be, offline): how the toggle looks on a real screen.
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { ButtonState, InputButton, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
const { initStats } = await import("../../BP/scripts/core/stats.js");
await import("../../BP/scripts/hud/index.js");
await import("../../BP/scripts/cinema/index.js");
const data = await import("../../BP/scripts/cinema/data.js");
const play = await import("../../BP/scripts/cinema/play.js");
const editor = await import("../../BP/scripts/cinema/editor.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
initStats();
getModule("hud").init();
getModule("cinema").init();

const OW = "minecraft:overworld";
const admin = __harness.addPlayer({ name: "IntroAdmin", op: true, location: { x: 100, y: 70, z: 100 } });
const DELAY = 90; // ticks: the 4.5 s join delay set in the first test
const SHOW = 120; // ticks: more than a whole two-point showing, fades included

// --- helpers --------------------------------------------------------------------------------
const visible = (t) => String(t ?? "").replace(/§./g, "");
async function flush() {
    for (let i = 0; i < 60; i++) await Promise.resolve();
}
function begin() {
    __uiHarness.clear();
    __harness.clearExceptions();
}
async function drive(opener) {
    await opener();
    await flush();
    const ex = __harness.getExceptions();
    assert.deepEqual(ex, [], `a cinema flow threw: ${ex[0]?.stack ?? ex[0]}`);
    assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
}
const lastMessage = () => visible(admin.messages.at(-1));
const firstMark = (p) => {
    const raw = p.getDynamicProperty("sg:cine.first");
    return raw === undefined ? undefined : JSON.parse(raw);
};

// The exact text of the button on the FIRST form `opener` shows whose visible text matches `re`
// (the form is looked at, not answered).
async function buttonLike(opener, re) {
    begin();
    const seen = __uiHarness.discover(admin);
    await opener();
    const form = await seen;
    await flush();
    const b = form.buttons.map((x) => x.text).find((t) => re.test(visible(t)));
    assert.ok(b, `no button like ${re} on ${JSON.stringify(form.title)}: ${form.buttons.map((x) => visible(x.text)).join(" | ")}`);
    return b;
}
const openList = () => editor.openCinema(admin, undefined);

// Opens `opener`, answers its first form with `answers[0]`, and returns the declaration of the form
// shown right after it (looked at and closed); `answers[1..]` answer whatever comes after that.
async function formAfter(opener, answers) {
    begin();
    for (const a of answers) __uiHarness.respond(admin, a);
    const opening = opener(); // shows (and answers) its first form before returning
    const seen = __uiHarness.discover(admin);
    await opening;
    await flush();
    return seen;
}

async function newSceneForm() {
    const newBtn = await buttonLike(openList, /New cutscene/);
    // pick New cutscene, [spied: the New cutscene form], then the list again - closed
    return formAfter(openList, [{ text: newBtn }, { canceled: true }]);
}

async function createViaForm(name, toggle) {
    const newBtn = await buttonLike(openList, /New cutscene/);
    begin();
    __uiHarness.pick(admin, newBtn);
    __uiHarness.respond(admin, { formValues: [name, toggle] });
    __uiHarness.respond(admin, { canceled: true }); // the new cutscene's own screen
    await drive(openList);
    const s = data.findScene(name);
    assert.ok(s, `${name} was created`);
    return s;
}

async function sceneButtons(scene) {
    begin();
    const seen = __uiHarness.discover(admin);
    await editor.openScene(admin, scene, undefined);
    return (await seen).buttons.map((b) => b.text);
}

async function newPlayersForm(scene) {
    return formAfter(() => editor.openScene(admin, scene, undefined), [{ text: editor.newPlayersButton(scene) }, { canceled: true }]);
}

async function setNewPlayers(scene, on) {
    begin();
    __uiHarness.pick(admin, editor.newPlayersButton(scene));
    __uiHarness.respond(admin, { formValues: [on] });
    __uiHarness.respond(admin, { canceled: true }); // back on the cutscene's screen
    await drive(() => editor.openScene(admin, scene, undefined));
}

function givePoints(scene) {
    scene.points = [
        { pos: { x: 0, y: 80, z: 0 }, rot: { x: 10, y: 0 }, travel: 0 },
        { pos: { x: 10, y: 80, z: 0 }, rot: { x: 0, y: 90 }, travel: 1 },
    ].map(data.normPoint);
    data.save();
}

// Real order: the before-event (stats are saved) while the player is valid, then gone, then the after-event.
function leave(p) {
    __harness.fireBefore("playerLeave", { player: p });
    __harness.removePlayer(p);
    __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
}
function join(p) {
    if (!p.isValid) __harness.rejoinPlayer(p);
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
}
function newPlayer(name) {
    return __harness.addPlayer({ name, op: false, location: { x: 0, y: 70, z: 0 } });
}
// Joins, waits out the delay, and says whether the join cutscene started.
function joinAndWait(p) {
    join(p);
    __harness.runTicks(DELAY + 5);
    return play.isWatching(p);
}

let intro;
let shop;
let freshPlayer;

// --- the toggle in New cutscene -------------------------------------------------------------

test("New cutscene: the toggle is ON while no join cutscene is set; on = first-join cutscene, delay kept", async () => {
    data.setJoinConfig({ id: 0, mode: "off", delay: 4.5 });
    const form = await newSceneForm();
    assert.equal(form.title, "New cutscene");
    const toggle = form.fields[1];
    assert.equal(toggle?.kind, "toggle", "the second field is the toggle");
    assert.equal(toggle.defaultValue, true, "on by default: no join cutscene yet");
    assert.match(visible(toggle.label), /^Play it once for new players when they join$/);

    intro = await createViaForm("Island Intro", true);
    assert.deepEqual(data.joinConfig(), { id: intro.id, mode: "first", delay: 4.5 }, "first join only, the delay kept");
    const msg = lastMessage();
    assert.match(msg, /Created Island Intro in the Overworld/);
    assert.match(msg, /New players see Island Intro once, 4\.5s after they first join\./);
    assert.match(msg, /Record its points soon/, "it has no points yet, and the admin is told what that means");
    assert.doesNotMatch(msg, /replaces/);
    assert.equal(visible(editor.newPlayersButton(intro)), "New players see it: on");
    assert.match(editor.sceneRow(intro, admin), /plays on join/);
    assert.equal(editor.joinSummary(), "Island Intro - first join only, after 4.5s");
});

test("New cutscene: the toggle is OFF once a join cutscene is set (its label names it); off changes nothing", async () => {
    const form = await newSceneForm();
    const toggle = form.fields[1];
    assert.equal(toggle.defaultValue, false, "off by default: tapping through never replaces the intro");
    assert.match(visible(toggle.label), /Now Island Intro plays on join - turning this on replaces it\./);

    shop = await createViaForm("Shop Tour", false);
    assert.deepEqual(data.joinConfig(), { id: intro.id, mode: "first", delay: 4.5 }, "untouched");
    assert.doesNotMatch(lastMessage(), /New players/);
    assert.equal(visible(editor.newPlayersButton(shop)), "New players see it: off");
});

test("New cutscene: on while another is set replaces it (first-join or every-join) and the message says so", async () => {
    const better = await createViaForm("Better Intro", true);
    assert.deepEqual(data.joinConfig(), { id: better.id, mode: "first", delay: 4.5 });
    assert.match(lastMessage(), /It replaces Island Intro as the join cutscene\./);
    assert.equal(visible(editor.newPlayersButton(intro)), "New players see it: off", "the old one is off now");

    data.setJoinConfig({ id: shop.id, mode: "every", delay: 4.5 });
    const fin = await createViaForm("Final Intro", true);
    assert.deepEqual(data.joinConfig(), { id: fin.id, mode: "first", delay: 4.5 }, "every join -> this one, first join only");
    assert.match(lastMessage(), /It replaces Shop Tour as the join cutscene\./);
});

// --- the toggle on the cutscene's own screen (sneak + use with the wand) ----------------------

test("the cutscene's screen: the button shows the state, fits 24 characters, and toggles it", async () => {
    const buttons = await sceneButtons(shop);
    assert.ok(buttons.includes(editor.newPlayersButton(shop)), "the button is on the screen");
    begin();
    const seenList = __uiHarness.discover(admin);
    await openList();
    const rows = (await seenList).buttons.map((b) => b.text);
    assert.ok(rows.some((r) => /plays on join/.test(visible(r))), "the list marks the join cutscene");
    for (const b of [...buttons, ...rows]) {
        for (const line of visible(b).split("\n")) assert.ok(line.length <= 24, `button line over 24 characters: "${line}"`);
    }

    const form = await newPlayersForm(shop);
    assert.equal(form.title, "New players");
    assert.equal(form.fields[0].kind, "toggle");
    assert.equal(form.fields[0].defaultValue, false);
    assert.match(visible(form.fields[0].label), /Now Final Intro plays on join - turning this on replaces it\./);

    await setNewPlayers(shop, true);
    assert.deepEqual(data.joinConfig(), { id: shop.id, mode: "first", delay: 4.5 });
    assert.match(lastMessage(), /New players see Shop Tour once, 4\.5s after they first join\. It replaces Final Intro as the join cutscene\./);
    assert.equal(visible(editor.newPlayersButton(shop)), "New players see it: on");

    await setNewPlayers(shop, false);
    assert.deepEqual(data.joinConfig(), { id: 0, mode: "off", delay: 4.5 }, "off, the delay kept for next time");
    assert.match(lastMessage(), /Shop Tour no longer plays for new players - no cutscene plays on join now\./);

    data.setJoinConfig({ id: shop.id, mode: "every", delay: 4.5 });
    assert.equal(editor.newPlayersButton(shop), "Plays on every join");
    const every = await newPlayersForm(shop);
    assert.equal(every.fields[0].defaultValue, false);
    assert.match(visible(every.fields[0].label), /It plays on every join now - turn this on for new players only\./);
    await setNewPlayers(shop, true);
    assert.deepEqual(data.joinConfig(), { id: shop.id, mode: "first", delay: 4.5 });
    assert.doesNotMatch(lastMessage(), /replaces/, "same cutscene, only the mode changed");
});

test("sneak + use with the Camera Wand opens that screen, with the button on it", async () => {
    const inv = admin.getComponent("minecraft:inventory").container;
    inv.setItem(0, new ItemStack("sg:camera_wand", 1));
    admin.selectedSlotIndex = 0;
    data.setCurrentScene(admin, shop);
    begin();
    let form;
    __uiHarness.discover(admin).then((f) => (form = f));
    admin.isSneaking = true;
    __harness.fireBefore("itemUse", { source: admin, itemStack: inv.getItem(0) });
    __harness.runTicks(10);
    admin.isSneaking = false;
    await flush();
    assert.equal(form?.title, "Shop Tour");
    assert.ok(form.buttons.some((b) => visible(b.text) === "New players see it: on"));
});

// --- first join only = once per player --------------------------------------------------------

test("first join only: a new player sees it once after the delay; relogs never again; a player who joined before never", () => {
    givePoints(shop);
    const fresh = (freshPlayer = newPlayer("Fresh"));
    join(fresh);
    __harness.runTicks(DELAY - 1);
    assert.equal(play.isWatching(fresh), false, "not before the delay");
    __harness.runTicks(1);
    assert.equal(play.isWatching(fresh), true, "4.5 s after joining");
    __harness.runTicks(SHOW);
    assert.equal(play.isWatching(fresh), false, "finished");
    assert.deepEqual(firstMark(fresh), { done: true }, "marked as seen, on the player");
    for (let i = 0; i < 2; i++) {
        leave(fresh);
        assert.equal(joinAndWait(fresh), false, `relog ${i + 1}: nothing`);
    }

    // Joined while no join cutscene was on, so not a new player any more when it is switched on.
    data.setJoinConfig({ id: shop.id, mode: "off", delay: 4.5 });
    const old = newPlayer("Oldtimer");
    join(old);
    __harness.runTicks(5);
    leave(old);
    data.setFirstJoinScene(shop);
    assert.equal(joinAndWait(old), false, "joined before: never");
    assert.equal(firstMark(old), undefined, "and never marked");
    let ran = 0;
    play.afterJoinCutscene(old, () => ran++);
    assert.equal(ran, 1, "a first-join form does not wait for them");
});

test("left during the delay, or mid-cutscene, on the first join: it plays at the next join (forms wait); then never again", async () => {
    const blinker = newPlayer("Blinker");
    join(blinker);
    __harness.runTicks(5);
    leave(blinker);
    assert.deepEqual(firstMark(blinker), { tries: 0 }, "owed: marked as soon as they joined");
    assert.equal(joinAndWait(blinker), true, "next join: it plays");
    __harness.runTicks(SHOW);
    assert.deepEqual(firstMark(blinker), { done: true });
    leave(blinker);
    assert.equal(joinAndWait(blinker), false, "then never again");

    const quitter = newPlayer("Quitter");
    assert.equal(joinAndWait(quitter), true);
    __harness.runTicks(10);
    leave(quitter);
    assert.deepEqual(firstMark(quitter), { tries: 1 }, "cut short by leaving: still owed");
    let ran = 0;
    join(quitter);
    play.afterJoinCutscene(quitter, () => ran++);
    __harness.runTicks(DELAY + 5);
    assert.equal(play.isWatching(quitter), true, "second join: played again from the start");
    assert.equal(ran, 0, "a first-join form waits for it");
    __harness.runTicks(SHOW + 20);
    assert.equal(play.isWatching(quitter), false);
    assert.equal(ran, 1, "and opens once it is over");
    assert.deepEqual(firstMark(quitter), { done: true });
    leave(quitter);
    assert.equal(joinAndWait(quitter), false, "third join: nothing");
});

test("a showing cut short every time gives up after 3 tries, so a crashing game is never stuck with it", () => {
    const crasher = newPlayer("Crasher");
    for (let i = 1; i <= 3; i++) {
        assert.equal(joinAndWait(crasher), true, `try ${i}`);
        leave(crasher);
    }
    assert.deepEqual(firstMark(crasher), { done: true });
    assert.equal(joinAndWait(crasher), false, "fourth join: nothing");
});

test("skipping it, or an admin stopping it, counts as seen", () => {
    const skipper = newPlayer("Skipper");
    assert.equal(joinAndWait(skipper), true);
    __harness.runTicks(25); // past the skip grace period
    __harness.fireAfter("playerButtonInput", { player: skipper, button: InputButton.Jump, newButtonState: ButtonState.Pressed });
    __harness.runTicks(40);
    assert.equal(play.isWatching(skipper), false, "skipped");
    leave(skipper);
    assert.equal(joinAndWait(skipper), false, "never again");

    const stopped = newPlayer("Stopped");
    assert.equal(joinAndWait(stopped), true);
    assert.equal(play.stopCutscene(stopped), true);
    leave(stopped);
    assert.equal(joinAndWait(stopped), false, "never again");
});

test("a join cutscene with no points yet: the new player sees nothing, is not owed later, and the log says why", async () => {
    const empty = await createViaForm("Empty Intro", true);
    assert.match(lastMessage(), /Record its points soon - a new player who joins before it has any sees nothing\./);
    const w0 = __harness.getWarnings().length;
    const ghost = newPlayer("Ghost");
    assert.equal(joinAndWait(ghost), false);
    assert.ok(__harness.getWarnings().slice(w0).some((w) => /join cutscene not played for Ghost: .*no points yet/.test(w)), "logged");
    assert.deepEqual(firstMark(ghost), { done: true });
    givePoints(empty);
    leave(ghost);
    assert.equal(joinAndWait(ghost), false, "not a new player any more");
    data.setFirstJoinScene(shop);
});

test("nothing threw; the only cinema warnings are the no-points one and the relog restores", () => {
    assert.deepEqual(__harness.getExceptions(), []);
    const cinema = __harness.getWarnings().filter((w) => /cinema|cutscene/i.test(w));
    const expected = [/join cutscene not played for Ghost/, /(Quitter|Crasher) came back from an interrupted cutscene/];
    assert.deepEqual(cinema.filter((w) => !expected.some((re) => re.test(w))), []);
});

// LAST: tears the script engine down.
test("across a restart: seen stays seen, a showing cut short is still owed, a brand-new player gets it", async () => {
    const fresh = freshPlayer; // saw it to the end in the first-join test, online since
    assert.ok(fresh?.isValid, "Fresh is online");
    const midway = newPlayer("Midway");
    assert.equal(joinAndWait(midway), true);
    __harness.runTicks(10);
    leave(midway);
    leave(fresh);
    const before = { ...data.joinConfig() };

    __harness.fireShutdown();
    __harness.reloadScripts();
    const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=1");
    const stats2 = await import("../../BP/scripts/core/stats.js?sgreload=1");
    await import("../../BP/scripts/hud/index.js?sgreload=1");
    await import("../../BP/scripts/cinema/index.js?sgreload=1");
    const data2 = await import("../../BP/scripts/cinema/data.js?sgreload=1");
    const play2 = await import("../../BP/scripts/cinema/play.js?sgreload=1");
    __harness.fireWorldLoad();
    stats2.initStats();
    modules2.getModule("hud").init();
    modules2.getModule("cinema").init();

    assert.deepEqual(data2.joinConfig(), before, "the join setting survived");
    const waitAndSee = (p) => {
        join(p);
        __harness.runTicks(DELAY + 5);
        return play2.isWatching(p);
    };
    assert.equal(waitAndSee(fresh), false, "seen before the restart: nothing");
    assert.equal(waitAndSee(midway), true, "cut short before the restart: owed, plays now");
    __harness.runTicks(SHOW);
    assert.deepEqual(firstMark(midway), { done: true });
    assert.equal(waitAndSee(newPlayer("AfterRestart")), true, "a brand-new player still gets it");
    assert.deepEqual(__harness.getExceptions(), []);
});

await run();

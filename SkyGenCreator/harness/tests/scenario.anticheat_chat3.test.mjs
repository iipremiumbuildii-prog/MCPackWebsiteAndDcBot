// scenario.anticheat_chat3 - the CHAT checks, part 3: the honest cases the review found (a server
// freeze, money written with dots, a phone's period-for-space slip, greeting five friends, one
// invite to three friends, short reactions, split-screen guests) and the bypasses it found (steady
// spam under the 5 s window, disguised links, look-alike names, a kick that could hit the wrong
// player, /team chat around a mute, blocked lines reaching Discord). Parts 1 and 2:
// scenario.anticheat_chat / scenario.anticheat_chat2.
// Run from ROOT: node harness/runall.mjs scenario.anticheat_chat3
import { CustomCommandStatus } from "../mock/server.js";
import { addPlayer, advanceMs, alertsTo, assert, chat, chatChecksOn, flagsFor, fresh, H, kicks, M, plain, setCfg, setupAntiCheat, spawn, ticks, vl } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

const cmd = await import("../../BP/scripts/core/cmd.js");
let pings = 0;
cmd.command({ name: "acping3", description: "test: anyone" }, () => void pings++);

H.enableBetaChatSend();
await setupAntiCheat({ also: ["social", "staff"] });
const C = await import("../../BP/scripts/anticheat/chat.js");
const R = await import("../../BP/scripts/anticheat/chat_rules.js");
const teams = await import("../../BP/scripts/social/teams.js");

const OK = CustomCommandStatus.Success;
const FAIL = CustomCommandStatus.Failure;
const ch = String.fromCharCode;

/** Real time passing: the server keeps ticking (20 a second). */
const wait = (ms) => ticks(Math.ceil(ms / 50));

/** A server freeze: the wall clock runs on, no tick runs. */
const freeze = (ms) => advanceMs(ms);

// Every test starts with no counters, no mute and no freeze grace left over from the last one. The
// other groups are off: these tests tick for minutes with players standing in an empty mock world,
// which Fly / Hover would rightly report. The chat checks ship OFF: clean() turns them on (as an
// admin would) for the behaviour tests; cleanDefaults() keeps the shipped settings.
function cleanDefaults() {
    fresh();
    C.resetChatState();
    for (const group of ["combat", "movement", "blocks", "items"]) {
        for (const c of M.core.listChecks(group)) setCfg(c.id, { on: false });
    }
}
function clean() {
    cleanDefaults();
    chatChecksOn();
}

function say(p, text, targets) {
    H.clearWorldMessages();
    const before = p.messages.length;
    const ev = H.chat(p, text, targets);
    ticks(1);
    return { ev, sent: H.worldMessages().map(plain)[0], notes: p.messages.slice(before).map(plain) };
}

const sentAs = (r, text) => assert.ok(r.sent?.endsWith(`: ${text}`), `expected "...: ${text}", got ${r.sent}`);

// --- a server freeze --------------------------------------------------------------------------------

test("freeze: 7 lines typed during a 20 s freeze arrive together - none dropped, no mute, no VL", () => {
    clean();
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("Lagged");
    wait(1_000);
    freeze(20_000); // the player types through the freeze; the game handles every line on the next tick
    const lines = ["is the server frozen", "hello?", "anyone else lagging", "cant move", "server??", "still stuck", "ok it is back"];
    H.clearWorldMessages();
    for (const text of lines) chat(p, text);
    ticks(1);
    assert.equal(H.worldMessages().length, 7, "all seven lines went out");
    assert.equal(vl(p, "chat.spam"), 0);
    assert.equal(C.muteLeft(p), 0);
    wait(10_000);
    sentAs(say(p, "thanks it works now"), "thanks it works now");
    assert.deepEqual(alertsTo(mod), []);
});

test("freeze: stuck players hammering a command through it are not refused; spam right after the grace still is", () => {
    clean();
    const p = addPlayer("Stuck");
    wait(1_000);
    freeze(15_000);
    pings = 0;
    for (let i = 0; i < 12; i++) assert.equal(H.runCommand(p, "acping3").status, OK, `command ${i + 1}`);
    ticks(1);
    assert.equal(pings, 12);
    assert.equal(vl(p, "chat.commands"), 0);
    wait(6_000); // the grace is over
    for (let i = 0; i < 8; i++) assert.equal(H.runCommand(p, "acping3").status, OK);
    assert.equal(H.runCommand(p, "acping3").status, FAIL, "real command spam is still refused");
    const q = addPlayer("Spammer");
    for (let i = 1; i <= 6; i++) say(q, `line number ${i} here`);
    assert.equal(say(q, "line number 7 here").sent, undefined, "real chat spam is still caught");
    assert.equal(vl(q, "chat.spam"), 2);
});

test("freeze: a slow server (one tick a second) is not a freeze - spam is still caught", () => {
    clean();
    const p = addPlayer("Slow");
    wait(1_000);
    H.clearWorldMessages();
    let n = 0;
    for (let s = 0; s < 4; s++) {
        advanceMs(950); // 1 TPS: the next tick comes a second after the last one
        for (let k = 0; k < 2 && n < 7; k++) chat(p, `slow server line ${++n}`); // two lines a second
        ticks(1);
    }
    assert.equal(H.worldMessages().length, 6, "7 lines inside 4 s of a slow server: the 7th is dropped");
    assert.equal(vl(p, "chat.spam"), 2);
});

// --- steady spam --------------------------------------------------------------------------------------

test("steady spam: one new line every 0.9 s is caught by the per-minute limit; one every 2.5 s never is", () => {
    clean();
    const bot = addPlayer("Bot");
    let first = 0;
    for (let i = 1; i <= 40 && !first; i++) {
        if (!say(bot, `buy cheap ranks offer ${i}`).sent) first = i;
        wait(850);
    }
    assert.equal(first, 31, "the 31st line inside a minute is the first one dropped");
    assert.equal(vl(bot, "chat.spam"), 2);
    assert.ok(C.muteLeft(bot) > 0, "the same mute as a burst");
    const talker = addPlayer("Talker");
    for (let i = 1; i <= 50; i++) {
        sentAs(say(talker, `chatting away line ${i}`), `chatting away line ${i}`);
        wait(2_450);
    }
    assert.equal(vl(talker, "chat.spam"), 0);
    setCfg("chat.spam", { perMinute: 0 });
    const free = addPlayer("Free");
    for (let i = 1; i <= 40; i++) {
        assert.ok(say(free, `per minute off ${i}`).sent, `line ${i}`);
        wait(850);
    }
    assert.equal(vl(free, "chat.spam"), 0, "per minute 0 = off");
});

// --- links: honest text -------------------------------------------------------------------------------

test("links: money written with dots and version numbers are not IP addresses", () => {
    clean();
    for (const text of ["vendo gerador por 1.000.000.000", "tenho 1.200.000.000 agora", "100.000.000.000 money lol", "update v1.26.52.1 is out", "client 1.21.50.07"]) {
        const p = addPlayer("Money");
        sentAs(say(p, text), text);
        assert.equal(vl(p, "chat.links"), 0, text);
    }
    for (const [text, ip] of [["best server 123.45.67.89:19132", "123.45.67.89"], ["ip 1.2.3.4", "1.2.3.4"]]) {
        const p = addPlayer("Ads");
        assert.equal(say(p, text).sent, undefined, text);
        assert.equal(flagsFor("chat.links", p)[0]?.d, ip, text);
    }
});

test("links: a dot typed for a space, or the word 'dot', does not turn words into a link", () => {
    clean();
    const honest = [
        "anyone.online?",
        "this is so.fun",
        "have.fun guys",
        "on.top of the hill",
        "no.one is here",
        "mini.games are cool",
        "you are a.pro",
        "done.Games tomorrow",
        "gracias.de nada",
        "hola.es mi casa",
        "oi.eu sou novo",
        "ciao.io sono qui",
        "look at the red dot top right",
        "tell.me more",
        "come with.us",
    ];
    for (const text of honest) {
        const p = addPlayer("Mobile");
        sentAs(say(p, text), text);
        assert.equal(vl(p, "chat.links"), 0, text);
    }
});

test("links: real addresses on word endings, ports, paths and 3-part hosts are still caught", () => {
    clean();
    const cases = [
        ["join play.cool.games", "play.cool.games"],
        ["vote at cool.games/vote", "cool.games"],
        ["hop on epic.fun:19132", "epic.fun"],
        ["https://my.fun", "https://my.fun"],
        ["www.mine.shop", "www.mine.shop"],
        ["play.server.us:19132", "play.server.us"],
        ["mc.example.me", "mc.example.me"],
        ["coolserver dot net", "coolserver.net"],
        ["hypixel.net", "hypixel.net"],
    ];
    for (const [text, host] of cases) {
        const p = addPlayer("Ad");
        assert.equal(say(p, text).sent, undefined, text);
        assert.equal(flagsFor("chat.links", p)[0]?.d, host, text);
    }
});

test("links: disguises - a space before the dot, full-width text, the ideographic dot, a zero-width space", () => {
    clean();
    const cases = [
        "hypixel .net",
        "hypixel . net",
        "ｈｙｐｉｘｅｌ．ｎｅｔ",
        "hypixel。net",
        "hypixel​.net",
        "hypi­xel.net",
    ];
    for (const text of cases) {
        const p = addPlayer("Sneaky");
        assert.equal(say(p, text).sent, undefined, JSON.stringify(text));
        assert.equal(flagsFor("chat.links", p)[0]?.d, "hypixel.net", JSON.stringify(text));
    }
    for (const text of ["wait . . . what", "ok .so what", "3 .5 coins"]) {
        const p = addPlayer("Plain");
        sentAs(say(p, text), text);
    }
});

// --- mentions, repeats ------------------------------------------------------------------------------

test("mentions: greeting five friends goes out; nine names in one line do not", () => {
    clean();
    const names = ["Mike", "Sam", "Alex", "Chris", "Jordan", "Kim", "Lee", "Max", "Ray"];
    for (const n of names) addPlayer(n, { exact: true });
    const p = addPlayer("Friendly");
    sentAs(say(p, "hey Mike, Sam, Alex, Chris and Jordan!"), "hey Mike, Sam, Alex, Chris and Jordan!");
    sentAs(say(p, "gg Mike Sam Alex Chris Jordan Kim Lee Max"), "gg Mike Sam Alex Chris Jordan Kim Lee Max");
    assert.equal(vl(p, "chat.mentions"), 0);
    assert.equal(say(p, `@${names.join(" @")} come here`).sent, undefined);
    assert.equal(vl(p, "chat.mentions"), 1);
});

test("repeats: one private invite to three friends is not a repeat; three to the same friend is", () => {
    clean();
    const [a, b, c] = ["FriendA", "FriendB", "FriendC"].map((n) => addPlayer(n, { exact: true }));
    const p = addPlayer("Host");
    for (const q of [a, b, c]) {
        const r = say(p, "come to my plot for the party", [q]);
        assert.equal(r.ev.cancel, false, `to ${q.name}: delivered by the game`);
    }
    assert.equal(vl(p, "chat.repeat"), 0);
    say(p, "are you coming to the party", [a]);
    say(p, "are you coming to the party", [a]);
    assert.equal(say(p, "are you coming to the party", [a]).ev.cancel, true, "the same line to the same friend a third time");
    assert.equal(vl(p, "chat.repeat"), 1);
});

test("repeats: one-word reactions and short lines repeat freely; the setting counts letters as typed", () => {
    clean();
    const p = addPlayer("Reacts");
    for (const word of ["nice", "lmao", "haha", "wait", "help", "same", "hahahahaha", "noooooooo", "nice one"]) {
        for (let i = 0; i < 3; i++) sentAs(say(p, word), word);
        wait(6_000); // keep the spam rate out of it
    }
    assert.equal(vl(p, "chat.repeat"), 0);
    setCfg("chat.repeat", { minLength: 6 });
    const q = addPlayer("Typed");
    sentAs(say(q, "so good"), "so good");
    sentAs(say(q, "so good"), "so good");
    assert.equal(say(q, "so good").sent, undefined, "6 letters as typed (not 5 once 'oo' is squeezed)");
    assert.equal(R.repeatKey("ｓｐａｍ ｍｅ"), R.repeatKey("spam me"), "full-width letters read as plain ones");
});

// --- names --------------------------------------------------------------------------------------------

test("names: a split-screen guest is fine; blank look-alike characters and full-width copies are caught", () => {
    assert.equal(R.nameProblem("Jordan (1)", { maxLength: 20, strict: true }), "");
    assert.equal(R.nameProblem("Jordan (x)", { maxLength: 20, strict: true }), 'odd character "("');
    for (const code of [0x3164, 0x115f, 0x1160, 0xffa0, 0x034f, 0x2800, 0x00ad, 0x17b4, 0x180e]) {
        const name = `Ste${ch(code)}ve`;
        assert.equal(R.nameProblem(name, { strict: false }), "hidden characters", code.toString(16));
    }
    assert.equal(R.nameProblem(ch(0x3164).repeat(3), { strict: false }), "hidden characters", "a name of fillers only");
    assert.equal(R.nameProblem("Ｓｔｅｖｅ", { strict: false, others: ["Steve"] }), "same name as an online player");
});

test("names: block never kicks by a name that could hit someone else - quotes, a backslash, a copy of an online name", () => {
    clean();
    setCfg("chat.names", { action: "block" });
    const mod = addPlayer("Mod", { staff: true });
    addPlayer("Steve", { exact: true });
    for (const name of ['Steve"', "Steve\\", "steve"]) {
        const p = addPlayer(name, { exact: true });
        spawn(p, true);
        ticks(2);
        assert.equal(vl(p, "chat.names"), 1, JSON.stringify(name));
        H.removePlayer(p);
    }
    assert.deepEqual(kicks(), [], "nobody kicked");
    assert.ok(alertsTo(mod).some((a) => a.includes("not kicked")), alertsTo(mod).join(" | "));
    const odd = addPlayer("Sym$bol", { exact: true });
    spawn(odd, true);
    ticks(2);
    assert.equal(kicks().length, 1, "a name that can only be itself is still kicked");
});

// --- /team chat ---------------------------------------------------------------------------------------

test("/team chat: a muted player is refused; a link is refused and flagged; plain team chat works", () => {
    clean();
    const p = addPlayer("Teamer");
    const mate = addPlayer("Mate");
    const made = teams.createTeam(p, "Raiders", "RAD");
    assert.ok(made.ok, made.error);
    const hello = H.runCommand(p, 'team chat "hello team"');
    ticks(1);
    assert.equal(hello.status, OK);
    assert.ok(p.messages.some((m) => plain(m).includes("hello team")));
    const ad = H.runCommand(p, 'team chat "join play.coolserver.net"');
    assert.equal(ad.status, FAIL);
    assert.match(ad.message, /Links/);
    assert.equal(vl(p, "chat.links"), 1);
    for (let i = 1; i <= 7; i++) say(p, `spam line ${i} now`);
    assert.ok(C.muteLeft(p) > 0);
    const muted = H.runCommand(p, 'team chat "still here"');
    assert.equal(muted.status, FAIL);
    assert.match(muted.message, /muted/);
    ticks(1);
    assert.equal(p.messages.some((m) => plain(m).includes("still here")), false);
    assert.ok(mate.isValid);
});

// --- the verdict for other listeners (discord/relay.js) ---------------------------------------------

test("chatVerdict: what the guard decided for a line, handed out once, for 2 s", () => {
    clean();
    const p = addPlayer("Relay");
    H.chat(p, "join play.coolserver.net");
    H.chat(p, "STOP KILLING ME PLEASE");
    H.chat(p, "a normal line");
    assert.equal(C.chatVerdict(p, "join play.coolserver.net"), true, "dropped");
    assert.equal(C.chatVerdict(p, "STOP KILLING ME PLEASE"), "stop killing me please", "lowered");
    assert.equal(C.chatVerdict(p, "a normal line"), undefined, "untouched");
    assert.equal(C.chatVerdict(p, "join play.coolserver.net"), undefined, "handed out once");
    H.chat(p, "or play.another.net");
    wait(2_100);
    assert.equal(C.chatVerdict(p, "or play.another.net"), undefined, "too old");
    ticks(1);
});

test("defaults: /team chat with a link goes out and chatVerdict hands Discord every line untouched", () => {
    cleanDefaults();
    const p = addPlayer("Free");
    addPlayer("Mate");
    assert.ok(teams.createTeam(p, "Open", "OPN").ok);
    const ad = H.runCommand(p, 'team chat "join play.coolserver.net"');
    ticks(1);
    assert.equal(ad.status, OK, "links are allowed in team chat with the defaults");
    assert.ok(p.messages.some((m) => plain(m).includes("play.coolserver.net")));
    for (let i = 1; i <= 10; i++) sentAs(say(p, `spam line ${i} now`), `spam line ${i} now`);
    assert.equal(C.muteLeft(p), 0, "never muted");
    H.chat(p, "join play.coolserver.net");
    H.chat(p, "STOP KILLING ME PLEASE");
    assert.equal(C.chatVerdict(p, "join play.coolserver.net"), undefined, "not dropped");
    assert.equal(C.chatVerdict(p, "STOP KILLING ME PLEASE"), undefined, "not lowered");
    assert.equal(vl(p, "chat.links") + vl(p, "chat.caps") + vl(p, "chat.spam"), 0);
    ticks(1);
});

await run();

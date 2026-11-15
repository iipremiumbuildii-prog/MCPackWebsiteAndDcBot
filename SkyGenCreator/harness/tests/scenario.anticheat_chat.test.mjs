// scenario.anticheat_chat - the CHAT checks through the real chat path: world.beforeEvents.chatSend ->
// social/chat.js -> the anti-cheat guard (anticheat/chat.js) -> the pack's tagged line. Spam rate +
// mute, repeats (with the vanish confirm), caps, links, mass mentions, exemptions, and the guard's
// manners inside the read-only before-event. Part 2 (scenario.anticheat_chat2): command spam,
// invalid names, the links Allow List screen and the pure text rules.
// Run from ROOT: node harness/runall.mjs scenario.anticheat_chat
import { addPlayer, alertsTo, assert, chat, CHAT_CONTENT_CHECKS, chatChecksOn, flags, flagsFor, fresh as freshAll, H, kicks, M, plain, setCfg, setupAntiCheat, ticks, vl, world } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

H.enableBetaChatSend(); // chatSend is beta: social/chat.js only subscribes when it exists
await setupAntiCheat({ also: ["social"] });
const C = await import("../../BP/scripts/anticheat/chat.js");
const R = await import("../../BP/scripts/anticheat/chat_rules.js");
const socialChat = await import("../../BP/scripts/social/chat.js");

/** Real time passing: the server keeps ticking (a clock jump with no tick is a freeze: chat_clock.js). */
const wait = (ms) => ticks(Math.ceil(ms / 50));
/** Between tests: fresh() plus the chat checks' own counters and freeze clock. */
function freshDefaults() {
    freshAll();
    C.resetChatState();
}
/** The chat checks ship OFF: every behaviour test here turns them on first, as an admin would. */
function fresh() {
    freshDefaults();
    chatChecksOn();
}

const LINK = "join play.coolserver.net now";

// One chat line, delivered (one tick). sent = the plain broadcast line, notes = what the sender was told.
function say(p, text) {
    H.clearWorldMessages();
    const before = p.messages.length;
    const ev = chat(p, text);
    ticks(1);
    const lines = H.worldMessages().map(plain);
    assert.ok(lines.length <= 1, `one line per message, got ${lines.length}`);
    return { ev, lines, sent: lines[0], notes: p.messages.slice(before).map(plain) };
}

const ends = (r, text) => assert.ok(r.sent?.endsWith(`: ${text}`), `expected "...: ${text}", got ${r.sent}`);

test("setup: every chat check is registered safely and the guard sits inside social/chat.js", () => {
    fresh();
    assert.equal(socialChat.chatTagsActive(), true);
    const list = M.core.listChecks("chat");
    assert.deepEqual(
        list.map((c) => c.id),
        ["chat.spam", "chat.repeat", "chat.caps", "chat.links", "chat.mentions", "chat.commands", "chat.names"],
    );
    for (const c of list) {
        assert.equal(c.defaults.punish, "none", `${c.id} never punishes by default`);
        assert.ok(c.name.length <= 18 && c.about.length > 0, c.id);
        // Unfiltered chat by default: the six content checks ship off; Invalid Names (a join check) on.
        assert.equal(c.defaults.on, c.id === "chat.names", `${c.id} default on`);
    }
    assert.equal(M.core.checkCfg("chat.names").action, "alert", "names: alert by default");
    for (const id of ["chat.spam", "chat.repeat", "chat.caps", "chat.links", "chat.mentions", "chat.commands"]) {
        assert.equal(M.core.checkCfg(id).action, "block", id);
    }
    const p = addPlayer("Plain");
    const r = say(p, "hello there");
    assert.equal(r.ev.cancel, true, "vanilla's line is replaced by the pack's");
    ends(r, "hello there");
    assert.ok(!r.sent.startsWith("<"), r.sent);
});

test("defaults: chat is unfiltered - caps, links, repeats, mentions and fast lines all go out as typed", () => {
    freshDefaults();
    for (const id of CHAT_CONTENT_CHECKS) assert.equal(M.core.checkCfg(id).on, false, `${id} ships off`);
    assert.equal(M.core.checkCfg("chat.names").on, true, "Invalid Names stays on");
    const mod = addPlayer("Mod", { staff: true });
    const names = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliet"];
    for (const n of names) addPlayer(n, { exact: true });
    const p = addPlayer("Free");
    const lines = [
        "STOP KILLING ME PLEASE",
        LINK,
        "best server 123.45.67.89:19132",
        "free stuff at https://evil.example/x",
        "discord.gg/abcdef",
        `hi ${names.join(" ")}`,
        "anyone want to trade",
        "anyone want to trade",
        "anyone want to trade",
        "anyone want to trade",
    ];
    for (const text of lines) {
        const r = say(p, text);
        ends(r, text);
        assert.deepEqual(r.notes, [], `no "not sent" note for: ${text}`);
    }
    for (let i = 1; i <= 12; i++) ends(say(p, `fast line ${i}`), `fast line ${i}`); // > 6 in 5 s
    for (const id of CHAT_CONTENT_CHECKS) assert.equal(vl(p, id), 0, id);
    assert.deepEqual(flags().filter((f) => f.c.startsWith("chat.")), [], "nothing flagged");
    assert.deepEqual(alertsTo(mod), [], "no staff alerts");
    assert.equal(C.muteLeft(p), 0, "never muted");
});

// --- spam rate ------------------------------------------------------------------------------------

test("spam: 6 lines in 5 s go out; the 7th is dropped, the sender muted 30 s and staff alerted", () => {
    fresh();
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("Spammer");
    for (let i = 1; i <= 6; i++) assert.ok(say(p, `message number ${i} here`).sent, `message ${i}`);
    assert.equal(vl(p, "chat.spam"), 0, "6 lines is still honest");
    const r = say(p, "message number 7 here");
    assert.equal(r.ev.cancel, true);
    assert.equal(r.sent, undefined, "dropped");
    assert.equal(vl(p, "chat.spam"), 2);
    assert.ok(r.notes.some((n) => n.includes("muted for 30 s")), r.notes.join(" | "));
    assert.ok(C.muteLeft(p) >= 29);
    assert.ok(alertsTo(mod).some((a) => a.includes("Chat Spam")), alertsTo(mod).join(" | "));
    wait(10_000);
    const muted = say(p, "am I still muted");
    assert.equal(muted.sent, undefined);
    assert.ok(muted.notes.some((n) => n.includes("muted for spamming")), muted.notes.join(" | "));
    assert.equal(vl(p, "chat.spam"), 2, "muted lines are not flagged again");
    wait(21_000);
    ends(say(p, "back again"), "back again");
    assert.equal(C.muteLeft(p), 0);
});

test("spam: an honest fast talker - 6 lines every 5 s, round after round - is never flagged", () => {
    fresh();
    const p = addPlayer("Talker");
    for (let round = 0; round < 4; round++) {
        for (let i = 1; i <= 6; i++) assert.ok(say(p, `round ${round} line ${i} ok`).sent);
        wait(5_000);
    }
    assert.equal(vl(p, "chat.spam"), 0);
    assert.deepEqual(flagsFor("chat.spam", p), []);
});

test("spam: alert flags but lets lines through (no mute); off does nothing; mute 0 only drops", () => {
    fresh();
    setCfg("chat.spam", { action: "alert" });
    const a = addPlayer("Loud");
    for (let i = 1; i <= 8; i++) assert.ok(say(a, `alert line ${i} text`).sent, `alert ${i}`);
    assert.equal(vl(a, "chat.spam"), 2, "one flag per burst");
    assert.equal(C.muteLeft(a), 0);

    setCfg("chat.spam", { action: "block", on: false });
    const b = addPlayer("Free");
    for (let i = 1; i <= 10; i++) assert.ok(say(b, `free line ${i} text`).sent);
    assert.equal(vl(b, "chat.spam"), 0);

    setCfg("chat.spam", { on: true, muteSeconds: 0 });
    const c = addPlayer("Burst");
    for (let i = 1; i <= 6; i++) say(c, `burst line ${i} text`);
    assert.equal(say(c, "burst line 7 text").sent, undefined);
    assert.equal(say(c, "burst line 8 text").sent, undefined, "still bursting: still dropped");
    assert.equal(C.muteLeft(c), 0, "no mute");
    assert.equal(vl(c, "chat.spam"), 2);
    wait(5_000);
    ends(say(c, "after the burst"), "after the burst");
});

test("spam: a mute survives leaving and rejoining; exempting the player ends it", () => {
    fresh();
    const p = addPlayer("Quitter");
    for (let i = 1; i <= 7; i++) say(p, `quick line ${i} here`);
    assert.ok(C.muteLeft(p) > 0);
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    H.removePlayer(p);
    H.rejoinPlayer(p);
    assert.equal(say(p, "did leaving help").sent, undefined, "still muted");
    p.addTag("ac:bypass");
    ends(say(p, "bypassed now"), "bypassed now");
    p.removeTag("ac:bypass");
    wait(5_000); // past the burst window, well inside the 30 s the mute would have lasted
    ends(say(p, "and still free"), "and still free");
    assert.equal(C.muteLeft(p), 0, "the bypass ended the mute");
});

// --- repeats ------------------------------------------------------------------------------------------

test("repeats: a third copy inside 30 s is dropped - case, punctuation and stretched letters do not hide it", () => {
    fresh();
    const p = addPlayer("Parrot");
    ends(say(p, "anyone want to trade"), "anyone want to trade");
    ends(say(p, "Anyone want to trade??"), "Anyone want to trade??");
    const r = say(p, "anyone  wannnt to trade!");
    assert.equal(r.sent, undefined);
    assert.equal(vl(p, "chat.repeat"), 1);
    assert.ok(r.notes.some((n) => n.includes("already said that")), r.notes.join(" | "));
    ends(say(p, "something else now"), "something else now");
    wait(30_000);
    ends(say(p, "anyone want to trade"), "anyone want to trade");
});

test("repeats: short replies (gg, ok) and a second copy are honest; alert lets the third through", () => {
    fresh();
    const p = addPlayer("Polite");
    for (let i = 0; i < 5; i++) ends(say(p, "gg"), "gg");
    wait(6_000);
    ends(say(p, "is anyone online"), "is anyone online");
    ends(say(p, "is anyone online"), "is anyone online");
    assert.equal(vl(p, "chat.repeat"), 0);
    setCfg("chat.repeat", { action: "alert" });
    ends(say(p, "is anyone online"), "is anyone online");
    assert.equal(vl(p, "chat.repeat"), 1);
    setCfg("chat.repeat", { on: false });
    ends(say(p, "is anyone online"), "is anyone online");
    assert.equal(vl(p, "chat.repeat"), 1, "off: not flagged");
});

test("repeats + social/chat.js's vanish confirm: the second copy is the confirm, never blocked", () => {
    fresh();
    setCfg("chat.repeat", { maxCopies: 1 }); // strictest: any second copy would count
    const mod = addPlayer("Hidden", { staff: true }); // a moderator is checked like a player
    mod.setDynamicProperty("sg:vanish", true);
    const first = say(mod, "checking the spawn area");
    assert.equal(first.sent, undefined, "held by social/chat.js");
    assert.ok(first.notes.some((n) => n.includes("vanished")), first.notes.join(" | "));
    ends(say(mod, "checking the spawn area"), "checking the spawn area");
    assert.equal(vl(mod, "chat.repeat"), 0);
    const p = addPlayer("Echo"); // not vanished: the same setting blocks a second copy
    ends(say(p, "checking the spawn area"), "checking the spawn area");
    assert.equal(say(p, "checking the spawn area").sent, undefined);
    assert.equal(vl(p, "chat.repeat"), 1);
});

// --- caps ---------------------------------------------------------------------------------------------

test("caps: a shouted line goes out in lower case (never dropped); short shouts and mixed lines untouched", () => {
    fresh();
    const p = addPlayer("Shouty");
    const r = say(p, "STOP KILLING ME PLEASE");
    ends(r, "stop killing me please");
    assert.equal(vl(p, "chat.caps"), 1);
    assert.ok(r.notes.some((n) => n.includes("lower case")), r.notes.join(" | "));
    ends(say(p, "GG WP everyone"), "GG WP everyone");
    ends(say(p, "LOL OMG"), "LOL OMG");
    assert.equal(vl(p, "chat.caps"), 1);
});

test("caps: both sides of the 70% line; alert keeps the capitals; off ignores", () => {
    fresh();
    const p = addPlayer("Edge");
    const under = "ABCDEFGHIJKLM nopqrst"; // 13 of 20 = 65%
    const at = "ABCDEFGHIJKLMN opqrst"; // 14 of 20 = 70%
    assert.equal(R.capsPercent(under, 8), 65);
    assert.equal(R.capsPercent(at, 8), 70);
    ends(say(p, under), under);
    assert.equal(vl(p, "chat.caps"), 0);
    ends(say(p, at), at.toLowerCase());
    assert.equal(vl(p, "chat.caps"), 1);
    setCfg("chat.caps", { action: "alert" });
    ends(say(p, "WHY IS NOBODY HERE"), "WHY IS NOBODY HERE");
    assert.equal(vl(p, "chat.caps"), 2);
    setCfg("chat.caps", { on: false });
    ends(say(p, "STILL NOBODY HERE"), "STILL NOBODY HERE");
    assert.equal(vl(p, "chat.caps"), 2);
});

// --- links --------------------------------------------------------------------------------------------

test("links: server addresses, web links and '(dot)' disguises are not sent", () => {
    fresh();
    const cases = [
        [LINK, "play.coolserver.net"],
        ["best server 123.45.67.89:19132", "123.45.67.89"],
        ["free stuff at https://evil.example/x", "https://evil.example"],
        ["coolserver dot net is better", "coolserver.net"],
        ["coolserver(.)net", "coolserver.net"],
        ["discord.gg/abcdef", "discord.gg"],
    ];
    for (const [msg, host] of cases) {
        const p = addPlayer("Adman");
        const r = say(p, msg);
        assert.equal(r.sent, undefined, msg);
        assert.equal(vl(p, "chat.links"), 1, msg);
        assert.equal(flagsFor("chat.links", p)[0]?.d, host, msg);
        assert.ok(r.notes.some((n) => n.includes("Links and server addresses")), r.notes.join(" | "));
    }
});

test("links: ordinary text with dots, numbers and the allow list all go out", () => {
    fresh();
    const honest = [
        "ok.so what now",
        "version 1.21.50 is out",
        "e.g. stone or dirt",
        "I have 3.5k coins",
        "wait...what",
        "meet at 120 64 -300",
        "watch youtube.com/watch?v=abc",
        "news on www.minecraft.net/en-us",
        "the polka dot dress",
    ];
    for (const msg of honest) {
        const p = addPlayer("Honest");
        ends(say(p, msg), msg);
        assert.equal(vl(p, "chat.links"), 0, msg);
    }
});

test("links: the IP toggle, alert and off", () => {
    fresh();
    setCfg("chat.links", { ips: false });
    const p = addPlayer("Ip");
    ends(say(p, "my server 123.45.67.89"), "my server 123.45.67.89");
    assert.equal(vl(p, "chat.links"), 0);
    setCfg("chat.links", { action: "alert" });
    ends(say(p, LINK), LINK);
    assert.equal(vl(p, "chat.links"), 1);
    setCfg("chat.links", { on: false });
    ends(say(p, "or play.another.net"), "or play.another.net");
    assert.equal(vl(p, "chat.links"), 1);
});

// --- mass mentions -----------------------------------------------------------------------------------

// (The default is 8 names - part 3 tests it with a real greeting; a limit of 4 keeps this one short.)
test("mass mentions at a 4-name limit: 5 online names are not sent; 4 are; offline names and look-alikes do not count", () => {
    fresh();
    setCfg("chat.mentions", { maxNames: 4 });
    for (const n of ["Alpha", "Bravo", "Charlie", "Delta", "Foxtrot"]) addPlayer(n, { exact: true });
    const p = addPlayer("Pinger");
    ends(say(p, "hi Alpha Bravo Charlie Delta"), "hi Alpha Bravo Charlie Delta");
    assert.equal(vl(p, "chat.mentions"), 0);
    const r = say(p, "@Alpha @Bravo @charlie @Delta @Foxtrot look");
    assert.equal(r.sent, undefined);
    assert.equal(vl(p, "chat.mentions"), 1);
    assert.ok(r.notes.some((n) => n.includes("that many players")), r.notes.join(" | "));
    ends(say(p, `alphabet ${p.name} Zulu Yankee Tango Bravo`), `alphabet ${p.name} Zulu Yankee Tango Bravo`);
    assert.equal(vl(p, "chat.mentions"), 1);
    setCfg("chat.mentions", { maxNames: 5 });
    ends(say(p, "Alpha Bravo Charlie Delta Foxtrot gg"), "Alpha Bravo Charlie Delta Foxtrot gg");
});

// --- exemptions --------------------------------------------------------------------------------------

test("exemptions: creative, admin (until Test me), ac:bypass and exempt('all') are never checked; a moderator is", () => {
    fresh();
    const creative = addPlayer("Builder", { gameMode: "Creative" });
    const admin = addPlayer("Boss", { admin: true });
    const tagged = addPlayer("Trusted", { tags: ["ac:bypass"] });
    const ex = addPlayer("Launched");
    const moved = addPlayer("Moved");
    const mod = addPlayer("Mod", { staff: true });
    M.core.exempt(ex, "all", 100);
    M.core.exempt(moved, "move", 100);
    for (const p of [creative, admin, tagged, ex]) {
        ends(say(p, LINK), LINK);
        ends(say(p, "STOP KILLING ME PLEASE"), "STOP KILLING ME PLEASE");
        assert.equal(vl(p, "chat.links") + vl(p, "chat.caps"), 0, p.name);
    }
    assert.equal(say(moved, LINK).sent, undefined, "a movement exemption is not a chat one");
    assert.equal(say(mod, LINK).sent, undefined, "a moderator is a player to the anti-cheat");
    M.core.setTesterMode(admin, true);
    try {
        assert.equal(say(admin, "or play.another.net").sent, undefined, "an admin in Test me is checked");
    } finally {
        M.core.setTesterMode(admin, false);
    }
    M.core.setAcCfg({ exemptAdmins: false });
    assert.equal(say(admin, "or play.third.net").sent, undefined, "Exempt admins off");
    ticks(101);
    assert.equal(say(ex, "or play.fourth.net").sent, undefined, "the exemption ran out");
});

// --- the guard's manners --------------------------------------------------------------------------

test("inside the before-event nothing is sent: the note and the line both wait for system.run", () => {
    fresh();
    const p = addPlayer("Timing");
    const before = p.messages.length;
    H.clearWorldMessages();
    const bad = chat(p, LINK);
    const good = chat(p, "a normal line");
    assert.equal(bad.cancel, true);
    assert.equal(good.cancel, true, "social/chat.js replaces it with the tagged line");
    assert.equal(p.messages.length, before);
    assert.deepEqual(H.worldMessages(), []);
    ticks(1);
    assert.ok(p.messages.length > before, "the note arrives on the next tick");
    assert.deepEqual(H.worldMessages().map(plain).length, 1, "only the good line is broadcast");
});

test("a directed line (targets) is cancelled by a blocking check, otherwise left to the game", () => {
    fresh();
    const p = addPlayer("Whisper");
    const q = addPlayer("Friend");
    const bad = H.chat(p, LINK, [q]);
    ticks(1);
    assert.equal(bad.cancel, true);
    assert.equal(q.messages.some((m) => m.includes("coolserver")), false);
    const shout = H.chat(p, "STOP KILLING ME PLEASE", [q]);
    ticks(1);
    assert.equal(shout.cancel, false, "caps cannot rewrite a directed line: the game delivers it");
    assert.ok(q.messages.some((m) => m.includes("STOP KILLING ME")));
    assert.equal(vl(p, "chat.caps"), 0, "and does not flag what it cannot fix");
});

test("a fault inside a check never loses the message", () => {
    fresh();
    const p = addPlayer("Unlucky");
    const real = world.getAllPlayers;
    world.getAllPlayers = () => {
        throw new Error("simulated read failure");
    };
    let ev;
    try {
        H.clearWorldMessages();
        ev = chat(p, "hello again friends");
    } finally {
        world.getAllPlayers = real;
    }
    ticks(1);
    assert.equal(ev.cancel, true);
    assert.ok(plain(H.worldMessages()[0]).endsWith(": hello again friends"));
});

test("punish is opt-in: kick at punishAt only after an admin turns it on", () => {
    fresh();
    const a = addPlayer("Keep");
    for (let i = 1; i <= 7; i++) say(a, `keep line ${i} now`);
    ticks(2);
    assert.deepEqual(kicks(), [], "defaults never kick");
    setCfg("chat.spam", { punish: "kick", punishAt: 2 });
    const b = addPlayer("Kicked");
    for (let i = 1; i <= 7; i++) say(b, `kick line ${i} now`);
    ticks(2);
    assert.equal(kicks().length, 1);
    assert.ok(kicks()[0].includes(b.name), kicks()[0]);
});

await run();

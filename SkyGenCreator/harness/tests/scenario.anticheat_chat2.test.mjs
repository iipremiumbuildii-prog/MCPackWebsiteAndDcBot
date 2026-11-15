// scenario.anticheat_chat2 - the CHAT checks, part 2: command spam (through core/cmd.js's real
// execute(), as the game calls it), invalid names on join, the links Allow List screen, and the pure text rules
// (anticheat/chat_rules.js) on both sides of every line. Part 1: scenario.anticheat_chat.
// Run from ROOT: node harness/runall.mjs scenario.anticheat_chat2
import { CustomCommandSource, CustomCommandStatus } from "../mock/server.js";
import { addPlayer, alertsTo, assert, chat, chatChecksOn, fresh as freshAll, H, kicks, M, plain, setCfg, settle, setupAntiCheat, spawn, ticks, ui, vl } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

// Two stand-in commands, declared before start-up so they register with the rest: one anyone may
// run, one for builders (WorldEdit-style). Their handlers count how often they really ran.
const cmd = await import("../../BP/scripts/core/cmd.js");
const ran = { ping: 0, build: 0 };
cmd.command({ name: "acping", description: "test: anyone" }, () => void ran.ping++);
cmd.command({ name: "acbuild", description: "test: builders", permission: "builder" }, () => void ran.build++);

H.enableBetaChatSend();
await setupAntiCheat({ also: ["social", "staff"] });
const C = await import("../../BP/scripts/anticheat/chat.js");
const R = await import("../../BP/scripts/anticheat/chat_rules.js");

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

const OK = CustomCommandStatus.Success;
const FAIL = CustomCommandStatus.Failure;
const ch = String.fromCharCode;

function runCmd(p, text) {
    const res = H.runCommand(p, text);
    ticks(1);
    return res;
}

function say(p, text) {
    H.clearWorldMessages();
    chat(p, text);
    ticks(1);
    return H.worldMessages().map(plain)[0];
}

// --- command spam -----------------------------------------------------------------------------------

test("command spam ships off: with the defaults 20 commands in a row all run, nothing is flagged", () => {
    freshDefaults();
    assert.equal(M.core.checkCfg("chat.commands").on, false);
    ran.ping = 0;
    const p = addPlayer("Fast");
    for (let i = 0; i < 20; i++) assert.equal(runCmd(p, "acping").status, OK, `command ${i + 1}`);
    assert.equal(ran.ping, 20);
    assert.equal(vl(p, "chat.commands"), 0);
});

test("command spam: 8 commands in 5 s run; the 9th is refused (never runs) until the player slows down", () => {
    fresh();
    ran.ping = 0;
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("Clicker");
    for (let i = 0; i < 8; i++) assert.equal(runCmd(p, "acping").status, OK, `command ${i + 1}`);
    assert.equal(ran.ping, 8);
    assert.equal(vl(p, "chat.commands"), 0);
    const r = runCmd(p, "acping");
    assert.equal(r.status, FAIL);
    assert.match(r.message, /too fast/);
    assert.equal(ran.ping, 8, "a refused command never runs");
    assert.equal(vl(p, "chat.commands"), 1);
    for (let i = 0; i < 5; i++) assert.equal(H.runCommand(p, "acping").status, FAIL);
    assert.equal(vl(p, "chat.commands"), 1, "one flag per burst");
    ticks(2);
    assert.ok(alertsTo(mod).some((a) => a.includes("Command Spam")), alertsTo(mod).join(" | "));
    wait(5_000);
    assert.equal(runCmd(p, "acping").status, OK, "slowed down: allowed again");
    assert.equal(ran.ping, 9);
});

test("command spam: an honest player at 8 commands every 5 s, round after round, is never refused", () => {
    fresh();
    const p = addPlayer("Steady");
    for (let round = 0; round < 4; round++) {
        for (let i = 0; i < 8; i++) assert.equal(runCmd(p, "acping").status, OK);
        wait(5_000);
    }
    assert.equal(vl(p, "chat.commands"), 0);
});

test("command spam: /sc (staff chat) and builder commands are never counted", () => {
    fresh();
    M.core.setAcCfg({ exemptAdmins: false }); // so the op below IS checked
    const mod = addPlayer("Mod", { staff: true });
    const op = addPlayer("Op", { op: true });
    ran.build = 0;
    for (let i = 0; i < 20; i++) assert.equal(runCmd(mod, `sc "staff line ${i}"`).status, OK, `/sc ${i}`);
    for (let i = 0; i < 20; i++) assert.equal(runCmd(op, "acbuild").status, OK, `/acbuild ${i}`);
    assert.equal(ran.build, 20);
    assert.equal(vl(mod, "chat.commands") + vl(op, "chat.commands"), 0);
    for (let i = 0; i < 8; i++) runCmd(op, "acping");
    assert.equal(runCmd(op, "acping").status, FAIL, "the same op IS checked on a plain command");
});

test("command spam: a command block or NPC running commands as the player is never counted", () => {
    fresh();
    ran.ping = 0;
    const p = addPlayer("Automated");
    for (const sourceType of [CustomCommandSource.Block, CustomCommandSource.NPCDialogue]) {
        for (let i = 0; i < 15; i++) assert.equal(H.runCommand(p, "acping", { sourceType }).status, OK, `${sourceType} ${i}`);
    }
    ticks(1);
    assert.equal(ran.ping, 30);
    assert.equal(vl(p, "chat.commands"), 0);
    for (let i = 0; i < 8; i++) assert.equal(H.runCommand(p, "acping").status, OK, "typed ones start from zero");
    assert.equal(H.runCommand(p, "acping").status, FAIL);
});

test("command spam: alert runs the command and flags; off ignores; exempt players are never refused", () => {
    fresh();
    setCfg("chat.commands", { action: "alert" });
    ran.ping = 0;
    const a = addPlayer("Alerted");
    for (let i = 0; i < 9; i++) assert.equal(runCmd(a, "acping").status, OK);
    assert.equal(ran.ping, 9);
    assert.equal(vl(a, "chat.commands"), 1);
    setCfg("chat.commands", { action: "block", on: false });
    const b = addPlayer("Off");
    for (let i = 0; i < 15; i++) assert.equal(runCmd(b, "acping").status, OK);
    setCfg("chat.commands", { on: true });
    const free = [
        addPlayer("Creative", { gameMode: "Creative" }),
        addPlayer("Boss", { admin: true }),
        addPlayer("Tagged", { tags: ["ac:bypass"] }),
        addPlayer("Exempt"),
    ];
    M.core.exempt(free[3], "all", 200);
    for (const p of free) {
        for (let i = 0; i < 15; i++) assert.equal(H.runCommand(p, "acping").status, OK, `${p.name} ${i}`);
        assert.equal(vl(p, "chat.commands"), 0, p.name);
    }
    ticks(1);
});

// --- invalid names ----------------------------------------------------------------------------------

const BAD_NAMES = [
    ["§cAdmin", "formatting codes"],
    [`Bad${ch(10)}Name`, "hidden characters"],
    [`Zero${ch(0x200b)}Width`, "hidden characters"],
    [" Spacey", "space at the start or end"],
    ["Two  Spaces", "double space"],
    ["Sym$bol", 'odd character "$"'],
    ["ThisNameIsWayTooLong1", "too long (21 chars)"],
];
const GOOD_NAMES = ["Steve", "Alex Smith", "Gamer#1234", "Cool_Dude-99", "Abcdefghijklmnopqrst", `${ch(0xdc)}n${ch(0xef)}c${ch(0xf6)}d${ch(0xe9)}`, `${ch(0x540d)}${ch(0x524d)}`];

test("invalid names: flagged on first join - alert only, the player stays, staff are told", () => {
    fresh();
    const mod = addPlayer("Mod", { staff: true });
    for (const [name, why] of BAD_NAMES) {
        const p = addPlayer(name, { exact: true });
        spawn(p, true);
        assert.equal(vl(p, "chat.names"), 1, JSON.stringify(name));
        assert.equal(M.core.flagsOf(p.id)[0]?.d, why, JSON.stringify(name));
        H.removePlayer(p);
    }
    ticks(2);
    assert.ok(alertsTo(mod).some((a) => a.includes("Invalid Names")), alertsTo(mod).join(" | "));
    assert.deepEqual(kicks(), [], "alert never kicks");
});

test("invalid names: real gamertags (spaces, #suffix, any alphabet, 20 chars) are fine; only the first spawn counts", () => {
    fresh();
    for (const name of GOOD_NAMES) {
        const p = addPlayer(name, { exact: true });
        spawn(p, true);
        assert.equal(vl(p, "chat.names"), 0, JSON.stringify(name));
        H.removePlayer(p);
    }
    const later = addPlayer("§bLater", { exact: true });
    spawn(later, false); // a respawn, not a join
    assert.equal(vl(later, "chat.names"), 0);
});

test("invalid names: a copy of an online player's name; the dupes, strict and length settings", () => {
    fresh();
    addPlayer("Steve", { exact: true });
    const copy = addPlayer("steve", { exact: true });
    spawn(copy, true);
    assert.equal(vl(copy, "chat.names"), 1);
    setCfg("chat.names", { dupes: false, strict: false, maxLength: 25 });
    const copy2 = addPlayer("STEVE", { exact: true });
    spawn(copy2, true);
    const odd = addPlayer("Sym$bol", { exact: true });
    spawn(odd, true);
    const long = addPlayer("ThisNameIsWayTooLong1", { exact: true });
    spawn(long, true);
    assert.equal(vl(copy2, "chat.names") + vl(odd, "chat.names") + vl(long, "chat.names"), 0);
});

test("invalid names: block kicks (never bans); admins, creative and ac:bypass are never checked; off ignores", () => {
    fresh();
    setCfg("chat.names", { action: "block" });
    const p = addPlayer("Sym$bol", { exact: true });
    spawn(p, true);
    ticks(2);
    assert.equal(kicks().length, 1);
    assert.ok(kicks()[0].includes("Sym$bol") && kicks()[0].includes("not allowed"), kicks()[0]);
    assert.deepEqual(M.punish.listBans?.() ?? [], []);
    for (const opts of [{ admin: true }, { gameMode: "Creative" }, { tags: ["ac:bypass"] }]) {
        const q = addPlayer("§cFancy", { exact: true, ...opts });
        spawn(q, true);
        assert.equal(vl(q, "chat.names"), 0, JSON.stringify(opts));
        H.removePlayer(q);
    }
    setCfg("chat.names", { on: false });
    const r = addPlayer("§cOff", { exact: true });
    spawn(r, true);
    ticks(2);
    assert.equal(vl(r, "chat.names"), 0);
    assert.equal(kicks().length, 1);
});

// --- the links allow list (Anti-Cheat > Chat > Links / Ads > Allow List) -----------------------------

test("allow list: an admin edits it from the Links / Ads screen and chat follows at once; others cannot", async () => {
    fresh();
    const owner = addPlayer("Owner", { op: true, admin: true });
    const fan = addPlayer("Fan");
    assert.deepEqual(C.allowList(), C.DEFAULT_ALLOW);
    assert.equal(say(fan, "visit play.coolserver.net"), undefined);
    ui.pick(owner, "§lAllow List§r\n§7links players may post");
    ui.respond(owner, { formValues: ["minecraft.net, https://www.CoolServer.net/page  bad, coolserver.net"] });
    ui.respond(owner, { canceled: true }); // the Links / Ads screen again, closed
    await M.menu.openCheck(owner, "chat.links", undefined);
    await settle();
    ticks(1);
    assert.equal(ui.hasUnansweredForm(), false, ui.takeUnansweredFailure() ?? "");
    assert.deepEqual(C.allowList(), ["minecraft.net", "coolserver.net"], "cleaned, deduplicated, junk dropped");
    assert.ok(plain(owner.messages.at(-1)).includes("allow list saved"), plain(owner.messages.at(-1)));
    wait(5_000);
    assert.ok(say(fan, "visit play.coolserver.net")?.endsWith("visit play.coolserver.net"), "a subdomain of an allowed host");
    assert.equal(say(fan, "or youtube.com"), undefined, "no longer on the list");
    ui.respond(fan, { formValues: ["everything.com"] });
    await C.editAllowList(fan);
    await settle();
    assert.deepEqual(C.allowList(), ["minecraft.net", "coolserver.net"], "a non-admin's form saves nothing");
});

// --- the pure rules ---------------------------------------------------------------------------------

test("rules: repeatKey, capsPercent, countMentions", () => {
    assert.equal(R.repeatKey("Hello!!  thereee"), R.repeatKey("hello there"));
    assert.notEqual(R.repeatKey("hello there"), R.repeatKey("hello their"));
    assert.equal(R.capsPercent("GG", 8), -1, "short shouts never count");
    assert.equal(R.capsPercent("12345678 ABC", 3), 100, "digits have no case");
    assert.equal(R.countMentions("hi @Steve and alex, STEVE!", ["Steve", "Alex", "Bob"]), 2);
    assert.equal(R.countMentions("alphabet soup", ["Alpha"]), 0);
    assert.equal(R.countMentions("hi Al", ["Al"]), 0, "names under 3 chars are skipped");
});

test("rules: findLink finds links and only links", () => {
    for (const [text, want] of [
        ["play.example.net", "play.example.net"],
        ["HTTP://Foo.Bar/x", "http://foo.bar"],
        ["www.thing.xyz", "www.thing.xyz"],
        ["mail me at a@gmail.com", "gmail.com"],
        ["server [dot] gg", "server.gg"],
        ["1.2.3.4", "1.2.3.4"],
    ]) {
        assert.equal(R.findLink(text, []), want, text);
    }
    for (const text of ["ok.so", "go.to the shop", "v1.21.50", "999.1.1.1", "pi is 3.14159", "a.b", "file.mcaddon", "no...way", "e.g. this"]) {
        assert.equal(R.findLink(text, []), "", text);
    }
    assert.equal(R.findLink("1.2.3.4", [], false), "", "ips off");
    assert.equal(R.findLink("see sub.example.com", ["example.com"]), "", "allow list covers subdomains");
    assert.equal(R.findLink("see badexample.com", ["example.com"]), "badexample.com", "but not look-alikes");
    assert.equal(R.cleanHost(" https://www.Example.COM/path?q "), "example.com");
});

test("rules: nameProblem", () => {
    for (const [name, why] of BAD_NAMES) assert.equal(R.nameProblem(name, { maxLength: 20 }), why, JSON.stringify(name));
    for (const name of GOOD_NAMES) assert.equal(R.nameProblem(name, { maxLength: 20 }), "", JSON.stringify(name));
    assert.equal(R.nameProblem("", {}), "empty name");
    assert.equal(R.nameProblem("Ste ve", { others: ["steve"] }), "same name as an online player", "spaces do not hide a copy");
    assert.equal(R.nameProblem("Steven", { others: ["Steve"] }), "", "a longer name is not a copy");
    assert.equal(R.nameProblem("Sym$bol", { strict: false }), "");
});

await run();

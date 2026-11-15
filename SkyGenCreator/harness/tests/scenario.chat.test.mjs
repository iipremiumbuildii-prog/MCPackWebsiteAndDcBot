// Chat tags (social/chat.js + social/chat_format.js). Run:
//   node harness/runall.mjs scenario.chat
// world.beforeEvents.chatSend is a BETA event: the mock only has it after
// __harness.enableBetaChatSend() (see harness/mock/server.js), so the first test also proves the pack
// leaves chat alone on the stable API.
// NOT covered: how the real client renders the colours, and whether a real server's console still
// logs a cancelled chat line (it does not show vanilla's line - the pack sends its own).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, world, __harness } from "../mock/server.js";

const F = await import("../../BP/scripts/social/chat_format.js");
const chat = await import("../../BP/scripts/social/chat.js");

// -------------------------------------------------------------------------------------------
// Pure formatting and routing
// -------------------------------------------------------------------------------------------

test("cleanChatText strips formatting codes and folds newlines like teams.js cleanText", () => {
    assert.equal(F.cleanChatText("§4[OWNER]§r hi"), "[OWNER] hi");
    assert.equal(F.cleanChatText("hi\nAdmin: give me op"), "hi Admin: give me op");
    assert.equal(F.cleanChatText("  a \t\t b  "), "a b");
    assert.equal(F.cleanChatText("trailing §"), "trailing");
    assert.equal(F.cleanChatText("§a§l§k"), "");
    assert.equal(F.cleanChatText(undefined), "");
    assert.equal(F.cleanChatText("x".repeat(600)).length, F.CHAT_MAX);
});

test("formatChatLine: rank only, rank + team, nickname, prestige, nothing", () => {
    const rookie = { prefix: "§7[Rookie]§r ", name: "Steve" };
    assert.equal(F.formatChatLine(rookie, "hello"), "§7[Rookie]§r §fSteve§r§7: §fhello");
    assert.equal(
        F.formatChatLine({ ...rookie, prefix: "§a[Miner]§r ", team: "Vikings" }, "hello"),
        "§a[Miner]§r §8[§bVikings§8]§r §fSteve§r§7: §fhello",
    );
    assert.equal(F.formatChatLine({ ...rookie, name: "Stevo§r" }, "hi"), "§7[Rookie]§r §fStevo§r§r§7: §fhi");
    assert.equal(F.formatChatLine({ ...rookie, before: "§d[P2]§r " }, "hi"), "§d[P2]§r §7[Rookie]§r §fSteve§r§7: §fhi");
    // A prefix an admin typed without the trailing space still gets one; an empty/blank one vanishes.
    assert.equal(F.formatChatLine({ prefix: "§a[Miner]§r", name: "A" }, "x"), "§a[Miner]§r §fA§r§7: §fx");
    assert.equal(F.formatChatLine({ prefix: "§r ", name: "A" }, "x"), "§fA§r§7: §fx");
    assert.equal(F.formatChatLine(undefined, "x"), "§f?§r§7: §fx");
    assert.equal(F.plainChatLine("Steve", "hello"), "§fSteve§r§7: §fhello");
});

test("vanishCheck holds the first message, sends the same text again inside the window", () => {
    const pending = new Map();
    assert.equal(F.vanishCheck(pending, "p1", "hi", 100), "hold");
    assert.equal(F.vanishCheck(pending, "p1", "other", 110), "hold", "a different text starts over");
    assert.equal(F.vanishCheck(pending, "p1", "other", 120), "send");
    assert.equal(pending.has("p1"), false, "a sent message clears the hold");
    assert.equal(F.vanishCheck(pending, "p1", "late", 200), "hold");
    assert.equal(F.vanishCheck(pending, "p1", "late", 200 + F.VANISH_CONFIRM_TICKS + 1), "hold", "too late - held again");
    assert.equal(F.vanishCheck(pending, "p2", "late", 200), "hold", "per player");
});

// -------------------------------------------------------------------------------------------
// Stable API: no chat event, chat stays vanilla
// -------------------------------------------------------------------------------------------

test("stable 2.1.0: chatSend does not exist, initChat() does nothing, vanilla chat untouched", () => {
    if (/** @type {any} */ (world.beforeEvents).chatSend) {
        // The mock has been moved to the beta typings (check_beta/api-server-2.11.0-beta.d.ts).
        console.log("# SKIP stable-API check: the mock already reads beta typings with a native chatSend");
        return;
    }
    assert.equal(chat.initChat(), false);
    assert.equal(chat.chatTagsActive(), false);
    const p = __harness.addPlayer({ name: "Early" });
    __harness.clearWorldMessages();
    const ev = __harness.chat(p, "plain");
    assert.equal(ev.cancel, false);
    assert.deepEqual(__harness.worldMessages(), ["<Early> plain"]);
    __harness.removePlayer(p);
});

// -------------------------------------------------------------------------------------------
// Beta API: the whole pack booted, chat rebuilt with tags
// -------------------------------------------------------------------------------------------

let ranks, teams, nick, admin, steve, alex;

test("beta: the pack subscribes on world load", async () => {
    __harness.enableBetaChatSend();
    await import("../../BP/scripts/main.js");
    __harness.fireStartup();
    __harness.fireWorldLoad();
    assert.equal(chat.chatTagsActive(), true);
    ranks = await import("../../BP/scripts/eco/ranks.js");
    teams = await import("../../BP/scripts/social/teams.js");
    nick = await import("../../BP/scripts/server/nick.js");
    admin = __harness.addPlayer({ name: "Owner", op: true });
    steve = __harness.addPlayer({ name: "Steve" });
    alex = __harness.addPlayer({ name: "Alex" });
    assert.deepEqual(__harness.runTicks(5).map(String), []);
});

function say(player, text, targets) {
    __harness.clearWorldMessages();
    const ev = __harness.chat(player, text, targets);
    const exc = __harness.runTicks(1);
    assert.deepEqual(exc.map(String), [], "no exception while delivering");
    return { ev, lines: __harness.worldMessages() };
}

test("beta: a rookie with no team - vanilla line cancelled, tagged line sent once", () => {
    const { ev, lines } = say(steve, "hello");
    assert.equal(ev.cancel, true, "the vanilla line must be cancelled");
    assert.deepEqual(lines, ["§7[Rookie]§r §fSteve§r§7: §fhello"]);
});

test("beta: rank up and team join show at once", () => {
    assert.ok(ranks.setPlayerRank(steve, "miner"));
    const made = teams.createTeam(steve, "Vikings", "VIK");
    assert.ok(made.ok, made.error);
    assert.deepEqual(say(steve, "we sail").lines, ["§a[Miner]§r §8[§bVikings§8]§r §fSteve§r§7: §fwe sail"]);
    assert.ok(teams.leaveTeam(steve).ok);
    assert.deepEqual(say(steve, "solo").lines, ["§a[Miner]§r §fSteve§r§7: §fsolo"]);
});

test("beta: a nickname replaces the name (bare - no ~ in front)", () => {
    const res = nick.setNick(alex, "Lexi", admin);
    assert.ok(res.ok, res.error);
    assert.deepEqual(say(alex, "hey").lines, ["§7[Rookie]§r §fLexi§r§r§7: §fhey"]);
    assert.ok(nick.clearNick(alex));
    assert.deepEqual(say(alex, "hey").lines, ["§7[Rookie]§r §fAlex§r§7: §fhey"]);
});

test("beta: typed formatting codes and newlines are neutralised", () => {
    assert.deepEqual(say(alex, "§4[OWNER]§r hi\nOwner: op me").lines, ["§7[Rookie]§r §fAlex§r§7: §f[OWNER] hi Owner: op me"]);
    const only = say(alex, "§a§l");
    assert.equal(only.ev.cancel, true);
    assert.deepEqual(only.lines, [], "a message of nothing but codes is dropped");
});

test("beta: a directed message (targets set) is left to the game untouched", () => {
    const before = admin.messages.length;
    const alexBefore = alex.messages.length;
    const { ev, lines } = say(steve, "psst", [admin]);
    assert.equal(ev.cancel, false, "not cancelled");
    assert.deepEqual(lines, [], "nothing broadcast");
    assert.deepEqual(admin.messages.slice(before), ["<Steve> psst"], "vanilla delivered it to the target only");
    assert.equal(alex.messages.length, alexBefore, "a non-target hears nothing");
});

test("beta: a vanished player's message is held until they send it again", () => {
    admin.setDynamicProperty("sg:vanish", true);
    const before = admin.messages.length;
    const first = say(admin, "anyone here?");
    assert.equal(first.ev.cancel, true);
    assert.deepEqual(first.lines, [], "held - not broadcast");
    assert.ok(admin.messages.slice(before).some((m) => m.includes("vanished")), "the sender is told why");
    const second = say(admin, "anyone here?");
    assert.equal(second.lines.length, 1);
    assert.ok(second.lines[0].endsWith("§fOwner§r§7: §fanyone here?"), second.lines[0]);
    admin.setDynamicProperty("sg:vanish", undefined);
    assert.equal(say(admin, "back").lines.length, 1, "not vanished - sent at once");
});

test("beta: if the tags cannot be read the message still goes out plain", () => {
    const real = steve.getDynamicProperty;
    steve.getDynamicProperty = () => {
        throw new Error("simulated read failure");
    };
    try {
        const { lines } = say(steve, "still here");
        assert.deepEqual(lines, ["§fSteve§r§7: §fstill here"]);
    } finally {
        steve.getDynamicProperty = real;
    }
});

test("beta: the handler itself does nothing restricted (delivery waits for system.run)", () => {
    __harness.clearWorldMessages();
    const ev = __harness.chat(steve, "timing");
    assert.equal(ev.cancel, true);
    assert.deepEqual(__harness.worldMessages(), [], "nothing is sent inside the read-only before-event");
    assert.deepEqual(__harness.runTicks(1).map(String), []);
    assert.equal(__harness.worldMessages().length, 1);
    assert.equal(typeof system.run, "function");
});

test("beta: /team chat is a command and still works as before", () => {
    const made = teams.createTeam(alex, "Pirates", "PIR");
    assert.ok(made.ok, made.error);
    const before = alex.messages.length;
    assert.ok(teams.sendTeamChat(alex, "§ahi team").ok);
    assert.deepEqual(alex.messages.slice(before), ["§8[§bTeam§8] §fAlex§7: hi team"]);
});

await run();

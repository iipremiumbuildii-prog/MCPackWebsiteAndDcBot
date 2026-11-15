// scenario.discord_review - the main-pack fixes from the Discord review round:
//   - a failed /link shows the BOT's own sentence once, nothing appended (the real strings, imported
//     from discord-bot/src/bridge/sync.js); a link names the Discord account and the way back;
//   - chat the anti-cheat guard dropped never reaches Discord, a line it lowered goes out lowered;
//   - a linked player's new name reaches the bot with join/leave logging off (a quiet join), once,
//     retried when the link pack was away, never for vanished staff;
//   - a typed name that never joined: the give / ban detail says so (most likely a typo);
//   - items that did not fit: the player is told to look at their feet (a give and a package);
//   - console and kick commands older than 10 minutes are refused instead of run late;
//   - Discord chat shown in game is capped for all of Discord together (a raid of many accounts).
// Run from ROOT: node harness/runall.mjs scenario.discord_review
// NOT covered: what the bot does with `quiet` (the bot's tests) - here only what is sent.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, command, hello, take, resultOf, join, leave, rejoin, cmd, sendIn } = L;
const S = "../../BP/scripts/";
const { LINK_ERRORS } = await import("../../discord-bot/src/bridge/sync.js");
const links = await import(`${S}discord/links.js`);
const actions = await import(`${S}discord/actions.js`);
const packages = await import(`${S}discord/packages.js`);
const { setDset } = await import(`${S}discord/config.js`);
const { openLinkScreen } = await import(`${S}discord/menu_player.js`);
const { readLog } = await import(`${S}staff/logs.js`);

join("Boss", { op: true });
H.runTicks(80);
hello();
take();

/** /link CODE and the bot's answer to it; returns the player's messages from the answer on. */
function linkAnswer(p, code, answer) {
    L.tick(6000);
    hello();
    cmd(p, `link ${code}`);
    assert.ok(L.said(p, `Checking code §f${code}`), L.last(p));
    const from = p.messages.length;
    const id = command("link.result", { code, playerId: p.id, ...answer });
    return { msgs: p.messages.slice(from), result: resultOf(id) };
}

const rel = (p) => {
    leave(p);
    H.runTicks(1);
};

// -------------------------------------------------------------------------------------------
test("a failed /link shows the bot's own sentence once, with nothing added after it", () => {
    const p = join("Lina");
    H.runTicks(2);
    const errors = [LINK_ERRORS.badCode, LINK_ERRORS.tooMany, LINK_ERRORS.playerLinked("bob"), LINK_ERRORS.discordLinked("Steve")];
    errors.forEach((error, i) => {
        const { msgs, result } = linkAnswer(p, `LNA00${i}`, { ok: false, error });
        const lines = msgs.filter((m) => m.includes("Linking didn't work"));
        assert.equal(lines.length, 1, msgs.join(" | "));
        assert.ok(lines[0].endsWith(`§cLinking didn't work. ${error}`), lines[0]);
        assert.ok(!lines[0].includes(".."), `no doubled full stop: ${lines[0]}`);
        assert.ok(!lines[0].includes("Get a new code"), `nothing contradicting the bot's advice: ${lines[0]}`);
        assert.deepEqual([result.ok, result.status, result.detail], [true, "done", `not linked (${error})`]);
    });
    const { msgs } = linkAnswer(p, "LNA009", { ok: false });
    assert.ok(msgs.some((m) => m.endsWith("§cLinking didn't work. That code is wrong or has expired. Get a new code with /connect on Discord.")), msgs.join(" | "));
    assert.equal(links.linkOf(p.id), undefined);
});

test("a link names the Discord account and how to undo it; the screen warns before a code is typed", async () => {
    const p = join("Nell");
    H.runTicks(2);
    const { msgs } = linkAnswer(p, "NEL111", { ok: true, discordTag: "nell_dc" });
    const i = msgs.findIndex((m) => m.includes("Linked! Your account is connected to Discord as §fnell_dc"));
    assert.ok(i >= 0, msgs.join(" | "));
    assert.equal(msgs[i + 1], links.NOT_YOU, "right after it: not you? unlink");
    let seen = ui.discover(p);
    openLinkScreen(p, undefined);
    assert.ok((await seen).body.includes("Not your Discord account? Tap §cUnlink"));
    const q = join("Quinn");
    seen = ui.discover(q);
    openLinkScreen(q, undefined);
    const body = (await seen).body;
    assert.ok(body.includes("Only use a code you got yourself") && body.includes("THEIR Discord"), body);
    ui.clear();
});

// -------------------------------------------------------------------------------------------
test("chat the anti-cheat guard dropped never reaches Discord; a line it lowered goes out lowered", async () => {
    const acCore = await import(`${S}anticheat/core.js`);
    const p = join("Chatty");
    H.runTicks(2);
    hello();
    take();
    const say = (lines) => {
        for (const line of lines) {
            L.tick(2500);
            H.chat(p, line);
            H.runTicks(1);
        }
        return take("chat").map((e) => e.text);
    };
    // Shipped defaults: Links / Ads and Caps Lock are off - Discord gets every line exactly as typed.
    assert.deepEqual(
        say(["join play.coolserver.net", "STOP KILLING ME PLEASE", "a normal line"]),
        ["join play.coolserver.net", "STOP KILLING ME PLEASE", "a normal line"],
        "defaults: unfiltered",
    );
    // A Discord line shown in game never passes the chat guard (it is not a player's chat line).
    H.clearWorldMessages();
    const id = L.command("chat", { author: "Ann", text: "JOIN play.coolserver.net NOW" });
    assert.equal(resultOf(id).status, "done");
    assert.deepEqual(H.worldMessages(), ["§9[Discord]§r §fAnn§7: §fJOIN play.coolserver.net NOW"]);

    acCore.setCheckCfg("chat.links", { on: true }); // an admin turned them on
    acCore.setCheckCfg("chat.caps", { on: true });
    try {
        assert.deepEqual(
            say(["or play.another.net", "WHY IS NOBODY ON TODAY", "another normal line"]),
            ["why is nobody on today", "another normal line"],
            "the server address (dropped in game) is not sent; the caps line goes as the game showed it",
        );
    } finally {
        acCore.resetCheckCfg("chat.links");
        acCore.resetCheckCfg("chat.caps");
    }
});

// -------------------------------------------------------------------------------------------
test("a linked player's new name reaches the bot with join/leave logging off: a quiet join, once", () => {
    const p = join("Oldname");
    H.runTicks(2);
    linkAnswer(p, "REN111", { ok: true, discordTag: "ren_dc" });
    setDset("joinLeave", false);
    try {
        rel(p);
        hello();
        take();
        rejoin(p);
        assert.deepEqual(take("join"), [], "same name, logging off: nothing");

        rel(p);
        p.name = "Newname";
        hello();
        rejoin(p);
        assert.deepEqual(take("join").map((e) => [e.name, e.playerId, e.quiet]), [["Newname", p.id, true]]);
        assert.equal(links.linkOf(p.id).n, "Newname");
        rel(p);
        rejoin(p);
        assert.deepEqual(take("join"), [], "the bot has the new name now: not sent again");

        join("Unlinked1");
        assert.deepEqual(take("join"), [], "not linked: the bot keeps no name for them");

        rel(p);
        p.name = "Thirdname";
        L.tick(31_000); // no hello for 31 s: the link pack is away
        rejoin(p);
        assert.deepEqual(take("join"), [], "nothing could be sent");
        rel(p);
        hello();
        rejoin(p);
        assert.deepEqual(take("join").map((e) => [e.name, e.quiet]), [["Thirdname", true]], "sent on the next join instead");

        const ghost = join("Ghosty", { op: true });
        command("link.result", { code: "GHO111", playerId: ghost.id, ok: true, discordTag: "ghost_dc" });
        ghost.setDynamicProperty("sg:vanish", true);
        rel(ghost);
        ghost.name = "Ghosty2";
        hello();
        take();
        rejoin(ghost);
        assert.deepEqual(take("join"), [], "vanished staff send nothing, not even a quiet join");
    } finally {
        setDset("joinLeave", true);
    }
    rel(p);
    hello();
    take();
    rejoin(p);
    assert.deepEqual(take("join").map((e) => [e.name, "quiet" in e]), [["Thirdname", false]], "logging on: a normal join");
});

// -------------------------------------------------------------------------------------------
test("a typed name that never joined: the give and the ban say so (most likely a typo); it still waits", () => {
    const id = command("give.money", { target: { name: "Nobodyy" }, amount: 10 });
    assert.equal(resultOf(id).status, "queued");
    assert.match(resultOf(id).detail, /^Nobodyy has never joined this server - check the spelling; .+ waits in case they do join$/);
    const o = join("Offliner");
    H.runTicks(2);
    rel(o);
    const off = command("give.money", { target: { name: "Offliner" }, amount: 10 });
    assert.match(resultOf(off).detail, /^Offliner is offline - .+ waits for their next join$/, "seen before: just offline");

    const ban = command("mod.ban", { target: { name: "Typoed" }, seconds: 0, reason: "x" });
    assert.equal(resultOf(ban).status, "done");
    assert.match(resultOf(ban).detail, /^banned Typoed \(permanent\) \(Typoed has never joined this server - check the spelling; it applies if that name ever joins\)$/);
    const ban2 = command("mod.ban", { target: { name: "Offliner" }, seconds: 0, reason: "x" });
    assert.match(resultOf(ban2).detail, /\(offline - it applies when they join\)$/);
});

// -------------------------------------------------------------------------------------------
test("items that did not fit: the player is told to look at their feet (a give and a package)", async () => {
    const p = join("Stuffed");
    H.runTicks(70);
    await L.fillInventory(p);
    let from = p.messages.length;
    const id = command("give.item", { target: { playerId: p.id, name: p.name }, item: "minecraft:gold_ingot", amount: 10 });
    assert.equal(resultOf(id).status, "done");
    let mine = p.messages.slice(from);
    assert.ok(mine.some((m) => m.includes("You received")), mine.join(" | "));
    assert.ok(mine.some((m) => m.includes("10 items didn't fit and dropped at your feet (inventory full)")), mine.join(" | "));

    const made = packages.createPackage("Overflow", "test");
    assert.ok(made.ok, made.error);
    packages.updatePackage(made.pkg.id, { rewards: [{ type: "item", item: { typeId: "minecraft:iron_ingot", amount: 5 } }] });
    from = p.messages.length;
    const pk = command("give.package", { target: { playerId: p.id, name: p.name }, package: "Overflow" });
    assert.equal(resultOf(pk).status, "done", resultOf(pk).detail);
    assert.match(resultOf(pk).detail, /5 dropped at their feet/, "Discord hears it too");
    mine = p.messages.slice(from);
    assert.ok(mine.some((m) => m.includes("5 items didn't fit")), mine.join(" | "));

    const roomy = join("Roomy");
    H.runTicks(70);
    from = roomy.messages.length;
    command("give.item", { target: { playerId: roomy.id, name: roomy.name }, item: "minecraft:gold_ingot", amount: 1 });
    assert.ok(!roomy.messages.slice(from).some((m) => m.includes("didn't fit")), "room enough: no such line");
});

// -------------------------------------------------------------------------------------------
test("console and kick commands older than 10 minutes are refused, not run late", () => {
    const rec = L.recordCommands(() => ({ successCount: 1 }));
    try {
        const old = L.cmdId();
        const late = { id: old, type: "console", by: "Admin#1", at: L.clockNow() - actions.STALE_MS - 60_000, command: "say late" };
        sendIn(late);
        assert.deepEqual(rec.ran, [], "not run");
        assert.deepEqual([resultOf(old).ok, resultOf(old).status], [false, "failed"]);
        assert.match(resultOf(old).detail, /sent 11 minutes ago, while the server was not connected/);
        assert.ok(readLog("cmd").some((e) => e.x.includes("/say late") && e.x.includes("NOT run")), "the refusal is in the command log");
        sendIn(late);
        assert.deepEqual(rec.ran, [], "a re-send is answered the same way and still not run");

        const onTime = L.cmdId();
        sendIn({ id: onTime, type: "console", by: "Admin#1", at: L.clockNow() - 9 * 60_000, command: "say on time" });
        assert.deepEqual(rec.ran, ["say on time"], "9 minutes old: still run");
        assert.equal(resultOf(onTime).status, "done");

        const k = join("Kicky");
        H.runTicks(2);
        const kick = L.cmdId();
        sendIn({ id: kick, type: "mod.kick", by: "Mod#1", at: L.clockNow() - actions.STALE_MS - 1000, target: { name: "Kicky" }, reason: "late" });
        assert.equal(resultOf(kick).status, "failed");
        assert.ok(!rec.ran.some((c) => c.startsWith("kick")), "not kicked");
        assert.ok(k.isValid);
    } finally {
        rec.restore();
    }
});

// -------------------------------------------------------------------------------------------
test("Discord chat in game is capped for all of Discord together; every line is still answered", () => {
    L.tick(actions.CHAT_IN_WINDOW_MS + 1);
    H.clearWorldMessages();
    const shown = () => H.worldMessages().filter((m) => m.includes("[Discord]"));
    const ids = [];
    for (let i = 0; i < actions.CHAT_IN_MAX + 3; i++) ids.push(command("chat", { author: `Raider${i}`, text: `line ${i}` }));
    assert.equal(shown().length, actions.CHAT_IN_MAX);
    assert.deepEqual(ids.slice(-3).map((id) => resultOf(id).detail), Array(3).fill("not shown: too much Discord chat at once"));
    assert.ok(ids.every((id) => resultOf(id).status === "done"), "answered (so acked) either way");
    L.tick(actions.CHAT_IN_WINDOW_MS + 1);
    const later = command("chat", { author: "Calm", text: "hello again" });
    assert.equal(resultOf(later).detail, "shown in game");
    assert.equal(shown().length, actions.CHAT_IN_MAX + 1);
});

test("no scheduled callback threw", () => {
    L.noExceptions();
});

await run();

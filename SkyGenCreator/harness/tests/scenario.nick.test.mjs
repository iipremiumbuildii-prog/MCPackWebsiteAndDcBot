// /nick (server/nick.js) with chat ranks (social/chatranks.js): who may use it - admins and players
// holding a nick-allowed chat rank, Media by default - random nicknames, typed ones and their rules,
// reset, admins nicking other players, a self-picked nickname going with the rank, the per-rank switch
// in Nickname Settings, the player-menu form, nicknames shown bare - no ~ (or anything) in front in
// the name tag, chat or messages, even in a world that stored the old marker setting - staff
// finding the real name behind one (/nick list, the Nicknames screen), a newcomer's real name beating
// a nickname, vanished staff and a reload's tag rebuild. Boots the whole pack with the beta chat event.
// Run from ROOT:
//   node harness/runall.mjs scenario.nick
// NOT covered: how the name tag looks in game; the known-players register beyond what a join and a
// leave put in it (staff/players.js has its own tests in scenario.staff).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness, world } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

__harness.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const nick = await import("../../BP/scripts/server/nick.js");
const cr = await import("../../BP/scripts/social/chatranks.js");
const ranks = await import("../../BP/scripts/eco/ranks.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");

__harness.fireStartup();
__harness.fireWorldLoad();
// An older world: Nickname Settings once had a "marker" field, "~" by default, saved with the rest.
// Nicknames are shown bare now, so that stored value must not bring the tilde back (checked in the
// no-tilde test).
world.setDynamicProperty("sg:server_nicks#0", JSON.stringify({ cfg: { enabled: true, marker: "~" }, nicks: {} }));
world.setDynamicProperty("sg:server_nicks", 1);
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

function join(name, op = false) {
    const p = __harness.addPlayer({ name, op });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
}
function cmd(player, text) {
    const res = __harness.runCommand(player, text);
    __harness.runTicks(1);
    return res;
}
function say(player, text) {
    __harness.clearWorldMessages();
    __harness.chat(player, text);
    assert.deepEqual(__harness.runTicks(1).map(String), []);
    return __harness.worldMessages();
}
const last = (p) => p.messages.at(-1) ?? "";
function answered() {
    assert.equal(ui.takeUnansweredFailure(), null, "every form in the flow must be answered");
    assert.equal(ui.pendingCount(), 0, "no form may be left waiting");
    ui.clear();
}
const VALID = /^[A-Za-z0-9_]{3,16}$/;
const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

const admin = join("Boss", true);
const media = join("Streamer");
// This test types 20+ commands in a few milliseconds; the anti-cheat's Command Spam check
// (anticheat/chat.js, 8 per 5 s) would refuse the 9th. The bypass tag is what a real server uses.
media.addTag("ac:bypass");
const plain = join("Plain");
const other = join("Other");
assert.ok(cr.giveChatRank(media, "Media", admin).ok);
__harness.runTicks(5);

// -------------------------------------------------------------------------------------------
test("a player without a nick rank is refused, and told who may", async () => {
    for (const text of ["nick", "nick Cool", "nick random"]) {
        cmd(plain, text);
        assert.ok(last(plain).includes("Nicknames are for admins and Media."), `${text}: ${last(plain)}`);
    }
    assert.equal(nick.getNick(plain), undefined);
    await nick.openNickMenu(plain, undefined);
    assert.equal(ui.pendingCount(), 0, "no form either");
    assert.ok(last(plain).includes("admins and Media"));
});

// -------------------------------------------------------------------------------------------
test("Media: /nick alone gives a readable random nickname, shown in chat and the name tag", () => {
    cmd(media, "nick");
    const first = nick.getNick(media);
    assert.match(first, VALID);
    assert.match(first, /^[A-Z][a-z]+[A-Z][a-z]+\d\d$/, "adjective + animal + two digits");
    assert.ok(last(media).includes(`Your nickname is now ${first}.`), last(media));
    assert.equal(media.nameTag, `§d[Media]§r §7[Rookie]§r ${first}§r`);
    assert.deepEqual(say(media, "hi"), [`§d[Media]§r §7[Rookie]§r §f${first}§r§r§7: §fhi`]);

    cmd(media, "nick random");
    const second = nick.getNick(media);
    assert.match(second, VALID);
    assert.notEqual(squash(second), squash(first), "a new one, not the same again");
});

// -------------------------------------------------------------------------------------------
test("random nicknames are unique, and never anyone's real name or nickname", () => {
    // Thirty players, a random nickname each: all valid, all different.
    const crowd = Array.from({ length: 30 }, (_, i) => join(`Crowd${i}`));
    for (const p of crowd) assert.ok(nick.setRandomNick(p, admin).ok);
    const names = crowd.map((p) => nick.getNick(p));
    for (const n of names) assert.match(n, VALID);
    assert.equal(new Set(names.map(squash)).size, names.length, "no two alike");
    for (const p of crowd) {
        nick.clearNick(p);
        __harness.removePlayer(p);
    }

    // A generator that always draws the same words: the first pick is someone's real name, so it
    // must be passed over, and so must the nickname already taken - the fallback kicks in.
    const zero = () => 0;
    const firstPick = nick.randomNick("nobody", zero);
    assert.equal(firstPick, "SwiftFox10");
    const twin = join("SwiftFox10");
    const next = nick.randomNick(media.id, zero);
    assert.notEqual(squash(next), "swiftfox10", "an online player's real name is never handed out");
    assert.equal(next, "Fox1000", "the fallback pattern");
    assert.ok(nick.setNick(other, "Fox1000", admin).ok);
    assert.equal(nick.randomNick(media.id, zero), undefined, "every draw taken: no name rather than a clash");
    assert.equal(nick.setRandomNick(media, media).ok, true, "the real generator still finds one");
    nick.clearNick(other);
    __harness.removePlayer(twin);
});

// -------------------------------------------------------------------------------------------
test("typed nicknames: 3-16 letters, numbers or _, no colour codes, nobody else's name in any case", () => {
    const gone = join("Gone_Guy"); // joined once: in the known-players register
    __harness.removePlayer(gone);
    __harness.fireAfter("playerLeave", { playerId: gone.id, playerName: gone.name });
    assert.ok(nick.setNick(other, "Zed", admin).ok);
    const before = nick.getNick(media);
    const refused = [
        ["nick ab", "3 to 16"],
        [`nick ${"x".repeat(17)}`, "3 to 16"],
        ['nick "Cool Guy"', "no spaces"],
        ["nick Cool-Guy", "no spaces"],
        ["nick §aGreen", "colour codes"],
        ["nick Plain", "already goes by"],
        ["nick PLAIN", "already goes by"],
        ["nick zed", "already goes by"],
        ["nick gone_guy", "already goes by"],
        ["nick Admin_Bob", "staff title"],
        ["nick Big_Mod", "staff title"],
    ];
    for (const [text, why] of refused) {
        cmd(media, text);
        assert.ok(last(media).includes(why), `${text}: ${last(media)}`);
        assert.equal(nick.getNick(media), before, `${text} changed nothing`);
    }
    cmd(media, "nick Cool_Kid7");
    assert.equal(nick.getNick(media), "Cool_Kid7");
    cmd(admin, "nick COOL_KID7 Plain");
    assert.ok(last(admin).includes("already goes by"), "not even an admin can hand out a name in use");
    nick.clearNick(other);
});

// -------------------------------------------------------------------------------------------
test("reset: /nick reset or off, always allowed for your own", () => {
    cmd(media, "nick reset");
    assert.equal(nick.getNick(media), undefined);
    assert.ok(last(media).includes("Nickname removed."));
    cmd(media, "nick off");
    assert.ok(last(media).includes("You have no nickname."));

    assert.ok(nick.setNick(plain, "Given", admin).ok);
    cmd(plain, "nick reset");
    assert.equal(nick.getNick(plain), undefined, "a player without the rank can still drop the nickname an admin gave");
});

// -------------------------------------------------------------------------------------------
test("admins: any name for anyone, a random one for anyone; nobody else can nick another player", () => {
    cmd(admin, "nick Buddy Plain");
    assert.equal(nick.getNick(plain), "Buddy");
    assert.equal(plain.nameTag, "§7[Rookie]§r Buddy§r");
    cmd(admin, "nick random Plain");
    assert.match(nick.getNick(plain), VALID);
    assert.notEqual(nick.getNick(plain), "Buddy");

    const held = nick.getNick(plain);
    cmd(media, "nick Hacker Plain");
    assert.ok(last(media).includes("Only admins can nick other players."));
    assert.equal(nick.getNick(plain), held);
    cmd(media, "nick reset Plain");
    assert.equal(nick.getNick(plain), held, "nor clear someone else's");

    cmd(admin, "nick Owner_Bob");
    assert.equal(nick.getNick(admin), "Owner_Bob", "an admin may use a staff word");
    cmd(admin, "nick reset Plain");
    assert.equal(nick.getNick(plain), undefined);
    cmd(admin, "nick reset");
});

// -------------------------------------------------------------------------------------------
test("no tilde: the nickname alone in the name tag and chat, after the rank and device icon; reset brings the real name back", async () => {
    assert.equal(nick.nickCfg().marker, "~", "the old marker setting was loaded...");
    assert.equal(nick.NICK_MARKER, undefined, "no marker constant left");
    assert.equal(nick.shownNick, undefined, "no helper that dresses a nickname up");
    const icon = String.fromCharCode(0xe502); // core/platform.js: Mobile
    const fan = __harness.addPlayer({ name: "Fan", platform: "Mobile" });
    __harness.fireAfter("playerSpawn", { player: fan, initialSpawn: true });
    assert.ok(ranks.setPlayerRank(fan, "miner"));
    assert.equal(fan.nameTag, `§a[Miner]§r Fan\n§f${icon}`);
    assert.deepEqual(say(fan, "a"), [`§a[Miner]§r §f${icon} §fFan§r§7: §fa`]);

    cmd(admin, "nick Sly_Fox Fan");
    assert.equal(nick.getNick(fan), "Sly_Fox");
    assert.ok(last(admin).includes("Fan is now Sly_Fox."), last(admin));
    assert.equal(fan.nameTag, `§a[Miner]§r Sly_Fox§r\n§f${icon}`, "...and ignored: [Miner] Sly_Fox, nothing in front of the nickname");
    assert.deepEqual(say(fan, "b"), [`§a[Miner]§r §f${icon} §fSly_Fox§r§r§7: §fb`], "rank, device icon, then the bare nickname");
    assert.equal(ranks.chatNameParts(fan).name, "Sly_Fox§r");

    // A ~ typed in front from habit (the old look) is dropped - by a command, an admin or the
    // player-menu form - and never shown; one anywhere else is refused like any symbol.
    assert.deepEqual(nick.sanitizeNick("~Bob"), { ok: true, value: "Bob" });
    assert.deepEqual(nick.sanitizeNick(" ~~~ Bob_2 "), { ok: true, value: "Bob_2" });
    for (const raw of ["~", "~~~", "~ab", "Bo~b", "Bob~"]) assert.equal(nick.sanitizeNick(raw).ok, false, raw);
    assert.ok(nick.setNick(fan, "~~Sly_Fox2", admin).ok);
    assert.equal(nick.getNick(fan), "Sly_Fox2");
    assert.equal(fan.nameTag.split("\n")[0], "§a[Miner]§r Sly_Fox2§r");
    cmd(media, 'nick "~Tilde_Kid"'); // quoted: the game's parser may not take a bare ~word
    assert.equal(nick.getNick(media), "Tilde_Kid");
    assert.ok(last(media).includes("Your nickname is now Tilde_Kid."), last(media));
    assert.equal(media.nameTag, "§d[Media]§r §7[Rookie]§r Tilde_Kid§r");
    const form = ui.discover(media);
    await nick.openNickMenu(media, undefined);
    assert.ok(!(await form).fields.some((f) => String(f.label ?? "").includes("~")), "the form does not promise a ~ either");
    ui.clear();
    ui.respond(media, { formValues: ["~~Form_Kid", false, false] });
    await nick.openNickMenu(media, undefined);
    answered();
    assert.equal(nick.getNick(media), "Form_Kid");
    assert.ok(last(media).includes("Your nickname is now Form_Kid."), last(media));
    assert.ok(nick.setNick(other, "Fake", admin).ok);
    assert.equal(nick.setNick(plain, "~Fake", admin).ok, false, "~Fake is Fake: still someone else's");
    nick.clearNick(other);
    const told = [...admin.messages, ...media.messages].filter((m) => /nickname|is now/i.test(m));
    assert.ok(told.length >= 3 && told.every((m) => !m.includes("~")), told.join(" | "));

    // Reset: the real name is back.
    cmd(admin, "nick reset Fan");
    assert.equal(nick.getNick(fan), undefined);
    assert.equal(fan.nameTag, `§a[Miner]§r Fan\n§f${icon}`);
    assert.deepEqual(say(fan, "c"), [`§a[Miner]§r §f${icon} §fFan§r§7: §fc`]);
    cmd(media, "nick reset");
    assert.equal(media.nameTag, "§d[Media]§r §7[Rookie]§r Streamer");
    assert.deepEqual(say(media, "d"), ["§d[Media]§r §7[Rookie]§r §fStreamer§r§7: §fd"]);
    __harness.removePlayer(fan);
});

// -------------------------------------------------------------------------------------------
test("staff find the real name behind a nickname: /nick list (staff only) and the Nicknames screen", async () => {
    assert.ok(nick.setNick(plain, "Shadow_Cat", admin).ok);
    assert.ok(nick.setNick(other, "Quiet_One", admin).ok);
    const gone = join("Leaver");
    assert.ok(nick.setNick(gone, "Far_Away", admin).ok);
    __harness.removePlayer(gone);
    const mod = join("Moddy");
    mod.addTag("sgmod"); // staff/config.js: the moderator tag
    cmd(mod, "nick list");
    const listed = last(mod);
    assert.ok(listed.includes("§fShadow_Cat§7 is §ePlain"), listed);
    assert.ok(listed.includes("§fQuiet_One§7 is §eOther"), listed);
    assert.ok(listed.includes("§fFar_Away§7 is §eLeaver §8(offline)"), listed);
    assert.equal(nick.getNick(mod), undefined, "list is not taken as a nickname");
    cmd(admin, "nick list");
    assert.ok(last(admin).includes("§fShadow_Cat§7 is §ePlain"), last(admin));

    // Media may nick but is not staff: nothing about other players.
    const held = nick.getNick(media);
    cmd(media, "nick list");
    assert.ok(last(media).includes("Only staff"), last(media));
    assert.ok(!last(media).includes("Plain"), last(media));
    assert.equal(nick.getNick(media), held);

    // The admin Nicknames screen: nickname on top, real name under it.
    const screen = ui.discover(admin);
    await nick.openNickAdmin(admin, undefined);
    const buttons = (await screen).buttons.map((b) => String(b.text ?? ""));
    ui.clear();
    const row = buttons.find((t) => t.includes("Shadow_Cat"));
    assert.ok(row && row.split("\n")[1].includes("Plain") && !row.includes("~"), buttons.join(" | "));

    for (const id of [plain.id, other.id, gone.id]) nick.clearNick(id);
    cmd(mod, "nick list");
    assert.ok(last(mod).includes("Nobody has a nickname."), last(mod));
    __harness.removePlayer(mod);
});

// -------------------------------------------------------------------------------------------
// With nothing in front of a nickname, two people must never show the same name.
test("a newcomer whose real name is someone's nickname: the real name wins, the nickname goes", () => {
    assert.ok(nick.setNick(other, "New_Kid", admin).ok);
    const away = join("Away_Guy");
    assert.ok(nick.setNick(away, "Far_Kid", admin).ok);
    __harness.removePlayer(away);
    assert.ok(nick.setNick(plain, "Stays_Here", admin).ok);
    const kid = join("New_Kid");
    assert.equal(nick.getNick(other), undefined, "online owner: dropped");
    assert.equal(other.nameTag, "§7[Rookie]§r Other");
    assert.ok(last(other).includes("Your nickname New_Kid was removed - it is a real player's name."), last(other));
    const far = join("Far Kid"); // a space in a real name: still the same name to the eye
    assert.equal(nick.getNick(away.id), undefined, "offline owner: dropped too");
    assert.equal(nick.getNick(plain), "Stays_Here", "an unrelated nickname stays");
    assert.equal(kid.nameTag, "§7[Rookie]§r New_Kid");
    nick.clearNick(plain);
    for (const p of [kid, far]) __harness.removePlayer(p);
});

// -------------------------------------------------------------------------------------------
test("vanished staff keep an empty name tag through a nick and a reset; a reload rebuilds old ~ tags", async () => {
    const { setVanish } = await import("../../BP/scripts/staff/control.js");
    setVanish(admin, true);
    assert.equal(admin.nameTag, "");
    cmd(admin, "nick Ghosty");
    assert.equal(nick.getNick(admin), "Ghosty");
    assert.equal(admin.nameTag, "", "no tag floating over a vanished admin");
    nick.refreshNickTags();
    assert.equal(admin.nameTag, "", "nor after a reload");
    cmd(admin, "nick reset");
    assert.equal(admin.nameTag, "");
    setVanish(admin, false);

    // Reappearing rebuilds the tag (staff/control.js): a nickname picked while hidden shows, and a
    // tag saved by the old pack before vanishing ("~" in front) is not given back.
    setVanish(admin, true);
    cmd(admin, "nick Ghosty");
    admin.setDynamicProperty("sg:vanish_tag", "§7[Rookie]§r §7~§rBoss§r");
    setVanish(admin, false);
    assert.ok(admin.nameTag.includes("Ghosty§r") && !admin.nameTag.includes("~"), admin.nameTag);
    cmd(admin, "nick reset");
    assert.ok(admin.nameTag.includes("Boss") && !admin.nameTag.includes("Ghosty") && !admin.nameTag.includes("~"), admin.nameTag);

    // A tag written by the old pack ("~" in front) is rebuilt bare after a script reload.
    assert.ok(nick.setNick(other, "Old_Look", admin).ok);
    other.nameTag = "§7[Rookie]§r §7~§rOld_Look§r";
    nick.refreshNickTags();
    assert.equal(other.nameTag, "§7[Rookie]§r Old_Look§r");
    nick.clearNick(other);
});

// -------------------------------------------------------------------------------------------
test("losing the rank drops a nickname its owner picked; one an admin gave stays", () => {
    cmd(media, "nick Picked");
    assert.equal(nick.getNick(media), "Picked");
    assert.ok(cr.takeChatRank(media, "Media", admin).ok);
    assert.equal(nick.getNick(media), undefined, "picked by themselves: gone with the rank");
    assert.ok(media.messages.some((m) => m.includes("Your nickname was removed")));

    assert.ok(cr.giveChatRank(other, "Media", admin).ok);
    assert.ok(nick.setNick(other, "Gifted", admin).ok);
    assert.ok(cr.takeChatRank(other, "Media", admin).ok);
    assert.equal(nick.getNick(other), "Gifted", "given by an admin: stays");
    nick.clearNick(other);

    // The same through vanilla /tag, noticed by the two-second watch.
    media.addTag("rank:Media");
    __harness.runTicks(41);
    cmd(media, "nick Tagged");
    assert.equal(nick.getNick(media), "Tagged");
    media.removeTag("rank:Media");
    __harness.runTicks(41);
    assert.equal(nick.getNick(media), undefined);
    assert.ok(cr.giveChatRank(media, "Media", admin).ok);
});

// -------------------------------------------------------------------------------------------
test("Nickname Settings: switch /nick on for VIP, then nicknames off for everyone but admins", async () => {
    const vip = join("Vipper");
    assert.ok(cr.giveChatRank(vip, "VIP", admin).ok);
    cmd(vip, "nick");
    assert.equal(nick.getNick(vip), undefined, "VIP may not nick by default");

    // enabled, then one toggle per chat rank, highest first: Owner Admin Mod Media VIP (no marker
    // field any more - nicknames are shown bare)
    ui.pick(admin, "Settings");
    ui.respond(admin, { formValues: [true, false, false, false, true, true] });
    ui.respond(admin, { canceled: true }); // the Nicknames screen opens again
    await nick.openNickAdmin(admin, undefined);
    answered();
    assert.equal(cr.findChatRank("VIP").nick, true, "stored on the rank itself");
    cmd(vip, "nick");
    assert.match(nick.getNick(vip) ?? "", VALID, "VIP now may");

    ui.pick(admin, "Settings");
    ui.respond(admin, { formValues: [false, false, false, false, true, false] });
    ui.respond(admin, { canceled: true });
    await nick.openNickAdmin(admin, undefined);
    answered();
    assert.equal(cr.findChatRank("VIP").nick, false);
    cmd(media, "nick Offline_Now");
    assert.ok(last(media).includes("turned off"), last(media));
    cmd(admin, "nick Still_Me");
    assert.equal(nick.getNick(admin), "Still_Me", "admins always may");

    ui.pick(admin, "Settings");
    ui.respond(admin, { formValues: [true, false, false, false, true, false] });
    ui.respond(admin, { canceled: true });
    await nick.openNickAdmin(admin, undefined);
    answered();
    nick.clearNick(admin);
    nick.clearNick(vip);
});

// -------------------------------------------------------------------------------------------
test("the player-menu form: random with no name, a typed name, then empty removes it", async () => {
    ui.respond(media, { formValues: ["", false] }); // no nickname yet: empty = a random one
    await nick.openNickMenu(media, undefined);
    answered();
    assert.match(nick.getNick(media) ?? "", VALID);

    ui.respond(media, { formValues: ["Typed_Name", false, false] });
    await nick.openNickMenu(media, undefined);
    answered();
    assert.equal(nick.getNick(media), "Typed_Name");

    ui.respond(media, { formValues: ["Typed_Name", true, false] }); // the random toggle wins
    await nick.openNickMenu(media, undefined);
    answered();
    assert.notEqual(nick.getNick(media), "Typed_Name");

    ui.respond(media, { formValues: ["", false, false] }); // has one: empty removes it
    await nick.openNickMenu(media, undefined);
    answered();
    assert.equal(nick.getNick(media), undefined);
});

test("nothing above threw or logged a [SkyGen] failure", () => {
    __harness.runTicks(40);
    assert.deepEqual(__harness.getExceptions().map(String), []);
    const bad = __harness.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception)/i.test(w));
    assert.deepEqual(bad, []);
});

await run();

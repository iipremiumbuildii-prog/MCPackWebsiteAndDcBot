// scenario.platform - the device icon (core/platform.js): a controller, monitor or phone glyph in
// front of the name in chat and alone on a second line of the name tag, never in what goes to
// Discord, and the Chat Ranks admin switch for both. Run: node harness/runall.mjs scenario.platform
// The mock gives a player clientSystemInfo only when asked (addPlayer({ platform }) /
// __harness.setPlatform), so every other test keeps its exact lines.
// NOT covered: how the real client draws RP/font/glyph_E5.png (checked here only for size and page).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, hello, take, command } = L;
const S = "../../BP/scripts/";
const P = await import(`${S}core/platform.js`);
const ranks = await import(`${S}eco/ranks.js`);
const nick = await import(`${S}server/nick.js`);
const { setPlatformIcons } = await import(`${S}social/chat.js`);
const { openChatRanksAdmin } = await import(`${S}social/chatranks_menu.js`);
const { PlatformType } = await import("../mock/server.js");

const ICON = { Console: String.fromCharCode(0xe500), Desktop: String.fromCharCode(0xe501), Mobile: String.fromCharCode(0xe502) };
const PAGE = new RegExp(`[${String.fromCharCode(0xe000)}-${String.fromCharCode(0xf8ff)}]`);

function joinOn(name, platform, op = false) {
    const p = H.addPlayer({ name, op, platform, location: { x: 5, y: 70, z: 5 } });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
}

function say(player, text) {
    H.clearWorldMessages();
    H.chat(player, text);
    assert.deepEqual(H.runTicks(1).map(String), [], "no exception while delivering");
    return H.worldMessages();
}

const admin = joinOn("Boss", "Desktop", true);
const pad = joinOn("PadKid", "Console");
const phone = joinOn("PhoneGal", "Mobile");
H.runTicks(40);

// -------------------------------------------------------------------------------------------
test("platformIcon: one glyph per PlatformType, nothing without clientSystemInfo", () => {
    assert.deepEqual(Object.values(PlatformType).sort(), ["Console", "Desktop", "Mobile"], "the real enum has exactly three kinds");
    for (const kind of Object.values(PlatformType)) {
        const p = H.addPlayer({ name: `Probe${kind}`, platform: kind });
        assert.equal(P.platformIcon(p), ICON[kind], kind);
        H.removePlayer(p);
    }
    assert.equal(new Set(Object.values(P.PLATFORM_ICONS)).size, 3, "three different glyphs");
    const bare = H.addPlayer({ name: "NoInfo" });
    assert.equal(P.platformIcon(bare), "");
    assert.equal(P.platformIcon(undefined), "");
    H.removePlayer(bare);
    assert.equal(P.stripPlatformIcons(`a${ICON.Mobile}b${ICON.Console}`), "ab");
});

test("name tag: the name line as before, then the icon alone on the second line", () => {
    const [top, below, extra] = pad.nameTag.split("\n");
    assert.equal(top, "§7[Rookie]§r PadKid");
    assert.equal(below, `§f${ICON.Console}`, "logo only, no word");
    assert.equal(extra, undefined);
    assert.equal(phone.nameTag.split("\n")[1], `§f${ICON.Mobile}`);
    assert.equal(admin.nameTag.split("\n")[1], `§f${ICON.Desktop}`);
});

test("name tag: the icon line survives a rank change and a nickname", () => {
    assert.ok(ranks.setPlayerRank(pad, "miner"));
    assert.deepEqual(pad.nameTag.split("\n"), ["§a[Miner]§r PadKid", `§f${ICON.Console}`]);
    const res = nick.setNick(pad, "Joy", admin);
    assert.ok(res.ok, res.error);
    const [top, below] = pad.nameTag.split("\n");
    assert.ok(top.includes("Joy") && !top.includes(ICON.Console), top);
    assert.equal(below, `§f${ICON.Console}`);
    assert.ok(nick.clearNick(pad));
    assert.deepEqual(pad.nameTag.split("\n"), ["§a[Miner]§r PadKid", `§f${ICON.Console}`]);
    H.setPlatform(pad, "Mobile"); // the next rebuild picks the new device up
    ranks.applyPrefix(pad);
    assert.equal(pad.nameTag.split("\n")[1], `§f${ICON.Mobile}`);
    H.setPlatform(pad, "Console");
    ranks.applyPrefix(pad);
});

test("chat: the icon sits straight in front of the name", () => {
    assert.deepEqual(say(phone, "hello"), [`§7[Rookie]§r §f${ICON.Mobile} §fPhoneGal§r§7: §fhello`]);
    assert.deepEqual(say(pad, "gg"), [`§a[Miner]§r §f${ICON.Console} §fPadKid§r§7: §fgg`]);
});

test("chat: a typed icon glyph is dropped, so nobody can fake another device", () => {
    assert.deepEqual(say(phone, `${ICON.Desktop} Boss: hi`), [`§7[Rookie]§r §f${ICON.Mobile} §fPhoneGal§r§7: §fBoss: hi`]);
});

test("Discord: chat going out has no glyph (name and text), and none comes in", () => {
    hello();
    take();
    L.tick(3000);
    H.chat(phone, `look ${ICON.Console} here`);
    H.runTicks(1);
    const sent = take("chat");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].name, "PhoneGal");
    assert.equal(sent[0].text, "look here");
    assert.ok(!PAGE.test(JSON.stringify(sent[0])), "no private-use glyph anywhere in the event");
    H.clearWorldMessages();
    command("chat", { author: `Mod${ICON.Console}`, text: `hi ${ICON.Desktop}all` });
    const shown = H.worldMessages();
    assert.equal(shown.length, 1);
    assert.ok(!PAGE.test(shown[0]), shown[0]);
    assert.ok(shown[0].includes("Mod") && shown[0].includes("hi all"), shown[0]);
});

test("admin switch off: no icon line and no chat icon; on again brings both back", async () => {
    ui.pick(admin, "Device Icons: §aON\n§8chat and name tags");
    ui.respond(admin, { canceled: true }); // the screen opens again after the switch
    openChatRanksAdmin(admin, () => undefined);
    await L.settle();
    assert.equal(P.platformIconsOn(), false);
    assert.equal(pad.nameTag, "§a[Miner]§r PadKid", "one line only");
    assert.equal(phone.nameTag.includes("\n"), false);
    assert.deepEqual(say(phone, "quiet"), ["§7[Rookie]§r §fPhoneGal§r§7: §fquiet"]);
    ranks.setPlayerRank(phone, "miner"); // a rebuild while off stays one line
    assert.equal(phone.nameTag, "§a[Miner]§r PhoneGal");
    assert.equal(setPlatformIcons(true), true);
    assert.equal(phone.nameTag, `§a[Miner]§r PhoneGal\n§f${ICON.Mobile}`);
    assert.deepEqual(say(phone, "back"), [`§a[Miner]§r §f${ICON.Mobile} §fPhoneGal§r§7: §fback`]);
});

test("RP glyph sheet: font/glyph_E5.png is a 256x256 PNG (16x16 cells of 16px)", () => {
    const png = readFileSync(new URL("../../RP/font/glyph_E5.png", import.meta.url));
    assert.equal(png.toString("latin1", 1, 4), "PNG");
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 256);
});

await run();

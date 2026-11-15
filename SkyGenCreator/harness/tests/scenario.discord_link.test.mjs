// scenario.discord_link - linking a Minecraft account to Discord: /link CODE (and the Link Discord
// screen in the player menu) -> link.request -> the bot's link.result, both outcomes; the local rate
// limits, the 30 s "no answer", a link pack that cannot reach the bot; unlinking from the player menu,
// from the admin screen and from Discord; where the menu entries sit; the admin Settings screen and
// /discord. Every form goes through the form text rules (lib.mjs). Run from ROOT:
//   node harness/runall.mjs scenario.discord_link
// NOT covered: the bot's own code checks (expiry, one code per user) - the bot's tests.
import assert from "node:assert/strict";
import { run, test } from "./lib.mjs";
import * as L from "./scenario.discord_lib.mjs";

const { H, ui, command, hello, out, take, resultOf, join, cmd, said } = L;
const S = "../../BP/scripts/";
const { CustomCommandStatus } = await import("../mock/server.js");
const { openPlayerMenu, openAdminPanel, playerMenuEntries } = await import(`${S}menus.js`);
const { adminTree } = await import(`${S}menus_admin.js`);
const links = await import(`${S}discord/links.js`);
const { dset } = await import(`${S}discord/config.js`);
const { openLinkScreen, PLAYER_BUTTONS } = await import(`${S}discord/menu_player.js`);
const { ADMIN_BUTTONS } = await import(`${S}discord/menu_admin.js`);
const { LINK_ERRORS } = await import("../../discord-bot/src/bridge/sync.js");

const steve = join("Steve");
const alex = join("Alex");
const admin = join("Boss", { op: true });
H.runTicks(80);
hello();
take();
const MONEY_RANKS = "§lMoney & Ranks§r\n§8rank up, bank, casino";
const LINK_ENTRY = "Link Discord\n§8connect your account";
const SERVER_SETUP = "§lServer & Setup§r\n§8settings, tools, wizard";
const DISCORD = "Discord Link\n§8bot, packages, links";

// -------------------------------------------------------------------------------------------
test("a code that cannot be one is refused here; nothing goes to Discord", () => {
    for (const bad of ["12", "ABCDEFG", "AB!123"]) {
        cmd(steve, `link "${bad}"`);
        assert.ok(said(steve, "That isn't a link code"), `${bad}: ${L.last(steve)}`);
    }
    assert.deepEqual(out("link.request"), []);
});

test("a good code goes to Discord; the bot says yes: linked, told, and the player menu shows it", async () => {
    cmd(steve, "link abc-123");
    const req = out("link.request");
    assert.equal(req.length, 1);
    assert.deepEqual([req[0].code, req[0].playerId, req[0].name], ["ABC123", steve.id, "Steve"], "typed in any case, a dash ignored");
    assert.ok(said(steve, "Checking code §fABC123"), L.last(steve));
    const id = command("link.result", { code: "ABC123", playerId: steve.id, ok: true, discordTag: "steve_mc" });
    assert.deepEqual([resultOf(id).ok, resultOf(id).status, resultOf(id).detail], [true, "done", "linked Steve to steve_mc"]);
    assert.ok(said(steve, "Linked! Your account is connected to Discord as §fsteve_mc"), L.last(steve));
    assert.deepEqual([links.linkOf(steve.id).n, links.linkOf(steve.id).tag], ["Steve", "steve_mc"]);
    H.runTicks(1);
    assert.equal(typeof L.world.getDynamicProperty("sg:discord_links"), "number", "saved in the world at once");

    const entry = playerMenuEntries(steve).find((e) => e.key === "discord:Link Discord");
    assert.ok(entry, "the player menu lists Link Discord");
    assert.equal(entry.group, "economy", "with the account things: Money & Ranks");
    const seen = ui.discover(steve);
    entry.open(steve, () => undefined);
    const form = await seen;
    assert.ok(form.body.includes("linked to Discord as §fsteve_mc"), form.body);
    const plainText = (t) => t.replace(/§./g, "");
    assert.deepEqual(form.buttons.map((b) => plainText(b.text)), [plainText(PLAYER_BUTTONS.unlink), "« Back"], "Unlink, no code box");
});

test("the bot says no: the player is told why (the bot's own words, as they are) and nothing is linked", () => {
    cmd(alex, "link ZZZ999");
    // the bot's real sentence (discord-bot/src/bridge/sync.js), with a colour code the game strips
    const id = command("link.result", { code: "ZZZ999", playerId: alex.id, ok: false, error: `§c${LINK_ERRORS.badCode}` });
    assert.deepEqual([resultOf(id).ok, resultOf(id).status], [true, "done"], "the command did its job: the player was told");
    assert.ok(L.last(alex).endsWith(`§cLinking didn't work. ${LINK_ERRORS.badCode}`), L.last(alex));
    assert.equal(links.linkOf(alex.id), undefined);
});

test("rate limits: one try every 5 s, 5 tries per 10 minutes, one answer awaited at a time", () => {
    links.requestLink(alex, "AAA111");
    assert.ok(said(alex, "Wait a few seconds"), L.last(alex));
    L.tick(6000);
    hello();
    links.requestLink(alex, "AAA111");
    assert.ok(said(alex, "Checking code §fAAA111"), L.last(alex));
    L.tick(6000);
    hello();
    links.requestLink(alex, "AAA222");
    assert.ok(said(alex, "Still checking your last code"), "while the first one waits for an answer");
    command("link.result", { code: "AAA111", playerId: alex.id, ok: false, error: "wrong code" });
    for (const code of ["AAA333", "AAA444", "AAA555"]) {
        L.tick(6000);
        hello();
        links.requestLink(alex, code);
        assert.ok(said(alex, `Checking code §f${code}`), `${code}: ${L.last(alex)}`);
        command("link.result", { code, playerId: alex.id, ok: false, error: "wrong code" });
    }
    L.tick(6000);
    hello();
    links.requestLink(alex, "AAA666");
    assert.ok(said(alex, "Too many tries"), L.last(alex));
    assert.equal(out("link.request").filter((r) => r.playerId === alex.id).length, 5, "ZZZ999 + 4 here");
    L.tick(10 * 60 * 1000);
    hello();
    links.requestLink(alex, "AAA777");
    assert.ok(said(alex, "Checking code §fAAA777"), `after 10 minutes it works again: ${L.last(alex)}`);
    command("link.result", { code: "AAA777", playerId: alex.id, ok: false, error: "wrong code" });
});

test("no answer within 30 s: the player is told once and may try again", () => {
    const cara = join("Cara");
    H.runTicks(2);
    cmd(cara, "link CCC111");
    L.tick(31_000);
    hello();
    H.runTicks(21);
    assert.ok(said(cara, "Discord didn't answer in time"), L.last(cara));
    assert.equal(cara.messages.filter((m) => m.includes("didn't answer")).length, 1);
    L.tick(6000);
    hello();
    cmd(cara, "link CCC222");
    assert.ok(said(cara, "Checking code §fCCC222"));
});

test("the link pack is there but cannot reach the bot: /link says so and sends nothing", () => {
    const dan = join("Dan");
    hello(false);
    take();
    cmd(dan, "link DDD111");
    assert.ok(said(dan, "The Discord bot can't be reached right now"), L.last(dan));
    assert.deepEqual(out("link.request"), []);
    hello(true);
});

// -------------------------------------------------------------------------------------------
test("Unlink through the player menu: a confirm, then the bot is told", async () => {
    take();
    ui.pick(steve, MONEY_RANKS);
    ui.pick(steve, LINK_ENTRY);
    ui.pick(steve, PLAYER_BUTTONS.unlink);
    ui.respond(steve, { selection: 1 }); // the confirm's "Unlink"
    ui.respond(steve, { canceled: true }); // the Link Discord screen again
    await openPlayerMenu(steve);
    await L.settle();
    L.answered();
    assert.equal(links.linkOf(steve.id), undefined);
    assert.ok(said(steve, "no longer linked"));
    assert.deepEqual(out("unlink").map((e) => [e.playerId, e.name, e.by]), [[steve.id, "Steve", "Steve"]]);
});

test("Enter My Code on the Link Discord screen sends the code like /link", async () => {
    L.tick(6000);
    hello();
    take();
    ui.pick(steve, PLAYER_BUTTONS.enter);
    ui.respond(steve, { formValues: ["xyz789"] });
    await openLinkScreen(steve, undefined);
    await L.settle();
    L.answered();
    assert.deepEqual(out("link.request").map((r) => r.code), ["XYZ789"]);
    command("link.result", { code: "XYZ789", playerId: steve.id, ok: true, discordTag: "steve_alt" });
    assert.equal(links.linkOf(steve.id).tag, "steve_alt");
});

test("unlink from Discord: the link goes and the player is told", () => {
    const id = command("unlink", { playerId: steve.id });
    assert.deepEqual([resultOf(id).status, resultOf(id).detail], ["done", "unlinked"]);
    assert.equal(links.linkOf(steve.id), undefined);
    assert.ok(said(steve, "Your Discord link was removed"));
    const again = command("unlink", { playerId: steve.id });
    assert.equal(resultOf(again).detail, "was not linked here");
});

// -------------------------------------------------------------------------------------------
test("admin: Discord Link sits in Server & Setup; Linked Players can remove a link (the bot is told)", async () => {
    const e = adminTree(() => undefined).find((x) => x.key === "discord");
    assert.ok(e, "in the admin tree");
    assert.equal(e.cat, "server");
    command("link.result", { code: "QQQ111", playerId: alex.id, ok: true, discordTag: "alex_dc" });
    take();
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.links(1));
    ui.pick(admin, "Alex\n§8alex_dc");
    ui.pick(admin, ADMIN_BUTTONS.unlink);
    ui.respond(admin, { selection: 1 });
    ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    assert.equal(links.linkOf(alex.id), undefined);
    assert.deepEqual(out("unlink").map((x) => [x.name, x.by]), [["Alex", "Boss"]]);
});

test("admin Settings: the toggles and the delivery message are saved", async () => {
    ui.pick(admin, SERVER_SETUP);
    ui.pick(admin, DISCORD);
    ui.pick(admin, ADMIN_BUTTONS.settings);
    ui.respond(admin, { formValues: [false, true, false, true, false, "§aYou got {what}!"] });
    ui.respond(admin, { canceled: true });
    await openAdminPanel(admin);
    await L.settle();
    L.answered();
    const s = dset();
    assert.deepEqual([s.chatToDiscord, s.chatToGame, s.joinLeave, s.banLog, s.console, s.deliveryMsg], [false, true, false, true, false, "§aYou got {what}!"]);
});

test("/discord: admins get the status, players are refused", () => {
    const res = cmd(alex, "discord");
    assert.equal(res.status, CustomCommandStatus.Failure);
    cmd(admin, "discord");
    assert.ok(admin.messages.some((m) => m.includes("Discord: §aconnected")), admin.messages.slice(-3).join(" | "));
    assert.ok(admin.messages.some((m) => m.includes("Linked players:")));
});

test("the screens open for everyone without a form left unanswered, linked or not", async () => {
    for (const p of [steve, alex, admin]) {
        const seen = ui.discover(p);
        openLinkScreen(p, undefined);
        const form = await seen;
        assert.equal(form.title, "Link Discord");
    }
    for (const b of [ADMIN_BUTTONS.packages, ADMIN_BUTTONS.pending(0), ADMIN_BUTTONS.help]) {
        ui.pick(admin, SERVER_SETUP);
        ui.pick(admin, DISCORD);
        ui.pick(admin, b);
        for (let i = 0; i < 4; i++) ui.respond(admin, { canceled: true });
        await openAdminPanel(admin);
        await L.settle();
        ui.clear();
    }
    L.noExceptions();
});

await run();

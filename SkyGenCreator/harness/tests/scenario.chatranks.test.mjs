// Chat ranks (social/chatranks.js + social/chatranks_menu.js): display ranks kept as "rank:<tag>"
// player tags, /chatrank for admins only, the top rank first on the chat line and in the name tag,
// {chatrank} on the scoreboard, and the Chat Ranks admin screen driven through the form mock.
// Boots the whole pack with the beta chat event (see scenario.chat.test.mjs). Run from ROOT:
//   node harness/runall.mjs scenario.chatranks
// NOT covered: how a real client draws the colours; the game's own wording when it refuses an
// operator-level command to a non-operator (the mock returns a Failure status, the game prints its
// own line); vanilla /tag itself - the test adds and removes tags the way /tag does (Entity.addTag).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { CustomCommandSource, CustomCommandStatus, world, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

__harness.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const cr = await import("../../BP/scripts/social/chatranks.js");
const crMenu = await import("../../BP/scripts/social/chatranks_menu.js");
const ranks = await import("../../BP/scripts/eco/ranks.js");
const teams = await import("../../BP/scripts/social/teams.js");
const { setSetting } = await import("../../BP/scripts/core/settings.js");
const { rulesData } = await import("../../BP/scripts/social/rules.js");
const { renderLines } = await import("../../BP/scripts/hud/hud.js");
const { readLog } = await import("../../BP/scripts/staff/logs.js");
const { openAdminPanel } = await import("../../BP/scripts/menus.js");

__harness.fireStartup();
__harness.fireWorldLoad();
// Every joining player would otherwise get the Server Rules form first, and the first admin the Setup Wizard.
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

function join(name, op = false) {
    const p = __harness.addPlayer({ name, op });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    return p;
}
function cmd(player, text, opts) {
    const res = __harness.runCommand(player, text, opts);
    __harness.runTicks(1);
    return res;
}
function say(player, text) {
    __harness.clearWorldMessages();
    __harness.chat(player, text);
    assert.deepEqual(__harness.runTicks(1).map(String), [], "no exception while delivering");
    return __harness.worldMessages();
}
const last = (p) => p.messages.at(-1) ?? "";
function answered() {
    assert.equal(ui.takeUnansweredFailure(), null, "every form in the flow must be answered");
    assert.equal(ui.pendingCount(), 0, "no form may be left waiting");
    ui.clear();
}

const admin = join("Boss", true);
const steve = join("Steve");
const alex = join("Alex");
__harness.runTicks(5);

// -------------------------------------------------------------------------------------------
test("defaults are seeded once per world: Owner, Admin, Mod, Media, VIP - only Media may nick", () => {
    const list = cr.listChatRanks();
    assert.deepEqual(list.map((r) => r.name), ["Owner", "Admin", "Mod", "Media", "VIP"], "highest priority first");
    assert.deepEqual(list.filter((r) => r.nick).map((r) => r.name), ["Media"]);
    assert.deepEqual(list.map(cr.rankTagOf), ["rank:Owner", "rank:Admin", "rank:Mod", "rank:Media", "rank:VIP"]);
    assert.equal(cr.rankDisplay(list[0]), "§4§l[Owner]§r");
    __harness.runTicks(45); // the Store's batched write
    assert.equal(typeof world.getDynamicProperty("sg:chat_ranks"), "number", "written to the world, not only held in memory");
});

// -------------------------------------------------------------------------------------------
test("an admin gives, lists and takes with /chatrank; the rank leads the chat line and the name tag", () => {
    const res = cmd(admin, "chatrank give Steve Media");
    assert.equal(res.status, CustomCommandStatus.Success);
    assert.ok(steve.hasTag("rank:Media"), "stored as a player tag");
    assert.ok(last(admin).includes("gave §d[Media]"), last(admin));
    assert.ok(steve.messages.some((m) => m.includes("You now have the §d[Media]")), "the player is told");
    assert.equal(steve.nameTag, "§d[Media]§r §7[Rookie]§r Steve");

    ranks.setPlayerRank(steve, "miner");
    assert.ok(teams.createTeam(steve, "Vikings", "VIK").ok);
    assert.deepEqual(say(steve, "hello"), ["§d[Media]§r §a[Miner]§r §8[§bVikings§8]§r §fSteve§r§7: §fhello"]);
    assert.equal(steve.nameTag, "§d[Media]§r §a[Miner]§r Steve §8[§bVIK§8]§r");

    cmd(admin, "chatrank give Steve media");
    assert.ok(last(admin).includes("already has Media"), "any case finds the rank; no second tag");
    assert.deepEqual(steve.getTags().filter((t) => t.startsWith("rank:")), ["rank:Media"]);

    cmd(admin, "chatrank list Steve");
    assert.equal(last(admin), "§fSteve§7: §d[Media]§r");
    cmd(admin, "chatrank list");
    assert.ok(last(admin).includes("rank:Media") && last(admin).includes("online: §fSteve"), last(admin));

    cmd(admin, "chatrank give Steve Wizard");
    assert.ok(last(admin).includes('no chat rank called "Wizard"') && last(admin).includes("Owner, Admin, Mod, Media, VIP"), last(admin));
    cmd(admin, "chatrank give Steve");
    assert.ok(last(admin).includes("Usage: /chatrank give <player> <rank>"), last(admin));

    cmd(admin, "chatrank take Steve [Media]");
    assert.equal(steve.hasTag("rank:Media"), false);
    assert.deepEqual(say(steve, "bye"), ["§a[Miner]§r §8[§bVikings§8]§r §fSteve§r§7: §fbye"]);
    assert.equal(steve.nameTag, "§a[Miner]§r Steve §8[§bVIK§8]§r");
    cmd(admin, "chatrank take Steve Media");
    assert.ok(last(admin).includes("does not have Media"));

    assert.ok(readLog("mod").some((e) => e.n === "Boss" && e.x === "gave chat rank Media to Steve"), "in the staff action log");
    assert.ok(teams.leaveTeam(steve).ok);
    ranks.setPlayerRank(steve, "rookie");
});

// -------------------------------------------------------------------------------------------
test("only admins: a player, an operator who is not an admin, a command block and an NPC are all refused", async () => {
    const plain = cmd(steve, "chatrank give Steve VIP");
    assert.equal(plain.status, CustomCommandStatus.Failure, "operator-level command: the game refuses a player");
    assert.equal(steve.hasTag("rank:VIP"), false);

    setSetting("opsAreAdmins", false);
    try {
        const op = join("OpOnly", true);
        const res = cmd(op, "chatrank give Steve VIP");
        assert.equal(res.status, CustomCommandStatus.Failure, "an operator is only an admin while operators are admins");
        assert.match(res.message, /permission/);
        assert.equal(steve.hasTag("rank:VIP"), false);
    } finally {
        setSetting("opsAreAdmins", true);
    }

    for (const sourceType of [CustomCommandSource.Block, CustomCommandSource.NPCDialogue, CustomCommandSource.Server]) {
        const res = cmd(undefined, "chatrank give Steve VIP", { sourceType });
        assert.equal(res.status, CustomCommandStatus.Failure, `${sourceType} must be refused`);
        assert.match(res.message, /must be run by a player/);
    }
    assert.equal(steve.hasTag("rank:VIP"), false, "nothing got through");

    // The functions behind it check the admin again, whoever calls them.
    assert.equal(cr.giveChatRank(steve, "VIP", steve).ok, false);
    assert.equal(cr.giveChatRank(steve, "VIP", undefined).ok, false);
    assert.equal(cr.createChatRank({ name: "Hacker" }, steve).ok, false);
    assert.equal(cr.updateChatRank("Owner", { name: "Mine" }, steve).ok, false);
    assert.equal(cr.deleteChatRank("Owner", steve).ok, false);
    assert.equal(cr.queueChatRank(steve.id, "Steve", "Owner", true, steve).ok, false);
    assert.equal(cr.listChatRanks().length, 5);

    await crMenu.openChatRanksAdmin(steve, undefined);
    assert.equal(ui.pendingCount(), 0, "no form for a non-admin");
    assert.ok(last(steve).includes("Admins only."));
});

// -------------------------------------------------------------------------------------------
test("vanilla /tag round trip: shows in chat at once and in the name tag within two seconds", () => {
    alex.addTag("rank:vip"); // typed in lower case, as /tag Alex add rank:vip would
    assert.deepEqual(say(alex, "hi"), ["§6[VIP]§r §7[Rookie]§r §fAlex§r§7: §fhi"]);
    __harness.runTicks(41);
    assert.equal(alex.nameTag, "§6[VIP]§r §7[Rookie]§r Alex");
    cmd(admin, "chatrank list Alex");
    assert.equal(last(admin), "§fAlex§7: §6[VIP]§r");

    alex.removeTag("rank:vip");
    assert.deepEqual(say(alex, "bye"), ["§7[Rookie]§r §fAlex§r§7: §fbye"]);
    __harness.runTicks(41);
    assert.equal(alex.nameTag, "§7[Rookie]§r Alex");

    alex.addTag("rank:Wizard"); // no such rank: shown nowhere, but the list points it out
    assert.deepEqual(say(alex, "x"), ["§7[Rookie]§r §fAlex§r§7: §fx"]);
    cmd(admin, "chatrank list Alex");
    assert.ok(last(admin).includes("tags matching no rank: §frank:Wizard"), last(admin));
    alex.removeTag("rank:Wizard");
});

// -------------------------------------------------------------------------------------------
test("priority and colour: the highest rank leads alone; edits and renames show at once; {chatrank}", () => {
    assert.ok(cr.giveChatRank(alex, "VIP", admin).ok);
    assert.ok(cr.giveChatRank(alex, "Mod", admin).ok);
    assert.deepEqual(say(alex, "hi"), ["§2[Mod]§r §7[Rookie]§r §fAlex§r§7: §fhi"], "one rank shown: the highest");
    cmd(admin, "chatrank list Alex");
    assert.equal(last(admin), "§fAlex§7: §2[Mod]§r §6[VIP]§r", "the list shows everything held");

    assert.ok(cr.updateChatRank("VIP", { priority: 95, color: "b", bold: true }, admin).ok);
    assert.deepEqual(say(alex, "hi"), ["§b§l[VIP]§r §7[Rookie]§r §fAlex§r§7: §fhi"]);
    assert.equal(alex.nameTag, "§b§l[VIP]§r §7[Rookie]§r Alex", "the name tag is redrawn at once");

    assert.equal(cr.updateChatRank("VIP", { name: "mod" }, admin).ok, false, "a name another rank answers to");
    assert.equal(cr.createChatRank({ name: "Media" }, admin).ok, false);
    assert.equal(cr.createChatRank({ name: "§4" }, admin).ok, false, "nothing visible");
    assert.equal(cr.createChatRank({ name: "x".repeat(17) }, admin).ok, false);

    assert.ok(cr.updateChatRank("VIP", { name: "Patron" }, admin).ok);
    assert.ok(alex.hasTag("rank:VIP"), "the tag never changes");
    assert.deepEqual(say(alex, "hi"), ["§b§l[Patron]§r §7[Rookie]§r §fAlex§r§7: §fhi"], "renamed, still matched");
    assert.equal(cr.findChatRank("patron")?.id, "VIP");
    assert.equal(cr.findChatRank("rank:VIP")?.name, "Patron");

    assert.equal(renderLines(alex, ["{chatrank}"])[0], "§b§l[Patron]§r");
    assert.equal(renderLines(steve, ["{chatrank}"])[0], "none");

    assert.ok(cr.updateChatRank("VIP", { name: "VIP", priority: 10, color: "6", bold: false }, admin).ok);
    assert.ok(cr.takeChatRank(alex, "VIP", admin).ok);
    assert.ok(cr.takeChatRank(alex, "Mod", admin).ok);
});

// -------------------------------------------------------------------------------------------
test("the Chat Ranks screen: create, edit, give and take through the player picker, delete", async () => {
    // create: name, colour (11 = Aqua), bold, priority, may nick
    ui.pick(admin, "§a+ New rank");
    ui.respond(admin, { formValues: ["Builder", 11, false, 30, false] });
    ui.respond(admin, { canceled: true }); // the section opens again
    await crMenu.openChatRanksAdmin(admin, undefined);
    answered();
    const made = cr.findChatRank("builder");
    assert.deepEqual(made, { id: "Builder", name: "Builder", color: "b", bold: false, priority: 30, nick: false });

    // edit: rename, yellow (14), bold, priority 60, may nick
    ui.pick(admin, "§b[Builder]§r\n§8priority 30");
    ui.pick(admin, "Edit");
    ui.respond(admin, { formValues: ["Architect", 14, true, 60, true] });
    ui.respond(admin, { canceled: true }); // the rank screen opens again
    await crMenu.openChatRanksAdmin(admin, undefined);
    answered();
    assert.deepEqual(cr.findChatRank("Builder"), { id: "Builder", name: "Architect", color: "e", bold: true, priority: 60, nick: true });

    // give through the player picker
    ui.pick(admin, "Players\n§8give or take ranks");
    ui.pick(admin, "Steve\n§8no chat rank");
    ui.pick(admin, "§a+ §r§e§l[Architect]§r");
    ui.respond(admin, { canceled: true }); // Steve's screen opens again
    await crMenu.openChatRanksAdmin(admin, undefined);
    answered();
    assert.ok(steve.hasTag("rank:Builder"));
    assert.deepEqual(say(steve, "built"), ["§e§l[Architect]§r §7[Rookie]§r §fSteve§r§7: §fbuilt"]);

    // take it again the same way
    ui.pick(admin, "Players\n§8give or take ranks");
    ui.pick(admin, "Steve\n§e§l[Architect]§r");
    ui.pick(admin, "§c- §r§e§l[Architect]§r");
    ui.respond(admin, { canceled: true });
    await crMenu.openChatRanksAdmin(admin, undefined);
    answered();
    assert.equal(steve.hasTag("rank:Builder"), false);

    // delete: an online holder loses it at once
    assert.ok(cr.giveChatRank(alex, "Builder", admin).ok);
    ui.pick(admin, "§e§l[Architect]§r\n§8priority 60 · nick");
    ui.pick(admin, "§cDelete");
    ui.respond(admin, { selection: 1 }); // confirm
    ui.respond(admin, { canceled: true }); // the section opens again
    await crMenu.openChatRanksAdmin(admin, undefined);
    answered();
    assert.equal(cr.findChatRank("Builder"), undefined);
    assert.equal(alex.hasTag("rank:Builder"), false);
    assert.equal(alex.nameTag, "§7[Rookie]§r Alex");
});

// -------------------------------------------------------------------------------------------
test("an offline player: found by name, the change waits and is made when they join", async () => {
    const off = join("Offliner");
    __harness.removePlayer(off);
    __harness.fireAfter("playerLeave", { playerId: off.id, playerName: off.name });

    ui.pick(admin, "Players\n§8give or take ranks");
    ui.pick(admin, "Find by name\n§8offline players too");
    ui.respond(admin, { formValues: ["Offlin"] });
    ui.pick(admin, "§aGive when they join"); // one match, offline: straight to their screen
    ui.pick(admin, "§6[VIP]§r");
    ui.respond(admin, { canceled: true }); // their screen opens again
    await crMenu.openChatRanksAdmin(admin, undefined);
    answered();
    assert.deepEqual(cr.pendingFor(off.id)?.add, ["VIP"]);
    assert.equal(off.hasTag("rank:VIP"), false, "nothing can touch an offline player");

    __harness.rejoinPlayer(off);
    __harness.fireAfter("playerSpawn", { player: off, initialSpawn: true });
    assert.ok(off.hasTag("rank:VIP"), "made on join");
    assert.equal(cr.pendingFor(off.id), undefined, "and forgotten");
    assert.ok(off.messages.some((m) => m.includes("while you were away") && m.includes("[VIP]")));
    assert.equal(off.nameTag, "§6[VIP]§r §7[Rookie]§r Offliner");
});

// -------------------------------------------------------------------------------------------
test("the admin panel lists the Chat Ranks section, and /chatrank alone opens it", async () => {
    // sorted admin panel: Players & Staff > Chat Ranks
    const { adminTree } = await import("../../BP/scripts/menus_admin.js");
    assert.ok(adminTree(() => undefined).some((e) => e.cat === "players" && /^Chat Ranks/.test(e.text)), "a section of its own");
    assert.equal(typeof openAdminPanel, "function");

    const opened = ui.discover(admin);
    cmd(admin, "chatrank");
    const form = await opened;
    assert.equal(form.title, "Chat Ranks");
    assert.ok(form.buttons.some((b) => b.text === "§a+ New rank"));
    answered();
});

test("nothing above threw or logged a [SkyGen] failure", () => {
    __harness.runTicks(40);
    assert.deepEqual(__harness.getExceptions().map(String), []);
    const bad = __harness.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception)/i.test(w));
    assert.deepEqual(bad, []);
});

await run();

// Scenario tests for server/ (broadcasts, join/leave, border, events, prestige, nicknames, custom
// menus, economy audit log) and the hooks it uses in core/money, eco/sell, eco/ranks and gens. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.server.test.mjs
//
// NOT covered here (be blunt): the scriptevent path (the harness cannot fire system after-events),
// the real engine's timing of an ender pearl's own teleport against projectileHitBlock (the test
// plays vanilla's part), real command execution (the mock's runCommand is a stub, so this file
// records what WOULD run), and the look of anything on a real screen.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { GameMode, ItemStack, system, world, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const SERVER_INDEX = fileURLToPath(new URL("../../BP/scripts/server/index.js", import.meta.url));
if (!existsSync(SERVER_INDEX)) {
    test("SKIP server (no BP/scripts/server/index.js yet)", () => {});
    await run();
} else {
    // core/rewards.js runRewardCommand() uses world.getDimension("overworld"). The real API takes the
    // short id; this mock only knows "minecraft:overworld", and its runCommand records nothing - so
    // both are shimmed HERE (test-only) and every command the pack runs lands in `ran`.
    const ran = [];
    const realGetDimension = world.getDimension;
    world.getDimension = (id) => realGetDimension(String(id).includes(":") ? id : `minecraft:${id}`);
    const dim = __harness.dimension();
    dim.runCommand = (text) => {
        ran.push(text);
        return { successCount: 1 };
    };

    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { initStats, setStat } = await import("../../BP/scripts/core/stats.js");
    const { initMoney, getMoney, setMoney, addMoney } = await import("../../BP/scripts/core/money.js");
    await import("../../BP/scripts/gens/index.js");
    await import("../../BP/scripts/eco/index.js");
    await import("../../BP/scripts/social/index.js");
    await import("../../BP/scripts/server/index.js");
    const { openPlayerMenu } = await import("../../BP/scripts/menus.js");
    const { sellMultiplier } = await import("../../BP/scripts/eco/sell.js");
    const ranks = await import("../../BP/scripts/eco/ranks.js");
    const teams = await import("../../BP/scripts/social/teams.js");
    const levels = await import("../../BP/scripts/gens/levels.js");
    const { getGenType, placedBlockOf } = await import("../../BP/scripts/gens/registry.js");
    const { getGen, setGen, deleteGen } = await import("../../BP/scripts/gens/storage.js");
    const common = await import("../../BP/scripts/server/common.js");
    const bc = await import("../../BP/scripts/server/broadcasts.js");
    const join = await import("../../BP/scripts/server/joinleave.js");
    const border = await import("../../BP/scripts/server/border.js");
    const boosts = await import("../../BP/scripts/server/boosts.js");
    const prestige = await import("../../BP/scripts/server/prestige.js");
    const nick = await import("../../BP/scripts/server/nick.js");
    const chatranks = await import("../../BP/scripts/social/chatranks.js");
    const cm =await import("../../BP/scripts/server/cmenus.js");
    const cmEdit = await import("../../BP/scripts/server/cmenus_edit.js");
    const audit = await import("../../BP/scripts/server/audit.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    initStats();
    initMoney();
    for (const id of ["gens", "eco", "social", "server"]) getModule(id).init();

    // Wall clock under test control: Tuesday 2026-09-22 12:00 UTC.
    let T = Date.UTC(2026, 8, 22, 12, 0, 0);
    common.setServerClock(() => T);

    // Two other modules greet a joining player with a form of their own (the setup wizard for the
    // first admin, the rules prompt for everyone). They would eat the answers queued below, so they
    // are switched off through their own settings.
    const { setSetting } = await import("../../BP/scripts/core/settings.js");
    const { rulesData } = await import("../../BP/scripts/social/rules.js");
    setSetting("setupOffered", true);
    rulesData().showOnFirstJoin = false;

    const admin = __harness.addPlayer({ name: "Boss", op: true });
    __harness.fireAfter("playerSpawn", { player: admin, initialSpawn: true });

    async function flush() {
        for (let i = 0; i < 40; i++) await Promise.resolve();
    }
    function inv(player) {
        return player.getComponent("minecraft:inventory").container;
    }
    function countOf(player, typeId) {
        let n = 0;
        const c = inv(player);
        for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === typeId) n += c.getItem(i).amount;
        return n;
    }
    function noUnanswered() {
        assert.equal(__uiHarness.hasUnansweredForm(), false, __uiHarness.takeUnansweredFailure() ?? "");
    }

    // -------------------------------------------------------------------------------------------
    test("broadcasts cycle in order on the interval, random mode never repeats back to back", () => {
        const d = bc.bcData();
        Object.assign(d, { enabled: true, interval: 30, random: false, prefix: "§8[BC]§r ", messages: ["one {online}", "two", "three"], i: 0, last: -1 });
        __harness.clearWorldMessages();
        __harness.runTicks(4 * 30 * 20 + 20);
        const sent = __harness.worldMessages().filter((m) => m.startsWith("§8[BC]§r "));
        assert.ok(sent.length >= 4, `expected 4 broadcasts, got ${sent.length}`);
        assert.deepEqual(sent.slice(0, 4), ["§8[BC]§r one 1", "§8[BC]§r two", "§8[BC]§r three", "§8[BC]§r one 1"]);

        d.random = true;
        let prev;
        for (let i = 0; i < 30; i++) {
            const text = bc.broadcastNext();
            assert.notEqual(text, prev, "random mode sent the same message twice in a row");
            prev = text;
        }
        d.enabled = false; // keep the rest of this file's chat quiet
    });

    // -------------------------------------------------------------------------------------------
    test("join: first-time vs returning messages, private MOTD, first-join commands (added through the form)", async () => {
        // The owner adds a first-join command through the editor.
        __uiHarness.pick(admin, "First-join commands");
        __uiHarness.pick(admin, "§a+ Add command");
        __uiHarness.respond(admin, { formValues: ["/give {player} bread 16"] });
        __uiHarness.respond(admin, { canceled: true }); // the command list re-opens
        await join.openJoinAdmin(admin, undefined);
        noUnanswered();
        assert.deepEqual(join.joinCfg().commands, ["give {player} bread 16"]);

        __harness.clearWorldMessages();
        ran.length = 0;
        const newbie = __harness.addPlayer({ name: "Newbie" });
        __harness.fireAfter("playerSpawn", { player: newbie, initialSpawn: true });
        assert.ok(__harness.worldMessages().some((m) => m.includes("Newbie") && m.includes("first time")), "first-join message");
        __harness.runTicks(45);
        assert.deepEqual(ran, ['give "Newbie" bread 16'], "first-join command runs once, as the server");
        assert.ok(newbie.messages.some((m) => m.includes("Welcome to")), "the MOTD reaches the new player");
        assert.ok(!admin.messages.some((m) => m.includes("Welcome to") && m.includes("Newbie")), "the MOTD is private");

        __harness.clearWorldMessages();
        __harness.removePlayer(newbie);
        __harness.fireAfter("playerLeave", { playerId: newbie.id, playerName: newbie.name });
        assert.ok(__harness.worldMessages().some((m) => m.includes("Newbie left")), "farewell message");

        __harness.clearWorldMessages();
        ran.length = 0;
        __harness.rejoinPlayer(newbie);
        __harness.fireAfter("playerSpawn", { player: newbie, initialSpawn: true });
        __harness.runTicks(45);
        assert.ok(__harness.worldMessages().some((m) => m.includes("Welcome back") && m.includes("Newbie") && m.includes("#2")), "returning message with {joins}");
        assert.deepEqual(ran, [], "first-join commands do not run again");

        // A player from before this feature existed (joins > 1, no flag) is not greeted as new.
        __harness.clearWorldMessages();
        const veteran = __harness.addPlayer({ name: "Veteran" });
        setStat(veteran, "joins", 5);
        __harness.fireAfter("playerSpawn", { player: veteran, initialSpawn: true });
        assert.ok(__harness.worldMessages().some((m) => m.includes("Welcome back") && m.includes("Veteran")));
    });

    // -------------------------------------------------------------------------------------------
    test("border pushes a player back inside, admins in creative bypass, pearls are undone, /border set", () => {
        const walker = __harness.addPlayer({ name: "Walker", location: { x: 0, y: 65, z: 0 } });
        border.setBorder("minecraft:overworld", { x: 0, z: 0 }, 20);
        border.checkBorders(); // remembers where Walker stood inside
        walker.teleport({ x: 40, y: 65, z: 3 });
        __harness.runTicks(10); // the periodic check
        assert.ok(Math.abs(walker.location.x) <= 20.5, `pushed back inside (x=${walker.location.x})`);
        assert.ok(walker.messages.some((m) => m.includes("edge of the world")), "warned");

        admin.setGameMode(GameMode.Creative);
        admin.teleport({ x: 60, y: 65, z: 0 });
        border.checkBorders();
        assert.equal(admin.location.x, 60, "an admin in creative passes the border");
        admin.setGameMode(GameMode.Survival);
        border.checkBorders();
        assert.ok(Math.abs(admin.location.x) <= 20.5, "the same admin in survival does not");

        // Vanilla moves the thrower where the pearl landed; the pack puts them back a tick later.
        walker.teleport({ x: 1, y: 65, z: 1 });
        border.checkBorders();
        __harness.fireAfter("projectileHitBlock", {
            dimension: dim,
            location: { x: 90, y: 65, z: 0 },
            hitVector: { x: 1, y: 0, z: 0 },
            projectile: { typeId: "minecraft:ender_pearl" },
            source: walker,
        });
        walker.teleport({ x: 90, y: 65, z: 0 });
        __harness.runTicks(2);
        assert.deepEqual(walker.location, { x: 1, y: 65, z: 1 }, "pearl undone: back where the throw started");
        assert.ok(walker.messages.some((m) => m.includes("ender pearl")));

        admin.teleport({ x: 5, y: 65, z: 5 });
        __harness.runCommand(admin, "border set 50");
        __harness.runTicks(1);
        const b = border.getBorder("minecraft:overworld");
        assert.equal(b.r, 50);
        assert.equal(b.cx, 5.5, "the centre is where the admin stood");
        __harness.runCommand(admin, "border off");
        __harness.runTicks(1);
        assert.equal(border.getBorder("minecraft:overworld"), undefined);
    });

    // -------------------------------------------------------------------------------------------
    const genPos = { x: 400, y: 64, z: 0 };
    function mineCoalGen(player) {
        deleteGen(dim, genPos);
        dim.setBlockType(genPos, getGenType("coal").block);
        setGen(dim, genPos, { t: "coal", o: player.id, n: player.name });
        inv(player).clearAll();
        __harness.fireBefore("playerBreakBlock", { player, block: dim.getBlock(genPos), dimension: dim });
        dim.setBlockType(genPos, "minecraft:air");
        const tick = __harness.currentTick;
        __harness.fireAfter("playerBreakBlock", { player, block: dim.getBlock(genPos) });
        dim.spawnItem(new ItemStack("minecraft:coal", 3), { x: genPos.x + 0.5, y: genPos.y + 0.5, z: genPos.z + 0.5 });
        __harness.runTicks(1);
        return { rec: getGen(dim, genPos), tick };
    }

    test("events: double drops doubles, sell boost multiplies, money rain pays, all expire; Gen Frenzy is gone", () => {
        const miner = __harness.addPlayer({ name: "Miner" });
        const type = getGenType("coal");

        const plain = mineCoalGen(miner);
        const base = levels.delayOf(type, plain.rec);
        assert.equal(base, levels.RESPAWN_TICKS, "gens respawn at once, so there is nothing for an event to speed up");
        assert.equal(plain.rec.r, undefined, "already regrown: the one tick in mineCoalGen was all it took");
        assert.equal(dim.getBlock(genPos).typeId, placedBlockOf(type));
        assert.equal(countOf(miner, "minecraft:coal"), 3, "no event: the drop once");
        assert.equal(boosts.startEvent("genspeed", 10, 2).ok, false, "Gen Frenzy was removed");

        assert.ok(boosts.startEvent("drops", 10).ok);
        mineCoalGen(miner);
        assert.equal(countOf(miner, "minecraft:coal"), 6, "double drops: one extra copy of the drop");

        const before = sellMultiplier(miner);
        assert.ok(boosts.startEvent("sell", 10, 1.5).ok);
        assert.equal(sellMultiplier(miner), before * 1.5, "sell boost multiplies every sale");

        const hud = getModule("server").hud(miner);
        assert.match(hud.event, /Double Drops/);
        assert.match(hud.event, /Sell Boost x1.5/);
        assert.equal(hud.eventtime, "10m 0s");

        assert.ok(boosts.startEvent("money", 5, 250).ok);
        const cash = getMoney(miner);
        T += 60 * 1000;
        boosts.tickEvents();
        assert.equal(getMoney(miner), cash + 250, "money rain pays everyone online each minute");
        assert.ok(audit.auditEntries().some((e) => e[2] === "Miner" && e[3] === 250 && e[5] === "event"), "labelled in the audit log");

        __harness.clearWorldMessages();
        T += 10 * 60 * 1000;
        boosts.tickEvents();
        assert.equal(boosts.activeEvents().length, 0, "every event expired");
        assert.equal(sellMultiplier(miner), before, "the sell multiplier is back");
        assert.equal(levels.genDoubleDrops(), false);
        assert.ok(__harness.worldMessages().some((m) => m.includes("has ended")), "end broadcast");
        assert.deepEqual(getModule("server").hud(miner), { event: "none", eventtime: "none", prestige: 0 });
        const after = mineCoalGen(miner);
        assert.equal(after.rec.r, undefined);
        assert.equal(countOf(miner, "minecraft:coal"), 3);

        // A world that still has a Gen Frenzy running or scheduled: dropped quietly, nothing throws.
        const d = boosts.eventsData();
        d.active.genspeed = { value: 2, ends: T + 60000, paid: T, by: "old" };
        d.schedule.push({ id: "oldfrenzy", on: true, day: 0, hour: 20, minute: 0, type: "genspeed", minutes: 60, value: 2 });
        __harness.clearWorldMessages();
        boosts.tickEvents();
        assert.equal(d.active.genspeed, undefined);
        assert.ok(!d.schedule.some((e) => e.type === "genspeed"));
        assert.deepEqual(__harness.worldMessages(), [], "no end broadcast for an event that no longer exists");
    });

    // -------------------------------------------------------------------------------------------
    test("weekly schedule fires once at its day and hour (injected clock), late starts run for what is left, tz offset", () => {
        const tuesday = new Date(T).getUTCDay();
        const entry = boosts.saveScheduleEntry({ day: tuesday, hour: 20, minute: 0, type: "sell", minutes: 60, value: 2 });
        T = Date.UTC(2026, 8, 22, 19, 59, 0);
        boosts.tickEvents();
        assert.equal(boosts.eventValue("sell"), undefined, "not before 20:00");
        __harness.clearWorldMessages();
        T = Date.UTC(2026, 8, 22, 20, 0, 5);
        boosts.tickEvents();
        boosts.tickEvents();
        assert.equal(boosts.eventValue("sell"), 2, "started at 20:00");
        assert.equal(__harness.worldMessages().filter((m) => m.includes("is live")).length, 1, "announced once");
        T = Date.UTC(2026, 8, 22, 21, 0, 10);
        boosts.tickEvents();
        assert.equal(boosts.eventValue("sell"), undefined, "ended after its 60 minutes");
        T = Date.UTC(2026, 8, 22, 21, 30, 0);
        boosts.tickEvents();
        assert.equal(boosts.eventValue("sell"), undefined, "not re-fired later that day");

        // Next week the server comes up 15 minutes late: it runs for the remaining 45.
        T = Date.UTC(2026, 8, 29, 20, 15, 0);
        boosts.tickEvents();
        assert.equal(boosts.activeEvents()[0]?.left, 45 * 60);
        boosts.stopEvent("sell", false);

        // UTC+2: "20:00" means 18:00 UTC.
        boosts.setEvCfg({ tz: 2 });
        T = Date.UTC(2026, 9, 6, 18, 0, 0);
        boosts.tickEvents();
        assert.equal(boosts.eventValue("sell"), 2, "fires at 20:00 server time = 18:00 UTC");
        boosts.stopEvent("sell", false);
        boosts.deleteScheduleEntry(entry.id);
        boosts.setEvCfg({ tz: 0 });
        T = Date.UTC(2026, 9, 7, 12, 0, 0);
    });

    // -------------------------------------------------------------------------------------------
    test("prestige: top rank only, resets rank and money, multiplies sales, and the tag composes with rank + nickname + team", async () => {
        const p = __harness.addPlayer({ name: "Prester" });
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        assert.equal(prestige.prestigeCheck(p).ok, false, "not on the top rank yet");

        ranks.setPlayerRank(p, "legend");
        setMoney(p, 1000000);
        assert.ok(teams.createTeam(p, "Prestige Pals", "PP").ok);
        assert.ok(nick.setNick(p, "Presto", admin).ok, "an admin gives the nickname (/nick is for admins and nick-allowed chat ranks)");

        __uiHarness.pick(p, "§d§lPrestige to P1");
        __uiHarness.respond(p, { selection: 1 }); // confirm
        await prestige.openPrestige(p, undefined);
        noUnanswered();

        assert.equal(ranks.getRank(p).id, "rookie", "back to the first rank");
        assert.equal(getMoney(p), 0, "money reset (keep 0% by default)");
        assert.equal(prestige.prestigeLevel(p), 1);
        assert.equal(sellMultiplier(p), 1.1, "rookie x1.0 times the P1 bonus of +0.1");
        assert.equal(getModule("server").hud(p).prestige, 1);
        assert.equal(p.nameTag, "§d[P1]§r §7[Rookie]§r Presto§r §8[§bPP§8]§r");

        // keep 50%, and the max setting stops a second prestige past P2
        __uiHarness.pick(admin, "Settings");
        __uiHarness.respond(admin, { formValues: [true, 2, "0.1", 50, "§d[P{level}]§r "] });
        __uiHarness.respond(admin, { canceled: true });
        await prestige.openPrestigeAdmin(admin, undefined);
        noUnanswered();
        ranks.setPlayerRank(p, "legend");
        setMoney(p, 1000);
        assert.equal(prestige.doPrestige(p).ok, true);
        assert.equal(getMoney(p), 500, "50% kept");
        ranks.setPlayerRank(p, "legend");
        const third = prestige.doPrestige(p);
        assert.equal(third.ok, false);
        assert.match(third.error, /highest prestige/);
    });

    // -------------------------------------------------------------------------------------------
    test("nicknames: the rules, chat-rank gating, impersonation, admin nicks and clears (also offline)", () => {
        const bad = ["§4[Owner]", "Bob\nAdmin", "Big_Mod", "   ", "x".repeat(17), "ab", "héllo", "<script>", "Bob the Builder", "§aGreen"];
        for (const raw of bad) assert.equal(nick.sanitizeNick(raw).ok, false, `should refuse ${JSON.stringify(raw)}`);
        assert.deepEqual(nick.sanitizeNick("  Bob_the_Builder "), { ok: true, value: "Bob_the_Builder" }, "trimmed, underscores kept");
        assert.equal(nick.sanitizeNick("Modesty").ok, true, "a word that merely starts with mod is fine");
        assert.equal(nick.sanitizeNick("Owner", { trusted: true }).ok, true, "an admin may use a staff word");
        assert.equal(nick.sanitizeNick("§4Owner", { trusted: true }).ok, false, "but never colour codes");

        const rook = __harness.addPlayer({ name: "Rook1" });
        __harness.fireAfter("playerSpawn", { player: rook, initialSpawn: true });
        const denied = nick.setNick(rook, "Cool");
        assert.equal(denied.ok, false);
        assert.match(denied.error, /admins and Media/);
        ranks.setPlayerRank(rook, "legend");
        assert.equal(nick.setNick(rook, "Cool").ok, false, "a progression rank does not unlock /nick - a chat rank does");
        assert.ok(chatranks.giveChatRank(rook, "Media", admin).ok);
        assert.ok(nick.setNick(rook, "Cool").ok);
        assert.ok(rook.nameTag.includes(" Cool§r") && !rook.nameTag.includes("~"), rook.nameTag);
        assert.equal(nick.setNick(rook, "Boss").ok, false, "cannot take an online player's name");
        assert.equal(nick.setNick(admin, "Cool", admin).ok, false, "cannot take someone's nickname");

        __harness.runCommand(rook, "nick Hacker Boss");
        __harness.runTicks(1);
        assert.equal(nick.getNick(admin), undefined, "a player cannot nick someone else");
        __harness.runCommand(admin, "nick Buddy Rook1");
        __harness.runTicks(1);
        assert.equal(nick.getNick(rook), "Buddy", "an admin can");
        __harness.runCommand(rook, "nick reset");
        __harness.runTicks(1);
        assert.equal(nick.getNick(rook), undefined);

        assert.ok(nick.setNick(rook, "Again").ok);
        __harness.removePlayer(rook);
        assert.ok(nick.clearNick(rook.id), "cleared while offline");
        __harness.rejoinPlayer(rook);
        __harness.fireAfter("playerSpawn", { player: rook, initialSpawn: true });
        assert.ok(!rook.nameTag.includes("Again") && rook.nameTag.includes("Rook1"), rook.nameTag);
    });

    // -------------------------------------------------------------------------------------------
    test("custom menu: built in the editor, a button runs a command, opens a sub-menu, rank lock, player menu and bound item", async () => {
        // Build "info" through the form builder: new menu -> Buttons -> add a command button.
        __uiHarness.pick(admin, "§a+ New menu");
        __uiHarness.respond(admin, { formValues: ["§bInfo", "info"] });
        __uiHarness.pick(admin, "Buttons (0)");
        __uiHarness.pick(admin, "§a+ Add button");
        __uiHarness.respond(admin, { formValues: ["Get Bread", 0, 0, 0, ""] }); // text, icon, "Run commands", no lock, no message
        __uiHarness.respond(admin, { formValues: ["give {player} bread 1", "", "", ""] });
        __uiHarness.respond(admin, { canceled: true }); // the button list re-opens
        await cmEdit.openMenusAdmin(admin, undefined);
        noUnanswered();
        const info = cm.getCustomMenu("info");
        assert.ok(info, "menu created");
        assert.deepEqual(info.buttons[0].commands, ["give {player} bread 1"]);

        const data = cm.menusData();
        data.sub = { id: "sub", title: "Sub", body: "", icon: "", player: false, group: "server", buttons: [{ text: "Sub Cmd", type: "command", commands: ["say sub {player}"] }] };
        info.buttons.push({ text: "More", type: "menu", target: "sub" });
        info.buttons.push({ text: "VIP", type: "command", commands: ["give {player} diamond 64"], rank: "legend" });
        info.player = true;
        info.group = "server";
        cm.saveMenus();

        const tapper = __harness.addPlayer({ name: "Tapper" });
        __harness.fireAfter("playerSpawn", { player: tapper, initialSpawn: true });

        ran.length = 0;
        __uiHarness.pick(tapper, "Get Bread");
        await cm.openCustomMenu(tapper, "info", undefined);
        assert.deepEqual(ran, ['give "Tapper" bread 1'], "the button ran its command as the server");

        ran.length = 0;
        __uiHarness.pick(tapper, "More");
        __uiHarness.pick(tapper, "Sub Cmd");
        await cm.openCustomMenu(tapper, "info", undefined);
        assert.deepEqual(ran, ['say sub "Tapper"'], "the sub-menu opened and its button worked");

        ran.length = 0;
        __uiHarness.pick(tapper, "VIP\n§c(Legend§r§c rank)");
        __uiHarness.respond(tapper, { canceled: true }); // locked: the menu re-opens
        await cm.openCustomMenu(tapper, "info", undefined);
        assert.deepEqual(ran, [], "a rank-locked button does nothing for a rookie");
        assert.ok(tapper.messages.some((m) => m.includes("needs the Legend")));

        // Reachable from the player menu (Warps & Info, the old "server" group -> the menu's title).
        ran.length = 0;
        __uiHarness.pick(tapper, "§lWarps & Info§r\n§8warps, stats, rules");
        __uiHarness.pick(tapper, "§bInfo");
        __uiHarness.pick(tapper, "Get Bread");
        await openPlayerMenu(tapper);
        noUnanswered();
        assert.deepEqual(ran, ['give "Tapper" bread 1'], "opened through the player menu");

        // Bound item: the admin binds a stick, hands it over, and using it opens the menu.
        inv(admin).setItem(admin.selectedSlotIndex, new ItemStack("minecraft:stick", 1));
        assert.ok(cm.bindHeldItem(admin, "info").ok);
        const stick = inv(admin).getItem(admin.selectedSlotIndex);
        assert.equal(stick.getLore().at(-1), "§8#menu:info", "hidden last lore line");
        ran.length = 0;
        __uiHarness.pick(tapper, "Get Bread");
        const ev = __harness.fireBefore("itemUse", { source: tapper, itemStack: stick });
        assert.equal(ev.cancel, true, "the item use is taken over");
        __harness.runTicks(1);
        await flush();
        noUnanswered();
        assert.deepEqual(ran, ['give "Tapper" bread 1'], "opened from the bound item");
        assert.ok(cm.unbindHeldItem(admin));
        assert.equal(cm.menuIdOnItem(inv(admin).getItem(admin.selectedSlotIndex)), undefined);

        // /cmenu: a menu that is not public (not in the player menu, "open" off) cannot be typed open.
        __harness.runCommand(tapper, "cmenu sub");
        __harness.runTicks(1);
        assert.ok(tapper.messages.some((m) => m.includes("cannot be opened with /cmenu")), "sub is item/NPC/button only");
        ran.length = 0;
        __uiHarness.pick(tapper, "Get Bread");
        __harness.runCommand(tapper, "cmenu info");
        __harness.runTicks(1);
        await flush();
        noUnanswered();
        assert.deepEqual(ran, ['give "Tapper" bread 1'], "a player-menu menu can be opened by id");
    });

    // -------------------------------------------------------------------------------------------
    test("audit log records every change with its reason, alerts admins over the threshold, top earners of 24h", async () => {
        audit.clearAudit();
        const earner = __harness.addPlayer({ name: "Earner" });
        const other = __harness.addPlayer({ name: "Other" });
        addMoney(earner, 500);
        setMoney(earner, 400, "fine");
        addMoney(other, 900);

        const mine = audit.entriesFor("Earner");
        assert.equal(mine.length, 2);
        assert.deepEqual(mine.map((e) => [e[3], e[4], e[5]]), [[500, 500, ""], [-100, 400, "fine"]]);

        // The threshold is set through the settings form.
        __uiHarness.pick(admin, "Settings");
        __uiHarness.respond(admin, { formValues: [true, "500", "10k"] });
        __uiHarness.respond(admin, { canceled: true });
        await audit.openAuditAdmin(admin, undefined);
        noUnanswered();
        assert.equal(audit.auditCfg().alertAt, 10000);
        const seen = admin.messages.length;
        addMoney(earner, 9000);
        assert.ok(!admin.messages.slice(seen).some((m) => m.includes("Eco Alert")), "below the threshold: quiet");
        addMoney(earner, 25000);
        assert.ok(admin.messages.slice(seen).some((m) => m.includes("Eco Alert") && m.includes("Earner")), "large change alerts admins");
        assert.ok(!earner.messages.some((m) => m.includes("Eco Alert")), "players never see alerts");

        T += 25 * 3600 * 1000; // yesterday's entries age out of the 24h window
        addMoney(other, 50);
        assert.deepEqual(audit.topEarners().map((r) => [r.name, r.total]), [["Other", 50]]);
        T -= 25 * 3600 * 1000;
        assert.deepEqual(audit.topEarners().map((r) => r.name).slice(0, 2), ["Earner", "Other"]);

        // The /ecolog viewer opens without error.
        __uiHarness.respond(admin, { canceled: true });
        __harness.runCommand(admin, "ecolog Earner");
        __harness.runTicks(1);
        await flush();
        noUnanswered();
    });

    test("nothing above threw or logged a [SkyGen] failure", () => {
        __harness.runTicks(40);
        assert.deepEqual(__harness.getExceptions().map(String), []);
        const bad = __harness.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception)/i.test(w));
        assert.deepEqual(bad, []);
    });

    await run();
}

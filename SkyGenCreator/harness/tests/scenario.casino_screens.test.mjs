// Scenario tests for the casino's screens: the chip screen every game uses (askBet), the Casino lobby,
// My Casino Stats / Top Winners, Admin > Casino Settings and /casino. Every button line is held to 24
// characters (lib.mjs run() fails any form that breaks the rule; the lists are also checked here).
// Stand-in games come from casino_lib.mjs; the money rules are scenario.casino_core. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_screens.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

if (!existsSync(fileURLToPath(new URL("../../BP/scripts/casino/core.js", import.meta.url)))) {
    test("SKIP casino screens (no BP/scripts/casino/core.js yet)", () => {});
    await run();
} else {
    const L = await import("./casino_lib.mjs");
    const { H, ui, opened, shown, player, tick, plain, first, said, fresh, clean, formOf, assertLines, indexOf } = L;
    const { casino, admin } = await L.setupCasino();

    const chips = (f) => f.buttons.map((b) => plain(b.text ?? b).replace("\n", " "));

    test("askBet: the chip screen (grid4: min, presets from the balance, all in, Custom), one tap returns the chip, typed and refused amounts, close", async () => {
        fresh();
        const p = player("Asker", 1000);
        const f = await formOf(p, () => casino.askBet(p, "tdice"));
        assertLines(f, "askBet");
        assert.equal(L.layoutOf(f), "grid4", "drawn as a chip grid");
        assert.equal(L.titleOf(f), "§lTest Dice - Bet");
        assert.deepEqual(chips(f), ["$10 min", "$50 5%", "$100 10%", "$250 25%", "$1,000 all in", "Custom type it", "Close"], "1% ($10) is the minimum already");
        ui.respond(p, { selection: L.chipIndex(f, 250) });
        assert.equal(await casino.askBet(p, "tdice"), 250, "one tap on a chip is the bet");

        ui.respond(p, { selection: indexOf(f, "Custom") });
        ui.respond(p, { formValues: ["0.5k"] });
        assert.equal(await casino.askBet(p, "tdice"), 500, "typed, with shorthand");

        shown.length = 0;
        ui.respond(p, { selection: indexOf(f, "Custom") });
        ui.respond(p, { formValues: ["1.5k"] });
        ui.respond(p, { canceled: true });
        assert.equal(await casino.askBet(p, "tdice"), undefined, "closed after the refusal");
        assert.match(plain(shown.at(-1).body), /You need \$1,500 for that bet/, "the refusal is shown on the bet screen");
        ui.respond(p, { selection: indexOf(f, "Custom") });
        ui.respond(p, { formValues: ["lots"] });
        ui.respond(p, { selection: indexOf(f, "Close") });
        assert.equal(await casino.askBet(p, "tdice"), undefined);
        assert.match(plain(shown.at(-1).body), /"lots" is not an amount/);
        clean("askBet");
    });

    test("askBet: last bet, x2 and half come first; max caps the presets; extra tiles and lines; too poor to play; closed game", async () => {
        fresh();
        const p = player("Again", 1000);
        assert.ok(casino.takeBet(p, "tdice", 40).ok);
        casino.settle(p, "tdice", 40, 0, "lost");
        assert.equal(casino.lastBet(p, "tdice"), 40);
        let backs = 0;
        const f = await formOf(p, () => casino.askBet(p, "tdice", () => backs++));
        assert.deepEqual(chips(f), ["$40 last bet", "$80 x2", "$20 half", "$10 min", "$25 5%", "$50 10%", "$200 25%", "$960 all in", "Custom type it", "« Back"]);
        ui.respond(p, { selection: 0 });
        assert.equal(await casino.askBet(p, "tdice", () => backs++), 40, "the last bet is one tap");
        ui.respond(p, { selection: f.buttons.length - 1 });
        assert.equal(await casino.askBet(p, "tdice", () => backs++), undefined);
        assert.equal(backs, 1, "Back ran the caller's back");

        let rules = 0;
        const extra = { how: "§7Roll a six.", tiles: [{ text: "§lRules\n§7how to play", run: () => rules++ }] };
        const fx = await formOf(p, () => casino.askBet(p, "tdice", undefined, "§cnope", extra));
        assert.deepEqual(chips(fx).slice(-3), ["Custom type it", "Rules how to play", "Close"]);
        assert.match(plain(fx.body), /nope\nRoll a six\./);
        ui.respond(p, { selection: indexOf(fx, "Rules") });
        assert.equal(await casino.askBet(p, "tdice", undefined, undefined, extra), undefined, "an extra tile is not a bet");
        assert.equal(rules, 1, "and it ran");

        const rich = player("Rich", 5000000);
        const f2 = await formOf(rich, () => casino.askBet(rich, "tdice"));
        assert.deepEqual(chips(f2), ["$10 min", "$50K 1%", "$250K 5%", "$500K 10%", "$1M max", "Custom type it", "Close"], "25% (over the maximum) is left out");
        const poor = player("Poor", 5);
        const f3 = await formOf(poor, () => casino.askBet(poor, "tdice"));
        assert.deepEqual(f3.buttons.map((b) => plain(b.text)), ["Close"]);
        assert.match(plain(f3.body), /You need at least \$10 to play/);
        casino.setGameCfg("tdice", { enabled: false });
        assert.equal(await casino.askBet(p, "tdice"), undefined, "a closed game shows no bet screen");
        assert.ok(said(p, /Test Dice is closed/));
        casino.setGameCfg("tdice", { enabled: true });
        assert.deepEqual([123, 260, 2100, 0.37, 7, 50000, 0, -5].map(casino.chipValue), [100, 250, 2000, 0.25, 5, 50000, 0, 0], "chip values");
        clean("askBet 2");
    });

    test("the Casino lobby (grid3) has a tile per open game and the stats pages; closed games are hidden; a game opens through open()", async () => {
        fresh();
        const p = player("Lister", 1000);
        const f = await formOf(p, () => casino.openCasino(p));
        assertLines(f, "casino list");
        assert.equal(L.layoutOf(f), "grid3", "drawn as game tiles");
        const names = casino.listGames().map((g) => g.name);
        assert.deepEqual(f.buttons.map((b) => first(b.text)), [...names, "My Stats", "Top Wins"]);
        for (const n of ["Test Dice", "Test Mines", "Test Plain", "High Roller", "Coinflip"]) assert.ok(names.includes(n), n);
        assert.equal(f.buttons[indexOf(f, "Test Dice")].icon, "textures/items/paper");
        casino.setGameCfg("tplain", { enabled: false });
        const f2 = await formOf(p, () => casino.openCasino(p));
        assert.ok(!f2.buttons.some((b) => first(b.text) === "Test Plain"), "a closed game is hidden");
        casino.setCasinoCfg({ enabled: false });
        const f3 = await formOf(p, () => casino.openCasino(p));
        assert.deepEqual(f3.buttons.map((b) => first(b.text)), ["My Stats", "Top Wins"]);
        assert.match(plain(f3.body), /casino is closed/);
        casino.setCasinoCfg({ enabled: true });
        casino.setGameCfg("tplain", { enabled: true });

        opened.length = 0;
        ui.respond(p, { selection: indexOf(f, "Test Dice") });
        await casino.openCasino(p);
        assert.deepEqual(opened, [["tdice", p.name]]);
        casino.setGameCfg("tdice", { enabled: false });
        let backs = 0;
        await casino.openGame(p, "tdice", () => backs++);
        assert.deepEqual([opened.length, backs], [1, 1], "a closed game does not open; back instead");
        casino.setGameCfg("tdice", { enabled: true });
        clean("list");
    });
    test("My Casino Stats and Top Winners open from the Casino list", async () => {
        fresh();
        const p = player("Pages", 1000);
        assert.ok(casino.takeBet(p, "tdice", 100).ok);
        casino.settle(p, "tdice", 100, 300, "a six");
        const list = await formOf(p, () => casino.openCasino(p));
        ui.respond(p, { selection: indexOf(list, "My Stats") });
        ui.respond(p, { canceled: true });
        await casino.openCasino(p);
        const mine = shown.find((x) => x.title === "My Casino Stats");
        assert.ok(mine, "My Casino Stats opened");
        assert.match(plain(mine.body), /Rounds played: 1/);
        assert.match(plain(mine.body), /Biggest win: \$300 on Test Dice \(3x\)/);
        assert.match(plain(mine.body), /Test Dice: \$100 -> \$300 \(a six\)/);
        ui.respond(p, { selection: indexOf(list, "Top Wins") });
        ui.respond(p, { canceled: true });
        await casino.openCasino(p);
        const top = shown.find((x) => x.title === "Top Winners");
        assert.ok(top && plain(top.body).includes(`${p.name} +$200`), "the winner is on Top Winners with their net");
        clean("pages");
    });

    test("settings: validation, and Casino Settings saves the casino's switches and each game's on/off, min/max and RTP", async () => {
        fresh();
        const bad = [
            [{ minBet: 0 }, /minimum bet/],
            [{ minBet: 100, maxBet: 50 }, /maximum bet must be at least/],
            [{ rtp: 49 }, /RTP must be 50 - 100/],
            [{ rtp: 101 }, /RTP must be/],
            [{ maxBet: 1e15 }, /more than the economy/],
        ];
        for (const [patch, re] of bad) assert.match(casino.setGameCfg("tdice", patch).error, re);
        assert.equal(casino.setGameCfg("nope", {}).ok, false);
        assert.match(casino.setCasinoCfg({ timeoutMin: 0 }).error, /1 - 120/);
        assert.match(casino.setCasinoCfg({ broadcastAt: -1 }).error, /0 or more/);
        assert.deepEqual(casino.gameCfg("tdice"), { enabled: true, minBet: 10, maxBet: 1000000, rtp: 97, edge: 0.03 }, "nothing saved");

        const adm = player("CasinoAdmin", 0, true);
        const f = await formOf(adm, () => admin.openCasinoAdmin(adm));
        assertLines(f, "casino admin");
        assert.equal(plain(f.buttons[indexOf(f, "Test Dice")].text), "Test Dice\non $10-$1.00M 97%");
        assert.equal(plain(f.buttons[indexOf(f, "Coinflip")].text), "Coinflip\nlisted, set in Market");
        ui.respond(adm, { selection: indexOf(f, "General") });
        ui.respond(adm, { formValues: [true, "250k", "15"] });
        ui.respond(adm, { selection: indexOf(f, "Test Dice") });
        ui.respond(adm, { formValues: [true, "20", "5k", "95.5%"] });
        ui.respond(adm, { selection: indexOf(f, "Coinflip") });
        ui.respond(adm, { formValues: [false] });
        ui.respond(adm, { canceled: true });
        await admin.openCasinoAdmin(adm);
        await tick();
        assert.deepEqual([casino.casinoCfg().broadcastAt, casino.casinoCfg().timeoutMin], [250000, 15]);
        assert.deepEqual(casino.gameCfg("tdice"), { enabled: true, minBet: 20, maxBet: 5000, rtp: 95.5, edge: 0.045 });
        assert.equal(casino.gameCfg("coinflip").enabled, false, "Coinflip hidden from the casino");
        const f2 = await formOf(adm, () => casino.openCasino(adm));
        assert.ok(!f2.buttons.some((b) => first(b.text) === "Coinflip"));

        ui.respond(adm, { selection: indexOf(f, "Test Dice") });
        ui.respond(adm, { formValues: [true, "500", "100", "97"] });
        ui.respond(adm, { canceled: true });
        await admin.openCasinoAdmin(adm);
        assert.ok(said(adm, /maximum bet must be at least the minimum/), "a bad edit is refused with the reason");
        assert.equal(casino.gameCfg("tdice").minBet, 20, "and saves nothing");

        const nobody = player("NotAdmin", 0);
        await admin.openCasinoAdmin(nobody);
        assert.ok(said(nobody, /Admins only/));
        casino.setGameCfg("tdice", { minBet: 10, maxBet: 1000000, rtp: 97 });
        casino.setGameCfg("coinflip", { enabled: true });
        casino.setCasinoCfg({ broadcastAt: 100000, timeoutMin: 10 });
        clean("settings");
    });

    test("/casino opens the list or one game (by id or name); an unknown game is explained", async () => {
        fresh();
        const p = player("Cmd", 1000);
        const cmd = async (text) => {
            H.runCommand(p, text);
            H.runTicks(1);
            await tick();
        };
        ui.respond(p, { canceled: true });
        await cmd("/casino");
        assert.deepEqual([L.layoutOf(shown.at(-1)), L.titleOf(shown.at(-1))], ["grid3", "§lCasino"]);
        opened.length = 0;
        await cmd("/casino tdice");
        await cmd('/casino "test mines"');
        assert.deepEqual(opened, [["tdice", p.name], ["tmines", p.name]]);
        await cmd("/casino roulette");
        assert.ok(said(p, /no casino game "roulette"/));
        clean("command");
    });

    test("every menu in the lobby, the chips and the table games is drawn as a casino GUI (casinoTitle); only the typed-amount modals are plain", () => {
        const plainOk = new Set(['"Your bet"', '"Dice target"']); // modal forms: the resource pack leaves those alone
        for (const file of ["core", "slots", "dice", "hilo", "blackjack", "craps"]) {
            const src = readFileSync(new URL(`${L.S}casino/${file}.js`, import.meta.url), "utf8");
            const titles = [...src.matchAll(/\btitle: ([^,\n]+)/g)].map((x) => x[1].trim());
            assert.ok(titles.length > 0, `${file}.js has screens`);
            for (const t of titles) assert.ok(/^casinoTitle\(|^TITLE$/.test(t) || plainOk.has(t), `${file}.js: title ${t} has no casino GUI marker`);
        }
    });

    await run();
}

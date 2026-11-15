// Form text rules: button lines that fit the screen and colours that can be read on the dark forms.
// Covers the helpers in BP/scripts/core/ui.js (visibleLength, darkText, clip, buttonText and their
// use in menu/modal/confirm), the mock's recording that lib.mjs run() turns into failures, and a
// static scan of every button / title / label literal in BP/scripts (formtext_lib.mjs), so menus no
// scenario opens are held to the same budget.
// Not covered: how wide a line really is in game (bold letters are a pixel wider than plain ones,
// and a button without an icon has a little more room) - the budget is a character count.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";
import { ActionFormData, __uiHarness as ui } from "../mock/server-ui.js";
import * as ft from "./formtext_lib.mjs";

__harness.setBasePhase("normal");
const { BUTTON_LINE_MAX, BUTTON_TRIM_AT, DARK_SWAPS, visibleLength, darkText, clip, buttonText, menu, modal, confirm } = await import(
    "../../BP/scripts/core/ui.js"
);

const p = __harness.addPlayer({ name: "Reader" });
// The declaration of the form `open` shows (discover() cancels it without using the answer queue).
const lastForm = async (open) => {
    const seen = ui.discover(p);
    const done = open();
    const declared = await seen;
    await done;
    return declared;
};

test("one set of rules everywhere: core/ui.js, the mock and the static scan agree", () => {
    assert.equal(BUTTON_LINE_MAX, 24, "the line every button is written to");
    assert.equal(BUTTON_TRIM_AT, 32, "the game-side safety net only cuts past this");
    assert.equal(ui.FORM_TEXT_BUDGET, BUTTON_LINE_MAX);
    assert.equal(ft.BUTTON_BUDGET, BUTTON_LINE_MAX);
    assert.deepEqual(ui.DARK_SWAPS, DARK_SWAPS);
    assert.deepEqual(DARK_SWAPS, { 0: "7", 8: "7", 1: "9", 4: "c", 5: "d" });
});

test("visibleLength counts what is drawn: colour and format codes are free", () => {
    assert.equal(visibleLength("§a§lSell All§r"), 8);
    assert.equal(visibleLength("plain"), 5);
    assert.equal(visibleLength("§"), 0, "a lone § at the end is swallowed too");
    assert.equal(visibleLength("a·b"), 3);
    assert.equal(ft.visibleLength("§a§lSell All§r"), 8, "the harness measures the same way");
});

test("darkText swaps the colours a dark form cannot show and leaves every other code alone", () => {
    assert.equal(darkText("§8sell all your gen items"), "§7sell all your gen items");
    assert.equal(darkText("§0a§8b§1c§4d§5e"), "§7a§7b§9c§cd§de");
    assert.equal(darkText("§7a§ab§lc§rd§2e§3f§6g§9h§ci§dj§ek§fl"), "§7a§ab§lc§rd§2e§3f§6g§9h§ci§dj§ek§fl");
    assert.equal(darkText("5 x 8 = 40, §§8"), "5 x 8 = 40, §§8", "codes pair up from the left: §§ is the code, 8 is text");
    assert.equal(darkText(undefined), undefined);
    assert.equal(darkText("Under 3% of the damage, +20%"), "Under 3%% of the damage, +20%%", "the game drops a lone %: %% shows one");
    assert.equal(buttonText("Bet 25%\n§8of your balance"), "Bet 25%%\n§7of your balance");
    const raw = { rawtext: [{ text: "§8x" }] };
    assert.equal(darkText(raw), raw, "a RawMessage passes through untouched");
});

test("clip cuts a line to 24 on purpose; buttonText only cuts past 32", () => {
    const fits = "§a§lSell All§r §7(23 chars....)";
    assert.equal(clip(fits), fits);
    assert.equal(clip("abcdefghijklmnopqrstuvwxyz"), "abcdefghijklmnopqrstu...");
    assert.equal(clip("abcdefgh ijklmnop", 12), "abcdefgh...", "no space left dangling before the dots");
    const cut = clip("§lReallylongplayername_and_more§r §7- Level 12");
    assert.ok(visibleLength(cut) <= 24 && cut.endsWith("..."), cut);
    assert.ok(cut.startsWith("§lReallylongplayername"), "colour codes before the cut are kept");

    const thirty = "a line of exactly thirty chars";
    assert.equal(visibleLength(thirty), 30);
    assert.equal(buttonText(thirty), thirty, "25 to 32 characters pass: forms are wider than the budget");
    const [first, second] = buttonText("§lan extremely long gen name, far past the net§r\n§8Level 3").split("\n");
    assert.ok(visibleLength(first) <= 32 && first.endsWith("..."), first);
    assert.equal(second, "§7Level 3", "every line on its own, colours swapped");
});

test("menu(): title, body and buttons reach the form dark-safe; the chosen entry is the caller's own", async () => {
    ui.expectLong("Someone_With_A_Very_Long_Name"); // a name this long is the safety net's job
    const entry = { text: "§a§lSell All§r\n§8sell all your gen items", run: () => undefined };
    const declared = await lastForm(() =>
        menu(p, {
            title: "§8Shop",
            body: "§0dark body §4red",
            buttons: [entry, { text: "Someone_With_A_Very_Long_Name_Here_And_More\n§8online" }],
            closeText: "§5Close",
        }),
    );
    assert.equal(declared.title, "§7Shop");
    assert.equal(declared.body, "§7dark body §cred");
    assert.deepEqual(
        declared.buttons.map((b) => b.text),
        ["§a§lSell All§r\n§7sell all your gen items", "Someone_With_A_Very_Long_Name...\n§7online", "§dClose"],
    );
    ui.pick(p, "§a§lSell All§r\n§8sell all your gen items"); // written with the source colour
    const chosen = await menu(p, { title: "Shop", buttons: [entry] });
    assert.equal(chosen, entry, "menu() resolves to the caller's entry, text untouched");
});

test("modal(): labels, options and placeholders are swapped; a default value comes back exactly as typed", async () => {
    const fields = [
        { key: "name", type: "text", label: "§8Server name", placeholder: "§8My Server", value: "§8[§bSky§8]" },
        { key: "mode", type: "dropdown", label: "Mode", options: ["§8off", "§aon", "§1blue"] },
        { key: "on", type: "toggle", label: "§0Enabled" },
        { key: "n", type: "slider", label: "§8Count", min: 1, max: 5 },
    ];
    const declared = await lastForm(() => modal(p, { title: "§8Settings", fields, submit: "§8Save" }));
    assert.equal(declared.title, "§7Settings");
    assert.deepEqual(
        declared.fields.map((f) => f.label),
        ["§7Server name", "Mode", "§7Enabled", "§7Count"],
    );
    assert.equal(declared.fields[0].placeholder, "§7My Server");
    assert.equal(declared.fields[0].defaultValue, "§8[§bSky§8]", "the player's own text is never rewritten");
    assert.deepEqual(declared.fields[1].items, ["§7off", "§aon", "§9blue"]);
    assert.equal(declared.submit, "§7Save");
});

test("confirm(): title, body and both buttons are dark-safe", async () => {
    const declared = await lastForm(() => confirm(p, "§8Delete?", "§8This cannot be undone.", "§4Delete", "§8Keep"));
    assert.equal(declared.title, "§7Delete?");
    assert.equal(declared.body, "§7This cannot be undone.");
    assert.equal(declared.button1, "§7Keep");
    assert.equal(declared.button2, "§cDelete");
});

test("the mock records what breaks the rules: a line over 24, and a form built around the helpers", async () => {
    ui.takeFormTextViolations();
    await lastForm(() => menu(p, { title: "Shop", buttons: [{ text: "Sell All\n§8sell everything from your gens" }] }));
    const bypass = new ActionFormData().title("§8Raw").button("§1a button line that is far too long");
    await lastForm(() => bypass.show(p));
    const found = ui.takeFormTextViolations();
    assert.deepEqual(
        found.map((v) => `${v.kind}:${v.where}:${v.form}`).sort(),
        ["dark:button:§8Raw", "dark:title:§8Raw", "long:button:Shop", "long:button:§8Raw"],
    );
    const long = found.find((v) => v.form === "Shop");
    assert.equal(long.text, "§7sell everything from your gens", "the line as drawn");
    assert.match(ft.describe({ ...long, caller: ft.callerOf(long.stack) }), /30 characters, over 24.*write it shorter/);
    assert.equal(ft.callerOf(long.stack)?.rel, undefined, "built here in the harness, not by a pack file");
    assert.deepEqual(ui.takeFormTextViolations(), [], "taking the list empties it");
});

test("problems are pinned on the pack file that made them, and the areas being reworked elsewhere are only reported", () => {
    const stack = [
        "Error",
        "    at menu (file:///C:/x/skygen/BP/scripts/core/ui.js:120:5)",
        "    at async openShop (file:///C:/x/skygen/BP/scripts/eco/shop.js?sgreload=2:236:9)",
    ].join("\n");
    assert.deepEqual(ft.callerOf(stack), { rel: "eco/shop.js", line: 236 });
    assert.equal(ft.callerOf("Error\n    at x (node:internal/y:1:1)"), null);
    assert.equal(ft.isElsewhere("gens/menu.js"), false, "every area is checked now");
    assert.equal(ft.isElsewhere("eco/genshop.js"), false);
    assert.equal(ft.isElsewhere("cinema/editor.js"), false, "cinema/ was cleared and is checked now");
    assert.equal(ft.isElsewhere("eco/shop.js"), false);
    assert.equal(ft.ownedElsewhere({ caller: { rel: "gens/menu.js", line: 1 }, text: "x" }), false);
    assert.equal(ft.ownedElsewhere({ caller: { rel: "menus.js", line: 1 }, text: "nothing like this is in the pack" }), false);
});

test("every form in the pack is built by core/ui.js, so none can skip the colour swap or the safety net", () => {
    const direct = [...ft.scriptSources()]
        .filter(([rel, src]) => rel !== "core/ui.js" && /\b(ActionFormData|ModalFormData|MessageFormData)\b/.test(src))
        .map(([rel]) => rel);
    assert.deepEqual(direct, [], "build these forms with menu()/modal()/confirm() from core/ui.js");
    const src = readFileSync(new URL("../../BP/scripts/core/ui.js", import.meta.url), "utf8");
    for (const call of [".title(darkText(", ".body(darkText(", ".button(buttonText(", ".button1(buttonText(", ".button2(buttonText(", ".submitButton(buttonText("]) {
        assert.ok(src.includes(call), `core/ui.js should call ${call}`);
    }
});

test("static scan: every fixed button line, form title and modal label in BP/scripts is within its budget", () => {
    const found = ft.scanSources();
    for (const f of found.filter((x) => x.elsewhere)) {
        console.log(`# form text (left to that area's owner): ${f.rel}:${f.line} ${f.role} ${f.length}/${f.budget} ${JSON.stringify(f.text)}`);
    }
    const mine = found.filter((x) => !x.elsewhere).map((f) => `${f.rel}:${f.line} ${f.role} ${f.length}/${f.budget} ${JSON.stringify(f.text)}`);
    assert.deepEqual(mine, [], `rewrite these shorter:\n${mine.join("\n")}`);
});

test("the scanner reads the shapes the pack uses: ternaries, templates, concatenation and regexes", () => {
    const toks = ft.tokenize('const a = { text: on ? "§aOn\\n§8short" : `Off ${n}\\n§8x` + "y", title: /re/.test(s) };');
    assert.ok(toks.some((t) => t.t === "tpl"));
    assert.ok(toks.some((t) => t.t === "regex"));
    assert.equal(toks.find((t) => t.t === "str").v, "§aOn\n§8short");
});

await run();

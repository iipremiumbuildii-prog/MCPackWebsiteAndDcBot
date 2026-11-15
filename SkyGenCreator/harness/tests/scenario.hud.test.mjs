// Scenario tests for hud/: the title-based scoreboard panel, its action-bar fallback, the RP/BP
// marker contract, and the Scoreboard Creator menus. Run:
//   node --import ./harness/register.mjs harness/tests/scenario.hud.test.mjs
// NOT covered: the vanilla objective sidebar's rotate mode.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

const { getModule } = await import("../../BP/scripts/core/modules.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { DEFAULTS, setSetting, settings } = await import("../../BP/scripts/core/settings.js");
const { MARKER, POSITIONS, renderLines } = await import("../../BP/scripts/hud/hud.js");
const { CATEGORIES, helpText, statsIn } = await import("../../BP/scripts/hud/catalog.js");
const { KD_LINE } = await import("../../BP/scripts/hud/index.js");
await import("../../BP/scripts/eco/index.js");
const { fillKd, KD_WIDEST, kdShort } = await import("../../BP/scripts/hud/values.js");
const { textPx } = await import("../../BP/scripts/hud/font.js");
const { BOARD_SEPARATOR, COLORS, PRESETS, statLine } = await import("../../BP/scripts/hud/presets.js");
const { setStat } = await import("../../BP/scripts/core/stats.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
getModule("hud").init();
getModule("eco").init();

const settle = () => __harness.runTicks(3);

test("the resource pack's HUD file looks for exactly the marker the script sends", () => {
    const path = fileURLToPath(new URL("../../RP/ui/hud_screen.json", import.meta.url));
    const hud = JSON.parse(readFileSync(path, "utf8"));
    const quoted = `'${MARKER}'`;
    const exprs = [
        hud.sg_sidebar.bindings[1].source_property_name,
        hud.sg_sidebar.controls[0].sg_sidebar_text.bindings[1].source_property_name,
        hud.hud_title_text.bindings[1].source_property_name,
    ];
    for (const e of exprs) assert.ok(e.includes(quoted), `expression must test for ${quoted}: ${e}`);
    assert.equal(hud.sg_sidebar.anchor_from, "right_middle");
    assert.equal(hud.sg_sidebar.anchor_to, "right_middle");
    assert.equal(hud.namespace, "hud");
    const inserted = hud.root_panel.modifications[0].value[0];
    assert.ok("sg_sidebar@hud.sg_sidebar" in inserted, "the panel must be inserted into root_panel");
});

test("every panel position has its own RP control, and the vanilla title hides for every marker", () => {
    const path = fileURLToPath(new URL("../../RP/ui/hud_screen.json", import.meta.url));
    const hud = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(POSITIONS[0].marker, MARKER, "the default position keeps the original marker");
    const markers = POSITIONS.map((p) => p.marker);
    // The RP tests "contains", so no marker may be a substring of another one.
    for (const a of markers) for (const b of markers) if (a !== b) assert.ok(!a.includes(b), `${a} must not contain ${b}`);
    const hide = hud.hud_title_text.bindings[1].source_property_name;
    const inserted = hud.root_panel.modifications[0].value.map((v) => Object.keys(v)[0]);
    for (const m of markers) {
        const q = `'${m}'`;
        assert.ok(hide.includes(`((#hud_title_text_string - ${q}) = #hud_title_text_string)`), `vanilla title must hide for ${q}`);
        const owners = Object.entries(hud).filter(([k, v]) => k !== "hud_title_text" && v?.bindings?.[1]?.source_property_name?.includes(q));
        assert.equal(owners.length, 1, `exactly one panel control shows for ${q}`);
        const [name, ctl] = owners[0];
        assert.equal(ctl.bindings[1].target_property_name, "#visible");
        const label = Object.values(ctl.controls[0])[0];
        assert.equal(label.bindings[1].source_property_name, `(#hud_title_text_string - ${q})`, `${name} strips its own marker`);
        assert.ok(inserted.includes(`${name}@hud.${name}`), `${name} must be inserted into root_panel`);
    }
    // The original control is untouched: right-middle, and still first in the insert list.
    assert.equal(inserted[0], "sg_sidebar@hud.sg_sidebar");
    assert.deepEqual(hud.sg_sidebar.offset, [-8, 0], "kept clear of rounded phone corners, where the owner saw the longest line clipped");
});

test("by default the scoreboard is sent as a TITLE with the marker, one line per hudLine, placeholders filled", () => {
    setSetting("hudLines", ["{server}", "Hi {player}, balance {currency}{money}"]);
    const p = __harness.addPlayer({ name: "Hudder", op: false });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(11); // hud.render runs every 10 ticks
    const text = String(p.hud.title ?? "");
    assert.ok(text.startsWith(MARKER), `title should start with the marker, got: ${text}`);
    assert.equal(text.split("\n").length, 2, "two hudLines -> two lines");
    assert.ok(text.includes("Hudder"), `expected the player's name, got: ${text}`);
    assert.ok(!/\{[a-z]+\}/i.test(text), `every {placeholder} should be substituted, got: ${text}`);
    assert.equal(p.hud.actionBar, undefined, "title mode must leave the action bar alone");
});

test("an unchanged board is not re-sent every pass, but is re-sent before the title can expire", () => {
    setSetting("hudLines", ["static line"]);
    const p = __harness.addPlayer({ name: "Steady", op: false });
    __harness.runTicks(11);
    assert.ok(p.hud.title, "first send");
    p.hud.title = undefined;
    __harness.runTicks(20);
    assert.equal(p.hud.title, undefined, "same text 20 ticks later: no resend yet");
    __harness.runTicks(40);
    assert.ok(String(p.hud.title).includes("static line"), "re-sent inside the stay duration so the panel never blinks out");
});

test("/sidebar turns the board off for that player and stops the sends", () => {
    const p = __harness.addPlayer({ name: "Toggler", op: false });
    __harness.runTicks(11);
    assert.ok(p.hud.title, "board showing before the toggle");
    __harness.runCommand(p, "sidebar");
    __harness.runTicks(12);
    p.hud.title = undefined;
    __harness.runTicks(60);
    assert.equal(p.hud.title, undefined, "no more titles once the player switched it off");
});

test("action-bar mode renders to the action bar instead", () => {
    setSetting("hudMode", "actionbar");
    const p = __harness.addPlayer({ name: "BarUser", op: false });
    __harness.runTicks(11);
    assert.ok(String(p.hud.actionBar).includes("static line"), "action bar should carry the board");
    assert.equal(p.hud.title, undefined, "and no title is sent");
    setSetting("hudMode", "title");
});

test("Scoreboard Creator: load a preset, add a stat, add a labelled text line", async () => {
    const admin = __harness.addPlayer({ name: "Boss", op: true });

    // Load a Preset -> PvP -> confirm -> back out
    ui.pick(admin, "Load a Preset");
    ui.pick(admin, "PvP\n§8Kills, KD and streak");
    ui.respond(admin, { selection: 1 }); // confirm
    ui.respond(admin, { canceled: true }); // creator root shown again
    __harness.runCommand(admin, "sbcreator");
    for (let i = 0; i < 8; i++) { settle(); await Promise.resolve(); }
    assert.equal(ui.takeUnansweredFailure(), null, "no unanswered form while loading a preset");
    const pvp = settings().hudLines;
    assert.ok(pvp.includes(KD_LINE) && pvp.some((l) => l.includes("{streak}")), `PvP preset should be loaded, got: ${JSON.stringify(pvp)}`);

    // + Add Stat: Money category -> Cash, no 2nd/3rd, custom label "Money", board colours, not
    // bold, always shown, at the end
    const before = settings().hudLines.length;
    ui.pick(admin, "§2+ Add Stat");
    ui.respond(admin, { selection: CATEGORIES.findIndex((c) => c.id === "money") });
    ui.respond(admin, { formValues: [0, 0, 0, "Money", 0, 0, false, false, before + 1] });
    ui.respond(admin, { canceled: true });
    __harness.runCommand(admin, "sbcreator");
    for (let i = 0; i < 8; i++) { settle(); await Promise.resolve(); }
    assert.equal(ui.takeUnansweredFailure(), null, "no unanswered form while adding a stat");
    const afterStat = settings().hudLines;
    assert.equal(afterStat.length, before + 1);
    assert.equal(afterStat.at(-1), "§6Money: §f{currency}{money}");

    // + Add Text: "Discord: abc123" at position 1 (top), board colours, not bold
    ui.pick(admin, "§2+ Add Text");
    ui.respond(admin, { formValues: ["Discord", "abc123", 0, 0, false, 1] });
    ui.respond(admin, { canceled: true });
    __harness.runCommand(admin, "sbcreator");
    for (let i = 0; i < 8; i++) { settle(); await Promise.resolve(); }
    assert.equal(ui.takeUnansweredFailure(), null, "no unanswered form while adding text");
    assert.equal(settings().hudLines[0], "§6Discord: §fabc123");

    // and the new layout reaches the screen
    __harness.runTicks(11);
    assert.ok(String(admin.hud.title).includes("Discord: §fabc123"), "edited board should be on screen");
});

// ------------------------------------------------------------ kills, deaths and KD on one line

// Advance widths of the game's UI font in font pixels, read from the hmtx table of Mojangles.ttf
// in the game install (data/fonts, 100 units = 1px). Every character not listed is 6px.
const NARROW = { " ": 5, "!": 2, '"': 4, "'": 3, "(": 5, ")": 5, "*": 5, ",": 2, ".": 2, ":": 2, ";": 2, "<": 5, ">": 5, "@": 7, I: 4, "[": 4, "]": 4, "`": 3, i: 2, l: 4, t: 4, "{": 5, "|": 2, "}": 5, "~": 7 };
const px = (text) => [...String(text).replace(/§./g, "")].reduce((n, ch) => n + (NARROW[ch] ?? 6), 0);
const OLD_BOARD_PX = 120; // the old default's 20-dash separator, 20 x 6px: the most any K/D line takes
const SEPARATOR_PX = 78; // the default board's separators now: 13 x 6px

test("the panel is as wide as its widest line; the default board's 13-dash separators never set it", () => {
    const rp = JSON.parse(readFileSync(fileURLToPath(new URL("../../RP/ui/hud_screen.json", import.meta.url)), "utf8"));
    for (const id of ["sg_sidebar", "sg_sidebar_left", "sg_sidebar_topright", "sg_sidebar_topleft"]) {
        assert.deepEqual(rp[id].size, ["100%c + 10px", "100%c + 12px"], `${id}: sized to its text, 5px each side`);
        const label = Object.values(rp[id].controls[0])[0];
        assert.equal(label.size, undefined, "the label has no fixed width: it is as wide as its widest line");
        assert.equal(label.font_scale_factor, 0.8, "one scale for every line, so font pixels compare directly");
    }
    const seps = DEFAULTS.hudLines.filter((l) => /^§7-+$/.test(l));
    assert.equal(seps.length, 2);
    assert.equal(BOARD_SEPARATOR, 13);
    for (const s of seps) assert.equal(px(s), SEPARATOR_PX);
    assert.equal(px(DEFAULTS.serverName), 79, "'Premium Skygen', shown on every board");
    assert.ok(SEPARATOR_PX <= px(DEFAULTS.serverName), "so a separator is never the widest line");
});

test("the default board is taller and thinner: one stat per line, 120px -> 85px wide at the owner's screenshot values", () => {
    // the screenshot's board, row for row, against the new one (scenario.hudcreator renders it for real)
    const before = ["Premium Skygen", "-".repeat(20), "IG: l0oJ0RDANo0l", "Rank: Legend", "Cash: $917M", "Played: 3h 57m", "K 0 D 0 KD 0", "Mined: 188 Gens: 0", "Quests: 1/5 Boss: 3", "-".repeat(20), "Online: 1"];
    const after = ["Premium Skygen", "-".repeat(13), "IG: l0oJ0RDANo0l", "Rank: Legend", "Cash: $917M", "Played: 3h 57m", "K 0 D 0 KD 0", "Mined: 188", "Gens: 0", "Quests: 1/5", "Boss Kills: 3", "-".repeat(13), "Online: 1"];
    const w = (list) => Math.max(...list.map(px));
    assert.deepEqual([before.length, w(before)], [11, 120]);
    assert.deepEqual([after.length, w(after)], [13, 85], "two rows taller, 35 font px narrower");
    // on screen (font scale 0.8, plus the side padding): 110 -> 78 UI px
    assert.deepEqual([w(before) * 0.8 + 14, w(after) * 0.8 + 10], [110, 78]);
});

test("hud/font.js measures with the game font: colour codes take no room, bold adds 1px a character", () => {
    for (let code = 32; code < 127; code++) {
        const ch = String.fromCharCode(code);
        assert.equal(textPx(ch), px(ch), `width of ${JSON.stringify(ch)}`);
    }
    assert.equal(textPx("§7--------------------"), OLD_BOARD_PX);
    assert.equal(textPx("§7-------------"), SEPARATOR_PX);
    assert.equal(textPx("§6§lK 1"), 7 + 6 + 7);
    assert.equal(textPx("§l§6K"), 6, "a colour code after §l ends the bold");
    assert.equal(textPx("§lK§rK"), 7 + 6);
});

const KD_ANY = /\{(kills|deaths|kdr|killsshort|deathsshort|kdshort)\}/;
const parts = (k, d) => Object.values(kdShort(k, d)).join(" ");

test("the default board shows kills, deaths and KD on ONE line", () => {
    assert.equal(KD_LINE, "§6K §f{killsshort} §6D §f{deathsshort} §6KD §f{kdshort}");
    const kd = DEFAULTS.hudLines.filter((l) => KD_ANY.test(l));
    assert.deepEqual(kd, [KD_LINE], "one K/D line and no separate Kills / Deaths / KD lines");
    const p = __harness.addPlayer({ name: "Fighter", op: false });
    setStat(p, "kills", 12);
    setStat(p, "deaths", 4);
    const out = renderLines(p, DEFAULTS.hudLines);
    assert.ok(out.includes("§6K §f12 §6D §f4 §6KD §f3.00"), `rendered board: ${JSON.stringify(out)}`);
    assert.equal(settings().hudKdLineMerged, true, "the hud module's init() ran the once-per-world merge");
});

test("{killsshort} {deathsshort} {kdshort}: as {kills}/{deaths}/{kdr} show them, shortened from 10,000", () => {
    assert.equal(parts(12, 4), "12 4 3.00");
    assert.equal(parts(0, 0), "0 0 0");
    assert.equal(parts(7, 0), "7 0 7", "no deaths: KD is the kill count, as {kdr} shows it");
    assert.equal(parts(9999, 3), "9999 3 3.33K");
    assert.equal(parts(12345, 999), "12.3K 999 12.36");
    assert.equal(parts(123456, 98765), "123K 98.7K 1.25", "cut, not rounded");
    assert.equal(parts(99999, 999999), "99.9K 999K 0.10", "never the wider 100.0K / 1000K");
    assert.equal(parts(25000, 2000), "25.0K 2000 12.5", "KD loses a decimal only when all three would not fit");

    const p = __harness.addPlayer({ name: "Slayer", op: false });
    setStat(p, "kills", 12345);
    setStat(p, "deaths", 999);
    assert.deepEqual(renderLines(p, [KD_LINE]), ["§6K §f12.3K §6D §f999 §6KD §f12.36"]);
    assert.deepEqual(renderLines(p, ["{kdshort}"]), ["12.36"], "each part also works on its own");
});

test("hide when empty works on the K/D line: hidden at 0 kills and 0 deaths, shown once either counts", () => {
    const p = __harness.addPlayer({ name: "Rookie", op: false });
    const line = statLine(["kdshort"], "§6", "§f", { cond: true });
    assert.equal(line, `{?}${KD_LINE}`, "Add Stat's 'Only show when it has a value'");
    assert.deepEqual(renderLines(p, ["top", line]), ["top"], "0 kills, 0 deaths: hidden");
    setStat(p, "deaths", 2);
    assert.deepEqual(renderLines(p, ["top", line]), ["top", "§6K §f0 §6D §f2 §6KD §f0.00"]);
    setStat(p, "deaths", 0);
    setStat(p, "kills", 1);
    assert.deepEqual(renderLines(p, ["top", line]), ["top", "§6K §f1 §6D §f0 §6KD §f1"]);
});

test("the K/D line takes its colours and bold from the line, like every other line", async () => {
    const bold = statLine(["kdshort"], "§c", "§a", { bold: true });
    assert.equal(bold, "§c§lK §a§l{killsshort} §c§lD §a§l{deathsshort} §c§lKD §a§l{kdshort}", "Add Stat's colours and Bold");
    const p = __harness.addPlayer({ name: "Painted", op: false });
    setStat(p, "kills", 12);
    setStat(p, "deaths", 4);
    assert.deepEqual(renderLines(p, [bold]), ["§c§lK §a§l12 §c§lD §a§l4 §c§lKD §a§l3.00"]);
    assert.equal(statLine(["kdshort"], "§6", "§f", { label: "Kills" }), "§6Kills §f{killsshort} §6D §f{deathsshort} §6KD §f{kdshort}", "a custom label renames the first part");
    assert.equal(statLine(["kdshort", "streak"], "§6", "§f"), `${KD_LINE} §6Streak: §f{streak}`);

    // Header & Colours recolours it with the rest of the board
    const admin = __harness.addPlayer({ name: "Painter", op: true });
    setSetting("hudLines", [KD_LINE, "§6Cash: §f{money}"]);
    ui.pick(admin, "Header & Colours");
    ui.respond(admin, { formValues: [settings().serverName, COLORS.findIndex((c) => c.code === "§c"), COLORS.findIndex((c) => c.code === "§7"), true] });
    ui.respond(admin, { canceled: true });
    __harness.runCommand(admin, "sbcreator");
    for (let i = 0; i < 8; i++) { settle(); await Promise.resolve(); }
    assert.equal(ui.takeUnansweredFailure(), null);
    assert.deepEqual(settings().hudLines, ["§cK §7{killsshort} §cD §7{deathsshort} §cKD §7{kdshort}", "§cCash: §7{money}"]);
    setSetting("hudLabelColor", "§6");
    setSetting("hudValueColor", "§f");
});

test("the K/D line never makes the board wider than it used to be (120px), however big the numbers (up to 100 million kills)", () => {
    const bold = statLine(["kdshort"], "§6", "§f", { bold: true });
    assert.ok(px(fillKd(KD_LINE, KD_WIDEST)) <= OLD_BOARD_PX, `KD_WIDEST: ${px(fillKd(KD_LINE, KD_WIDEST))}px`);
    // everyday numbers stay about as wide as the IG line (85px for the owner's name)
    assert.deepEqual([[0, 0], [12, 4], [99, 30]].map(([k, d]) => px(fillKd(KD_LINE, kdShort(k, d)))), [67, 87, 93]);
    const counts = new Set([0, 1, 9, 10, 99, 100, 999, 1000, 1234, 9999, 10000, 12345, 99949, 99950, 99999, 100000, 123456, 999499, 999999, 9999999]);
    for (let e = 0; e < 8; e += 0.01) counts.add(Math.floor(10 ** e));
    let widest = "";
    let over = ""; // any K/D line wider than KD_WIDEST makes it, plain or bold
    const limit = [KD_LINE, bold].map((t) => textPx(fillKd(t, KD_WIDEST)));
    for (const k of counts) {
        for (const d of counts) {
            if (d > 1e7) continue;
            const v = kdShort(k, d);
            const line = fillKd(KD_LINE, v);
            if (px(line) > px(widest)) widest = line;
            if (!over && textPx(line) > limit[0]) over = line;
            if (!over && textPx(fillKd(bold, v)) > limit[1]) over = fillKd(bold, v);
        }
    }
    assert.ok(px(widest) <= OLD_BOARD_PX, `widest K/D line is ${px(widest)}px (budget ${OLD_BOARD_PX}px): ${widest}`);
    assert.equal(over, "", "KD_WIDEST, which the once-per-world merge measures with, is the widest the numbers get");
});

test("presets and Add Stat use the one-line K/D", () => {
    for (const name of ["Classic", "Owner Layout", "PvP"]) {
        const lines = PRESETS.find((p) => p.name === name).build("§6", "§f");
        assert.equal(lines.filter((l) => l === KD_LINE).length, 1, `${name} has one K/D line`);
        assert.ok(!lines.some((l) => /\{(kills|deaths|kdr)\}/.test(l)), `${name} has no separate Kills / Deaths / KD lines: ${JSON.stringify(lines)}`);
    }
    const entry = statsIn("combat").find((e) => e.key === "kdshort");
    assert.equal(entry?.label, "K / D / KD", "Add Stat > Combat & PvP offers it");
    assert.equal(statLine(["kdshort"], "§6", "§f"), KD_LINE);
    assert.ok(helpText("combat").includes("K {killsshort} D {deathsshort} KD {kdshort}"), "the Placeholder List shows how to type it");
});

await run();

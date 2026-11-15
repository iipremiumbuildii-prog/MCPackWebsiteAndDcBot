// Offline checks of the casino GUI contract between BP/scripts/casino/look.js (the invisible marker
// at the start of a form title) and RP/ui/server_form.json (which reads it and draws that layout):
// the file is strict JSON, every marker is switched on exactly where it should be and stripped from
// the shown title, the markers survive darkText(), the plain list form every other menu uses is kept,
// the casino textures exist as small nine-slice PNGs, and every scroll area answers the controller's
// right stick the way vanilla 1.26 does it (checked against the installed game when it is here).
// Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.casino_ui.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const file = (p) => fileURLToPath(new URL(p, import.meta.url));
const FORM = file("../../RP/ui/server_form.json");
const { LAYOUTS, casinoTitle } = await import("../../BP/scripts/casino/look.js");
const { darkText } = await import("../../BP/scripts/core/ui.js");
const marks = Object.values(LAYOUTS);

let form;
test("RP/ui/server_form.json parses as strict JSON (the game rejects the whole file otherwise)", () => {
    const src = readFileSync(FORM, "utf8");
    assert.doesNotThrow(() => (form = JSON.parse(src.replace(/^﻿/, ""))));
    assert.equal(form.namespace, "server_form");
    assert.ok(src.split("\n").length < 500, "under 500 lines");
});

test("look.js markers: distinct, invisible codes that darkText() leaves alone; casinoTitle puts them first", () => {
    assert.deepEqual(Object.keys(LAYOUTS), ["grid5", "grid4", "grid3", "table", "grid9"]);
    for (const [k, m] of Object.entries(LAYOUTS)) {
        assert.match(m, /^(§[0-9a-z]){3}§r$/, `${k}: format codes only`);
        assert.equal(darkText(m), m, `${k}: menu() sends titles through darkText - the marker must arrive unchanged`);
        assert.equal(casinoTitle(k, "§lMines"), `${m}§lMines`);
    }
    assert.equal(new Set(marks).size, marks.length);
    for (const a of marks) for (const b of marks) if (a !== b) assert.ok(!a.includes(b), `${a} contains ${b}`);
    assert.throws(() => casinoTitle("grid7", "x"), /unknown layout/);
});

test("the long form shows exactly one layout per title; the casino title has every marker stripped", () => {
    const view = (c) => c.bindings.find((b) => b.binding_type === "view").source_property_name;
    const kids = Object.fromEntries(form.long_form.controls.map((c) => Object.entries(c)[0]));
    const byName = (prefix) => Object.entries(kids).find(([k]) => k.startsWith(prefix))[1];
    const plainList = view(byName("sg_list@"));
    for (const m of marks) assert.ok(plainList.includes(`((#title_text - '${m}') = #title_text)`), `the plain list hides for ${m}`);
    for (const [k, m] of Object.entries(LAYOUTS)) {
        const c = byName(`casino_${k}@server_form.casino_form`);
        assert.equal(view(c), `(not ((#title_text - '${m}') = #title_text))`, `${k} shows only for its marker`);
        assert.equal(c.$child_control, `server_form.casino_${k}`);
        assert.ok(form[Object.keys(form).find((n) => n.split("@")[0] === `casino_${k}`)], `server_form.casino_${k} is defined`);
    }
    const strip = form.casino_title.bindings.find((b) => b.target_property_name === "#text").source_property_name;
    for (const m of marks) assert.ok(strip.includes(`- '${m}'`), `the shown title drops ${m}`);
});

test("every other form keeps today's look: the list is the old long_form, unchanged", () => {
    const list = form["sg_long_form@common_dialogs.main_panel_no_buttons"];
    assert.ok(list, "the old long_form, renamed");
    assert.deepEqual(
        [list.$custom_title_label, list.$child_control, list.size, list.max_size, list.layer],
        ["server_form.sg_form_title", "server_form.long_form_panel", ["100% - 20px", "100% - 16px"], [360, 256], 2],
    );
    assert.equal(form.main_screen_content.controls[0].server_form_factory.control_ids.long_form, "@server_form.long_form");
    assert.ok(form["custom_form@common_dialogs.main_panel_no_buttons"], "modal forms untouched");
});

// In game (1.26) a #maximum_grid_items binding drew NO tiles at all, so the grids have fixed
// dimensions and every cell past the form's buttons hides itself (no text and no icon).
test("casino references inside the file resolve, and the grids are fixed-size with empty cells hidden", () => {
    const names = new Set(Object.keys(form).map((k) => k.split("@")[0]));
    const text = JSON.stringify(form);
    for (const [, ref] of text.matchAll(/"@?server_form\.(casino_[a-z0-9_]+)"/g)) assert.ok(names.has(ref), `server_form.${ref} is defined`);
    for (const [, ref] of text.matchAll(/"[a-z0-9_]+@server_form\.(casino_[a-z0-9_]+)"/g)) assert.ok(names.has(ref), `parent ${ref} is defined`);
    assert.equal(form.casino_tile_grid.bindings, undefined, "no grid-size binding");
    const cells = { casino_tiles5: 35, casino_tiles4: 20, casino_tiles3: 18, casino_tiles9: 27, casino_wide_grid: 12 };
    for (const [name, want] of Object.entries(cells)) {
        const key = Object.keys(form).find((k) => k.split("@")[0] === name);
        const [cols, rows] = form[key].grid_dimensions;
        assert.equal(cols * rows, want, `${name} has ${want} cells`);
    }
    const hide = form.casino_tile.bindings.at(-1);
    assert.equal(hide.target_property_name, "#visible");
    assert.match(hide.source_property_name, /#form_button_text = ''\) and \(#form_button_texture = ''/);
    const tile = form.casino_tile.controls[0]["button@common.button"];
    assert.equal(tile.$pressed_button_name, "button.form_button_click", "a tile press answers the form with its index");
    assert.deepEqual(tile.bindings[0], { binding_type: "collection_details", binding_collection_name: "form_buttons" });
});

test("the casino textures exist as small PNGs with a nine-slice that fits", () => {
    const used = [...new Set([...JSON.stringify(form).matchAll(/"(textures\/ui\/casino\/[a-z_]+)"/g)].map((m) => m[1]))];
    assert.deepEqual(used.sort(), ["textures/ui/casino/felt", "textures/ui/casino/frame", "textures/ui/casino/panel", "textures/ui/casino/tile"]);
    for (const t of used) {
        const png = readFileSync(file(`../../RP/${t}.png`));
        assert.equal(png.subarray(1, 4).toString(), "PNG", `${t}.png is a PNG`);
        assert.ok(png.length < 4096, `${t}.png is small`);
        const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
        const side = file(`../../RP/${t}.json`);
        assert.ok(existsSync(side), `${t}.json (nine-slice) exists`);
        const s = JSON.parse(readFileSync(side, "utf8"));
        assert.deepEqual(s.base_size, [w, h]);
        assert.ok(s.nineslice_size * 2 < Math.min(w, h), `${t}: the nine-slice leaves a middle to stretch`);
    }
});

// ---- controller right stick -------------------------------------------------------------------
// Vanilla 1.26 has ONE switch for "this scroll view takes the right stick / mouse wheel even though
// focus is not inside it": common.scroll_view_control sets always_handle_scrolling from
// $always_handle_scrolling (default false) and every common.scrolling_panel hands that variable down
// to it, touch and mouse/gamepad branches alike. Vanilla turns it on for text shown next to buttons
// focus can never enter (npc_interact.text_scroll, popup_dialog.modal_label_panel, chat, ...).
// The d-pad / left stick keep moving focus (base_screen maps menu_up/down/left/right to focus), and a
// scroll view that holds the focused control follows it. So each layout gets exactly ONE right-stick
// scroll view: the felt text in every casino layout (the tile grid beside it follows the d-pad), the
// plain list and the custom form (their only scroll view). The test below walks every layout the way
// the game builds it - in-file parents, controls, $child_control / $tiles_content / $actions_grid,
// variables flowing down - so a new scroll panel without a decision, or a second one, fails here.
const VANILLA = "C:/XboxGames/Minecraft for Windows_1/Content/data/resource_packs/vanilla/__brarchive";
// Vanilla server_form panels our dialogs use: the two $child_control scroll panels (-> their content)
// and the content pieces we do not override. Checked against the installed game below.
const VANILLA_SCROLL = {
    "server_form.long_form_panel": "server_form.long_form_scrolling_content",
    "server_form.custom_form_panel": "server_form.custom_form_scrolling_content",
};
const VANILLA_SERVER_FORM = ["long_form_panel", "custom_form_panel", "long_form_scrolling_content", "generated_contents"];

function walkLayout(ref, own, inherited, path, found) {
    const chain = [];
    let parent = ref;
    while (parent?.startsWith("server_form.") && form[Object.keys(form).find((k) => k.split("@")[0] === parent.slice(12))]) {
        const key = Object.keys(form).find((k) => k.split("@")[0] === parent.slice(12));
        chain.unshift(form[key]);
        parent = key.split("@")[1];
    }
    if (ref?.startsWith("server_form.") && !chain.length && !VANILLA_SERVER_FORM.includes(ref.slice(12))) found.missing.push(`${path}: ${ref}`);
    const body = Object.assign({}, ...chain, own);
    const vars = { ...inherited };
    for (const src of [...chain, own]) for (const [k, v] of Object.entries(src)) if (k.startsWith("$") && !k.endsWith("|default")) vars[k] = v;
    for (const src of [...chain, own]) for (const [k, v] of Object.entries(src)) if (k.endsWith("|default") && !(k.slice(0, -8) in vars)) vars[k.slice(0, -8)] = v;
    const val = (s) => (typeof s === "string" && s.startsWith("$") ? vars[s] : s);
    const base = chain.length ? parent : ref; // the vanilla element at the root of the in-file chain
    if (base === "common.scrolling_panel") {
        found.areas.push({ path, always: vars.$always_handle_scrolling });
        walkLayout(val(body.$scrolling_content), {}, vars, `${path} > content`, found);
    } else if (base === "common_dialogs.main_panel_no_buttons") {
        const child = val(body.$child_control);
        if (VANILLA_SCROLL[child]) {
            found.areas.push({ path: `${path} > ${child}`, always: vars.$always_handle_scrolling });
            walkLayout(VANILLA_SCROLL[child], {}, vars, `${path} > content`, found);
        } else walkLayout(child, {}, vars, `${path} > child`, found);
    } else if (base) found.vanilla.push({ ref: base, path, always: vars.$always_handle_scrolling });
    if (body.grid_item_template) walkLayout(val(body.grid_item_template), {}, vars, `${path} > cell`, found);
    for (const c of body.controls ?? []) {
        const [key, props] = Object.entries(c)[0];
        const [name, r] = key.split("@");
        walkLayout(r?.startsWith("$") ? val(r) : r, props, vars, `${path} > ${name}`, found);
    }
    return found;
}
const layouts = () => [
    ...form.long_form.controls.map((c) => Object.entries(c)[0]).map(([k, props]) => [k.split("@")[0], k.split("@")[1], props]),
    ["custom_form", "server_form.custom_form", {}],
].map(([name, ref, props]) => [name, walkLayout(ref, props, {}, name, { areas: [], vanilla: [], missing: [] })]);

test("right stick: every scroll area makes an explicit choice, and each layout has exactly one taker", () => {
    const shown = [];
    for (const [name, found] of layouts()) {
        assert.deepEqual(found.missing, [], `${name}: every server_form.* reference resolves`);
        for (const a of found.areas) assert.equal(typeof a.always, "boolean", `${a.path}: $always_handle_scrolling is set on purpose`);
        const takers = found.areas.filter((a) => a.always);
        assert.equal(takers.length, 1, `${name}: exactly one scroll view takes the right stick, got ${JSON.stringify(found.areas)}`);
        shown.push(`${name}: ${found.areas.map((a) => `${a.path.split(" > ").slice(1).join(">")}=${a.always}`).join(" ")}`);
        if (name.startsWith("casino_")) {
            assert.match(takers[0].path, / > (body|felt) > scroll$/, `${name}: the felt text takes the right stick`);
            for (const a of found.areas) if (/ > tiles$/.test(a.path)) assert.equal(a.always, false, `${name}: tiles follow the d-pad`);
        }
        // Vanilla scroll views nested inside (custom form dropdown lists) stay vanilla: the form-level
        // switch is turned back off before the generated controls.
        for (const v of found.vanilla.filter((x) => x.ref === "server_form.generated_contents")) assert.equal(v.always, false, `${v.path}: dropdown lists keep vanilla scrolling`);
    }
    assert.deepEqual(shown.map((s) => s.split(":")[0]), ["sg_list", "casino_grid5", "casino_grid4", "casino_grid3", "casino_table", "casino_grid9", "custom_form"]);
    assert.equal(layouts().at(-1)[1].vanilla.filter((x) => x.ref === "server_form.generated_contents").length, 1, "the custom form's generated controls are reached");
    // every scroll panel written in the file is one of the areas above (none hides from the walk)
    const inFile = [...JSON.stringify(form).matchAll(/@common\.scrolling_panel"/g)].length;
    const walked = new Set(layouts().flatMap(([, f]) => f.areas.map((a) => a.path.split(" > ").at(-1))));
    assert.equal(inFile, 2, "the felt text and the tile panel");
    assert.deepEqual([...walked].sort(), ["scroll", "server_form.custom_form_panel", "server_form.long_form_panel", "tiles"]);
});

test("right stick: only the vanilla switch is used - mouse wheel, touch and focus stay vanilla", () => {
    const text = JSON.stringify(form);
    assert.ok(!text.includes('"always_handle_scrolling"'), "the property itself stays in vanilla's scroll_view_control");
    for (const k of ["$use_touch_mode", "$scroll_bar_contained", "$scroll_box_visible", "$jump_to_bottom_on_update", "$allow_scroll", "$scroll_panel_consume_hover_events", "button.turn_", "button.scroll_", "focus_enabled"]) {
        assert.ok(!text.includes(k), `${k} is left to vanilla`);
    }
    const felt = JSON.stringify(form.casino_body_text);
    assert.ok(!felt.includes("@") && !felt.includes("button") && !felt.includes("focus"), "the felt text holds nothing focusable - the right stick is the only way a controller scrolls it");
});

// The vanilla UI ships as minified JSON inside .brarchive bundles: 16-byte header (file count at 8),
// 256-byte entries (name length, name, offset at 248, size at 252), then the data.
function vanillaUi() {
    const defs = new Map();
    for (const archive of ["ui.brarchive", "ui/settings_sections.brarchive"]) {
        const buf = readFileSync(`${VANILLA}/${archive}`);
        const count = buf.readUInt32LE(8);
        for (let i = 0; i < count; i++) {
            const at = 16 + i * 256;
            const start = 16 + count * 256 + buf.readUInt32LE(at + 248);
            const json = JSON.parse(buf.subarray(start, start + buf.readUInt32LE(at + 252)).toString("utf8").replace(/^﻿/, ""));
            if (!json.namespace) continue;
            for (const [k, body] of Object.entries(json)) defs.set(`${json.namespace}.${k.split("@")[0]}`, { parent: k.split("@")[1], body });
        }
    }
    return defs;
}

test("vanilla 1.26 evidence (installed game): the switch, how it reaches a panel, and every parent we use", () => {
    if (!existsSync(`${VANILLA}/ui.brarchive`)) return console.log("# skipped: the game install is not on this machine - in-file checks above still ran");
    const v = vanillaUi();
    const svc = v.get("common.scroll_view_control").body;
    assert.equal(svc.type, "scroll_view");
    assert.equal(svc.always_handle_scrolling, "$always_handle_scrolling");
    assert.equal(svc["$always_handle_scrolling|default"], false, "off unless a panel asks for it");
    const kids = (d) => (d.body.controls ?? []).map((c) => Object.entries(c)[0]);
    assert.ok(kids(v.get("common.scrolling_panel_base")).some(([k]) => k === "$scroll_view_name@common.scroll_view_control"));
    const branches = kids(v.get("common.scrolling_panel"));
    assert.deepEqual(branches.map(([k]) => k), ["scroll_touch@common.scrolling_panel_base", "scroll_mouse@common.scrolling_panel_base"]);
    for (const [k, b] of branches) assert.ok(!Object.keys(b).some((p) => p.startsWith("$always_handle_scrolling")), `${k} passes the variable through`);
    for (const p of ["npc_interact.text_scroll", "popup_dialog.modal_label_panel", "world_recovery.scrolling_panel", "online_safety.online_safety_label_panel", "chat.messages_scrolling_panel"]) {
        assert.equal(v.get(p).parent, "common.scrolling_panel", p);
        assert.equal(v.get(p).body.$always_handle_scrolling, true, `vanilla precedent: ${p}`);
    }
    // our dialogs' scroll panels do not have it in vanilla, so the dialogs must set it
    const longPanel = kids(v.get("server_form.long_form_panel")).filter(([k]) => k.endsWith("@common.scrolling_panel"));
    assert.equal(longPanel.length, 1);
    assert.equal(longPanel[0][1].$scrolling_content, VANILLA_SCROLL["server_form.long_form_panel"]);
    assert.ok(!("$always_handle_scrolling" in longPanel[0][1]));
    const customPanel = v.get("server_form.custom_form_panel");
    assert.equal(customPanel.parent, "common.scrolling_panel");
    assert.equal(customPanel.body.$scrolling_content, VANILLA_SCROLL["server_form.custom_form_panel"]);
    assert.ok(!("$always_handle_scrolling" in customPanel.body));
    assert.ok(!JSON.stringify(v.get("common_dialogs.main_panel_no_buttons").body).includes("scroll"), "the dialog frame has no scroll view of its own");
    assert.equal(v.get("settings_common.option_dropdown_control").body["$option_dropdown_type|default"], "common.dropdown");
    assert.ok(JSON.stringify(v.get("common.dropdown").body).includes("@common.scrolling_panel"), "custom form dropdowns hold a scroll view (hence the reset)");
    for (const n of VANILLA_SERVER_FORM) assert.ok(v.has(`server_form.${n}`), `server_form.${n} exists in vanilla`);
    const names = new Set(Object.keys(form).map((k) => k.split("@")[0]));
    const parents = new Set([...JSON.stringify(form).matchAll(/"[a-z0-9_$]+@([a-z_]+\.[a-z0-9_]+)"/g)].map((m) => m[1]));
    for (const [, f] of layouts()) for (const x of f.vanilla) parents.add(x.ref);
    for (const p of parents) assert.ok(v.has(p) || (p.startsWith("server_form.") && names.has(p.slice(12))), `${p} is defined (here or in vanilla)`);
    assert.ok(parents.has("progress.progress_loading_bars") && parents.has("common.scrolling_panel"), "the scan saw nested parents too");
});

await run();

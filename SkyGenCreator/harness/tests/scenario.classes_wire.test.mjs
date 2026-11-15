// Classes, WIRE part (BOSSES_CONTRACT.md "INTEGRATOR"): the finished Class Forge and Class Zones are
// reachable. My Class has "Class Forge" (forge.js openForge, the dust count on the button) and
// "Class Zone" (zones_menu.js openClassZone), both coming Back to My Class; the class page
// (shrines.js classPage) carries forgeText and whether the class has a zone; the Classes admin screen
// has "Class Zones" (openClassZonesAdmin); classes/index.js init starts the zones' keep-out sweep
// without anyone calling initClassZones by hand. Every "Admin > <category> > <entry>" path written in a
// message names a real category and entry of the reorganised admin tree (menus_admin.js), and the
// shrine and plot notices name the new paths.
// Boots the whole pack. Run from ROOT:
//   node harness/runall.mjs scenario.classes_wire
// NOT covered: the forge and zone screens themselves (scenario.classes_forge / classes_zones).
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join as pjoin, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ItemStack, __harness as H } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

H.enableBetaChatSend();
await import("../../BP/scripts/main.js");
const S = "../../BP/scripts/";
const state = await import(`${S}classes/state.js`);
const shrines = await import(`${S}classes/shrines.js`);
const cmenu = await import(`${S}classes/menu.js`);
const cindex = await import(`${S}classes/index.js`);
const zones = await import(`${S}classes/zones.js`);
const { forgeText } = await import(`${S}classes/forge.js`);
const { CLASSES } = await import(`${S}classes/data.js`);
const { ADMIN_CATEGORIES, adminTree } = await import(`${S}menus_admin.js`);
const { openPlotsAdmin } = await import(`${S}plots/admin.js`);
const { setSetting, settings } = await import(`${S}core/settings.js`);
const { rulesData } = await import(`${S}social/rules.js`);
const { buttonText } = await import(`${S}core/ui.js`);

H.fireStartup();
H.fireWorldLoad();
rulesData().showOnFirstJoin = false;
setSetting("setupOffered", true);

const OW = "minecraft:overworld";
const dim = H.dimension();
const [A, B] = CLASSES.filter((c) => !c.paid);

// --- helpers --------------------------------------------------------------------------------------
const micro = async () => {
    for (let i = 0; i < 60; i++) await Promise.resolve();
};
function clean(label = "") {
    assert.equal(ui.takeUnansweredFailure(), null, `${label} every form must be answered`);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], `${label} exceptions`);
    ui.clear();
}
const plain = (s) => String(s ?? "").replace(/§./g, "");
const said = (p, part) => p.messages.some((m) => plain(m).includes(part));
const btn = (form, part) => form.buttons.map((b) => b.text).find((t) => plain(t).includes(part));
/** The button whose FIRST line is exactly `name` (a class row), so one class name inside another cannot match. */
const row = (form, name) => form.buttons.map((b) => b.text).find((t) => plain(t).split("\n")[0] === name);
let n = 0;
function join(name, { classId, tags = [], op = false, loc = { x: 0.5, y: 65, z: 0.5 } } = {}) {
    const p = H.addPlayer({ name: `${name}${++n}`, op, location: loc });
    for (const t of tags) p.addTag(t);
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    p.location = { ...loc };
    if (classId) assert.ok(state.joinClass(p, classId), `${name} joins ${classId}`);
    return p;
}
/** The form `open()` shows first (auto-cancelled): its title, body and buttons. */
async function formOf(p, open) {
    let shown;
    const seen = ui.discover(p).then((f) => (shown = f));
    const done = Promise.resolve().then(open);
    await Promise.race([seen, done]);
    await micro();
    if (!shown) throw new Error(`no form was shown to ${p.name}`);
    return shown;
}
/**
 * Pick `text` on the form `open()` shows, then return the NEXT form (auto-cancelled). Forms show
 * synchronously (core/ui.js show -> form.show), so the first form has used the pick once open() returns.
 */
async function nextForm(p, text, open) {
    ui.pick(p, buttonText(text));
    const done = open();
    let shown;
    const seen = ui.discover(p).then((f) => (shown = f));
    await Promise.race([seen, done]);
    await micro();
    if (!shown) throw new Error(`nothing opened after "${plain(text)}" for ${p.name}`);
    return shown;
}

const admin = join("WireAdmin", { tags: [settings().adminTag], op: true, loc: { x: 0.5, y: 65, z: 0.5 } });

// -------------------------------------------------------------------------------------------------
test("My Class: Class Forge (with the dust count) and Class Zone buttons; neither shows while classless", async () => {
    const p = join("Forger", { classId: A.id });
    const home = await formOf(p, () => cmenu.openMyClass(p, undefined));
    const forge = btn(home, "Class Forge");
    const zone = btn(home, "Class Zone");
    assert.ok(forge && zone, "both buttons are on My Class");
    assert.match(plain(forge), new RegExp(`\\n0 ${A.name} Dust$`), "no dust yet");
    assert.match(plain(zone), /\nnot set up yet$/, "no zone set yet");
    for (const t of [forge, zone]) for (const line of plain(t).split("\n")) assert.ok(line.length <= 24, `"${line}" fits`);
    // Dust in the inventory shows on the button.
    p.getComponent("minecraft:inventory").container.addItem(new ItemStack(`sg:dust_${A.id}`, 7));
    const home2 = await formOf(p, () => cmenu.openMyClass(p, undefined));
    assert.match(plain(btn(home2, "Class Forge")), new RegExp(`\\n7 ${A.name} Dust$`));
    // Classless: My Class is Choose a Class - no forge, no zone.
    const none = join("Classless");
    const choose = await formOf(none, () => cmenu.openMyClass(none, undefined));
    assert.equal(btn(choose, "Class Forge"), undefined);
    assert.equal(btn(choose, "Class Zone"), undefined);
    clean();
});

test("Class Forge opens the forge, and its Back returns to My Class", async () => {
    const p = join("Smith", { classId: A.id });
    const home = await formOf(p, () => cmenu.openMyClass(p, undefined));
    const forge = await nextForm(p, btn(home, "Class Forge"), () => cmenu.openMyClass(p, undefined));
    assert.equal(plain(forge.title), "Class Forge");
    assert.ok(btn(forge, "Back"), "the forge has a Back button");
    // Back from the forge lands on My Class again: only My Class has "Switch Class" to pick next.
    ui.pick(p, buttonText(btn(home, "Class Forge")));
    ui.pick(p, "§l« Back");
    ui.pick(p, buttonText(btn(home, "Switch Class")));
    ui.respond(p, { canceled: true }); // the Switch Class list
    await cmenu.openMyClass(p, undefined);
    await micro();
    clean();
});

test("Class Zone: not set up -> told so and back on My Class; set up -> the teleport screen", async () => {
    const p = join("Zoner", { classId: A.id });
    const home = await formOf(p, () => cmenu.openMyClass(p, undefined));
    const back = await nextForm(p, btn(home, "Class Zone"), () => cmenu.openMyClass(p, undefined));
    assert.equal(plain(back.title), "My Class", "straight back to My Class");
    assert.ok(said(p, `The ${A.name} zone has not been set up yet.`));
    assert.ok(zones.setZoneBox(A.id, OW, { x: 300, y: 60, z: 300 }, { x: 310, y: 70, z: 310 }).ok);
    assert.ok(zones.setZoneTeleport(A.id, OW, { x: 305.5, y: 65, z: 305.5 }, { x: 0, y: 0 }).ok);
    const home2 = await formOf(p, () => cmenu.openMyClass(p, undefined));
    assert.match(plain(btn(home2, "Class Zone")), /\nmembers-only teleport$/);
    const screen = await nextForm(p, btn(home2, "Class Zone"), () => cmenu.openMyClass(p, undefined));
    assert.equal(plain(screen.title), `${A.name} Zone`);
    assert.ok(btn(screen, "Teleport to the zone"));
    assert.ok(btn(screen, "Back"), "Back returns to My Class");
    // A tester sees every zone from the same button.
    const t = join("Tester", { classId: B.id, tags: [settings().adminTag] });
    const th = await formOf(t, () => cmenu.openMyClass(t, undefined));
    assert.match(plain(btn(th, "Class Zone")), /\ntesters: every zone$/);
    const all = await nextForm(t, btn(th, "Class Zone"), () => cmenu.openMyClass(t, undefined));
    assert.equal(plain(all.title), "Class Zones");
    // The admin editor (openClassZonesAdmin) has the same title and class list, and this tester is also
    // an admin - so prove it is the tester TELEPORT list: no Zone Wand, and each row says teleport / not set up.
    assert.equal(btn(all, "Get Zone Wand"), undefined, "the tester list, not the admin editor");
    assert.match(plain(row(all, A.name)), /\nteleport$/, `${A.name} has a teleport point`);
    assert.match(plain(row(all, B.name)), /\nnot set up$/, `${B.name} has none`);
    zones.clearClassZone(A.id);
    clean();
});

test("the class page shows the Class Forge line and whether the class has a zone", () => {
    for (const c of CLASSES) {
        const page = shrines.classPage(c);
        assert.ok(page.includes(forgeText(c)), `${c.name}: forgeText on the page`);
        assert.match(plain(page), /Class Zone: not set up on this server yet\./, `${c.name}: no zone`);
    }
    assert.ok(zones.setZoneBox(B.id, OW, { x: 400, y: 60, z: 400 }, { x: 410, y: 70, z: 410 }).ok);
    assert.match(plain(shrines.classPage(B)), new RegExp(`Class Zone: yes - a ${B.name}-only area \\(no teleport point yet\\)\\.`));
    assert.ok(zones.setZoneTeleport(B.id, OW, { x: 405.5, y: 65, z: 405.5 }, { x: 0, y: 0 }).ok);
    assert.match(plain(shrines.classPage(B)), new RegExp(`Class Zone: yes - a ${B.name}-only area; members teleport there from My Class\\.`));
    assert.match(plain(shrines.classPage(A)), /Class Zone: not set up/, "only that class's page changes");
    zones.clearClassZone(B.id);
    clean();
});

test("Classes admin: 'Class Zones' opens the zones admin; Back returns to Classes", async () => {
    const home = await formOf(admin, () => cindex.openClassAdmin(admin, undefined));
    const zbtn = btn(home, "Class Zones");
    assert.ok(zbtn, "the button is there");
    for (const line of plain(zbtn).split("\n")) assert.ok(line.length <= 24, `"${line}" fits`);
    assert.ok(btn(home, "Shrines"), "Shrines is still there (the break notice points at it)");
    const zs = await nextForm(admin, zbtn, () => cindex.openClassAdmin(admin, undefined));
    assert.equal(plain(zs.title), "Class Zones");
    // The tester teleport list has the same title and class names: only the admin editor has the wand
    // and the "not set" status (the tester list says "not set up").
    assert.ok(btn(zs, "Get Zone Wand"), "the admin editor, not the tester list");
    for (const c of CLASSES) assert.match(plain(row(zs, c.name)), /\nnot set$/, `${c.name} listed with its admin status`);
    // Back lands on Classes again: only Classes has "Shrines" to pick next.
    ui.pick(admin, buttonText(zbtn));
    ui.pick(admin, "§l« Back");
    ui.pick(admin, buttonText(btn(home, "Shrines")));
    ui.respond(admin, { canceled: true }); // the shrine list
    await cindex.openClassAdmin(admin, undefined);
    await micro();
    clean();
});

test("the pack's init starts the keep-out: a classless player inside a zone is put outside", () => {
    for (let x = 480; x <= 530; x++) for (let z = 480; z <= 530; z++) dim.setBlockType({ x, y: 64, z }, "minecraft:stone");
    assert.ok(zones.setZoneBox(A.id, OW, { x: 500, y: 60, z: 500 }, { x: 510, y: 70, z: 510 }).ok);
    const walker = join("Walker", { loc: { x: 509.5, y: 65, z: 505.5 } });
    H.runTicks(zones.ZONE_CHECK_TICKS * 2);
    const box = zones.classZoneOf(A.id).box;
    const at = walker.location;
    assert.equal(zones.holds(box, { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) }), false, "moved out without a manual initClassZones");
    const member = join("Member", { classId: A.id, loc: { x: 505.5, y: 65, z: 505.5 } });
    H.runTicks(zones.ZONE_CHECK_TICKS * 2);
    assert.deepEqual(member.location, { x: 505.5, y: 65, z: 505.5 }, "a member stays");
    zones.clearClassZone(A.id);
    clean();
});

// 2026-10-03 ("I also still cant delete the minecraft shrines"): an admin breaking the block removes the
// shrine with it (it used to stay listed, with particles and no block left to tap) - scenario.boss_gates_remove
// covers the other two ways (Shrine Tool, Admin > Classes & PvP > Classes > Shrines).
test("an admin breaking a shrine removes the shrine with its block", () => {
    const pos = { x: 20, y: 64, z: 20 };
    H.setBlock(OW, pos, "minecraft:lodestone");
    shrines.placeShrine(OW, pos, A.id, "minecraft:lodestone");
    H.fireBefore("playerBreakBlock", { player: admin, block: dim.getBlock(pos), dimension: dim });
    H.setBlock(OW, pos, "minecraft:air"); // the break goes through
    H.runTicks(2);
    assert.ok(said(admin, "Ancient Shrine was removed with its block."));
    assert.equal(shrines.shrineAt(OW, pos), undefined);
    clean();
});

test("/plotadmin list with no spaces and the plots admin: the new path, and it leads to 'Place a space here'", async () => {
    const res = H.runCommand(admin, "plotadmin list");
    H.runTicks(2);
    const out = [String(res?.message ?? ""), ...admin.messages].map(plain).join(" | ");
    assert.ok(out.includes("No spaces yet. Admin > Plots & World > Plots > Place a space here"), `the new path: ${out.slice(-300)}`);
    const form = await formOf(admin, () => openPlotsAdmin(admin, () => undefined));
    assert.ok(btn(form, "Place a space here"), "the last step exists");
    clean();
});

test("the Setup Wizard and the Setup Guide tell admins to pick the real 'Place a space here' button", async () => {
    const form = await formOf(admin, () => openPlotsAdmin(admin, () => undefined));
    const place = plain(btn(form, "Place a space here")).split("\n")[0];
    // Join "..." + "..." string pieces, so a button name split across two literals still reads whole.
    const text = (f) => plain(readFileSync(fileURLToPath(new URL(`../../BP/scripts/${f}`, import.meta.url)), "utf8").replace(/"\s*\+\s*"/g, ""));
    for (const f of ["wizard.js", "menus_admin.js"]) {
        const src = text(f);
        assert.ok(src.includes(`pick ${place}`), `${f}: its plots step says "pick ${place}"`);
        assert.ok(!src.includes("Place a plot space"), `${f}: no stale "Place a plot space"`);
    }
    clean();
});

test("every 'Admin > ...' path in a message names a real admin category and entry", () => {
    const tree = adminTree(() => undefined);
    const root = fileURLToPath(new URL("../../BP/scripts/", import.meta.url));
    const files = [];
    const walk = (d) => {
        for (const f of readdirSync(d)) {
            const full = pjoin(d, f);
            if (statSync(full).isDirectory()) walk(full);
            else if (f.endsWith(".js")) files.push(full);
        }
    };
    walk(root);
    const bad = [];
    let checked = 0;
    for (const file of files) {
        readFileSync(file, "utf8")
            .split("\n")
            .forEach((line, i) => {
                const t = line.trim();
                if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return;
                const code = line.split(/\s\/\/\s/)[0]; // a trailing comment is not a message
                for (const m of code.matchAll(/Admin > /g)) {
                    const where = `${relative(root, file)}:${i + 1}`;
                    const segs = plain(code.slice(m.index + 8)).split(" > ");
                    const cat = ADMIN_CATEGORIES.find((c) => segs[0].startsWith(c.text));
                    checked++;
                    if (!cat) {
                        bad.push(`${where}: "${segs[0].slice(0, 30)}" is not an admin category`);
                        continue;
                    }
                    const entries = tree.filter((e) => e.cat === cat.id).map((e) => plain(e.text).split("\n")[0]);
                    // A one-entry category (Gens) opens that entry straight away: the next step is its own button.
                    if (segs.length < 2 || entries.length < 2) continue;
                    if (!entries.some((e) => segs[1].startsWith(e))) bad.push(`${where}: "${segs[1].slice(0, 30)}" is not in ${cat.text} (${entries.join(", ")})`);
                }
            });
    }
    assert.ok(checked >= 10, `found the paths (${checked})`);
    assert.deepEqual(bad, [], "stale admin paths");
    clean();
});

await run();

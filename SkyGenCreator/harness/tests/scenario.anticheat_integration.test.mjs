// scenario.anticheat_integration - the whole Anti-Cheat module with every group loaded at once, the
// way the owner meets it (each group's own detection lives in scenario.anticheat_<group>*):
//   - the registry: all 34 checks, each once, names that fit a button, the contract's safe defaults
//   - Test me: an admin with it on is checked by every check and trips one check of every group for
//     real with every check on together; the same admin with it off trips nothing
//   - a slider changed through the check's own form moves the real check (CPS cap 20 -> 12)
//   - the opt-in kick / ban never aims at a name that could hit another player
//   - the reset part: VL, flags, bypass tag, Test me, the Illegal Items keep list and Taken Items
//   - a check that adds no VL (Creative Lock) shows no Punish fields and never punishes
//   - alerts stay readable when a detail or a name carries colour codes
// The menu walk (every screen, every button) is scenario.anticheat_menuwalk.
import { addPlayer, alertsTo, assert, bans, chat, CHAT_CONTENT_CHECKS, chatChecksOn, flagsFor, fresh as freshAll, gameModeBefore, H, hurtBefore, ItemStack, kicks, M, S, setCfg, settle, setupAntiCheat, swing, ticks, ui, vl } from "./anticheat_lib.mjs";
import { drift, floor, stand } from "./anticheat_movement_lib.mjs";
import { run, test } from "./lib.mjs";

H.enableBetaChatSend(); // the chat checks sit in social/chat.js's chatSend handler
const A = await setupAntiCheat({ also: ["social"] });
const bootWarnings = H.getWarnings().filter((w) => w.includes("anti-cheat"));
const core = A.core;
const items = await import(`${S}anticheat/items.js`);
const permit = await import(`${S}anticheat/items_permit.js`);
const taken = await import(`${S}anticheat/items_taken.js`);
const combat = await import(`${S}anticheat/combat.js`);
const chatChecks = await import(`${S}anticheat/chat.js`);
const plain = (t) => String(t ?? "").replace(/§[\s\S]?/g, "");
const HOME = { x: 0.5, y: 65, z: 0.5 };

// id -> [name, default action]. Block only where a false positive is harmless (the hit / break /
// line simply does not happen, or the item comes back from Taken Items); alert where it is not.
const EXPECTED = {
    "combat.cps": ["CPS Cap", "block"],
    "combat.autoclicker": ["Autoclicker", "alert"],
    "combat.noswing": ["No Swing", "alert"],
    "combat.reach": ["Reach", "block"],
    "combat.killaura": ["Killaura (aim)", "block"],
    "combat.multiaura": ["Multi-Aura", "block"],
    "combat.walls": ["Hit Through Walls", "block"],
    "combat.fastbow": ["Fast Bow", "alert"],
    "movement.fly": ["Fly / Hover", "block"],
    "movement.speed": ["Speed", "alert"],
    "movement.highjump": ["High Jump", "block"],
    "movement.step": ["Step", "alert"],
    "movement.phase": ["Phase / NoClip", "block"],
    "movement.jesus": ["Jesus (Water Walk)", "alert"],
    "movement.nofall": ["NoFall", "alert"],
    "blocks.nuker": ["Nuker", "block"],
    "blocks.fastbreak": ["Fast Break", "block"],
    "blocks.reach": ["Block Reach", "block"],
    "blocks.fastplace": ["Fast Place", "block"],
    "blocks.scaffold": ["Scaffold", "alert"],
    "blocks.breakangle": ["Break Angle", "alert"],
    "blocks.ores": ["Ore Alerts", "alert"],
    "items.illegal": ["Illegal Items", "block"],
    "items.enchant": ["Illegal Enchants", "block"],
    "items.stack": ["Oversized Stacks", "block"],
    "items.creative": ["Creative Lock", "block"],
    "items.fasteat": ["Fast Eat", "alert"],
    "chat.spam": ["Chat Spam", "block"],
    "chat.repeat": ["Repeated Messages", "block"],
    "chat.caps": ["Caps Lock", "block"],
    "chat.links": ["Links / Ads", "block"],
    "chat.mentions": ["Mass Mentions", "block"],
    "chat.commands": ["Command Spam", "block"],
    "chat.names": ["Invalid Names", "alert"],
};

function fresh() {
    freshAll();
    combat.resetCombat();
    chatChecks.resetChatState();
}

/** Every check off except these (the players of these tests float in an empty mock world). */
function only(...ids) {
    for (const c of core.listChecks()) setCfg(c.id, { on: ids.includes(c.id) });
}

/** A player standing on a floor at HOME, tracked by the movement checks for a few ticks. */
function onFloor(name, opts = {}, before) {
    floor(-3, 3, -3, 3);
    const p = addPlayer(name, { location: { ...HOME }, ...opts });
    before?.(p);
    stand(p, 8, HOME);
    return p;
}

const inv = (p) => p.getComponent("minecraft:inventory").container;
const count = (p, id) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i)).reduce((n, s) => n + (s?.typeId === id ? s.amount : 0), 0);

test("registry: all 34 checks once, unique ids, names that fit, punish none everywhere", () => {
    fresh();
    assert.deepEqual(bootWarnings, [], "no check definition needed repairing");
    const all = core.listChecks();
    assert.deepEqual(all.map((c) => c.id).sort(), Object.keys(EXPECTED).sort(), "exactly the expected checks");
    assert.equal(new Set(all.map((c) => c.id)).size, all.length, "ids are unique");
    for (const g of core.GROUPS) assert.ok(core.listChecks(g).length >= 5, `${g} has its checks`);
    for (const c of all) {
        const [name, action] = EXPECTED[c.id];
        const d = c.defaults;
        assert.equal(c.name, name, c.id);
        assert.ok(c.name.length <= core.NAME_MAX, `${c.id}: name fits a button`);
        assert.equal(c.group, c.id.split(".")[0], `${c.id}: id names its group`);
        assert.ok(c.about.length > 10, `${c.id}: says what it catches`);
        // Every check ships on except the six chat-content ones: the owner wants unfiltered chat.
        assert.equal(d.on, !CHAT_CONTENT_CHECKS.includes(c.id), `${c.id} ships ${d.on ? "on" : "off"}`);
        assert.equal(d.action, action, `${c.id} action`);
        assert.equal(d.punish, "none", `${c.id}: never kicks or bans unless an admin opts in`);
        assert.equal(d.banMinutes, 30, c.id);
        assert.equal(d.decay, 1, c.id);
        // Chat Spam adds 2 VL a flag, so 10 is the same five flags the others need for 20.
        assert.equal(d.punishAt, c.id === "chat.spam" ? 10 : 20, c.id);
        const keys = c.settings.map((s) => s.key);
        assert.equal(new Set(keys).size, keys.length, `${c.id}: one setting per key`);
        assert.deepEqual(core.checkCfg(c.id), d, `${c.id}: the live config is the defaults`);
    }
    assert.deepEqual(all.filter((c) => c.checksCreative).map((c) => c.id), ["items.creative"], "only the lock watches creative players");
    assert.deepEqual(all.filter((c) => c.noVl).map((c) => c.id), ["items.creative"]);
    const entry = M.modules.getModule("anticheat").adminMenu;
    assert.equal(entry.category, "players", "Admin > Players & Staff > Anti-Cheat");
});

test("Test me: every check skips an admin until Test me is on; the bypass tag still wins", () => {
    fresh();
    const admin = addPlayer("Owner", { admin: true });
    const ids = Object.keys(EXPECTED);
    assert.deepEqual(ids.filter((id) => core.isChecked(admin, id)), [], "an exempt admin is checked by nothing");
    core.setTesterMode(admin, true);
    assert.deepEqual(ids.filter((id) => !core.isChecked(admin, id)), CHAT_CONTENT_CHECKS, "shipped: every check but the chat-content ones (off)");
    chatChecksOn();
    assert.deepEqual(ids.filter((id) => !core.isChecked(admin, id)), [], "Test me: checked by every check");
    admin._gameMode = "Creative";
    assert.deepEqual(ids.filter((id) => core.isChecked(admin, id)), ["items.creative"], "in creative only the lock watches");
    admin._gameMode = "Survival";
    admin.addTag(core.BYPASS_TAG);
    assert.deepEqual(ids.filter((id) => core.isChecked(admin, id)), [], "ac:bypass beats Test me");
    admin.removeTag(core.BYPASS_TAG);
    core.setTesterMode(admin, false);
    core.setAcCfg({ exemptAdmins: false });
    assert.deepEqual(ids.filter((id) => !core.isChecked(admin, id)), [], "Exempt admins off: admins are checked");
});

// One check of every group, tripped for real with every check on at once. -> what each one did
async function tripOneOfEach(p) {
    const out = {};
    const z = H.spawnEntity("minecraft:zombie", "minecraft:overworld", { x: 0.5, y: 65, z: 2.5 });
    for (let i = 0; i < 25; i++) {
        if (i && i % 5 === 0) ticks(1);
        swing(p); // 25 clicks in 5 ticks: far over the cap of 20 a second
    }
    out.cps = hurtBefore(p, z).cancel;
    stand(p, 4, HOME);
    const top = drift(p, HOME, 3, { dy: 0.4 });
    drift(p, top, 80, { dx: 0.15, until: () => vl(p, "movement.fly") > 0 });
    out.fly = vl(p, "movement.fly") > 0;
    ticks(2); // the setback lands
    stand(p, 30, HOME); // over a second: Block Reach no longer measures from before the setback
    const far = { x: -10, y: 66, z: 0 }; // 9.5 blocks from the eyes: over the 7.5 reach
    H.setBlock("minecraft:overworld", far, "minecraft:stone");
    out.reach = H.fireBefore("playerBreakBlock", { player: p, block: H.dimension().getBlock(far), dimension: p.dimension, itemStack: undefined }).cancel;
    inv(p).setItem(5, new ItemStack("minecraft:command_block", 2));
    items.scanPlayer(p);
    out.illegal = count(p, "minecraft:command_block") === 0;
    out.creative = gameModeBefore(p, "Creative").cancel;
    // 7 lines in 7 ticks: over 6 in 5 s. social/chat.js always cancels the vanilla line and sends its
    // own, so "dropped" = a line that never reached the chat.
    let dropped = false;
    for (const word of ["apple", "river", "stone", "cloud", "maple", "tiger", "ocean"]) {
        H.clearWorldMessages();
        chat(p, `${word} is my word today`);
        ticks(1);
        if (!H.worldMessages().some((m) => plain(m).endsWith(`${word} is my word today`))) dropped = true;
    }
    out.spam = dropped;
    ticks(2);
    z.remove?.();
    await settle();
    return out;
}

test("Test me across every group: one check of each trips on the owner; without it nothing does", async () => {
    fresh();
    chatChecksOn(); // every check on together (the chat-content ones ship off)
    const mod = addPlayer("Mod", { staff: true, tags: [core.BYPASS_TAG] }); // gets alerts, is never checked
    const owner = onFloor("Owner", { admin: true }, (p) => core.setTesterMode(p, true));
    const got = await tripOneOfEach(owner);
    assert.deepEqual(got, { cps: true, fly: true, reach: true, illegal: true, creative: true, spam: true });
    const withVl = Object.keys(core.vlOf(owner));
    for (const id of ["combat.cps", "movement.fly", "blocks.reach", "items.illegal", "chat.spam"]) assert.ok(withVl.includes(id), `${id} VL on the owner (${withVl})`);
    assert.equal(core.vlOf(owner, "items.creative"), 0, "the lock sends back without VL");
    assert.ok(alertsTo(mod).some((a) => a.includes("CPS Cap")), "staff got the alert lines");
    H.removePlayer(owner);

    const boss = onFloor("Boss", { admin: true }); // Exempt admins on, Test me off
    const quiet = await tripOneOfEach(boss);
    assert.deepEqual(quiet, { cps: false, fly: false, reach: false, illegal: false, creative: false, spam: false });
    assert.deepEqual(core.vlOf(boss), {});
    assert.equal(core.recentFlags(200).filter((f) => f.p === boss.id).length, 0);
});

test("a slider saved through the check's own form moves the real check: CPS cap 20 -> 12", async () => {
    fresh();
    const admin = addPlayer("Owner", { admin: true });
    const def = core.getCheck("combat.cps");
    const fields = A.menu.checkFields(def, core.checkCfg(def.id));
    const values = fields.map((f) => (f.key === "cap" ? 12 : f.type === "dropdown" ? f.value : f.value));
    ui.respond(admin, { formValues: values });
    await A.menu.editCheck(admin, def.id, () => undefined);
    assert.equal(core.checkCfg(def.id).cap, 12);
    for (const c of core.listChecks()) if (c.group !== "combat") setCfg(c.id, { on: false });
    const p = addPlayer("Clicker");
    for (let i = 0; i < 13; i++) {
        if (i && i % 2 === 0) ticks(1);
        swing(p);
    }
    assert.equal(vl(p, "combat.cps"), 1, "13 clicks in a second is over the new cap of 12");
    ui.respond(admin, { selection: 1 }); // the check page: Edit Settings, Turn Off, Reset to Defaults, Back
    ui.respond(admin, { canceled: true }); // ...which then shows the page again
    await A.menu.openCheck(admin, def.id, () => undefined);
    assert.equal(core.checkCfg(def.id).on, false, "Turn Off from the check page");
    assert.equal(core.isChecked(p, def.id), false);
});

test("/ac with real checks: vl names the check, reset clears it, bypass stops every check, admins only", () => {
    fresh();
    only("combat.cps");
    const admin = addPlayer("Owner", { op: true });
    const p = addPlayer("Cheater");
    for (let i = 0; i < 25; i++) {
        if (i && i % 5 === 0) ticks(1);
        swing(p);
    }
    H.runCommand(admin, `ac vl ${p.name}`);
    ticks(1);
    assert.ok(admin.messages.some((m) => plain(m).includes("CPS Cap: 1")), admin.messages.map(plain).join(" | "));
    H.runCommand(admin, `ac reset ${p.name}`);
    ticks(1);
    assert.deepEqual(core.vlOf(p), {});
    H.runCommand(admin, `ac bypass ${p.name}`);
    ticks(1);
    assert.deepEqual(Object.keys(EXPECTED).filter((id) => core.bypassReason(p, core.getCheck(id)) === ""), [], "bypassed for every check");
    H.runCommand(admin, `ac bypass ${p.name}`);
    ticks(1);
    assert.equal(core.isChecked(p, "combat.cps"), true, "checked again");
    assert.notEqual(H.runCommand(p, `ac reset ${admin.name}`).status, 0, "a player cannot use /ac");
});

test("opt-in punishment never kicks or bans by a name that could hit another player", () => {
    fresh();
    only("combat.reach");
    setCfg("combat.reach", { punish: "kick", punishAt: 1 });
    const mod = addPlayer("Mod", { staff: true });
    addPlayer("Steve", { exact: true });
    for (const name of ['Steve"', "Steve\\", "steve"]) {
        const p = addPlayer(name, { exact: true });
        core.flag(p, "combat.reach", "reach 9.0 > 4.5");
        ticks(2); // the punishment, then the staff line
        H.removePlayer(p);
    }
    assert.deepEqual(kicks(), [], "nobody kicked");
    assert.ok(alertsTo(mod).some((a) => a.includes("was not kicked") && a.includes("Reach")), alertsTo(mod).join(" | "));
    setCfg("combat.reach", { punish: "ban" });
    const twin = addPlayer("STEVE", { exact: true });
    core.flag(twin, "combat.reach", "reach 9.0 > 4.5");
    ticks(2);
    assert.equal(bans().length, 0, "no ban whose kick could reach the other Steve");
    const solo = addPlayer("Alex", { exact: true });
    core.flag(solo, "combat.reach", "reach 9.0 > 4.5");
    ticks(2);
    assert.equal(bans().filter((b) => b.id === solo.id).length, 1, "a name only Alex has is banned as set");
    assert.equal(kicks().length, 1);
    assert.ok(kicks()[0].startsWith('kick "Alex"'), kicks()[0]);
});

test("reset part: VL, flags, bypass tag, Test me, the keep list and Taken Items all go", async () => {
    fresh();
    const { resetPlayer } = await import(`${S}core/reset.js`);
    const p = addPlayer("Reset", { admin: true });
    const other = addPlayer("Other");
    core.setTesterMode(p, true);
    core.setAlertsOn(p, false);
    core.flag(p, "combat.reach", "reach 9.0 > 4.5", 3);
    p.addTag(core.BYPASS_TAG);
    permit.keepItems(p, ["minecraft:barrier"]);
    taken.recordTaken(p, "items.illegal", [{ stack: new ItemStack("minecraft:barrier", 4), amount: 4 }], true);
    taken.recordTaken(other, "items.illegal", [{ stack: new ItemStack("minecraft:jigsaw", 1), amount: 1 }], true);
    const out = resetPlayer({ id: p.id, name: p.name, player: p }, ["anticheat"]);
    assert.deepEqual(out.failed, []);
    assert.deepEqual(core.vlOf(p), {});
    assert.equal(core.recentFlags(200).filter((f) => f.p === p.id).length, 0);
    assert.equal(p.hasTag(core.BYPASS_TAG), false);
    assert.equal(core.testerMode(p), false);
    assert.equal(core.alertsOn(p), true, "their own alert toggle is back to on");
    assert.equal(permit.keptItems(p).size, 0, "the keep list is empty");
    assert.equal(p.getDynamicProperty(permit.KEPT_ITEMS), undefined);
    assert.equal(taken.takenList().filter((e) => e.p === p.id).length, 0, "their Taken Items are gone");
    assert.equal(taken.takenList().filter((e) => e.p === other.id).length, 1, "someone else's stay");
});

test("Creative Lock adds no VL: no Punish fields on its screen and an opt-in punish never fires", async () => {
    fresh();
    only("items.creative");
    const admin = addPlayer("Owner", { admin: true });
    const def = core.getCheck("items.creative");
    const labels = A.menu.checkFields(def, core.checkCfg(def.id)).map((f) => plain(f.label));
    assert.equal(labels.length, 2 + def.settings.length);
    assert.equal(labels.some((l) => /Punish|ban length|VL removed/i.test(l)), false, labels.join(" | "));
    const page = ui.discover(admin);
    A.menu.openCheck(admin, def.id, () => undefined);
    const body = plain((await page).body);
    assert.ok(body.includes("Adds no VL") && !body.includes("Punish:"), body);
    setCfg(def.id, { punish: "kick", punishAt: 1 });
    const p = addPlayer("Builder");
    core.flag(p, def.id, "creative");
    ticks(1);
    assert.equal(vl(p, def.id), 0);
    assert.deepEqual(kicks(), []);
});

test("alerts stay readable: a quoted detail or a coloured name cannot recolour the [AC] line", () => {
    fresh();
    only("chat.repeat");
    const mod = addPlayer("Mod", { staff: true });
    const p = addPlayer("§kGlitch§r", { exact: true });
    core.flag(p, "chat.repeat", '"§4§lBUY\nNOW" x3');
    ticks(1);
    const raw = mod.messages.filter((m) => m.includes("[AC]"));
    assert.equal(raw.length, 1);
    assert.equal(raw[0], '§c[AC]§r Glitch §7failed §fRepeated Messages§7 ("BUY NOW" x3) §8VL 1');
    assert.equal(flagsFor("chat.repeat", p)[0].d, '"BUY NOW" x3', "the flag list keeps the clean detail");
});

await run();

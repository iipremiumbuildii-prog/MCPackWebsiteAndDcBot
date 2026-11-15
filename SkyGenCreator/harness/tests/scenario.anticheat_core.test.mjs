// scenario.anticheat_core - the anti-cheat engine (anticheat/core*.js), its menus and /ac.
// Stand-in checks ("t.*" ids) are registered here so the engine is tested without the check
// agents' files; the menu tests ALSO walk every real check that is registered (each one's screen
// and settings modal must render, fit the form rules and round-trip without changing a value).
// Not covered here: what the real checks detect (scenario.anticheat_<group> tests).
import { addPlayer, alertsTo, assert, bans, flags, flagsFor, fresh, GameMode, H, kicks, setupAntiCheat, settle, ticks, ui, vl, world } from "./anticheat_lib.mjs";
import { run, test } from "./lib.mjs";

const A = await setupAntiCheat();
const core = A.core;
const plain = (t) => String(t ?? "").replace(/§[\s\S]?/g, "");

// fresh() + every REAL check off: the test players float in an empty mock world, and the movement
// tracker (rightly) flags standing on air - only the stand-in checks may add VL here.
function reset() {
    fresh();
    for (const c of core.listChecks()) if (!c.id.startsWith("t.")) core.setCheckCfg(c.id, { on: false });
}

H.clearWarnings();
core.registerCheck({
    id: "t.block",
    name: "Test Block",
    group: "combat",
    about: "a stand-in check that blocks",
    defaults: { action: "block", cap: 20, mode: "a", strict: false, list: ["x"] },
    settings: [
        { key: "cap", label: "Cap", type: "slider", min: 8, max: 40 },
        { key: "mode", label: "Mode", type: "dropdown", options: ["a", { value: "b", label: "Bee" }] },
        { key: "strict", label: "Strict", type: "toggle" },
    ],
});
core.registerCheck({ id: "t.alert", name: "Test Alert", group: "movement", about: "a stand-in check that alerts", defaults: { decay: 2 } });
core.registerCheck({ id: "t.creative", name: "Test Creative", group: "items", about: "runs on creative players", checksCreative: true, screens: [{ text: "Extra List", open: () => (extraOpened = true) }] });
let extraOpened = false;
const goodWarnings = H.getWarnings().filter((w) => w.includes("anti-cheat"));

test("registration: base defaults under the check's own, and no warning for a good definition", () => {
    reset();
    assert.deepEqual(goodWarnings, []);
    const c = core.checkCfg("t.block");
    assert.deepEqual(
        { on: c.on, action: c.action, punish: c.punish, punishAt: c.punishAt, banMinutes: c.banMinutes, decay: c.decay, cap: c.cap },
        { on: true, action: "block", punish: "none", punishAt: 20, banMinutes: 30, decay: 1, cap: 20 },
    );
    assert.equal(core.checkCfg("t.alert").action, "alert", "action defaults to alert");
    assert.deepEqual(core.listChecks("combat").map((x) => x.id).filter((id) => id.startsWith("t.")), ["t.block"]);
});

test("registration: a bad definition is repaired or skipped with a warning, never thrown", () => {
    reset();
    const long = core.registerCheck({ id: "t.long", name: "A Name Far Too Long For A Button", group: "chat", about: "x", defaults: { punish: "ban", action: "nuke" } });
    assert.equal(long.name.length, 18);
    assert.equal(core.checkCfg("t.long").punish, "none", "punish is forced to none - admins opt in");
    assert.equal(core.checkCfg("t.long").action, "alert");
    assert.equal(core.registerCheck({ id: "t.long", name: "Again", group: "chat" }), undefined, "a duplicate is skipped");
    assert.equal(core.registerCheck({ id: "t.nogroup", name: "No Group", group: "magic" }), undefined);
    assert.equal(core.getCheck("t.nogroup"), undefined);
    const w = H.getWarnings().filter((x) => x.includes("anti-cheat"));
    assert.equal(w.length, 5, w.join("\n"));
    core.setCheckCfg("t.long", { on: false }); // keep it out of the way
});

test("config: overrides merge over defaults, are cleaned, persist, and reset", () => {
    reset();
    core.setCheckCfg("t.block", { cap: 99, mode: "zzz", strict: "yes", bogus: 1, action: "alert", punish: "kick", punishAt: 0, list: ["a", "b"] });
    const c = core.checkCfg("t.block");
    assert.equal(c.cap, 40, "slider values are clamped to the slider");
    assert.equal(c.mode, "a", "an unknown dropdown value is ignored");
    assert.equal(c.strict, false, "a wrong type is ignored");
    assert.equal("bogus" in c, false, "unknown keys are dropped");
    assert.equal(c.action, "alert");
    assert.equal(c.punish, "kick");
    assert.equal(c.punishAt, 1, "punishAt is at least 1");
    assert.deepEqual(c.list, ["a", "b"]);
    core.setCheckCfg("t.block", { mode: "b", cap: 20 });
    assert.equal(core.checkCfg("t.block").mode, "b");
    H.runTicks(60); // the batched save lands
    const saved = JSON.parse(readStore("anticheat_cfg"));
    assert.equal(saved.c["t.block"].mode, "b");
    assert.equal("cap" in saved.c["t.block"], false, "a value equal to its default is not stored");
    core.resetCheckCfg("t.block");
    assert.equal(core.checkCfg("t.block").action, "block");
    core.setAcCfg({ alertCooldownSec: 999, alerts: "no", enabled: false });
    assert.equal(core.acCfg().alertCooldownSec, 60);
    assert.equal(core.acCfg().alerts, true);
    assert.equal(core.acCfg().enabled, false);
});

function readStore(key) {
    // core/db.js layout: "sg:<key>" = chunk count, "sg:<key>#<i>" = chunk i
    let text = "";
    const n = worldProp(`sg:${key}`);
    for (let i = 0; i < n; i++) text += worldProp(`sg:${key}#${i}`);
    return text;
}
function worldProp(id) {
    return world.getDynamicProperty(id);
}

test("flag: VL adds the weight, block vs alert decides the return, decay removes VL every 30 s", () => {
    reset();
    const p = addPlayer("Cheater");
    assert.equal(core.flag(p, "t.block", "cps 25"), true, "action block -> the caller cancels");
    assert.equal(core.flag(p, "t.block", "cps 26", 2.5), true);
    assert.equal(vl(p, "t.block"), 3.5);
    assert.equal(core.flag(p, "t.alert", "hover"), false, "action alert -> nothing is cancelled");
    assert.deepEqual(core.vlOf(p), { "t.block": 3.5, "t.alert": 1 });
    ticks(core.DECAY_TICKS);
    assert.equal(vl(p, "t.block"), 2.5, "decay 1");
    assert.equal(vl(p, "t.alert"), 0, "decay 2 took it to zero");
    core.setCheckCfg("t.block", { decay: 0 });
    ticks(core.DECAY_TICKS);
    assert.equal(vl(p, "t.block"), 2.5, "decay 0 keeps the VL");
    core.resetVl(p);
    assert.equal(vl(p, "t.block"), 0);
    core.setCheckCfg("t.block", { action: "alert" });
    assert.equal(core.flag(p, "t.block", "x"), false);
});

test("flag is safe inside a before-event: nothing changes the world until the next tick", () => {
    reset();
    const staff = addPlayer("Mod", { staff: true });
    const p = addPlayer("Cheater");
    core.setCheckCfg("t.block", { punish: "kick", punishAt: 1 });
    const out = H.runInReadonlyPhase(() => core.flag(p, "t.block", "inside"));
    assert.equal(out, true);
    assert.deepEqual(H.getExceptions(), []);
    assert.equal(kicks().length, 0, "not kicked synchronously");
    assert.equal(alertsTo(staff).length, 0, "not alerted synchronously");
    ticks(1);
    assert.equal(kicks().length, 1);
    assert.ok(alertsTo(staff).some((l) => l.includes("failed Test Block")));
});

test("punish: none by default, kick at punishAt (deferred, once), temp ban for banMinutes", () => {
    reset();
    const p = addPlayer("Cheater");
    for (let i = 0; i < 30; i++) core.flag(p, "t.block", "x");
    ticks(2);
    assert.equal(kicks().length, 0, "default punish none never kicks");
    core.resetVl(p);
    core.setCheckCfg("t.block", { punish: "kick", punishAt: 3 });
    core.flag(p, "t.block", "1");
    core.flag(p, "t.block", "2");
    ticks(1);
    assert.equal(kicks().length, 0, "below punishAt");
    core.flag(p, "t.block", "3");
    core.flag(p, "t.block", "4");
    assert.equal(kicks().length, 0, "deferred");
    ticks(1);
    assert.equal(kicks().length, 1, "one kick for one VL climb");
    assert.ok(kicks()[0].includes(p.name) && kicks()[0].includes("Anti-Cheat"));
    assert.equal(vl(p, "t.block"), 0, "VL starts again after the punishment");
    assert.ok(A.logs.readLog("ac").some((e) => e.x.includes("kicked for Test Block")));

    const q = addPlayer("Banned");
    core.setCheckCfg("t.block", { punish: "ban", punishAt: 2, banMinutes: 15 });
    core.flag(q, "t.block", "a");
    core.flag(q, "t.block", "b");
    ticks(1);
    const ban = bans().find((b) => b.id === q.id || b.n === q.name);
    assert.ok(ban, "temp banned");
    assert.ok(Math.abs(ban.until - ban.at - 15 * 60_000) < 1000, "for banMinutes");
    assert.ok(ban.r.includes("Test Block"));

    const r = addPlayer("Lucky");
    core.setCheckCfg("t.block", { punish: "kick", punishAt: 1 });
    core.flag(r, "t.block", "a");
    core.setCheckCfg("t.block", { punish: "none" }); // the admin changed their mind before the tick
    ticks(1);
    assert.equal(kicks().filter((k) => k.includes(r.name)).length, 0);
});

test("exemptions: admins (unless Test me), creative/spectator, ac:bypass, global and check off", () => {
    reset();
    const admin = addPlayer("Admin", { admin: true });
    const p = addPlayer("Plain");
    assert.equal(core.isChecked(admin, "t.block"), false, "exempt admins is on by default");
    assert.equal(core.flag(admin, "t.block", "x"), false);
    assert.equal(vl(admin, "t.block"), 0);
    core.setTesterMode(admin, true);
    assert.equal(core.isChecked(admin, "t.block"), true, "Test me");
    core.setTesterMode(admin, false);
    core.setAcCfg({ exemptAdmins: false });
    assert.equal(core.isChecked(admin, "t.block"), true);
    core.setAcCfg({ exemptAdmins: true });

    for (const mode of ["Creative", "Spectator"]) {
        p._gameMode = GameMode[mode];
        assert.equal(core.isChecked(p, "t.block"), false, mode);
        assert.equal(core.isChecked(p, "t.creative"), true, `a creative-lock style check still runs in ${mode}`);
    }
    p._gameMode = GameMode.Adventure;
    assert.equal(core.isChecked(p, "t.block"), true);
    p.addTag("ac:bypass");
    assert.equal(core.isChecked(p, "t.block"), false);
    assert.equal(core.isChecked(p, "t.creative"), false, "the tag beats everything");
    p.removeTag("ac:bypass");
    core.setCheckCfg("t.block", { on: false });
    assert.equal(core.isChecked(p, "t.block"), false);
    assert.equal(core.flag(p, "t.block", "x"), false);
    core.setCheckCfg("t.block", { on: true });
    core.setAcCfg({ enabled: false });
    assert.equal(core.isChecked(p, "t.block"), false);
    assert.equal(core.isChecked(p, "t.alert"), false);
    core.setAcCfg({ enabled: true });
    assert.equal(core.isChecked(p, "t.unknown"), false);
    assert.equal(core.flag(p, "t.unknown", "x"), false);
});

test("exempt(): a kind silences its own group for the given ticks; all silences every group", () => {
    reset();
    const p = addPlayer("Launched");
    core.exempt(p, "combat", 40);
    assert.equal(core.isExempt(p, "combat"), true);
    assert.equal(core.isExempt(p, "move"), false);
    assert.equal(core.flag(p, "t.block", "hit"), false, "combat check silenced");
    assert.equal(core.flag(p, "t.alert", "move") || vl(p, "t.alert"), 1, "movement check still counts");
    ticks(40);
    assert.equal(core.isExempt(p, "combat"), false, "expires after 40 ticks");
    assert.equal(core.flag(p, "t.block", "hit"), true);
    core.exempt(p, "move", 10);
    core.exempt(p, "move", 5); // a shorter one never cuts a longer one short
    ticks(6);
    assert.equal(core.isExempt(p, "move"), true);
    core.exempt(p, "all", 20);
    assert.equal(core.isExempt(p, "blocks"), true);
    assert.equal(core.flag(p, "t.creative", "x"), false, "all covers items/chat too");
    core.exempt(p, "warp", 20); // unknown kind: ignored
    ticks(21);
    assert.equal(core.isExempt(p, "all"), false);
    const q = addPlayer("Respawned");
    H.fireAfter("playerSpawn", { player: q, initialSpawn: false });
    assert.equal(core.isExempt(q, "move"), true, "a respawn is never a movement flag");
    assert.equal(core.isExempt(q, "combat"), false);
});

test("alerts: staff only, throttled per player and check, own toggle, global toggle, exact format", () => {
    reset();
    const mod = addPlayer("Mod", { staff: true });
    const admin = addPlayer("Owner", { admin: true });
    const pleb = addPlayer("Pleb");
    const p = addPlayer("Cheater");
    core.flag(p, "t.block", "cps 25");
    core.flag(p, "t.block", "cps 27");
    core.flag(p, "t.block", "cps 29");
    core.flag(p, "t.alert", "hover 3s");
    ticks(1);
    assert.deepEqual(alertsTo(mod), [`[AC] ${p.name} failed Test Block (cps 25) VL 1`, `[AC] ${p.name} failed Test Alert (hover 3s) VL 1`]);
    assert.equal(alertsTo(admin).length, 2);
    assert.equal(alertsTo(pleb).length, 0, "players never see alerts");
    assert.ok(mod.messages.some((m) => m === `§c[AC]§r ${p.name} §7failed §fTest Block§7 (cps 25) §8VL 1`), "the contract's exact line");
    const merged = flagsFor("t.block", p);
    assert.equal(merged.length, 1, "repeats inside the cooldown merge into one entry");
    assert.equal(merged[0].k, 3);
    assert.equal(merged[0].v, 3);
    assert.equal(merged[0].d, "cps 29");
    assert.equal(A.logs.readLog("ac").filter((e) => e.n === p.name).length, 2, "one staff-log line per alert");

    ticks(5 * 20);
    core.flag(p, "t.block", "cps 30");
    ticks(1);
    assert.equal(alertsTo(mod).length, 3, "after the cooldown a new alert");

    core.setAlertsOn(mod, false);
    core.setAcCfg({ alertCooldownSec: 0 });
    core.flag(p, "t.block", "again");
    ticks(1);
    assert.equal(alertsTo(mod).length, 3, "the moderator turned their alerts off");
    assert.equal(alertsTo(admin).length, 4);
    core.setAcCfg({ alerts: false });
    core.flag(p, "t.block", "again");
    ticks(1);
    assert.equal(alertsTo(admin).length, 4, "alerts off for everyone");
    core.setAlertsOn(mod, true);
    core.setAcCfg({ logFlags: false, alerts: true });
    const before = flags(500).length;
    core.flag(p, "t.alert", "nolog");
    assert.equal(flags(500).length, before, "flag log off");
});

test("recent flags: newest first, capped, cleared per player or all", () => {
    reset();
    core.setAcCfg({ alertCooldownSec: 0 });
    const a = addPlayer("A");
    const b = addPlayer("B");
    for (let i = 0; i < 230; i++) core.flag(i % 2 ? a : b, "t.alert", `n${i}`);
    const list = flags(1000);
    assert.equal(list.length, 200, "capped at 200");
    assert.equal(list[0].d, "n229");
    assert.equal(list[0].name, "Test Alert");
    core.clearFlags(a.id);
    assert.ok(flags(1000).every((f) => f.p === b.id));
    core.clearFlags();
    assert.equal(flags(10).length, 0);
});

// --- menus -------------------------------------------------------------------------------------------

async function shownForm(player, open) {
    const seen = ui.discover(player);
    await open();
    await settle();
    return seen;
}

test("menu: the front page, every group and every check screen render (real checks included)", async () => {
    reset();
    const admin = addPlayer("Owner", { admin: true });
    const front = await shownForm(admin, () => A.menu.openAntiCheat(admin, () => undefined));
    const texts = front.buttons.map((b) => plain(b.text));
    assert.ok(texts.some((t) => t.startsWith("Settings")));
    assert.ok(texts.some((t) => t.startsWith("Combat\n")));
    assert.ok(texts.some((t) => t.startsWith("Recent Flags")));
    assert.ok(texts.some((t) => t.startsWith("Player Lookup")));
    for (const g of core.GROUPS.filter((x) => core.listChecks(x).length)) {
        const form = await shownForm(admin, () => A.menu.openGroup(admin, g, () => undefined));
        assert.equal(form.buttons.length, core.listChecks(g).length + 3, `${g}: checks + all on + all off + back`);
    }
    for (const c of core.listChecks()) {
        const form = await shownForm(admin, () => A.menu.openCheck(admin, c.id, () => undefined));
        assert.equal(form.title, c.name);
        const modalForm = await shownForm(admin, () => A.menu.editCheck(admin, c.id, () => undefined));
        // on + action, then punish / punish at / ban length / decay unless the check adds no VL
        assert.equal(modalForm.fields.length, (c.noVl ? 2 : 6) + c.settings.length, `${c.id}: base fields + its settings`);
    }
    ui.pick(admin, "Extra List");
    await A.menu.openCheck(admin, "t.creative", () => undefined);
    await settle();
    assert.equal(extraOpened, true, "a check's own extra screen opens from its page");
    assert.deepEqual(H.getExceptions(), []);
});

test("menu: every check's settings sit inside their own slider / dropdown and survive a save unchanged", async () => {
    reset();
    const admin = addPlayer("Owner", { admin: true });
    const problems = [];
    for (const c of core.listChecks()) {
        const cfg = core.checkCfg(c.id);
        for (const s of c.settings) {
            const v = cfg[s.key];
            if (s.type === "slider") {
                if (!(s.min < s.max)) problems.push(`${c.id}.${s.key}: min ${s.min} max ${s.max}`);
                if (!(v >= s.min && v <= s.max)) problems.push(`${c.id}.${s.key}: default ${v} outside ${s.min}-${s.max}`);
                const step = s.step ?? 1;
                if (Math.abs(((v - s.min) / step) - Math.round((v - s.min) / step)) > 1e-6) problems.push(`${c.id}.${s.key}: default ${v} is off the slider's step ${step}`);
            }
            if (s.type === "dropdown" && !(s.options ?? []).some((o) => (o && typeof o === "object" ? o.value : o) === v)) problems.push(`${c.id}.${s.key}: default ${v} is not an option`);
            if (s.type === "toggle" && typeof v !== "boolean") problems.push(`${c.id}.${s.key}: toggle default is not a boolean`);
        }
        const before = JSON.stringify(cfg);
        const declared = await shownForm(admin, () => A.menu.editCheck(admin, c.id, () => undefined));
        ui.respond(admin, { formValues: declared.fields.map((f) => (f.kind === "dropdown" ? f.defaultValueIndex : f.defaultValue)) });
        await A.menu.editCheck(admin, c.id, () => undefined);
        await settle();
        if (JSON.stringify(core.checkCfg(c.id)) !== before) problems.push(`${c.id}: saving the form unchanged changed ${before} -> ${JSON.stringify(core.checkCfg(c.id))}`);
    }
    assert.deepEqual(problems, []);
});

test("menu: editing a check and the global settings saves what was picked", async () => {
    reset();
    const admin = addPlayer("Owner", { admin: true });
    // on, action (0 block / 1 alert), punish (none/kick/ban), punishAt, banMinutes index, decay, cap, mode, strict
    ui.respond(admin, { formValues: [false, 1, 2, 7, 0, 3, 33, 1, true] });
    await A.menu.editCheck(admin, "t.block", () => undefined);
    const c = core.checkCfg("t.block");
    assert.deepEqual([c.on, c.action, c.punish, c.punishAt, c.banMinutes, c.decay, c.cap, c.mode, c.strict], [false, "alert", "ban", 7, 5, 3, 33, "b", true]);
    // enabled, exemptAdmins, alerts, cooldown, logFlags, my alerts, Test me
    ui.respond(admin, { formValues: [true, false, true, 10, true, false, true] });
    await A.menu.openGlobal(admin, () => undefined);
    assert.deepEqual(core.acCfg(), { enabled: true, exemptAdmins: false, alerts: true, alertCooldownSec: 10, logFlags: true });
    assert.equal(core.alertsOn(admin), false);
    assert.equal(core.testerMode(admin), true);
    const p = addPlayer("Cheater");
    core.flag(p, "t.alert", "seen");
    ui.pick(admin, "§lReset VL§r\n§8every check to 0");
    ui.respond(admin, { canceled: true });
    await A.players.openPlayer(admin, { id: p.id, name: p.name }, () => undefined);
    await settle();
    assert.equal(vl(p, "t.alert"), 0, "Reset VL from Player Lookup");
});

test("menu: Reset Everyone's VL keeps exemptions; Bypass toggles the tag; decay forgets empty records", async () => {
    reset();
    const admin = addPlayer("Owner", { admin: true });
    const a = addPlayer("A");
    const b = addPlayer("B");
    core.flag(a, "t.block", "x", 2);
    core.flag(b, "t.alert", "y", 5);
    core.exempt(b, "move", 100);
    ui.pick(admin, "§cReset Everyone's VL");
    ui.respond(admin, { selection: 1 }); // confirm: Reset
    ui.respond(admin, { canceled: true });
    await A.players.openLookup(admin, () => undefined);
    await settle();
    assert.deepEqual([core.vlOf(a), core.vlOf(b)], [{}, {}]);
    assert.equal(core.isExempt(b, "move"), true, "an exemption survives the reset");
    ui.pick(admin, "§lBypass: §7off§r\n§8never checked when on");
    ui.respond(admin, { canceled: true });
    await A.players.openPlayer(admin, { id: a.id, name: a.name }, () => undefined);
    await settle();
    assert.equal(a.hasTag("ac:bypass"), true);
    core.flag(b, "t.block", "z", 0.5);
    ticks(core.DECAY_TICKS * 2);
    assert.deepEqual(core.vlOf(b), {});
    assert.equal(core.isExempt(b, "move"), false);
});

test("menu: a non-admin cannot open it or use a button", async () => {
    reset();
    const p = addPlayer("Pleb");
    const out = A.menu.openAntiCheat(p, () => undefined);
    assert.equal(out, undefined);
    assert.ok(p.messages.some((m) => plain(m).includes("admin")));
});

// --- /ac -----------------------------------------------------------------------------------------------

test("/ac vl, reset, bypass, alerts - admins only", async () => {
    reset();
    const admin = addPlayer("Owner", { op: true });
    const p = addPlayer("Cheater");
    core.flag(p, "t.block", "x", 4);
    H.runCommand(admin, `ac vl ${p.name}`);
    ticks(1);
    assert.ok(admin.messages.some((m) => plain(m).includes("total VL 4") && plain(m).includes("Test Block: 4")), admin.messages.join("\n"));
    H.runCommand(admin, `ac reset ${p.name}`);
    ticks(1);
    assert.equal(vl(p, "t.block"), 0);
    H.runCommand(admin, `ac bypass ${p.name}`);
    ticks(1);
    assert.equal(p.hasTag("ac:bypass"), true);
    H.runCommand(admin, `ac bypass ${p.name}`);
    ticks(1);
    assert.equal(p.hasTag("ac:bypass"), false);
    H.runCommand(admin, "ac alerts");
    ticks(1);
    assert.equal(core.alertsOn(admin), false);
    H.runCommand(admin, "ac vl Nobody");
    ticks(1);
    assert.ok(admin.messages.some((m) => plain(m).includes('No online player or flag record named "Nobody"')));
    const res = H.runCommand(p, "ac vl Owner");
    assert.notEqual(res.status, 0, "a non-op player is refused");
    const seen = ui.discover(admin);
    H.runCommand(admin, "ac");
    ticks(1);
    await settle();
    assert.equal(plain((await seen).title), "Anti-Cheat", "/ac alone opens the menu");
});

test("reset part: a reset player loses VL, flags and the bypass tag", async () => {
    reset();
    const { resetPlayer, resetParts } = await import("../../BP/scripts/core/reset.js");
    assert.ok(resetParts().some((x) => x.id === "anticheat"));
    const p = addPlayer("Reset");
    core.flag(p, "t.block", "x", 3);
    p.addTag("ac:bypass");
    const out = resetPlayer({ id: p.id, name: p.name, player: p }, ["anticheat"]);
    assert.deepEqual(out.failed, []);
    assert.equal(vl(p, "t.block"), 0);
    assert.equal(flagsFor("t.block", p).length, 0);
    assert.equal(p.hasTag("ac:bypass"), false);
});

await run();

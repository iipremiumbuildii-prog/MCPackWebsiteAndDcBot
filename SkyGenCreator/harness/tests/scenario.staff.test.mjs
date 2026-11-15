// Scenario tests for staff/ (moderation and staff tools). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.staff.test.mjs
// Everything a staff member does goes through the real forms (__uiHarness answers queued before
// the form is shown; an unanswered form fails) or the real command path.
//
// The mock's dimension.runCommand does nothing, so this file wraps it: `kick "<name>" <message>`
// is recorded and the player is disconnected one tick later (playerLeave before/after fired), the
// way the engine does it. A name in HOSTS is refused, like the host of a locally hosted world.
//
// NOT covered here: spectate, heal/feed/god on a target, game mode switching, log paging, the
// staff settings form, the ender chest wipe (/replaceitem is only recorded, never executed).
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { EnchantmentTypes, EquipmentSlot, InputPermissionCategory, ItemStack, system, world, __harness as H } from "../mock/server.js";
import { ActionFormData, ModalFormData, __uiHarness as ui } from "../mock/server-ui.js";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
await import("../../BP/scripts/staff/index.js");
const punish = await import("../../BP/scripts/staff/punish.js");
const logs = await import("../../BP/scripts/staff/logs.js");
const config = await import("../../BP/scripts/staff/config.js");
const { openStaffMenu } = await import("../../BP/scripts/staff/menu.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
getModule("staff").init();

// --- clock: bans and cooldowns run on Date.now() -------------------------------------------------
const realNow = Date.now.bind(Date);
let clockOffset = 0;
Date.now = () => realNow() + clockOffset;

// --- forms --------------------------------------------------------------------------------------
const lastForm = new Map(); // player id -> the ActionFormData / ModalFormData shown last
for (const Cls of [ActionFormData, ModalFormData]) {
    const show = Cls.prototype.show;
    Cls.prototype.show = function (p) {
        lastForm.set(p.id, this);
        return show.call(this, p);
    };
}
const textOf = (b) => (typeof b?.text === "string" ? b.text : "");

// Answer the next action form with the first button whose text contains `part`. `before` runs at
// the moment the answer is taken - i.e. while that form is on screen (used to demote a moderator).
function pick(p, part, before) {
    ui.respond(p, {
        get text() {
            before?.();
            const form = lastForm.get(p.id);
            const hit = form?._buttons?.find((b) => textOf(b).includes(part));
            if (!hit) throw new Error(`no button containing "${part}" on ${JSON.stringify(form?._title)}: ${form?._buttons?.map(textOf).join(" | ")}`);
            return hit.text;
        },
    });
}
const values = (p, list) => ui.respond(p, { formValues: list });
// formValues computed from the modal being shown (a dropdown's index depends on who is online)
const valuesFrom = (p, fn) =>
    ui.respond(p, {
        get formValues() {
            return fn(lastForm.get(p.id)._fields);
        },
    });
const yes = (p) => ui.respond(p, { selection: 1 });
const close = (p) => ui.respond(p, { canceled: true });
const settle = () => new Promise((r) => setImmediate(r));

function clean(label = "") {
    assert.equal(ui.hasUnansweredForm(), false, `${label}${ui.takeUnansweredFailure()}`);
    const ex = H.getExceptions();
    assert.deepEqual(ex.map((e) => e?.stack ?? String(e)), [], `${label}exceptions`);
}

// --- players, joins, kicks -----------------------------------------------------------------------
const HOSTS = new Set();
const kicks = [];
const ranCommands = [];
const overworld = H.dimension("minecraft:overworld");
const baseRun = overworld.runCommand;
overworld.runCommand = function (text) {
    ranCommands.push(text);
    const m = /^kick "([^"]+)" ([\s\S]*)$/.exec(text);
    if (!m) return baseRun.call(this, text);
    const p = world.getAllPlayers().find((x) => x.name === m[1]);
    if (!p || HOSTS.has(p.name)) return { successCount: 0 };
    kicks.push({ name: m[1], message: m[2] });
    system.run(() => {
        if (p.isValid) leave(p);
    });
    return { successCount: 1 };
};
const kicked = (name) => kicks.filter((k) => k.name === name);

function join(p) {
    if (!p.isValid) H.rejoinPlayer(p);
    H.fireAfter("playerJoin", { playerId: p.id, playerName: p.name });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
}
function leave(p) {
    H.fireBefore("playerLeave", { player: p });
    H.removePlayer(p);
    H.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
}
function mk(name, { op = false, mod = false } = {}) {
    const p = H.addPlayer({ name, op, location: { x: 10, y: 70, z: 10 } });
    if (mod) p.addTag("sgmod");
    join(p);
    return p;
}
const said = (p, part) => p.messages.some((m) => m.includes(part));

const owner = mk("Owner", { op: true });
const mod = mk("ModA", { mod: true });

// -------------------------------------------------------------------------------------------------

test("a moderator (tag only, not op) opens the Staff Menu with /staff", async () => {
    ui.clear();
    close(mod);
    const res = H.runCommand(mod, "staff");
    assert.equal(res.status, 0, JSON.stringify(res));
    H.runTicks(1);
    await settle();
    assert.equal(lastForm.get(mod.id)?._title, "§l§cStaff Menu");
    clean();
});

test("ban an online player through the menus: kicked at once with the ban screen", async () => {
    ui.clear();
    const bad = mk("Griefer1");
    pick(mod, "Online Players");
    pick(mod, "Griefer1");
    pick(mod, "Ban");
    values(mod, [1, "", 1, ""]); // Griefing, 1 day
    close(mod); // the card comes back after the ban
    await openStaffMenu(mod);
    H.runTicks(2);
    clean();
    const k = kicked("Griefer1");
    assert.equal(k.length, 1, "kicked once");
    assert.match(k[0].message, /banned/);
    assert.match(k[0].message, /Griefing/);
    assert.match(k[0].message, /Time left: §f1d 0h|Time left: §f23h/);
    assert.equal(bad.isValid, false, "disconnected");
    assert.equal(punish.activeBan(bad)?.r, "Griefing");
    assert.ok(logs.readLog("mod", "Griefer1").some((e) => e.x.startsWith("banned Griefer1")));
});

test("ban an offline player by name: turned away on join; a never-seen name too; expiry; unban", async () => {
    ui.clear();
    const alt = mk("AltAccount");
    leave(alt);
    pick(mod, "Bans");
    pick(mod, "Ban someone by name");
    values(mod, ["altaccount", 0, "x-ray", 5, "2h"]); // Cheating + detail, custom 2h
    close(mod); // back to the ban list
    await openStaffMenu(mod);
    clean();
    const ban = punish.banOf(alt.id);
    assert.equal(ban?.r, "Cheating / hacking - x-ray", "the register resolved the name to the account");
    join(alt);
    H.runTicks(2);
    assert.equal(kicked("AltAccount").length, 1, "kicked on join");
    assert.equal(alt.isValid, false);

    // a name that has never joined: confirm, then it waits for them
    pick(mod, "Bans");
    pick(mod, "Ban someone by name");
    values(mod, ["NewKid", 5, "ban evasion", 4, ""]); // Bad language + detail, permanent
    yes(mod); // "Nobody called NewKid has joined - ban the name anyway?"
    close(mod);
    await openStaffMenu(mod);
    clean();
    const kid = H.addPlayer({ name: "NewKid" });
    join(kid);
    H.runTicks(2);
    assert.equal(kicked("NewKid").length, 1, "name ban applies on first join");
    assert.equal(punish.banOf(kid.id)?.until, 0, "the name ban moved onto the account id, permanent");

    // the 2h ban expires
    clockOffset += 3 * 3600 * 1000;
    join(alt);
    H.runTicks(3);
    assert.equal(kicked("AltAccount").length, 1, "not kicked again after expiry");
    assert.equal(alt.isValid, true);
    assert.ok(logs.readLog("mod", "AltAccount").some((e) => e.x.includes("expired")));

    // unban NewKid from the ban list
    pick(mod, "Bans");
    pick(mod, "NewKid");
    pick(mod, "Unban");
    yes(mod);
    close(mod);
    await openStaffMenu(mod);
    clean();
    join(kid);
    H.runTicks(3);
    assert.equal(kid.isValid, true, "unbanned player stays");
    assert.equal(kicked("NewKid").length, 1);
});

test("warnings: shown to the player, the third one bans automatically (1d default)", async () => {
    ui.clear();
    const w = mk("Warned1");
    pick(mod, "Online Players");
    pick(mod, "Warned1");
    pick(mod, "Warn");
    values(mod, [4, ""]); // Spamming
    close(mod);
    await openStaffMenu(mod);
    clean();
    assert.ok(said(w, "WARNING"), "the player sees the warning");
    assert.equal(punish.warningsOf(w.id).length, 1);

    H.runCommand(owner, 'warn Warned1 "spamming chat"');
    H.runTicks(1);
    assert.equal(punish.warningsOf(w.id).length, 2);
    assert.equal(w.isValid, true, "two warnings: no ban yet");
    H.runCommand(owner, "warn Warned1 again");
    H.runTicks(3);
    const ban = punish.banOf(w.id);
    assert.equal(ban?.by, "auto (warnings)");
    assert.match(ban.r, /3 warnings \(latest: again\)/);
    assert.ok(Math.abs(ban.until - Date.now() - 86400000) < 5000, "one day");
    assert.equal(kicked("Warned1").length, 1);
    assert.equal(w.isValid, false);
    clean();
});

test("freeze: input locked, pinned, kept across a relog; released when the moderator leaves; restored on join", async () => {
    ui.clear();
    const f = mk("Frozen1");
    const locked = () =>
        !f.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Movement) &&
        !f.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Camera);
    pick(mod, "Online Players");
    pick(mod, "Frozen1");
    pick(mod, "Freeze");
    close(mod);
    await openStaffMenu(mod);
    clean();
    assert.ok(locked(), "movement and camera off");

    // pinned: knocked away -> put back
    f.teleport({ x: 40, y: 70, z: 40 });
    H.runTicks(40);
    assert.ok(Math.abs(f.location.x - 10) < 1 && Math.abs(f.location.z - 10) < 1, "snapped back");

    // relog, and assume the game handed movement back on the new session
    leave(f);
    f.inputPermissions.__disabled.clear();
    join(f);
    assert.ok(locked(), "frozen again after relog (the moderator is still online)");
    assert.ok(said(f, "still frozen"));

    // an admin unfreezes with the command
    H.runCommand(owner, "freeze Frozen1");
    H.runTicks(1);
    assert.equal(locked(), false, "unfrozen");

    // freeze again, then the moderator leaves: released on the spot
    pick(mod, "Online Players");
    pick(mod, "Frozen1");
    pick(mod, "Freeze");
    close(mod);
    await openStaffMenu(mod);
    assert.ok(locked());
    leave(mod);
    assert.equal(locked(), false, "released when the moderator left");
    join(mod);

    // frozen, the player leaves, the moderator leaves: their movement comes back when they return
    pick(mod, "Online Players");
    pick(mod, "Frozen1");
    pick(mod, "Freeze");
    close(mod);
    await openStaffMenu(mod);
    leave(f);
    leave(mod);
    assert.ok(f.inputPermissions.__disabled.size > 0, "still locked on the offline player object");
    join(f);
    assert.equal(locked(), false, "restored on join");
    join(mod);
    clean();
});

test("vanish: invisible without particles, no name tag, left out of the pack's lists, re-applied on respawn", async () => {
    ui.clear();
    const effects = [];
    const add = mod.addEffect;
    mod.addEffect = (id, duration, options) => {
        effects.push({ id, duration, options });
        return add(id, duration, options);
    };
    pick(mod, "My Tools");
    pick(mod, "Vanish: off");
    close(mod); // My Tools again
    await openStaffMenu(mod);
    clean();
    const inv = effects.find((e) => e.id === "invisibility");
    assert.ok(inv, "invisibility added");
    assert.equal(inv.options.showParticles, false);
    assert.equal(mod.nameTag, "");
    assert.ok(!config.visiblePlayers().includes(mod), "not in visiblePlayers()");

    // a player's /report list does not offer the vanished moderator
    const rp = mk("Reporter1");
    close(rp);
    H.runCommand(rp, "report");
    H.runTicks(1);
    await settle();
    const who = lastForm.get(rp.id)._fields[0].items;
    assert.ok(who.includes("Owner") && !who.includes("ModA"), `report list: ${who}`);
    clean();

    // death + respawn: the rank module rewrites the name tag, the effects are gone
    effects.length = 0;
    mod.nameTag = "§7[Member] ModA";
    H.fireAfter("playerSpawn", { player: mod, initialSpawn: false });
    H.runTicks(1);
    assert.ok(effects.some((e) => e.id === "invisibility"), "re-applied on respawn");
    assert.equal(mod.nameTag, "");

    pick(mod, "My Tools");
    pick(mod, "Vanish: ON");
    close(mod);
    await openStaffMenu(mod);
    clean();
    assert.equal(mod.nameTag, "§7[Rookie]§r ModA", "name tag back, rebuilt by the rank module (eco/ranks.js applyPrefix)");
    assert.ok(config.visiblePlayers().includes(mod));
    mod.addEffect = add;
});

test("inventory: chest grid, take a stack, copy (admins only), clear with confirm", async () => {
    ui.clear();
    const v = mk("Victim1");
    const inv = v.getComponent("minecraft:inventory").container;
    inv.setItem(0, new ItemStack("minecraft:diamond", 5));
    const sword = new ItemStack("minecraft:diamond_sword", 1);
    sword.nameTag = "Excalibur";
    inv.setItem(1, sword);
    inv.getItem(1).getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get("sharpness"), level: 3 });
    v.getComponent("minecraft:equippable").setEquipment(EquipmentSlot.Head, new ItemStack("minecraft:iron_helmet", 1));
    // The chest grid (staff/inv.js, more in scenario.staff_invsee): page 1 = the hotbar over
    // inventory row 1, then the bottom row, helmet first. Tiles show icons, so tap by position.
    const TILE = { diamonds: 0, Excalibur: 1, "Iron Helmet": 18 };
    const open = (p, stack) => {
        pick(p, "Online Players");
        pick(p, "Victim1");
        pick(p, p === owner ? "Inventory list" : "Inventory"); // an admin's plain "Inventory" opens the chest
        ui.respond(p, { selection: TILE[stack] });
    };
    const ownerInv = owner.getComponent("minecraft:inventory").container;

    // the detail screen shows name + enchantments; a moderator gets no "Copy to me"
    open(mod, "Excalibur");
    close(mod);
    await openStaffMenu(mod);
    const detail = lastForm.get(mod.id);
    assert.match(detail._title, /Excalibur/);
    assert.match(detail._body, /Sharpness 3/);
    assert.ok(!detail._buttons.some((b) => textOf(b).includes("Copy to me")), "moderators cannot copy");

    open(owner, "diamonds");
    pick(owner, "Take this stack");
    close(owner); // the grid again
    await openStaffMenu(owner);
    clean();
    assert.equal(inv.getItem(0), undefined, "taken from them");
    assert.ok(ownerInv.__slots.some((s) => s?.typeId === "minecraft:diamond" && s.amount === 5), "into the admin's inventory");

    open(owner, "Excalibur");
    pick(owner, "Copy to me");
    close(owner);
    await openStaffMenu(owner);
    clean();
    assert.equal(inv.getItem(1)?.nameTag, "Excalibur", "they keep theirs");
    assert.ok(ownerInv.__slots.some((s) => s?.nameTag === "Excalibur"), "the admin has a copy");

    open(owner, "Iron Helmet");
    pick(owner, "Clear it");
    yes(owner);
    close(owner);
    await openStaffMenu(owner);
    clean();
    assert.equal(v.getComponent("minecraft:equippable").getEquipment(EquipmentSlot.Head), undefined, "helmet deleted");
    assert.ok(logs.readLog("mod", "Victim1").length >= 3);
});

test("reports: file, staff notice, cooldown, claim, resolve (reporter told), delete", async () => {
    ui.clear();
    const r = mk("Reporter2");
    const s = mk("Suspect2");
    valuesFrom(r, (fields) => [fields[0].items.indexOf("Suspect2"), 1, "broke my house"]);
    H.runCommand(r, "report");
    H.runTicks(1);
    await settle();
    clean();
    assert.ok(said(r, "your report about Suspect2"), "reporter thanked");
    assert.ok(said(mod, "reported §eSuspect2"), "online staff notified");

    // cooldown: no form, a message instead
    H.runCommand(r, "report Suspect2");
    H.runTicks(1);
    await settle();
    clean("cooldown must not show a form: ");
    assert.ok(said(r, "You can send another report in"));

    pick(mod, "Reports");
    pick(mod, "Suspect2");
    pick(mod, "Claim");
    pick(mod, "Resolve");
    values(mod, ["warned them"]);
    pick(mod, "Delete");
    yes(mod);
    close(mod); // the report list
    await openStaffMenu(mod);
    clean();
    assert.ok(said(r, "has been handled"), "reporter told it was handled");
    const trail = logs.readLog("mod", "Suspect2").map((e) => e.x);
    assert.ok(trail.some((x) => x.endsWith("-> claimed")) && trail.some((x) => x.endsWith("-> resolved")) && trail.some((x) => x.startsWith("deleted report")), trail.join(" | "));

    // cooldown over: the form opens again
    clockOffset += 121 * 1000;
    lastForm.delete(r.id);
    close(r);
    H.runCommand(r, "report");
    H.runTicks(1);
    await settle();
    clean();
    assert.equal(lastForm.get(r.id)._title, "Report a Player");
    void s;
});

test("maintenance: kicks non-staff, turns non-staff away, lets staff in; off again by command", async () => {
    ui.clear();
    const g = mk("Guest1");
    H.clearWorldMessages();
    pick(owner, "Maintenance");
    pick(owner, "Turn maintenance ON");
    yes(owner);
    close(owner);
    await openStaffMenu(owner);
    H.runTicks(2);
    clean();
    assert.ok(H.worldMessages().some((m) => m.includes("Maintenance mode is ON")), "broadcast");
    assert.equal(kicked("Guest1").length, 1);
    assert.match(kicked("Guest1")[0].message, /maintenance/);
    assert.equal(g.isValid, false);
    assert.equal(mod.isValid, true, "online staff stay");

    const late = H.addPlayer({ name: "Late1" });
    join(late);
    H.runTicks(2);
    assert.equal(late.isValid, false, "non-staff turned away");
    const mod2 = H.addPlayer({ name: "Mod2" });
    mod2.addTag("sgmod");
    join(mod2);
    H.runTicks(2);
    assert.equal(mod2.isValid, true, "staff may join");

    H.runCommand(owner, "maintenance off");
    H.runTicks(1);
    join(late);
    H.runTicks(2);
    assert.equal(late.isValid, true);
    clean();
});

test("a kick the game refuses (world host) is reported, not retried forever", async () => {
    ui.clear();
    const host = mk("HostGuy");
    HOSTS.add("HostGuy");
    H.runCommand(owner, "ban HostGuy 1d testing");
    H.runTicks(1);
    assert.ok(said(owner, "cannot be kicked"), "the admin is told plainly");
    H.runTicks(400);
    assert.ok(said(mod, "could not be kicked after 3 tries"), "staff told once the retries ran out");
    const tries = ranCommands.filter((c) => c.startsWith('kick "HostGuy"')).length;
    assert.equal(tries, 3);
    HOSTS.delete("HostGuy");
    punish.unban("HostGuy", "test");
    assert.equal(host.isValid, true);
    clean();
});

test("command log records commands (name, player, args)", () => {
    const entries = logs.readLog("cmd", "Owner").map((e) => e.x);
    assert.ok(entries.includes('/warn Warned1 "spamming chat"'), entries.join(" | "));
    assert.ok(entries.includes("/maintenance off"));
    assert.ok(logs.readLog("cmd", "Reporter2").some((e) => e.x === "/report"));
    assert.ok(logs.readLog("join", "Late1").some((e) => e.x === "joined"));
    assert.ok(logs.readLog("join", "Guest1").some((e) => e.x === "left"));
});

test("status, logs and the chat page open without errors", async () => {
    ui.clear();
    pick(owner, "Server Status");
    close(owner);
    await openStaffMenu(owner);
    assert.match(lastForm.get(owner.id)._body, /TPS: §.20\.0/);
    pick(owner, "Logs");
    pick(owner, "Commands");
    close(owner);
    await openStaffMenu(owner);
    assert.match(lastForm.get(owner.id)._body, /\/maintenance off/);
    close(owner);
    await openStaffMenu(owner);
    assert.match(lastForm.get(owner.id)._body, /not built yet/, "one body line now, not a dead button");
    assert.ok(!lastForm.get(owner.id)._buttons.some((b) => textOf(b).includes("Mute")));
    H.runCommand(owner, "tps");
    H.runTicks(1);
    assert.ok(said(owner, "TPS"));
    clean();
});

test("an admin hands out the moderator tag from the player card (moderators cannot)", async () => {
    ui.clear();
    const n = mk("Newbie");
    pick(owner, "Online Players");
    pick(owner, "Newbie");
    pick(owner, "Staff Roles"); // the card opens the one Staff Roles screen for this player
    pick(owner, "Make moderator");
    close(owner); // their roles screen again
    await openStaffMenu(owner);
    clean();
    assert.ok(n.hasTag("sgmod") && config.isStaff(n));
    pick(mod, "Online Players");
    pick(mod, "Newbie");
    close(mod);
    await openStaffMenu(mod);
    clean();
    assert.ok(!lastForm.get(mod.id)._buttons.some((b) => textOf(b).includes("moderator")), "no tag button for moderators");
    n.removeTag("sgmod");
});

test("a moderator cannot punish staff", async () => {
    ui.clear();
    pick(mod, "Online Players");
    pick(mod, "Owner");
    pick(mod, "Ban");
    values(mod, [0, "", 1, ""]);
    close(mod);
    await openStaffMenu(mod);
    clean();
    assert.equal(punish.banOf(owner.id), undefined);
    assert.ok(said(mod, "Only an admin can do that to a staff member."));
});

test("non-staff cannot open any of it - including a form left open after demotion", async () => {
    ui.clear();
    const p = mk("Plain1");
    H.runCommand(p, "staff");
    H.runTicks(1);
    await settle();
    assert.ok(said(p, "you are not staff"));
    const entry = getModule("staff").playerMenu.find((e) => e.text.includes("Staff"));
    assert.match(entry.text, /staff only/, "menus.js shows every entry, so the text must say it");
    assert.equal(entry.group, "server");
    assert.equal(await entry.open(p, () => undefined), undefined);
    assert.equal(await openStaffMenu(p), undefined);
    const before = p.messages.length;
    H.runCommand(p, "sc hello");
    H.runTicks(1);
    assert.ok(p.messages.slice(before).some((m) => m.includes("not staff")));
    for (const line of ["ban Someone 1d", "vanish", "freeze Owner", "invsee Owner", "maintenance on", "tps"]) {
        assert.notEqual(H.runCommand(p, line).status, 0, `/${line} must be refused`);
    }
    H.runTicks(1);
    clean("front doors: ");

    // demoted while the Staff Menu is open: the tap does nothing
    const m3 = mk("Mod3", { mod: true });
    pick(m3, "Bans", () => m3.removeTag("sgmod"));
    await openStaffMenu(m3);
    clean("stale staff menu: ");
    assert.ok(said(m3, "not staff"));

    // demoted while the card is open
    m3.addTag("sgmod");
    pick(m3, "Online Players");
    pick(m3, "Plain1");
    pick(m3, "Ban", () => m3.removeTag("sgmod"));
    await openStaffMenu(m3);
    clean("stale card: ");

    // demoted while the ban text box is open
    m3.addTag("sgmod");
    pick(m3, "Online Players");
    pick(m3, "Plain1");
    pick(m3, "Ban");
    ui.respond(m3, {
        get formValues() {
            m3.removeTag("sgmod");
            return [0, "", 1, ""];
        },
    });
    await openStaffMenu(m3);
    clean("stale ban form: ");
    assert.equal(punish.banOf(p.id), undefined, "no ban from a demoted moderator");
    assert.equal(p.isValid, true);
});

test("nothing above logged a [SkyGen] failure", () => {
    const bad = H.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception|threw)/i.test(w));
    assert.deepEqual(bad, []);
});

await run();

// /invsee chest, part 2 (part 1: scenario.staff_invsee_chest): every way a session ends removes the
// viewer with nothing dropped and nothing copied - closed (with a move in the same tick), walked away,
// dimension, death, the admin or the player leaving, both time limits, the viewer removed by something
// else - plus who is refused, the staff card's buttons, "/invsee <player> list", leftover viewers and a
// script reload in the middle of a session. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.staff_invsee_chest2.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { GameMode, system, __harness as H } from "../mock/server.js";
import { ActionFormData, __uiHarness as ui } from "../mock/server-ui.js";
import { chest, closeChest, count, ids, invsee, logHas, pickUp, st, startOpen, stash, strayUi, ticks, viewers, viewOf, wipe } from "./invsee_chest_lib.mjs";

const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModule } = await import("../../BP/scripts/core/modules.js");
await import("../../BP/scripts/staff/index.js");
const { openStaffMenu } = await import("../../BP/scripts/staff/menu.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
H.fireStartup();
H.fireWorldLoad();
getModule("staff").init();

function mk(name, { op = false, mod = false, at = { x: 10, y: 70, z: 10 } } = {}) {
    const p = H.addPlayer({ name, op, location: at });
    if (mod) p.addTag("sgmod");
    H.fireAfter("playerJoin", { playerId: p.id, playerName: p.name });
    H.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    H.runTicks(2);
    return p;
}
const owner = mk("Owner", { op: true });
const admin2 = mk("Second", { op: true, at: { x: -10, y: 70, z: -10 } });
const mod = mk("ModA", { mod: true });
const victim = mk("Victim", { at: { x: 40, y: 70, z: 40 } });
const all = [owner, admin2, mod, victim];
const U = ids.UI_ITEMS;

function fill() {
    for (const p of all) wipe(p);
    victim._container.setItem(0, st("minecraft:diamond", 5));
    victim._container.setItem(4, st("minecraft:emerald", 3));
}
function reset() {
    for (const p of [owner, admin2]) {
        const v = viewOf(p);
        if (v) chest.endSession(v.s, "closed");
    }
    owner.location = { x: 10, y: 70, z: 10 };
    owner.dimension = H.dimension();
    owner._health.current = 20;
    owner._gameMode = undefined;
    ticks(3);
    for (const p of all) p.messages.length = 0;
}
const said = (p, part) => p.messages.some((m) => m.includes(part));
const ground = () => ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"].flatMap((id) => H.dimension(id).getEntities({ type: "minecraft:item" }));

// After any ending: no viewer, nothing on the ground, no viewer item anywhere, nothing copied.
function gone(v, label, emptied = true) {
    assert.equal(chest.sessionOf(owner.id), undefined, `${label}: session over`);
    assert.equal(v.view.isValid, false, `${label}: viewer removed`);
    if (emptied) assert.ok(v.vc.__slots.every((x) => !x), `${label}: emptied first`);
    assert.equal(viewers().length, 0, `${label}: no viewer left`);
    assert.deepEqual(ground().map((e) => e.getComponent("minecraft:item")?.itemStack?.typeId), [], `${label}: nothing dropped`);
    assert.deepEqual(strayUi(all), [], `${label}: no viewer item escaped`);
    assert.equal(count("minecraft:diamond", all), 5, `${label}: no diamond copied or lost`);
    assert.equal(count("minecraft:emerald", all), 3, `${label}: no emerald copied or lost`);
}

// --- forms ---------------------------------------------------------------------------------------
const lastForm = new Map();
const baseShow = ActionFormData.prototype.show;
ActionFormData.prototype.show = function (p) {
    lastForm.set(p.id, this);
    return baseShow.call(this, p);
};
const textOf = (b) => (typeof b?.text === "string" ? b.text : "");
function pick(p, part) {
    ui.respond(p, {
        get text() {
            const hit = lastForm.get(p.id)?._buttons?.find((b) => textOf(b).includes(part));
            if (!hit) throw new Error(`no button containing "${part}": ${lastForm.get(p.id)?._buttons?.map(textOf).join(" | ")}`);
            return hit.text;
        },
    });
}
const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

// -------------------------------------------------------------------------------------------------

test("closing the chest: a move made in the same tick still reaches the player, then the viewer goes", () => {
    reset();
    fill();
    const v = startOpen(owner, victim);
    pickUp(owner, v.vc, 0);
    closeChest(owner, v); // no tick in between
    assert.equal(victim._container.getItem(0), undefined, "the last take was applied");
    assert.equal(owner._cursor?.typeId, "minecraft:diamond");
    gone(v, "closed");
    stash(owner); // the closing screen puts the cursor into the inventory
    assert.ok(logHas("took 5x minecraft:diamond from Victim"));
    assert.ok(!owner.messages.some((m) => m.includes("Inventory view closed")), "closing it yourself needs no message");
});

test("a viewer item on the cursor when the screen closes is removed when the game hands it back", () => {
    reset();
    fill();
    const v = startOpen(owner, victim);
    pickUp(owner, v.vc, 24); // the Next button
    closeChest(owner, v);
    assert.equal(owner._cursor, undefined);
    owner._container.addItem(st(U.next)); // the game returns cursor items to the inventory
    ticks(2);
    gone(v, "closed with a button");
});

test("open / close events naming no player are the admin's own; the viewer is invisible (no shadow)", () => {
    reset();
    fill();
    const dim = owner.dimension;
    const own = Object.prototype.hasOwnProperty.call(dim, "spawnEntity");
    const spawn = dim.spawnEntity;
    const effects = [];
    dim.spawnEntity = function (...args) {
        const e = spawn.apply(this, args);
        const add = e.addEffect;
        e.addEffect = (type, duration, options) => (effects.push({ type, duration, options }), add.call(e, type, duration, options));
        return e;
    };
    try {
        invsee(owner, victim);
    } finally {
        if (own) dim.spawnEntity = spawn;
        else delete dim.spawnEntity;
    }
    assert.deepEqual(effects.map((x) => [x.type, x.options?.showParticles]), [["invisibility", false]]);
    assert.ok(effects[0].duration > chest.OPEN_WAIT + chest.MAX_TICKS, "outlasts any session");
    const v = viewOf(owner);
    H.fireAfter("entityContainerOpened", { entity: v.view, openSource: {} });
    ticks(1);
    assert.equal(chest.sessionOf(owner.id), v.s, "an open with no source is not an intruder");
    assert.equal(v.s.opened, true);
    pickUp(owner, v.vc, 0);
    H.fireAfter("entityContainerClosed", { entity: v.view, closeSource: {} });
    assert.equal(victim._container.getItem(0), undefined, "the last take was applied");
    gone(v, "closed, no source");
    stash(owner);
});

test("walking away, changing dimension or dying ends it (a move made just before still counts)", () => {
    for (const [label, leave, text] of [
        ["far", () => (owner.location = { x: 10, y: 70, z: 20 }), "you moved away"],
        ["dimension", () => (owner.dimension = H.dimension("minecraft:nether")), "you moved away"],
        ["dead", () => (owner._health.current = 0), "you died"],
    ]) {
        reset();
        fill();
        const v = startOpen(owner, victim);
        pickUp(owner, v.vc, 4);
        leave();
        ticks(1);
        assert.equal(victim._container.getItem(4), undefined, `${label}: the take was applied`);
        assert.ok(said(owner, text), `${label}: told`);
        owner._health.current = 20;
        gone(v, label);
        stash(owner);
    }
});

test("the admin leaves: their last move still reaches the player; nothing stays behind", () => {
    reset();
    fill();
    const v = startOpen(owner, victim);
    pickUp(owner, v.vc, 0);
    H.removePlayer(owner);
    ticks(1);
    assert.equal(victim._container.getItem(0), undefined);
    assert.ok(logHas("took 5x minecraft:diamond from Victim"), "logged under the admin's name");
    H.rejoinPlayer(owner);
    gone(v, "admin left");
    stash(owner);
});

test("the player leaves: the view closes, the admin's unsynced take and put are undone - nothing copied", () => {
    reset();
    fill();
    const v = startOpen(owner, victim);
    pickUp(owner, v.vc, 0); // 5 diamonds onto the cursor ...
    v.vc.setItem(1, st("minecraft:gold_ingot", 2)); // ... and 2 gold of the admin's own put in, same tick
    H.removePlayer(victim);
    ticks(1);
    assert.equal(owner._cursor, undefined, "the diamonds were taken back: the player left with them");
    assert.equal(victim._container.getItem(0)?.amount, 5);
    assert.equal(count("minecraft:gold_ingot", [owner]), 2, "the gold came back");
    assert.ok(said(owner, "Victim left the game. Nothing was copied."));
    H.rejoinPlayer(victim);
    gone(v, "player left");
});

test("time limits: never opened in 30 s, open for 10 minutes; and a viewer removed by something else", () => {
    reset();
    fill();
    invsee(owner, victim);
    let v = viewOf(owner);
    H.runTicks(chest.OPEN_WAIT - 5);
    assert.ok(chest.sessionOf(owner.id), "still waiting");
    ticks(10);
    assert.ok(said(owner, "timed out"));
    gone(v, "unopened");

    reset();
    v = startOpen(owner, victim);
    v.s.started -= chest.MAX_TICKS; // as if it had been open for 10 minutes
    ticks(2);
    assert.ok(said(owner, "after 10 minutes"));
    gone(v, "10 minutes");

    reset();
    v = startOpen(owner, victim);
    v.view.remove(); // a plot reset... (Entity.remove() drops nothing; what it held was only copies)
    ticks(1);
    assert.ok(said(owner, "the viewer was removed"));
    gone(v, "removed", false);
});

test("refused: non-admins, a moderator, yourself, an offline player, a player another admin is viewing, spectators", async () => {
    reset();
    fill();
    assert.notEqual(H.runCommand(mod, "invsee Victim").status, 0, "a moderator cannot run /invsee");
    assert.match(chest.openInvseeChest(mod, victim), /Only an admin/);
    invsee(owner, owner);
    assert.ok(said(owner, "You cannot do that to yourself."), "your own inventory would copy items between the two screens");
    assert.match(chest.openInvseeChest(owner, { id: "nobody", name: "Ghost" }), /Ghost is offline/);
    owner._gameMode = GameMode.Spectator;
    assert.match(chest.openInvseeChest(owner, victim), /Spectators cannot open a chest/);
    owner._gameMode = undefined;
    assert.equal(viewers().length, 0, "none of those placed a viewer");

    invsee(owner, victim);
    const first = viewOf(owner);
    assert.match(chest.openInvseeChest(admin2, victim), /Owner is already looking at Victim's inventory/);
    invsee(owner, victim, " chest"); // asking again: the old viewer goes, a new one comes
    const second = viewOf(owner);
    assert.notEqual(second.view, first.view);
    assert.equal(first.view.isValid, false);
    assert.equal(viewers().length, 1);
});

test("the staff card: an admin's Inventory opens the chest, Inventory list the form; a moderator only gets the form", async () => {
    reset();
    fill();
    pick(owner, "Online Players");
    pick(owner, "Victim");
    pick(owner, "open as a chest");
    await openStaffMenu(owner);
    await settle();
    assert.equal(ui.hasUnansweredForm(), false, ui.takeUnansweredFailure());
    assert.ok(viewOf(owner), "the chest is in front of the admin");
    const card = lastForm.get(owner.id)._buttons.map(textOf);
    assert.ok(card.some((t) => t.startsWith("Inventory list")), card.join(" | "));

    pick(mod, "Online Players");
    pick(mod, "Victim");
    ui.respond(mod, { canceled: true }); // the card
    await openStaffMenu(mod);
    await settle();
    const modCard = lastForm.get(mod.id)._buttons.map(textOf);
    assert.ok(modCard.includes("Inventory"), modCard.join(" | "));
    assert.ok(!modCard.some((t) => t.includes("open as a chest")), "moderators may not take from staff: no chest");
    assert.equal(chest.sessionOf(mod.id), undefined);
});

test("/invsee <player> list: the old form grid, no viewer", async () => {
    reset();
    ui.respond(owner, { canceled: true });
    H.runCommand(owner, "invsee Victim list");
    H.runTicks(1);
    await settle();
    assert.equal(ui.hasUnansweredForm(), false, ui.takeUnansweredFailure());
    assert.match(String(lastForm.get(owner.id)._title), /Victim's Inventory 1\/2/);
    assert.equal(viewers().length, 0);
});

test("a viewer no session owns (crash, structure copy) is emptied and removed by the sweep; nothing drops", () => {
    reset();
    fill();
    const stray = H.dimension("minecraft:nether").spawnEntity(ids.VIEW_TYPE, { x: 0, y: 70, z: 0 });
    stray.getComponent("minecraft:inventory").container.setItem(0, st("minecraft:diamond", 64));
    H.runTicks(chest.SWEEP_EVERY + 1);
    assert.equal(stray.isValid, false);
    assert.equal(ground().length, 0);
    assert.equal(count("minecraft:diamond", all), 5, "the copies are gone, not dropped");
});

test("a script reload mid-session: nobody can open the old viewer and the next start removes it", async () => {
    reset();
    fill();
    const v = startOpen(owner, victim);
    assert.equal(v.vc.getItem(0)?.typeId, "minecraft:diamond", "copies inside");
    H.fireShutdown();
    H.reloadScripts();
    const modules2 = await import("../../BP/scripts/core/modules.js?sgreload=2");
    await import("../../BP/scripts/staff/index.js?sgreload=2");
    H.fireWorldLoad();
    modules2.getModule("staff").init();
    assert.equal(H.fireBefore("playerInteractWithEntity", { player: owner, target: v.view }).cancel, true);
    ticks(1);
    assert.equal(v.view.isValid, false);
    assert.ok(v.vc.__slots.every((x) => !x));
    assert.equal(ground().length, 0);
    assert.equal(count("minecraft:diamond", all), 5);
});

test("nothing above threw or logged a [SkyGen] failure", () => {
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), []);
    const bad = H.getWarnings().filter((w) => /\[SkyGen\].*(failed|error|could not|exception|threw)/i.test(w));
    assert.deepEqual(bad, []);
});

await run();

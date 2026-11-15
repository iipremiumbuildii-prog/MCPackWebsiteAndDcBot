// Scenario tests for cinema/ (camera cutscenes + the Camera Wand). SKIPs cleanly if the module is
// missing. Run (from ROOT):
//   node --import ./harness/register.mjs harness/tests/scenario.cinema.test.mjs
//
// Covered: recording with the wand (eyes + view), sneak + use -> editor, a non-admin with the wand,
// the particle path (capped, stops when put away), point edit / insert / reorder / re-record /
// delete through the real forms, look mode + focus (menu and armed wand), fades form, the
// "during" form, playback (setCamera order, ease times/types, rotation unwrap, fades, titles, the
// board paused and resumed, input frozen, HUD hidden, sound, end position), skip (grace period,
// sneak/jump, /skip, no-skip cutscenes), leave / death / dimension change / a thrown step, the
// relog flag, the reload restore, the join cutscene (first / every / off, delay, left during the
// delay), /cutscene from a player, a command block and an NPC, one-cutscene-at-a-time.
// NOT covered (cannot be, offline): what the camera actually looks like on screen - whether the
// engine really eases smoothly from one setCamera to the next, whether input permissions really
// persist across a relog (the mock assumes the worst: they do), and client world-load timing.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { ButtonState, CustomCommandSource, CustomCommandStatus, HudElement, InputButton, InputPermissionCategory as IPC, ItemStack, system, __harness } from "../mock/server.js";
import { __uiHarness } from "../mock/server-ui.js";

const INDEX = fileURLToPath(new URL("../../BP/scripts/cinema/index.js", import.meta.url));

if (!existsSync(INDEX)) {
    test("SKIP cinema (no BP/scripts/cinema/index.js yet)", () => {});
    await run();
} else {
    const { registerAll } = await import("../../BP/scripts/core/cmd.js");
    const { getModule } = await import("../../BP/scripts/core/modules.js");
    const { initStats } = await import("../../BP/scripts/core/stats.js");
    await import("../../BP/scripts/hud/index.js"); // the real board, so pause/resume is exercised
    await import("../../BP/scripts/cinema/index.js");
    const data = await import("../../BP/scripts/cinema/data.js");
    const play = await import("../../BP/scripts/cinema/play.js");
    const editor = await import("../../BP/scripts/cinema/editor.js");
    const points = await import("../../BP/scripts/cinema/points.js");
    const options = await import("../../BP/scripts/cinema/options.js");
    const { pathParticles } = await import("../../BP/scripts/cinema/wand.js");
    const { setSpawn } = await import("../../BP/scripts/world/warps.js");

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    __harness.fireStartup();
    __harness.fireWorldLoad();
    initStats();
    getModule("hud").init();
    getModule("cinema").init();

    const dim = __harness.dimension();
    const OW = "minecraft:overworld";
    const admin = __harness.addPlayer({ name: "CineAdmin", op: true, location: { x: 100, y: 70, z: 100 } });
    const guest = __harness.addPlayer({ name: "CineGuest", op: false, location: { x: 100, y: 70, z: 100 } });
    const viewer = __harness.addPlayer({ name: "CineViewer", op: false, location: { x: 50, y: 70, z: 50 } });
    const noop = () => {};

    // --- helpers ------------------------------------------------------------------------------
    async function flush() {
        for (let i = 0; i < 60; i++) await Promise.resolve();
    }
    function begin() {
        __uiHarness.clear();
        __harness.clearExceptions();
    }
    async function drive(opener) {
        await opener();
        await flush();
        const ex = __harness.getExceptions();
        assert.deepEqual(ex, [], `a cinema flow threw: ${ex[0]?.stack ?? ex[0]}`);
        assert.equal(__uiHarness.hasUnansweredForm(), false, String(__uiHarness.takeUnansweredFailure()));
    }
    function giveWand(p) {
        p.getComponent("minecraft:inventory").container.setItem(0, new ItemStack("sg:camera_wand", 1));
        p.selectedSlotIndex = 0;
    }
    const held = (p) => p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex);
    function standAt(p, loc, rot = { x: 0, y: 0 }) {
        p.location = { ...loc };
        p._rotation = { ...rot };
    }
    // One use of the held item "in the air", then past the wand's 8-tick cooldown.
    function useAir(p, { sneak = false } = {}) {
        p.isSneaking = sneak;
        const ev = __harness.fireBefore("itemUse", { source: p, itemStack: held(p) });
        __harness.runTicks(10);
        p.isSneaking = false;
        return ev;
    }
    const perms = (p) => [...p.inputPermissions.__disabled].sort();
    const flag = (p) => p.getDynamicProperty("sg:cine.active");
    const camOps = (p, from = 0) => p.camera.__log.slice(from);
    function scene(name, pts, opts = {}) {
        const s = data.createScene(name, OW);
        s.points = pts.map(data.normPoint);
        Object.assign(s.options, opts);
        data.save();
        return s;
    }
    function assertRestored(p, label) {
        assert.equal(play.isWatching(p), false, `${label}: the session is over`);
        assert.equal(p.camera.__active, undefined, `${label}: the camera is cleared`);
        assert.deepEqual(perms(p), [], `${label}: every input category is back on`);
        assert.deepEqual([...p.hud.hidden], [], `${label}: the HUD is back`);
        assert.equal(flag(p), undefined, `${label}: the relog flag is cleared`);
    }
    // Real order: the after-event fires once the player is already gone (their handle is invalid).
    function leave(p) {
        __harness.fireBefore("playerLeave", { player: p });
        __harness.removePlayer(p);
        __harness.fireAfter("playerLeave", { playerId: p.id, playerName: p.name });
    }
    function near(actual, want, label) {
        for (const k of Object.keys(want)) assert.ok(Math.abs(actual[k] - want[k]) < 1e-9, `${label}: ${k} ${actual[k]} != ${want[k]}`);
    }
    const tour = scene("Welcome Tour", [
        { pos: { x: 0, y: 80, z: 0 }, rot: { x: 10, y: 0 }, travel: 0, hold: 1, text: "Welcome", subtitle: "to SkyGen" },
        { pos: { x: 20, y: 80, z: 0 }, rot: { x: 0, y: 90 }, travel: 2, ease: "InOutSine", hold: 0.5 },
        { pos: { x: 20, y: 90, z: 20 }, rot: { x: 30, y: -170 }, travel: 1.5, ease: "OutBounce", hold: 0 },
    ], { sound: "random.levelup" });

    // --- recording ----------------------------------------------------------------------------

    test("a wand use adds a point at the admin's EYES with their view; the action bar gives the distance", () => {
        giveWand(admin);
        standAt(admin, { x: 100, y: 70, z: 100 }, { x: 10, y: 45 });
        const ev = useAir(admin);
        assert.equal(ev.cancel, false, "nothing is cancelled");
        const s = data.currentScene(admin);
        assert.ok(s, "the first use starts a cutscene");
        assert.match(s.name, /^Cutscene \d+$/);
        assert.deepEqual(s.points[0].pos, { x: 100, y: 71.62, z: 100 }, "head location, not feet");
        assert.deepEqual(s.points[0].rot, { x: 10, y: 45 }, "rotation kept");
        assert.equal(s.points[0].travel, 0, "the first point is where it starts");
        standAt(admin, { x: 110, y: 70, z: 100 }, { x: 0, y: 90 });
        useAir(admin);
        assert.equal(s.points.length, 2);
        assert.match(String(admin.hud.actionBar), /Point 2 added.* - 10\.0 blocks from point 1/);
        assert.equal(s.points[1].travel, data.DEFAULT_TRAVEL);
        assert.equal(s.points[1].ease, "Linear");
    });

    test("one tap aimed at a block (interact + itemUse together) adds ONE point and cancels nothing", () => {
        const s = data.currentScene(admin);
        const before = s.points.length;
        dim.setBlockType({ x: 111, y: 69, z: 100 }, "minecraft:stone");
        const a = __harness.fireBefore("playerInteractWithBlock", {
            player: admin, block: dim.getBlock({ x: 111, y: 69, z: 100 }), blockFace: "Up", itemStack: held(admin), isFirstEvent: true,
        });
        const b = __harness.fireBefore("itemUse", { source: admin, itemStack: held(admin) });
        __harness.runTicks(10);
        assert.equal(s.points.length, before + 1);
        assert.equal(a.cancel, false);
        assert.equal(b.cancel, false);
    });

    test("a player who is not an admin gets nothing from the wand, and is not blocked", () => {
        giveWand(guest);
        const scenes = data.listScenes().length;
        const ev = useAir(guest);
        assert.equal(ev.cancel, false);
        assert.equal(data.listScenes().length, scenes, "no cutscene started");
        assert.equal(data.currentScene(guest), undefined);
        assert.equal(guest.hud.actionBar, undefined, "no action bar");
        assert.deepEqual(guest.messages, [], "no chat either");
    });

    test("holding the wand draws the path (capped); putting it away stops it; non-admins draw nothing", () => {
        const drawn = { admin: [], guest: [] };
        admin.spawnParticle = (id) => drawn.admin.push(id);
        guest.spawnParticle = (id) => drawn.guest.push(id);
        __harness.runTicks(20);
        assert.ok(drawn.admin.length > 0, "the admin sees the path");
        assert.ok(drawn.admin.includes("minecraft:villager_happy") && drawn.admin.includes("minecraft:basic_flame_particle"));
        assert.ok(drawn.admin.includes("minecraft:endrod"), "dotted line between points");
        assert.equal(drawn.guest.length, 0);
        admin.selectedSlotIndex = 5;
        drawn.admin = [];
        __harness.runTicks(20);
        assert.equal(drawn.admin.length, 0, "wand put away -> nothing drawn");
        admin.selectedSlotIndex = 0;
        admin.spawnParticle = noop;
        guest.spawnParticle = noop;
        const big = { points: Array.from({ length: 60 }, (_, i) => data.normPoint({ pos: { x: i * 5, y: 80, z: 0 } })), options: data.defaultOptions() };
        assert.ok(pathParticles(big).length <= 120, "particle count is capped");
    });

    test("sneak + use opens the editor on the cutscene being recorded, and adds no point", async () => {
        begin();
        const s = data.currentScene(admin);
        const count = s.points.length;
        let form;
        __uiHarness.discover(admin).then((f) => (form = f));
        useAir(admin, { sneak: true });
        await flush();
        assert.ok(form, "a form opened");
        assert.equal(form.title, s.name);
        assert.ok(form.buttons.some((b) => b.text === "Points"));
        assert.equal(s.points.length, count);
    });

    // --- the point editor ---------------------------------------------------------------------

    test("editing a point through the form: travel, ease, hold, text, subtitle", async () => {
        const s = data.currentScene(admin);
        begin();
        __uiHarness.pick(admin, "Points");
        __uiHarness.pick(admin, points.pointRow(s.points[1], 1));
        __uiHarness.pick(admin, "Edit timing & text");
        __uiHarness.respond(admin, { formValues: [4.5, data.EASES.indexOf("InOutSine"), 1.5, "Hello", "World"] });
        __uiHarness.respond(admin, { canceled: true }); // back on the point's screen
        await drive(() => editor.openScene(admin, s, undefined));
        assert.deepEqual(
            { travel: s.points[1].travel, ease: s.points[1].ease, hold: s.points[1].hold, text: s.points[1].text, subtitle: s.points[1].subtitle },
            { travel: 4.5, ease: "InOutSine", hold: 1.5, text: "Hello", subtitle: "World" },
        );
        assert.equal(data.EASES.length, 32, "every EasingType is offered");
    });

    test("insert before / move up / move down / re-record / delete - positions come from where the admin stands", async () => {
        const s = scene("Edit Me", [{ pos: { x: 1, y: 80, z: 0 } }, { pos: { x: 2, y: 80, z: 0 } }, { pos: { x: 3, y: 80, z: 0 } }]);
        const xs = () => s.points.map((p) => p.pos.x);
        const back = () => undefined;
        standAt(admin, { x: 9, y: 70, z: 0 }, { x: 5, y: 5 });
        begin();
        __uiHarness.pick(admin, "Insert a point before it\n§r§7where you stand and look");
        __uiHarness.respond(admin, { canceled: true });
        await drive(() => points.openPoint(admin, s, 1, back));
        assert.deepEqual(xs(), [1, 9, 2, 3], "inserted before #2");
        begin();
        __uiHarness.pick(admin, "Move up");
        __uiHarness.respond(admin, { canceled: true });
        await drive(() => points.openPoint(admin, s, 2, back));
        assert.deepEqual(xs(), [1, 2, 9, 3]);
        begin();
        __uiHarness.pick(admin, "Move down");
        __uiHarness.respond(admin, { canceled: true });
        await drive(() => points.openPoint(admin, s, 0, back));
        assert.deepEqual(xs(), [2, 1, 9, 3]);
        s.points[3].travel = 7;
        standAt(admin, { x: 42, y: 60, z: 7 }, { x: -20, y: 135 });
        begin();
        __uiHarness.pick(admin, "Re-record here\n§r§7where you stand and look");
        __uiHarness.respond(admin, { canceled: true });
        await drive(() => points.openPoint(admin, s, 3, back));
        assert.deepEqual(s.points[3].pos, { x: 42, y: 61.62, z: 7 });
        assert.deepEqual(s.points[3].rot, { x: -20, y: 135 });
        assert.equal(s.points[3].travel, 7, "re-recording keeps the timing");
        begin();
        __uiHarness.pick(admin, "§cDelete this point");
        await drive(() => points.openPoint(admin, s, 0, back));
        assert.deepEqual(xs(), [1, 9, 42]);
        begin();
        __uiHarness.pick(admin, "Teleport me there\n§r§8see what the camera sees");
        await drive(() => points.openPoint(admin, s, 2, back));
        near(admin.getHeadLocation(), { x: 42, y: 61.62, z: 7 }, "teleported so the eyes are at the camera");
        assert.deepEqual(admin.getRotation(), { x: -20, y: 135 });
    });

    test("look mode: focus from the block in view (menu) and from an armed wand use", async () => {
        const s = scene("Focus", [{ pos: { x: 0, y: 80, z: 0 }, travel: 0 }, { pos: { x: 10, y: 80, z: 0 } }]);
        dim.setBlockType({ x: 5, y: 64, z: 5 }, "minecraft:stone");
        __harness.setAimedBlock(admin, dim.getBlock({ x: 5, y: 64, z: 5 }));
        begin();
        __uiHarness.pick(admin, "Face a focus point:\n§r§7the block in my view");
        await drive(() => options.openLook(admin, s, () => undefined));
        assert.equal(s.options.look, "focus");
        assert.deepEqual(s.options.focus, { x: 5.5, y: 64.5, z: 5.5 });
        begin();
        __uiHarness.pick(admin, "Face a focus point:\n§r§7aim with the Camera Wand");
        await drive(() => options.openLook(admin, s, () => undefined));
        dim.setBlockType({ x: 8, y: 66, z: 2 }, "minecraft:stone");
        __harness.setAimedBlock(admin, dim.getBlock({ x: 8, y: 66, z: 2 }));
        const recording = data.currentScene(admin);
        const count = recording.points.length;
        useAir(admin);
        assert.deepEqual(s.options.focus, { x: 8.5, y: 66.5, z: 2.5 }, "the armed use set the focus");
        assert.equal(recording.points.length, count, "and added no point");
        __harness.setAimedBlock(admin, undefined);

        const start = viewer.camera.__log.length;
        assert.equal(play.playCutscene(viewer, s).ok, true);
        __harness.runTicks(200);
        const shots = camOps(viewer, start).filter((c) => c.op === "setCamera");
        assert.equal(shots.length, 2);
        for (const c of shots) {
            assert.deepEqual(c.options.facingLocation, { x: 8.5, y: 66.5, z: 2.5 });
            assert.equal(c.options.rotation, undefined, "focus mode never sends a rotation");
        }
        assertRestored(viewer, "focus playback");
    });

    // --- playback -----------------------------------------------------------------------------

    test("playback: setCamera in order with ease times/types, fades, text; board paused, input frozen, HUD hidden; all restored", () => {
        standAt(viewer, { x: 50, y: 70, z: 50 }, { x: 0, y: 0 });
        __harness.runTicks(20);
        assert.match(String(viewer.hud.title), /^sgsb:/, "sanity: the board is up before");
        const sounds = [];
        const realSound = viewer.playSound;
        viewer.playSound = (id) => sounds.push(id);
        const cmds = [];
        const realRun = viewer.runCommand;
        viewer.runCommand = (c) => (cmds.push(c), { successCount: 1 });
        const logStart = viewer.camera.__log.length;
        const titleStart = viewer.hud.titles.length;
        assert.equal(play.playCutscene(viewer, tour).ok, true);

        assert.deepEqual(perms(viewer), [IPC.Camera, IPC.LateralMovement].sort(), "walking + looking frozen; sneak/jump live for skipping");
        assert.equal(viewer.hud.hidden.size, Object.values(HudElement).length - 1);
        assert.equal(viewer.hud.hidden.has(HudElement.TouchControls), false, "phones keep their buttons");
        assert.deepEqual(JSON.parse(flag(viewer)).perms, [IPC.Camera, IPC.LateralMovement], "flag written");
        assert.ok(cmds.includes("title @s clear"), "the board panel was taken down");
        assert.equal(viewer.hud.actionBar, "§7Sneak or jump to skip");

        __harness.runTicks(129);
        assert.equal(play.isWatching(viewer), true, "still running one tick before the end");
        __harness.runTicks(1);
        const log = camOps(viewer, logStart);
        assert.deepEqual(log.map((c) => c.op), ["fade", "setCamera", "setCamera", "setCamera", "fade", "clear", "fade"]);
        const [fadeIn, p0, p1, p2, fadeOut, clear, refade] = log;
        assert.deepEqual(refade.options.fadeTime, { fadeInTime: 0, holdTime: 0.5, fadeOutTime: 1 }, "the rest of the end fade, re-sent after the clear");
        assert.equal(refade.tick, clear.tick);
        assert.deepEqual(fadeIn.options, { fadeTime: { fadeInTime: 0.5, holdTime: 0.5, fadeOutTime: 1 }, fadeColor: { red: 0, green: 0, blue: 0 } });
        assert.equal(p0.preset, "minecraft:free");
        assert.deepEqual(p0.options, { location: { x: 0, y: 80, z: 0 }, rotation: { x: 10, y: 0 } }, "travel 0 = a cut, no ease");
        assert.deepEqual(p1.options.easeOptions, { easeTime: 2, easeType: "InOutSine" });
        assert.deepEqual(p2.options.easeOptions, { easeTime: 1.5, easeType: "OutBounce" });
        assert.deepEqual(p2.options.rotation, { x: 30, y: 190 }, "-170 after 90 is sent as 190: the short way round");
        assert.equal(p0.tick - fadeIn.tick, 9, "cut to point 1 when the start fade is full");
        assert.equal(p1.tick - p0.tick, 20, "hold 1s at point 1");
        assert.equal(p2.tick - p1.tick, 50, "2s travel + 0.5s hold");
        assert.equal(fadeOut.tick - p2.tick, 30, "1.5s travel, then the end fade");
        assert.equal(clear.tick - fadeOut.tick, 20, "camera cleared behind the full end fade");
        assert.deepEqual(sounds, ["random.levelup"]);

        const during = viewer.hud.titles.slice(titleStart);
        const welcome = during.find((t) => t.text === "Welcome");
        assert.ok(welcome, "point 1's text shown");
        assert.equal(welcome.options.subtitle, "to SkyGen");
        assert.equal(welcome.options.stayDuration, 40, "at least two seconds");
        assert.ok(!during.some((t) => String(t.text).startsWith("sgsb:")), "the board never overwrote the cutscene");

        assertRestored(viewer, "finished");
        assert.deepEqual(viewer.location, { x: 50, y: 70, z: 50 }, "back where they stood");
        __harness.runTicks(20);
        assert.match(String(viewer.hud.title), /^sgsb:/, "the board is back");
        viewer.playSound = realSound;
        viewer.runCommand = realRun;
    });

    test("the Fades form: a white fade between points shows up in playback", async () => {
        const s = scene("Fady", [{ pos: { x: 0, y: 80, z: 0 } }, { pos: { x: 5, y: 80, z: 0 }, travel: 1 }, { pos: { x: 9, y: 80, z: 0 }, travel: 1 }]);
        begin();
        __uiHarness.pick(admin, "Fade between points");
        __uiHarness.respond(admin, { formValues: [true, 0.25, 0, 0.5, data.COLORS.findIndex((c) => c.id === "white")] });
        __uiHarness.respond(admin, { canceled: true }); // back on the Fades screen
        await drive(() => options.openFades(admin, s, () => undefined));
        assert.deepEqual(s.options.fadeBetween, { on: true, in: 0.25, hold: 0, out: 0.5, color: "white" });
        const start = viewer.camera.__log.length;
        play.playCutscene(viewer, s);
        __harness.runTicks(200);
        const fades = camOps(viewer, start).filter((c) => c.op === "fade");
        assert.equal(fades.length, 5, "start, two between, end (+ its re-sent tail after the clear)");
        assert.deepEqual(fades[1].options.fadeColor, { red: 1, green: 1, blue: 1 });
        assertRestored(viewer, "fades");
    });

    test("the During form: no freeze, HUD shown, a start sound, ending at the last point", async () => {
        const s = scene("Loose", [{ pos: { x: 0, y: 80, z: 0 } }, { pos: { x: 30, y: 81.62, z: 0 }, rot: { x: 5, y: 60 }, travel: 1 }]);
        begin();
        __uiHarness.respond(admin, { formValues: [false, false, true, data.SOUNDS.findIndex((x) => x.id === "block.bell.hit"), data.ENDS.findIndex((e) => e.id === "last")] });
        await drive(() => options.openDuring(admin, s, () => undefined));
        assert.deepEqual([s.options.freeze, s.options.hideHud, s.options.skip, s.options.sound, s.options.end], [false, false, true, "block.bell.hit", "last"]);
        play.playCutscene(viewer, s);
        assert.deepEqual(perms(viewer), [], "not frozen");
        assert.equal(viewer.hud.hidden.size, 0, "HUD left alone");
        __harness.runTicks(200);
        assertRestored(viewer, "loose");
        near(viewer.location, { x: 30, y: 80, z: 0 }, "feet under the last camera point");
        assert.deepEqual(viewer.getRotation(), { x: 5, y: 60 });
        s.options.end = "spawn";
        setSpawn(OW, { x: 7, y: 90, z: 7 }, { x: 0, y: 180 });
        play.playCutscene(viewer, s);
        __harness.runTicks(200);
        assert.deepEqual(viewer.location, { x: 7, y: 90, z: 7 }, "at the world spawn");
    });

    // --- ending early -------------------------------------------------------------------------

    test("skip: a press in the first second is ignored, then sneak/jump runs the end fade and restores", () => {
        standAt(viewer, { x: 50, y: 70, z: 50 });
        const start = viewer.camera.__log.length;
        play.playCutscene(viewer, tour);
        __harness.runTicks(5);
        __harness.fireAfter("playerButtonInput", { player: viewer, button: InputButton.Sneak, newButtonState: ButtonState.Pressed });
        assert.equal(play.isWatching(viewer), true, "a key still held from before is not a skip");
        __harness.runTicks(30);
        __harness.fireAfter("playerButtonInput", { player: viewer, button: InputButton.Jump, newButtonState: ButtonState.Released });
        assert.equal(play.isWatching(viewer), true, "a release is not a press");
        __harness.fireAfter("playerButtonInput", { player: viewer, button: InputButton.Jump, newButtonState: ButtonState.Pressed });
        __harness.runTicks(21);
        const ops = camOps(viewer, start).map((c) => c.op);
        assert.deepEqual(ops.slice(-3), ["fade", "clear", "fade"], "the end fade ran, the camera cleared behind it");
        assertRestored(viewer, "skipped");
        assert.deepEqual(viewer.location, { x: 50, y: 70, z: 50 });
    });

    test("/skip works; a no-skip cutscene refuses it, ignores sneaking and freezes ALL movement", () => {
        play.playCutscene(viewer, tour);
        __harness.runTicks(25);
        __harness.runCommand(viewer, "skip");
        __harness.runTicks(25);
        assertRestored(viewer, "/skip");
        const locked = scene("Locked", [{ pos: { x: 0, y: 80, z: 0 }, hold: 5 }], { skip: false });
        play.playCutscene(viewer, locked);
        assert.deepEqual(perms(viewer), [IPC.Camera, IPC.Movement].sort());
        __harness.runTicks(30);
        __harness.fireAfter("playerButtonInput", { player: viewer, button: InputButton.Sneak, newButtonState: ButtonState.Pressed });
        __harness.runCommand(viewer, "skip");
        __harness.runTicks(1);
        assert.equal(play.isWatching(viewer), true);
        assert.match(viewer.messages.at(-1), /cannot be skipped/);
        __harness.runCommand(admin, "cutscene stop CineViewer");
        __harness.runTicks(1);
        assertRestored(viewer, "admin stop");
    });

    test("death, a dimension change and a throwing step each end it and restore everything", () => {
        play.playCutscene(viewer, tour);
        __harness.runTicks(20);
        __harness.fireAfter("entityDie", { deadEntity: viewer, damageSource: {} });
        assertRestored(viewer, "died");
        play.playCutscene(viewer, tour);
        __harness.runTicks(20);
        __harness.fireAfter("playerDimensionChange", { player: viewer, fromDimension: dim, toDimension: dim });
        assertRestored(viewer, "dimension change");
        begin();
        const real = viewer.camera.setCamera;
        viewer.camera.setCamera = () => {
            throw new Error("engine said no");
        };
        play.playCutscene(viewer, tour);
        __harness.runTicks(20);
        viewer.camera.setCamera = real;
        assertRestored(viewer, "thrown step");
        assert.match(viewer.messages.at(-1), /stopped early because of an error/);
        assert.deepEqual(__harness.getExceptions(), [], "the error was contained");
    });

    test("leaving mid-cutscene keeps the flag; the next join restores camera, input and HUD", () => {
        const p = __harness.addPlayer({ name: "Relogger", location: { x: 0, y: 70, z: 0 } });
        play.playCutscene(p, tour);
        __harness.runTicks(40);
        leave(p);
        assert.equal(play.isWatching(p), false);
        assert.ok(flag(p), "the flag outlives the session");
        assert.ok(perms(p).length > 0, "(the mock keeps input permissions across a relog - the worst case)");
        assert.deepEqual(__harness.runTicks(200), [], "nothing touches the player who left");
        __harness.rejoinPlayer(p);
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        assert.equal(p.camera.__log.at(-1).op, "clear");
        assertRestored(p, "relog");
    });

    test("a player carrying the flag after a script reload is restored by the startup sweep", () => {
        const p = __harness.addPlayer({ name: "Reloaded", location: { x: 0, y: 70, z: 0 } });
        p.inputPermissions.setPermissionCategory(IPC.Camera, false);
        p.onScreenDisplay.setHudVisibility(0, [HudElement.Hotbar]);
        p.setDynamicProperty("sg:cine.active", JSON.stringify({ perms: [IPC.Camera], hud: [HudElement.Hotbar] }));
        assert.equal(play.restoreIfStuck(p), true);
        assertRestored(p, "reload sweep");
    });

    // --- rules, commands, join ----------------------------------------------------------------

    test("one cutscene at a time: a second request is refused; other dimensions are refused", () => {
        assert.equal(play.playCutscene(viewer, tour).ok, true);
        const again = play.playCutscene(viewer, tour);
        assert.equal(again.ok, false);
        assert.match(again.error, /already watching/);
        play.stopCutscene(viewer);
        const nether = __harness.addPlayer({ name: "Netherling", dimensionId: "minecraft:nether" });
        assert.match(play.playCutscene(nether, tour).error, /recorded in the Overworld/);
    });

    test("/cutscene play from a player and a command block; a re-trigger is quietly refused; NPCs are refused; stop all", () => {
        __harness.runCommand(admin, 'cutscene play "Welcome Tour" CineViewer');
        __harness.runTicks(1);
        assert.equal(play.isWatching(viewer), true);
        assert.match(admin.messages.at(-1), /Playing .*Welcome Tour/);
        const w0 = __harness.getWarnings().length;
        __harness.runCommand(undefined, 'cutscene play "Welcome Tour" CineViewer', { sourceType: CustomCommandSource.Block });
        __harness.runTicks(1);
        assert.ok(!__harness.getWarnings().slice(w0).some((w) => /already watching/.test(w)), "a pressure plate re-trigger is not logged");
        __harness.runCommand(undefined, "cutscene stop all", { sourceType: CustomCommandSource.Block });
        __harness.runTicks(1);
        assertRestored(viewer, "stop all");
        __harness.runCommand(undefined, 'cutscene play "Welcome Tour" CineViewer', { sourceType: CustomCommandSource.Block });
        __harness.runTicks(1);
        assert.equal(play.isWatching(viewer), true, "a command block can start one");
        play.stopCutscene(viewer);
        __harness.runCommand(undefined, 'cutscene play "Welcome Tour" CineViewer', { sourceType: CustomCommandSource.NPCDialogue });
        __harness.runTicks(1);
        assert.equal(play.isWatching(viewer), false, "an NPC button is not trusted with an admin command");
        assert.equal(__harness.runCommand(guest, "cutscene").status, CustomCommandStatus.Failure, "non-admins cannot open it");
        __harness.runCommand(admin, "cutscene list");
        __harness.runTicks(1);
        assert.match(admin.messages.at(-1), /Welcome Tour/);
    });

    test("duplicate, rename and delete (with confirm) through the editor", async () => {
        begin();
        __uiHarness.pick(admin, "Duplicate");
        __uiHarness.respond(admin, { canceled: true }); // the copy's own screen
        await drive(() => editor.openScene(admin, tour, () => undefined));
        const copy = data.findScene("Welcome Tour copy");
        assert.ok(copy && copy.points.length === tour.points.length);
        assert.equal(data.currentScene(admin).id, copy.id, "the wand records into the copy now");
        begin();
        __uiHarness.pick(admin, "Rename");
        __uiHarness.respond(admin, { formValues: ["Second Tour"] });
        __uiHarness.pick(admin, "§cDelete"); // back on its screen after the rename
        __uiHarness.respond(admin, { selection: 1 }); // confirm
        await drive(() => editor.openScene(admin, copy, () => undefined));
        assert.equal(data.findScene("Second Tour"), undefined, "renamed, then deleted");
        assert.equal(data.getScene(copy.id), undefined);
    });

    test("join cutscene: first join only, after the delay, only while still online", async () => {
        begin();
        __uiHarness.pick(admin, "Join cutscene");
        __uiHarness.respond(admin, { formValues: [data.listScenes().indexOf(tour) + 1, 1, 2] });
        __uiHarness.respond(admin, { canceled: true }); // back on the list
        await drive(() => editor.openCinema(admin, undefined));
        assert.deepEqual(data.joinConfig(), { id: tour.id, mode: "first", delay: 2 });
        assert.match(editor.sceneRow(tour, admin), /plays on join/);

        const fresh = __harness.addPlayer({ name: "Newbie", location: { x: 0, y: 70, z: 0 } });
        __harness.fireAfter("playerSpawn", { player: fresh, initialSpawn: true });
        __harness.runTicks(39);
        assert.equal(play.isWatching(fresh), false, "not before the delay");
        __harness.runTicks(1);
        assert.equal(play.isWatching(fresh), true, "40 ticks after joining");
        __harness.runTicks(200);
        leave(fresh);
        __harness.rejoinPlayer(fresh);
        __harness.fireAfter("playerSpawn", { player: fresh, initialSpawn: true });
        __harness.runTicks(60);
        assert.equal(play.isWatching(fresh), false, "second join: nothing");

        const gone = __harness.addPlayer({ name: "Blinker", location: { x: 0, y: 70, z: 0 } });
        __harness.fireAfter("playerSpawn", { player: gone, initialSpawn: true });
        leave(gone);
        assert.deepEqual(__harness.runTicks(60), [], "left during the delay: nothing happens, nothing throws");
    });

    test("join cutscene: every join, then off", () => {
        const p = __harness.addPlayer({ name: "Regular", location: { x: 0, y: 70, z: 0 } });
        data.setJoinConfig({ id: tour.id, mode: "every", delay: 0 });
        for (let i = 0; i < 2; i++) {
            __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
            __harness.runTicks(2);
            assert.equal(play.isWatching(p), true, `join ${i + 1} plays it`);
            play.stopCutscene(p);
        }
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: false });
        __harness.runTicks(2);
        assert.equal(play.isWatching(p), false, "a respawn is not a join");
        data.setJoinConfig({ id: tour.id, mode: "off", delay: 0 });
        __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
        __harness.runTicks(5);
        assert.equal(play.isWatching(p), false, "off");
        assert.deepEqual(__harness.getExceptions(), []);
    });

    test("nothing in the whole run logged a cinema failure except the one step made to throw", () => {
        const cinema = __harness.getWarnings().filter((w) => /cinema|cutscene/i.test(w));
        const expected = [/engine said no/, /came back from an interrupted cutscene/, /blocked \/cutscene from an untrusted origin \(NPCDialogue\)/];
        const unexpected = cinema.filter((w) => !expected.some((re) => re.test(w)));
        assert.deepEqual(unexpected, []);
        assert.ok(cinema.some((w) => /engine said no/.test(w)), "the thrown step WAS logged, not swallowed");
    });

    await run();
}

// cinema/play.js — playing a cutscene for one player, and the promise that goes with it: however a
// cutscene ends (finished, skipped, stopped, the player left / died / changed dimension, or a
// step threw), the camera is cleared, the input categories we switched off are switched back on,
// the HUD elements we hid are shown again and the scoreboard resumes.
//
// The engine glides between points itself: each point is one Camera.setCamera("minecraft:free")
// call with easeOptions { easeTime: travel, easeType }, issued when the previous glide + hold is
// over, so the camera eases from wherever the previous call left it.
//
// Input permissions may survive a relog, and a script reload mid-cutscene fires no playerSpawn at
// all, so what we changed is also written to the player ("sg:cine.active") BEFORE changing it.
// Every playerSpawn, and init(), undo it for anyone who still carries that flag.
//
// One cutscene per player at a time: a second request is REFUSED, not queued or replaced. A
// pressure plate wired to /cutscene play fires again and again while someone stands on it, and
// replacing would restart the cutscene every time.
import { ButtonState, HudElement, HudVisibility, InputButton, InputPermissionCategory, system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { safe, warnThrottled } from "../core/events.js";
import { err, info, sound } from "../core/ui.js";
import { pauseBoard, resumeBoard, suspendHud } from "../hud/hud.js";
import { getSpawn } from "../world/warps.js";
import { acExempt } from "../anticheat/movement_exempt.js";
import { colorOf, countFirstJoinTry, dimName, EYE_HEIGHT, firstJoinDone, firstJoinOwed, forgetPlayer, FREE_CAMERA, getScene, joinConfig, markFirstJoin, rotationTowards } from "./data.js";

const FLAG = "cine.active";
const SKIP_GRACE_TICKS = 20; // a key still held from before the cutscene is not a skip
const TITLE_MIN_TICKS = 40;
const CATEGORY_VALUES = Object.values(InputPermissionCategory).filter((v) => typeof v === "number");
const HUD_VALUES = Object.values(HudElement).filter((v) => typeof v === "number");
// Everything but the touch controls: a phone player keeps the jump / sneak buttons (to skip) and
// the pause button, so nobody on a phone can be locked out of their own game.
const HUD_TO_HIDE = HUD_VALUES.filter((e) => e !== HudElement.TouchControls);

const sessions = new Map(); // player.id -> session
const joinPending = new Set(); // player.id: join cutscene scheduled, delay not over yet
const endListeners = [];

export const ticks = (seconds) => Math.max(0, Math.round((Number(seconds) || 0) * 20));

export function isWatching(player) {
    return sessions.has(player.id);
}

export function watchingCount() {
    return sessions.size;
}

// fn({ playerId, name, sceneId, reason }) after every end. reason: done|skipped|stopped|left|died|dimension|error
export function onCutsceneEnd(fn) {
    endListeners.push(fn);
}

// ---------------------------------------------------------------------------------------------
// The timeline: every step is { at: ticks from the start, kind, ... }
// ---------------------------------------------------------------------------------------------

function unwrap(yaw, prev) {
    // Keep each yaw within 180 degrees of the previous one, so a glide never spins the long way.
    let y = yaw;
    while (y - prev > 180) y -= 360;
    while (y - prev < -180) y += 360;
    return y;
}

export function buildTimeline(scene, startYaw = 0) {
    const o = scene.options;
    const steps = [];
    let t = 0;
    if (o.sound) steps.push({ at: 0, kind: "sound" });
    if (o.fadeStart.on) {
        steps.push({ at: 0, kind: "fade", fade: o.fadeStart });
        t = ticks(o.fadeStart.in); // the first cut happens behind the full-screen colour
    }
    let yaw = startYaw;
    scene.points.forEach((point, i) => {
        if (i > 0 && o.fadeBetween.on) {
            steps.push({ at: t, kind: "fade", fade: o.fadeBetween });
            t += ticks(o.fadeBetween.in);
        }
        yaw = unwrap(point.rot.y, yaw);
        if (i === 0 && point.travel > 0) {
            // Glide INTO the first point from the player's own eyes: put the free camera there first.
            steps.push({ at: t, kind: "prime" });
            t += 1;
        }
        steps.push({ at: t, kind: "camera", index: i, rot: { x: point.rot.x, y: yaw } });
        t += ticks(point.travel);
        if (point.text || point.subtitle) steps.push({ at: t, kind: "title", index: i });
        t += ticks(point.hold);
    });
    if (o.fadeEnd.on) {
        steps.push({ at: t, kind: "fade", fade: o.fadeEnd });
        t += ticks(o.fadeEnd.in); // the camera is cleared behind the colour, then it fades away
    }
    steps.push({ at: t, kind: "finish" });
    return steps;
}

function focusOf(scene) {
    return scene.options.look === "focus" ? scene.options.focus : undefined;
}

export function cameraOptions(scene, step) {
    const point = scene.points[step.index];
    const opts = { location: { ...point.pos } };
    const focus = focusOf(scene);
    if (focus) opts.facingLocation = { ...focus };
    else opts.rotation = { ...step.rot };
    if (point.travel > 0) opts.easeOptions = { easeTime: point.travel, easeType: point.ease };
    return opts;
}

function fadeOptions(fade) {
    return { fadeTime: { fadeInTime: fade.in, holdTime: fade.hold, fadeOutTime: fade.out }, fadeColor: colorOf(fade.color) };
}

// ---------------------------------------------------------------------------------------------
// Starting
// ---------------------------------------------------------------------------------------------

// -> { ok: true } | { ok: false, error }
export function playCutscene(player, scene, { reason = "preview" } = {}) {
    if (!player?.isValid) return { ok: false, error: "That player is not online." };
    if (sessions.has(player.id)) return { ok: false, error: `${player.name} is already watching a cutscene.` };
    if (!scene?.points?.length) return { ok: false, error: `"${scene?.name}" has no points yet - record some with the Camera Wand.` };
    if (player.dimension.id !== scene.dim) {
        return { ok: false, error: `"${scene.name}" was recorded in ${dimName(scene.dim)}, but ${player.name} is in ${dimName(player.dimension.id)}.` };
    }
    const snap = JSON.parse(JSON.stringify(scene)); // editing it meanwhile cannot change this playback
    const rot = player.getRotation();
    const s = {
        id: player.id,
        name: player.name,
        player,
        scene: snap,
        steps: buildTimeline(snap, rot.y),
        index: 0,
        timer: undefined,
        start: system.currentTick,
        graceUntil: system.currentTick + SKIP_GRACE_TICKS,
        ending: false,
        endReason: "done",
        titled: false,
        reason,
        origin: { dimId: player.dimension.id, location: { ...player.location }, rotation: { ...rot } },
        plan: { perms: [], hud: [] },
    };
    sessions.set(s.id, s);
    try {
        begin(s);
    } catch (e) {
        finish(s, "error", e);
        return { ok: false, error: `The cutscene could not start: ${e?.message ?? e}` };
    }
    schedule(s);
    return { ok: true };
}

function begin(s) {
    const p = s.player;
    const o = s.scene.options;
    // With skipping allowed, only walking and looking are frozen: sneak and jump stay live so the
    // skip press reaches playerButtonInput. Without it, all movement is off.
    const want = !o.freeze ? [] : o.skip ? [InputPermissionCategory.Camera, InputPermissionCategory.LateralMovement] : [InputPermissionCategory.Camera, InputPermissionCategory.Movement];
    const perms = want.filter((c) => p.inputPermissions.isPermissionCategoryEnabled(c)); // only what WE switch off
    let hud = [];
    if (o.hideHud) {
        const before = p.onScreenDisplay.getHiddenHudElements();
        hud = HUD_TO_HIDE.filter((e) => !before.includes(e)); // leave another add-on's hidden elements hidden
    }
    s.plan = { perms, hud };
    setPlayerData(p, FLAG, { perms, hud, tick: system.currentTick });
    const last = s.steps[s.steps.length - 1].at;
    pauseBoard(p, last + ticks(s.scene.options.fadeEnd.hold + s.scene.options.fadeEnd.out) + 200);
    for (const c of perms) p.inputPermissions.setPermissionCategory(c, false);
    if (hud.length) p.onScreenDisplay.setHudVisibility(HudVisibility.Hide, hud);
    if (o.skip) {
        suspendHud(p, 80);
        p.onScreenDisplay.setActionBar("§7Sneak or jump to skip");
    }
}

// ---------------------------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------------------------

function elapsed(s) {
    return system.currentTick - s.start;
}

function schedule(s) {
    if (s.index >= s.steps.length) return;
    const delay = Math.max(0, s.steps[s.index].at - elapsed(s));
    s.timer = system.runTimeout(() => advance(s), delay);
}

function advance(s) {
    s.timer = undefined;
    if (sessions.get(s.id) !== s) return; // ended meanwhile
    try {
        if (!s.player.isValid) return void finish(s, "left");
        while (s.index < s.steps.length && s.steps[s.index].at <= elapsed(s)) {
            const step = s.steps[s.index++];
            runStep(s, step);
            if (sessions.get(s.id) !== s) return; // that step finished it
        }
        schedule(s);
    } catch (e) {
        finish(s, "error", e);
    }
}

function runStep(s, step) {
    const p = s.player;
    const o = s.scene.options;
    if (step.kind === "sound") sound(p, o.sound);
    else if (step.kind === "fade") p.camera.fade(fadeOptions(step.fade));
    else if (step.kind === "prime") p.camera.setCamera(FREE_CAMERA, { location: p.getHeadLocation(), rotation: p.getRotation() });
    else if (step.kind === "camera") p.camera.setCamera(FREE_CAMERA, cameraOptions(s.scene, step));
    else if (step.kind === "title") showText(s, step.index);
    else if (step.kind === "finish") finish(s, s.endReason);
}

// The text shows when the camera arrives, for the hold time (never shorter than two seconds).
function showText(s, index) {
    const point = s.scene.points[index];
    const options = { fadeInDuration: 10, stayDuration: Math.max(ticks(point.hold), TITLE_MIN_TICKS), fadeOutDuration: 10 };
    if (point.subtitle) options.subtitle = point.subtitle;
    s.player.onScreenDisplay.setTitle(point.text || " ", options);
    s.titled = true;
}

// ---------------------------------------------------------------------------------------------
// Ending
// ---------------------------------------------------------------------------------------------

// Skip / /skip: jump to the ending (its fade, if it has one), then finish normally.
export function skipCutscene(player) {
    const s = sessions.get(player.id);
    if (!s) return { ok: false, error: "You are not watching a cutscene." };
    if (!s.scene.options.skip) return { ok: false, error: "This cutscene cannot be skipped." };
    endSoon(s, "skipped");
    return { ok: true };
}

function endSoon(s, reason) {
    if (s.ending) return;
    s.ending = true;
    s.endReason = reason;
    if (s.timer !== undefined) system.clearRun(s.timer);
    s.timer = undefined;
    const fade = s.scene.options.fadeEnd;
    if (!fade.on) return void finish(s, reason);
    try {
        s.player.camera.fade(fadeOptions(fade));
    } catch (e) {
        return void finish(s, "error", e);
    }
    s.steps = [{ at: elapsed(s) + Math.max(1, ticks(fade.in)), kind: "finish" }];
    s.index = 0;
    schedule(s);
}

// Admin stop, /cutscene stop: ends at once, no fade, nobody teleported.
export function stopCutscene(player) {
    const s = sessions.get(player.id);
    return s ? finish(s, "stopped") : false;
}

function finish(s, reason, error) {
    if (sessions.get(s.id) !== s) return false; // already ended: every path may call this
    sessions.delete(s.id);
    if (s.timer !== undefined) system.clearRun(s.timer);
    s.timer = undefined;
    if (error) warnThrottled(`cinema.play (${s.scene.name}, ended: ${reason})`, error);
    const p = s.player;
    if (p.isValid) {
        restore(p, s.plan, s.titled);
        if (reason === "done" || reason === "skipped") {
            placeAfter(p, s);
            resendEndFade(p, s);
        }
        if (reason === "error") err(p, "The cutscene stopped early because of an error. Your camera and controls are back to normal.");
        if (reason === "stopped") info(p, "Your cutscene was stopped.");
        // A first-join showing is used up by any ending but leaving (see data.js "First join only").
        if (s.reason === "join") {
            try {
                firstJoinDone(p);
            } catch (e) {
                warnThrottled("cinema.firstJoin", e);
            }
        }
    } else {
        // Gone: nothing can be sent to them. The flag stays on the player and is undone at their next join.
        resumeBoard({ id: s.id });
    }
    for (const fn of endListeners) {
        try {
            fn({ playerId: s.id, name: s.name, sceneId: s.scene.id, reason });
        } catch (e) {
            warnThrottled("cinema.endListener", e);
        }
    }
    return true;
}

// Each part on its own, so one refusal cannot stop the rest. The flag is only cleared when every
// part worked; otherwise the next join tries again.
function restore(p, plan, titled) {
    let clean = true;
    const attempt = (label, fn) => {
        try {
            fn();
        } catch (e) {
            clean = false;
            warnThrottled(`cinema.restore.${label}`, e);
        }
    };
    attempt("camera", () => p.camera.clear());
    for (const c of plan.perms) attempt("input", () => p.inputPermissions.setPermissionCategory(c, true));
    if (plan.hud.length) attempt("hud", () => p.onScreenDisplay.setHudVisibility(HudVisibility.Reset, plan.hud));
    if (titled) attempt("title", () => p.onScreenDisplay.setTitle(""));
    attempt("board", () => resumeBoard(p));
    if (clean) attempt("flag", () => setPlayerData(p, FLAG, undefined));
    return clean;
}

// The camera is cleared while the end fade is at full colour. Whether Camera.clear() also cancels a
// running fade is not documented; re-sending the rest of it (no fade-in: the screen is already
// full) looks the same whichever way the engine does it, instead of a hard cut in one of them.
function resendEndFade(p, s) {
    const f = s.scene.options.fadeEnd;
    if (!f.on) return;
    try {
        p.camera.fade({ fadeTime: { fadeInTime: 0, holdTime: f.hold, fadeOutTime: f.out }, fadeColor: colorOf(f.color) });
    } catch (e) {
        warnThrottled("cinema.endFade", e); // only the look of the ending is lost
    }
}

function placeAfter(p, s) {
    const where = s.scene.options.end;
    try {
        acExempt(p, "move", 40); // put where the cutscene ends (maybe mid-air): not a movement cheat
        if (where === "back" || (where === "spawn" && !getSpawn())) {
            p.teleport(s.origin.location, { dimension: world.getDimension(s.origin.dimId), rotation: s.origin.rotation });
        } else if (where === "spawn") {
            const sp = getSpawn();
            p.teleport(sp.pos, { dimension: world.getDimension(sp.dim), rotation: sp.rot });
        } else if (where === "last") {
            const last = s.scene.points[s.scene.points.length - 1];
            const focus = focusOf(s.scene);
            const rotation = focus ? rotationTowards(last.pos, focus) : { ...last.rot };
            p.teleport({ x: last.pos.x, y: last.pos.y - EYE_HEIGHT, z: last.pos.z }, { dimension: p.dimension, rotation });
        }
    } catch (e) {
        warnThrottled("cinema.placeAfter", e); // they stay where they stood - not stuck, just not moved
    }
}

// A player who still carries the flag with no cutscene running: they left, the server stopped or
// the scripts reloaded mid-cutscene. Undo everything the flag lists.
export function restoreIfStuck(p) {
    if (sessions.has(p.id)) return false;
    const flag = getPlayerData(p, FLAG, undefined);
    if (!flag) return false;
    const perms = Array.isArray(flag.perms) ? flag.perms.filter((c) => CATEGORY_VALUES.includes(c)) : [InputPermissionCategory.Camera, InputPermissionCategory.Movement, InputPermissionCategory.LateralMovement];
    const hud = Array.isArray(flag.hud) ? flag.hud.filter((e) => HUD_VALUES.includes(e)) : HUD_TO_HIDE;
    restore(p, { perms, hud }, false);
    console.warn(`[SkyGen] ${p.name} came back from an interrupted cutscene - camera, controls and HUD put back.`);
    return true;
}

// ---------------------------------------------------------------------------------------------
// Join cutscene
// ---------------------------------------------------------------------------------------------

function scheduleJoinCutscene(p) {
    const cfg = joinConfig();
    if (cfg.mode === "off" || !getScene(cfg.id)) return;
    const id = p.id;
    joinPending.add(id);
    // Marked on the next tick - by then the stats module has counted this join, whichever
    // playerSpawn handler ran first - so a new player who leaves during the wait is still owed it.
    if (cfg.mode === "first") system.run(safe("cinema.join.mark", () => p.isValid && markFirstJoin(p)));
    system.runTimeout(
        safe("cinema.join", () => {
            joinPending.delete(id);
            if (!p.isValid || sessions.has(id)) return; // left during the wait, or already watching one
            const now = joinConfig(); // re-read: an admin may have changed it during the delay
            const scene = getScene(now.id);
            if (now.mode === "off" || !scene) return;
            const first = now.mode === "first";
            if (first) {
                if (!firstJoinOwed(p)) return; // seen it already, or joined before
                countFirstJoinTry(p);
            }
            const res = playCutscene(p, scene, { reason: "join" });
            if (res.ok) return;
            if (first) firstJoinDone(p); // cannot play (no points yet, another dimension): not owed at later joins
            console.warn(`[SkyGen] join cutscene not played for ${p.name}: ${res.error}`);
        }),
        ticks(cfg.delay),
    );
}

// Run fn(player) once the join cutscene is over, so a first-join form (rules, setup wizard) never
// opens on top of it. With no join cutscene configured for this player it runs straight away, in
// the same tick. Other modules' playerSpawn handlers can run before this module's own one has
// scheduled the cutscene, so the config is checked too, not just the pending set. Waiting stops
// after maxSeconds so a stuck cutscene can never hold a form back for good.
export function afterJoinCutscene(player, fn, maxSeconds = 180) {
    const id = player.id;
    const cfg = joinConfig();
    const due = cfg.mode !== "off" && !!getScene(cfg.id) && !(cfg.mode === "first" && !firstJoinOwed(player));
    if (!due && !joinPending.has(id) && !sessions.has(id)) return void fn(player);
    let waited = 0;
    const handle = system.runInterval(
        safe("cinema.afterJoin", () => {
            waited += 10;
            if (!player.isValid) return system.clearRun(handle);
            if ((joinPending.has(id) || sessions.has(id)) && waited < maxSeconds * 20) return;
            system.clearRun(handle);
            fn(player);
        }),
        10,
    );
}

// ---------------------------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------------------------

export function initPlayback() {
    // Sneak or jump pressed = skip. Both stay enabled while a skippable cutscene plays (see begin).
    world.afterEvents.playerButtonInput.subscribe(
        safe("cinema.skip", (ev) => {
            if (ev.newButtonState !== ButtonState.Pressed) return;
            if (ev.button !== InputButton.Sneak && ev.button !== InputButton.Jump) return;
            const s = sessions.get(ev.player.id);
            if (!s || !s.scene.options.skip || system.currentTick < s.graceUntil) return;
            endSoon(s, "skipped");
        }),
        { buttons: [InputButton.Jump, InputButton.Sneak], state: ButtonState.Pressed },
    );
    world.afterEvents.playerLeave.subscribe(
        safe("cinema.leave", (ev) => {
            const s = sessions.get(ev.playerId);
            if (s) finish(s, "left");
            joinPending.delete(ev.playerId);
            forgetPlayer(ev.playerId);
        }),
    );
    world.afterEvents.entityDie.subscribe(
        safe("cinema.die", (ev) => {
            const dead = ev.deadEntity;
            if (dead?.typeId !== "minecraft:player") return;
            const s = sessions.get(dead.id);
            if (s) finish(s, "died");
        }),
        { entityTypes: ["minecraft:player"] },
    );
    world.afterEvents.playerDimensionChange.subscribe(
        safe("cinema.dimension", (ev) => {
            const s = sessions.get(ev.player.id);
            if (s) finish(s, "dimension");
        }),
    );
    world.afterEvents.playerSpawn.subscribe(
        safe("cinema.spawn", (ev) => {
            restoreIfStuck(ev.player);
            if (ev.initialSpawn) scheduleJoinCutscene(ev.player);
        }),
    );
    // A script reload mid-cutscene fires no playerSpawn: whoever is online with the flag is fixed now.
    for (const p of world.getAllPlayers()) {
        try {
            restoreIfStuck(p);
        } catch (e) {
            warnThrottled("cinema.init.restore", e);
        }
    }
}

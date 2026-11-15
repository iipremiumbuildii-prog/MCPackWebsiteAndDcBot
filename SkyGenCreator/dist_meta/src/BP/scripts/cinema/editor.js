// cinema/editor.js — the Cutscene editor: the list, one cutscene's screen, the join cutscene, and
// previewing. Opened from Admin Panel -> Cutscenes, /cutscene, or sneak + use with the Camera Wand.
// Opening a cutscene makes it the one the Camera Wand records into.
import { ItemStack, world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import {
    activeJoin,
    cleanName,
    clearJoinScene,
    createScene,
    currentScene,
    deleteScene,
    dimName,
    duplicateScene,
    getScene,
    JOIN_MODES,
    joinConfig,
    listScenes,
    nextSceneName,
    save,
    sceneDuration,
    setCurrentScene,
    setFirstJoinScene,
    setJoinConfig,
    uniqueName,
} from "./data.js";
import { duringSummary, fadeSummary, lookSummary, openDuring, openFades, openLook } from "./options.js";
import { playCutscene } from "./play.js";
import { openPoints } from "./points.js";

const WAND_ID = "sg:camera_wand";
const guarded = (player, fn) => () => (requireAdmin(player) ? fn() : undefined);

export function joinSummary() {
    const j = joinConfig();
    const scene = getScene(j.id);
    if (j.mode === "off" || !scene) return "off";
    return `${scene.name} - ${j.mode === "first" ? "first join only" : "every join"}, after ${j.delay}s`;
}

// The list row for one cutscene (exported for the tests: the exact text a player taps). The second
// line fits a button (24 characters); which one the wand records into is in the list's text above.
export function sceneRow(scene, player) {
    const n = scene.points.length;
    const j = joinConfig();
    const second = j.id === scene.id && j.mode !== "off" ? "§aplays on join§7," : `${n} point${n === 1 ? "" : "s"},`;
    return `${scene.name}\n§r§7${second} ${sceneDuration(scene)}s`;
}

function hasWand(player) {
    const c = player.getComponent("minecraft:inventory")?.container;
    if (!c) return true; // cannot tell: do not offer
    for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === WAND_ID) return true;
    return false;
}

function giveWand(player) {
    const left = player.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(WAND_ID, 1));
    if (left) player.dimension.spawnItem(left, player.location);
    ok(player, "Here is the §dCamera Wand§a. Use it where the camera should be; sneak + use opens this editor.");
}

// Sneak + use with the wand, /cutscene: straight to the cutscene being recorded, if there is one.
export function openCinemaFor(player) {
    const cur = currentScene(player);
    const list = () => openCinema(player, undefined);
    return cur ? openScene(player, cur, list) : list();
}

export async function openCinema(player, back) {
    const again = () => openCinema(player, back);
    const cur = currentScene(player);
    await menu(player, {
        title: "Cutscenes",
        body:
            "§7Fly the camera path with the §dCamera Wand§7: every use adds a point at your eyes, looking where you look. Sneak + use opens this editor.\n\n" +
            `§7Join cutscene: §f${joinSummary()}\n§7The wand records into: §f${cur ? cur.name : "a new cutscene"}`,
        buttons: [
            { text: "§aNew cutscene", icon: "textures/ui/color_plus", run: guarded(player, () => newScene(player, again)) },
            { text: "Join cutscene", icon: "textures/ui/world_glyph_color", run: guarded(player, () => editJoin(player, again)) },
            !hasWand(player) && {
                text: "Get the Camera Wand",
                icon: "textures/items/camera_wand",
                run: guarded(player, () => {
                    giveWand(player);
                    return again();
                }),
            },
            ...listScenes().map((s) => ({ text: sceneRow(s, player), run: () => openScene(player, s, again) })),
        ],
        back,
    });
}

async function newScene(player, back) {
    const res = await modal(player, {
        title: "New cutscene",
        fields: [
            { key: "name", type: "text", label: "Name (also what /cutscene play uses)", placeholder: "Welcome tour", value: nextSceneName() },
            // On while no join cutscene is set (the first cutscene a server makes is usually its
            // intro); off once one is, so tapping through this form never replaces it by accident.
            { key: "firstJoin", type: "toggle", label: newPlayersLabel(undefined), value: !activeJoin() },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return;
    const scene = createScene(res.name || nextSceneName(), player.dimension.id);
    setCurrentScene(player, scene);
    const intro = res.firstJoin ? ` ${firstJoinOn(scene)}` : "";
    ok(player, `Created §f${scene.name}§a in ${dimName(scene.dim)}. The Camera Wand now adds points to it.${intro}`);
    return openScene(player, scene, back);
}

// --- "Play once for new players": the toggle in New cutscene and on each cutscene's screen ---

// "first" | "every" while `scene` is the join cutscene, otherwise undefined.
function joinModeOf(scene) {
    const a = activeJoin();
    return a && a.scene.id === scene.id ? a.mode : undefined;
}

// The cutscene screen's button (exported for the tests; one line, at most 24 characters).
export function newPlayersButton(scene) {
    const mode = joinModeOf(scene);
    if (mode === "every") return "Plays on every join";
    return `New players see it: ${mode === "first" ? "§aon" : "§7off"}`;
}

// The toggle, plus what turning it on would replace. `scene` is undefined for a new cutscene.
function newPlayersLabel(scene) {
    const a = activeJoin();
    let note = "";
    if (a && a.scene.id !== scene?.id) note = `\n§7Now §f${a.scene.name}§7 plays on join - turning this on replaces it.`;
    else if (a?.mode === "every") note = "\n§7It plays on every join now - turn this on for new players only.";
    return `Play it once for new players when they join${note}`;
}

// Make it the first-join cutscene; returns the chat line saying what changed.
function firstJoinOn(scene) {
    const replaced = setFirstJoinScene(scene);
    return (
        `New players see §f${scene.name}§a once, ${joinConfig().delay}s after they first join.` +
        (replaced ? ` It replaces §f${replaced.name}§a as the join cutscene.` : "") +
        (scene.points.length ? "" : " Record its points soon - a new player who joins before it has any sees nothing.")
    );
}

async function editNewPlayers(player, scene, back) {
    const res = await modal(player, {
        title: "New players",
        fields: [{ key: "on", type: "toggle", label: newPlayersLabel(scene), value: joinModeOf(scene) === "first" }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return;
    const was = joinModeOf(scene) === "first"; // re-read: another admin may have changed it meanwhile
    if (res.on && !was) ok(player, firstJoinOn(scene));
    else if (!res.on && was && clearJoinScene(scene)) ok(player, `§f${scene.name}§a no longer plays for new players - no cutscene plays on join now.`);
    return back();
}

async function editJoin(player, back) {
    const j = joinConfig();
    const scenes = listScenes();
    const res = await modal(player, {
        title: "Join cutscene",
        fields: [
            { key: "scene", type: "dropdown", label: "Cutscene a player sees when they join", options: ["None", ...scenes.map((s) => s.name)], value: Math.max(0, scenes.findIndex((s) => s.id === j.id) + 1) },
            { key: "mode", type: "dropdown", label: "When", options: JOIN_MODES.map((m) => m.name), value: Math.max(0, JOIN_MODES.findIndex((m) => m.id === j.mode)) },
            { key: "delay", type: "slider", label: "Wait after they join (seconds) - their world has to finish loading first", min: 0, max: 20, step: 0.5, value: j.delay },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return;
    const scene = res.scene > 0 ? scenes[res.scene - 1] : undefined;
    setJoinConfig({ id: scene?.id ?? 0, mode: (JOIN_MODES[res.mode] ?? JOIN_MODES[0]).id, delay: Math.round((Number(res.delay) || 0) * 2) / 2 });
    ok(player, `Join cutscene: ${joinSummary()}.`);
    return back();
}

function sceneBody(scene) {
    const n = scene.points.length;
    return (
        `§7Points: §f${n}§7   Length: §f${sceneDuration(scene)}s§7   In: §f${dimName(scene.dim)}\n` +
        `§7Look: §f${lookSummary(scene)}\n` +
        `§7Fades: §f${fadeSummary(scene)}\n` +
        `§7During: §f${duringSummary(scene)}\n` +
        `§7Command: §f/cutscene play "${scene.name}"\n\n` +
        (n ? "§8The Camera Wand now adds points to this cutscene." : "§eNo points yet - use the Camera Wand where the camera should be.")
    );
}

export async function openScene(player, scene, back) {
    setCurrentScene(player, scene);
    const again = () => {
        const s = getScene(scene.id);
        return s ? openScene(player, s, back) : back?.();
    };
    await menu(player, {
        title: scene.name,
        body: sceneBody(scene),
        buttons: [
            { text: "Points", icon: "textures/ui/editIcon", run: () => openPoints(player, scene, again) },
            { text: "Play it for me now", icon: "textures/items/sugar", run: guarded(player, () => playFor(player, scene, player, again)) },
            { text: "Play it for a player", icon: "textures/items/paper", run: guarded(player, () => pickPlayer(player, scene, again)) },
            { text: "Look mode", icon: "textures/ui/magnifyingGlass", run: () => openLook(player, scene, again) },
            { text: "Fades", icon: "textures/ui/refresh", run: () => openFades(player, scene, again) },
            { text: "During the cutscene", icon: "textures/ui/settings_glyph_color_2x", run: () => openDuring(player, scene, again) },
            { text: newPlayersButton(scene), icon: "textures/ui/world_glyph_color", run: guarded(player, () => editNewPlayers(player, scene, again)) },
            { text: "Rename", icon: "textures/ui/book_edit_default", run: guarded(player, () => rename(player, scene, again)) },
            { text: "Duplicate", icon: "textures/ui/copy", run: guarded(player, () => duplicate(player, scene, back)) },
            { text: "§cDelete", icon: "textures/ui/trash_default", run: guarded(player, () => remove(player, scene, back, again)) },
        ],
        back,
    });
}

// Watching it yourself closes the editor (a form over the camera would hide it); for someone else
// the editor comes back so you can carry on.
function playFor(admin, scene, target, back) {
    const res = playCutscene(target, scene, { reason: "preview" });
    if (!res.ok) {
        err(admin, res.error);
        return back();
    }
    if (target.id === admin.id) return undefined;
    ok(admin, `Playing §f${scene.name}§a for §f${target.name}§a.`);
    return back();
}

async function pickPlayer(player, scene, back) {
    await menu(player, {
        title: "Play it for...",
        body: `§7Who should watch §f${scene.name}§7?`,
        buttons: world.getAllPlayers().map((p) => ({ text: p.name, run: guarded(player, () => playFor(player, scene, p, back)) })),
        back,
    });
}

async function rename(player, scene, back) {
    const res = await modal(player, {
        title: "Rename cutscene",
        fields: [{ key: "name", type: "text", label: "Name (also what /cutscene play uses)", placeholder: scene.name, value: scene.name }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return;
    const name = cleanName(res.name);
    if (!name) {
        err(player, "A cutscene needs a name.");
        return back();
    }
    scene.name = uniqueName(name, scene.id);
    save();
    ok(player, `Renamed to §f${scene.name}§a.`);
    return back();
}

function duplicate(player, scene, back) {
    const copy = duplicateScene(scene);
    ok(player, `Made §f${copy.name}§a - the Camera Wand now records into the copy.`);
    return openScene(player, copy, back);
}

async function remove(player, scene, back, again) {
    const yes = await confirm(player, "Delete cutscene", `Delete §f${scene.name}§r and its ${scene.points.length} points? This cannot be undone.`, "Delete");
    if (!yes) return again();
    if (!requireAdmin(player)) return;
    const wasJoin = deleteScene(scene);
    if (!currentScene(player)) setCurrentScene(player, undefined); // the wand starts a fresh one next time
    ok(player, `Deleted ${scene.name}.${wasJoin ? " It was the join cutscene, so that is off now." : ""}`);
    return back?.();
}

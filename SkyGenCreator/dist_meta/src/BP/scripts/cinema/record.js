// cinema/record.js — the two things both the Camera Wand and the editor buttons do from where the
// admin stands: add a point at their eyes, and set a cutscene's focus to the block they look at.
// Kept apart from wand.js so the editor and the wand never import each other.
import { err, info, ok, sound } from "../core/ui.js";
import { suspendHud } from "../hud/hud.js";
import { createScene, currentScene, dimName, distance, focusFromView, nextSceneName, pointFromPlayer, save, setCurrentScene } from "./data.js";

export function actionBar(player, text) {
    suspendHud(player, 60); // in action-bar HUD mode the board would overwrite this on its next pass
    player.onScreenDisplay.setActionBar(text);
}

// A point where this admin's eyes are, looking where they look, added at the end of the cutscene
// they are editing (the first one ever starts "Cutscene N"). Returns the point, or undefined.
export function recordHere(player) {
    let scene = currentScene(player);
    if (!scene) {
        scene = createScene(nextSceneName(), player.dimension.id);
        setCurrentScene(player, scene);
        info(player, `Started §f${scene.name}§7. Every use of the Camera Wand adds a point; sneak + use opens its screen (settings, and "New players see it" to play it once for new players).`);
    }
    if (scene.dim !== player.dimension.id) {
        err(player, `§f${scene.name}§c is in ${dimName(scene.dim)}. Sneak + use the wand and start a new cutscene here.`);
        return undefined;
    }
    const point = pointFromPlayer(player, scene.points.length === 0);
    scene.points.push(point);
    save();
    const n = scene.points.length;
    actionBar(
        player,
        n === 1 ? `§aPoint 1 added§7 - ${scene.name}` : `§aPoint ${n} added§7 - ${distance(point.pos, scene.points[n - 2].pos).toFixed(1)} blocks from point ${n - 1}`,
    );
    sound(player, "random.click", 1.2);
    return point;
}

// Point `scene` at the block this admin is looking at, and switch it to "always face the focus".
export function setFocusHere(player, scene) {
    if (scene.dim !== player.dimension.id) {
        err(player, `§f${scene.name}§c is in ${dimName(scene.dim)} - set its focus from there.`);
        return false;
    }
    const focus = focusFromView(player);
    if (!focus) {
        err(player, "Nothing solid in view within 128 blocks - aim at a block and try again.");
        return false;
    }
    scene.options.focus = focus;
    scene.options.look = "focus";
    save();
    ok(player, `§f${scene.name}§a now always faces §f${Math.floor(focus.x)}, ${Math.floor(focus.y)}, ${Math.floor(focus.z)}§a.`);
    return true;
}

// cinema/index.js — camera cutscenes. An admin records a camera path with the Camera Wand, sets
// fades / easing / text / what happens to the player in the editor, and picks one cutscene to play
// when people join. /cutscene play also works from command blocks, so a button or pressure plate
// can start one.
//
//   /cutscene                               the editor (admins)
//   /cutscene play <name> [player]          play it (for yourself, or for the given players)
//   /cutscene stop [player name | all]      end a cutscene at once, restoring everything
//   /cutscene list                          the cutscenes and their lengths
//   /skip                                   anyone: skip the cutscene you are watching (if allowed)
import { world } from "@minecraft/server";
import { command, usageOf } from "../core/cmd.js";
import { registerModule } from "../core/modules.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { err, flow } from "../core/ui.js";
import { findScene, listScenes, sceneDuration } from "./data.js";
import { openCinema } from "./editor.js";
import { initPlayback, playCutscene, skipCutscene, stopCutscene } from "./play.js";
import { initCameraWand } from "./wand.js";

registerModule({
    id: "cinema",
    init() {
        initPlayback(); // first: it restores anyone a reload caught mid-cutscene
        initCameraWand();
    },
    adminMenu: { text: "Cutscenes", icon: "textures/items/camera_wand", open: (player, back) => openCinema(player, back) },
});

function play(ctx, name, targets) {
    if (!name) return ctx.fail(`Usage: ${usageOf("cutscene")} - for example /cutscene play "Welcome tour" @p`);
    const scene = findScene(name);
    if (!scene) return ctx.fail(`There is no cutscene called "${name}". /cutscene list shows them.`);
    const who = targets?.length ? targets : ctx.player ? [ctx.player] : [];
    if (!who.length) return ctx.fail(`Say who watches it: /cutscene play "${scene.name}" @p`);
    for (const p of who) {
        const res = playCutscene(p, scene, { reason: "command" });
        if (res.ok) ctx.reply(`Playing §f${scene.name}§7 for §f${p.name}§7.`);
        // A command block on a pressure plate fires again while someone stands on it: a refusal
        // because they are already watching is expected there, not worth a line in the log.
        else if (ctx.player || !res.error.includes("already watching")) ctx.fail(res.error);
    }
}

function stop(ctx, name, targets) {
    let who;
    if (targets?.length) who = targets;
    else if (!name) who = ctx.player ? [ctx.player] : [];
    else if (name.toLowerCase() === "all") who = world.getAllPlayers();
    else {
        const p = world.getAllPlayers().find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (!p) return ctx.fail(`Nobody called "${name}" is online.`);
        who = [p];
    }
    let n = 0;
    for (const p of who) if (stopCutscene(p)) n++;
    if (n) ctx.reply(`Stopped ${n} cutscene${n === 1 ? "" : "s"}.`);
    else ctx.fail("Nobody there is watching a cutscene.");
}

command(
    {
        name: "cutscene",
        description: "Cutscenes: open the editor, or play / stop / list them",
        permission: "admin",
        console: true,
        params: [
            { name: "action", type: "enum", optional: true, values: ["menu", "play", "stop", "list"] },
            { name: "name", type: "string", optional: true },
            { name: "target", type: "player", optional: true },
        ],
    },
    (ctx, action = "menu", name, targets) => {
        if (action === "play") return play(ctx, name, targets);
        if (action === "stop") return stop(ctx, name, targets);
        if (!ctx.player) return ctx.fail(`/cutscene ${action} needs a player; command blocks can use play and stop.`);
        if (action === "list") {
            const scenes = listScenes();
            if (!scenes.length) return ctx.reply("No cutscenes yet. Use the Camera Wand to record one.");
            return ctx.reply(`Cutscenes: ${scenes.map((s) => `§f${s.name}§7 (${s.points.length} points, ${sceneDuration(s)}s)`).join(", ")}`);
        }
        flow(ctx.player, (p) => openCinema(p, undefined));
    },
);

command({ name: "skip", description: "Skip the cutscene you are watching" }, (ctx) => {
    const res = skipCutscene(ctx.player);
    if (!res.ok) err(ctx.player, res.error);
});

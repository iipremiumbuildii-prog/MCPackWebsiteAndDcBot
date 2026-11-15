// cinema/options.js — the per-cutscene settings screens: look mode (recorded view or a focus
// point), the three fades, and what happens to the player during and after the cutscene.
import { requireAdmin } from "../core/perm.js";
import { info, menu, modal, ok } from "../core/ui.js";
import { armFocus, COLORS, ENDS, MAX_FADE, save, SOUNDS } from "./data.js";
import { setFocusHere } from "./record.js";

const guarded = (player, fn) => () => (requireAdmin(player) ? fn() : undefined);
const snap = (v, step, lo, hi) => Math.min(hi, Math.max(lo, Math.round((Number(v) || 0) / step) * step));

const FADES = [
    { key: "fadeStart", title: "Fade in at the start", button: "Fade in at the start", help: "The screen fills with colour, the camera cuts to point 1 behind it, then the colour clears." },
    { key: "fadeBetween", title: "Fade between points", button: "Fade between points", help: "Before each point after the first: fill with colour, move the camera, clear." },
    { key: "fadeEnd", title: "Fade out at the end", button: "Fade out at the end", help: "The screen fills with colour, the player's own view comes back behind it, then it clears." },
];

function colorName(id) {
    return (COLORS.find((c) => c.id === id) ?? COLORS[0]).name.toLowerCase();
}

function fadeText(f) {
    return f.on ? `${f.in}/${f.hold}/${f.out}s ${colorName(f.color)}` : "off";
}

export function lookSummary(scene) {
    const o = scene.options;
    if (o.look !== "focus" || !o.focus) return "where I looked when recording";
    return `always faces ${Math.floor(o.focus.x)}, ${Math.floor(o.focus.y)}, ${Math.floor(o.focus.z)}`;
}

export function fadeSummary(scene) {
    const o = scene.options;
    return `start ${fadeText(o.fadeStart)}, between ${fadeText(o.fadeBetween)}, end ${fadeText(o.fadeEnd)}`;
}

export function duringSummary(scene) {
    const o = scene.options;
    const parts = [o.freeze ? "frozen" : "can move", o.hideHud ? "HUD hidden" : "HUD shown", o.skip ? "skippable" : "no skipping"];
    const sound = SOUNDS.find((x) => x.id === o.sound);
    if (o.sound && sound) parts.push(`sound: ${sound.name.toLowerCase()}`);
    parts.push(`then ${(ENDS.find((e) => e.id === o.end) ?? ENDS[0]).name.toLowerCase()}`);
    return parts.join(", ");
}

// ---------------------------------------------------------------------------------------------
// Look mode
// ---------------------------------------------------------------------------------------------

export async function openLook(player, scene, back) {
    const o = scene.options;
    const again = () => openLook(player, scene, back);
    await menu(player, {
        title: "Look mode",
        body:
            `§7Now: §f${lookSummary(scene)}\n\n` +
            "§7Either every point looks the way you were looking when you recorded it, or the camera always turns to face one spot (a statue, your spawn, a build) while it moves.",
        buttons: [
            {
                text: "Look where I was looking\n§r§7while recording",
                run: guarded(player, () => {
                    o.look = "recorded";
                    save();
                    ok(player, "Each point now uses the view you recorded it with.");
                    return back();
                }),
            },
            {
                text: "Face a focus point:\n§r§7the block in my view",
                run: guarded(player, () => (setFocusHere(player, scene) ? back() : again())),
            },
            {
                text: "Face a focus point:\n§r§7aim with the Camera Wand",
                run: guarded(player, () => {
                    armFocus(player, scene);
                    info(player, "Aim at the block to face and §fuse the Camera Wand§7 - that sets the focus instead of adding a point.");
                }),
            },
            o.focus && {
                text: "Face the saved focus",
                run: guarded(player, () => {
                    o.look = "focus";
                    save();
                    ok(player, `The camera now always faces ${Math.floor(o.focus.x)}, ${Math.floor(o.focus.y)}, ${Math.floor(o.focus.z)}.`);
                    return back();
                }),
            },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Fades
// ---------------------------------------------------------------------------------------------

export async function openFades(player, scene, back) {
    const again = () => openFades(player, scene, back);
    await menu(player, {
        title: "Fades",
        body: "§7Each fade fills the screen with a colour, holds it, then clears it. Times are in seconds.\n\n" +
            FADES.map((f) => `§7${f.button}: §f${fadeText(scene.options[f.key])}`).join("\n"),
        buttons: FADES.map((f) => ({ text: f.button, run: () => editFade(player, scene, f, again) })),
        back,
    });
}

async function editFade(player, scene, def, back) {
    const f = scene.options[def.key];
    const res = await modal(player, {
        title: def.title,
        fields: [
            { key: "on", type: "toggle", label: `${def.help}\n\nOn`, value: f.on },
            { key: "in", type: "slider", label: "Fade to colour (seconds)", min: 0, max: MAX_FADE, step: 0.25, value: f.in },
            { key: "hold", type: "slider", label: "Hold the colour (seconds)", min: 0, max: MAX_FADE, step: 0.25, value: f.hold },
            { key: "out", type: "slider", label: "Fade back (seconds)", min: 0, max: MAX_FADE, step: 0.25, value: f.out },
            { key: "color", type: "dropdown", label: "Colour", options: COLORS.map((c) => c.name), value: Math.max(0, COLORS.findIndex((c) => c.id === f.color)) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return;
    scene.options[def.key] = {
        on: !!res.on,
        in: snap(res.in, 0.25, 0, MAX_FADE),
        hold: snap(res.hold, 0.25, 0, MAX_FADE),
        out: snap(res.out, 0.25, 0, MAX_FADE),
        color: (COLORS[res.color] ?? COLORS[0]).id,
    };
    save();
    ok(player, `${def.title}: ${fadeText(scene.options[def.key])}.`);
    return back();
}

// ---------------------------------------------------------------------------------------------
// During / after
// ---------------------------------------------------------------------------------------------

export async function openDuring(player, scene, back) {
    const o = scene.options;
    const res = await modal(player, {
        title: "During the cutscene",
        fields: [
            { key: "freeze", type: "toggle", label: "Freeze the player (no walking, no looking around)", value: o.freeze },
            { key: "hideHud", type: "toggle", label: "Hide the HUD (hotbar, hearts, crosshair)", value: o.hideHud },
            { key: "skip", type: "toggle", label: "Let players skip it (sneak or jump, or type /skip)", value: o.skip },
            { key: "sound", type: "dropdown", label: "Sound at the start", options: SOUNDS.map((s) => s.name), value: Math.max(0, SOUNDS.findIndex((s) => s.id === o.sound)) },
            { key: "end", type: "dropdown", label: "Afterwards, the player is...", options: ENDS.map((e) => e.name), value: Math.max(0, ENDS.findIndex((e) => e.id === o.end)) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return;
    o.freeze = !!res.freeze;
    o.hideHud = !!res.hideHud;
    o.skip = !!res.skip;
    o.sound = (SOUNDS[res.sound] ?? SOUNDS[0]).id;
    o.end = (ENDS[res.end] ?? ENDS[0]).id;
    save();
    ok(player, `Saved: ${duringSummary(scene)}.`);
    return back();
}

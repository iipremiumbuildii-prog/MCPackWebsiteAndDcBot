// cinema/points.js — the Points screens: the list, one point's screen (re-record, teleport there,
// insert before, move up/down, delete) and its timing/text form. Nothing here asks for
// coordinates: every position comes from where the admin stands and looks.
import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { dimName, EASES, easeLabel, easeName, EYE_HEIGHT, getScene, MAX_HOLD, MAX_TRAVEL, pointFromPlayer, save } from "./data.js";

const guarded = (player, fn) => () => (requireAdmin(player) ? fn() : undefined);
const snap = (v, step, lo, hi) => Math.min(hi, Math.max(lo, Math.round((Number(v) || 0) / step) * step));
const fmt = (v) => `${Math.round(v * 10) / 10}`;

function short(text, n = 24) {
    const t = String(text).replace(/§./g, "");
    return t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t;
}

function moveText(point, index) {
    return point.travel > 0 ? `${point.travel}s ${easeName(point.ease).toLowerCase()}` : index === 0 ? "start" : "cut";
}

// "#2 3s linear" / second line: the hold, then its text or where it is - each line fits a button.
export function pointRow(point, index) {
    const where = point.text ? `"${point.text.replace(/§./g, "")}"` : `${fmt(point.pos.x)}, ${fmt(point.pos.y)}, ${fmt(point.pos.z)}`;
    return `#${index + 1} ${moveText(point, index)}\n§r§7${short(point.hold > 0 ? `hold ${point.hold}s, ${where}` : where)}`;
}

function sameDim(player, scene) {
    if (player.dimension.id === scene.dim) return true;
    err(player, `This cutscene is in ${dimName(scene.dim)} - go there to record points for it.`);
    return false;
}

export async function openPoints(player, scene, back) {
    const again = () => {
        const s = getScene(scene.id);
        return s ? openPoints(player, s, back) : back();
    };
    const n = scene.points.length;
    await menu(player, {
        title: `Points - ${scene.name}`,
        body: n
            ? "§7Tap a point to edit it. §fTravel§7 = seconds to glide there from the point before (0 = cut). The Camera Wand adds new points at the end."
            : "§7No points yet. Use the §dCamera Wand§7 where the camera should be, or tap below.",
        buttons: [
            ...scene.points.map((p, i) => ({ text: pointRow(p, i), run: () => openPoint(player, scene, i, again) })),
            {
                text: "§aAdd a point here\n§r§7same as using the wand",
                icon: "textures/ui/color_plus",
                run: guarded(player, () => {
                    if (sameDim(player, scene)) addAtEnd(player, scene);
                    return again();
                }),
            },
            n > 0 && { text: "§cRemove every point", icon: "textures/ui/trash_default", run: guarded(player, () => clearAll(player, scene, again)) },
        ],
        back,
    });
}

function addAtEnd(player, scene) {
    scene.points.push(pointFromPlayer(player, scene.points.length === 0));
    save();
    ok(player, `Point ${scene.points.length} added where you stand.`);
}

async function clearAll(player, scene, back) {
    const yes = await confirm(player, "Remove every point", `Remove all ${scene.points.length} points of §f${scene.name}§r? The settings stay.`, "Remove all");
    if (yes && requireAdmin(player)) {
        scene.points = [];
        save();
        ok(player, `${scene.name} has no points now - record new ones with the Camera Wand.`);
    }
    return back();
}

export async function openPoint(player, scene, index, back) {
    const point = scene.points[index];
    if (!point) return back();
    const n = scene.points.length;
    const self = (i = index) => openPoint(player, getScene(scene.id) ?? scene, i, back);
    await menu(player, {
        title: `Point #${index + 1} of ${n}`,
        body:
            `§7Camera at §f${fmt(point.pos.x)}, ${fmt(point.pos.y)}, ${fmt(point.pos.z)}§7, looking ${fmt(point.rot.y)}° / ${fmt(point.rot.x)}°\n` +
            `§7Travel here: §f${point.travel > 0 ? `${point.travel}s, ${easeLabel(point.ease)}` : index === 0 ? "none - the cutscene starts here" : "cut instantly"}\n` +
            `§7Hold after arriving: §f${point.hold}s\n` +
            (point.text || point.subtitle ? `§7Text: §f${point.text}§r §7/ §f${point.subtitle}` : "§7No on-screen text"),
        buttons: [
            { text: "Edit timing & text", icon: "textures/ui/timer", run: () => editPoint(player, scene, index, self) },
            {
                text: "Re-record here\n§r§7where you stand and look",
                icon: "textures/ui/refresh",
                run: guarded(player, () => {
                    if (!sameDim(player, scene)) return self();
                    const fresh = pointFromPlayer(player);
                    point.pos = fresh.pos;
                    point.rot = fresh.rot;
                    save();
                    ok(player, `Point #${index + 1} moved to where you are, looking where you look.`);
                    return self();
                }),
            },
            {
                text: "Teleport me there\n§r§8see what the camera sees",
                icon: "textures/items/ender_pearl",
                run: guarded(player, () => {
                    player.teleport(
                        { x: point.pos.x, y: point.pos.y - EYE_HEIGHT, z: point.pos.z },
                        { dimension: world.getDimension(scene.dim), rotation: { ...point.rot } },
                    );
                    ok(player, `You are at point #${index + 1}, looking the way the camera will. Sneak + use the Camera Wand to get back here.`);
                }),
            },
            {
                text: "Insert a point before it\n§r§7where you stand and look",
                icon: "textures/ui/color_plus",
                run: guarded(player, () => {
                    if (!sameDim(player, scene)) return self();
                    scene.points.splice(index, 0, pointFromPlayer(player, index === 0));
                    save();
                    ok(player, `New point #${index + 1} inserted; the old one is #${index + 2} now.`);
                    return self(index);
                }),
            },
            index > 0 && { text: "Move up", icon: "textures/ui/up_arrow", run: guarded(player, () => move(scene, index, -1, self)) },
            index < n - 1 && { text: "Move down", icon: "textures/ui/arrow_down", run: guarded(player, () => move(scene, index, 1, self)) },
            {
                text: "§cDelete this point",
                icon: "textures/ui/trash_default",
                run: guarded(player, () => {
                    scene.points.splice(index, 1);
                    save();
                    ok(player, `Point #${index + 1} deleted.`);
                    return back();
                }),
            },
        ],
        back,
    });
}

function move(scene, index, by, self) {
    const to = index + by;
    const [p] = scene.points.splice(index, 1);
    scene.points.splice(to, 0, p);
    save();
    return self(to);
}

async function editPoint(player, scene, index, back) {
    const point = scene.points[index];
    const res = await modal(player, {
        title: `Point #${index + 1}`,
        fields: [
            {
                key: "travel",
                type: "slider",
                label: index === 0 ? "Glide in from the player's own view (seconds, 0 = start here)" : `Travel time from point #${index} (seconds, 0 = cut instantly)`,
                min: 0,
                max: MAX_TRAVEL,
                step: 0.5,
                value: point.travel,
            },
            { key: "ease", type: "dropdown", label: "Movement style (easing)", options: EASES.map(easeLabel), value: Math.max(0, EASES.indexOf(point.ease)) },
            { key: "hold", type: "slider", label: "Hold here after arriving (seconds)", min: 0, max: MAX_HOLD, step: 0.5, value: point.hold },
            { key: "text", type: "text", label: "On-screen text when the camera arrives (optional)", placeholder: "Welcome!", value: point.text },
            { key: "subtitle", type: "text", label: "Subtitle (optional)", placeholder: "Enjoy your stay", value: point.subtitle },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return;
    point.travel = snap(res.travel, 0.5, 0, MAX_TRAVEL);
    point.ease = EASES[res.ease] ?? point.ease;
    point.hold = snap(res.hold, 0.5, 0, MAX_HOLD);
    point.text = String(res.text ?? "").slice(0, 80);
    point.subtitle = String(res.subtitle ?? "").slice(0, 80);
    save();
    ok(player, `Point #${index + 1}: ${moveText(point, index)}${point.hold > 0 ? `, hold ${point.hold}s` : ""}.`);
    return back();
}

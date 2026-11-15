// cinema/data.js — the cutscene store and everything that describes a cutscene: points, options,
// the readable names the editor shows for eases / colours / sounds, and which cutscene each admin
// is currently recording into with the Camera Wand.
//
//   scene = { id, name, dim, points: [point], options }
//   point = { pos: {x,y,z} (the camera = the recorder's eyes), rot: {x: pitch, y: yaw},
//             travel (s to glide here from the previous point, 0 = cut), ease (EasingType),
//             hold (s to stay after arriving), text, subtitle }
import { EasingType, system } from "@minecraft/server";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { getStat } from "../core/stats.js";
import { clamp } from "../core/util.js";

// The camera preset every shot uses: the vanilla free camera (1.26.51 RP cameras/free.json, a
// stationary camera the script positions and rotates, with easing between positions).
export const FREE_CAMERA = "minecraft:free";
export const EYE_HEIGHT = 1.62; // feet -> eyes for a standing player
export const MAX_TRAVEL = 60;
export const MAX_HOLD = 30;
export const MAX_FADE = 10;
export const DEFAULT_TRAVEL = 3;
export const DEFAULT_EASE = "Linear"; // constant speed, so a multi-point path does not stop at every point

// ---------------------------------------------------------------------------------------------
// Readable choices
// ---------------------------------------------------------------------------------------------

// Preferred order; anything the enum has that is missing here is appended, so the dropdown always
// offers every EasingType value the running game knows.
const EASE_ORDER = [
    "Linear", "InOutSine", "InSine", "OutSine", "InOutQuad", "InQuad", "OutQuad", "InOutCubic", "InCubic",
    "OutCubic", "InOutQuart", "InQuart", "OutQuart", "InOutQuint", "InQuint", "OutQuint", "InOutExpo", "InExpo",
    "OutExpo", "InOutCirc", "InCirc", "OutCirc", "InOutBack", "InBack", "OutBack", "InOutBounce", "InBounce",
    "OutBounce", "InOutElastic", "InElastic", "OutElastic", "Spring",
];
/** @type {string[]} */
const ALL_EASES = Object.values(EasingType).filter((v) => typeof v === "string");
export const EASES = [...EASE_ORDER.filter((e) => ALL_EASES.includes(e)), ...ALL_EASES.filter((e) => !EASE_ORDER.includes(e))];

const STRENGTH = { Sine: "gentle", Quad: "soft", Cubic: "medium", Quart: "strong", Quint: "stronger", Expo: "sharpest", Circ: "sharp" };
const SHAPED = {
    Back: { In: "pulls back first", Out: "overshoots, then settles", InOut: "pulls back and overshoots" },
    Bounce: { In: "bounces at the start", Out: "bounces on arrival", InOut: "bounces at both ends" },
    Elastic: { In: "wobbles at the start", Out: "wobbles on arrival", InOut: "wobbles at both ends" },
};
const WHERE = { In: "slow start", Out: "slow stop", InOut: "slow start and stop" };

// "InOutSine" -> "In-out sine"
export function easeName(id) {
    const m = /^(InOut|In|Out)(\w+)$/.exec(id);
    if (!m) return id;
    return `${m[1] === "InOut" ? "In-out" : m[1]} ${m[2].toLowerCase()}`;
}

export function easeLabel(id) {
    if (id === "Linear") return "Linear - steady speed";
    if (id === "Spring") return "Spring - springs into place";
    const m = /^(InOut|In|Out)(\w+)$/.exec(id);
    if (!m) return id;
    const desc = SHAPED[m[2]]?.[m[1]] ?? `${WHERE[m[1]]} (${STRENGTH[m[2]] ?? m[2].toLowerCase()})`;
    return `${easeName(id)} - ${desc}`;
}

// Camera.fade takes RGB with every component 0..1.
export const COLORS = [
    { id: "black", name: "Black", rgb: { red: 0, green: 0, blue: 0 } },
    { id: "white", name: "White", rgb: { red: 1, green: 1, blue: 1 } },
    { id: "red", name: "Red", rgb: { red: 0.75, green: 0.1, blue: 0.1 } },
    { id: "gold", name: "Gold", rgb: { red: 1, green: 0.75, blue: 0.25 } },
    { id: "sky", name: "Sky blue", rgb: { red: 0.45, green: 0.7, blue: 1 } },
    { id: "purple", name: "Purple", rgb: { red: 0.45, green: 0.2, blue: 0.65 } },
    { id: "green", name: "Green", rgb: { red: 0.2, green: 0.65, blue: 0.3 } },
];
export function colorOf(id) {
    return (COLORS.find((c) => c.id === id) ?? COLORS[0]).rgb;
}

// Every id checked against the 1.26.51 sound_definitions.json (tools/cine_check_sounds.mjs).
export const SOUNDS = [
    { id: "", name: "None" },
    { id: "random.levelup", name: "Level up" },
    { id: "note.pling", name: "Pling" },
    { id: "note.chime", name: "Chime" },
    { id: "block.bell.hit", name: "Bell" },
    { id: "beacon.activate", name: "Beacon" },
    { id: "random.totem", name: "Totem" },
    { id: "raid.horn", name: "Raid horn" },
    { id: "ambient.weather.thunder", name: "Thunder" },
    { id: "mob.enderdragon.growl", name: "Dragon growl" },
    { id: "block.end_portal.spawn", name: "End portal opening" },
    { id: "portal.travel", name: "Portal whoosh" },
];

export const ENDS = [
    { id: "back", name: "Back where they stood" },
    { id: "spawn", name: "At the world spawn" },
    { id: "last", name: "At the last camera point" },
    { id: "stay", name: "Left where they are (no teleport)" },
];

export const JOIN_MODES = [
    { id: "off", name: "Off" },
    { id: "first", name: "First join only (new players)" },
    { id: "every", name: "Every join" },
];

export function dimName(id) {
    return { "minecraft:overworld": "the Overworld", "minecraft:nether": "the Nether", "minecraft:the_end": "the End" }[id] ?? id;
}

// ---------------------------------------------------------------------------------------------
// Store and normalisation (old saves pick up new option keys automatically)
// ---------------------------------------------------------------------------------------------

export function defaultOptions() {
    return {
        look: "recorded", // recorded | focus
        focus: undefined, // {x,y,z} the camera faces in "focus" mode
        fadeStart: { on: true, in: 0.5, hold: 0.5, out: 1, color: "black" },
        fadeBetween: { on: false, in: 0.3, hold: 0.2, out: 0.3, color: "black" },
        fadeEnd: { on: true, in: 1, hold: 0.5, out: 1, color: "black" },
        freeze: true,
        hideHud: true,
        skip: true,
        sound: "",
        end: "back",
    };
}

const store = new Store("cinema", () => ({ nextId: 1, scenes: [], join: { id: 0, mode: "off", delay: 3 } }));
let normalised = false;

function num(v, lo, hi, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, lo, hi) : fallback;
}

function vec(v, keys) {
    if (!v || !keys.every((k) => Number.isFinite(Number(v[k])))) return undefined;
    return Object.fromEntries(keys.map((k) => [k, Number(v[k])]));
}

function normFade(f, def) {
    return {
        on: typeof f?.on === "boolean" ? f.on : def.on,
        in: num(f?.in, 0, MAX_FADE, def.in),
        hold: num(f?.hold, 0, MAX_FADE, def.hold),
        out: num(f?.out, 0, MAX_FADE, def.out),
        color: COLORS.some((c) => c.id === f?.color) ? f.color : def.color,
    };
}

export function normPoint(p) {
    return {
        pos: vec(p?.pos, ["x", "y", "z"]) ?? { x: 0, y: 0, z: 0 },
        rot: vec(p?.rot, ["x", "y"]) ?? { x: 0, y: 0 },
        travel: num(p?.travel, 0, MAX_TRAVEL, DEFAULT_TRAVEL),
        ease: EASES.includes(p?.ease) ? p.ease : DEFAULT_EASE,
        hold: num(p?.hold, 0, MAX_HOLD, 0),
        text: typeof p?.text === "string" ? p.text : "",
        subtitle: typeof p?.subtitle === "string" ? p.subtitle : "",
    };
}

function normScene(s) {
    const def = defaultOptions();
    const o = s.options ?? {};
    s.points = Array.isArray(s.points) ? s.points.map(normPoint) : [];
    s.options = {
        look: o.look === "focus" ? "focus" : "recorded",
        focus: vec(o.focus, ["x", "y", "z"]),
        fadeStart: normFade(o.fadeStart, def.fadeStart),
        fadeBetween: normFade(o.fadeBetween, def.fadeBetween),
        fadeEnd: normFade(o.fadeEnd, def.fadeEnd),
        freeze: typeof o.freeze === "boolean" ? o.freeze : def.freeze,
        hideHud: typeof o.hideHud === "boolean" ? o.hideHud : def.hideHud,
        skip: typeof o.skip === "boolean" ? o.skip : def.skip,
        sound: SOUNDS.some((x) => x.id === o.sound) ? o.sound : def.sound,
        end: ENDS.some((x) => x.id === o.end) ? o.end : def.end,
    };
    return s;
}

function data() {
    const d = store.data;
    if (!normalised) {
        normalised = true;
        if (!Array.isArray(d.scenes)) d.scenes = [];
        d.scenes = d.scenes.filter((s) => s && Number.isFinite(s.id)).map(normScene);
        d.nextId = Math.max(Number(d.nextId) || 1, ...d.scenes.map((s) => s.id + 1));
        d.join = { id: Number(d.join?.id) || 0, mode: JOIN_MODES.some((m) => m.id === d.join?.mode) ? d.join.mode : "off", delay: num(d.join?.delay, 0, 20, 3) };
    }
    return d;
}

export function save() {
    store.save();
}

export function listScenes() {
    return data().scenes;
}

export function getScene(id) {
    return data().scenes.find((s) => s.id === id);
}

function plain(text) {
    return String(text ?? "").replace(/§./g, "").trim().toLowerCase();
}

// By name (colour codes and case ignored), or by number ("3" / "#3").
export function findScene(text) {
    const want = plain(text);
    const byName = data().scenes.find((s) => plain(s.name) === want);
    if (byName) return byName;
    const id = Number(want.replace(/^#/, ""));
    return Number.isInteger(id) ? getScene(id) : undefined;
}

// A name that can also be typed in /cutscene play "<name>": one line, no quotes, 32 characters.
export function cleanName(text) {
    const name = String(text ?? "").replace(/["\n\r]/g, "").trim().slice(0, 32);
    return name || undefined;
}

export function uniqueName(name, exceptId) {
    const taken = (n) => data().scenes.some((s) => s.id !== exceptId && plain(s.name) === plain(n));
    if (!taken(name)) return name;
    for (let i = 2; ; i++) if (!taken(`${name} ${i}`)) return `${name} ${i}`;
}

export function nextSceneName() {
    return uniqueName(`Cutscene ${data().scenes.length + 1}`);
}

export function createScene(name, dimId) {
    const d = data();
    const scene = normScene({ id: d.nextId++, name: uniqueName(cleanName(name) ?? nextSceneName()), dim: dimId, points: [] });
    d.scenes.push(scene);
    save();
    return scene;
}

export function duplicateScene(scene) {
    const d = data();
    const copy = normScene(JSON.parse(JSON.stringify(scene)));
    copy.id = d.nextId++;
    copy.name = uniqueName(cleanName(`${scene.name} copy`) ?? "Copy");
    d.scenes.push(copy);
    save();
    return copy;
}

// Returns true when it was the join cutscene (which is then switched off).
export function deleteScene(scene) {
    const d = data();
    d.scenes = d.scenes.filter((s) => s.id !== scene.id);
    const wasJoin = d.join.id === scene.id;
    if (wasJoin) d.join = { ...d.join, id: 0, mode: "off" };
    save();
    return wasJoin;
}

export function joinConfig() {
    return data().join;
}

export function setJoinConfig({ id, mode, delay }) {
    const d = data();
    d.join = { id: Number(id) || 0, mode: id ? mode : "off", delay: num(delay, 0, 20, 3) };
    save();
}

// The join cutscene that is switched on, or undefined: { scene, mode, delay }.
export function activeJoin() {
    const j = data().join;
    const scene = j.mode === "off" ? undefined : getScene(j.id);
    return scene ? { scene, mode: j.mode, delay: j.delay } : undefined;
}

// Make `scene` the join cutscene for new players only (first join only), keeping the delay.
// Returns the OTHER cutscene it replaced, if one was switched on.
export function setFirstJoinScene(scene) {
    const before = activeJoin();
    setJoinConfig({ id: scene.id, mode: "first", delay: data().join.delay });
    return before && before.scene.id !== scene.id ? before.scene : undefined;
}

// Switch the join cutscene off if it is `scene` (the delay is kept for next time).
export function clearJoinScene(scene) {
    const j = data().join;
    if (j.id !== scene.id || j.mode === "off") return false;
    setJoinConfig({ id: 0, mode: "off", delay: j.delay });
    return true;
}

// "First join only" = ONE showing per new player. The mark lives on the player ("sg:cine.first"),
// so relogs and restarts cannot reset it and it does not wait for the join counter's periodic save:
//   (none)          never marked: owed only while this is their first join
//   { tries: n }    owed: marked on their first join; n showings started and were cut short by
//                   the player leaving (they get it again on their next join)
//   { done: true }  shown - finished, skipped, stopped, or it could not play: never again
const FIRST = "cine.first";
const FIRST_TRIES = 3; // a showing that is cut short every time (a game that crashes on it) gives up

export function firstJoinOwed(player) {
    const st = getPlayerData(player, FIRST, undefined);
    if (st && typeof st === "object") return !st.done;
    return getStat(player, "joins") <= 1;
}

// A new player joined while "first join only" is set: owed from now on, even if they leave before
// the delay is over. Returning players are never marked.
export function markFirstJoin(player) {
    if (getPlayerData(player, FIRST, undefined) === undefined && getStat(player, "joins") <= 1) setPlayerData(player, FIRST, { tries: 0 });
}

// Just before a first-join showing starts.
export function countFirstJoinTry(player) {
    const tries = (Number(getPlayerData(player, FIRST, undefined)?.tries) || 0) + 1;
    setPlayerData(player, FIRST, tries >= FIRST_TRIES ? { done: true } : { tries });
}

// The showing is over (any way but the player leaving), or it cannot play at all.
export function firstJoinDone(player) {
    const st = getPlayerData(player, FIRST, undefined);
    if (st && !st.done) setPlayerData(player, FIRST, { done: true });
}

/** /reset (cinema/reset.js): owed the first-join showing again, whatever their join count says. */
export function owedFirstJoinAgain(player) {
    setPlayerData(player, FIRST, { tries: 0 });
}

// Seconds from start to finish, fades included.
export function sceneDuration(scene) {
    const o = scene.options;
    let t = o.fadeStart.on ? o.fadeStart.in : 0;
    scene.points.forEach((p, i) => {
        if (i > 0 && o.fadeBetween.on) t += o.fadeBetween.in;
        t += p.travel + p.hold;
    });
    if (o.fadeEnd.on) t += o.fadeEnd.in;
    return Math.round(t * 10) / 10;
}

// ---------------------------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------------------------

const round = (n, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

// A point exactly where this player's eyes are, looking where they look.
export function pointFromPlayer(player, first = false) {
    const head = player.getHeadLocation();
    const rot = player.getRotation();
    return normPoint({
        pos: { x: round(head.x), y: round(head.y), z: round(head.z) },
        rot: { x: round(rot.x, 1), y: round(rot.y, 1) },
        travel: first ? 0 : DEFAULT_TRAVEL,
        ease: DEFAULT_EASE,
        hold: 0,
    });
}

export function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// Unit vector for a {x: pitch, y: yaw} rotation (yaw 0 = south/+z, pitch > 0 = looking down).
export function lookVector(rot) {
    const yaw = (rot.y * Math.PI) / 180;
    const pitch = (rot.x * Math.PI) / 180;
    return { x: -Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
}

// The rotation that looks from `from` at `to`.
export function rotationTowards(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    return { x: round((-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI, 1), y: round((Math.atan2(-dx, dz) * 180) / Math.PI, 1) };
}

// Centre of the block this player is looking at (up to 128 blocks away), or undefined.
export function focusFromView(player) {
    let hit;
    try {
        hit = player.getBlockFromViewDirection({ maxDistance: 128 });
    } catch {
        return undefined; // nothing loaded in that direction reads the same as nothing there
    }
    const b = hit?.block?.location;
    return b ? { x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 } : undefined;
}

// ---------------------------------------------------------------------------------------------
// Per-admin editing state
// ---------------------------------------------------------------------------------------------

const current = new Map(); // player.id -> scene id (mirrors the player property, read once)
const armed = new Map(); // player.id -> { sceneId, until }: the next wand use sets that scene's focus

export function currentScene(player) {
    let id = current.get(player.id);
    if (id === undefined) {
        id = Number(getPlayerData(player, "cine.edit", 0)) || 0;
        current.set(player.id, id);
    }
    return id ? getScene(id) : undefined;
}

export function setCurrentScene(player, scene) {
    const id = scene?.id ?? 0;
    if (current.get(player.id) === id) return;
    current.set(player.id, id);
    setPlayerData(player, "cine.edit", id);
}

export function armFocus(player, scene) {
    armed.set(player.id, { sceneId: scene.id, until: system.currentTick + 1200 });
}

// The scene whose focus the next wand use should set, if the admin armed one in the last minute.
export function takeArmed(player) {
    const a = armed.get(player.id);
    armed.delete(player.id);
    return a && a.until >= system.currentTick ? getScene(a.sceneId) : undefined;
}

export function forgetPlayer(playerId) {
    current.delete(playerId);
    armed.delete(playerId);
}

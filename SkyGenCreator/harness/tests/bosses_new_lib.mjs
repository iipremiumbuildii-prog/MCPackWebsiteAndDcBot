// Static pack readers for scenario.bosses_new.test.mjs: the BP/RP JSON of SkyGen's own bosses and every
// id their files point at (geometry, textures, animations, controllers, render controllers, atlas,
// lang, recipes). Pure file reading - no mock, no world.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const loose = (t) => JSON.parse(t.replace(/^﻿/, "").replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));
export const plain = (s) => String(s ?? "").replace(/§./g, "");

export function walk(rel) {
    const dir = pathJoin(ROOT, rel);
    return (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((e) =>
        e.isDirectory() ? walk(`${rel}/${e.name}`) : e.name.endsWith(".json") ? [`${rel}/${e.name}`] : [],
    );
}
export const readJson = (rel) => loose(readFileSync(pathJoin(ROOT, rel), "utf8"));

/** identifier -> { file, text, json, def } for `root` ("minecraft:entity", ...) under `rel`. */
export function defs(rel, root) {
    const out = new Map();
    for (const f of walk(rel)) {
        const text = readFileSync(pathJoin(ROOT, f), "utf8");
        let json;
        try {
            json = loose(text);
        } catch {
            continue; // guard.mjs reports malformed JSON
        }
        const def = json[root];
        if (def?.description?.identifier) out.set(def.description.identifier, { file: f, text, json, def });
    }
    return out;
}

/** Every key of `section` in the JSON files under `rel` (animations, animation_controllers, render_controllers). */
export function keysOf(rel, section) {
    const out = new Map();
    for (const f of walk(rel)) for (const [k, v] of Object.entries(readJson(f)[section] ?? {})) out.set(k, v);
    return out;
}

/** geometry id -> { bones: Set, locators: Set } for every RP model. */
export function geometries() {
    const out = new Map();
    for (const f of walk("RP/models")) {
        for (const g of readJson(f)["minecraft:geometry"] ?? []) {
            const bones = new Set();
            const locators = new Set();
            for (const b of g.bones ?? []) {
                bones.add(b.name);
                for (const l of Object.keys(b.locators ?? {})) locators.add(l);
            }
            out.set(g.description?.identifier, { bones, locators });
        }
    }
    return out;
}

export const textureExists = (p) => [".png", ".tga"].some((ext) => existsSync(pathJoin(ROOT, "RP", p + ext)));

export function lang() {
    const lines = readFileSync(pathJoin(ROOT, "RP/texts/en_US.lang"), "utf8").split(/\r?\n/);
    return new Map(lines.map((l) => /^([^#=\s][^=]*)=([^\t]*)/.exec(l)).filter(Boolean).map((m) => [m[1].trim(), m[2].trim()]));
}

/** "1.26.50" <= "1.26.51"? */
export function versionAtMost(v, max) {
    const a = String(v).split(".").map(Number);
    const b = String(max).split(".").map(Number);
    for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
    return true;
}

/** Recipe result item id -> the recipe JSON, over BP/recipes. */
export function recipesByResult() {
    const out = new Map();
    for (const f of walk("BP/recipes")) {
        const j = readJson(f);
        const r = j["minecraft:recipe_shaped"] ?? j["minecraft:recipe_shapeless"];
        const res = r?.result;
        const id = typeof res === "string" ? res : res?.item;
        if (id) out.set(id, { file: f, recipe: r });
    }
    return out;
}

/** Short names an animation's timelines use: { bones, particles: [effect, locator][], sounds } */
export function animUses(anim) {
    const particles = [];
    const sounds = [];
    for (const list of Object.values(anim.particle_effects ?? {})) for (const e of [list].flat()) particles.push([e.effect, e.locator]);
    for (const list of Object.values(anim.sound_effects ?? {})) for (const e of [list].flat()) sounds.push(e.effect);
    return { bones: Object.keys(anim.bones ?? {}), particles, sounds };
}

/** The animation short names a controller's states play, and the effects the states fire. */
export function controllerUses(ctrl) {
    const names = [];
    const particles = [];
    const sounds = [];
    for (const st of Object.values(ctrl.states ?? {})) {
        for (const a of st.animations ?? []) names.push(typeof a === "string" ? a : Object.keys(a)[0]);
        for (const e of st.particle_effects ?? []) particles.push([e.effect, e.locator]);
        for (const e of st.sound_effects ?? []) sounds.push(e.effect);
    }
    return { names, particles, sounds };
}

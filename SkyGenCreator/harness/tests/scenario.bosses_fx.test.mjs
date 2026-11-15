// Bosses FX (RP/particles/bosses, written by scratchpad/bosses/port_fx.mjs): static checks on the
// ported particle files. (1) No particle file in the RP re-declares a vanilla minecraft:* id - the
// add-on shipped a minecraft:knockback_roar_particle override with 0 particles, which blanked the
// class fx that use it (Rootgrasp, Thunderclap, tempest relic). (2) tnt:morte_2 (Ender Warlord
// death) keeps the author's fixed width of 5: a width that grows like its height (1 + 44*age) turns
// each of its 50 additive particles into a ~45-block square that washes the screen. (3) Every
// particle id the class scripts name that is not vanilla is defined by an RP particle file. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.bosses_fx.test.mjs
// NOT covered: how the particles look in game.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }) : []).flatMap((e) =>
    e.isDirectory() ? walk(pathJoin(d, e.name)) : [pathJoin(d, e.name)]);
const loose = (t) => JSON.parse(t.replace(/^﻿/, "").replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));

const particles = new Map(); // identifier -> { file, json }
for (const f of walk(pathJoin(ROOT, "RP", "particles")).filter((x) => x.endsWith(".json"))) {
    const json = loose(readFileSync(f, "utf8"));
    const id = json.particle_effect?.description?.identifier;
    if (id) particles.set(id, { file: f, json });
}

test("the RP overrides no vanilla particle", () => {
    const vanilla = [...particles].filter(([id]) => id.startsWith("minecraft:")).map(([id, v]) => `${id} (${v.file})`);
    assert.deepEqual(vanilla, []);
});

test("the boss particles are ported (sanity)", () => {
    assert.ok([...particles.keys()].filter((id) => id.startsWith("tnt:")).length >= 40);
    assert.ok(particles.has("tnt:morte_2"));
});

test("tnt:morte_2 has the author's fixed width, not a growing one", () => {
    const size = particles.get("tnt:morte_2").json.particle_effect.components["minecraft:particle_appearance_billboard"].size;
    assert.equal(size[0], 5);
});

test("every non-vanilla particle the class scripts name exists", () => {
    const missing = [];
    for (const f of walk(pathJoin(ROOT, "BP", "scripts", "classes")).filter((x) => x.endsWith(".js"))) {
        for (const m of readFileSync(f, "utf8").matchAll(/"([a-z0-9_]+:[a-z0-9_]+_particle|tnt:[a-z0-9_]+)"/g)) {
            if (!m[1].startsWith("minecraft:") && !particles.has(m[1])) missing.push(`${m[1]} in ${f}`);
        }
    }
    assert.deepEqual(missing, []);
});

run();

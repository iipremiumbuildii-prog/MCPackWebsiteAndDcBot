// Every texture path the scripts use (menu icons mostly) must exist - in the game itself or in our RP.
// A path that exists nowhere shows the magenta/black "missing texture" square in game; 13 did before
// this test existed (renamed or removed in recent game versions). The game's list is
// harness/data/vanilla_textures.txt, read out of the installed game's .brarchive bundles by
// scratchpad icon_fix.mjs - regenerate it after a game update. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.icons.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const game = new Set(readFileSync(join(ROOT, "harness/data/vanilla_textures.txt"), "utf8").split(/\r?\n/).filter(Boolean));

function files(dir, ext, out = []) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) files(p, ext, out);
        else if (name.endsWith(ext)) out.push(p);
    }
    return out;
}
const ours = (path) => [".png", ".tga"].some((ext) => existsSync(join(ROOT, "RP", path + ext)));

// Icons that exist but draw as an empty white box in a form button (seen in game).
const LOOKS_BROKEN = ["textures/ui/friend_glyph"];

test("every texture path in BP/scripts exists in the game or in our RP", () => {
    const missing = [];
    for (const f of files(join(ROOT, "BP/scripts"), ".js")) {
        const src = readFileSync(f, "utf8");
        for (const m of src.matchAll(/["'`](textures\/[A-Za-z0-9_\/.-]+)["'`]/g)) {
            const path = m[1].replace(/\.(png|tga)$/i, "");
            if (!game.has(path) && !ours(path)) missing.push(`${path}  (${f.slice(ROOT.length).replaceAll("\\", "/")})`);
        }
    }
    assert.deepEqual(missing, [], "these show the missing-texture square in game - use a texture that exists");
});

test("no icon that is known to draw as an empty box", () => {
    const used = [];
    for (const f of files(join(ROOT, "BP/scripts"), ".js")) {
        const src = readFileSync(f, "utf8");
        for (const bad of LOOKS_BROKEN) if (src.includes(`"${bad}"`)) used.push(`${bad} in ${f.slice(ROOT.length).replaceAll("\\", "/")}`);
    }
    assert.deepEqual(used, []);
});

test("the game's texture list is real (sanity)", () => {
    for (const p of ["textures/items/emerald", "textures/blocks/chest_front", "textures/items/name_tag"]) assert.ok(game.has(p), p);
    assert.ok(game.size > 5000, `${game.size} paths`);
});

await run();

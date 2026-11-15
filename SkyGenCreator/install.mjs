// Copies the packs into the live development folders in one pass and builds a shareable .mcaddon.
// Usage: node install.mjs [--addon-only] [--source]
// By default what gets installed is dist/ - the size-optimised build. It is rebuilt from BP/ + RP/
// (tools/build_dist.mjs) and verified (tools/verify_dist.mjs --require-fresh) first; if either
// step fails NOTHING is installed. --source installs BP/ and RP/ unminified (debugging only).
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildMcaddon } from "./tools/build/pack_opt.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const MOJANG = "C:/Users/Jordan/AppData/Roaming/Minecraft Bedrock/Users/Shared/games/com.mojang";
const FROM_SOURCE = process.argv.includes("--source");
const PACKS = FROM_SOURCE ? ROOT : join(ROOT, "dist");

if (!FROM_SOURCE) {
    if (!existsSync(join(ROOT, "tools", "build", "node_modules", "terser"))) {
        console.error("install aborted: build tools missing - run once:  cd tools/build && npm ci");
        process.exit(1);
    }
    for (const step of [["tools/build_dist.mjs"], ["tools/verify_dist.mjs", "--require-fresh"]]) {
        const r = spawnSync(process.execPath, step, { cwd: ROOT, stdio: "inherit" });
        if (r.status !== 0) {
            console.error(`install aborted: node ${step.join(" ")} exited ${r.status ?? r.signal} - nothing was installed`);
            process.exit(1);
        }
    }
}

const TARGETS = [
    [join(PACKS, "BP"), join(MOJANG, "development_behavior_packs", "SkyGenCreator_BP")],
    [join(PACKS, "RP"), join(MOJANG, "development_resource_packs", "SkyGenCreator_RP")],
];

function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else out.push(p);
    }
    return out;
}

function buildAddon() {
    // Maximum compression (tools/build/pack_opt.mjs): per entry the smallest of several zlib settings
    // and 7-Zip's 15-pass deflate (when 7-Zip is installed; zlib only otherwise), stored when deflate
    // does not shrink it. Same folder names and zip format as before; every entry is read back and
    // compared with its file before anything is written.
    const out = join(ROOT, "SkyGenCreator.mcaddon");
    const { stats } = buildMcaddon(PACKS, { out });
    console.log(`built ${out} (${stats.entries} files, ${(stats.bytes / 1024).toFixed(1)} KB; ${stats.note})`);
    return out;
}

if (!process.argv.includes("--addon-only")) {
    const added = [];
    for (const [src, dst] of TARGETS) {
        if (!existsSync(join(src, "manifest.json"))) throw new Error(`no manifest in ${src}`);
        const before = new Set(existsSync(dst) ? walk(dst).map((f) => relative(dst, f)) : []);
        rmSync(dst, { recursive: true, force: true });
        mkdirSync(dirname(dst), { recursive: true });
        cpSync(src, dst, { recursive: true });
        console.log(`installed ${dst} (${walk(dst).length} files)`);
        // A running game only knows the resource pack files that existed when it started: a new
        // texture shows as the brown "missing_tile" cube until Minecraft is closed and reopened.
        if (dst.includes("resource_packs") && before.size) added.push(...walk(dst).map((f) => relative(dst, f)).filter((f) => !before.has(f)));
    }
    if (added.length) {
        console.log(`\n!!! ${added.length} NEW resource pack file(s), e.g. ${added.slice(0, 3).join(", ")}`);
        console.log("!!! Minecraft must be CLOSED COMPLETELY and reopened to see them - rejoining the world is not enough.\n");
    }
}
buildAddon();

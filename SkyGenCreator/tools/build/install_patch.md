# install.mjs: install from dist/ (prepared, NOT applied)

After this patch, `node install.mjs` does:

1. `node tools/build_dist.mjs` - rebuilds `dist/BP` + `dist/RP` from `BP/` + `RP/` (source untouched).
2. `node tools/verify_dist.mjs --require-fresh` - all checks (a)-(f), including the whole harness
   run against the unminified snapshot and the minified dist side by side. `--require-fresh` also
   fails if any BP/RP file changed after the build read it (another tool mid-edit): just re-run.
3. Only if both exit 0: copies `dist/BP` and `dist/RP` to the development pack folders and builds
   `SkyGenCreator.mcaddon` from `dist/`. If either step fails, nothing is copied and nothing is zipped.

Flags: `--addon-only` works as before (still builds + verifies, zips dist/). New `--source` installs
BP/ and RP/ unminified, no build (for debugging with readable scripts; not for players).

One-time prerequisite on a fresh checkout: `cd tools/build && npm ci` (terser, acorn, acorn-walk,
jsonc-parser; exact versions pinned in tools/build/package-lock.json). The patch checks for it.

Takes about 10 s (build) + about 60 s (verify, mostly the three harness runs).

## The patch (unified diff against the current install.mjs)

```diff
--- a/install.mjs
+++ b/install.mjs
@@ -1,5 +1,9 @@
-// Copies the staged packs into the live development folders in one pass and builds a shareable
-// .mcaddon. Usage: node install.mjs [--addon-only]
+// Copies the packs into the live development folders in one pass and builds a shareable .mcaddon.
+// Usage: node install.mjs [--addon-only] [--source]
+// By default what gets installed is dist/ - the size-optimised build. It is rebuilt from BP/ + RP/
+// (tools/build_dist.mjs) and verified (tools/verify_dist.mjs --require-fresh) first; if either
+// step fails NOTHING is installed. --source installs BP/ and RP/ unminified (debugging only).
+import { spawnSync } from "node:child_process";
 import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
 import { dirname, join, relative } from "node:path";
 import { fileURLToPath } from "node:url";
@@ -7,9 +11,26 @@
 
 const ROOT = dirname(fileURLToPath(import.meta.url));
 const MOJANG = "C:/Users/Jordan/AppData/Roaming/Minecraft Bedrock/Users/Shared/games/com.mojang";
+const FROM_SOURCE = process.argv.includes("--source");
+const PACKS = FROM_SOURCE ? ROOT : join(ROOT, "dist");
+
+if (!FROM_SOURCE) {
+    if (!existsSync(join(ROOT, "tools", "build", "node_modules", "terser"))) {
+        console.error("install aborted: build tools missing - run once:  cd tools/build && npm ci");
+        process.exit(1);
+    }
+    for (const step of [["tools/build_dist.mjs"], ["tools/verify_dist.mjs", "--require-fresh"]]) {
+        const r = spawnSync(process.execPath, step, { cwd: ROOT, stdio: "inherit" });
+        if (r.status !== 0) {
+            console.error(`install aborted: node ${step.join(" ")} exited ${r.status ?? r.signal} - nothing was installed`);
+            process.exit(1);
+        }
+    }
+}
+
 const TARGETS = [
-    [join(ROOT, "BP"), join(MOJANG, "development_behavior_packs", "SkyGenCreator_BP")],
-    [join(ROOT, "RP"), join(MOJANG, "development_resource_packs", "SkyGenCreator_RP")],
+    [join(PACKS, "BP"), join(MOJANG, "development_behavior_packs", "SkyGenCreator_BP")],
+    [join(PACKS, "RP"), join(MOJANG, "development_resource_packs", "SkyGenCreator_RP")],
 ];
 
 function walk(dir, out = []) {
@@ -69,7 +90,7 @@
 
 function buildAddon() {
     const entries = [];
-    for (const [src, folder] of [[join(ROOT, "BP"), "SkyGenCreator_BP"], [join(ROOT, "RP"), "SkyGenCreator_RP"]]) {
+    for (const [src, folder] of [[join(PACKS, "BP"), "SkyGenCreator_BP"], [join(PACKS, "RP"), "SkyGenCreator_RP"]]) {
         for (const file of walk(src)) {
             entries.push({ name: `${folder}/${relative(src, file).replaceAll("\\", "/")}`, data: readFileSync(file) });
         }
```

(The patched file was syntax-checked with `node --check`. The existing `manifest.json` guard in
the copy loop still applies, now to `dist/BP` / `dist/RP`.)

## Why the minified scripts are safe to ship - what was checked

- **Names at runtime.** Every `.name` read in BP/scripts (about 110 distinct receivers) was
  listed and checked: all are data objects (players, defs, teams, hills...), none is a function or
  class. There is no `constructor.name`, `Function#toString`, `eval`, `new Function`, `arguments.callee`
  or stack-text parsing in the pack (the `e.stack` uses are ItemStack fields or log output). So
  locals and non-exported top-level names are renamed; exported names never are (checked per file).
- **Module semantics.** Per file, verify compares the exported names, the import specifiers
  (static and literal dynamic `import()`) and the static import order against the source.
- **Engine syntax.** verify fails if the minified output uses any syntax construct that the source
  does not already use somewhere - the source is what already runs on the game's QuickJS.
- **Behaviour.** boot_smoke.mjs and every harness test run on the snapshot and on dist; the exit
  status, every ok/not ok line and everything else printed must match (timings and stack frames
  are normalized; a line that also differs between two runs of the SAME code is ignored and
  reported - today only scenario.floating's wall-clock-driven "name-tag writes" count).
- **The comparison can fail.** Mutation check: `commas()` in dist/BP/scripts/core/util.js was
  hand-edited to use "." instead of ","; every test still passed, but verify reported MISMATCH on
  boot_smoke ("Island (classic): 1,107 blocks" vs "1.107"). That is why the whole output is
  compared, not just the verdicts.

## Debugging an installed (minified) pack

- Content-log positions point into minified files. `node tools/build/unmap.mjs gens/mine.js 12 [col]`
  maps them back using `dist_meta/maps` from the last build (only correct for the build that is
  installed). Scripts are emitted with one statement group per line (`semicolons:false`, same
  byte count) so a line number alone already narrows it down.
- Suspect the optimiser? `node tools/build_dist.mjs --js-strip` (comments/whitespace only, no
  compress/renaming; the BP zip is about 5% bigger) or `node install.mjs --source` (unminified).

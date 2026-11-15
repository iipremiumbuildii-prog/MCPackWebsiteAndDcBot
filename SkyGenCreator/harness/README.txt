SkyGen Creator - offline test harness
======================================

WHY THIS EXISTS
The game cannot be launched from this machine. This harness plus `sh ../check/check.sh` (the real
@minecraft/server 2.1.0 typings) is the only safety net before the pack ships. A feature that
silently does nothing in game is the worst outcome - see "the mock is honest", below.

RUNNING THINGS
  Static ship-guard (syntax, imports/exports, JSON/manifest sanity, dead API names, sg: ids):
    node harness/guard.mjs

  Every test file:
    node harness/runall.mjs

  One or a few test files (name without .test.mjs):
    node harness/runall.mjs core boot
    node harness/runall.mjs scenario.we

  A single file directly (same invocation runall.mjs uses under the hood):
    node --import ./harness/register.mjs harness/tests/core.test.mjs
  (run from ROOT - the harness folder itself, i.e. the skygen/ directory - not from harness/tests/)

Every test file is its own Node process, so module-level state (players, tick counter, registered
commands, dynamic properties) never leaks between files.

WHAT THE MOCK ENFORCES (harness/mock/server.js, harness/mock/server-ui.js)
  - Every event name, enum value and the exact NO-READONLY / EARLY-OK member lists come from
    parsing ../typings/api-server-2.1.0.d.ts and api-ui-2.0.0.d.ts at mock start-up (see
    harness/mock/typings.mjs). Nothing here is hand-typed from memory - an unknown event name
    (world.afterEvents.itemUseOn, etc.) is `undefined`, exactly like the real API, instead of a
    working subscribe() that silently never fires.
  - Phase enforcement: early (module top level + the startup event) throws on anything not
    /*EARLY-OK*/; readonly (inside a before-event or a custom command's registered callback) throws
    on anything /*NO-READONLY*/. Both are driven by the same parsed data.
  - Valid block/item/enchantment ids come from the real @minecraft/vanilla-data package already in
    ../check/node_modules (version-matched to game 1.26.51), plus whatever BP/items and
    BP/entities define - so "sg:wand" only resolves once the data builder has actually shipped it.
  - Dimensions are a sparse block map, air by default, blocks at y -64..319. heightRange is
    { min: -64, max: 320 } exactly as the engine reports it: max is EXCLUSIVE (an older mock said
    319, so `max - 1` found 318 here and 319 in game). A chunk a test marks unloaded
    (__harness.markUnloaded) makes getBlock() return undefined; outside the height range getBlock,
    setBlock* and fillBlocks throw.
  - WORLD BOUNDS for structures, as in game: createFromWorld() and place() with even one block
    outside -64..319 throw InvalidArgumentError with the engine's text ("Invalid value passed to
    argument [2]. Invalid structure bounds. Block volume contains blocks that are outside of the
    world bounds.") and place nothing - the plot save that failed for the owner at y -66.
    containsBlock tolerates such a volume (the game did too). scenario.plotbounds covers plots at
    the extremes of the world's height.
  - Form text (see tests/formtext_lib.mjs): after every test, lib.mjs run() fails the test if a form
    showed a button line over 24 visible characters or a colour the dark forms cannot show
    (§0 §8 §1 §4 §5 - core/ui.js swaps them). scenario.formtext also scans every fixed button,
    title and label in BP/scripts. Areas listed in ELSEWHERE there are only reported. A test that
    deliberately uses a very long name declares it with __uiHarness.expectLong(part).
  - Forms: __uiHarness.respond()/pick() queue answers; a form shown with nothing queued FAILS the
    test rather than silently auto-cancelling (that exact bug shipped dead code in a previous
    add-on - see the SPEC). 2.0.0's option-object signatures are enforced (a bare string third
    argument to textField/slider/dropdown/toggle throws, matching the real 1.x-vs-2.0.0 break).
  - Structures carry their saveMode: getWorldStructureIds() lists only World-mode ones (Memory
    ones are invisible to it, as in the real game), Structure.saveAs() registers the copy under
    its new id, createFromWorld() REFUSES a box that reaches into an unloaded chunk, and
    includeEntities captures/replaces non-player entities (their positions only - no rotation,
    no inventory, and rotation/mirror are not applied to them on place).
  - Entity queries support EntityQueryOptions.volume (the box from `location` spanning `volume`).
  - Dimension.spawnEntity refuses (EntitySpawnError) a type whose definition is "is_summonable":
    false - vanilla's flags in harness/data/vanilla_entities.json (built from the game's own vanilla
    behavior packs by scratchpad/investigate/gen_vanilla_entities.mjs), a BP/entities file with the
    same identifier replacing vanilla's. Spawned projectiles get a minecraft:projectile component
    (owner, shoot() recorded in __shots) and wolves a minecraft:tameable one. The permissive mock
    once shipped an ability whose small fireballs the real game refused every time.
    (__harness.spawnEntity stays permissive: it stands for entities the world already has.)
  - __harness.reloadScripts() simulates a script-engine restart: timers, jobs and every event
    subscription are dropped and the phase goes back to "early", while the world (dynamic
    properties, structures, blocks, entities, players) is untouched. Import the pack again with
    "?sgreload=<n>" (harness/loader.mjs propagates that query down every relative import) to get a
    fresh module graph over the same world. scenario.plots.test.mjs does this.
  - Commands: harness.runCommand(player, "set stone") tokenizes like chat (quotes, ~ locations,
    @s/@a/name selectors, enum membership) and enforces the ENGINE's own permissionLevel gate
    (see "real defects" below) before invoking the actual registered callback.

WHAT THE MOCK DOES **NOT** MODEL (by design, to stay in budget - re-check by hand or extend before
trusting these areas blindly):
  - No redstone, no fluid physics, no mob AI, no vanilla command execution
    (dimension.runCommand/entity.runCommand are stubs that do nothing).
  - fillBlocks/BlockVolume iteration is a plain in-memory loop, not chunk-accurate performance.
  - Container "minecraft:inventory" component only exists on blocks whose typeId ends in
    chest/barrel/hopper/shulker_box - not a full block-component data model.
  - Entities other than players are minimal (location/tags/dynamic properties only); no AI, no
    physics, no real component data beyond what a couple of modules needed (equippable, inventory,
    the `minecraft:item` component on dropped-item entities).
  - System.runJob steps a generator up to 2000 times per mock tick, which is a budget, not a
    faithful timing model of the real per-tick job scheduler.
  - Item data scripts cannot read (a shulker box's contents, an armour trim) is one opaque field a
    test sets by hand (stack._hidden): copies keep it and only isStackableWith compares it. Events
    the game raises by itself (playerInventoryItemChange, entityRemove, entitySpawn) are fired by
    the test, never by the mock.

TEST FILES
  mock.selftest.test.mjs   - the mock keeps its own promises (see above list).
  core.test.mjs            - unit tests for BP/scripts/core/* in isolation.
  boot.test.mjs            - imports the real main.js, fires startup/worldLoad, 600 ticks.
  scenario.*.test.mjs      - one per feature module; each SKIPs cleanly (and says so) if that
                             module has no index.js yet. Each file's header comment lists what it
                             does NOT cover (things time-boxed out of this pass).

GAPS (not covered by any test right now - be blunt, per the brief)
  - gens: dropper drops + cap, upgrade charges money, egg pick-up, persistence across a simulated
    restart (fresh mock process over a saved dynamic-property dump).
  - eco: sell wand on a chest, shop buy with a full inventory (overflow drop), shop admin UI.
  - world: explosion filtering by region flag, hologram spawn/respawn + leaderboard text refresh.
  - hud: sidebar mode switching/rotation.
  - menus: only one level of buttons is walked breadth-first per screen (with nested submenus
    answered by a generic "cancel" safety net so they don't register as unanswered) - not a full
    recursive walk of every screen in the pack. scenario.menus.test.mjs's discover()/pick() pattern
    is reusable to extend this to real recursion later.

A NOTE ON guard.mjs's "typescript parser"
  ROOT/check/node_modules/typescript is actually TypeScript 7 (the native/Go rewrite) - its npm
  package no longer exposes the classic ts.createSourceFile()/Program API the brief assumed, only a
  low-level scanner/AST layer and an IPC client to a native binary. Reimplementing an import/export
  checker on that API was out of scope for this harness's budget, so guard.mjs uses a regex/text
  scan instead (still catches "this file/export does not exist", not deep semantic analysis - full
  type correctness is still check.sh's job against the real typings).

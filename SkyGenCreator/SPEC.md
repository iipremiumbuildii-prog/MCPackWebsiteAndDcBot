# SkyGen Creator — build spec (working doc for the builders)

A Minecraft **Bedrock** add-on (behaviour pack + resource pack) for people who build and run SkyGen
worlds: gen eggs, economy, shop, scoreboard HUD, regions, kits/warps, and a built-in WorldEdit.
Game version 1.26.51. Namespace `sg`. Nobody can launch the game from here, so correctness comes from
the real typings + tests. **A feature that silently does nothing in game is the worst outcome.**

## Paths (all under the staging root — never write anywhere else)

ROOT = `C:/Users/Jordan/AppData/Local/Temp/claude/C--Users-Jordan-AppData-Roaming-Minecraft-Bedrock-Users-Shared-games-com-mojang/ef4fe26d-9b3e-4894-93d5-a952e35e34b6/scratchpad/skygen`

- `ROOT/BP/scripts/` — behaviour pack scripts (ES modules, plain JavaScript, no build step)
- `ROOT/BP/items/`, `ROOT/BP/entities/` — data JSON
- `ROOT/RP/` — resource pack
- `ROOT/check/check.sh` — type-check of every script against the REAL `@minecraft/server` 2.1.0 typings
- `ROOT/../typings/api-server-2.1.0.d.ts` — the same typings with comments stripped (3.5k lines, greppable).
  `/*NO-READONLY*/` above a member = cannot be called inside a before-event / command callback.
  `/*EARLY-OK*/` = callable at module top level. `ROOT/../typings/api-ui-2.0.0.d.ts` is the forms API.

Only edit files inside the folder(s) assigned to you. `ROOT/BP/scripts/core/*` is finished and shared:
read it, import from it, do not change it (if you truly need a core change, say so in your final report).

## Hard API rules (`@minecraft/server` 2.1.0, `@minecraft/server-ui` 2.0.0 — STABLE only)

1. **Early execution.** Module top level runs before the world exists. At top level you may only:
   declare things, call `command(...)`, `registerModule(...)`, the `core/events.js` hooks, and
   `world.afterEvents.X.subscribe` / `world.beforeEvents.X.subscribe` / `system.run*`. Anything else that
   touches `world` (dynamic properties, scoreboard, getDimension, getAllPlayers, structureManager…) must
   happen inside `init()` or later. `new Store(key, fallback)` is safe at top level (it is lazy); reading
   `.data` is not.
2. **Before events and command callbacks are read-only.** `core/cmd.js` already defers command handlers
   to the next tick, so handlers may mutate freely. Inside `onBreakBefore` / `onInteractBefore` /
   `onItemUseBefore` handlers you may read and set `ev.cancel`, but every world change goes in `system.run(() => …)`.
3. Events that exist (before): `effectAdd, entityRemove, explosion, itemUse, playerBreakBlock,
   playerGameModeChange, playerInteractWithBlock, playerInteractWithEntity, playerLeave, weatherChange`.
   **There is NO `chatSend`, NO `itemUseOn`, NO before-`playerPlaceBlock`, NO before-`entityHurt`.** After events:
   see `WorldAfterEvents` in the typings (`playerBreakBlock, playerPlaceBlock, entityDie, entityHurt,
   playerSpawn, playerLeave, playerJoin, itemUse, entitySpawn, worldLoad, …`).
   For the three shared before events use the chain in `core/events.js` — never subscribe to them directly.
4. `isValid` is a **property** (`block.isValid`, `player.isValid`), not a method.
5. `playerInteractWithBlock` fires repeatedly while the button is held: act only when `ev.isFirstEvent`.
6. Forms API 2.0.0: `textField(label, placeholder, {defaultValue})`, `toggle(label, {defaultValue})`,
   `slider(label, min, max, {valueStep, defaultValue})`, `dropdown(label, items, {defaultValueIndex})`.
   Use the `menu / modal / confirm / flow` helpers in `core/ui.js` instead of raw forms.
7. `dimension.getBlock(pos)` returns `undefined` in unloaded chunks and **throws** outside the world
   height range — guard both. `dimension.heightRange` gives {min,max}.
8. Never wrap the only failure signal in a silent `try/catch`. Catch only what you can afford to lose,
   and log with `warnThrottled(label, e)` from `core/events.js`.
9. Files stay **under 500 lines**; split by concern. Match the existing core style: 4-space indent,
   double quotes, semicolons, small functions, comments that explain *why*.
10. Player-facing text uses `§` colour codes. Messages go through `ok / info / err` from `core/ui.js`.

## Core contract (already written — import, don't re-implement)

```js
// core/cmd.js
command({ name, description, permission: "any"|"builder"|"admin", console?: bool,
          params: [{ name, type: "string"|"int"|"float"|"bool"|"block"|"item"|"player"|"location"|"enum",
                     optional?, values? }] }, handler(ctx, ...args))
//   ctx = { player, origin, reply(text), fail(text) }. Registered as /sg:<name>, typed as /<name>.
//   block/item args are BlockType/ItemType objects (use .id), player -> Player[], location -> Vector3.
//   A string arg is ONE word unless the player quotes it ("50%stone,50%dirt").
//   Names must not clash with vanilla commands (fill, clone, give, kill, tp, clear, time, title, …).
usageOf(name) -> "/set <pattern: string>"

// core/events.js
PRIORITY = { WAND: 10, TOOLS: 20, GENS: 30, PROTECT: 60, LATE: 90 }
onBreakBefore(priority, fn(ev) -> true to claim, label)      // PlayerBreakBlockBeforeEvent
onInteractBefore(priority, fn(ev) -> true to claim, label)   // PlayerInteractWithBlockBeforeEvent
onItemUseBefore(priority, fn(ev) -> true to claim, label)    // ItemUseBeforeEvent
every(ticks, label, fn)   safe(label, fn)   warnThrottled(label, e)

// core/modules.js
registerModule({ id, init(), adminMenu?: {text, icon?, open(player, back)},
                 playerMenu?: {text, icon?, open(player, back)}, hud?(player) -> {placeholders} })
getModule(id)

// core/ui.js
ok(player, text)  info(player, text)  err(player, text)  sound(player, id, pitch?)
await menu(player, { title, body?, buttons: [{ text, icon?, run?(player) } | falsy], back?: fn })
await modal(player, { title, submit?, fields: [{ key, type: "text"|"toggle"|"slider"|"dropdown", label,
                       placeholder?, value?, min?, max?, step?, options? }] }) -> { key: value } | undefined
await confirm(player, title, body) -> boolean
flow(player, async (player) => { … })     // run any menu flow through this; it contains rejections

// core/db.js
new Store(key, fallback)  -> .data (lazy JSON, chunked world dynamic properties)  .save()  .reset()
loadJSON(key, fb)  saveJSON(key, v)  deleteKey(key)  listKeys(prefix)
getPlayerData(player, key, fb)  setPlayerData(player, key, v)     // small per-player JSON

// core/settings.js
settings() -> merged object (see DEFAULTS in the file)   setSetting(key, value)

// core/perm.js
isAdmin(player)  isBuilder(player)  hasPermission(player, level)

// core/money.js
getMoney(p)  setMoney(p, n)  addMoney(p, n)  takeMoney(p, n) -> bool  canAfford(p, n)  fmtMoney(n)

// core/stats.js
getStat(p, key)  setStat(p, key, v)  addStat(p, key, n=1)  allStats(p)  topOf(key, count) -> [{name, value}]
//   keys: kills deaths streak bestStreak mined sold earned playtime joins   (+ "money" on the board)

// core/util.js
floorVec addVec subVec minVec maxVec vecStr posKey(dim, v) parsePosKey faceOffset(face) lookDirection(player)
compact commas parseAmount duration prettyId withNamespace clamp template DIM_IDS dimIndex
```

Each module folder has an `index.js` that `main.js` imports for side effects. `index.js` imports the
module's other files, calls `registerModule({...})` once, and declares commands.

## Cross-module APIs (the exporting module must provide exactly these; importers may rely on them)

```js
// we/selection.js          (WorldEdit)
getSelection(player) -> { dimension, min: Vector3, max: Vector3 } | undefined     // both corners set, integer coords

// gens/registry.js         (Gens)
getGenTypes() -> [{ id, name, block, mode, price, ... }]        // every gen type, defaults + custom
getGenType(id) -> type | undefined
makeGenEgg(typeId, amount = 1) -> ItemStack                     // the placeable egg item for a type
countGens(playerId) -> number
isGenBlock(dimension, pos) -> boolean                           // used by regions so gens stay minable

// world/regions.js         (World)
regionAt(dimension, pos) -> region | undefined                  // highest-priority region containing pos
canBuild(player, dimension, pos) -> boolean                     // false inside a no-build region (admins bypass)
regionFlag(dimension, pos, flag) -> boolean | undefined         // flag value at pos, undefined = no region

// eco/ranks.js             (Economy)
getRank(player) -> { id, name, prefix, sellMultiplier }         // never undefined; a default rank exists
// eco/sell.js
sellMultiplier(player) -> number
```

If a module you import from is not written yet, code against the signature above — it will exist.

## v1.1 additions (pvp/, social/, plots/) — the pack is already built, tested and installed

Existing modules you can import from (read the file for exact signatures before using one):
`we/selection.js` getSelection · `world/regions.js` regionAt, canBuild, regionFlag, createRegion, deleteRegion,
getRegion, listRegions, setFlag, addOwner, removeOwner · `world/warps.js` (spawn/warps + a teleport
warm-up engine) · `world/combat.js` inCombat · `world/kits.js` (item capture / rebuild) · `eco/ranks.js`
getRank · `hud/hud.js` suspendHud, renderLines · `gens/registry.js`.

The on-screen scoreboard uses the TITLE channel (`player.onScreenDisplay.setTitle` is taken — never call
it). Use the ACTION BAR (`setActionBar`) or chat for your own notices.

`playerMenu` entries take a `group` so the menu item can sort them into categories:
`{ text, icon?, group: "economy"|"pvp"|"social"|"travel"|"base"|"server", open(player, back) }` (arrays allowed).

New cross-module exports (exact):

```js
// pvp/duels.js
inDuel(player) -> boolean                        // true from accept until both players are back where they were
// pvp/bounties.js
getBounty(playerId) -> number                    // total money on that head, 0 if none
// social/teams.js
getTeam(player) -> { id, name, tag, ownerId, members: [{ id, name }] } | undefined
sameTeam(a, b) -> boolean
// social/bank.js
getBank(player) -> number
// plots/plots.js
getPlotsOf(playerId) -> [{ id, region, ... }]    // plots this player owns
plotAt(dimension, pos) -> plot | undefined
```

A custom command has no sub-command literals and no greedy text parameter: model `team`, `plot`, `duel`
as ONE command each with an `action` enum first and optional string/player params after it, validate per
action with a clear usage message, and give every action a GUI path (most players are on phones).
A multi-word string must be quoted by the player, so never make a command the only way to enter text.

Tests: the harness is finished — read `ROOT/harness/README.txt` and one existing file such as
`ROOT/harness/tests/scenario.world.test.mjs` for the API (`__harness.addPlayer/runCommand/runTicks/fireAfter`,
`__uiHarness.pick/respond`; an unanswered form fails the test). Add `ROOT/harness/tests/scenario.<module>.test.mjs`
for your module and make it pass: `node --import ./harness/register.mjs harness/tests/scenario.<module>.test.mjs`
(run from ROOT). Also run `node harness/guard.mjs` and `node harness/runall.mjs boot scenario.menus` at the end.

## Items (defined by the resource/data builder; scripts refer to them by id)

`sg:wand` (WorldEdit selection wand) · `sg:brush` (WorldEdit brush tool) · `sg:menu` (player menu) ·
`sg:admin_panel` (admin panel) · `sg:sell_wand` (sell a container). Gen eggs: every default gen's egg is
its gen block's item `sg:genblock_<typeId>` (the sold gens' blocks are in the creative menu, group
"Generators"; with no lore it is a fresh gen), an admin-made gen's egg is its block's own item, with the
type id on a hidden last lore line. The old `sg:gen_<typeId>` / `sg:gen_custom` items are hidden from the
creative menu but still place (eggs already in inventories).
Entity: `sg:hologram` (invisible, always-visible name tag; used for floating leaderboards and text).

## Verification every builder must do before reporting

1. `sh ROOT/check/check.sh` → zero API-relevant diagnostics in your files (it prints them). Fix real ones;
   if one is a false positive caused by plain-JS typing, restructure the code or add a JSDoc cast.
2. `node --check <file>` on every file you wrote (one syntax error stops the whole pack loading).
3. Re-read your event wiring against rule 3 and your top level against rule 1.
4. Final report: files written (with line counts), commands added, anything unfinished or uncertain,
   and any assumption about another module. Be blunt about gaps — do not claim untested behaviour works.

# Anti-Cheat - shared contract (every agent of this round codes against exactly this)

Owner request (2026-10-03, verbatim): "add a bunch of anti cheat features and toggles like a cps cap and things like that"

A new module `BP/scripts/anticheat/` with many independent checks, each with its own on/off toggle, action and
thresholds, all editable in game: Admin > Players & Staff > Anti-Cheat. Script-side only (Bedrock add-on, no
packets): every check works from @minecraft/server 2.11.0-beta events and player state. Real typings:
check/node_modules/@minecraft/server/index.d.ts (useful: world.afterEvents.playerSwingStart, entityHitEntity,
itemStartUse/itemCompleteUse/itemReleaseUse, effectAdd, playerGameModeChange; world.beforeEvents.entityHurt,
playerBreakBlock, playerPlaceBlock, playerGameModeChange, chatSend; Entity.isOnGround/isClimbing/isFalling/
isInWater/isSwimming/getVelocity()/getViewDirection()/getHeadLocation(); Player.isFlying/isGliding/inputInfo/
getGameMode(); Dimension.getBlockFromRay).

## SAFETY FIRST (a false positive punishes an honest player)
- Defaults never kick or ban: punish = "none" on every check. Admins opt in per check.
- Default action is "block" (cancel the hit/break/place, set back the move, remove the illegal item) only where a
  false positive is harmless; checks with real false-positive risk default to "alert".
- Pack features must never trip a check: class abilities (blink, dashes, launches, projectiles, relic powers),
  boss knockback/shots, warps, /spawn, tpa, plots teleports, duels/arenas, koth, cinema camera, WorldEdit (nav
  commands /up /thru /jumpto, script-placed blocks), gens (players mine gen blocks fast), auto-miners, perk shop
  (magnet, tools), fog dome, gates. Movement checks treat a jump of > 8 blocks in one tick as a teleport (reset
  the baseline, no flag), and every pack code path that LAUNCHES or knocks back a player calls exempt().
- Creative / spectator players and players with the tag `ac:bypass` are never checked. Admins (core/perm.js
  isAdmin) are exempt while the global setting "Exempt admins" is on (default on) - except an admin who turned on
  "Test me" in the Anti-Cheat menu (so the owner can try every check on themselves).
- Never act inside a before-event: set ev.cancel there, wrap every world change (setback teleport, kick, item
  removal, messages) in system.run.
- Performance: per-tick work only for online, checked players; no getEntities() sweeps per tick; O(1) per event.

## Files and owners (never edit another agent's files; re-read a shared file right before a minimal edit)
- CORE: anticheat/core.js (+ core_*.js), anticheat/index.js, anticheat/menu.js (+ menu_*.js), anticheat/checks.js,
  the five check-file STUBS below (one line each, replaced by their owners), harness/tests/anticheat_lib.mjs,
  harness/tests/scenario.anticheat_core.test.mjs, the mock additions every check needs (harness/mock/server.js),
  main.js import, menus_admin.js entry, staff/logs.js log kind, reset part, /ac command.
- COMBAT: anticheat/combat.js (+ combat_*.js), harness/tests/scenario.anticheat_combat*.test.mjs
- MOVEMENT: anticheat/movement.js (+ movement_*.js), harness/tests/scenario.anticheat_movement*.test.mjs, plus
  ONE-LINE exempt() calls in pack files that launch/teleport/knock back players (classes/abilities_*.js,
  bosses/colossus_shots.js, ...) - list each one in the report.
- BLOCKS: anticheat/blocks.js (+ blocks_*.js), harness/tests/scenario.anticheat_blocks*.test.mjs
- ITEMS: anticheat/items.js (+ items_*.js), harness/tests/scenario.anticheat_items*.test.mjs
- CHAT: anticheat/chat.js (+ chat_*.js), harness/tests/scenario.anticheat_chat*.test.mjs, plus a minimal hook in
  social/chat.js if the chat formatter must call the guard (it owns world.beforeEvents.chatSend today).
- Check agents may add a missing mock member to harness/mock/server.js (re-read right before a minimal Edit; if
  the Edit fails because the file changed, re-read and retry).

## Core API (anticheat/core.js) - exactly these names
- `registerCheck({ id, name, group, about, defaults, settings, init? })`
  - id: "combat.cps" style; group: "combat" | "movement" | "blocks" | "items" | "chat"; name <= 18 chars;
    about: one short sentence for the menu.
  - defaults: `{ on: true, action: "block" | "alert", punish: "none", punishAt: 20, banMinutes: 30, decay: 1, ...thresholds }`
    (decay = VL removed per 30 s).
  - settings: array of `{ key, label, type: "toggle" | "slider" | "dropdown", min?, max?, step?, options? }` for the
    check's own thresholds; core renders them (with on/off, Action, Punish, Punish at VL, Ban minutes) on the
    check's screen - check agents never build menus.
  - init(): called once after worldLoad (subscribe events here, never at module top level).
- `checkCfg(id)` -> merged config (defaults <- saved overrides), cached; `setCheckCfg(id, patch)`.
- `isChecked(player, id)` -> boolean: global on, check on, player not bypassed (creative/spectator, `ac:bypass`
  tag, admin while exemptAdmins and not in Test me). Cheap: safe to call every tick.
- `flag(player, id, detail, weight = 1)` -> boolean `block`: adds `weight` VL, records the flag (recent list +
  staff/logs.js kind "ac"), alerts staff (throttled per player+check), applies punish when VL reaches punishAt
  (deferred with system.run). Returns true when the check's action is "block" (the caller cancels / sets back /
  removes). Safe to call inside a before-event (it never changes the world synchronously).
- `exempt(player, kind = "move", ticks = 40)`; `isExempt(player, kind)`; kinds "move" | "combat" | "blocks" | "all".
- `vlOf(player, id?)`, `resetVl(player)`, `recentFlags(n)`, `acCfg()` (global: enabled, exemptAdmins, alerts,
  alertCooldownSec, logFlags), `setAcCfg(patch)`, `testerMode(player)` / `setTesterMode(player, on)`.
- `listChecks(group?)`.
- Alerts: chat line to admins/staff who have alerts on: `§c[AC]§r <name> §7failed §f<Check>§7 (<detail>) §8VL <n>`.

## Menu (core) - Admin > Players & Staff > Anti-Cheat
Global (on/off, exempt admins, alerts, Test me for yourself), one button per group showing "N/M on", each check's
screen (toggle, action, punish, thresholds), Recent Flags, Player Lookup (VL per check, reset, bypass toggle).
Button lines <= 24 visible chars, no §0/§8 in form text (core/ui.js rules). /ac (admin): opens the menu;
/ac alerts, /ac vl <player>, /ac reset <player>, /ac bypass <player>.

## Checks (owners pick exact thresholds, justify them in a comment, and test both sides of every threshold)
- COMBAT: CPS cap (playerSwingStart; default cap 20, slider 8-40; hits above the cap cancelled), autoclicker
  pattern (too-regular click intervals; alert), reach (attacker eyes to target hitbox; ~4.0 + margin; block),
  hit angle / killaura (target far outside view; block), multi-aura (too many distinct targets in a short window),
  hit through walls (raycast; block), fast bow (full-power shots too fast; alert).
- MOVEMENT: fly / hover (airborne without a reason), speed (horizontal speed above what sprint + Speed effect +
  ice + etc. allow, sustained), high jump / step, phase / noclip (inside solid blocks), jesus (walking on water),
  nofall if feasible; setback to the last safe ground position; exempt while gliding, riding, swimming, climbing,
  levitation/slow falling/jump boost, riptide, wind charge, knockback, respawn, dimension change, teleports.
- BLOCKS: nuker / fast break (blocks per second; gens must not trip it), fast place / scaffold, block reach (break/
  place too far), ore alerts (staff told when someone mines a lot of diamond/debris/emerald fast; never blocks).
- ITEMS: illegal items (admin-editable list; defaults like command blocks, structure blocks, barrier, bedrock, light,
  jigsaw, border/allow/deny, debug stick - NEVER anything the pack hands out: grep kits, crates, shops, gens, classes,
  perk shop, bosses), illegal enchantments (above max level), oversized stacks, creative lock (non-admins cannot be in
  creative), fast eat.
- CHAT: spam rate (messages per seconds -> short mute), repeats (work WITH social/chat.js's existing "send it again
  within 15 s" confirm), caps, links/advertising (allowlist), mass mentions, command spam, invalid names on join
  (alert by default).

## Rules for everyone
- Bedrock 1.26.52, @minecraft/server 2.11.0-beta + server-ui 2.3.0-beta. No world access at module top level.
- Files < 500 lines (node harness/guard.mjs). Tests red-then-green with stubbed time. Run node harness/runall.mjs
  (ALL; failures clearly from another agent's in-progress files: say so), sh check/check.sh (0 API-relevant),
  node harness/guard.mjs (0 problems) before reporting.
- Never put JavaScript inline on a command line (no node -e), never use ">" in shell commands. Do NOT run install.mjs.
- Project root: C:\Users\Jordan\SkyGenCreator\ (NOT the old Temp scratchpad copy).

## Final notes (integrator, 2026-10-03)
34 checks, each registered once, all `punish: "none"`, punishAt 20 (Chat Spam 10: it adds 2 VL a flag),
banMinutes 30, decay 1. Pinned by harness/tests/scenario.anticheat_integration.test.mjs; every screen and button
is walked by scenario.anticheat_menuwalk.test.mjs. Open it: Admin > Players & Staff > Anti-Cheat, or `/ac`.

| id | name | default | catches |
|---|---|---|---|
| combat.cps | CPS Cap | block | over 20 clicks a real second (slider 8-40); while the server lags it flags without cancelling |
| combat.autoclicker | Autoclicker | alert | machine-even click rhythm from 9 CPS |
| combat.noswing | No Swing | alert | 4 melee hits without an arm swing |
| combat.reach | Reach | block | hits from over 4.5 blocks (lag-compensated, last 5 ticks of positions) |
| combat.killaura | Killaura (aim) | block | hits over 90 deg off the view (touch / controller 150) |
| combat.multiaura | Multi-Aura | block | more than 3 targets in 4 ticks (kills never counted) |
| combat.walls | Hit Through Walls | block | a solid block between eyes and target |
| combat.fastbow | Fast Bow | alert | full-power shots under 12 ticks of draw (class arrows skipped) |
| movement.fly | Fly / Hover | block | 30 air ticks without falling, survival flight, standing on air |
| movement.speed | Speed | alert | over 14 blocks/s (1 s average, x1.2 per Speed level) for 10 ticks |
| movement.highjump | High Jump | block | rising over 130% of a jump (Jump Boost included) |
| movement.step | Step | alert | 0.9+ blocks up in one tick without jumping |
| movement.phase | Phase / NoClip | block | inside a solid block 2 moved ticks running, or a line through one |
| movement.jesus | Jesus (Water Walk) | alert | 20 ticks on top of water / lava |
| movement.nofall | NoFall | alert | a 12+ block fall with no damage |
| blocks.nuker | Nuker | block | over 8 blocks within 0.1 s (+ lag / idle credit) |
| blocks.fastbreak | Fast Break | block | over 22 blocks/s kept up for 3 s |
| blocks.reach | Block Reach | block | break / place / use over 7.5 blocks from the eyes |
| blocks.fastplace | Fast Place | block | over 22 places/s for 2 s, or 6 in one burst |
| blocks.scaffold | Scaffold | alert | placing on hidden faces, on air or behind the view (3 in 3 s) |
| blocks.breakangle | Break Angle | alert | breaking over 100 deg off the view (3 in 3 s) |
| blocks.ores | Ore Alerts | alert | 12 diamond / debris / emerald in 5 min (gens, mines, placed ore skipped); never blocks |
| items.illegal | Illegal Items | block | creative-only items (command / structure blocks, barrier, bedrock, ...); never what the pack hands out; Taken Items gives back |
| items.enchant | Illegal Enchants | block | enchant over its max level (lowered to the max) |
| items.stack | Oversized Stacks | block | more than an item stacks to (split into normal stacks) |
| items.creative | Creative Lock | block, noVl | a non-admin in creative is put back in survival (builders allowed; staff Game Mode gives a pass) |
| items.fasteat | Fast Eat | alert | 2 eats in 30 s under 60% of the eat time |
| chat.spam | Chat Spam | block | over 6 lines in 5 s or 30 a minute: dropped + 30 s mute |
| chat.repeat | Repeated Messages | block | a 3rd copy within 30 s (lines of 2+ words, 8+ letters) |
| chat.caps | Caps Lock | block | 70%+ capitals: sent in lower case |
| chat.links | Links / Ads | block | links / IPs not on the Allow List (also /team chat) |
| chat.mentions | Mass Mentions | block | more than 8 online names in one line |
| chat.commands | Command Spam | block | over 8 of the pack's commands in 5 s (builder / admin commands never) |
| chat.names | Invalid Names | alert | codes, hidden characters, over 20 long, copies of an online name (on join) |

Core additions since the API above: `registerCheck` takes `checksCreative`, `screens` and `noVl` (no VL, no
Punish fields: Creative Lock); flag details lose colour codes and line breaks; the opt-in kick / ban (and the
Invalid Names kick) never fires for a name with a quote, backslash or control character, or one that matches
another online player ignoring case (core_punish.js kickByNameIsSafe) - staff are told instead. The reset part
also empties the Illegal Items keep list and the player's Taken Items entries.

Pack call sites touched (one import + one line each unless noted):
- `acExempt(player, "move", ticks)` (anticheat/movement_exempt.js): cinema/play.js, classes/abilities_blink.js,
  classes/abilities_prims.js (x3), classes/zones.js, plots/blockops.js, plots/menu_claim.js, plots/runtime.js,
  pvp/duels.js (x3), server/border.js, social/tpa.js, staff/card.js (x2), staff/control.js (x2),
  staff/reports.js, upkeep/mines_reset.js, we/nav.js, world/combat.js, world/warps.js (x3: applyTeleport covers
  warps / spawn / plot home / koth / class zones, the default spawn path, the void rescue).
- Items: staff/tools.js (permitGameMode before Game Mode), discord/give.js (keepItems), discord/actions.js
  (keepCommandGive), world/protect.js (a refunded placement keeps its gen marking).
- Chat: social/chat.js (setChatGuard hook), core/cmd.js (setCommandGate; the gate gets the parsed args),
  discord/relay.js (lazy import of chatVerdict / muteLeft: a dropped line never reaches Discord).
- Core: main.js import, menus_admin.js entry, staff/logs.js log kind "ac".

Known limits (need an in-game check before trusting a "block" default or turning on punishments): one click =
one playerSwingStart; spear charge / riptide hits; touch players in third person; a clip within ~3 ticks of
standing still looks like lag; an admin's vanilla /tp a few blocks through a wall can still trip Phase; vanilla
/me and /tell skip the chat checks; Creative Lock also sends back players an op put in creative with vanilla
/gamemode (give them the builder tag, use Staff > Game Mode, or set Creative Lock to alert).

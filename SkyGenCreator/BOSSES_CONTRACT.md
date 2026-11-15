# Bosses + class upgrades - shared contract (every agent of this round codes against exactly this)

Owner request (2026-09-27): port the two owner-supplied add-ons "all bosses" (BE + RE, third-party, namespace `tnt:`;
source unpacked in `scratchpad/bosses/be/all bosses BE` and `scratchpad/bosses/re/all bosses RE`) into SkyGen and tie
them to the classes (CLASSES_CONTRACT.md). Owner decisions:
- Bosses no longer drop their own loot. They drop CLASS items: each class's own Upgrade Dust + class "beginner items".
- Drops are shared by DAMAGE: every player who damaged the boss gets drops for THEIR OWN class, more damage = more drops.
- Upgrade Dust is spent in a CLASS FORGE (My Class) to upgrade class weapon + armour step by step (enchant levels).
- Players CHOOSE their class from the menu (paid classes still need their unlock); the hidden shrines stay as secret
  lore spots that give a one-time bonus when found.
- CLASS ZONES: an admin sets a zone per class; only that class's members can teleport there, and players of other
  classes (or classless) who walk in are pushed back out. Testers (classes/testers.js: Owner/Admin ranks, pack admins)
  are exempt from both.
- CHAT shows the player's class: `§6[Ironroot]§r Name: message` (class colour), for every class member.

## Ids (fixed - use exactly these)
- Upgrade Dust, one per class: `sg:dust_<classId>` (sg:dust_ironroot, sg:dust_cinderscribe, sg:dust_gapwalker,
  sg:dust_hushblade, sg:dust_hollowborn, sg:dust_galeborn, sg:dust_starwright), display name "<Class> Dust" in the class
  colour, stack 64, lore "Class Forge upgrades" + "<Class> only". Item JSON + icon made by agent FORGE.
- Boss entities keep their `tnt:` ids (no renames - animations, controllers and loot reference them).
  BOSS_IDS (the entities whose death pays out) live in `BP/scripts/bosses/data.js`, decided by agent DROPS from the
  entity files (lord_demon, lord_demon_v2 and its transformations, boss_enderman, golem_shadow - check which forms can die).

## Files and owners (never edit another agent's files; the INTEGRATOR wires them together afterwards)
- PORT: every BP/RP data file of the bosses (BP/entities/bosses/**, BP/items/bosses/**, BP/loot_tables/bosses/**,
  BP/recipes/bosses/**, RP/**/bosses/** or the pack's existing folders), RP/texts/en_US.lang lines,
  RP/textures/item_texture.json + terrain entries, tools/check_bosses.mjs. NOT BP/scripts.
- DROPS: `BP/scripts/bosses/` (new module: index.js, data.js, loot_data.js, damage tracking, payouts, the summon items'
  behaviour if their JSON used removed Holiday-Creator components), one import line in BP/scripts/main.js,
  harness/tests/scenario.bosses*.test.mjs.
- FORGE: `BP/scripts/classes/forge.js` (+ forge_data.js), BP/items/class_dust_*.json, their icons (a generator in
  tools/, drawn with tools/img.mjs) + atlas/lang entries via that generator, harness/tests/scenario.classes_forge.test.mjs.
  Exports: `openForge(player, back)`, `DUST_ID(classId)` (= `sg:dust_${classId}`), `forgeText(c)` (one line for the class page).
- ZONES: `BP/scripts/classes/zones.js` (+ zones_menu.js), harness/tests/scenario.classes_zones.test.mjs.
  Exports: `initClassZones()`, `openClassZonesAdmin(player, back)`, `openClassZone(player, back)` (the member's
  "Class Zone" screen/teleport), `classZoneOf(classId)`.
- CHOOSE: classes/menu.js, classes/shrines.js, classes/state.js (only if needed), the chat part of classes/index.js,
  harness/tests/scenario.classes_choose.test.mjs. Shrine bonus may give Upgrade Dust by id (`sg:dust_<id>`).
- INTEGRATOR (after the four above): the My Class buttons (Class Forge, Class Zone), the admin buttons (Class Zones),
  the init calls in classes/index.js, CLASSES_CONTRACT.md / this file's final notes, the full check run.

## Rules for everyone
- Bedrock 1.26.51, Script API `@minecraft/server` 2.11.0-beta + server-ui 2.3.0-beta: check the REAL typings in
  check/node_modules/@minecraft/server/index.d.ts. No world access at module top level (init functions). Never act
  inside a before-event (defer with system.run). Follow core/ conventions (cmd.js command(), ui.js menu/modal/confirm/flow,
  events.js safe/every/warnThrottled, db.js Store/getPlayerData, reset.js addResetPart for anything per player).
- Every BP item needs `minecraft:display_name` (harness/tests/scenario.itemnames.test.mjs). Items use format 1.21.60
  shapes (see BP/items/crusader_*.json). A data-driven item's lang key is NOT item.<id>.name.
- Forms: button lines <= 24 visible chars, no §0/§8 in form text (the harness enforces both).
- Paid classes must never out-power free ones (Minecraft EULA): forge upgrades, drops and zones are identical for all.
- Files < 500 lines (node harness/guard.mjs). Tests red-then-green. Run node harness/runall.mjs, sh check/check.sh
  (0 API-relevant), node harness/guard.mjs (0 problems) before reporting.
- Never put JavaScript inline on a command line (no node -e) and never use ">" in shell commands (a hook turns it into
  junk files). Do NOT run install.mjs.

## SkyGen's own bosses (2026-09-28, "add a few more bosses ... work with the classes too")
- Hollow Wraith `sg:boss_wraith` (2400 hp, pool 44, $4400) and Seedstone Colossus `sg:boss_colossus` (3200 hp, pool 50,
  $5000; death prop `sg:colossus_death`): BP/entities/bosses_new, RP/**/bosses_new, art generators in tools/bosses_new.
  In bosses/data.js BOSSES like the ported ones (one fight form each, no seal), so tracker/payout/{bosskills}/admin
  treat them the same. Minions / projectiles (`sg:hollow_shade`, `sg:wraith_bolt`, `sg:colossus_shard`) are no boss forms.
- Summon items `sg:summon_wraith` / `sg:summon_colossus` (crafted, BP/recipes/bosses_new) are DIRECT summons
  (summon.js SUMMONS `direct: true`): they spawn the fight form. One summoned boss per player covers a live direct boss
  until it dies; a direct summon also keeps LIVE_NEAR (32) blocks from any fighting boss, and needs a free 2x2 spot on
  solid ground 1-3 blocks ahead (spawnSpot strict: never over the void, in a one-wide slot or at the feet - "room").
  No summon at all on Peaceful (the game removes monster-family mobs). Refused uses keep the item.
- Pools stay under one armour piece to +4 (forgeCostRange(0, 4) = 60): one solo kill never maxes a forge piece. The
  Colossus's recipe (crying obsidian) costs at least the Wraith's at default prices; no amethyst shards (unobtainable).
- A fight pays nothing when a fight form died in the void (tracker.js `voided`) or players dealt under
  MIN_PLAYER_DAMAGE (half) of the damage it took (tracker.js `other`: lava, golems...) - data.js unpaidReason, a chat
  line says why. Closes "hit once, let it fall into the void" and lava kills, for every boss.
- Every boss fight form (tnt: ones too, tools/bosses_new/tnt_monster_family.mjs) has the vanilla "monster" family: class
  abilities (abilities_safety.js canHarm), plot visitors and kill quests treat bosses as hostile mobs.
- bosses/deathprop.js places the Colossus's death prop if the runtime skips its on_death transformation.
- Tests: harness/tests/scenario.bosses_new.test.mjs (+ bosses_new_lib.mjs: every BP/RP reference resolves),
  scenario.bosses_new_rules.test.mjs (void / unearned payouts, ground + Peaceful summons, shot filters, blink, knockback,
  pools vs forge, recipe costs).

## Boss gates (2026-09-28, "build me something like this for each boss, and make it an unkillable interactive entity"; 2026-10-03, "I also still cant delete the minecraft shrines, and I dont want it to need a summon to spawn the boss, make it cost money and it should teleport them to a set boss arena not just summon the boss.")
- One gate entity per boss (BP/entities/boss_gates, family `["sg_boss_gate","inanimate"]`, art from tools/boss_gates):
  `sg:gate_demon_king`, `sg:gate_ender_warlord`, `sg:gate_shadow_golem`, `sg:gate_wraith`, `sg:gate_colossus`.
  bosses/gates_data.js holds each one's default price and geometry (portal centre, burst spot, the spot in front, collision half-width).
- Placed by admins: Admin > Classes & PvP > Bosses > Boss Gates > <boss> > Place Here (ahead of the admin, block-centred,
  yaw a multiple of 90 facing them; never in a plot space or on another gate). One per boss unless "More Gates" is on.
  Registry: Store "boss_gates" v2 (gates_store.js; the entity carries its id in dynamic property `sg:gate`; ids are never
  reused). A gate made with /summon (or a structure copy, or one whose record was lost) is ADOPTED the first time the
  pack sees it (watch scan within 48 blocks of a player, or a tap): it gets a record and works like a placed gate.
  A registered gate missing while a player is within 48 blocks and its spot is loaded is spawned again (2 checks in a
  row, every 2 s); duplicates on its spot are removed.
- REMOVING (gates_remove.js) - for good: record out of the registry AND entity removed; never re-created.
  Remove Gate on the gate's own menu (admins, with a confirm) or on its admin screen; Remove Nearest (the gate whose
  EDGE is within 8 blocks; an actual entity beats a stale record); Remove All Gates (confirm; every record and every
  gate entity loaded in any dimension). An entity that could not be reached then (chunk unloaded, or block loaded but
  entity not yet - entities load after blocks) is removed the moment the pack sees it: the gone list sweeps its spot,
  and every watch pass removes any gate entity near a player that carries an id this registry handed out but no longer
  lists (wherever it stands); a tap on one removes it too. /kill can't touch a gate (that is the unkillable part).
  Root cause of "can't delete" (fixed 2026-10-03): gates spawned with /summon had no record, so their menu showed no
  admin button and /kill is blocked; Remove Nearest measured 8 blocks to the centre of a 3-6 block wide model and took
  any registered record in range before the entity in front of the admin; and Remove Gate while the entity was not yet
  loaded (block loaded) dropped the record without a gone marker, so that entity stood until someone tapped it.
- Unkillable: the entity's damage_sensor, the beta entityHurt before event (cancel), a heal after any hurt; clear-lag,
  the mob stacker and world/protect.js skip gates (bosses/gate_ids.js isBossGate / isBossGateType).
- A tap (beforeEvents.playerInteractWithEntity, cancelled; the after event as a fallback) opens the gate menu
  (gates_menu.js): lore, health of every form, the player's own class drops (classless: money), the PRICE, whether an
  arena is set, the cooldown, the top 3 slayers; buttons "Challenge: <price>" (+ status: ready / no arena set yet /
  fight in progress / cooldown / Peaceful / you have $X), Join Fight (only while that gate's fight runs and Bring
  nearby players is on), Top Slayers (top 10), admins' Gate Settings and Remove Gate, Close. A summon item in the hand
  during that tap is not used (summon.js trySummon returns "gate"). Summon items still summon bosses on their own.
- PRICE (gates_store.js costOf): money only - no summon item. Per gate, set in Gate Settings > Price & Cooldown
  (0-1,000,000; 0 = free). Defaults: Demon King $500, Shadow Golem $1,000, Ender Warlord $1,750, Hollow Wraith $2,000,
  Seedstone Colossus $2,500 (rising with the dust pool). Old records: mode "money" keeps its amount, mode "item" gets
  the default. Cooldown 0-3600 s (default 60). Bring nearby players: toggle, default off.
- ARENA (gates_arena.js, Store "boss_arenas"; screen gates_arena_admin.js): one per boss, set from
  Admin > Classes & PvP > Bosses > Boss Gates > <boss> > Arena (also from a gate's admin screen): "Set arena spawn here"
  (where players land, keeps the admin's facing), "Set boss spawn here" (where the boss appears; same dimension as the
  spawn - setting one in another dimension clears the other), optional "Set return point" (unset: back in front of the
  gate used), Radius (8-160, default 40, around the boss spawn), Teleport there, Clear Arena. No typed coordinates.
- CHALLENGE (gates_challenge.js + gates_session.js): price taken once (core/money.js takeMoney, reason "boss gate") ->
  the challenger is teleported to the arena spawn (anti-cheat exempt(player, "move", 60) first) -> a 3 s title countdown
  -> the boss's FIRST FIGHT form (no seal, no portal stone) appears at the boss spawn facing the arena spawn, with the
  gate's burst particles. Refused, nothing taken, nobody moved: Peaceful, no arena (admins are told the menu path), the
  arena busy (one fight per arena: a session running, or any fight/between form of that boss within its radius), the
  gate's cooldown, short of money. Refunded (and everyone sent back, cooldown cleared): boss spawn blocked or not loaded,
  the game refusing the entity, the world removing it within 2 ticks; a failed teleport takes nothing.
  The fight ends when the boss is defeated (its fight paid, or none of its forms in the arena for 5 s) or when no
  challenger has been in the arena (alive, within the radius) for 30 s - then its forms there are removed, no refund.
  After the end, players still inside get a "Leave Arena" button and are sent back after 10 s anyway (return point,
  else in front of the gate); the arena frees as soon as nobody is left inside. Dying in the arena respawns normally.
  tracker/payout rules apply as for any boss. Sessions and cooldowns are in memory (a reload ends them).
- Kills per boss: bosses/slayers.js (Store "boss_slayers"), credited by payout.js beside {bosskills} (still the total);
  /reset part "bossslayers".
- Class Ancient Shrines (classes/shrines.js) are a different thing: blocks made shrines with the Shrine Tool. Removed with
  the Shrine Tool (tap: Remove this shrine), Admin > Classes & PvP > Classes > Shrines, or an admin breaking the block
  (since 2026-10-03 the shrine goes with the block; before, it stayed listed with particles and no block to tap).
- Tests: harness/tests/scenario.boss_gates.test.mjs, scenario.boss_gates_challenge.test.mjs,
  scenario.boss_gates_remove.test.mjs (+ boss_gates_lib.mjs).

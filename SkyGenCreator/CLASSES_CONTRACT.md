# SkyGen Classes - shared contract (read fully; every classes agent codes against exactly this)

Module: `BP/scripts/classes/` (new). Bedrock Script API @minecraft/server 2.11.0-beta + server-ui 2.3.0-beta.
Owner decisions: 4 FREE classes + 3 PAID classes, ALL with lore (2-3 paragraphs). Players spawn classless,
find a class's hidden Ancient Shrine (placed by an admin), interact, and join. Paid classes are bought for
real money, so by Minecraft's EULA they must have the SAME POWER BUDGET as free classes: they differ by
lore, cosmetics (particles, colour, title) and a "Free Will" build - the player picks their 2 actives and
1 passive from ANY class's pool (including their own signature ones), never more than a free class has.

## Files and owners (do not edit another agent's files)
- `classes/data.js` - agent LORE. Pure data, no imports except this contract's constants if needed.
- `classes/state.js`, `classes/shrines.js`, `classes/menu.js`, `classes/index.js`, `classes/items.js`,
  `classes/reset.js`, BP/items/class_*.json, RP entries for them - agent CORE.
- `classes/abilities.js` (+ `classes/abilities_*.js` if split) - agent ABILITIES.
- `classes/quests.js` (+ `classes/quests_*.js`) - agent QUESTS.
- Tests: `harness/tests/scenario.classes_<agent>.test.mjs`, one per agent.

## classes/data.js  (export const CLASSES = [...], export function classById(id))
```js
{
  id: "warden",                // lowercase a-z_
  name: "Warden", title: "the Unbroken", color: "§6", paid: false,
  role: "Tank",                // short playstyle word
  lore: ["para 1", "para 2", "para 3"],   // 2-3 paragraphs, plain text (§ colours allowed)
  shrine: { name: "Shrine of the Last Wall", vibe: "...", hint: "a riddle-like hint players can find" },
  stats: [ { effect: "health_boost", amplifier: 0 }, { effect: "resistance", amplifier: 0 } ],
           // permanent effects while in the class; only: health_boost, resistance, strength, speed,
           // haste, jump_boost, night_vision, fire_resistance, water_breathing. Max amplifier 1.
  abilities: [                 // exactly 3 per class: 2 active + 1 passive (signature ones)
    { id: "warden_bulwark", name: "Bulwark", kind: "active", cooldown: 30, desc: "...",
      steps: [ /* ability primitives, see below */ ], fx: { particle: "minecraft:...", sound: "..." } },
    { id: "warden_...", kind: "active", ... },
    { id: "warden_...", kind: "passive", desc: "...", passive: { /* passive primitive */ } },
  ],
  weapon: { id: "sg:class_warden_weapon", name: "§6Oathkeeper", lore: ["line", "line"],
            base: "minecraft:iron_sword" /* the vanilla item whose look + damage it copies */ },
  acts: [                      // exactly 3 acts; each 3-5 quests; lore-heavy "story" text
    { name: "Act I - The Oath", story: "...", quests: [
        { id: "warden_1_1", name: "...", story: "...", objective: { type: "kill", target: "minecraft:zombie", count: 10 },
          reward: { money: 500, xp: 100 } },
        ...last quest of act I: reward.unlock = "ability2"; act II last: "weapon"; act III last: "title" ] },
  ],
  bounties: [ { id: "warden_b1", name: "...", objective: {...}, reward: { money, xp, perk: { effect, seconds, amplifier } } } ],
              // 4-6 per class; perk = a temporary effect from the stats list (max 600 s, amplifier <= 1)
}
```
Paid classes additionally: `paid: true, freeWill: true, cosmetic: { particle: "minecraft:...", trail: true }`.

## Unlock ladder (CORE stores it, QUESTS grants it, ABILITIES reads it)
join -> active #1 + stats; act I done -> "ability2" (active #2); act II done -> "weapon" + "passive";
act III done -> "title" (max rank). Class level 1..30 from class XP: level = 1 + floor(sqrt(xp / 100)), capped 30.

## Gear (optional; classes/gear.js + gear_pieces.js; Ironroot has the Crusader Set)
`gear: [{ at: "act1" | "act2" | "act3" | "level:<n>", items: ["sg:id", { id: "sg:id", kind?: "weapon" | "armor", spell?: { id, name, cooldown, desc, steps, fx } }] }]`
- A rung's items are given once when it is reached (act1 = "ability2" unlocked, act2 = "weapon", act3 = "title");
  inventory first, dropped at the feet when full. Given ids are kept in the class record (`gear`), and
  My Class > "Class Armory" re-gives any of them the player neither carries nor wears (one each).
- Kind: `kind` when given; otherwise armour if the id ends in _helm, _helmet, _chestplate, _leggings or
  _boots, else a weapon.
- Gear weapons cast the class's abilities (like the sigil) and are class-locked like the class weapon
  (hits and uses by others cancelled, with a notice).
- Own spell: a gear WEAPON may carry `spell`, shaped like an active ability (`id` unique across every
  ability and spell, `name`, `cooldown` 15-60, `desc`, 1-3 `steps` of the primitives below, `fx`). A plain
  use with that item casts the spell instead of active #1; sneak + use is still active #2 (after Act I).
  The spell has its own cooldown (per player per spell id), action-bar line and "ready" line, and the
  usual cast rules (blocked states, a first step that fails costs no cooldown, fx, paid trail). A
  member's cast emits "ability" { id: spell id } (quest credit); a tester (testers.js) holding another
  class's item casts the same spell with no event. A member casts it only once their class has reached
  the item's rung (gear_pieces.js `rungReached`): below it a plain use is refused, costs nothing and says
  "<spell name> unlocks at class level <n>" (or "after Act II"), so an item handed over by another player
  or a spare from the Class Armory never skips the ladder. Testers are not gated. An `effect_self` step
  must not repeat a class stat at the same or a lower amplifier (it would do nothing for members).
  The class page and My Class list them: "<item name> - <spell name>: <desc>".
- Linger (gear spells only, never an ability, so no Free Will pick carries one): a spell may add
  `linger: { pulses 1-3, every 1-3 (s), damage 1-4 and below its aoe_damage's, radius <= 6 }`. After the
  cast its ring stays where it was cast and, `every` s apart, `pulses` times, deals `damage` ("magic",
  credited to the caster) to every enemy canHarm allows within `radius` of that spot. Damage only: no
  fire, knockback, effect, fx, event or cooldown, and nothing casts or lingers again. The ring ends
  early when the caster leaves, dies, is frozen, goes spectator or changes dimension. Its particle
  must still show at the last pulse. Runeflame Circle: 2 pulses of 2 damage, 2 s apart, radius 4
  (sg:km_rune_circle shows for 6 s); its aoe_damage burns for 7 s.
  gear_pieces.js `gearSpellOf(c, typeId)` -> the spell | undefined and `gearSpellPiece(c, typeId)` -> the
  piece { id, kind, at, spell } | undefined (pure; armour and a spell without id or steps never cast).
  Cinderscribe: Runeflame Staff -> Runeflame Circle, Staff of the Unburnt -> Cinderstorm.
- Gear armour worn by anyone outside the class is moved to their inventory (or dropped) every 3 s, with
  a throttled notice; it is never deleted.
- `weapon.id` may be one of the gear's weapons (a ported item, not sg:class_*): gen_class_weapons.mjs
  skips it, and gear.js hands it over at act2 instead of items.js.

## Ability primitives (ABILITIES implements every one; LORE uses only these)
- `{ type: "dash", power }` 0.5-2.5, horizontal impulse where the player looks
- `{ type: "leap", power }` 0.5-2, upward+forward
- `{ type: "aoe_damage", radius, damage, knockback, fire? }` radius <= 6, damage <= 8, hostile mobs + players where PvP is allowed; optional `fire` <= 8: seconds each enemy hit burns (setOnFire)
- `{ type: "projectile", entity, speed, count, spread }` entity in: minecraft:arrow, sg:ember_bolt, minecraft:snowball, minecraft:wind_charge_projectile; count <= 5. Every entry must be summonable (scripts cannot spawn an `"is_summonable": false` type; scenario.classes_projectiles checks every entry). sg:ember_bolt (BP/entities/ember_bolt.json + RP/entity/ember_bolt.entity.json) is the spell fireball: vanilla's small fireball to look at and in flight, 5 impact damage credited to the caster, and NO fire of any kind - it lights no block and sets nothing burning (owner). Vanilla's minecraft:small_fireball is not summonable and the pack does not override it. A refused ember bolt falls back to a plain arrow, never a burning one
- `{ type: "effect_self", effect, seconds, amplifier }` seconds <= 20, amplifier <= 2
- `{ type: "effect_area", effect, seconds, amplifier, radius, target }` target "allies" (self, team, trusted) or "enemies"; negative effects only on enemies (slowness, weakness, poison, blindness, levitation, wither)
- `{ type: "heal", amount }` hearts*2 (<= 10)
- `{ type: "blink", distance }` <= 12, safe teleport forward (never into blocks)
- `{ type: "pull", radius, power }` pulls enemies toward the player
- `{ type: "mark", seconds }` next hit on the looked-at enemy deals +50% (single target, range 16)
- `{ type: "summon_wolf", count, seconds }` <= 2 tamed wolves that despawn after seconds
Passive primitives: `{ type: "on_hit_effect", effect, seconds, amplifier, chance }`, `{ type: "lifesteal", percent }` (<= 15),
`{ type: "fall_immunity" }`, `{ type: "low_hp_effect", below, effect, amplifier }`, `{ type: "sneak_invis" }`, `{ type: "gen_bonus", percent }` (<= 10, extra gen drops)

## Quest objective types (QUESTS implements, LORE uses only these)
`kill {target: entity id | "hostile" | "player", count}`, `mine {target: block id | "gen", count}`,
`earn {count}` ($ earned), `sell {count}` (items sold), `ability {count}` (class abilities used),
`visit_shrine {target: class id}`, `playtime {count}` (minutes), `place_gen {count}`, `bounty {count}` (bounties done).

## CORE's exported API in classes/state.js (the others import exactly these)
- `getClassId(player)` -> id | undefined; `getClassState(player)` -> `{ id, xp, level, unlocked: { ability2, weapon, passive, title }, freeWill: { actives: [id, id], passive: id } | undefined, progress: {} }` (progress is QUESTS' own bag, persisted by CORE)
- `addClassXp(player, n)`; `unlock(player, what)` what in "ability2" | "weapon" | "passive" | "title"
- `saveProgress(player, progress)` persists QUESTS' bag; `onClassChange(fn(player, oldId, newId))`
- `activeAbilities(player)` -> the 1-2 active ability defs the player may use now (free will aware);
  `passiveAbility(player)` -> def | undefined (only once unlocked)
- `emitClassEvent(player, type, data)` / `onClassEvent(fn)` - ABILITIES emits "ability" when one is used.
Storage: player dynamic property via core/db.js getPlayerData/setPlayerData, key "cls".
Paid unlock: player tag `classes:<id>` (given by `/classgive <player> <class>`, admin, or a store plugin's console command).

## Shared rules
Follow the pack's conventions: core/cmd.js `command()`, core/ui.js `menu/modal/confirm/flow`, core/money.js,
core/events.js `safe/every/warnThrottled`, core/modules.js `registerModule`, core/reset.js `addResetPart`.
Button lines <= 24 visible chars. No world access at module top level (init in module init()). Never act
inside a before-event (defer with system.run). Check the REAL typings in check/node_modules/@minecraft/server.
Files < 500 lines. Run node harness/runall.mjs, sh check/check.sh (0 API-relevant), node harness/guard.mjs (0).
Never put JavaScript inline on a command line (no node -e) and never use ">" in shell commands.
Do NOT run install.mjs.

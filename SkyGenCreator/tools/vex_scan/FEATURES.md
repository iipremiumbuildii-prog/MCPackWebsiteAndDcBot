# Vex Essentials (paid, V5.9.9) — feature inventory and SkyGen Creator gap table

Clean-room notes: every line below describes behaviour in our own words. No Vex code is copied here,
and none should be. Short UI labels and command names are quoted only so a feature can be identified.

## How this was read, and what could not be read

- The pack folder `behavior_packs/VEX-ESSENT(1)/VEX ESSENTIALS BP V5.9.9/` holds **scripts only**: no
  manifest, no items, no entities, no resource pack, no lang files. There are 166 `.js` files.
  - 26 are empty.
  - About 120 are **AES-encrypted binaries**. They include every file under `Plugins/*`, the
    `Utilidades/commands/*` files and `cmdHandler.js`. They were **not decrypted**; only their file names were used.
  - The live code is one 9.7 MB bundle (`scripts/scripts/items/items/.main.js`, started by `loader.js`).
    It is string-array obfuscated. Its string table was parsed as data by `tools/vex_scan_decode.mjs`,
    which never evaluates bundle code, so labels, setting keys and defaults could be read.
    Extracts are in this folder: `strings_resolved.txt`, `commands.txt`, `objects.txt`, `scriptevents.txt`.
- **Blind spots.** The bundle carries the setup UIs, default configs and icon lists for the modules below,
  but their runtime (the code that actually does the thing) is missing. They are described from config and
  setup screens only:
  - Auction House, Backpacks, Blackjack, Mines game, Towers, Daily Rewards (runtime), Graves, InvSee,
    Land Claims, Magic Crates (opening), Music Box, Factions menus, Player Kits, Launchpads,
    Chest Builder, KOTH, Versus.
  - The **chat "-command" dispatcher** is also missing. The core command list below comes from the
    command-toggle table plus the `vex:*` script-event handlers.
- Most player-facing text is lang keys (`%vex.bank.deposit.title` …). The lang files are missing, so the
  meaning of those screens is inferred from the key names.
- **API note for us.** Vex runs on beta APIs:
  - `world.beforeEvents.chatSend` — not in stable 2.1.0, and still only in an example comment in the
    2.10.0 typings.
  - `@minecraft/server-admin` transfer.
  - An Endstone (BDS plugin) bridge for IP, ping, XUID, OS, toasts and boss bars.

  Everything chat-based is marked **blocked** below. Without `chatSend` a script cannot read, reformat,
  mute or filter chat.

---

## 1. Vex feature inventory

Format: **feature** — what it does · how it is used · settings it exposes.
Default chat prefix is `-`. Most menus also open via `/scriptevent vex:<id>`.

### Chat, ranks, chat formatting
- **Chat ranks / chat format** — rewrites every chat line with rank, name, time and message.
  - Placeholders: `$rank $player $msg $hp $level $job $hour`, faction fields, `%score%`, `&score&`.
  - Used: always on. Settings: chatRanks, chatFormat, defaultRank, timeZone.
- **Chat cooldown and anti-spam** — refuses messages sent too fast, and repeats of the same message.
  Settings: chatCooldown (seconds).
- **Banned words** — a word list. Hits are censored, or the sender is banned or kicked.
  - An optional "censorship bypass" cipher lets staff say listed words.
  - Settings: bannedWords, action (ban/kick), censorshipBypass.
- **Anti-ASCII** — non-admins cannot send characters outside normal Latin/Cyrillic text. Toggle.
- **Chat emojis** — `:name:` becomes a glyph in chat.
  - A player emoji list opens with `-emojis`. Admins add or delete emojis (name + pasted glyph) in setup.
  - "gg" becomes a styled "GG!".
- **Staff chat and faction chat** — separate channels, chosen by tag.
- **Ranks manager** — admin menu. Adds a rank tag (display name + colour from a palette) or removes one.
  Chat and nametags read it.
- **Nametag formatter** — the nametag shows rank, name, HP, CPS, money and faction.
  Settings: customNameTag, nameTagFormat, defaultNameColor.
- **Nicknames** — `-name` (vex:editname) adds, removes, sets or clears a player's display names.
- **Chat bot / "rude mode"** — joke auto-replies and insult messages. Toggles.

### Moderation, staff tools
- **Ban system** — admin menu to ban an online player or an offline one found by name search.
  - 9 preset reasons. Duration in hours, days, weeks or months, or permanent.
  - Ban list, unban menu, auto-unban on expiry.
  - Banned players are kicked on join with a 5-line template (`$admin $date $reason $time`).
  - Settings: BanMSG lines, ban-menu permission tags.
- **Hard-coded global ban list** — a few player names are kicked on sight ("globally banned"). Vendor behaviour.
- **Kick** — from the ban menu, plus kicks from banned-word hits.
- **Mute** — player mute and world mute (only admins can talk). Admin menu. Relies on chat interception.
- **Freeze** — freeze or unfreeze a player (input permissions locked, message shown). Admin menu.
- **Vanish** — invisibility effect on or off for staff. Admin menu.
- **InvSee** — open another player's inventory.
  - Used with a configurable item (heart of the sea) or `-invsee`.
  - Settings: item id, permission tags (Admin, Support, Helper), command name/aliases.
- **Ender chest clear** — `-echest <player>` wipes a player's ender chest.
- **Punish** — joke punishment (levitate, then explosion sound) on target players via scriptevent.
- **Clear chat** — pushes blank lines to clear everyone's chat.
- **Logs** — join log, command log, chat log databases.
- **CPS limiter** — above the max clicks per second, the player gets weakness.
  Settings: cpsMax, weakness seconds. Part of PvP Essentials.
- **Maintenance / dev mode** — `-maintenance on/off`. Non-admins are kicked with a message.
- **Admin menu** — opened with a nether star or `-admin`. Sections: Ban, Utilities, Ranks, Members,
  Vanish, Mute, Freeze, Settings, Credits. Each section is gated by its own list of permission tags.
- **Members / last seen** — paged list of every player who ever joined, with join date and "last seen X ago".
  Admins can list or delete the DB. Commands: `-members`, `-lastseen`.
- **TPS / debug overlay** — action-bar readout: TPS, entity count, players, items on ground, tick,
  objectives, dynamic-property count, DB size (`-tps`, `vex:debug`).
- **Debug stick** — rotates a block's facing; inspects a container's block data.
- **Dimension TP tool** — `vex:dimension` moves listed entities to a dimension and position (admin/scripting).

### Economy
- **Money** — a scoreboard currency (default objective `money`) with a symbol.
  Money format `&score&` in placeholders.
- **Bank** — deposit, withdraw, transfer to another player (with a greeting note), and a transaction log.
  Used from the menu or `-bank`.
- **Money transfer** — pay another player (vex:moneytransfer).
- **Jobs** — five jobs: Miner, Hunter, Lumberjack, Farmer, Fisherman.
  - Players earn job XP and levels from listed blocks, mobs, logs, crops (with max growth state) or fish.
  - Each level-up pays money that grows by a percentage, runs per-level commands, and shows a message.
  - Players join or quit from a menu. Admin editors per job.
  - Settings: moneyPerLevel, multiplyReward %, job tags, cmdsPerLevel.
- **Player level / XP** — a level-and-XP track shown as `$level $xp/$maxxp`, fed by jobs and the shop.
- **Redeem codes** — admin-made codes run commands and play a sound and message, one-time or reusable.
  Players enter them via `-redeem`.
- **Repair** — repair the held item or all equipment for a cost (`-repair`). Setting: repairCost.
- **Smelt** — smelt raw ores in your inventory into ingots for a cost (`-smelt`). Setting: smeltCost.
- **Kill economy** (PvP Essentials):
  - Killer gets XP (min/max) and money (min/max), or steals a % of the victim's money.
  - Kill-streak tracked.
- **Bounties** — put money on a player, top-bounties list, paid out on kill (`-bounty`, menu).

### Shop and sell
- **NPC Shop (ShopUI)**:
  - Admins spawn shopkeeper NPCs (about 20 skins) and tag each one with shop categories.
  - Category: name + texture.
  - Item: texture, currency objective + symbol, min stack, buy cost, sell price, data value, XP cost.
  - The item screen has an amount picker and buy/sell choice. When the item has a sell price it also has
    a **"Sell all" toggle, which sells every unit of that item you carry**.
  - Items with durability cannot be sold.
- **Server menu** — a menu item (ender eye "VEX UI", lock mode, keep on death) opens the main menu with
  fixed feature buttons plus admin-made **custom buttons**. Custom buttons run command lists, can
  require tags, and have custom icons.
- **Icon editor** — every button icon in every built-in menu can be changed in setup.

### Auction house / player market (runtime not in bundle)
- **Auction House**:
  - Players list items for a price or for bids, and see "my sales".
  - Vaults hold money, items and bids. Expired or failed sales can be recovered.
  - Opened from an NPC or `-ah`.
  - Settings: min/max price, commission %, max and default auction hours, auctions per player,
    max auctions, bids on/off, max bid, excluded items, random icons.

### Land protection
- **Land Claims** (runtime not in bundle) — chunk claims bought with money.
  - Max claims per player, TP to a claim after a delay, adjacent-only rule.
  - Members add/remove, claim map, border particles, per-claim preferences, set spawn.
- **Protection Stones**:
  - Placing a tiered block (7 tiers, "Small" to "Emperor") protects a radius around it.
  - Upgrade cost per tier. Members add/remove. Hologram with owner, tier, radius and date.
  - Admin list of every player's stones with teleport and delete.
  - Settings: valid worlds, max stones per player, upgrade particle and sound, particle borders, auto clear.
  - Sold via `-stones`.
- **Protected Zones** — admin cuboids by two corners and a dimension.
  Flags: interact, destroy, build, use items, mob spawning, TNT, PvP.
- **World border** — radius from a centre, max radius, per-dimension coordinate sync, bypass tags,
  warning message near the edge.
- **Blocked dimensions** — deny entering listed dimensions (default: The End).

### Factions and clans (config visible, menus not in bundle)
- **Factions** — create (price), join, leave, invite, kick, roles (max roles, default roles), members.
  - Faction bank: deposit and withdraw limits, bank cap, optional global bank.
  - Allies, faction top, faction info, set base with TP delay.
  - **Power**: from kills, deaths and hours online, with a power cap.
  - Chunk claims cost power and money, with an optional rent system (days, price, power rent).
  - A raidable **faction safe** entity (HP, hologram). Destroying it steals a % of the bank.
  - Particle or entity borders, protected container list, faction chat.
  - Faction placeholders on the HUD and in chat.

### Teleports
- **TPA** — send, accept, decline, cancel. Separate sent and received lists.
  Warm-up with two particle effects. Blocked in combat. Setting: TPA_Delay.
- **Homes** — max homes, allowed dimensions, TP delay.
  Menu to create, remove and go (`-homes`). Admin "Player Homes Manager" to view or delete anyone's homes.
- **Warps** — GUI list. Per warp: display text, coordinates, rotation, dimension, icon, TP delay,
  optional required tag. Admin add/edit/remove.
- **Spawn** — coordinates, dimension and delay (`-spawn`). Optional TP-to-spawn on join.
- **Random TP** — area between two corners, delay, cooldown, cancel on movement (`vex:rtp`).

### Kits (runtime not in bundle)
- **Player Kits** — kits menu (`-kit`) with setup via `vex:kit setup`. Details not readable.

### Crates and keys
- **Magic Crates** — 10 key types (renamable). Keys are items given by command.
  - 10 reward sets. A reward is an item (display id, amount range, lore, enchants, glint, chance, message)
    or a command.
  - Crate hologram (`$amount x $reward`), opening particle, global and player messages.
  - Opening animations (Quick, Vortex, Showcase) and ~18 particle "halos".
  - Config reset button.

### Scoreboard and floating text
- **Sidebar**:
  - Title with animation (Wave, Blink, Shine, flat) and a title colour list.
  - Lines with ~35 placeholders: money, bank, rank, level, XP, kills, deaths, KDR, streak, CPS,
    combat timer, online, members, TPS, time, faction fields, `%score%`, blocks mined.
  - An animated divider bar. Players toggle it themselves in Settings.
- **Floating text** — Utilities > Floating Text: create at your feet (multi-line), edit text, remove.
  Also `vex:text` "Create Text". Uses a `floating:text` entity.
- **Floating leaderboards** — Utilities > Leaderboards. Built at your position from **any scoreboard
  objective**. Options:
  - money-format toggle
  - custom title using `$titulo`
  - decoration text
  - top-N slider (5–50, step 5)
  - row colour and player-name colour (16-colour palette)
  - title animation (None, Blink, Wave, Shine)
  - show-ranks toggle
  - ascending or descending order

  Removed by a remove command or menu.
- **Damage indicators** — floating damage numbers when an entity is hurt. Format `$dmg`.
- **Item-drop labels and item stacker** — merges dropped items and shows a name × amount hologram
  over the stack.
- **Mob stacker** — merges nearby identical mobs into one with an `x5 Zombie` label.
  Settings: mob list, max stack, radius, label format.
- **Stats screen** — configurable stat lines for yourself, plus "other players' stats".
- Also used as holograms: the mine reset countdown, protection-stone info, grave info, the faction safe,
  and the daily-reward NPC countdown.

### Custom commands, command helpers
- **Form Builder** — admin-made forms (id like `vex:form1`, title, body, cancel command).
  Buttons: text, icon, command, message, sound, volume, pitch. Opened by scriptevent id from
  command blocks or NPCs.
- **Item Use binder** — bind commands to the held item: on use or on hit, add or remove (`-itemuse`).
- **Lore editor** — `-lore` sets lore lines on the held item.
- **Script events** — about 60 `vex:*` ids open menus or run actions: broadcast, toast, popup, bossbar,
  transfer, fly, feed, etc. A built-in list screen shows them.
- **Broadcast / toast / popup / bossbar** — server messages by scriptevent. Toast, popup and bossbar
  need the Endstone bridge.

### Anti-cheat
- No real anti-cheat. The pieces that exist:
  - CPS limiter
  - banned-word auto-ban (the list includes hack-client names)
  - hard-coded global ban list
  - anti-ASCII

### World management and utilities
- **Mine Builder** — named resetting mines.
  - Two corners, block list with chances, reset every N seconds, reset message,
    "only refill missing blocks", hologram with countdown.
  - Enable, disable, reset now, edit, delete (`-mineb`).
- **Vein miner and tree capitator** — breaking one ore breaks the whole vein, and one log fells the tree.
  Respects fortune and unbreaking. Can pay job XP.
  Settings: ore list, log list, max blocks each.
- **Clear lag** — periodic ground-item and entity clear with a delay setting.
- **Insta-collect** — block drops go straight to your inventory. Toggle.
- **Double doors, bouncing snowballs, Java bow "ding" and crit sounds** — small quality-of-life toggles.
- **Graves** (runtime not in bundle) — on death, items go into a grave block.
  - Hologram with items, levels and time left. Expiry and owner-only protection time.
  - Quick loot, and paid teleport to your grave (cost grows with distance or dimension).
  - Optional zombie guard, death lightning, obituary book, item whitelist, keep-loot, death-coords message.
- **Backpacks** (runtime not in bundle) — item that stores 45 slots, with an item whitelist.
- **Launchpads** (runtime not in bundle) — launchpad creator.
- **Chest Builder** (runtime not in bundle) — unknown.
- **Music Box** (runtime not in bundle) — play a song from a list by item or menu. Admin song list.
- **Data backup** — save, apply or delete a snapshot of Vex's config DBs. Apply external config (EN/ES).
  "Update config" merges new keys after an update.
- **NPC spawner** — spawn decorative NPCs (builder, butcher, miner, blacksmith… skins) and remove them.
- **Fly, feed, suicide, kiss, rickroll, hangman** — perk and joke commands.
  - `-fly` toggles mayfly.
  - `-feed` has a cooldown.
  - Hangman is a chat word game with command rewards.
- **Discord** — `-discord` prints the invite link.

### Cosmetics
- Rank colours, name colours, crate halos and animations, a player "particle" toggle, chat emojis.
- **Custom Enchants** — about 45 enchants in 7 rarities (common → god), sorted by helmet, chest,
  legs, boosts and melee.
  - Examples: lifesteal, bleeding, freeze, tornado, vampire, stealer, evocation, earthquake, immortality,
    savior, rocket escape.
  - Applied via enchant mode or books, with an owner/rarity lore format.
  - Admin add/remove menu and per-enchant enable.
- **Music**, **NPC skins** as above.

### Quests and achievements
- **Quests**:
  - Event types: kill, destroy, build, consume, use, interact, emote, shoot, dimension, chat, effect.
  - Optional argument checks: tool, time limit, weather, time of day, height, biome, worn armour,
    health, near entity, moon phase, underwater, sneaking, on fire, riding, block below, no damage,
    no armour.
  - Accept, then progress bar, then claim rewards (commands).
  - Daily quota and completion limit, auto-assign, reset hour and timezone.
  - Quest NPC with animated name. Admin create/edit/delete/list. Player stats. Debug tools.
  - Uses the `vex:quest` scriptevent command set.

### Reports
- None in Vex.

### Server announcements / auto-messages
- Broadcast by scriptevent only. There is no timed auto-announcer.

### Join, leave, MOTD
- **Welcome messages** — separate chat lines for new and returning players (placeholders).
- **New player form** — a first-join form (title, body, extra line, button text) that also runs a
  command list (e.g. give starter money).
- **Farewells** — custom leave message.
- **First-time setup notice** for the owner.

### AFK
- **Anti-AFK** — kicks players idle for N seconds (default 600) with a message.

### Player info
- **Stats** — self and others; placeholders include `$kdr $kstreak $time` (join date).
- **Device, platform, OS placeholders** — names are configurable per platform.
  IP, ping and XUID come via Endstone.

### Rewards
- **Daily and weekly rewards** — reward lists (commands + message + probability), claim hour,
  weekly reset day, NPC with a countdown label.
- **Redeem codes**, **hangman rewards**, **crate rewards**, **job level rewards**, **quest rewards** — see above.

### Minigames and PvP (external modules mostly unreadable)
- **Blackjack, Mines, Towers** — gambling against an NPC croupier.
  Currencies, min/max bet, perks (bomb suit, double money, lucky glimpse…), per-round multipliers.
- **KOTH** ("Ultimate KOTH") and **Versus** (duels and sumos) — setup buttons only.
- **PvP Essentials**:
  - anti combat-log (die on logout; in/out messages and sounds; players-only option;
    no elytra in combat)
  - fast totems, "no focus" HP regen, CPS limit, custom knockback %
  - ender pearl, golden apple and enchanted golden apple cooldowns
  - kill XP, money and steal

---

## 2. Gap table — Vex feature vs SkyGen Creator

`have` = we cover it (our equivalent named) · `partial` = what is missing · `missing` ·
**blocked** = needs a beta API we deliberately do not use.

| Area | Vex feature | Status | Our equivalent / what is missing |
|---|---|---|---|
| Chat | Chat ranks and format | missing (**blocked**) | No `chatSend` in stable. Our rank shows on the nametag only (eco/ranks.js). |
| Chat | Chat cooldown and anti-spam | missing (**blocked**) | — |
| Chat | Banned words and auto-punish | missing (**blocked**) | — |
| Chat | Anti-ASCII | missing (**blocked**) | — |
| Chat | Chat emojis | missing (**blocked**) | A glyph picker form is possible; inline chat replacement is not. |
| Chat | Staff chat, faction chat | partial | Team chat via `/team chat` + GUI modal (social/teams.js). No staff channel. |
| Chat | Ranks manager | have | Rank ladder: prefix, cost, sell multiplier, set a player's rank (eco/ranks.js, `/ranks`, `/rankup`). Vex ranks are cosmetic tags only. |
| Chat | Nametag formatter | partial | Nametag = rank prefix + team tag + name. No template with HP/money lines. |
| Chat | Nicknames | missing | — |
| Moderation | Ban menu (reasons, durations, offline ban, list, unban, auto-expire, message) | missing | Feasible on stable: kick on join. |
| Moderation | Kick menu | missing | Vanilla `/kick` only. |
| Moderation | Mute / world mute | missing (**blocked**) | Needs chat interception. |
| Moderation | Freeze | missing | Stable `InputPermissionCategory` makes it feasible. |
| Moderation | Vanish | missing | — |
| Moderation | InvSee | missing | Read-only view is feasible from the inventory component. |
| Moderation | Ender chest clear | missing | By command; contents cannot be read in stable. |
| Moderation | Logs (join, command, chat) | missing | Chat log is blocked; join and command logs are feasible. |
| Moderation | Maintenance mode | missing | — |
| Moderation | Admin menu with per-section tag permissions | partial | Admin panel (`/sgadmin`) + Staff screen (admin/builder tags). No per-section permissions. |
| Moderation | Members list / last seen | missing | `joins` stat exists; no offline roster or last-seen. |
| Moderation | TPS / debug overlay | missing | — |
| Moderation | CPS limiter, global ban list (anti-cheat bits) | missing | No anti-cheat of any kind. |
| Economy | Scoreboard money | have | core/money.js + mirrored `sg_money` objective. `/bal`, `/pay`, `/eco`, `/baltop`. |
| Economy | Bank (deposit, withdraw, transfer, log) | partial | social/bank.js: deposit, withdraw, **interest** (Vex has none), admin set. No bank transfer, no log. |
| Economy | Money transfer | have | `/pay`. |
| Economy | Jobs (5 jobs, levels, pay per level) | missing | — |
| Economy | Player level / XP track | missing | We have gen levels, not player levels. |
| Economy | Redeem codes | missing | — |
| Economy | Repair / smelt paid commands | missing | — |
| Economy | Kill economy (XP, money, steal %) | partial | `killReward` + `deathLossPercent` (world/combat.js). No steal-from-victim, no XP. |
| Economy | Bounties | have | pvp/bounties.js (`/bounty`, `/bounties`, menu). |
| Shop | NPC shop | partial | Menu shop with categories, entries (amount, price, name, lore, enchants) and buy-any-block browser (eco/shop*.js). **No NPC shopkeepers**, no per-item currency, no XP price, no buy-back in the shop UI. |
| Shop | **Sell all** | have (ahead) | `/sell hand\|all`, `/sellall`, `/worth`, **sell wand on any container**, rank × booster multipliers, gen-only selling rule, `/setprice`, admin Prices editor. Vex only has a per-item "sell all of this item" toggle in its NPC shop. |
| Shop | Server menu with admin-made custom buttons | partial | `sg:menu` player menu grouped by module. Admins cannot add their own command buttons. |
| Shop | Icon editor for every menu | missing | Low value. |
| Market | Auction house | missing | — |
| Land | Land claims (chunk, bought) | partial | Plots: admin-laid spaces, portable player plots with trust (plots/*). No free-form self-claims — right for SkyGen. |
| Land | Protection stones | missing | Plots cover the use case. |
| Land | Protected zones | have | Zones + `/rg` regions: build, interact, containers, pvp, hurt, explosions, gens, enter/leave messages (world/zones*.js). Missing a **mob-spawning** flag. |
| Land | World border | missing | — |
| Land | Blocked dimensions | missing | — |
| Teams | Factions | partial | Teams: create, invite, accept, deny, leave, kick, disband, info, list, home, chat, tag, max size, create cost, friendly fire, team leaderboard (social/teams*.js). Missing roles, team bank, allies, team claims, power, raid/safe. |
| Teleport | TPA | have | `/tpa`, `/tpahere`, `/tpaccept`, `/tpdeny`, GUI, cooldown, warm-up, combat block (social/tpa.js). |
| Teleport | Homes | partial | `/sethome`, `/home`, `/delhome`, `/homes`, max homes, warm-up (world/warps.js). No per-dimension rule, no admin view of others' homes. |
| Teleport | Warps GUI with icons, rotation, per-warp delay, required tag | partial | Name-only warps, global warm-up. No icon, text, rotation or tag lock. |
| Teleport | Spawn | have | `/spawn`, `/setspawn`, first-join TP, respawn-at-spawn toggle. |
| Teleport | Random TP | missing | Low value in void worlds. |
| Kits | Player kits | have | Kits with cooldown, cost, one-time, rank gate, starter kit, GUI (world/kits.js). |
| Crates | Crates and keys (10 keys, reward sets, chances, commands, holograms, animations) | missing | — |
| Scoreboard | Sidebar | have / partial | Scoreboard Creator: presets, ~55 placeholders incl. `{score:<obj>}`, `/hud` toggle, vanilla sidebar modes (hud/*). **No animated title** (Vex: wave, blink, shine). |
| Floating | Floating text | have | `/holo create\|edit\|move\|delete\|list` + admin GUI (world/holograms.js). |
| Floating | Floating leaderboards | partial | 4 fixed boards (money, kills, mined, playtime), 1–25 rows, fixed style. Missing: **any objective**, custom title and colours, asc/desc, animation, rank prefix, gens/networth boards. |
| Floating | Damage indicators | missing | — |
| Floating | Item stacker + drop labels | missing | — |
| Floating | Mob stacker | missing | — |
| Stats | Stats screen, others' stats | have | `/stats [player]`, `/top`. |
| Custom | Form builder | missing | — |
| Custom | Item-use command binder | missing | — |
| Custom | Lore editor | missing | — |
| Custom | Script-event API for command blocks | partial | Our slash commands are callable, but there are no scriptevent ids for opening menus. |
| Custom | Broadcast / toast / bossbar | missing | Broadcast is feasible; toast and bossbar need Endstone. |
| World | Mine builder (resetting mines) | missing | We have public gens + WorldEdit patterns, but no timed area refill. |
| World | Vein miner / tree capitator | missing | Risky with gens. |
| World | Clear lag | missing | — |
| World | Insta-collect | partial | `genDropsToInventory` for gen drops only. |
| World | Double doors, snowball bounce, Java sounds | missing | Low value. |
| World | Graves | missing | — |
| World | Backpacks | missing | — |
| World | Launchpads | missing | — |
| World | Music box | missing | Low value. |
| World | Config backup / apply / languages | missing | No backup snapshot, no EN/ES switch. |
| World | NPC spawner | missing | — |
| Perks | Fly, feed, suicide | missing | Fly could be a rank perk. |
| Cosmetic | Custom enchants | missing | — |
| Cosmetic | Crate halos, particle toggle | missing | — |
| Quests | Quest system | missing | — |
| Join | Welcome messages (new vs returning) | partial | One welcome line on join (menus.js). No new-vs-returning text, no placeholders. |
| Join | New-player form + commands | partial | Rules prompt until accepted (social/rules.js), starter kit, setup wizard for admins. No custom form or command list. |
| Join | Farewell message | missing | — |
| AFK | Anti-AFK kick | missing | We have the opposite: an anti-idle nudge (world/antiidle.js). |
| Info | Device / platform placeholders | missing | Stable `clientSystemInfo` can give platform. |
| Rewards | Daily rewards | partial | Daily money + streak + cap (social/daily.js). No weekly, no item/command reward lists, no NPC. |
| Minigames | Blackjack, mines, towers gambling | missing | — |
| Minigames | KOTH | missing | — |
| Minigames | Duels / sumo | partial | Duels with arenas, wagers, kit or own gear (pvp/duels.js). No sumo mode. |
| PvP | Anti combat-log | have | world/combatlog.js: drops items, credits the tagger, night/always/off. |
| PvP | Combat tag, no elytra in combat | partial | Tag + teleport block. No elytra block. |
| PvP | Pearl, gapple cooldowns; custom KB; fast totems | missing | — |

**Where we are ahead of Vex** (nothing to copy; keep):
- gens (eggs, levels, storage, auto-miners, droppers, trust)
- the full WorldEdit suite (49 commands)
- portable plots
- sell wand, multipliers and boosters
- rank-up economy
- bank interest
- duels with wagers
- Scoreboard Creator presets
- setup wizard
- stable-API-only (Vex needs beta APIs and Endstone)

---

## 3. "And more" — in neither pack, valued by SkyGen owners

1. **Auto-sell chests / sell hoppers** — a placeable chest that sells its contents on a timer to the owner.
   Pairs with gens and droppers.
2. **Prestige / rebirth** — reset rank and money for a permanent sell or gen multiplier and a prestige tag.
3. **Server events** — timed "Double Drops", "Gen Frenzy" (faster regrow) or "Sell Boost" events,
   announced server-wide, runnable on a schedule.
4. **Scheduled auto-broadcasts / tips rotation** — admin list of messages sent every N minutes.
5. **Player reports + staff dashboard** (LeafEssent) — report a player or bug from a form; staff see,
   claim and close them.
6. **Warnings with escalation** (LeafEssent) — warn, then auto-mute or tempban after N warnings.
   History per player.
7. **Player shops** (LeafEssent) — chest or menu shops run by players, with a featured list and sales
   leaderboard. Lighter than a full auction house.
8. **Player warps** (LeafEssent pwarp) — players publish a warp to their plot or shop. Paid, rank-limited.
9. **Suspicious-earnings / x-ray style alerts** (from LeafEssent's x-ray detector) — flag money-per-minute
   or rare-ore spikes to staff. A cheap anti-dupe and anti-exploit net.
10. **Chest locking** (LeafEssent) — lock a container to owner and team outside plots.
11. **Playtime milestones and achievements** — rewards at 1h, 10h, 100h and for gen milestones
    (first diamond gen, 100 gens).
12. **Island / plot value top** — networth leaderboard counting gens and plot value, not just cash.
13. **Coinflip / lottery** — player-vs-player money sinks. Simpler than Vex's casino NPCs.
14. **Safe trade menu** — two-player trade window with confirm on both sides.
15. **Economy audit log** — every pay, sell, shop buy and admin `/eco` change, searchable by player.
16. **Envoys / airdrops** — timed loot drops at spawn or a PvP zone.

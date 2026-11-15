# /generate redeem codes - shared spec (bot agent + game agent code against exactly this)

Owner request (2026-10-03, verbatim): "now for the discord bot add in a feature so that a staff member can do
/generate *Prompt* and it will generate a code that works in the minecraft pack so if someone buys something an admin
can generate a code for the player to redeem"
Owner's answers: prompt = a SIMPLE PARSER, no AI. Who can redeem = staff choose each time (optional `for:`; empty =
anyone, single use by default).

## Discord (bot agent) - discord-bot/
- `/generate prompt:<text> [for:<member or MC name>] [uses:<1-100, default 1>] [expires:<e.g. 30m 12h 7d, default 30d>] [note:<text>]`
  staff only (same staff check as /give). `for:` takes a linked Discord member OR a typed MC name.
- Prompt grammar (case-insensitive, tokens separated by spaces or commas; several tokens = one code with all rewards):
  - `money:50000` | `money:50k` | `money:1.5m`  -> money (whole dollars, max 1,000,000,000)
  - `rank:VIP` -> chat rank by name (the game checks it exists)
  - `item:diamond` `item:minecraft:diamond x3` `item:diamond*3` `item:sg:summon_wraith x1` -> item id (no namespace = minecraft:), count 1-6400
  - `key:<crate id or name> x2` -> crate keys
  - `package:<name>` -> an in-game Discord Link package (autocomplete from the last packages event)
  - donation packages in words (CONTRACT v3, discord/redeem-products.js): `hollowborn class` | `class galeborn` |
    `galeborn` | `class:starwright` | `donator 2` | `donator III package` | `donator:1` -> sent as
    `{ kind: "package", package: "class_<id>" | "donator_N" }` (only those 6 ids; an unknown class or tier is refused).
    A count right after one is its uses (`class galeborn x3` = 3 uses); the prompt may also say `3 uses`, `for Steve`,
    `expires 7d` (the same as the options; saying one differently in both is refused). Never with money or crate keys.
  - anything else -> a clear ephemeral error naming the bad token and showing the grammar.
- Flow: parse -> preview embed (rewards, for, uses, expiry) with Confirm / Cancel buttons (only the staff member who
  ran it can click, 2 min) -> on Confirm the bot makes the code (format `SG-XXXX-XXXX`, alphabet without 0/O/1/I/L,
  crypto random), stores it in the bot store, enqueues bridge command `code.create`, edits the reply: the code (ephemeral,
  so staff can paste it to the buyer) + status "active" when the game acks, or "queued - works as soon as the server
  syncs". Logged to the log channel WITHOUT the full code (show `SG-XXXX-****`).
- `/codes list` (open codes, newest first), `/codes info code:`, `/codes revoke code:` (sends `code.revoke`).
  When the game reports `code.redeemed`, the bot updates the code record and posts to the log channel.

## Bridge protocol additions (both sides; also check link_pack forwards new types - it should be type-agnostic; if it
whitelists types, the bot agent adds them there)
- Command `code.create` `{ id, type, by, at, code, rewards: [Reward], forPlayer?: { playerId?, name }, uses, expiresAt (unix ms), note? }`
  Reward = `{ kind: "money", amount }` | `{ kind: "rank", rank }` | `{ kind: "item", item, amount }` | `{ kind: "key", crate, amount }` | `{ kind: "package", package }`
  | `{ kind: "classunlock", class }` (a paid class only; both sides accept it, /generate never sends it - it sends the class_<id> package).
- Command `code.revoke` `{ id, type, by, at, code }`.
- Event `code.redeemed` `{ id, type, at, code, playerId, name, usesLeft }`.
- Both answer/ack via the normal `cmd.result` (create: ok / failed with a reason such as unknown rank/package/crate).

## Game (game agent) - BP/scripts/discord/
- Store "discord_codes": code -> { rewards, forPlayer, uses, usedBy: [playerId], expiresAt, note, by, createdAt, revoked }.
  Validate on code.create (known rank/package/crate/item; reject with a reason); dedupe by command id like other commands.
- `/redeem <code>` (if `/redeem` is already taken by another module, use `/claimcode` and say so) + a "Redeem Code" button
  next to "Link Discord" in the player menu (modal with a text field). Case-insensitive, dashes optional.
- Checks at redeem time, in this order: lockout (5 wrong codes / 10 min, like crates/codes.js) -> exists and not revoked ->
  not expired -> uses left -> `forPlayer` matches (playerId if known, else name ignoring case) -> this player has not
  already used it -> count the use and SAVE -> then give rewards (money core/money.js, rank social/chatranks.js, items with
  spawnKeptItem on a full inventory, crate keys via crates/keys.js, package via the existing package delivery) -> chat line
  listing what they got -> event `code.redeemed`.
- Works with no Discord link connected (codes already synced keep working). Admin screen: Discord Link > Codes (list,
  details, revoke). Reset part covers per-player used-code bookkeeping only if that exists per player.

## Rules
- Tests: bot `npm test` (parser cases, preview/confirm/cancel, permissions, revoke, redeemed updates; extend the e2e test:
  /generate -> code.create -> /redeem in game -> rewards applied once -> code.redeemed back in the bot); game
  harness/tests/scenario.discord_codes.test.mjs (every check branch, every reward kind, double redeem, for-player, expiry,
  lockout, full inventory, works offline). Run node harness/runall.mjs (ALL), sh check/check.sh, node harness/guard.mjs.
- Files < 500 lines; never put JavaScript inline on a command line (no node -e); never use ">" in shell commands; do NOT
  run install.mjs; never open or print discord-bot/.env. Project root C:\Users\Jordan\SkyGenCreator\.
- Button/form text rules in game: button lines <= 24 visible chars, no §0/§8 in form text.

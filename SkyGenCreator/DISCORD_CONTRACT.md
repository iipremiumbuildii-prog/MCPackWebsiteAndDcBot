# Discord bot + Minecraft link - shared contract (every agent of this round codes against exactly this)

Owner request (2026-10-03, verbatim): "now I need a discord bot, use my screen to make it, its going to need to have
rvc so you will need to add that to the code and in the main pack I also want to be able to ban people from discrd
and people should be able to use /connect and get a code that they can type into minecfraft that "links" their
accounts so if they buy something I can /give them stuff from discord it has to be good"
Owner's answers: "rvc" = RCON (the bot sends commands into the Minecraft server); the Minecraft server is a Bedrock
Dedicated Server (BDS) at a hosting company; the bot runs on a bot host / VPS. "it has to be good": secure,
reliable (nothing lost, nothing applied twice), clear for players, tested.

## The three parts
1. BOT - `discord-bot/` (Node.js >= 20, discord.js v14, ESM). Runs on a VPS. Slash commands, account links, a
   delivery/command queue, Discord logs, and the BRIDGE HTTP endpoint the BDS polls.
2. LINK PACK - `link_pack/` ("SkyGen Discord Link" behavior pack, scripts only, installed ONLY on the BDS next to
   SkyGen Creator). Depends on @minecraft/server, @minecraft/server-net and @minecraft/server-admin (BDS-only
   modules). It is the network layer: every `pollSeconds` (default 2) it POSTs queued game events to the bot and
   receives queued commands, and relays between the bot and the main pack with script events.
3. MAIN PACK module - `BP/scripts/discord/` in SkyGen Creator. Owns all game logic: link codes, deliveries
   (with offline queue + dedupe), packages, bans/kicks, chat bridge, console commands. It never imports
   server-net (the main pack must keep working on normal worlds and Realms); without the link pack it says
   "Discord link isn't set up on this server".

## Bridge protocol (BOT <-> LINK PACK), HTTP
- One endpoint: `POST {BRIDGE_URL}/bridge/v1/sync`. Body JSON `{ server: <serverId>, seq, events: [Event], acks: [cmdId] }`.
  Response JSON `{ commands: [Command], pollSeconds?, config? }`.
- Auth both ways (signature scheme 2): HMAC-SHA256 with the shared secret. Request headers `X-SG-Time` (unix ms),
  `X-SG-Nonce` (16 hex), `X-SG-Sig` = hex HMAC(secret, `sgreq\n${time}\n${nonce}\n${rawBody}`). The bot rejects if
  |now-time| > 60 s, a nonce is reused within 5 min, or the signature is wrong (constant-time compare) -> 401
  `{ error: "unauthorized", reason }`, reason = `headers` | `skew` | `signature` | `replay` | `old_scheme` (right secret,
  old scheme-1 format = an outdated link pack). Only requests that FAIL authentication are rate limited and counted
  towards the 5-minute block (429 + Retry-After); a correctly signed request always gets through. The bot signs only
  its 200 replies to authenticated requests: `X-SG-Sig` = hex HMAC(secret, `sgres\n${time}\n${nonce}\n${requestNonce}\n${replyBody}`),
  requestNonce = the request's X-SG-Nonce exactly as sent (so a reply can't be swapped or reflected), and the bot marks
  its own reply nonce as used. Every reply body is ASCII-only JSON (chars >= 0x7f as \uXXXX) and every 2xx reply
  carries `commands` (at least `[]`). The link pack drops an unsigned/bad/replayed/stale reply whole (a failed sync);
  4xx/5xx replies are unsigned and only choose the console hint.
- Secret + URL live in the BDS config, never in a pack: `config/<link pack BP uuid>/variables.json`
  `{ "bridge_url": "https://...", "bridge_secret": "...", "server_id": "main" }` read with @minecraft/server-admin
  `variables.get()`; and `config/default/permissions.json` (or the per-pack one) must allow
  "@minecraft/server-net" and "@minecraft/server-admin". The README gives exact files.
- Delivery semantics: every Command has a unique `id` (UUID). The bot re-sends a command until it is acked; the
  main pack remembers the last 1000 applied ids (Store) and acks duplicates without applying them again. Commands for
  OFFLINE players are accepted and parked by the main pack (acked as `queued`); a later Event reports `delivered`.
- Size: keep each script-event message <= 2000 chars (chunk if needed); at most 25 commands per sync.

### Command (bot -> game) `{ id, type, by, at, ...fields }`
- `link.result` `{ code, playerId, ok, discordTag?, error? }` - answer to a `link.request` event.
- `give.item` `{ target, item, amount, name?, lore? }`; `give.money` `{ target, amount }`; `give.rank` `{ target, rank }`;
  `give.package` `{ target, package }`. `target` = `{ playerId?, name }` (from the link, or a typed MC name).
- `mod.ban` `{ target, seconds (0 = permanent), reason }`, `mod.unban` `{ target }`, `mod.kick` `{ target, reason }`.
- `console` `{ command }` - RCON: run one command as the server (admin-only on Discord; logged in both places).
- `chat` `{ author, text }` - Discord -> game chat bridge (plain text only, colour codes stripped, length capped).
- `unlink` `{ playerId }`; `packages.list` `{}` (the game answers with a `packages` event).
- `inv.see` `{ target }` - /invsee (2026-10-04, see the section at the end): the game answers with an `inv.data` event, then the
  usual `cmd.result`.
### Event (game -> bot) `{ id, type, at, ...fields }`
- `link.request` `{ code, playerId, name }` (a player typed /link CODE).
- `cmd.result` `{ cmdId, ok, status: "done" | "queued" | "delivered" | "failed", detail }`.
- `chat` `{ name, text }`, `join` / `leave` `{ name, playerId, quiet? }` (quiet: true = only keep the bot's copy of the
  name current, never posted), `ban` / `unban` (bans made in game, for the log),
  `status` `{ online: [names], max?, tps? }` (every 30 s), `packages` `{ list: [{ id, name, about }] }`,
  `inv.data` (the answer to `inv.see`, below).

## Script events (LINK PACK <-> MAIN PACK), same world
- Game -> link pack: `system.sendScriptEvent("sglink:out", JSON.stringify(Event))`.
- Link pack -> game: `system.sendScriptEvent("sg:discord", JSON.stringify(Command))`.
- Link pack heartbeat so the main pack knows the bridge exists: `sg:discord` `{ type: "hello", version, ok, lastSyncMs }` every
  10 s; the main pack shows "Discord: connected / not connected" in its admin screen.
- Both sides validate every message (type, field types, lengths) and ignore anything malformed.

## Bot features (Discord)
- Members: `/connect` (ephemeral 6-char code, no look-alike chars, valid 10 min, one active per user, rate limited;
  explains "type /link CODE in Minecraft"), `/unlink`, `/whois` (self; staff: anyone), `/status`, `/online`.
- Staff (role from config / Manage Server): `/give item|money|rank|package` (member or MC name, autocomplete for
  packages), `/mcban`, `/mcunban`, `/mckick`, `/console` (admin role only), `/delivery status|list|cancel`,
  `/setup` (log channel, chat-bridge channel, staff role, linked role), optional ban sync (Discord ban -> ban the
  linked MC account; toggle).
- Logs: every staff action, delivery result, link/unlink and ban to the log channel (embeds). Linked role given on link.
- Storage: a small durable store (JSON with atomic write + backup, or SQLite if it installs cleanly on common hosts):
  links, codes, command queue, settings, nonce cache. Restart-safe.
- Ops: `.env.example` (DISCORD_TOKEN, CLIENT_ID, GUILD_ID, BRIDGE_SECRET, PORT, BRIDGE_PATH_PREFIX...), README (create the
  app, invite, deploy on a VPS with pm2 or Docker, HTTPS with Caddy, BDS setup), Dockerfile, pm2 ecosystem file,
  `npm test` (node:test) with no network and no real Discord.
- Secrets: never logged, never committed; `.gitignore` covers .env and data/.

## Main pack features (BP/scripts/discord/)
- `/link <code>` command + "Link Discord" button in the player menu (Money & Ranks or Profile - wherever account things
  live) with a code text field; shows linked status and Unlink.
- Deliveries: apply give.* / mod.* / console / chat commands; offline targets parked in a Store and delivered on join
  with a chat line; inventory full -> drop at feet with spawnKeptItem (world/vanish_items.js) so it never vanishes;
  money via core/money.js; ranks via social/chatranks.js; bans via staff/punish.js (works offline by name).
- Packages: admins define named bundles in game (Admin > Server & Setup > Discord Link > Packages): items (from hand),
  money, ranks, crate keys, commands. The bot lists them for autocomplete.
- Admin screen: connection status, Packages, Settings (chat bridge on/off both ways, join/leave log, delivery message),
  Pending deliveries, Linked players. /discord command for admins (status).
- Reset part "discord" (links + pending).

## Owners (never edit another agent's files)
- BOT-CORE: discord-bot/src/bridge/**, discord-bot/src/store/**, discord-bot/src/config.js, discord-bot/src/index.js,
  discord-bot/package.json, Dockerfile, ecosystem, .env.example, .gitignore, discord-bot/test/bridge*.test.js, store*.
- BOT-COMMANDS: discord-bot/src/commands/**, discord-bot/src/discord/** (client, embeds, logs, permissions,
  register-commands script), discord-bot/test/commands*.test.js, discord-bot/README.md.
- LINK-PACK: link_pack/** (manifest with new UUIDs, scripts, a tiny own test harness), tools/build_link_pack.mjs
  (-> SkyGenDiscordLink.mcpack).
- GAME: BP/scripts/discord/**, harness/tests/scenario.discord*.test.mjs, one import line in main.js, menu entries
  (menus_admin.js / core/playermenu.js - re-read right before a minimal edit; the anti-cheat workflow is editing
  BP/scripts/anticheat/** and may touch menus_admin.js / main.js too).

## Rules
- Bedrock 1.26.52; main pack @minecraft/server 2.11.0-beta; link pack: the matching beta @minecraft/server-net /
  server-admin versions (check npm for the 1.26.5x builds and put their typings under link_pack/check).
- Files < 500 lines; tests red-then-green; never put JavaScript inline on a command line (no node -e); never use ">" in
  shell commands; do NOT run install.mjs. Project root C:\Users\Jordan\SkyGenCreator\.
- Minecraft usage guidelines: the bot only delivers what staff choose; nothing in code encourages selling in-game
  currency for real money.

## Final notes

### LINK-PACK (link_pack/, built by tools/build_link_pack.mjs -> SkyGenDiscordLink.mcpack)
- Manifest: header uuid `ed60e736-3bbd-41ef-8f39-13bc7893459a`, script module uuid `6b12ed4f-e0c2-481c-ba53-7aac9eb9c346`,
  min_engine_version [1, 21, 100] (same as SkyGen); deps `@minecraft/server` 2.11.0-beta, `@minecraft/server-net`
  1.0.0-beta, `@minecraft/server-admin` 1.0.0-beta (npm 1.0.0-beta.1.26.52-stable; typings in link_pack/check).
- CORRECTION to "Secret + URL" above: BDS names the per-pack config folder after the **script module** uuid (Microsoft
  docs), so the files are `config/6b12ed4f-e0c2-481c-ba53-7aac9eb9c346/variables.json` and `.../permissions.json`
  (`{"allowed_modules": ["@minecraft/server", "@minecraft/server-net", "@minecraft/server-admin"]}`). Put variables.json
  there, not in config/default, so no other pack can read the secret.
- variables: `bridge_url` = base URL (the pack appends `/bridge/v1/sync` unless already there; a path prefix is kept;
  must be https://, except http:// to this machine (localhost, 127.x, [::1]); plain http to another host is refused
  unless `"allow_http": true` is also set, then it warns), `bridge_secret` (the bot's rule: trimmed with a warning, no
  spaces inside, 32-256 chars, placeholders refused; README: `openssl rand -hex 32`, same value as BRIDGE_SECRET),
  `server_id` 1-32 `[A-Za-z0-9_-]` (default "main"). Missing/placeholder values -> console warning with the exact files,
  re-checked every 30 s, hello `ok:false`.
- Request: header names exactly `X-SG-Time` / `X-SG-Nonce` / `X-SG-Sig` + `Content-Type: application/json`. The body is
  ASCII-only JSON (every char >= 0x7f escaped as \uXXXX), so the signed bytes are unambiguous. Body =
  `{ server, seq, events, acks, meta: { version, boot, dropped, queued } }`; `meta` is informational, `seq` restarts
  at 1 when the BDS restarts (`boot` changes). Per request: <= 50 events, <= 200 acks, <= ~48 KB (smaller if BDS
  reports RequestBodyTooLarge).
- Reply: the pack accepts only HTTP 2xx carrying the three X-SG-* headers (any case), a valid HMAC over the exact
  received body (scheme 2, bound to the request nonce - see "Auth both ways" above), |now - X-SG-Time| <= 60 s and a
  nonce not seen in 5 min; anything else is dropped whole and counts as a failed sync. Always send a signed
  `{"commands": []}` even when empty; error replies (4xx/5xx) need no signature; a 429's Retry-After is honoured up to
  60 s. The bot sends ASCII-only JSON (done), so the pack hashes exactly its bytes.
  `pollSeconds` is clamped to 1..60; `config` is ignored (reserved). Only the first 25 commands are used.
- Timing: success -> next sync after pollSeconds (0.5 s when the reply had 25 commands or events/acks are still
  waiting); failure -> min(60 s, pollSeconds x 2^n) x random(0.5..1); 15 s watchdog; one request in flight.
- ACK FLOW (exact): (1) bot sends Command `id` in a reply. (2) link pack relays it once on `sg:discord`; if the bot
  re-sends the same id before an answer, the pack does not re-relay it for 30 s (then it relays again - the main
  pack dedupes). (3) the main pack answers EVERY command whose `id` it can read with a `cmd.result` on `sglink:out`
  (`done`/`queued`/`failed`; unknown type or bad fields -> `failed`; a duplicate id -> its original status again,
  never applied twice). (4) on that cmd.result the pack queues the event AND adds `cmdId` to `acks`; both go in the
  next request; any status acks, `queued` included. A later `delivered` cmd.result is just an event (re-acking is a
  no-op). (5) a re-sent id the pack already has an answer for is re-acked without reaching the main pack.
  (6) commands the pack refuses (bad type/fields, reserved type `hello`, > 30000 chars) are answered by the pack
  itself: `cmd.result {cmdId, ok:false, status:"failed", detail:"rejected by the link pack: <reason>"}` + ack; a
  command without a usable id (`[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}`) is dropped and logged (bot bug).
  BOT MUST: apply a request's acks before choosing the reply's commands; treat acks as idempotent (unknown ids =
  no-op); dedupe events by `id` (a request whose reply was lost is re-sent with the same events). Restart: priority
  events (cmd.result, link.request and any other `link.*`, unlink, ban, unban) and pending acks are never dropped when
  the queue is full, are saved in a world dynamic property on the next tick after they change (5 s fallback) and are
  re-sent after a BDS restart (same ids). A crash (not a clean stop) still loses what wasn't in the last world save.
- Events: the pack fills a missing `id` (`ev-<boot>-<n>`) / `at` (Date.now()); max 16000 chars each; queue max 500,
  oldest low-priority event dropped first (`meta.dropped` / hello `dropped` count them); only the newest `status`
  is kept. The pack accepts `sglink:out` ONLY with `sourceType === "Server"` (scripts / console) - a player's
  /scriptevent is ignored. GAME: accept `sg:discord` only from sourceType Server too. `sglink:selftest` is reserved:
  at start the pack sends one script event to itself; if it does not arrive as "Server" the console shows an error and
  the pack also accepts that label, but only with no sourceEntity / sourceBlock / initiator.
- Script-event FRAMING (both directions, same format; reference code link_pack/scripts/frames.js): a message that
  fits in 2000 chars is the JSON itself (starts with `{`). Bigger: the ASCII-escaped JSON is cut into frames
  `#<cid>:<i>/<n>:<slice>` - cid `[0-9a-z]{1,12}` unique per sender, i = 0..n-1, n = 2..64; join the slices in i
  order and JSON.parse. Receivers drop incomplete sets after 15 s.
- hello (every 10 s and at start): `{ type:"hello", version, ok, lastSyncMs, dropped, queued, error? }`. `ok` = a
  verified sync within the last 30 s; `lastSyncMs` = unix ms of the last verified sync (0 = never); `error` = short
  reason when not ok, <= 200 chars (e.g. "not configured on this server: <problems>", "bot unreachable (...)", "reply
  signature is wrong ...").
  GAME: "connected" = a hello within the last 25 s with ok true.

### INTEGRATOR (end of round, 2026-10-03) - what the three parts now do together
- Reconciled rules (the text above is updated to match): signature scheme 2 (`sgreq` / `sgres` + requestNonce, only
  200s signed, ASCII-only replies, `commands` in every 2xx, 401 reasons, failed requests only are rate limited);
  `bridge_url` https unless loopback or `"allow_http": true`; one secret rule on both sides; link pack priority events
  cmd.result, link.*, unlink, ban, unban; `sglink:selftest` reserved; 429 Retry-After honoured up to 60 s;
  `join`/`leave` `quiet?`.
- Quiet joins: the bot never posts a quiet join/leave, it only updates the stored name. The game sends a quiet join
  only for a linked player the bot knows under an older name while join/leave logging is off, and nothing at all for
  vanished staff (kept on purpose: a mismatched older bot would post it). Leaves are not sent while logging is off.
- Time-critical commands: `console` and `mod.kick` expire on the bot after 10 min unsent (Discord gets a failed
  result) and the game refuses them when `at` is over 10 min old; `at` stays the enqueue time on every re-send.
  `chat` and `packages.list` expire after 5 min. Gives, bans, unbans and link results never expire.
- Chat limits: bot sends every other command before chat, at most 8 chat lines per sync and keeps at most 40 unsent;
  Discord -> game also 1 line / 1.5 s per member and an overall burst of 8 then 1/s; the game shows at most 12 Discord
  lines per 6 s and drops lines its chat guard blocked before they reach Discord.
- Ban sync never auto-bans a link younger than 24 h (staff are told to use /mcban); after a link the player sees which
  Discord account it was ("Not your Discord account? Unlink it now ...").
- Acks are belt and braces: a `cmd.result` also marks the command acked on the bot (an e2e mutation that stopped all
  acks changed nothing visible).
- End to end proof: `discord-bot/test/e2e.test.js` (+ `test/e2e.kit.js`, runs inside `npm test`, skipped when the bot
  folder stands alone). One process: the real bot (store in a temp folder, the signed HTTP bridge on 127.0.0.1, the
  real slash-command router via `startDiscord` with an injected fake discord.js client), the real link pack
  (`link_pack/scripts/main.js` unchanged, configured through the fake server-admin variables, fake server-net doing
  real HTTP) and the real SkyGen Creator pack (`BP/scripts/main.js`) in the harness mock. Simulated: the Discord
  gateway, the engine's script-event queue (next tick, sourceType "Server", 2048 chars) and the passage of time (one
  shared Date.now offset). It proves: connect + package list; /connect -> /link -> linked on both sides (code used
  once, /connect reply edited, logged); /give item online applied once while the bot re-sends and the link pack
  re-relays after 30 s; /give to an offline player -> parked -> delivered on join -> bot status "delivered";
  /mcban by name offline (and never-joined), kicked when they join, not echoed back; /console admin-only, run exactly
  once across a re-send; chat both ways; forged (wrong secret, swapped body) and replayed requests -> 401, a player's
  /scriptevent ignored, a tampered reply dropped whole and the real command delivered once later; bot crash (store
  not closed) mid-queue -> restart takes over the lock, the sent command's result, the unsent command, a link request
  made while the bot was down and a parked delivery all arrive, nothing applied twice; no script errors, no unanswered
  forms, no bot errors. Mutation check (scratchpad, project files untouched): 8 bugs put back one at a time (main pack
  dedupe, link pack 30 s window, bot signature check, link pack reply check, delivered-on-join report, queue write to
  disk, main pack source check, code used up) - every one fails the e2e.
- Final run: discord-bot `npm test` 315/315 (22 suites, e2e 10/10); `node link_pack/test/run.mjs` 8/8 files, 64/64;
  `sh link_pack/check/check.sh` 0 diagnostics; `node tools/build_link_pack.mjs` validated, tested, built
  (SkyGenDiscordLink.mcpack + SkyGenDiscordLink_BDS.zip); `node harness/runall.mjs` 167/168 (only
  scenario.classes_core fails: the Shrine Tool test, no Discord code involved, fails alone too); `sh check/check.sh`
  5 total, 0 API-relevant (check/tsconfig.json was missing, so it checked nothing - restored from check_beta's, paths
  to check/node_modules 2.11.0-beta); `node harness/guard.mjs` 409 scripts, 1142 JSON files, 0 problems.
- Still open / check first on the real BDS:
  1. That `system.sendScriptEvent` arrives as sourceType "Server" (both packs rely on it). If the link pack's self-test
     logs another label, the game's `bridge.js` onScriptEvent needs the same fallback (accept that label only with no
     sourceEntity / sourceBlock / initiator).
  2. `discord-bot/src/community/` (initCommunity, from another workflow) is still not started by `src/index.js`.
  3. Not done (optional): an in-game confirm step naming the Discord account before a link is made (protocol change).
  4. Engine limit: a BDS crash (not a clean stop) loses what was not in the last world save, on both packs.

### /invsee (2026-10-04)
Owner: "also add the invsee to the discord bot and when I do it with a player it give me an image of their inventory
or a copy of their inventory in picture form".
- Bot: `/invsee player:<name>` (staff, same gate as /give; autocomplete online + linked names). Refused at once when the
  server is not connected (nothing is queued). Sends `inv.see { target }` (a linked name goes by its playerId) with a
  2-minute ttl (`DEFAULT_TTL_MS`; expiry is quiet - `inv.see` is in sync.js EPHEMERAL), waits up to 20 s for the
  `inv.data` event or a failed `cmd.result`; a "done" without data waits 3 s more. Reply = private embed (the items
  as text) + the PNG inside it + a "Post in channel" button (same staff member, once, 14 min). Every look and share
  is logged; the cmd.result itself is quiet (QUIET_RESULT_TYPES).
- Game (`BP/scripts/discord/invsee.js`): online -> read live (36 slots, `EquipmentSlot` Head/Chest/Legs/Feet/Offhand,
  the beta `minecraft:ender_inventory`); offline -> the snapshot saved on `beforeEvents.playerLeave` (written a tick
  later), every 5 min while online when changed, and at shutdown; world key `sg:invsnap_<playerId>` (core/db.js
  chunked), index Store `discord_invsnaps`, at most 300 players (oldest dropped). Never joined / nothing saved /
  request older than 3 min -> failed `cmd.result` with the reason. SG enchants read via sgenchant/item.js `readSg`
  (lazy import, read-only). The link pack needs no update: it relays unknown types (structural check only).
  An offline player who combat-logged (world/combatlog.js `pendingDrop`, lazy import, read-only): the stacks that
  were dropped where they left (and are cleared on their next join) are left out, and `note` says so (2026-10-04).
- `inv.data` `{ cmdId, name, pid?, live, taken (ms), inv: [Item], eq: [Item], ec?: [Item], ecNote?, note?, trim?, cut? }`,
  Item `{ s, t, n?, nm?, e?: [[id, lvl]], sg?: [[id, lvl]], d?: [damage, max], g?: 1 }`; `t` without "minecraft:",
  inv `s` 0-35 (0-8 hotbar), ec `s` 0-26, eq `s` "head" | "chest" | "legs" | "feet" | "offhand"; a locked ender chest
  slot is `{ s, t: "sg:locked_slot" }`. Max 16000 chars: the game shrinks (trim 1: names 16 chars + 3 enchants,
  trim 2: only the glint flag `g`, trim 3: no ender chest, `cut` = stacks dropped) and never refuses for size. The bot
  validates every field (`src/bridge/invdata.js`): a bad item drops the whole event. `note` (game: at most 120
  characters, bot: 160) is shown in the reply and under the picture's grids, like every other note there (wrapped).
- Picture (`discord-bot/src/invsee/`): Minecraft's own textures read at runtime from the game install (never copied
  into the repo): `INVSEE_TEXTURES` (folders split by ";", or "off"), else auto-detect `<drive>:\XboxGames\Minecraft*`
  + `../RP` and `../BP`. Vanilla packs stacked by version, `.brarchive` bundles read in place (table up front, bytes
  on demand), atlases + blocks.json merged; items flat, blocks as isometric cubes (slab/stairs/fence/wall/carpet shapes),
  plants flat, heads/shield cut from their model texture, leather dyed brown; unknown -> a coloured tile with 2-3
  letters. Font: the game's `font/default8.png` (pixel-font.js without it).

### Website (2026-11-15) - the fourth part
The website (`website/index.html`, one static page, hosted anywhere) reads the bot over one extra, read-only endpoint on the
same HTTP server as the bridge. It does not touch the signed bridge protocol, the link pack or the main pack.
- `GET {BRIDGE_PATH_PREFIX}/public/v1/site` (`discord-bot/src/bridge/public.js`). OFF unless `PUBLIC_SITE_ORIGINS` is set
  (comma-separated site addresses; then only those get CORS `Access-Control-Allow-Origin`, curl works for anyone). 30-request
  burst per address (429 + Retry-After); GET/HEAD/OPTIONS only; browsers may cache it 10 s.
- Answer: `{ ok, at, server: { online, players, max, updatedAt }, shop: { pricesConfirmed, items: [{ id, name, price, color,
  about, perks, group }] } | null }`. `server` comes from `bridge.status()` (the `status` event the game sends every 30 s);
  `online` = the link pack is syncing. `shop` is `<DATA_DIR>/donations.json` (the file the Discord donation posts come from),
  read at most every 10 s, markdown stripped; `null` when that file can't be read (the site then keeps its built-in list).
- Never in the answer: player names, `staffNote`, `discordRole`, `chatRank`, `package` ids. The site writes it with
  `textContent` only and validates colours, so a bad catalog value can't inject markup.
- The ids in `shop.items[].id` are the "ticket refs" the site tells buyers to quote (`donator-2`...), the same ones the bot's
  how-to-buy post lists.

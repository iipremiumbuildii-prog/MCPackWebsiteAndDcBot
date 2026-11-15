# SkyGen Discord Bot

Connects your Discord server to your SkyGen Creator Bedrock server.

- **Account linking.** A member types `/connect` in Discord and gets a 6-character code. They type `/link CODE` in Minecraft (or open the menu > Money & Ranks > **Link Discord**). Their accounts are now linked, and they get the "Linked" role if you set one up.
- **Deliveries.** Staff use `/give` to send an item, money, a rank or a package to a linked member or to any Minecraft name. If the player is offline, the delivery waits and arrives when they join. If their inventory is full, it drops at their feet. Nothing is ever applied twice.
- **Moderation.** `/mcban`, `/mcunban` and `/mckick` from Discord. With **ban sync** on, a Discord ban also bans that member's linked Minecraft account.
- **Inventory check.** Staff use `/invsee` to see a player's inventory, armour, offhand and ender chest as a picture of the Minecraft inventory screen (plus the same items as text). Online players are shown live; for offline players you see what they had when they last left.
- **Console (the "RCON" part).** Admins run a server command with `/console`. The reply says whether it worked (how many succeeded) or shows the game's error. Bedrock doesn't give scripts a command's text output, so for the player list use `/online`.
- **Logs.** Every staff action, delivery result, link, unlink and in-game ban is posted in a log channel.
- **Chat bridge (optional).** Minecraft chat shows up in a Discord channel, and messages in that channel go into the game.

## How the pieces fit

```
Discord  <--->  this bot (on a VPS)  <--- HTTPS, signed --->  SkyGen Discord Link pack  <--->  SkyGen Creator
                 (data/ folder)           every 2 seconds       (on your Bedrock Dedicated Server)
```

The Bedrock server **calls the bot**. The bot never connects to the Minecraft server, so it doesn't need an RCON port or any open port on your Minecraft host. Every request and every answer is signed with `BRIDGE_SECRET`, which is shared by the bot and the server.

---

## 1. Create the Discord application

1. Go to <https://discord.com/developers/applications> and click **New Application**. Name it, for example "SkyGen".
2. On **General Information**, copy the **Application ID**. This is your `CLIENT_ID`.
3. On the **Installation** tab, set **Install Link** to **None** and save. (You'll use the invite link in step 5 instead. Discord won't let you make the bot private while an install link is set: it says "Private application cannot have a default authorization link".)
4. On the **Bot** tab:
   - Click **Reset Token** and copy it. This is your `DISCORD_TOKEN`. Treat it like a password: never post it, never put it in a screenshot.
   - Turn **Public Bot** off, so nobody else can invite your bot.
   - Under **Privileged Gateway Intents**:
     - **Server Members Intent**: turn it **ON**. It's needed for the Linked role and ban sync.
     - **Message Content Intent**: turn it ON **only** if you want Discord messages to go into Minecraft (the chat bridge). Minecraft-to-Discord chat works without it.
5. Invite the bot. Replace `YOUR_CLIENT_ID` and open this link:

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot%20applications.commands&permissions=361045806080
   ```

   This gives the bot View Channels, Send Messages, Embed Links, Attach Files, Read Message History, Manage Roles, Create Private Threads, Send Messages in Threads and Manage Threads. It doesn't need Administrator. (Attach Files is for `/invsee` pictures and ticket transcripts; the three thread permissions are for tickets. A bot invited with an older link: Server Settings > Roles > the bot's role > turn those on.)
6. In Discord, go to Settings > Advanced and turn on **Developer Mode**. Then right-click your server and choose **Copy Server ID**. This is your `GUILD_ID`. (The server ID is **not** a role ID. For a role, use Server Settings > Roles > right-click the role > **Copy Role ID**.)
7. In Server Settings > Roles, **drag the bot's role above** the role it should hand out (the Linked role). Otherwise Discord won't let it give that role.

If the bot starts before you've turned on an intent, it doesn't crash. It logs in without that intent and tells you which switch to turn on.

## 2. Configure the bot (`.env`)

Copy `.env.example` to `.env` and fill it in (section 3 shows where). **Never share or commit `.env`.**

| Variable | What to put |
|---|---|
| `DISCORD_TOKEN` | Bot token (step 1.4) |
| `CLIENT_ID` | Application ID (step 1.2) |
| `GUILD_ID` | Your server ID (step 1.6) |
| `BRIDGE_SECRET` | 32+ random characters, no spaces. Make one with `openssl rand -hex 32` (on the VPS). The **same value** goes into the Bedrock server's `variables.json`. |
| `PORT` | Port for the bridge (default `8787`). On a panel host: the port the panel gives you. |
| `BRIDGE_HOST` | `127.0.0.1` with pm2 and Caddy on the same VPS (recommended). With **Docker**, keep `0.0.0.0`: the `-p 127.0.0.1:8787:8787` in the run command is what keeps the port private. Panel host or no proxy: `0.0.0.0`. |
| `BRIDGE_TRUST_PROXY` | `1` only when Caddy is in front **and** port 8787 can't be reached from the internet (pm2 with `BRIDGE_HOST=127.0.0.1`, or Docker with `-p 127.0.0.1:...`). Otherwise `0`: with `1` and an open port, anyone could fake their address. The bot only believes the forwarded address from a proxy on the same machine or a private network (Docker included), and warns if it sees one from the internet. |
| `BRIDGE_PATH_PREFIX` | Optional extra path, e.g. `/sg`. If you set it, add it to `bridge_url` too. |
| `PUBLIC_SITE_ORIGINS` | Optional. The address of your website (e.g. `https://premiumskygen.example`; several separated by commas). Turns on the read-only website endpoint, see 3.4. Empty = off. |
| `SERVER_ID` | Default `main`. Must equal `server_id` in `variables.json`. |
| `STAFF_ROLE_ID`, `ADMIN_ROLE_ID` | Optional **role** IDs. Not the server ID: that is the @everyone role, so the bot refuses to start with it. You can also set them later with `/setup`. |
| `DATA_DIR` | Where links and the delivery queue are saved (default `data/`) |
| `LOG_LEVEL` | `info` (default), or `debug` when you're hunting a problem |
| `INVSEE_TEXTURES` | Where `/invsee` reads the item pictures from. Leave it **empty** to find them by itself: the Minecraft for Windows install (`C:\XboxGames\Minecraft...\Content\data\resource_packs`) and the SkyGen Creator `RP`/`BP` folders next to the bot folder. Or list folders separated by `;`: a game `resource_packs` folder (the one with `vanilla` inside), or single packs (a folder with `manifest.json`), e.g. `C:\XboxGames\Minecraft for Windows\Content\data\resource_packs;C:\SkyGenCreator\RP;C:\SkyGenCreator\BP`. `off` = no pictures, every item is a coloured tile with its initials. The textures are read from that folder while the bot runs; they are never copied into the bot. A Linux VPS has no Minecraft install: copy the game's `resource_packs` folder (or Mojang's official sample resource pack) to the VPS yourself and point this at it, or leave it and get tiles. |

## 3. Put the bot on your VPS

> Do **all** of this on the VPS. Don't also start the bot on your PC: two copies on one token both answer every command, and codes from one copy don't work on the server. (`npm run register` on its own is fine anywhere: it only registers the commands and doesn't start a bot.)

### 3.1 Connect and copy the files

Your VPS company gives you an IP address, a user name (often `root` or `ubuntu`) and a password or key. The examples use `ubuntu`.

1. On Windows, open **PowerShell** and connect: `ssh ubuntu@YOUR_VPS_IP` (type `yes` the first time, then the password).
2. Copy the `discord-bot` folder to the VPS **without** `node_modules` and `data`. The easiest way is **WinSCP** (<https://winscp.net>): log in with the same IP, user and password, and drag the folder into `/home/ubuntu/`. Rename it there to `skygen-bot`.
3. Firewall. Allow SSH **first**, or you lock yourself out:

   ```bash
   sudo ufw allow OpenSSH
   sudo ufw allow 80,443/tcp
   sudo ufw enable
   ```

Then pick **one** of the two options below. Run only **one copy** of the bot per `data/` folder: two copies would send every command twice. The bot refuses to start a second copy on the same folder.

### Option A: pm2

```bash
# Node.js 22 and pm2, once:
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install -g pm2

cd ~/skygen-bot
npm ci --omit=dev
cp .env.example .env
nano .env                      # fill it in (section 2). Save: Ctrl+O, Enter. Quit: Ctrl+X
npm run register               # puts the slash commands in your server
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup                    # then run the command it prints, so the bot starts after a reboot
pm2 logs skygen-discord-bot    # watch the log (Ctrl+C to stop watching)
```

`npm run register` prints the commands it registered. They appear right away. If you don't see them, press Ctrl+R in Discord.

To update: copy the new files over (keep `.env` and `data/`), then `npm ci --omit=dev && npm run register && pm2 restart skygen-discord-bot`.

### Option B: Docker

```bash
curl -fsSL https://get.docker.com | sudo sh     # once
cd ~/skygen-bot
cp .env.example .env && nano .env
sudo docker build -t skygen-discord-bot .
sudo docker run --rm --env-file .env skygen-discord-bot node src/discord/register-commands.js
sudo docker run -d --name skygen-bot --restart unless-stopped --env-file .env -e BRIDGE_HOST=0.0.0.0 \
  -p 127.0.0.1:8787:8787 -v skygen-bot-data:/app/data skygen-discord-bot
sudo docker logs -f skygen-bot
```

- Inside the container `BRIDGE_HOST` must stay `0.0.0.0` (the `-e` above makes sure, even if `.env` says `127.0.0.1`). `-p 127.0.0.1:8787:8787` keeps the port private to the VPS, and Caddy on the VPS reaches it.
- The `skygen-bot-data` volume holds the links and the delivery queue. Keep it and back it up.
- After changing `.env`: `sudo docker rm -f skygen-bot`, then the `docker run -d ...` line again (the volume keeps the data).

### 3.2 HTTPS with Caddy

The Bedrock server talks to the bot over the internet, so put HTTPS in front of it.

1. **A name for the VPS.** Point a domain or subdomain (for example `bot.yourdomain.com`) at the VPS's IP with an `A` record. No domain? Get a free one at <https://www.duckdns.org>: sign in, create `yourname.duckdns.org` and set its IP to the VPS IP.
2. Install Caddy (<https://caddyserver.com/docs/install>, the Debian/Ubuntu commands), then put this in `/etc/caddy/Caddyfile` (`sudo nano /etc/caddy/Caddyfile`):

   ```
   bot.yourdomain.com {
       reverse_proxy 127.0.0.1:8787
   }
   ```

3. Run `sudo systemctl reload caddy`. Caddy gets and renews the certificate by itself.
4. In `.env` set `BRIDGE_TRUST_PROXY=1`, and with pm2 also `BRIDGE_HOST=127.0.0.1`. Restart the bot (`pm2 restart skygen-discord-bot`, or recreate the Docker container as above).
5. Check it from anywhere, e.g. your phone: `https://bot.yourdomain.com/health` should show `{"ok":true}`.

Use HTTPS. Plain `http://` to another machine can be read on the way (chat, names, console commands), so the link pack refuses it unless you add `"allow_http": true` to `variables.json`.

### 3.3 Panel bot hosts (Pterodactyl and similar)

If your "bot host" is a control panel with a file manager and a console instead of a VPS:

- Upload the `discord-bot` files (without `node_modules`, `data` and `.env`) with the file manager. Create `.env` there, or fill the panel's environment variables with the same names.
- Node.js version 20 or newer. Startup / main file: `src/index.js`.
- `PORT` = the port the panel gives you (its "allocation"), `BRIDGE_HOST=0.0.0.0`, `BRIDGE_TRUST_PROXY=0`.
- Register the commands once: set the startup file to `src/discord/register-commands.js`, start, wait for "Registered 12 slash commands", then set it back to `src/index.js` and start again. Do it again after every bot update.
- The pm2 and Docker steps don't apply: the panel restarts the bot.
- HTTPS: if the panel offers a domain with HTTPS for your server, use that as `bridge_url`. If it only gives you `IP:port`, the bridge is plain http: add `"allow_http": true` to `variables.json` and use `"bridge_url": "http://IP:PORT"`. That works, but anyone on the way can read the traffic, so a small VPS with Caddy is the better choice.

### 3.4 Connect the website (optional)

The website in `../website/` can show the **live player count** and your **current shop** (names, prices and perks) straight from the bot, so a price you change in `data/donations.json` changes on the site too. Without this step the site still works: it shows the shop that is written into `index.html`.

1. In `.env` set `PUBLIC_SITE_ORIGINS` to your website's address, e.g. `PUBLIC_SITE_ORIGINS=https://premiumskygen.example`. Restart the bot. (Only that address may read the endpoint from a browser.)
2. The bot must be reachable over HTTPS (3.2). Check `https://bot.yourdomain.com/public/v1/site` in a browser: you should see JSON with `server` and `shop`. If you set `BRIDGE_PATH_PREFIX`, the path starts with it.
3. In `website/index.html` set `api: "https://bot.yourdomain.com/public/v1/site"` in `CONFIG`, then upload the website again.

The endpoint is read-only and never gives out player names, staff notes, role names or package ids. It is limited to 30 quick requests per address. If `data/donations.json` can't be read (a typo in the JSON), the site keeps showing its own list and the bot log says why.

## 4. Set up the Bedrock Dedicated Server

The link only works on a **Bedrock Dedicated Server** (BDS), because it needs the server-only script modules `@minecraft/server-net` and `@minecraft/server-admin`. The SkyGen Creator pack itself keeps working everywhere. Without the link pack it just says "Discord link isn't set up on this server".

1. **Get the link pack.** It's `SkyGenDiscordLink_BDS.zip` (for the server) and `SkyGenDiscordLink.mcpack`, in the SkyGen Creator project folder next to `SkyGenCreator.mcaddon` (rebuild both with `node tools/build_link_pack.mjs`). The bot and the link pack come from the same release: install them together.
2. **Unzip it on the BDS.** BDS loads folders, not `.mcpack` files. Upload `SkyGenDiscordLink_BDS.zip` into the server's `behavior_packs/` folder and extract it there. That gives `behavior_packs/SkyGenDiscordLink/manifest.json`. `manifest.json` must be directly inside that folder (not in a second folder below it).
3. **Turn it on for the world.** Install SkyGen Creator as usual. Then edit `worlds/<your world>/world_behavior_packs.json`. It's a list: keep the SkyGen entry, add a comma and the link pack. The whole file looks like this:

   ```json
   [
     { "pack_id": "276b941b-8149-42a2-9efa-656513386ecd", "version": [1, 0, 0] },
     { "pack_id": "ed60e736-3bbd-41ef-8f39-13bc7893459a", "version": [1, 0, 2] }
   ]
   ```

   The link pack's version must match the one the build prints (now `[1, 0, 2]`, the release with redeem codes and in-game revokes). After updating the pack, change it here too.

   (SkyGen's resource pack stays in `world_resource_packs.json` as before.)
4. **Beta APIs.** The world needs the **Beta APIs** experiment. The simplest way is to turn it on in the world settings in single player before you upload the world.
5. **Permissions.** Create `config/6b12ed4f-e0c2-481c-ba53-7aac9eb9c346/permissions.json` in the BDS folder. The folder name is the link pack's script module UUID.

   ```json
   { "allowed_modules": ["@minecraft/server", "@minecraft/server-net", "@minecraft/server-admin"] }
   ```

   If your host only lets you edit `config/default/permissions.json`, add `"@minecraft/server-net"` and `"@minecraft/server-admin"` to the list that's already there.
6. **Variables.** Create `config/6b12ed4f-e0c2-481c-ba53-7aac9eb9c346/variables.json`, with your bot's address instead of `bot.example.com`:

   ```json
   {
     "bridge_url": "https://bot.example.com",
     "bridge_secret": "PASTE THE SAME VALUE AS BRIDGE_SECRET IN THE BOT .env",
     "server_id": "main"
   }
   ```

   Paste only the secret itself: no spaces or line breaks. The secret lives only in this server file and the bot's `.env`, never inside a pack. `bridge_url` must be `https://`. Plain `http://` to another machine is refused unless you also add `"allow_http": true` (see section 3.2).
7. **Restart the server.** The console shows `[SkyGen Discord Link]` lines. Check both ends:
   - In game, as an admin: `/discord`, or Admin > Server & Setup > **Discord Link**. It should say **connected**, or tell you why not.
   - In Discord: `/status` should say **Online**.

Many hosting companies let you edit `config/` in their file manager. If yours blocks outgoing internet requests from the server, ask their support to allow HTTPS to your bot's domain.

## 5. First-time setup in Discord

1. Create a **staff-only** channel for the log, for example `#bot-log`. It shows console commands, delivery details and player ids, so normal members shouldn't see it.
2. Run these. `/setup staff-role` and `/setup admin-role` need the **server owner** or **Administrator** (those roles control `/give` and `/console`). The rest need **Manage Server**.

```
/setup log-channel channel:#bot-log
/setup staff-role role:@Staff         (can use /give, /mcban, /mckick, /delivery)
/setup admin-role role:@Admin         (can also use /console)
/setup linked-role role:@Linked       (given to everyone who links; existing links get it too)
/setup chat-channel channel:#mc-chat  (optional chat bridge; leave out the channel to turn it off)
/setup playerlist-channel channel:#world-players  (optional live list of who's online; leave out the channel to turn it off)
/setup welcome-channel channel:#welcome  (welcome cards; leave out the channel to use the one named like "welcome")
/setup welcome preview:True           (welcome card on/off, avatar circle position, see your own card privately)
/setup ban-sync enabled:True          (optional)
/setup updates-channel kind:Game updates channel:#game-updates  (optional: where the update log goes, ping on/off)
/setup donations-channel              (donation items; empty = the channel named like "donation-items", enabled:False = off)
/setup donations-refresh              (read data/donations.json again now; repost:True posts them all again in order; add-defaults:True adds new built-in items)
/setup tickets                        (ticket panels in #report and #tickets: status; channels, staff-roles, enabled:False = off)
/setup reaction-roles                 (role panels in #reaction-roles: status + refresh; channel, panel + show:False hides one, enabled:False = off)
/setup view                           (check everything; it lists the problems it can see)
```

- The **Linked** role is handed out automatically to anyone who links, so it must be a plain role: the bot refuses the staff or admin role, or a role with moderator permissions (Administrator, Manage Server, Manage Roles, Ban Members...).
- **Player list:** after `/setup playerlist-channel`, the bot posts **one** message there and keeps editing it: "🟢 Online now: N" with the players' names, or "🔴 Server offline" when the server hasn't talked to the bot for 2 minutes. It updates when someone joins or leaves (at most once every 5 seconds) and at least every 30 seconds from the server's status. After a restart it edits the same message; if someone deletes it, it posts a new one. Give the bot View Channel, Send Messages, Embed Links and Read Message History there. Make the channel read-only for members so the list stays at the top.
  The bot also adds a **live count channel** to that channel's category: a voice channel named "🟢 Online: N" (or "🔴 Server offline") at the top of the category's voice channels, so the count shows in the channel list. Nobody can join it or type in it, and the people who can see the category see it. Discord allows only 2 channel renames per 10 minutes, so it can trail the list by a few minutes. For this the bot needs **Manage Channels** in that category (give it to the bot's role). Without it, the bot logs once which permission is missing and `/setup view` lists it. The channel appears within a minute of you giving the permission, no restart needed. If someone deletes the channel, the bot makes it again.
- **Welcome card:** when someone joins the Discord server, the bot posts "Welcome to PREMIUM SKYGEN, @them! You're member #N." with a picture: their profile picture inside the circle and their name under the logo. It's **on by default** and goes to the channel set with `/setup welcome-channel`, else the channel named like "👋・welcome". The picture's background is `assets/welcome-bg.png` (your template; replace the file to change the look - no restart needed). Without that file the bot draws its own PREMIUM SKYGEN banner. If your template's circle is somewhere else, move the avatar with `/setup welcome circle-x: circle-y: circle-radius:` (defaults 800, 250, 166 = inside the gold ring) and check it with `preview:True`. Needs **Server Members Intent** (step 1.4) and Attach Files in the welcome channel. No profile picture or Discord unreachable: a placeholder silhouette is drawn instead.
- After `/setup chat-channel`, **restart the bot once** (with Message Content Intent on, step 1.4) so it starts reading that channel. Minecraft-to-Discord chat works right away.
- **Update log:** `content/changelog.json` lists what changed in each update ("discord" lines and "game" lines, each split into `"main"` lines for everyone and `"staff"` lines for staff / admin tools; a plain list still works and counts as main). When the bot starts it posts every entry it hasn't posted yet: Discord bot changes in the channel named like "🌐🆕・discord-updates", game changes in the one named like "🎮🆕・game-updates" (the old "realm-updates" name works too), each pinging its ping role ("🆙・Discord Update Ping" / "🆙・Realm Update Ping", never @everyone). Each update is **one message** per channel: **MAIN UPDATES**, a line of dashes, then **STAFF UPDATES** (left out when there are no staff lines); a very long update is shortened to fit, never split. It never posts the same version twice, also after a restart. When you change the text of the newest entry, the next start **edits the bot's own post in place** (no new message, no second ping; a deleted post is not posted again on start). `/setup updates-channel` picks other channels, another ping role, or turns the ping or the posts off; `/setup updates-post` posts new entries now and fixes the text of the latest one (or posts it again, without a ping, if it was deleted). To add an update: put a new entry at the top of `entries` with a higher `version`, the date and short lines, then restart the bot. The ping only notifies people when the role is mentionable or the bot's role has **Mention @everyone, @here and All Roles** (`/setup view` says so).
- **Donation items:** the bot keeps a how-to-buy post (open a ticket with the 💲 Purchase / Donation button; each item lists what you get, crate keys and in-game money are never sold) and one post per item in the channel named like "💲・donation-items" (or the one set with `/setup donations-channel`). The items come from `data/donations.json`, which the bot writes on its first start: the three donator tiers (the 💰 DONATOR roles + the add-on's `donator_1/2/3` packages: the Donator I/II/III chat rank with /nick from tier 2, timed perk passes - 6 perks for 7 days, 11 for 14 days, all 13 for 30 days - +3/+6/+9 ender chest slots and weekly Supporter kits; Donator III also includes one paid class of the buyer's choice, which staff give as its class package or a `/generate` code), a custom chat tag, and the three paid classes at $4.99 each (the `class_hollowborn/galeborn/starwright` packages: the unlock only - the buyer swears the oath at the class shrine). The how-to-buy post lists every item with its price. **The prices are suggestions** - every post says "not final" until you put your own prices in and set `"pricesConfirmed": true`. Save the file and the posts update within a minute (or at once with `/setup donations-refresh`, which also tells staff how to deliver each item: the Discord role and the exact `/give package` or `/give rank` command, or the `/generate` prompt for a donation package). The bot only edits its own posts, never posts them twice, and posts a deleted one again. A file nobody edited that is still an older built-in list is replaced by the new one (the old file is kept as `donations.json.bak`, the posts are edited in place and new items posted at the end); an edited file is never overwritten - the refresh reply names the new built-in items and `add-defaults:True` adds them at the end. An item that sells crate keys, loot boxes or other random rewards, or in-game money (in its text, price, role or staff note) is left out, and so is a staff title or a staff, ticket or moderator role, and any package except the add-on's own six (one made in game can hold money and keys the bot cannot see; the reply and the log say why). A Discord hiccup never doubles the posts: the bot only re-posts what Discord says is deleted, and otherwise tries again 5 minutes later.
- **Tickets:** the bot keeps its own ticket panel (🚨 Report a Player, 🛠️ Support, 💲 Purchase / Donation, ⚖️ Ban Appeal) in the channel named like "❗・report" and in "🎫・tickets" (or the ones set with `/setup tickets`). Ticket Tool's own panel stays as it is; the bot can't move another bot's messages. Because #report is also a chat, the bot moves its panel back to the bottom (posts it again and deletes the old one) when 8 messages are below it (`bury-after:` changes that) or when the channel has been quiet for 15 minutes, at most once every 5 minutes; a deleted panel comes back within a minute, and there is never more than one. A button opens a short form, then a **private thread** under #tickets ("report-alex-12") that only the member and staff see: the member is added and the staff roles are pinged (automatic: "Tickets Support", "Tickets Admin" and every role with 🛠️ in its name; `staff-roles:` picks others). One open ticket per member per type, and one new ticket per minute. Staff press **Claim** and **Close**; closing posts a transcript (.txt) to "transcripts" and locks and archives the thread. The bot needs **Create Private Threads**, **Send Messages in Threads**, **Manage Threads** and Read Message History in #tickets, Read Message History in #report and **Attach Files** in #transcripts; when one is missing it says so once in its log and in `/setup tickets` (you give it; the bot never changes permissions). Without Read Message History in #report the panel is posted once and not moved down. Transcripts only show what members wrote when **Message Content Intent** is on (step 1.4); without it Discord blanks their messages, and the transcript and the log say so. Members also need **Send Messages in Threads** in #tickets to answer in their ticket (the log says so once when it's denied).
- **Reaction roles:** the bot keeps five role panels in the channel named like "📍・reaction-roles" (or the one set with `/setup reaction-roles`): 🔔 pings (buttons: announcements, realm/Discord updates, sneak peeks, partnerships, giveaways, events, polls, server status, casino jackpots, QOTD, LFG), 🕹️ platform and 🌍 region (pick one), ⚔️ playstyle (buttons, pick any) and 🎨 name colour (pick one). Roles the server already has are reused by name (e.g. "🆙・Realm Update Ping"); the missing ones are made once by the bot, in the server's "emoji・Name" style, with **no permissions**, **not mentionable** (members can't mass-ping them; staff with "Mention @everyone, @here and All Roles" can) and at the bottom of the role list. A role you delete or rename is not made again (show its panel again to bring it back). Roles above the bot's role, or with moderation permissions, are left off the panels and the log says once what to fix (drag the bot's role above them); they appear by themselves once fixed. Colour roles only show for members whose higher roles have no colour, so drag the 🎨 colour roles above coloured roles like ⛏・VERIFIED if you want them to win (keep the bot's role above them). One message per panel, edited in place, never posted twice, posted again if deleted (checked every 15 minutes); other bots' posts (Carl-bot) are left alone. Needs **Manage Roles**, and View Channel, Send Messages, Embed Links and Read Message History in that channel.
- **Ban sync** never bans a link younger than 24 hours. Whoever types a code gets linked, so a troll could trick someone into typing their throwaway account's code and then get the throwaway banned. For a new link the log asks staff to decide, and you use `/mcban` if it really is them.
- **Staff commands are visible to everyone** in the `/` menu. Members who aren't staff only get "Not allowed". To hide them: Server Settings > Integrations > your bot > pick a command (for example `/give`) > turn off **@everyone** and add your Staff role. Do the same for `/mcban`, `/mcunban`, `/mckick`, `/delivery`, `/generate`, `/codes`, `/invsee` and `/console` (Admin role).

## Commands

| Who | Command | What it does |
|---|---|---|
| Everyone | `/connect` | Private link code. Type `/link CODE` in Minecraft within 10 minutes. |
| Everyone | `/unlink` | Unlink your account |
| Everyone | `/whois` | Show your linked Minecraft account |
| Everyone | `/status`, `/online` | Server online? Who's playing? |
| Staff | `/give item / money / rank / package` | Pick a linked `member` **or** an `mcname` (the list suggests online and linked players). Money: type `50000`, `50k`, `1.5m` or `1b` (whole dollars, up to 1b at once; `1,000,000` works too); the reply shows the exact amount, e.g. `$1,000,000,000`. Packages are made in game: Admin > Server & Setup > Discord Link > Packages. |
| Staff | `/mcban`, `/mcunban`, `/mckick` | Durations like `30m`, `12h`, `7d`, `1d12h`, `perm` (default) |
| Staff | `/delivery status / list / cancel` | Check what was sent, what is waiting for an offline player, or cancel something that hasn't reached the server yet. Console commands only show for admins. |
| Staff | `/generate prompt [for] [uses] [expires] [note]` | Make a redeem code (`SG-XXXX-XXXX`) for a player, for example after a purchase. You get a preview with **Create code** / **Cancel** first. The prompt lists the rewards: `money:50k item:diamond x5 key:mythic x2 rank:VIP package:starter` (quotes for spaces: `key:"Mythic Crate"`). A paid class or a donator tier in words: `hollowborn class`, `class galeborn x3` (x3 = 3 uses), `class:starwright`, `donator 2`, `donator III package` - the code then hands over that donation package, exactly like `/give package` (never together with money or crate keys). The prompt may also say `3 uses`, `for Steve` or `expires 7d`. `for` = only that player (linked member or Minecraft name; empty = anyone), `uses` 1-100 (default 1), `expires` like `12h` or `7d` (default 30d). The player types `/claimcode CODE` in Minecraft (or Money & Ranks > Redeem Store Code). The log channel only shows `SG-XXXX-****`. |
| Staff | `/codes list / info / revoke` | Open codes (newest first; `all` shows used, expired and revoked too), everything about one code, or stop a code from working. |
| Staff | `/whois member` or `mcname`, `/unlink member` | Look up or unlink anyone |
| Staff | `/invsee player` | A picture of the player's inventory like the Minecraft inventory screen: armour, offhand, the 36 slots (hotbar at the bottom), stack counts, durability bars, a purple shine on enchanted items, and the ender chest below it (locked ender chest slots show the lock). The embed lists the same items as text (armour, named/enchanted items with their enchantments, the biggest stacks). **Online** = live. **Offline** = what they had when they last left the game (the game saves it on every leave, every 5 minutes while they play and when the server stops; players who haven't left since this update have nothing saved yet). The reply is **private**; press **Post in channel** under it to share it there (only you, once, within 14 minutes). Every look and every share is logged. Needs the server to be connected. |
| Admin | `/console command` | Run one server command. Shows whether it worked (how many succeeded) or the game's error, not the command's text output. |
| Manage Server | `/setup ...` | Channels, linked role, ban sync (staff and admin roles: owner or Administrator) |

Staff = the staff role, the admin role, or the Manage Server permission. Admin = the admin role or the Administrator permission.

After a staff command, the private reply updates when the server answers, usually within a few seconds:

- **done**: it worked.
- **parked**: the player can't get it right now (offline, banned...). The reply shows the game's reason. It arrives when they next join. Only an admin can cancel it now, in game: Admin > Server & Setup > Discord Link > Deliveries.
- **failed**: the reply shows the server's reason.
- **queued**: the server hasn't answered yet. It's saved, and `/delivery status id:...` shows the progress.
- **saved**: the server isn't connected. Gives and bans wait until it's back. `/console` and `/mckick` are dropped if the server doesn't pick them up within 10 minutes, so an old command never runs by surprise.

The bot only delivers what your staff choose to send. If you sell anything for your server, follow the Minecraft Usage Guidelines.

## Troubleshooting

| Problem | Fix |
|---|---|
| No slash commands in Discord | Run `npm run register`. Check `GUILD_ID`. Press Ctrl+R in Discord. |
| `npm run register` says **Missing Access** | The bot isn't in the server, or was invited without `applications.commands`. Re-invite it with the link in step 1.5. |
| Portal says "Private application cannot have a default authorization link" | Installation tab > Install Link > **None**, save, then turn off Public Bot (step 1.3). |
| Log says **logged in WITHOUT Server Members Intent** | Turn on that intent on the Bot tab in the Developer Portal, then restart the bot. |
| Log says **DISCORD_TOKEN is wrong** | Click Reset Token in the portal, paste the new token into `.env`, restart. |
| Log says **Another bot (pid N) is already using ... data** | Another copy is running: stop it (`pm2 list`, `docker ps`). A lock left by a crash or a reboot clears itself (at the latest 90 seconds later). If it still says this and no copy is running, delete `data/bot.lock` and start again. |
| `/status` says **Not connected** | On the BDS: look at the `[SkyGen Discord Link]` console lines and at `/discord` in game. Check that `variables.json` and `permissions.json` are in the `config/6b12ed4f-...` folder, that Beta APIs is on, and that `https://your-bot/health` opens from anywhere. |
| Bot log: **bad signature** | `BRIDGE_SECRET` in `.env` and `bridge_secret` in `variables.json` are different. Paste the same value in both, with no spaces. |
| Bot log: **clocks differ by N s** | Fix the clock on the VPS or the BDS host (`sudo timedatectl set-ntp true`). |
| Bot log: **unknown_server** | `SERVER_ID` in `.env` doesn't match `server_id` in `variables.json`. |
| Docker: Caddy shows **502** | The container must listen on `0.0.0.0`: keep `-e BRIDGE_HOST=0.0.0.0` in the `docker run` line (section 3, option B). |
| Link pack says plain **http** is refused | Use HTTPS (section 3.2), or add `"allow_http": true` to `variables.json` if you really can't. |
| Link pack says **HTTP 429** (... check bridge_secret and this server's clock) | The bot blocks an address for 5 minutes after 10 rejected requests. Fix the secret or the clock (rows above). Correctly signed requests still get through, so it recovers by itself once they match. |
| Link pack or bot log says **different releases** / **old build** | The link pack and the bot are from different releases. Install the `SkyGenDiscordLink_BDS.zip` built together with this bot. |
| Link pack says **script events ... arrive on this server as "X"** | This server labels script events differently from what both packs expect, so SkyGen Creator ignores the link pack and stays **not connected**. Send the exact console line to the developer. |
| Linked role isn't given | Drag the bot's role above the Linked role. The bot needs Manage Roles. Then run `/setup linked-role` again so already-linked members get it. `/setup view` lists the problems it can see. |
| `/setup` says **Can't use that role** | The Linked role must be a plain role (no moderator permissions), and different from the staff and admin roles. |
| `/setup staff-role` says **Not allowed** | Only the server owner or a member with Administrator can choose the staff and admin roles. |
| Discord messages don't reach the game | Turn on Message Content Intent, set `/setup chat-channel`, restart the bot. The server must be connected: chat isn't saved while it's offline. Very busy channels are limited to about one line per second. |
| In game: "Discord link isn't set up on this server" | The link pack isn't installed (unzipped, step 4.2), isn't in `world_behavior_packs.json`, or isn't allowed in `permissions.json`, or the world isn't on a BDS. |
| `/link` doesn't work in game | `/sg:link CODE` does the same. Or use the menu > Money & Ranks > Link Discord. |
| A delivery says **parked** | Normal for an offline player: they get it the next time they join. If the name was misspelled or the player never joined, it waits forever: an admin cancels it in game (Admin > Server & Setup > Discord Link > Deliveries) and you give again with the right name (pick it from the list). |
| Ban sync didn't ban someone | Their link is less than 24 hours old (see the log). Use `/mcban` if it really is them. |
| `/invsee` shows coloured tiles with letters instead of items | The bot found no Minecraft textures (the log says where it looked when `/invsee` is first used). Set `INVSEE_TEXTURES` (section 2) and restart. A few items the game draws from a 3D model (banners, the dragon head) are always tiles. |
| `/invsee` says **no inventory was saved** | The player is offline and hasn't left the game since this update was installed. Their inventory is saved the next time they leave. |
| `/invsee` **Post in channel** says it couldn't post | Give the bot **Attach Files** (and Send Messages, Embed Links) in that channel. |

## Backups and secrets

- Back up the `data/` folder (or the Docker volume). It holds the links, the delivery queue and the `/setup` settings. Every file has a `.bak` copy next to it.
- If the token leaks: Developer Portal > Bot > **Reset Token**, update `.env`, restart.
- To change the bridge secret: change it in **both** `.env` and `variables.json`, then restart both.

## For developers

- `npm test` runs everything with `node:test`, offline, with no real Discord. The command tests use fakes plus bot-core's real store (`test/commands*.test.js`).
- `test/e2e.test.js` runs the whole chain in one process: this bot (real store, real signed HTTP bridge, the real command router with a fake Discord client), the real link pack scripts (doing real HTTP) and the real SkyGen Creator pack in the project's harness mock. It needs the project folder around the bot (`../BP`, `../link_pack`, `../harness`) and is skipped when the bot folder stands alone. `SG_E2E_VERBOSE=1` prints the logs.
- Layout: `src/commands/*.js` (one file per slash command), `src/discord/*` (client and intents, interaction router, embeds, permissions, log channel, bridge-event handlers, registration), `src/invsee/*` (the `/invsee` picture: reading the game's packs and `.brarchive` bundles, item and block icons, the game font, the drawing), and `src/bridge`, `src/store` (bridge and storage).
- The protocol between the bot and the game is documented in `../DISCORD_CONTRACT.md`.

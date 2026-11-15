# PREMIUM SKYGEN - server content

Readable copy of `server-content.json`, made by `node content/build-md.js`. **Edit the JSON, not this file.**

- `{#channel-name}` becomes a clickable channel link.
- `{edit me}` = the owner fills this in. Messages that still contain it are not posted.
- Usual embed footer: *💎 PREMIUM SKYGEN • Bedrock SkyGen* (only other footers are shown below).
- New channels: #📖・how-to-join, #🔗・link-account, #❓・faq, #📣・announcements, #🎲・qotd, #🔢・counting, #🏆・leaderboards

**Placeholders**  
`{user}` member mention <@id> • `{username}` member display name, plain text • `{avatar}` member avatar URL (thumbnail only, never in text)  
`{memberCount}` member count, formatted like 1,234 • `{ip}` Bedrock server address - the owner fills it • `{port}` Bedrock server port (BDS default 19132) - the owner fills it  
`{gamertag}` Xbox account players add as a friend to join (optional) • `{boostCount}` current number of server boosts • `{role}` one role name  
`{roles}` comma separated role names • `{n}` question of the day number • `{question}` one entry from qotd.questions  
`{count}` last correct number in counting • `{next}` the number that was expected • `{record}` best count ever  
`{board}` leaderboard name, e.g. Richest Players • `{lines}` leaderboard lines joined with newlines (max 10) • `{rank}` medal for places 1-3, then '4.' '5.' ...  
`{name}` player or member name • `{value}` score text, e.g. $1.2M  

## 👋 Welcome message
**#👋・welcome** • template / draft, not auto-posted • message text: `👋 Welcome {user}!` • *Sent by the community module when a member joins. content pings the member; embeds never ping.*

> ### 💎 Welcome to PREMIUM SKYGEN!
> You're member **#{memberCount}** - glad you're here 🎉  
> **🚀 Start here**  
> ✅ Verify ▸ {#✅・verify}  
> 📜 Read the rules ▸ {#📜・rules}  
> 📖 Join the server ▸ {#📖・how-to-join}  
> 🔗 Link your account ▸ {#🔗・link-account}  
> 📍 Pick your roles ▸ {#📍・reaction-roles}  
> Then come say hi in {#💬・general} 👋  

## ✅ Verify panel
**#✅・verify** • posted by the setup script • *Verify panel with one button. @everyone sees only this channel, so it repeats the key rules.*

> ### ✅ Verify to unlock PREMIUM SKYGEN
> Welcome! One tap and the whole server opens up 🔓  
> **By verifying you agree to:**  
> 🤝 Be respectful - no hate or harassment  
> 🔞 Keep everything SFW  
> 🚫 No cheating, scams or advertising  
> 📜 Follow Discord's Terms and Community Guidelines  
> The full rules unlock as soon as you verify.  
> 👇 **Tap Verify below to get in**  

Buttons: ✅ **Verify** (Success)

Replies:
- **success**: 🎉 **You're in - welcome to PREMIUM SKYGEN!** / 📖 Next: {#📖・how-to-join} / 📍 Then grab roles in {#📍・reaction-roles}
- **already**: ✅ You're already verified - have fun!
- **failed**: ⚠️ I couldn't give you access. Try again in a minute - if it keeps failing, DM a staff member.

## 📜 Rules
**#📜・rules** • posted by the setup script • *Two embeds in one message: the rules, then the punishment ladder.*

> ### 📜 PREMIUM SKYGEN Rules
> **Keep it fun, fair and friendly.**  
> Chatting or playing here means you agree to these rules.  
> **1. 🤝 Be respectful**  
> No hate speech, slurs, harassment, threats or drama.  
> **2. 🔞 Keep it SFW**  
> No NSFW, gore or shock content - names and skins too.  
> **3. 📢 No spam**  
> No flooding, caps spam, mass pings or ghost pings.  
> **4. 📣 No advertising**  
> No server links or self-promo, in chat or in DMs.  
> Partners go through {#🤝・partnerships}.  
> **5. 🛡️ Play fair**  
> No hacked clients, x-ray, macros, dupes or exploits.  
> Found a bug? Report it in {#❗・report} - don't abuse it.  
> **6. 🔒 Stay safe**  
> No doxxing or sharing personal info - yours or anyone's.  
> Never share your account or your link code.  
> **7. 💸 No real-money trading**  
> No buying or selling accounts, items or in-game money  
> for real money. No scams of any kind.  
> **8. 💬 Right channel, right topic**  
> Keep chats on topic. Memes go in {#😂・memes}.  
> **9. 👮 Respect staff**  
> Staff have the final say. No impersonating staff.  
> Disagree? Open a ticket in {#🎫・tickets}, not in chat.  
> **10. 📜 Follow the big rules**  
> [Discord Terms](https://discord.com/terms) • [Community Guidelines](https://discord.com/guidelines)  
> [Minecraft EULA](https://www.minecraft.net/eula) • [Usage Guidelines](https://www.minecraft.net/usage-guidelines)  
> You must be 13+ (or your country's minimum age).  

> ### ⚖️ Punishments
> Most rule breaks climb this ladder:  
> 1️⃣ Warning  
> 2️⃣ 1 hour mute  
> 3️⃣ 24 hour mute  
> 4️⃣ 7 day ban  
> 5️⃣ Permanent ban  
> **⛔ Instant permanent ban**  
> Cheating, scams, doxxing, NSFW, threats, ban evasion.  
> Staff may skip steps for serious cases.  
> Bans can apply to Discord **and** the Minecraft server.  
> **🙋 Appeals**  
> Think we got it wrong? Open a ticket in {#🎫・tickets}.  
> Be honest - appeals are read by senior staff.  

## 📖 How to join
**#📖・how-to-join** • posted by the setup script • *Owner fills {ip} and {port}. Fields with requires: gamertag are left out when no gamertag is set.*

> ### 📖 How to join PREMIUM SKYGEN
> PREMIUM SKYGEN is a **Bedrock Edition** server.  
> Java Edition can't join.  
> 🌐 **Address:** `{ip}`  
> 🔌 **Port:** `{port}`  
> **📱 Mobile • 💻 Windows PC**  
> 1. Open Minecraft ▸ **Play**  
> 2. Open the **Servers** tab  
> 3. Scroll down ▸ **Add Server**  
> 4. Name: `PREMIUM SKYGEN`  
> 5. Address: `{ip}` • Port: `{port}`  
> 6. **Save**, then tap the server to join 🎉  
> **🎮 Xbox • PlayStation • Switch**  
> Consoles can only join featured servers,  
> so use one of these free workarounds 👇  
> **🤝 Friend join (easiest)** *(only when {gamertag} is set)*  
> 1. Minecraft ▸ **Play** ▸ **Friends** tab  
> 2. **Add Friend** ▸ search **{gamertag}**  
> 3. Wait for it to show as joinable (about a minute)  
> 4. Tap it under **Joinable Friends** to join 🎉  
> **📲 BedrockTogether app**  
> 1. Install **BedrockTogether** on your phone  
> 2. Put the phone and console on the **same Wi-Fi**  
> 3. Enter `{ip}`, port `{port}` ▸ tap **Run**  
> 4. Console: **Play** ▸ **Friends** tab  
> 5. Join the game under **LAN Games** 🎉  
> Keep the app open until you're in.  
> **🆘 Stuck?**  
> Open a ticket in {#🎫・tickets} - we'll get you in.  

## 🔗 Link account
**#🔗・link-account** • posted by the setup script • *Matches the bot: /connect gives a 6-character code (10 min, one use); /link CODE in game.*

> ### 🔗 Link your Minecraft account
> Connect Discord ↔ Minecraft in under a minute.  
> **1.** In {#🤖・bot-commands} type **/connect**  
> **2.** The bot sends you a private 6-character code  
> **3.** Join the Minecraft server  
> **4.** Type `/link CODE` in chat  
> ↳ *or* Menu ▸ **Link Discord** ▸ enter the code  
> **5.** Done ✅ - the bot confirms on Discord  
> ⏱️ Codes work once and expire after 10 minutes.  
> 🔒 Never share your code - whoever types it is linked to **you**.  
> **🎁 What linking gives you**  
> ▸ Store perks delivered straight to you in game  
> ▸ Offline? Deliveries wait for your next join  
> ▸ The **Linked** role on Discord  
> ▸ Faster help in tickets  
> **🧰 Useful commands**  
> `/connect` ▸ get a link code  
> `/whois` ▸ see your linked account  
> `/unlink` ▸ remove the link  
> `/status` ▸ is the server online?  
> `/online` ▸ who's playing right now  
> **❓ Code not working?**  
> ▸ Codes never contain 0, O, 1, I or L  
> ▸ Expired? Run **/connect** again  
> ▸ Linking another account? **/unlink** first  
> ▸ Still stuck? {#🎫・tickets}  

## ❓ FAQ
**#❓・faq** • posted by the setup script

> ### ❓ Frequently Asked Questions
> Quick answers to the big questions.  
> Still stuck? Ask in {#💬・general} or open a ticket in {#🎫・tickets}.  
> **🌴 What is PREMIUM SKYGEN?**  
> A Bedrock SkyGen server: start on a sky island, place gens,  
> earn money and upgrade. Plus classes, bosses, quests and KOTH.  
> **🎮 What can I play on?**  
> Bedrock Edition: phone, tablet, Windows, Xbox, PlayStation  
> and Switch. Java Edition can't join.  
> **🌐 What's the IP?**  
> Address `{ip}` • Port `{port}`  
> Steps for every device: {#📖・how-to-join}  
> **💸 Is it free?**  
> Yes - 100% free to play. The store is optional and never  
> sells power: everything that affects progress is earned in game.  
> **🔗 How do I link my account?**  
> **/connect** in {#🤖・bot-commands}, then `/link CODE` in game.  
> Full guide: {#🔗・link-account}  
> **🛒 I bought something - where is it?**  
> Link your account first. Perks arrive automatically the  
> next time you're online. Missing after 24 hours? Open a  
> ticket with your order ID.  
> **🐛 Found a bug or a cheater?**  
> Report it in {#❗・report} with a screenshot or clip.  
> Please don't abuse bugs - report them.  
> **📍 How do I get roles?**  
> Pick pings, platform and region in {#📍・reaction-roles}.  
> Tap again to remove a role.  
> **🛡️ How do I become staff?**  
> Applications open in {#📣・announcements}.  
> Be active, helpful and follow the rules - we notice.  
> **🤝 Can we partner?**  
> Read the requirements in {#🤝・partnerships}.  
> **🔴 Is the server down?**  
> Try **/status** in {#🤖・bot-commands} and check  
> {#🎮🆕・realm-updates} for maintenance news.  
> **💡 I have an idea!**  
> Post it in {#💡・suggestions} - we read every one.  
> **🎉 How do I win giveaways?**  
> Watch {#🎉・giveaways} and grab the **Giveaway Ping**  
> role so you never miss one.  

## 💲 Donation items
**#💲・donation-items** • posted by the setup script • *Example ranks marked {edit me}. Minecraft Usage Guidelines: cosmetic/convenience only, no currency, no power, no random paid rewards.*

> ### 💎 Support PREMIUM SKYGEN
> Every purchase keeps the server online and the updates coming.  
> Thank you! 💜  
> **🛒 How to buy**  
> 1. Link your account ▸ {#🔗・link-account}  
> 2. Visit the store ▸ {edit me}  
> 3. Your perks arrive in game automatically  
> 4. Offline? They wait for your next join  
> 🔞 Under 18? Ask a parent or guardian first.  

> ### 🏅 Ranks
> Example perks - {edit me} names, prices and perks before launch.  
> **🥉 VIP • {edit me}**  
> ▸ **[VIP]** chat tag + coloured name  
> ▸ Priority join when the server is full  
> ▸ VIP role on Discord  
> **🥈 MVP • {edit me}**  
> ▸ Everything in VIP  
> ▸ **[MVP]** tag + particle trail  
> ▸ Custom join message  
> **🥇 PREMIUM • {edit me}**  
> ▸ Everything in MVP  
> ▸ Gold **[PREMIUM]** tag  
> ▸ Exclusive cosmetics every season  
> **🧙 Paid classes • {edit me}**  
> Same power as the free classes - never stronger.  
> You get the lore, look, particles and title.  
> **🎨 Cosmetics • {edit me}**  
> Chat tags, name colours and particle trails.  

> ### 📜 Store rules
> **✅ We sell:** cosmetics and small convenience perks.  
> **❌ We never sell:**  
> ▸ In-game money  
> ▸ Gens, gear, upgrades or anything that adds power  
> ▸ Crate keys, loot boxes or any random reward  
> Everything that affects progress is earned by playing. 💪  
> **🧾 Refunds & help**  
> Problem with an order? Open a ticket in {#🎫・tickets}  
> with your order ID and Minecraft name.  
> *Not an official Minecraft product.*  
> *Not approved by or associated with Mojang or Microsoft.*  

## ⚡ Boost perks
**#⚡・boosts** • posted by the setup script

> ### ⚡ Boost PREMIUM SKYGEN
> Boosts unlock better audio, more emoji slots and a  
> custom invite - and they're the best way to say thanks 💜  
> **🎁 Booster perks**  
> ▸ Pink **Server Booster** role and profile badge  
> ▸ **[Booster]** chat tag in game (link your account)  
> ▸ Your name on the booster wall in {#⚡・boosts}  
> ▸ Our eternal gratitude 🙏  
> **🚀 How to boost**  
> Tap the server name ▸ **Server Boost**  
> Perks last as long as your boost does.  

### Thank-you message
message text: `{user}` • *Posted in the boosts channel when someone boosts.*

> ### 💜 Thank you for boosting!
> {user} just boosted **PREMIUM SKYGEN**!  
> We're now at **{boostCount}** boosts 🚀  
> Your perks are live - enjoy! ✨  

## 🤝 Partnerships
**#🤝・partnerships** • posted by the setup script

> ### 🤝 Partner with PREMIUM SKYGEN
> Let's grow together! 🌱  
> Partners get their ad here and we post ours in their server.  
> **📋 Requirements**  
> ▸ 50+ real members (bots don't count)  
> ▸ SFW and follows Discord's Terms + Guidelines  
> ▸ Active chat and active staff  
> ▸ No scams, leaks, cheats or real-money trading  
> ▸ Minecraft or gaming communities preferred  
> **📨 How to apply**  
> 1. Open a ticket in {#🎫・tickets}  
> 2. Send a permanent invite link  
> 3. Send your ad (short and SFW)  
> 4. Post our ad in your partner channel  
> **📌 Good to know**  
> ▸ No @everyone pings for partner ads  
> ▸ Partnerships end if requirements stop being met  
> ▸ Never DM our members to advertise  

## 📣 Announcements
### launch
**#📣・announcements** • template / draft, not auto-posted • ping when posting: @everyone • *Draft for the owner to post (add the ping when posting). Fill the launch-week line first.*

> ### 🚀 PREMIUM SKYGEN IS LIVE!
> The wait is over - the islands are open! 🌴  
> **✨ What's waiting for you**  
> ⚙️ Gens that pay while you grind  
> 🧙 Classes with their own skills and lore  
> 🐉 Boss fights where everyone who helps gets loot  
> 🏆 Quests, KOTH and live leaderboards  
> 🛒 A player market to trade and flex  
> **🎮 Jump in now**  
> 📖 How to join ▸ {#📖・how-to-join}  
> 🔗 Link your account ▸ {#🔗・link-account}  
> 📍 Get event pings ▸ {#📍・reaction-roles}  
> 🎁 **Launch week:** {edit me}  
> See you in the sky! ☁️  

## 🎲 Question of the day
**#🎲・qotd** • posted by the setup script

> ### 🎲 Question of the Day
> A new question drops here every day ☀️  
> Answer below - there are no wrong answers!  
> 🔔 Get pinged: grab **QOTD Ping** in {#📍・reaction-roles}  
> 💡 Got a question idea? Post it in {#💡・suggestions}  

### Daily post template
*Template for each daily question. {n} counts up, {question} comes from the list.*

> ### 🎲 QOTD #{n}
> **{question}**  
> Answer below 👇  
> *🔔 Daily pings: QOTD Ping role*

### Questions (30)
**1.** What was the first thing you ever built in Minecraft? • **2.** Which gen would you rush first - and why? • **3.** If you could add one block to Minecraft, what would it be?  
**4.** Which mob would you keep as a pet in real life? • **5.** Night grinder or morning grinder? 🌙☀️ • **6.** What does your dream island build look like?  
**7.** What's the most underrated Minecraft biome? • **8.** Which class would you main forever? • **9.** What's the hardest boss you've ever beaten in any game?  
**10.** Diamonds or emeralds - which is cooler? • **11.** What's one feature you'd love to see on PREMIUM SKYGEN? • **12.** What's your favourite Minecraft update of all time?  
**13.** Pickaxe, sword or axe - you can only keep one. Which? • **14.** What's the best song to grind to? 🎧 • **15.** Builder, fighter, trader or explorer - which are you?  
**16.** If you could live in one Minecraft biome, which would it be? • **17.** What's the funniest way you've ever died in Minecraft? • **18.** Creeper or Enderman - which is scarier?  
**19.** What's your go-to snack while gaming? • **20.** Which device do you play on most - and why? • **21.** If PREMIUM SKYGEN had a mascot, what should it be?  
**22.** What would you do with your first big payout? • **23.** Nether or End - where would you rather live? • **24.** What's your hottest Minecraft take? 🔥  
**25.** Who in this server would you team up with? • **26.** Name a game you think everyone should try. • **27.** What would you name your SkyGen island?  
**28.** Redstone genius or redstone disaster? ⚡ • **29.** Which mob deserves a buff? • **30.** What made you join PREMIUM SKYGEN?  

## 🔢 Counting
**#🔢・counting** • posted by the setup script

> ### 🔢 Counting
> Count together - how high can we go? 🚀  
> **📏 Rules**  
> 1. Start at **1** and go up by one  
> 2. One number per message - numbers only  
> 3. No counting twice in a row  
> 4. Wrong number? The count resets to **1** 💥  
> 5. Don't edit or delete your number  
> ✅ correct • ❌ chain broken  
> 🎉 Milestones get a shout-out every **100**  

Bot messages:
- **wrong**: 💥 {user} broke the chain! The next number was **{next}**. We reached **{count}** - start again from **1**.
- **twice**: ⏳ {user}, wait for someone else! We reached **{count}** - start again from **1**.
- **milestone**: 🎉 **{count}!** Amazing teamwork - keep it going!
- **record**: 🏆 New server record: **{record}**!

Milestone every **100**.

## 🏆 Leaderboards
**#🏆・leaderboards** • posted by the setup script

> ### 🏆 Leaderboards
> Who's on top? The boards here update automatically ⏱️  
> ▸ Places change fast - check back often  
> ▸ Climb by playing, chatting and counting  
> ▸ Fair play only - cheaters are wiped from the boards  
> 🔗 Link your account to show your Minecraft name: {#🔗・link-account}  

### Board template
*Template for one board (top 10). {lines} = one 'line' per place joined by newlines, or 'empty'. rank = medal for 1-3, then '4.' '5.' ...*

> ### 🏆 {board}
> {lines}  
> *⏱️ Updates automatically*

Line: `{rank} **{name}** • {value}` • Medals: 🥇 🥈 🥉 • Empty: Nobody here yet - be the first! 🚀

## 📍 Role panels
**#📍・reaction-roles** • posted by the setup script • *Intro message, then one message per panel. Roles are created by name if missing. multi: false = pick one.*

> ### 📍 Pick your roles
> Choose what you hear about and who you play with.  
> ▸ Tap to **add** a role, tap again to **remove** it  
> ▸ Change them any time  

Replies:
- **added**: ✅ Added **{role}**
- **removed**: ➖ Removed **{role}**
- **updated**: ✅ Your roles are updated: {roles}
- **none**: 👌 No roles selected - you can pick some any time.
- **failed**: ⚠️ I couldn't update your roles. Please tell a staff member.

### 🔔 Pings (pick any) - menu text: 🔔 Choose your pings…
| Emoji | Role | Description |
|---|---|---|
| 📣 | Announcement Ping | Big news and server launches |
| 🎉 | Giveaway Ping | New giveaways - never miss one |
| 📅 | Event Ping | In-game events and tournaments |
| 🎮 | Update Ping | Server updates and patch notes |
| 👀 | Sneak Peek Ping | First look at new features |
| 🎲 | QOTD Ping | The question of the day |
| 📊 | Poll Ping | Vote on server decisions |
| 💬 | Chat Revive Ping | When chat needs some life |

### 🎮 Platforms (pick any) - menu text: 🎮 What do you play on?
| Emoji | Role | Description |
|---|---|---|
| 📱 | Mobile | Phone or tablet |
| 💻 | PC | Windows 10 / 11 |
| 🟩 | Xbox | Xbox One or Series X/S |
| 🟦 | PlayStation | PS4 or PS5 |
| 🟥 | Nintendo Switch | Switch, Lite or OLED |

### 🌍 Regions (pick one) - menu text: 🌍 Where are you from?
| Emoji | Role | Description |
|---|---|---|
| 🦅 | North America | USA, Canada, Mexico |
| 🦜 | South America | Brazil, Argentina and more |
| 🏰 | Europe | UK, EU and nearby |
| 🦁 | Africa | All of Africa |
| 🐪 | Middle East | Gulf, Levant and nearby |
| 🏯 | Asia | East, South and Southeast Asia |
| 🦘 | Oceania | Australia, NZ and the islands |

## 🧭 Onboarding questions
*Discord Onboarding (Server Settings > Onboarding). Needs the Community feature and at least 7 default channels @everyone can see (5 they can type in). The verify gate hides everything from @everyone, so either open those channels or use these questions after Verify instead.*

### What do you play on? (pick any)
📱 Mobile • 💻 PC • 🟩 Xbox • 🟦 PlayStation • 🟥 Nintendo Switch - each gives the role of the same name.

### Which pings do you want? (pick any)
📣 Announcement Ping • 🎉 Giveaway Ping • 📅 Event Ping • 🎮 Update Ping • 👀 Sneak Peek Ping • 🎲 QOTD Ping • 📊 Poll Ping • 💬 Chat Revive Ping - each gives the role of the same name.

### Where are you from? (pick one)
🦅 North America • 🦜 South America • 🏰 Europe • 🦁 Africa • 🐪 Middle East • 🏯 Asia • 🦘 Oceania - each gives the role of the same name.

### What brings you here? (pick any)
- 📖 **I'm new - how do I join?** - Server address and steps for every device → #📖・how-to-join, #🔗・link-account
- 💬 **Hanging out** - Chat, memes and good vibes → #💬・general, #😂・memes
- 🎉 **Giveaways and events** - Free stuff and server events → @Giveaway Ping, @Event Ping, #🎉・giveaways
- 👀 **Updates and sneak peeks** - See what's coming next → @Update Ping, @Sneak Peek Ping, #👀・sneak-peaks, #🎮🆕・realm-updates
- 🤝 **Partnering** - Partner your server with us → #🤝・partnerships

## 🛡️ Staff application
**#📣・announcements** • template / draft, not auto-posted • *Panel with an Apply button. Each page is one modal (max 5 inputs, labels <= 45). After page 1 reply with 'next' + continueButton to open page 2.*

> ### 🛡️ Staff applications are OPEN
> Want to help PREMIUM SKYGEN grow? Join the team! 💎  
> **👀 We're looking for people who are**  
> ▸ Active most days  
> ▸ Friendly, patient and fair  
> ▸ Clean record - no recent punishments  
> **📝 How it works**  
> 1. Tap **Apply** - 2 short pages  
> 2. Staff read every application  
> 3. Shortlisted? We'll open a ticket with you  
> ⚠️ Please don't ask staff about your application.  

Buttons: 📝 **Apply** (Primary) • ➡️ **Continue** (Primary)

Replies:
- **next**: 📝 **Page 1 done!** Tap **Continue** for the last page.
- **submitted**: ✅ **Application sent!** Staff will review it soon. Good luck! 🍀
- **closed**: 🔒 Staff applications are closed right now. Watch {#📣・announcements} for the next round.
- **cooldown**: ⏳ You applied recently. You can apply again later.
- **expired**: ⌛ That application timed out. Tap **Apply** to start again.

### Staff application (1/2)
1. **Minecraft gamertag** (short, required, 3-32 chars) - *Your exact in-game name*
2. **How old are you?** (short, required, 1-3 chars) - *e.g. 16*
3. **Timezone + hours per week** (short, required, 2-60 chars) - *e.g. GMT, 10 hours a week*
4. **What do you play on?** (short, required, 2-60 chars) - *Mobile, PC, Xbox, PlayStation or Switch*
5. **Past staff experience** (paragraph, required, 2-1000 chars) - *Servers, roles and how long. None is fine!*

### Staff application (2/2)
1. **Why do you want to join the team?** (paragraph, required, 50-1000 chars) - *Be honest - a few sentences is perfect*
2. **A player reports a hacker. What do you do?** (paragraph, required, 30-1000 chars) - *Walk us through your steps*
3. **Two members argue in chat. What do you do?** (paragraph, required, 30-1000 chars) - *How would you calm it down?*
4. **Your friend breaks a rule. What do you do?** (paragraph, required, 30-1000 chars) - *Same rules for everyone?*
5. **Anything else we should know?** (paragraph, optional, 0-1000 chars) - *Optional*

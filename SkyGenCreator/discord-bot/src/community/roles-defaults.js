// The standard role panels (re-exported by roles.js as DEFAULT_PANELS). Plain data: edit labels, emoji or
// descriptions here and restart the bot - the posted panels are edited in place.
//
// Each role: `name` is the role the panel hands out, `aliases` are other names that count as the same role
// (matched after dropping emoji, "・", case and punctuation, so "🆙・Realm Update Ping" = "Realm Update Ping").
// Names come first from the live server, so existing roles are reused instead of duplicated. A role that is
// missing is created by the bot with NO permissions and not mentionable (members can't spam-ping each other;
// staff with "Mention @everyone, @here and All Roles" still can), colour roles with their colour.
// "Pick any" panels are buttons, not a multi-select: a shared menu can't show what each member already has, so
// picking one more option in it would quietly take away the others.
// Never give a role a name a staff or rank role could have ("Builder" would match "🏗️・BUILDER"): a match
// is handed out to anyone who clicks.
//
// Discord limits: a toggle panel is buttons (5 per row, 5 rows); a select menu holds 25 options, and exclusive
// menus add "Remove my choice", so keep every panel at 24 roles or fewer (roles.js cuts the rest).

export const DEFAULT_PANELS = Object.freeze([
  {
    id: "pings",
    mode: "toggle",
    title: "🔔 Notification Pings",
    description: "Choose what you want to be pinged for. Click a button to get the role, click it again to remove it.",
    roles: [
      { name: "Announcement Ping", aliases: ["Announcements Ping", "Announcements"], label: "Announcements", emoji: "📣", about: "Big server news" },
      { name: "Realm Update Ping", aliases: ["Realm Updates Ping", "Realm Updates", "Update Ping", "Updates Ping"], label: "Realm Updates", emoji: "🎮", about: "New features, resets and patch notes" },
      { name: "Discord Update Ping", aliases: ["Discord Updates Ping", "Discord Updates"], label: "Discord Updates", emoji: "🌐", about: "Server news and new channels" },
      { name: "Sneak Peaks Ping", aliases: ["Sneak Peek Ping", "Sneak Peeks Ping", "Sneak Peak Ping"], label: "Sneak Peeks", emoji: "👀", about: "First look at what's coming" },
      { name: "Partnership Ping", aliases: ["Partnerships Ping", "Partner Ping"], label: "Partnerships", emoji: "🤝", about: "New partner servers" },
      { name: "Giveaway Ping", aliases: ["Giveaways Ping"], label: "Giveaways", emoji: "🎉", about: "Never miss a giveaway" },
      { name: "Event Ping", aliases: ["Events Ping"], label: "Events", emoji: "📅", about: "Build battles, drop parties and more" },
      { name: "Poll Ping", aliases: ["Polls Ping"], label: "Polls", emoji: "📊", about: "Vote on server decisions" },
      { name: "Server Status Ping", aliases: ["Status Ping", "Restart Ping", "Restarts Ping", "Server Restart Ping"], label: "Server Status", emoji: "🔧", about: "Restarts, downtime and maintenance" },
      { name: "Casino Jackpot Ping", aliases: ["Jackpot Ping", "Casino Ping"], label: "Casino Jackpots", emoji: "🎰", about: "Big casino wins and jackpot events" },
      { name: "QOTD Ping", label: "Question of the Day", emoji: "❓", about: "A fun question every day" },
      { name: "LFG Ping", aliases: ["Looking for Group Ping"], label: "Looking for Group", emoji: "👥", about: "Find people to grind with" },
    ],
  },
  {
    id: "platforms",
    mode: "exclusive",
    title: "🕹️ Your Platform",
    description: "What do you play Minecraft Bedrock on? Pick one - picking another swaps it.",
    roles: [
      { name: "Xbox", label: "Xbox", emoji: "🟩" },
      { name: "PlayStation", aliases: ["PS4", "PS5"], label: "PlayStation", emoji: "🟦" },
      { name: "Nintendo Switch", aliases: ["Switch"], label: "Nintendo Switch", emoji: "🟥" },
      { name: "Mobile", aliases: ["Phone", "Pocket Edition"], label: "Mobile", emoji: "📱" },
      { name: "PC", aliases: ["Windows", "Windows 10"], label: "PC", emoji: "💻" },
    ],
  },
  {
    id: "regions",
    mode: "exclusive",
    title: "🌍 Your Region",
    description: "Where do you play from? Helps you find people online at the same time.",
    roles: [
      { name: "North America", aliases: ["NA"], label: "North America", emoji: "🌎" },
      { name: "South America", aliases: ["SA"], label: "South America", emoji: "🌎" },
      { name: "Europe", aliases: ["EU"], label: "Europe", emoji: "🌍" },
      { name: "Africa & Middle East", aliases: ["Africa and Middle East"], label: "Africa & Middle East", emoji: "🌍" },
      { name: "Asia", label: "Asia", emoji: "🌏" },
      { name: "Oceania", aliases: ["OCE", "Oceanic"], label: "Oceania", emoji: "🌏" },
    ],
  },
  {
    id: "playstyle",
    mode: "toggle",
    title: "⚔️ Your Playstyle",
    description: "What do you love doing on SkyGen? Click as many as you like (click one again to remove it) - it helps you find people who play like you.",
    roles: [
      { name: "Grinder", aliases: ["Grinders"], label: "Grinder", emoji: "⛏️", about: "Upgrading gens and stacking money" },
      { name: "PvPer", aliases: ["PvP Player", "PvPers"], label: "PvPer", emoji: "⚔️", about: "Fights, duels and the arena" },
      { name: "Island Builder", aliases: ["Island Builders"], label: "Island Builder", emoji: "🏝️", about: "Making the best-looking island" },
      { name: "Trader", aliases: ["Traders"], label: "Trader", emoji: "💱", about: "Deals, trades and the market" },
      { name: "Casino Player", aliases: ["Gambler", "High Roller"], label: "Casino", emoji: "🎲", about: "Trying your luck at the casino" },
      { name: "Boss Hunter", aliases: ["Boss Hunters"], label: "Boss Hunter", emoji: "🐉", about: "Taking down bosses for loot" },
    ],
  },
  {
    id: "colours",
    mode: "exclusive",
    title: "🎨 Name Colour",
    description:
      "Pick a colour for your name in chat - picking another swaps it. Just for looks: no extra access. " +
      "Staff, donator and rank colours show instead while you have one of those roles.",
    roles: [
      { name: "Redstone Red", label: "Redstone Red", emoji: "🔴", color: 0xff5555 },
      { name: "Copper Orange", label: "Copper Orange", emoji: "🟠", color: 0xf28c28 },
      { name: "Gold Yellow", label: "Gold Yellow", emoji: "🟡", color: 0xffdd55 },
      { name: "Emerald Green", label: "Emerald Green", emoji: "🟢", color: 0x55ff55 },
      { name: "Diamond Aqua", label: "Diamond Aqua", emoji: "💎", color: 0x55ffff },
      { name: "Lapis Blue", label: "Lapis Blue", emoji: "🔵", color: 0x5c9dff },
      { name: "Amethyst Purple", label: "Amethyst Purple", emoji: "🟣", color: 0xaa66ff },
      { name: "Cherry Pink", label: "Cherry Pink", emoji: "🌸", color: 0xff77cc },
    ],
  },
]);

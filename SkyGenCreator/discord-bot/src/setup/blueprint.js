// What the setup script builds into the PREMIUM SKYGEN server. Plain data: edit names, colours, topics or
// permissions here and re-run `node scripts/setup-server.mjs` (plan) - nothing else needs to change.
//
// Matching: an existing role/channel counts as "already there" when its name matches `name` or one of
// `aliases` after dropping emoji, "・", dashes, spaces and case ("📣・announcements" = "Announcements").
// The script never deletes, renames or re-permissions anything that already exists.

export const GUILD_ID = '1556001191844913292';
export const CLIENT_ID = '1556005331178360832';
export const SERVER_NAME = 'PREMIUM SKYGEN';
export const REINVITE_URL =
  'https://discord.com/oauth2/authorize?client_id=1556005331178360832&scope=bot+applications.commands&permissions=8';

const STAFF_MOD = ['KickMembers', 'BanMembers', 'ModerateMembers', 'ManageMessages', 'ManageThreads', 'ManageNicknames',
  'ViewAuditLog', 'MuteMembers', 'DeafenMembers', 'MoveMembers'];

// ROLES, top to bottom. top: true = moved to just below the bot's own role (and the other bots' roles) so
// staff and rank colours win; the rest stay at the bottom of the list where Discord creates them.
// gate: true = the verify-gate role: REUSED when the server already has one (found from channel overwrites).
// discord: true = Discord's own role, never created. Colours follow the in-game chat ranks (social/chatranks.js).
export const ROLES = [
  { key: 'owner', name: 'Owner', color: 0xaa0000, hoist: true, top: true, perms: ['Administrator'], aliases: ['Owners', 'Founder'] },
  { key: 'admin', name: 'Admin', color: 0xff5555, hoist: true, top: true, aliases: ['Admins', 'Administrator', 'Administrators'],
    perms: [...STAFF_MOD, 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'ManageEvents',
      'ManageGuildExpressions', 'MentionEveryone', 'PrioritySpeaker', 'ViewGuildInsights'] },
  { key: 'moderator', name: 'Moderator', color: 0x00aa00, hoist: true, top: true, perms: STAFF_MOD, aliases: ['Mod', 'Mods', 'Moderators'] },
  { key: 'helper', name: 'Helper', color: 0x55ff55, hoist: true, top: true, aliases: ['Helpers', 'Trial Mod', 'Trial Moderator'],
    perms: ['ModerateMembers', 'ManageMessages', 'MuteMembers', 'MoveMembers'] },
  { key: 'media', name: 'Media', color: 0xff55ff, hoist: true, top: true, perms: ['EmbedLinks', 'AttachFiles', 'Stream'],
    aliases: ['YouTuber', 'Content Creator', 'Creator', 'Streamer'] },
  { key: 'booster', name: 'Server Booster', discord: true, aliases: ['Booster', 'Nitro Booster'] },
  // Store ranks - same names as the in-game ranks the store sells.
  { key: 'mvpplus', name: 'MVP+', color: 0x55ffff, hoist: true, top: true },
  { key: 'mvp', name: 'MVP', color: 0x00aaaa, hoist: true, top: true },
  { key: 'vipplus', name: 'VIP+', color: 0xffff55, hoist: true, top: true },
  { key: 'vip', name: 'VIP', color: 0xffaa00, hoist: true, top: true },
  // Arcane level rewards (set them in Arcane's dashboard > Rewards).
  { key: 'level50', name: 'Level 50', color: 0xf1c40f, top: true, aliases: ['Lvl 50', 'Level50'] },
  { key: 'level30', name: 'Level 30', color: 0x9b59b6, top: true, aliases: ['Lvl 30'] },
  { key: 'level20', name: 'Level 20', color: 0x3498db, top: true, aliases: ['Lvl 20'] },
  { key: 'level10', name: 'Level 10', color: 0x2ecc71, top: true, aliases: ['Lvl 10'] },
  { key: 'level5', name: 'Level 5', color: 0x95a5a6, top: true, aliases: ['Lvl 5'] },
  // Given by our bot when someone links their Minecraft account (/setup linked-role).
  { key: 'linked', name: 'Linked', color: 0x5865f2, top: true, aliases: ['Linked Account', 'Minecraft Linked'] },
  { key: 'member', name: 'Member', gate: true, top: true, aliases: ['Members', 'Verified', 'Verified Member'] },
  // Ping roles (names = the ones content/server-content.json tells members to pick). Not mentionable, so only
  // staff and bots (Mention @everyone permission) can ping them - members can't spam-ping each other.
  { key: 'ping_announcements', name: 'Announcement Ping', group: 'ping', emoji: '📣', aliases: ['Announcements', 'Announcement', 'Announcements Ping'] },
  { key: 'ping_updates', name: 'Update Ping', group: 'ping', emoji: '🎮', aliases: ['Updates', 'Update', 'Updates Ping'] },
  { key: 'ping_events', name: 'Event Ping', group: 'ping', emoji: '📅', aliases: ['Events', 'Event', 'Events Ping'] },
  { key: 'ping_giveaways', name: 'Giveaway Ping', group: 'ping', emoji: '🎉', aliases: ['Giveaways', 'Giveaway', 'Giveaways Ping'] },
  { key: 'ping_sneakpeeks', name: 'Sneak Peek Ping', group: 'ping', emoji: '👀', aliases: ['Sneak Peeks', 'Sneak Peek', 'Sneak Peaks', 'Sneak Peeks Ping'] },
  { key: 'ping_partnerships', name: 'Partnership Ping', group: 'ping', emoji: '🤝', aliases: ['Partnerships', 'Partnership', 'Partner Ping'] },
  { key: 'ping_polls', name: 'Poll Ping', group: 'ping', emoji: '📊', aliases: ['Polls', 'Poll', 'Polls Ping'] },
  { key: 'ping_qotd', name: 'QOTD Ping', group: 'ping', emoji: '🎲', aliases: ['QOTD', 'Question of the Day'] },
  { key: 'ping_revive', name: 'Chat Revive Ping', group: 'ping', emoji: '💬', aliases: ['Chat Revive', 'Revive Ping'] },
  // Platforms and regions (self-assigned in #📍・reaction-roles and in Onboarding).
  { key: 'xbox', name: 'Xbox', group: 'platform', emoji: '🟩' },
  { key: 'playstation', name: 'PlayStation', group: 'platform', emoji: '🟦', aliases: ['PS', 'PS4', 'PS5'] },
  { key: 'switch', name: 'Nintendo Switch', group: 'platform', emoji: '🟥', aliases: ['Switch'] },
  { key: 'mobile', name: 'Mobile', group: 'platform', emoji: '📱', aliases: ['Phone', 'Pocket Edition'] },
  { key: 'pc', name: 'PC', group: 'platform', emoji: '💻', aliases: ['Windows', 'Windows 10'] },
  { key: 'na', name: 'North America', group: 'region', emoji: '🦅', aliases: ['NA'] },
  { key: 'sa', name: 'South America', group: 'region', emoji: '🦜', aliases: ['SA'] },
  { key: 'eu', name: 'Europe', group: 'region', emoji: '🏰', aliases: ['EU'] },
  { key: 'africa', name: 'Africa', group: 'region', emoji: '🦁', aliases: ['AF'] },
  { key: 'middleeast', name: 'Middle East', group: 'region', emoji: '🐪', aliases: ['ME'] },
  { key: 'asia', name: 'Asia', group: 'region', emoji: '🏯', aliases: ['AS'] },
  { key: 'oce', name: 'Oceania', group: 'region', emoji: '🦘', aliases: ['OCE', 'Oceanic'] },
];

// Role groups used by channel access, AutoMod exemptions and grants. `extraNames` also counts EXISTING roles
// with those names (e.g. a "Staff" role the owner already made) - they are never edited, only referenced.
export const GROUPS = {
  staff: { roles: ['owner', 'admin', 'moderator', 'helper'], extraNames: ['Staff', 'Staff Team', 'Co-Owner'] },
  admins: { roles: ['owner', 'admin'], extraNames: ['Co-Owner'] },
};

// Order: lift other bots' roles (Arcane, Carl-bot, GiveawayBot...) to just below ours so they can hand out
// level and reaction roles, then the `top: true` roles this script created. Existing roles keep their order.
export const ORDER = { liftBotRoles: true };

// Channels that already exist and are only referenced (never created).
export const EXISTING = {
  verify: { names: ['verify', 'verification'] },
  welcome: { names: ['welcome', 'welcomes'] },
  rules: { names: ['rules'] },
  partnerships: { names: ['partnerships', 'partners'] },
  reactionRoles: { names: ['reaction-roles', 'roles', 'self-roles'] },
  giveaways: { names: ['giveaways'] },
  tickets: { names: ['tickets'] },
  transcripts: { names: ['transcripts'] },
  moderatorOnly: { names: ['moderator-only'] },
  discordUpdates: { names: ['discord-updates'] },
  realmChat: { names: ['realm-chat'] },
  realmPlayerlist: { names: ['realm-playerlist'] },
  botCommands: { names: ['bot-commands'] },
  general: { names: ['general'] },
  afk: { names: ['AFK'], kind: 'voice' },
};

// Categories. create: true = made when missing. access: members (same as the server's verify gate), staff, admins.
export const CATEGORIES = [
  { key: 'important', name: 'IMPORTANT CHANNELS', aliases: ['important', 'information', 'info'], access: 'members' },
  { key: 'community', name: 'COMMUNITY CHANNELS', aliases: ['community'], access: 'members' },
  { key: 'voice', name: 'VOICE CHANNELS', aliases: ['voice', 'voice chat'], access: 'members' },
  { key: 'staff', name: 'STAFF', aliases: ['staff only', 'staff channels', 'staff chat'], access: 'staff', create: true },
];

// New channels. They copy the visibility of their category (synced to it where the category already matches
// its channels). mode: read = members can read and react but not type; chat = members can type.
// slowmode in seconds. access overrides the category (staff / admins).
export const CHANNELS = [
  { key: 'announcements', name: '📣・announcements', category: 'important', type: 'announcement', mode: 'read', aliases: ['news'],
    topic: 'Official PREMIUM SKYGEN news. Want a ping? Grab Announcement Ping in #📍・reaction-roles.' },
  { key: 'howToJoin', name: '📖・how-to-join', category: 'important', mode: 'read', aliases: ['how-to-play', 'server-ip'],
    topic: 'How to join PREMIUM SKYGEN on mobile, PC, Xbox, PlayStation and Switch.' },
  { key: 'linkAccount', name: '🔗・link-account', category: 'important', mode: 'read', aliases: ['link', 'linking', 'connect'],
    topic: 'Link Discord and Minecraft: /connect in #🤖・bot-commands, then /link CODE in game.' },
  { key: 'faq', name: '❓・faq', category: 'important', mode: 'read', aliases: ['questions'],
    topic: 'Answers to the common questions. Still stuck? Open a ticket in #🎫・tickets.' },
  { key: 'leaderboards', name: '🏆・leaderboards', category: 'important', mode: 'read', aliases: ['leaderboard'],
    topic: 'Top players - updated automatically.' },
  { key: 'serverStatus', name: '📊・server-status', category: 'important', mode: 'read', aliases: ['status'],
    topic: 'Live server status and player count.' },
  { key: 'buildsShowcase', name: '📸・builds-showcase', category: 'community', mode: 'chat', slowmode: 30, aliases: ['builds', 'showcase'],
    topic: 'Show off your island, gens and builds - screenshots and clips. Chat in #💬・general.' },
  { key: 'trading', name: '🤝・trading', category: 'community', mode: 'chat', slowmode: 30, aliases: ['trade', 'trades'],
    topic: 'Trade in-game items with other players. Scams = ban. No real-money trading.' },
  { key: 'counting', name: '🔢・counting', category: 'community', mode: 'chat', aliases: ['count'],
    topic: 'Count up one number at a time. Wrong number or counting twice in a row resets it!' },
  { key: 'qotd', name: '🎲・qotd', category: 'community', mode: 'chat', aliases: ['question-of-the-day'],
    topic: 'Question of the day - answer it here.' },
  { key: 'levelUps', name: '⬆️・level-ups', category: 'community', mode: 'read', aliases: ['levels', 'level-up', 'levelups'],
    topic: 'Level-up messages. Chat to unlock Level 5, 10, 20, 30 and 50.' },
  { key: 'polls', name: '🗳️・polls', category: 'community', mode: 'read', aliases: ['poll'],
    topic: 'Vote on server decisions. Grab Poll Ping to get pinged.' },
  { key: 'staffChat', name: '📋・staff-chat', category: 'staff', aliases: ['staff'], topic: 'Staff only.' },
  { key: 'modLogs', name: '🛡️・mod-logs', category: 'staff', aliases: ['modlogs', 'mod-log', 'logs'], topic: 'AutoMod alerts and moderation logs.' },
  { key: 'botLogs', name: '🤖・bot-logs', category: 'staff', aliases: ['bot-log'], topic: 'PREMIUM SKYGEN bot log: links, deliveries, /give, bans.' },
  { key: 'anticheatAlerts', name: '⚠️・anticheat-alerts', category: 'staff', aliases: ['anticheat', 'ac-alerts'], topic: 'Anti-cheat alerts from the Minecraft server.' },
  { key: 'mcConsole', name: '🖥️・mc-console', category: 'staff', access: 'admins', aliases: ['console'], topic: 'Minecraft console (/console) - admins only.' },
  { key: 'gaming1', name: 'Gaming 1', category: 'voice', type: 'voice' },
  { key: 'gaming2', name: 'Gaming 2', category: 'voice', type: 'voice' },
  { key: 'music', name: 'Music', category: 'voice', type: 'voice', aliases: ['music-vc'] },
];

// Allows ADDED to existing channels for roles this script created (never for existing roles, never a deny).
export const GRANTS = [
  { channels: ['moderatorOnly', 'transcripts'], group: 'staff', allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'] },
];

// Server settings (--apply only). Levels only ever go UP: a stricter current setting is kept.
// suppressJoinMessages 'auto' = turn Discord's "X joined" messages off when our bot's welcome module exists.
export const SETTINGS = {
  verificationLevel: 'Medium',
  defaultMessageNotifications: 'OnlyMentions',
  explicitContentFilter: 'AllMembers',
  systemChannel: 'welcome',
  suppressJoinMessages: 'auto',
  afkChannel: 'afk',
  afkTimeout: 300,
};

// Native AutoMod. Discord allows one Spam, one Mention-spam and one Preset rule per server (an existing one is
// kept) and six Keyword rules. Staff groups are exempt; alerts go to the mod-logs channel. World chat (realmChat)
// is exempt from every rule: the owner wants that tab unmoderated.
export const AUTOMOD = [
  { key: 'spam', name: 'SkyGen - Spam', trigger: 'Spam', alert: 'modLogs', exempt: 'staff',
    exemptChannels: ['realmChat'], block: 'Slow down - that looked like spam.' },
  { key: 'mentions', name: 'SkyGen - Mention spam', trigger: 'MentionSpam', mentionLimit: 5, raidProtection: true,
    alert: 'modLogs', exempt: 'staff', exemptChannels: ['realmChat'], timeoutSeconds: 600, block: 'Too many mentions in one message (max 5).' },
  { key: 'badwords', name: 'SkyGen - Bad words', trigger: 'KeywordPreset', presets: ['Profanity', 'Slurs', 'SexualContent'],
    alert: 'modLogs', exempt: 'staff', exemptChannels: ['realmChat'], block: 'Keep it friendly and SFW, please.' },
  { key: 'invites', name: 'SkyGen - Invite links', trigger: 'Keyword', alert: 'modLogs', exempt: 'staff',
    exemptChannels: ['partnerships', 'realmChat'], block: 'Server invites are only allowed in #🤝・partnerships.',
    regex: ['(?i)(discord(app)?\\.com/invite|discord\\.gg|dsc\\.gg|invite\\.gg)/[a-z0-9-]+'] },
];

// --community: turn on Community + Onboarding. Discord sends staff-only notices ("Community updates") to
// updatesChannel, so it stays on the private #moderator-only (members never see those notices).
export const COMMUNITY = {
  rulesChannel: 'rules',
  updatesChannel: 'moderatorOnly',
  onboarding: [
    { title: 'What do you play on?', single: false, group: 'platform' },
    { title: 'Where are you from?', single: true, group: 'region' },
    { title: 'Which pings do you want?', single: false,
      roles: ['ping_announcements', 'ping_updates', 'ping_events', 'ping_polls', 'ping_qotd', 'ping_revive'] },
    { title: 'What are you into?', single: false, roles: ['ping_giveaways', 'ping_sneakpeeks', 'ping_partnerships'] },
  ],
};

// Messages: content/server-content.json sections with "auto": true are posted once into channels where our bot
// has not posted yet. pin: section keys whose first message is pinned.
export const CONTENT = { file: 'content/server-content.json', pin: ['rules'] };

// Button panels from the community module. replaces: the content section the panel stands in for;
// intro: a content section posted just before the panels. A panel never goes up without its builder.
export const PANELS = [
  { key: 'verify', channel: 'verify', builder: 'verify', replaces: 'verify' },
  { key: 'roles', channel: 'reactionRoles', builder: 'roles', intro: 'rolePanels' },
];

// Popular bots (by application id): shown in the plan so the owner sees what is added and where it fits.
export const BOTS = [
  { id: '294882584201003009', name: 'GiveawayBot', use: 'giveaways in #🎉・giveaways, ping Giveaway Ping' },
  { id: '557628352828014614', name: 'Ticket Tool', use: 'ticket panel in #🎫・tickets, transcripts to #transcripts' },
  { id: '437808476106784770', name: 'Arcane', use: 'XP + level roles (Level 5-50), level-up messages in #⬆️・level-ups' },
  { id: '235148962103951360', name: 'Carl-bot', use: 'logging, autoroles, extra reaction roles' },
  { id: '302050872383242240', name: 'Disboard', use: '/bump in #🤖・bot-commands every 2 hours' },
];

export default {
  guildId: GUILD_ID, clientId: CLIENT_ID, serverName: SERVER_NAME, reinviteUrl: REINVITE_URL,
  roles: ROLES, groups: GROUPS, order: ORDER, existing: EXISTING, categories: CATEGORIES, channels: CHANNELS,
  grants: GRANTS, settings: SETTINGS, automod: AUTOMOD, community: COMMUNITY, content: CONTENT, panels: PANELS, bots: BOTS,
};

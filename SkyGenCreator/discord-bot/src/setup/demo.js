// The PREMIUM SKYGEN server as the owner described it (channel list + "almost everything is locked behind a
// verify role"), as a fake guild. `--demo` plans/applies against this instead of Discord; the tests use it too.
// Unknowns are filled with Discord's defaults for a new server: the gate role is called "Verified", the bot's
// role sits at the top, Community is off and the only bot is ours.
import { CLIENT_ID, GUILD_ID, SERVER_NAME } from './blueprint.js';
import { createFakeGuild } from './fake-guild.js';

const LOCKED = (extra = {}) => [{ role: '@everyone', deny: ['ViewChannel'] }, { role: 'Verified', allow: ['ViewChannel'], ...extra }];
const READ_ONLY = LOCKED({ deny: ['SendMessages'] });
const STAFF_ONLY = [{ role: '@everyone', deny: ['ViewChannel'] }];

export function demoDescription() {
  return structuredClone(describe());
}

function describe() {
  return {
    id: GUILD_ID,
    name: SERVER_NAME,
    memberCount: 1,
    features: [],
    bot: { id: CLIENT_ID, name: SERVER_NAME },
    settings: { verificationLevel: 1, defaultMessageNotifications: 0, explicitContentFilter: 1, systemChannel: '💬・general', afkTimeout: 300 },
    roles: [
      { name: SERVER_NAME, botId: CLIENT_ID, permissions: ['Administrator'] },
      { name: 'Server Booster', booster: true, color: 0xf47fff, hoist: true },
      { name: 'Verified' },
    ],
    channels: [
      // "Events" and "Server Boosts" at the top of the sidebar are Discord's own entries, not channels.
      { name: 'moderator-only', parent: null, overwrites: STAFF_ONLY },
      { name: 'transcripts', parent: null, overwrites: STAFF_ONLY },
      { name: 'ADD "PREMIUMSKYGEN" 2 JOIN', type: 'voice', parent: null, overwrites: [{ role: '@everyone', allow: ['ViewChannel'], deny: ['Connect'] }] },
      { name: 'Verify Here !', type: 'category', overwrites: [{ role: '@everyone', allow: ['ViewChannel'], deny: ['SendMessages'] }, { role: 'Verified', deny: ['ViewChannel'] }] },
      { name: '✅・verify', sync: true },
      { name: 'IMPORTANT CHANNELS', type: 'category', overwrites: READ_ONLY },
      ...['👋・welcome', '⚡・boosts', '📜・rules', '🎉・giveaways', '🤝・partnerships', '🎮🆕・realm-updates', '🌐🆕・discord-updates',
        '💲・donation-items', '📍・reaction-roles', '👀・sneak-peaks'].map((name) => ({ name, sync: true })),
      { name: 'TICKETS', type: 'category', overwrites: READ_ONLY },
      { name: '🎫・tickets', sync: true },
      { name: 'COMMUNITY CHANNELS', type: 'category', overwrites: LOCKED() },
      ...['💬・general', '😂・memes', '📈・lfg-proofs', '❗・report', '💡・suggestions', '🤖・bot-commands', '🎮・realm-chat'].map((name) => ({ name, sync: true })),
      { name: '🎮・realm-playerlist', overwrites: READ_ONLY },
      { name: 'VOICE CHANNELS', type: 'category', overwrites: LOCKED() },
      ...['MAIN VC', 'AFK', 'STREAM CHANNEL'].map((name) => ({ name, type: 'voice', sync: true })),
      { name: 'funi admin vc :3', type: 'voice', overwrites: STAFF_ONLY },
    ],
    automod: [],
  };
}

export function createDemoGuild() {
  return createFakeGuild(demoDescription());
}

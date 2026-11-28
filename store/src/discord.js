// Discord over plain REST (no gateway connection, so it works inside a Worker).
import catalog from './catalog.js';

const API = 'https://discord.com/api/v10';
const GREEN = 0x57f287, BLURPLE = 0x5865f2;

async function dc(env, method, path, body, headers = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'DiscordBot (skygen-store, 1.0)',
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(`Discord ${res.status}: ${json?.message || 'request failed'}`);
    err.status = res.status;
    err.code = json?.code;
    throw err;
  }
  return json;
}

const isUnknown = (e) => e.code === 10007 || e.code === 10013 || e.status === 404;

// Member lookup, cached briefly per isolate to keep us well under Discord's rate limits.
const cache = new Map();
async function getMember(env, discordId) {
  const hit = cache.get(discordId);
  if (hit && Date.now() - hit.at < 30_000) return hit.member;
  let member = null;
  try { member = await dc(env, 'GET', `/guilds/${env.DISCORD_GUILD_ID}/members/${discordId}`); }
  catch (e) { if (!isUnknown(e)) throw e; }
  if (cache.size > 500) cache.clear();
  cache.set(discordId, { member, at: Date.now() });
  return member;
}

export async function isGuildMember(env, discordId) {
  return !!(await getMember(env, discordId));
}

// Is the linked Discord user in our server, and does the name the visitor typed belong to them?
// Accepts username, display name, server nickname or numeric ID (leading @ and legacy #0 ignored).
const norm = (s) => String(s || '').trim().replace(/^@/, '').replace(/#0{1,4}$/, '').toLowerCase();
export async function matchMember(env, discordId, typed) {
  const member = await getMember(env, discordId);
  if (!member) return { member: false, matches: false };
  const u = member.user || {};
  const names = [u.username, u.global_name, member.nick || u.global_name || u.username, u.id].map(norm).filter(Boolean);
  return { member: true, matches: names.includes(norm(typed)), displayName: u.global_name || u.username };
}

// Finds ONE server member from the Discord name a visitor typed (username, display name, nickname or numeric ID).
// Needs the "Server Members Intent" switched on for the bot in the Discord Developer Portal (Bot page).
// -> { member } | { member: null } | { ambiguous: true }
export async function findMemberByName(env, typed) {
  const q = norm(typed);
  if (!q) return { member: null };
  if (/^\d{15,25}$/.test(q)) {
    const m = await getMember(env, q);
    return { member: m ? { id: q, displayName: m.user?.global_name || m.user?.username } : null };
  }
  const list = await dc(env, 'GET', `/guilds/${env.DISCORD_GUILD_ID}/members/search?query=${encodeURIComponent(q.slice(0, 32))}&limit=25`);
  const exact = (get) => list.filter((m) => norm(get(m)) === q);
  // usernames are unique on Discord, so they win; display names / nicknames only count when exactly one member has it
  let hits = exact((m) => m.user?.username);
  if (hits.length !== 1) hits = hits.length ? hits : exact((m) => m.user?.global_name);
  if (hits.length !== 1 && !hits.length) hits = exact((m) => m.nick);
  if (hits.length > 1) return { ambiguous: true };
  if (!hits.length) return { member: null };
  const u = hits[0].user;
  return { member: { id: u.id, displayName: u.global_name || u.username } };
}

async function sendToUser(env, discordId, embed) {
  try {
    const ch = await dc(env, 'POST', '/users/@me/channels', { recipient_id: discordId });
    await dc(env, 'POST', `/channels/${ch.id}/messages`, { embeds: [embed] });
    return;
  } catch { /* DMs closed - fall back to channel */ }
  const chId = env.DISCORD_NOTIFY_CHANNEL_ID;
  if (!chId) return;
  await dc(env, 'POST', `/channels/${chId}/messages`, {
    content: `<@${discordId}>`, embeds: [embed], allowed_mentions: { users: [discordId] },
  });
}

const baseId = (id) => (String(id || '').startsWith('test-') ? String(id).slice(5) : String(id || ''));
const pkgName = (o) => {
  const b = Object.hasOwn(catalog, baseId(o.package_id)) ? catalog[baseId(o.package_id)] : null;
  if (!b) return o.package_id;
  return String(o.package_id).startsWith('test-') ? `[TEST] ${b.name}` : b.name;
};

// Staff alert / audit line in a private channel. Off unless the DISCORD_ALERT_CHANNEL_ID secret is set.
// Never pings anyone (allowed_mentions parse is empty).
export async function alert(env, text) {
  const ch = String(env.DISCORD_ALERT_CHANNEL_ID || '').trim();
  if (!/^\d{5,25}$/.test(ch)) return;
  await dc(env, 'POST', `/channels/${ch}/messages`, {
    content: String(text).replace(/[\r\n]+/g, ' ').slice(0, 1800),
    allowed_mentions: { parse: [] },
  });
}

// Needs the "Manage Roles" permission, and the bot's role must sit ABOVE the role it hands out.
export async function grantRole(env, discordId, roleId) {
  if (!roleId) return;
  await dc(env, 'PUT', `/guilds/${env.DISCORD_GUILD_ID}/members/${discordId}/roles/${roleId}`, null,
    { 'X-Audit-Log-Reason': 'Store purchase' });
}

// Manual orders (custom chat tag, tag change): open a private ticket thread for the buyer.
// Needs the TICKETS_CHANNEL_ID secret (the #tickets text channel). TICKET_STAFF_ROLE_IDS (comma list) is optional.
async function openManualTicket(env, o) {
  const parent = String(env.TICKETS_CHANNEL_ID || '').trim();
  if (!/^\d{5,25}$/.test(parent)) return null;
  const roles = String(env.TICKET_STAFF_ROLE_IDS || '').split(',').map((s) => s.trim()).filter((s) => /^\d{5,25}$/.test(s)).slice(0, 5);
  const isChange = baseId(o.package_id) === 'tag-change';
  const ref = String(o.id).slice(0, 8);
  const thread = await dc(env, 'POST', `/channels/${parent}/threads`, {
    name: `${isChange ? 'tag-change' : 'custom-tag'}-${ref}`,
    type: 12,
    invitable: false,
    auto_archive_duration: 10080,
  }, { 'X-Audit-Log-Reason': 'Store purchase' });
  try {
    await dc(env, 'PUT', `/channels/${thread.id}/thread-members/${o.discord_id}`, null);
    const steps = isChange
      ? ['1. Reply here with your NEW tag text.', '2. Tell us the colour(s) you want.', '3. Staff will check it and apply it. This can take a little while.', '4. We will tell you here when it is done.']
      : ['1. Reply here with the exact text you want for your chat tag.', '2. Tell us the colour(s) you want.', '3. Staff will check it against the server rules and apply it. This can take a little while.', '4. We will tell you here when it is done.'];
    await dc(env, 'POST', `/channels/${thread.id}/messages`, {
      content: [`<@${o.discord_id}>`, ...roles.map((r) => `<@&${r}>`)].join(' '),
      allowed_mentions: { users: [o.discord_id], roles },
      embeds: [{
        color: BLURPLE,
        title: `${pkgName(o)} - what happens next`,
        description: 'Thanks for your purchase! Please follow these steps:\n\n' + steps.join('\n'),
        footer: { text: `Order ${ref} | ${o.mc_gamertag}` },
      }],
    });
  } catch (e) {
    console.error('ticket thread follow-up failed', e.message);
  }
  return thread;
}

export async function notifyPaid(env, o) {
  const manual = Object.hasOwn(catalog, baseId(o.package_id)) && catalog[baseId(o.package_id)].manual;
  let ticketUrl = null;
  if (manual) {
    try {
      const thread = await openManualTicket(env, o);
      if (thread?.id) ticketUrl = `https://discord.com/channels/${env.DISCORD_GUILD_ID}/${thread.id}`;
    } catch (e) {
      console.error('ticket creation failed', e.message);
    }
  }
  return sendToUser(env, o.discord_id, {
    color: GREEN,
    title: 'Payment received',
    description: manual
      ? (ticketUrl
        ? `Thanks! We got your payment for **${pkgName(o)}**. A private ticket has been opened for you: ${ticketUrl} - reply there with the text and colour you want. Staff will finish it.`
        : `Thanks! We got your payment for **${pkgName(o)}**. Open a ticket in the tickets channel with ref **${o.package_id}** and the text and colour you want. Staff will finish it.`)
      : `Thanks! **${pkgName(o)}** for **${o.mc_gamertag}** is queued. Your Discord role is applied now; in-game perks arrive the next time that account is online.`,
  });
}
export async function notifyDelivered(env, o) {
  const recipient = o.recipient_discord_id || o.discord_id;
  const gift = recipient !== o.discord_id;
  const embed = (description) => ({ color: BLURPLE, title: 'Delivered in-game', description });
  await sendToUser(env, recipient, embed(gift
    ? `**${pkgName(o)}**, a gift from <@${o.discord_id}>, was delivered to **${o.mc_gamertag}**. Enjoy SkyGen!`
    : `**${pkgName(o)}** was delivered to **${o.mc_gamertag}**. Enjoy SkyGen!`));
  if (gift) await sendToUser(env, o.discord_id, embed(`**${pkgName(o)}** was delivered to **${o.mc_gamertag}**.`));
}

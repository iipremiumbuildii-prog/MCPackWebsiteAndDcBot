// Builds the full plan from a snapshot: printable sections + the ordered actions --apply runs.
import { findGateRole } from './perms.js';
import { PARTS, bindingIds, channelText, createContext, roleText } from './plan-ctx.js';
import { planChannels } from './plan-channels.js';
import { planContent, planPanels } from './plan-posts.js';
import { planRoles } from './plan-roles.js';
import { planAutomod, planCommunity, planSettings } from './plan-server.js';

/** --only / --community -> the Set of parts to plan. Unknown part names throw with the valid list. */
export function resolveParts(only, community = false) {
  if (only?.length) {
    const bad = only.filter((p) => !PARTS.includes(p));
    if (bad.length) throw new Error(`unknown part${bad.length > 1 ? 's' : ''} ${bad.join(', ')} - use ${PARTS.join(', ')}`);
    return new Set(only);
  }
  return new Set(PARTS.filter((p) => p !== 'community' || community));
}

/**
 * buildPlan(snap, { bp, state, parts, content, kit, botPosted }) ->
 *   { sections, actions, bindings, gate, parts, counts }
 * state = this server's slice of data/setup-state.json; botPosted = Map(channelId -> { ours, others }).
 */
export function buildPlan(snap, opts) {
  const ctx = createContext({ ...opts, snap, parts: opts.parts ?? resolveParts() });
  ctx.gate = findGateRole(snap);
  planRoles(ctx);
  planChannels(ctx);
  planSettings(ctx);
  planAutomod(ctx);
  planCommunity(ctx);
  planContent(ctx);
  planPanels(ctx);
  planNextSteps(ctx);
  const counts = { create: 0, change: 0, keep: 0, skip: 0, warn: 0 };
  const MARK = { '+': 'create', '~': 'change', '=': 'keep', '-': 'skip', '!': 'warn' };
  for (const s of ctx.sections) for (const l of s.lines) if (MARK[l.mark]) counts[MARK[l.mark]]++;
  return { sections: ctx.sections, actions: ctx.actions, bindings: bindingIds(ctx), gate: ctx.gate, parts: [...ctx.parts], counts, ctx };
}

function planNextSteps(ctx) {
  const { snap, bp } = ctx;
  const sec = ctx.section('AFTER THIS (by hand)');
  const has = (key) => ctx.roles.get(key)?.id || ctx.roles.get(key)?.status === 'create';
  const ch = (key) => (ctx.channels.get(key)?.id || ctx.channels.get(key)?.status === 'create' ? channelText(ctx, key) : null);
  const steps = [];
  if (ch('botLogs')) steps.push(`/setup log-channel ${ch('botLogs')}`);
  if (ch('realmChat')) steps.push(`/setup chat-channel ${ch('realmChat')}`);
  if (has('moderator')) steps.push(`/setup staff-role ${roleText(ctx, 'moderator')}`);
  if (has('admin')) steps.push(`/setup admin-role ${roleText(ctx, 'admin')}`);
  if (has('linked')) steps.push(`/setup linked-role ${roleText(ctx, 'linked')}`);
  if (steps.length) sec.add('i', `in Discord, run: ${steps.join(' | ')}`);
  const present = new Set(snap.bots.map((b) => b.id));
  for (const bot of bp.bots ?? []) {
    sec.add(present.has(bot.id) ? '=' : 'i', `${bot.name}: ${present.has(bot.id) ? 'in the server' : 'not added yet'} - ${bot.use}`);
  }
  const others = snap.bots.filter((b) => b.id !== snap.me.id && !(bp.bots ?? []).some((x) => x.id === b.id));
  if (others.length) sec.add('=', `other bots: ${others.map((b) => b.name).join(', ')}`);
  sec.add('i', 'added a bot after this run? run `node scripts/setup-server.mjs --apply --only order` to lift its role above the roles it hands out');
  sec.add('i', 'ping roles are not mentionable on purpose: staff and bots with "Mention @everyone, @here and All Roles" can still ping them');
  if (has('owner')) sec.add('i', `give yourself ${roleText(ctx, 'owner')} and your staff their roles (staff also need ${roleText(ctx, 'member')} to see member channels)`);
}

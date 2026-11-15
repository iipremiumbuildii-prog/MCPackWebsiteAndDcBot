// CONTENT and PANELS parts: post the content agent's "auto" messages and the community module's button panels
// once - only into channels where our bot hasn't posted yet (state file + the channel's recent messages).
import { findChannelId, renderSection } from './content.js';
import { normName } from './names.js';
import { channelText } from './plan-ctx.js';

/** Every channel a message can land in or link to: existing ones plus the ones this run creates. */
export function projectedChannels(ctx) {
  const list = ctx.snap.channels.map((c) => ({ id: c.id, name: c.name, kind: c.kind }));
  for (const map of [ctx.channels, ctx.categories]) {
    for (const b of map.values()) if (!b.id && b.status === 'create') list.push({ id: `new:${b.key}`, name: b.name, kind: b.kind, key: b.key });
  }
  return list;
}

/** Binding key of a channel id/placeholder, so actions can point at channels made in the same run. */
function channelRef(ctx, hit) {
  if (hit.startsWith('new:')) return { key: hit.slice(4) };
  return { id: hit };
}

function postedBefore(ctx, channelId) {
  if (!channelId || channelId.startsWith('new:')) return null;
  const seen = ctx.botPosted.get(channelId);
  if (seen?.ours > 0) return `the bot already has ${seen.ours} message${seen.ours > 1 ? 's' : ''} there`;
  const st = ctx.state;
  const inState = [...Object.values(st.posts ?? {}), ...Object.values(st.panels ?? {})].some((p) => p?.channelId === channelId);
  return inState ? 'an earlier run already posted there' : null;
}

function othersNote(ctx, channelId) {
  const seen = ctx.botPosted.get(channelId);
  return seen?.others ? ` (it has ${seen.others} message${seen.others > 1 ? 's' : ''} from others - check nothing is doubled)` : '';
}

const label = (ch) => (ch ? `#${ch.name}` : '?');

export function planContent(ctx) {
  if (!ctx.parts.has('content')) return;
  const sec = ctx.section('MESSAGES (content/server-content.json)');
  const content = ctx.content;
  if (!content?.ok) {
    sec.add('-', `no messages to post: ${content?.file ?? 'content file'} - ${content?.error ?? 'not loaded'}`);
    return;
  }
  const channels = projectedChannels(ctx);
  const byPanel = new Set((ctx.bp.panels ?? []).flatMap((p) => [p.replaces, p.intro]).filter(Boolean));
  const blocked = new Map();
  for (const s of content.sections) {
    if (!s.auto) continue;
    if (byPanel.has(s.key)) {
      sec.add('i', `${s.key}: posted with its button panel (see PANELS)`);
      continue;
    }
    const hit = findChannelId(channels, s.channel);
    const ch = channels.find((c) => c.id === hit);
    if (!hit) {
      sec.add('-', `${s.key}: no channel ${s.channel} - skipped`);
      continue;
    }
    if (ctx.state.posts?.[s.key]) {
      sec.add('=', `${s.key}: already posted in ${label(ch)}`);
      continue;
    }
    const why = blocked.get(hit) ?? postedBefore(ctx, hit);
    if (why) {
      blocked.set(hit, why);
      sec.add('=', `${s.key}: not posted - ${why} in ${label(ch)}`);
      continue;
    }
    const { messages, problems } = renderSection(s, content, (name) => findChannelId(channels, name));
    if (problems.length) {
      sec.add('-', `${s.key}: waiting for you - ${problems.join(', ')} in ${ctx.bp.content?.file ?? content.file}${problems.some((p) => /\{(ip|port|gamertag)\}/.test(p)) ? ' (meta.placeholders.<name>.value, or CONTENT_IP / CONTENT_PORT / CONTENT_GAMERTAG in .env)' : ''}`);
      continue;
    }
    const pin = (ctx.bp.content?.pin ?? []).includes(s.key) || s.pin;
    ctx.act('content', 'content.post', `post ${s.key} in #${s.channel}`, { key: s.key, channel: channelRef(ctx, hit), pin });
    const embeds = messages.reduce((n, m) => n + m.embeds.length, 0);
    sec.add('+', `post ${s.key} in ${label(ch)}: ${messages.length} message${messages.length > 1 ? 's' : ''}, ${embeds} embed${embeds === 1 ? '' : 's'}${pin ? ', pinned' : ''}${othersNote(ctx, hit)}`);
  }
}

export function planPanels(ctx) {
  if (!ctx.parts.has('panels')) return;
  const sec = ctx.section('PANELS (community module)');
  const channels = projectedChannels(ctx);
  for (const p of ctx.bp.panels ?? []) {
    const b = ctx.channels.get(p.channel);
    if (!b?.id && b?.status !== 'create') {
      sec.add('-', `${p.key} panel: no ${p.channel} channel - skipped`);
      continue;
    }
    const hit = b.id ?? `new:${p.channel}`;
    if (ctx.state.panels?.[p.key]) {
      sec.add('=', `${p.key} panel: already posted in ${channelText(ctx, p.channel)}`);
      continue;
    }
    const why = postedBefore(ctx, hit);
    if (why) {
      sec.add('=', `${p.key} panel: not posted - ${why} in ${channelText(ctx, p.channel)}`);
      continue;
    }
    const builder = ctx.kit?.[p.builder];
    if (!builder) {
      const note = (ctx.kit?.notes ?? []).find((n) => n.startsWith(p.builder === 'roles' ? 'role panels' : 'verify'));
      sec.add('-', `${p.key} panel: skipped - ${note ?? 'its builder is not available'}`);
      continue;
    }
    let intro = null;
    if (p.intro && ctx.content?.ok) {
      const s = ctx.content.sections.find((x) => x.key === p.intro && x.auto);
      if (s) {
        const { problems } = renderSection(s, ctx.content, (name) => findChannelId(channels, name));
        if (problems.length) sec.add('!', `${p.intro} intro not posted: ${problems.join(', ')}`);
        else intro = p.intro;
      }
    }
    const gateKey = 'member';
    ctx.act('panels', 'panel.post', `post the ${p.key} panel in ${channelText(ctx, p.channel)}`, {
      key: p.key, builder: p.builder, channel: b.id ? { id: b.id } : { key: p.channel }, intro, gateRole: gateKey,
      rulesChannel: 'rules',
    });
    if (p.builder === 'verify') {
      const role = ctx.roles.get(gateKey);
      sec.add('+', `post the verify panel in ${channelText(ctx, p.channel)}: the ✅ Verify button gives @${role?.name ?? 'Member'}${othersNote(ctx, hit)}`);
    } else {
      const panels = builder.panels ?? [];
      const sizes = panels.map((x) => `${x.id} ${x.roles.length}`).join(', ');
      sec.add('+', `post ${intro ? 'the intro + ' : ''}${panels.length} role panel${panels.length === 1 ? '' : 's'} (${sizes}) in ${channelText(ctx, p.channel)}${othersNote(ctx, hit)}`);
      const missing = panels.flatMap((x) => x.roles).filter((n) => ![...ctx.roles.values()].some((r) => normName(r.name) === normName(n) && (r.id || r.status === 'create')));
      if (missing.length) sec.add('!', `roles the panels need but won't exist: ${missing.join(', ')} (their buttons are left out)`);
    }
  }
}

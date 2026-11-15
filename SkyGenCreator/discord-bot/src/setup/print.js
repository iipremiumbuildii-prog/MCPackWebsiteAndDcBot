// Text output: the server as it is now (roles, channels + overwrites, bots, settings, AutoMod) and the plan.
import {
  AutoModerationRuleTriggerType as TRIGGER,
  GuildDefaultMessageNotifications as NOTIFY,
  GuildExplicitContentFilter as FILTER,
  GuildVerificationLevel as VERIFY,
} from 'discord.js';
import { colorLabel } from './names.js';
import { audience, isAdmin, overwriteSummary } from './perms.js';

const enumName = (e, v) => Object.keys(e).find((k) => e[k] === v && Number.isNaN(Number(k))) ?? String(v);
const MARKS = { '+': '  + ', '~': '  ~ ', '=': '  = ', '-': '  - ', '!': '  ! ', i: '    ' };

export function printSnapshot(snap, gate, out) {
  const g = snap.guild;
  out(`Server: ${g.name} (${g.id})${g.memberCount ? ` - ${g.memberCount} members` : ''}`);
  const top = snap.roleById.get(snap.me.topRoleId);
  out(`Bot: ${snap.me.name} (${snap.me.id}) - Administrator: ${snap.me.isAdmin ? 'yes' : 'NO'} - highest role: ${top ? `@${top.name}` : 'none'}`);
  out('');
  out(`== ROLES NOW (${snap.roles.length}, top to bottom) ==`);
  for (const r of snap.roles) {
    const tags = [
      r.botId ? (r.botId === snap.me.id ? 'this bot' : 'bot') : null,
      r.booster ? 'booster' : null,
      r.managed && !r.botId && !r.booster ? 'integration' : null,
      isAdmin(r.permissions) ? 'Administrator' : null,
      r.hoist ? 'shown separately' : null,
      r.color ? colorLabel(r.color) : null,
      gate?.role.id === r.id ? 'VERIFY GATE' : null,
    ].filter(Boolean);
    out(`  @${r.name}${tags.length ? `  [${tags.join(', ')}]` : ''}`);
  }
  out('');
  out(`== CHANNELS NOW (${snap.channels.filter((c) => c.kind !== 'category').length} + ${snap.channels.filter((c) => c.kind === 'category').length} categories) ==`);
  let inCategory = false;
  for (const c of snap.channels) {
    if (c.kind === 'category') {
      inCategory = true;
      out(`  [${c.name}]  ${visibility(snap, c)}`);
      out(`      overwrites: ${overwriteSummary(snap, c.overwrites)}`);
      continue;
    }
    const pad = inCategory && c.parentId ? '    ' : '  ';
    const name = c.kind === 'voice' ? `🔊 ${c.name}` : `#${c.name}`;
    const parent = c.parentId ? snap.channelById.get(c.parentId) : null;
    const synced = parent && sameOverwrites(c.overwrites, parent.overwrites);
    out(`${pad}${name}  ${visibility(snap, c)}${synced ? '  (synced)' : ''}`);
    if (!synced) out(`${pad}    overwrites: ${overwriteSummary(snap, c.overwrites)}`);
  }
  out('');
  out('== BOTS NOW ==');
  out(snap.bots.length ? `  ${snap.bots.map((b) => `${b.name}${b.id === snap.me.id ? ' (this bot)' : ''}`).join(', ')}` : '  none found (bots show up through their own role)');
  out('');
  out('== SETTINGS NOW ==');
  out(`  verification ${enumName(VERIFY, g.verificationLevel)}, notifications ${enumName(NOTIFY, g.defaultMessageNotifications)}, media filter ${enumName(FILTER, g.explicitContentFilter)}`);
  const ch = (id) => (id ? `#${snap.channelById.get(id)?.name ?? id}` : 'none');
  out(`  system channel ${ch(g.systemChannelId)}, AFK ${ch(g.afkChannelId)} after ${g.afkTimeout / 60} min, Community ${g.features.includes('COMMUNITY') ? 'on' : 'off'}`);
  const rules = snap.automod;
  out(`  AutoMod: ${rules ? (rules.length ? rules.map((r) => `"${r.name}" (${enumName(TRIGGER, r.triggerType)})`).join(', ') : 'no rules') : `unknown (${snap.automodError ?? 'not readable'})`}`);
  out('');
  out('== VERIFY GATE ==');
  const pub = snap.channels.filter((c) => c.kind !== 'category' && audience(snap, c).everyone);
  out(`  @everyone can see ${pub.length} channel${pub.length === 1 ? '' : 's'}: ${pub.map((c) => (c.kind === 'voice' ? `🔊 ${c.name}` : `#${c.name}`)).join(', ') || 'none'}`);
  out(gate
    ? `  @${gate.role.name} unlocks ${gate.unlocked} of ${gate.locked} locked channels${gate.hidesVerify ? ' and is hidden from #verify' : ''} -> used as the Member role`
    : '  no single role unlocks the locked channels -> new channels copy their category as-is; a Member role is made if missing');
}

function visibility(snap, c) {
  const a = audience(snap, c);
  if (a.everyone) return 'visible to: @everyone';
  return `visible to: ${a.roles.map((r) => `@${r.name}`).join(', ') || 'admins only'}`;
}

function sameOverwrites(a, b) {
  if (a.length !== b.length) return false;
  return a.every((o) => b.some((p) => p.id === o.id && p.allow === o.allow && p.deny === o.deny));
}

export function printPlan(plan, out, { mode = 'plan' } = {}) {
  out('');
  out(`== PLAN (${mode === 'apply' ? 'applying now' : 'read-only - nothing is changed'}; parts: ${plan.parts.join(', ')}) ==`);
  out('   + add   ~ change   = already fine   - skipped   ! needs a look');
  for (const s of plan.sections) {
    if (!s.lines.length) continue;
    out('');
    out(`-- ${s.title} --`);
    for (const l of s.lines) out(`${MARKS[l.mark] ?? '    '}${l.text}`);
  }
  out('');
  const c = plan.counts;
  out(`Summary: ${plan.actions.length} step${plan.actions.length === 1 ? '' : 's'} to run - ${c.create} to add, ${c.change} to change, ${c.keep} already fine, ${c.skip} skipped, ${c.warn} to look at.`);
}

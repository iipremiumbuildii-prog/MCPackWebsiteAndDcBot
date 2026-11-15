// SETTINGS, AUTOMOD and COMMUNITY parts. Settings only ever get stricter; AutoMod rules are only added; Community
// and Onboarding run only with --community and are skipped cleanly when Discord refuses them.
import {
  AutoModerationActionType as AT,
  AutoModerationRuleKeywordPresetType as PRESET,
  AutoModerationRuleTriggerType as TRIGGER,
  GuildDefaultMessageNotifications as NOTIFY,
  GuildExplicitContentFilter as FILTER,
  GuildSystemChannelFlags as SYSFLAG,
  GuildVerificationLevel as VERIFY,
} from 'discord.js';
import { normName } from './names.js';
import { canSend, canView } from './perms.js';
import { channelText, channelUsable, groupRefs, refsText, roleUsable } from './plan-ctx.js';

const nameOf = (enumObj, v) => Object.keys(enumObj).find((k) => enumObj[k] === v && Number.isNaN(Number(k))) ?? String(v);
const SINGLETON = new Set([TRIGGER.Spam, TRIGGER.KeywordPreset, TRIGGER.MentionSpam]);
const TRIGGER_LABEL = { [TRIGGER.Keyword]: 'Keyword', [TRIGGER.Spam]: 'Spam', [TRIGGER.KeywordPreset]: 'Preset words', [TRIGGER.MentionSpam]: 'Mention spam' };

export function planSettings(ctx) {
  const { snap, bp } = ctx;
  const want = bp.settings;
  if (!want || !ctx.parts.has('settings')) return;
  const sec = ctx.section('SERVER SETTINGS');
  const g = snap.guild;
  const patch = {};
  const refs = {};
  const level = (label, key, enumObj, target, raiseOnly) => {
    const t = enumObj[target];
    if (t === undefined) throw new Error(`blueprint settings.${key}: unknown value "${target}"`);
    if (g[key] === t || (raiseOnly && g[key] > t)) sec.add('=', `${label}: ${nameOf(enumObj, g[key])}${g[key] > t ? ' (stricter than the blueprint - kept)' : ''}`);
    else {
      patch[key] = t;
      sec.add('~', `${label}: ${nameOf(enumObj, g[key])} -> ${target}`);
    }
  };
  level('verification level', 'verificationLevel', VERIFY, want.verificationLevel, true);
  level('default notifications', 'defaultMessageNotifications', NOTIFY, want.defaultMessageNotifications, false);
  level('explicit media filter', 'explicitContentFilter', FILTER, want.explicitContentFilter, true);

  if (want.systemChannel) {
    const b = ctx.channels.get(want.systemChannel);
    if (!b?.id) sec.add('-', `system messages channel: no ${want.systemChannel} channel - skipped`);
    else if (g.systemChannelId === b.id) sec.add('=', `system messages go to ${channelText(ctx, want.systemChannel)}`);
    else {
      refs.systemChannel = want.systemChannel;
      sec.add('~', `system messages (joins, boosts) -> ${channelText(ctx, want.systemChannel)}`);
    }
  }
  if (want.suppressJoinMessages) {
    const suppress = want.suppressJoinMessages === 'auto' ? Boolean(ctx.kit?.welcome) : want.suppressJoinMessages === true;
    const on = (g.systemChannelFlags & SYSFLAG.SuppressJoinNotifications) !== 0;
    if (suppress && !on) {
      patch.systemChannelFlags = g.systemChannelFlags | SYSFLAG.SuppressJoinNotifications;
      sec.add('~', "Discord's own \"X joined\" messages off - our bot posts the welcome (boost messages stay on)");
    } else if (suppress) sec.add('=', 'Discord join messages are already off');
    else sec.add('=', `Discord join messages stay on${want.suppressJoinMessages === 'auto' ? " (our bot's welcome module wasn't found)" : ''}`);
  }
  if (want.afkChannel) {
    const b = ctx.channels.get(want.afkChannel);
    if (!b?.id) sec.add('-', `AFK channel: no voice channel named ${want.afkChannel} - skipped`);
    else if (g.afkChannelId === b.id && g.afkTimeout === want.afkTimeout) sec.add('=', `AFK channel ${channelText(ctx, want.afkChannel)} after ${g.afkTimeout / 60} min`);
    else {
      if (g.afkChannelId !== b.id) refs.afkChannel = want.afkChannel;
      if (g.afkTimeout !== want.afkTimeout) patch.afkTimeout = want.afkTimeout;
      sec.add('~', `AFK channel -> ${channelText(ctx, want.afkChannel)} after ${want.afkTimeout / 60} min idle`);
    }
  }
  if (Object.keys(patch).length || Object.keys(refs).length) ctx.act('settings', 'guild.edit', 'update server settings', { patch, refs });
}

function ruleFor(ctx, spec) {
  const trigger = TRIGGER[spec.trigger];
  if (!trigger) throw new Error(`blueprint automod.${spec.key}: unknown trigger "${spec.trigger}"`);
  const metadata = {};
  if (spec.presets) metadata.presets = spec.presets.map((p) => PRESET[p]);
  if (spec.regex) metadata.regexPatterns = spec.regex;
  if (spec.keywords) metadata.keywordFilter = spec.keywords;
  if (spec.mentionLimit) metadata.mentionTotalLimit = spec.mentionLimit;
  if (spec.raidProtection) metadata.mentionRaidProtectionEnabled = true;
  const actions = [{ type: AT.BlockMessage, metadata: spec.block ? { customMessage: spec.block.slice(0, 150) } : {} }];
  const alert = spec.alert && channelUsable(ctx, spec.alert) ? spec.alert : null;
  if (alert) actions.push({ type: AT.SendAlertMessage, channel: alert });
  if (spec.timeoutSeconds && trigger === TRIGGER.MentionSpam) actions.push({ type: AT.Timeout, metadata: { durationSeconds: spec.timeoutSeconds } });
  const exemptRoles = spec.exempt ? groupRefs(ctx, spec.exempt) : [];
  const exemptChannels = (spec.exemptChannels ?? []).filter((k) => channelUsable(ctx, k));
  return { name: spec.name, triggerType: trigger, triggerMetadata: metadata, actions, exemptRoles, exemptChannels, alert };
}

export function planAutomod(ctx) {
  const { snap, bp, state } = ctx;
  if (!bp.automod?.length || !ctx.parts.has('automod')) return;
  const sec = ctx.section('AUTOMOD');
  const existing = snap.automod;
  if (!existing) sec.add('!', `couldn't read the AutoMod rules (${snap.automodError ?? 'needs Manage Server'}) - --apply checks again before adding any`);
  let keywordCount = (existing ?? []).filter((r) => r.triggerType === TRIGGER.Keyword).length;
  for (const spec of bp.automod) {
    const rule = ruleFor(ctx, spec);
    const same = (existing ?? []).find((r) => normName(r.name) === normName(spec.name) || r.id === state.automod?.[spec.key]);
    if (same) {
      sec.add('=', `AutoMod "${same.name}" already exists`);
      continue;
    }
    const twin = SINGLETON.has(rule.triggerType) ? (existing ?? []).find((r) => r.triggerType === rule.triggerType) : null;
    if (twin) {
      sec.add('=', `already has a ${TRIGGER_LABEL[rule.triggerType]} rule ("${twin.name}") - Discord allows one, kept as is`);
      continue;
    }
    if (rule.triggerType === TRIGGER.Keyword && keywordCount >= 6) {
      sec.add('-', `"${spec.name}" skipped: Discord allows 6 keyword rules and the server has ${keywordCount}`);
      continue;
    }
    if (rule.triggerType === TRIGGER.Keyword) keywordCount++;
    ctx.act('automod', 'automod.create', `add AutoMod rule "${spec.name}"`, { key: spec.key, rule });
    const what = rule.actions.map((a) => (a.type === AT.BlockMessage ? 'block' : a.type === AT.SendAlertMessage ? `alert in ${channelText(ctx, a.channel)}` : `${spec.timeoutSeconds / 60} min timeout`));
    const extra = rule.exemptChannels.length ? `, allowed in ${rule.exemptChannels.map((k) => channelText(ctx, k)).join(', ')}` : '';
    const detail = spec.trigger === 'MentionSpam' ? ` (> ${spec.mentionLimit} mentions, raid protection)` : spec.presets ? ` (${spec.presets.join(', ')})` : '';
    sec.add('+', `add AutoMod "${spec.name}"${detail}: ${what.join(' + ')}; exempt ${refsText(ctx, rule.exemptRoles)}${extra}`);
    if (spec.alert && !rule.alert) sec.add('!', `"${spec.name}": no ${spec.alert} channel, so no alert - run the channels part first`);
  }
}

export function planCommunity(ctx) {
  const { snap, bp } = ctx;
  if (!bp.community) return;
  const sec = ctx.section('COMMUNITY + ONBOARDING');
  if (!ctx.parts.has('community')) {
    sec.add('i', `not included - add --community to turn on Community${snap.guild.features.includes('COMMUNITY') ? ' (already on)' : ''} and Onboarding questions`);
    return;
  }
  const c = bp.community;
  const isOn = snap.guild.features.includes('COMMUNITY');
  const rules = ctx.channels.get(c.rulesChannel);
  const updates = ctx.channels.get(c.updatesChannel);
  if (!rules?.id || !updates?.id) {
    sec.add('-', `Community skipped: needs existing ${c.rulesChannel} and ${c.updatesChannel} channels`);
  } else if (!isOn) {
    ctx.act('community', 'community.enable', 'turn on Community', { rules: c.rulesChannel, updates: c.updatesChannel, verificationLevel: snap.guild.verificationLevel });
    sec.add('+', `turn on Community: rules ${channelText(ctx, c.rulesChannel)}, Discord's staff notices -> ${channelText(ctx, c.updatesChannel)} (private)`);
  } else if (!snap.guild.rulesChannelId || !snap.guild.publicUpdatesChannelId) {
    ctx.act('community', 'community.enable', 'set the Community channels', { rules: c.rulesChannel, updates: c.updatesChannel, verificationLevel: snap.guild.verificationLevel });
    sec.add('~', 'Community is on; set its missing rules / updates channel');
  } else sec.add('=', 'Community is already on');

  if (snap.onboarding?.enabled && snap.onboarding.prompts > 0) {
    sec.add('=', `Onboarding is already on with ${snap.onboarding.prompts} questions - left as is`);
    return;
  }
  const prompts = [];
  for (const q of c.onboarding ?? []) {
    const keys = q.group ? bp.roles.filter((r) => r.group === q.group).map((r) => r.key) : q.roles ?? [];
    const options = keys.filter((k) => roleUsable(ctx, k)).map((k) => {
      const spec = bp.roles.find((r) => r.key === k);
      return { title: ctx.roles.get(k).name, emoji: spec?.emoji ?? null, role: k };
    });
    if (options.length) prompts.push({ title: q.title, singleSelect: Boolean(q.single), options });
  }
  const pub = snap.channels.filter((ch) => ch.kind === 'text' && canView(snap, ch, []));
  const talk = pub.filter((ch) => canSend(snap, ch, []));
  const enabled = pub.length >= 7 && talk.length >= 5;
  ctx.act('community', 'onboarding.edit', 'set up Onboarding questions', { prompts, defaultChannelIds: pub.map((ch) => ch.id), enabled });
  sec.add('+', `Onboarding questions: ${prompts.map((p) => `"${p.title}" (${p.options.length})`).join(', ')} - each answer gives the matching role`);
  sec.add('i', `default channels = the ones @everyone can see: ${pub.map((ch) => `#${ch.name}`).join(', ') || 'none'}`);
  if (!enabled) {
    sec.add('!', `Onboarding is saved but left OFF: Discord needs 7 default channels @everyone can see (5 they can type in) and the verify gate shows ${pub.length} (${talk.length} to type in). The verify button stays the way in; turn Onboarding on later in Server Settings > Onboarding if you open more channels.`);
  }
}

// --apply: runs the plan's actions one by one (sequential, a short pause after every Discord call, 429/5xx
// retried), records every id it creates or posts in the state file right away, and never stops the whole run
// for one failed step. Symbolic refs ({ role: key }, { key }) are resolved to ids as things get created.
import {
  AutoModerationActionType as AT,
  AutoModerationRuleEventType as EVENT,
  AutoModerationRuleTriggerType as TRIGGER,
  GuildExplicitContentFilter as FILTER,
  GuildOnboardingMode,
  GuildOnboardingPromptType,
  GuildVerificationLevel as VERIFY,
} from 'discord.js';
import { findChannelId, renderSection } from './content.js';
import { normName } from './names.js';
import { computeRoleOrder } from './plan-roles.js';

const REASON = 'PREMIUM SKYGEN server setup';
const NO_PINGS = Object.freeze({ parse: [] });
const SINGLETON = new Set([TRIGGER.Spam, TRIGGER.KeywordPreset, TRIGGER.MentionSpam]);
const TRANSIENT_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET']);

export class SkipStep extends Error {}

/** Short, owner-friendly reason for a Discord error. */
export function explain(err) {
  const code = err?.code;
  if (code === 50013) return 'Missing Permissions - the bot needs Administrator and its role near the top of the role list';
  if (code === 50001) return 'Missing Access - the bot cannot see that channel';
  if (code === 30005) return 'the server has the maximum of 250 roles';
  if (code === 30013) return 'the server has the maximum of 500 channels';
  if (code === 30035) return 'Discord limit reached for this kind of AutoMod rule';
  const msg = String(err?.message ?? err).split('\n').slice(0, 3).join(' ');
  return code ? `${msg} (Discord code ${code})` : msg;
}

function retryAfterMs(err) {
  const ms = Number(err?.retryAfter ?? err?.timeToReset ?? (err?.rawError?.retry_after ?? 0) * 1000);
  return Math.min(60_000, Math.max(500, Number.isFinite(ms) && ms > 0 ? ms : 2000));
}

/** Runs fn; on 429, 5xx or a dropped connection waits and tries again (up to `tries` times in all). */
export async function withRetry(fn, { tries = 4, sleep }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = Number(err?.status ?? err?.httpStatus ?? 0);
      const transient = status === 429 || status >= 500 || TRANSIENT_CODES.has(err?.code);
      if (!transient || attempt >= tries) throw err;
      await sleep(status === 429 ? retryAfterMs(err) : 1000 * 2 ** (attempt - 1));
    }
  }
}

let snowSeq = 0n;
/** A fresh snowflake for new Onboarding prompts/options (Discord wants ids even for new ones). */
export function newSnowflake(now = Date.now()) {
  snowSeq = (snowSeq + 1n) & 0xfffn;
  return String(((BigInt(now) - 1420070400000n) << 22n) | snowSeq);
}

function resolveOverwrites(list, env) {
  const out = [];
  let dropped = 0;
  for (const o of list ?? []) {
    const id = o.target.id ?? (o.target.role ? env.ids.roles[o.target.role] : null) ?? (o.target.me ? env.api.botId : null);
    if (!id) {
      dropped++;
      continue;
    }
    out.push({ id, type: o.type, allow: o.allow, deny: o.deny });
  }
  return { overwrites: out, dropped };
}

const channelIdOf = (env, ref) => ref?.id ?? env.ids.channels[ref?.key] ?? null;

async function sendAll(env, channelId, payloads, onSent) {
  for (const p of payloads) {
    const msg = await env.call(() => env.api.send(channelId, { allowedMentions: NO_PINGS, ...p }));
    onSent(msg.id);
  }
}

function renderFor(env, key) {
  const section = env.content?.ok ? env.content.sections.find((s) => s.key === key) : null;
  if (!section) throw new SkipStep(`content section ${key} is gone from the content file`);
  const channels = env.api.listChannels();
  const r = renderSection(section, env.content, (name) => findChannelId(channels, name));
  if (r.problems.length) throw new SkipStep(`fill in first: ${r.problems.join(', ')}`);
  return r.messages;
}

const HANDLERS = {
  async 'role.create'(a, env) {
    const role = await env.call(() => env.api.createRole(a.role, REASON));
    env.ids.roles[a.key] = role.id;
    env.state.roles[a.key] = role.id;
    return `@${role.name} (${role.id})`;
  },

  async 'role.order'(a, env) {
    const roles = await env.api.fetchRoles();
    const mine = env.api.myRoleIds();
    const botRole = roles.find((r) => mine.includes(r.id));
    const topIds = a.topKeys.map((k) => env.ids.roles[k]).filter(Boolean);
    const res = computeRoleOrder(roles, { botRoleId: botRole?.id, ownBotId: env.api.botId, liftBots: a.liftBots, topIds });
    if (!res.changed) return res.reason ?? 'already in order';
    await env.call(() => env.api.setRolePositions(res.positions));
    return `${res.positions.length} roles below the bot put in order`;
  },

  async 'channel.create'(a, env) {
    let parentId = null;
    if (a.parent) {
      parentId = a.parent.id ?? env.ids.categories[a.parent.key] ?? null;
      if (!parentId) throw new SkipStep(`its category (${a.parent.key}) was not created`);
    }
    const { overwrites, dropped } = resolveOverwrites(a.channel.overwrites, env);
    const ch = await env.call(() => env.api.createChannel({ ...a.channel, parentId, overwrites }, REASON));
    if (a.category) {
      env.ids.categories[a.key] = ch.id;
      env.state.categories[a.key] = ch.id;
    } else {
      env.ids.channels[a.key] = ch.id;
      env.state.channels[a.key] = ch.id;
    }
    return `${ch.name} (${ch.id})${dropped ? ` - ${dropped} overwrite${dropped > 1 ? 's' : ''} left out (role not created)` : ''}`;
  },

  async 'overwrite.add'(a, env) {
    const roleId = env.ids.roles[a.target.role];
    if (!roleId) throw new SkipStep(`role ${a.target.role} was not created`);
    await env.call(() => env.api.addOverwrite(a.channelId, roleId, a.allow, REASON));
    env.state.grants[a.grantKey] = { roleId, channelId: a.channelId, at: env.now() };
    return 'allow added';
  },

  async 'guild.edit'(a, env) {
    const patch = { ...a.patch };
    for (const [field, key] of Object.entries(a.refs ?? {})) {
      const id = env.ids.channels[key];
      if (id) patch[field] = id;
    }
    if (!Object.keys(patch).length) throw new SkipStep('nothing left to change');
    await env.call(() => env.api.editGuild({ ...patch, reason: REASON }));
    return Object.keys(patch).join(', ');
  },

  async 'automod.create'(a, env) {
    const rule = a.rule;
    let existing = null;
    try {
      existing = await env.api.fetchAutomod();
    } catch {
      /* fall through: Discord rejects real duplicates of the one-per-server kinds anyway */
    }
    const dup = existing?.find((r) => normName(r.name) === normName(rule.name) || (SINGLETON.has(rule.triggerType) && r.triggerType === rule.triggerType));
    if (dup) throw new SkipStep(`the server already has "${dup.name}"`);
    const actions = rule.actions
      .map((x) => {
        if (x.type !== AT.SendAlertMessage) return { type: x.type, metadata: x.metadata ?? {} };
        const channel = env.ids.channels[x.channel];
        return channel ? { type: x.type, metadata: { channel } } : null;
      })
      .filter(Boolean);
    const created = await env.call(() =>
      env.api.createAutomod({
        name: rule.name,
        eventType: EVENT.MessageSend,
        triggerType: rule.triggerType,
        triggerMetadata: rule.triggerMetadata,
        actions,
        enabled: true,
        exemptRoles: rule.exemptRoles.map((r) => r.id ?? env.ids.roles[r.role]).filter(Boolean).slice(0, 20),
        exemptChannels: rule.exemptChannels.map((k) => env.ids.channels[k]).filter(Boolean).slice(0, 50),
        reason: REASON,
      }),
    );
    env.state.automod[a.key] = created.id;
    return `rule ${created.id}`;
  },

  async 'community.enable'(a, env) {
    const rules = env.ids.channels[a.rules];
    const updates = env.ids.channels[a.updates];
    if (!rules || !updates) throw new SkipStep('the rules / updates channel is missing');
    const features = env.api.features();
    const patch = { rulesChannel: rules, publicUpdatesChannel: updates, reason: REASON };
    if (!features.includes('COMMUNITY')) {
      patch.features = [...features, 'COMMUNITY'];
      patch.explicitContentFilter = FILTER.AllMembers;
      if ((a.verificationLevel ?? 0) < VERIFY.Low) patch.verificationLevel = VERIFY.Low;
    }
    try {
      await env.call(() => env.api.editGuild(patch));
    } catch (err) {
      throw new SkipStep(`Discord refused Community (${explain(err)}) - turn it on in Server Settings > Enable Community`);
    }
    return 'Community on';
  },

  async 'onboarding.edit'(a, env) {
    const prompts = a.prompts
      .map((p) => ({
        id: newSnowflake(env.now()),
        title: p.title,
        singleSelect: p.singleSelect,
        required: false,
        inOnboarding: true,
        type: GuildOnboardingPromptType.MultipleChoice,
        options: p.options
          .map((o) => ({ id: newSnowflake(env.now()), title: o.title, emoji: o.emoji ?? undefined, roles: [env.ids.roles[o.role]].filter(Boolean) }))
          .filter((o) => o.roles.length),
      }))
      .filter((p) => p.options.length);
    try {
      await env.call(() =>
        env.api.editOnboarding({ prompts, defaultChannels: a.defaultChannelIds, enabled: a.enabled, mode: GuildOnboardingMode.OnboardingDefault, reason: REASON }),
      );
    } catch (err) {
      throw new SkipStep(`Discord refused Onboarding (${explain(err)}) - set it up in Server Settings > Onboarding`);
    }
    return `${prompts.length} questions${a.enabled ? ', on' : ', saved but off'}`;
  },

  async 'content.post'(a, env) {
    const channelId = channelIdOf(env, a.channel);
    if (!channelId) throw new SkipStep('its channel was not created');
    const messages = renderFor(env, a.key);
    const sent = [];
    await sendAll(env, channelId, messages, (id) => {
      sent.push(id);
      env.state.posts[a.key] = { channelId, messageIds: [...sent], at: env.now() };
      env.save();
    });
    let pinNote = '';
    if (a.pin && sent[0]) {
      try {
        await env.call(() => env.api.pin(channelId, sent[0]));
        pinNote = ', pinned';
      } catch (err) {
        pinNote = ` (pin failed: ${explain(err)})`;
      }
    }
    return `${sent.length} message${sent.length === 1 ? '' : 's'}${pinNote}`;
  },

  async 'panel.post'(a, env) {
    const channelId = channelIdOf(env, a.channel);
    if (!channelId) throw new SkipStep('its channel was not created');
    const builder = env.kit?.[a.builder];
    if (!builder) throw new SkipStep('the community builder is not available');
    let payloads;
    let note = '';
    if (a.builder === 'verify') {
      const roleId = env.ids.roles[a.gateRole];
      if (!roleId) throw new SkipStep('there is no Member / verify role to give');
      payloads = builder.build({ roleId, serverName: env.serverName, rulesChannelId: env.ids.channels[a.rulesChannel] ?? null });
    } else {
      const r = builder.build({ guild: env.api.guild, serverName: env.serverName });
      payloads = r.payloads;
      if (r.missing?.length) note = ` - left out (role missing): ${r.missing.map((m) => m.name).join(', ')}`;
    }
    if (!payloads?.length) throw new SkipStep('the builder returned no panels');
    const intro = a.intro ? renderFor(env, a.intro) : [];
    const sent = [];
    const record = (id) => {
      sent.push(id);
      env.state.panels[a.key] = { channelId, messageIds: [...sent], at: env.now() };
      env.save();
    };
    await sendAll(env, channelId, intro, record);
    await sendAll(env, channelId, payloads, record);
    return `${sent.length} message${sent.length === 1 ? '' : 's'}${note}`;
  },
};

/**
 * applyPlan(plan, { api, state, save, out, sleep, delayMs, content, kit, serverName, now })
 * -> { ok, skipped, failed, results }. state = this server's slice (mutated); save() writes it.
 */
export async function applyPlan(plan, opts) {
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const delayMs = opts.delayMs ?? 400;
  const out = opts.out ?? (() => {});
  const env = {
    api: opts.api,
    state: opts.state,
    save: opts.save ?? (() => {}),
    content: opts.content,
    kit: opts.kit,
    serverName: opts.serverName ?? 'PREMIUM SKYGEN',
    now: opts.now ?? Date.now,
    ids: structuredClone(plan.bindings),
    async call(fn) {
      const r = await withRetry(fn, { sleep, tries: opts.tries ?? 4 });
      await sleep(delayMs);
      return r;
    },
  };
  const results = [];
  let deniedInARow = 0;
  const total = plan.actions.length;
  for (const [i, a] of plan.actions.entries()) {
    const tag = `[${String(i + 1).padStart(String(total).length)}/${total}]`;
    if (deniedInARow >= 3) {
      results.push({ action: a, status: 'skipped', detail: 'stopped after repeated permission errors' });
      continue;
    }
    try {
      const detail = await HANDLERS[a.kind](a, env);
      results.push({ action: a, status: 'ok', detail });
      out(`${tag} ok      ${a.label}${detail ? ` - ${detail}` : ''}`);
      deniedInARow = 0;
    } catch (err) {
      if (err instanceof SkipStep) {
        results.push({ action: a, status: 'skipped', detail: err.message });
        out(`${tag} skipped ${a.label} - ${err.message}`);
      } else {
        results.push({ action: a, status: 'failed', detail: explain(err) });
        out(`${tag} FAILED  ${a.label} - ${explain(err)}`);
        deniedInARow = err?.code === 50013 || err?.code === 50001 ? deniedInARow + 1 : 0;
      }
    }
    env.save();
  }
  const count = (s) => results.filter((r) => r.status === s).length;
  const summary = { ok: count('ok'), skipped: count('skipped'), failed: count('failed') };
  env.state.runs.push({ at: env.now(), ...summary });
  env.save();
  if (deniedInARow >= 3) out('Stopped early: Discord kept saying "Missing Permissions". Give the bot Administrator and drag its role to the top, then run again.');
  return { ...summary, results, ids: env.ids };
}

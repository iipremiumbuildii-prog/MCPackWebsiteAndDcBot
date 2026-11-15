// The setup script's command line: read the server, print it and the plan, and (--apply) carry the plan out.
// The token is read from DISCORD_TOKEN (environment or discord-bot/.env) and never printed.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { PACKAGE_ROOT, parseEnv } from '../config.js';
import { discordApi } from './api.js';
import { applyPlan } from './apply.js';
import bp from './blueprint.js';
import { findChannelId, loadContent } from './content.js';
import { createDemoGuild } from './demo.js';
import { findByNames } from './names.js';
import { loadPanelKit } from './panels.js';
import { buildPlan, resolveParts } from './plan.js';
import { PARTS } from './plan-ctx.js';
import { findGateRole } from './perms.js';
import { printPlan, printSnapshot } from './print.js';
import { fetchSnapshot } from './snapshot.js';
import { openState } from './state.js';

export const USAGE = `PREMIUM SKYGEN server setup

  node scripts/setup-server.mjs            show the server and what setup would add (read-only, the default)
  node scripts/setup-server.mjs --apply    do it (the bot needs Administrator)

Options
  --plan               read-only (default)
  --apply              create the missing roles/channels, settings, AutoMod, messages and panels
  --only <parts>       only these parts, comma separated: ${PARTS.join(', ')}
  --community          also turn on Community + Onboarding (optional; skipped cleanly if Discord refuses)
  --demo               no Discord: run against a copy of the server as described (try --demo --apply)
  --guild <id>         another server id (default GUILD_ID from .env, else PREMIUM SKYGEN)
  --delay <ms>         pause after each Discord call during --apply (default 400)
  --help

Safe to run again: it never deletes, renames or re-permissions existing things, and data/setup-state.json
remembers what it made and posted.`;

export function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      plan: { type: 'boolean' },
      apply: { type: 'boolean' },
      only: { type: 'string', multiple: true },
      community: { type: 'boolean' },
      demo: { type: 'boolean' },
      guild: { type: 'string' },
      delay: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
    allowPositionals: false,
  });
  if (values.plan && values.apply) throw new Error('use --plan or --apply, not both');
  const only = (values.only ?? []).flatMap((s) => s.split(',')).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const delay = values.delay === undefined ? 400 : Number(values.delay);
  if (!Number.isInteger(delay) || delay < 0 || delay > 10_000) throw new Error('--delay must be a whole number of milliseconds (0-10000)');
  if (values.guild !== undefined && !/^\d{17,20}$/.test(values.guild)) throw new Error('--guild must be a server id (17-20 digits)');
  return { mode: values.apply ? 'apply' : 'plan', only, community: Boolean(values.community) || only.includes('community'), demo: Boolean(values.demo), guild: values.guild ?? null, delay, help: Boolean(values.help) };
}

function readEnvFile(env, root) {
  const file = env.ENV_FILE ?? path.join(root, '.env');
  try {
    return parseEnv(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

/** Which existing channels the plan may post into; their last 50 messages are counted (read-only). */
async function scanMessages(snap, api, content, parts) {
  const ids = new Set();
  if (parts.has('content') && content?.ok) {
    for (const s of content.sections) if (s.auto) ids.add(findChannelId(snap.channels, s.channel));
  }
  if (parts.has('panels')) {
    for (const p of bp.panels) {
      const ref = bp.existing[p.channel];
      const ch = ref ? findByNames(snap.channels, ref.names, (c) => c.kind === 'text') : null;
      if (ch) ids.add(ch.id);
    }
  }
  const seen = new Map();
  for (const id of ids) {
    if (!id) continue;
    try {
      seen.set(id, await api.countMessages(id));
    } catch {
      /* no access: treated as "no messages from the bot" - the state file still prevents re-posting */
    }
  }
  return seen;
}

async function runWith({ snap, api, args, parts, content, kit, state, out, label }) {
  out(label);
  printSnapshot(snap, findGateRole(snap), out);
  const botPosted = await scanMessages(snap, api, content, parts);
  const plan = buildPlan(snap, { bp, state: state.guild, parts, content, kit, botPosted, community: args.community });
  printPlan(plan, out, { mode: args.mode });
  if (!snap.me.isAdmin) {
    out('');
    out(`The bot does not have Administrator here. Re-invite it with Administrator, then run again:\n  ${bp.reinviteUrl}`);
    if (args.mode === 'apply') return { code: 2, plan };
  }
  if (args.mode === 'plan') {
    out('');
    out('Nothing was changed. Run again with --apply to do the steps above.');
    return { code: 0, plan };
  }
  if (!plan.actions.length) {
    out('');
    out('Nothing to do - the server already matches the blueprint.');
    return { code: 0, plan };
  }
  out('');
  out(`== APPLYING ${plan.actions.length} STEPS ==`);
  const res = await applyPlan(plan, { api, state: state.guild, save: state.save, out, delayMs: args.delay, content, kit, serverName: bp.serverName });
  out('');
  out(`Done: ${res.ok} ok, ${res.skipped} skipped, ${res.failed} failed.${state.file ? ` Recorded in ${path.relative(process.cwd(), state.file) || state.file}.` : ''}`);
  if (res.failed) out('Failed steps are safe to retry: run the same command again.');
  return { code: res.failed ? 1 : 0, plan, result: res };
}

async function runDemo(args, ctx) {
  const guild = createDemoGuild();
  const api = discordApi(guild);
  const state = openState(null, guild.id);
  const label = 'DEMO - a fake copy of the server as described (no Discord connection, nothing real changes)\n';
  const first = await runWith({ ...ctx, snap: await fetchSnapshot(guild), api, args: { ...args, delay: 0 }, state, label });
  if (args.mode !== 'apply') return first.code;
  const again = buildPlan(await fetchSnapshot(guild), { bp, state: state.guild, parts: ctx.parts, content: ctx.content, kit: ctx.kit, community: args.community });
  ctx.out('');
  ctx.out(`Second run on the result: ${again.actions.length} step${again.actions.length === 1 ? '' : 's'} left${again.actions.length ? `: ${again.actions.map((a) => a.label).join('; ')}` : ' - nothing is duplicated'}.`);
  return first.code;
}

function loginAndWait(client, token, ms = 30_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Discord did not answer within ${ms / 1000} s`)), ms);
    client.once(Events.ClientReady, () => {
      clearTimeout(timer);
      resolve();
    });
    client.login(token).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/** main(argv, { env, out, root }) -> exit code (0 ok, 1 error / failed steps, 2 missing permissions or access). */
export async function main(argv, io = {}) {
  const env = io.env ?? process.env;
  const root = io.root ?? PACKAGE_ROOT;
  const rawOut = io.out ?? ((line) => process.stdout.write(`${line}\n`));
  let args;
  try {
    args = parseCli(argv);
  } catch (err) {
    rawOut(`${err.message}\n\n${USAGE}`);
    return 1;
  }
  if (args.help) {
    rawOut(USAGE);
    return 0;
  }
  const fileEnv = readEnvFile(env, root);
  const merged = { ...fileEnv, ...env };
  const token = (merged.DISCORD_TOKEN ?? '').trim();
  const out = (line) => rawOut(token.length > 8 ? String(line).split(token).join('[redacted]') : String(line));
  let parts;
  try {
    parts = resolveParts(args.only, args.community);
  } catch (err) {
    out(err.message);
    return 1;
  }
  const content = loadContent(path.join(root, bp.content.file), { env: merged });
  const kit = await loadPanelKit(root);
  const ctx = { parts, content, kit, out };
  if (args.demo) return runDemo(args, ctx);

  if (!token) {
    out('DISCORD_TOKEN is not set. Put it in discord-bot/.env (DISCORD_TOKEN=...) - or try `--demo` to see the plan without Discord.');
    return 1;
  }
  const guildId = args.guild ?? (merged.GUILD_ID && /^\d{17,20}$/.test(merged.GUILD_ID.trim()) ? merged.GUILD_ID.trim() : bp.guildId);
  const stateFile = path.join(path.resolve(root, (merged.DATA_DIR ?? '').trim() || 'data'), 'setup-state.json');
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  try {
    try {
      await loginAndWait(client, token);
    } catch (err) {
      const bad = err?.code === 'TokenInvalid' || /token/i.test(String(err?.message));
      out(bad ? 'Discord rejected DISCORD_TOKEN. Developer Portal > your application > Bot > Reset Token, paste it into .env.' : `Could not connect to Discord: ${err?.message ?? err}`);
      return 1;
    }
    let guild;
    try {
      guild = await client.guilds.fetch(guildId);
    } catch (err) {
      out(`The bot can't open server ${guildId} (${err?.message ?? err}). Invite it with Administrator:\n  ${bp.reinviteUrl}`);
      return 2;
    }
    const snap = await fetchSnapshot(guild);
    const state = openState(stateFile, guild.id);
    const label = `PREMIUM SKYGEN server setup - ${args.mode === 'apply' ? 'APPLY' : 'PLAN'}\n`;
    const r = await runWith({ ...ctx, snap, api: discordApi(guild), args, state, label });
    return r.code;
  } catch (err) {
    out(`Setup stopped: ${err?.message ?? err}`);
    return 1;
  } finally {
    await client.destroy();
  }
}

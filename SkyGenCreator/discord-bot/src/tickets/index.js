// Tickets: the bot's own ticket system (Ticket Tool's panel belongs to Ticket Tool and can't be moved by us).
// A panel with 🚨 Report a Player, 🛠️ Support, 💲 Purchase / Donation and ⚖️ Ban Appeal is kept in the report
// channel and the tickets channel (found by name, or /setup tickets). A button opens a short form, then a private
// thread under the tickets channel with Claim / Close for staff; closing posts a transcript to #transcripts.
//
//   import { wireTickets } from "../tickets/index.js";
//   const detach = wireTickets(ctx);              // before login; ctx.tickets.schedule() once logged in
//   client.on(Events.InteractionCreate, (i) => ctx.tickets?.onInteraction(i));   // in discord/gateway.js
//
// Every minute the panels are checked (one read of the last 50 messages per channel). Nothing here changes
// permissions: a missing bot permission is logged once, by name, for the owner to grant.

import { MessageFlags } from "discord.js";
import { info, NO_MENTIONS } from "../discord/embeds.js";
import { getConfig as communityConfig } from "../community/config.js";
import { NEEDS, PREFIX, getState, getTicketConfig, missingPerms, mutateState, ticketChannel } from "./config.js";
import { createPanels } from "./panel.js";
import { onForm, onOpenButton } from "./open.js";
import { onClaim, onClose, onCloseYes } from "./manage.js";

export const TICKET_TICK_MS = 60_000;
const WARN_EVERY_MS = 10 * 60_000;
const PERMS_REMIND_MS = 6 * 60 * 60_000;
const PRUNE_EVERY_MS = 30 * 60_000;
const MEMBER_FETCH_GAP_MS = 10 * 60_000;
const MEMBER_FETCH_TIME_MS = 15_000;
const PRUNE_BATCH = 25;

export { PREFIX } from "./config.js";

/** opts: { now } (tests). -> the ticket service (also put on ctx.tickets by wireTickets). */
export function createTickets(ctx, { now = Date.now } = {}) {
  const warned = new Map();
  let permsSig = null;
  let permsAt = 0;
  let lastPrune = 0;
  let pruneAt = 0; // where the next prune starts in the list of open tickets
  let membersAt = -Infinity;
  let running = null;

  const t = {
    ctx,
    now,
    recent: new Map(), // userId -> when they last opened a ticket
    flood: [],
    opening: new Set(),
    closing: new Set(),

    warnOnce(key, text) {
      if (now() - (warned.get(key) ?? -Infinity) < WARN_EVERY_MS) return;
      warned.set(key, now());
      ctx.log.warn(text);
    },

    audit(text) {
      return Promise.resolve(ctx.audit?.send?.(info("Tickets", text))).catch(() => false);
    },

    async guild() {
      const c = ctx.client;
      const id = ctx.config.guildId;
      if (!c || !id) return null;
      return c.guilds?.cache?.get(id) ?? (await Promise.resolve(c.guilds?.fetch?.(id)).catch(() => null)) ?? null;
    },

    /**
     * Fills the member cache (for roles that can't be pinged), at most once per 10 minutes. Only with the Server
     * Members Intent (without it Discord never answers and discord.js waits 2 minutes), and never longer than 15 s.
     */
    async fetchMembers(guild) {
      if (ctx.state?.intents?.members === false) return;
      if (now() - membersAt < MEMBER_FETCH_GAP_MS) return;
      membersAt = now();
      await Promise.resolve(guild.members?.fetch?.({ time: MEMBER_FETCH_TIME_MS })).catch(() => {});
    },

    /** Missing bot permissions per ticket channel: [{ channel, job, missing }]. */
    async permissionProblems(guild = null) {
      const g = guild ?? (await t.guild());
      if (!g) return [];
      const cfg = getTicketConfig(ctx.store);
      if (!cfg.enabled) return []; // tickets off: nothing to nag about
      const me = g.members?.me;
      const out = [];
      const add = (channel, job, missing) => {
        if (!channel || !missing.length) return;
        const hit = out.find((p) => p.channel.id === channel.id);
        if (hit) hit.missing = [...new Set([...hit.missing, ...missing])];
        else out.push({ channel, job, missing });
      };
      const report = await ticketChannel(g, cfg, "report");
      const tickets = await ticketChannel(g, cfg, "tickets");
      const transcripts = await ticketChannel(g, cfg, "transcripts");
      add(report, "panel", missingPerms(report, me, NEEDS.panel));
      add(tickets, "panel", missingPerms(tickets, me, NEEDS.panel));
      add(tickets, "threads", missingPerms(tickets, me, NEEDS.threads));
      add(transcripts, "transcripts", missingPerms(transcripts, me, NEEDS.transcripts));
      return out;
    },

    /**
     * Logs the missing permissions in ONE line when they change (and every 6 hours while they stay missing).
     * Never rejects: it is also called without await.
     */
    async reportPerms(force = false) {
      let problems = [];
      try {
        problems = await t.permissionProblems();
      } catch (err) {
        ctx.log.debug?.(`[tickets] permission check failed: ${err?.message ?? err}`);
        return [];
      }
      const sig = JSON.stringify(problems.map((p) => [p.channel.id, p.missing]));
      if (!problems.length) {
        permsSig = sig;
        return problems;
      }
      if (sig === permsSig && now() - permsAt < (force ? WARN_EVERY_MS : PERMS_REMIND_MS)) return problems;
      permsSig = sig;
      permsAt = now();
      const list = problems.map((p) => `#${p.channel.name ?? p.channel.id}: ${p.missing.join(", ")}`).join("; ");
      ctx.log.warn(`[tickets] the bot is missing permissions it needs for tickets - the owner has to grant them (Server Settings > Roles > the bot's role, or each channel's Permissions): ${list}`);
      return problems;
    },

    /** Drops open tickets whose thread was deleted or locked by hand (25 per run, taking turns through all of them). */
    async prune(guild) {
      lastPrune = now();
      const all = Object.keys(getState(ctx.store).open);
      const from = all.length ? pruneAt % all.length : 0;
      const ids = [...all.slice(from), ...all.slice(0, from)].slice(0, PRUNE_BATCH);
      pruneAt = from + ids.length;
      for (const id of ids) {
        let gone = false;
        const th = guild.channels?.cache?.get(id) ?? (await Promise.resolve(guild.channels?.fetch?.(id)).catch((err) => {
          gone = err?.code === 10003 || /unknown channel/i.test(String(err?.message)); // a network hiccup is not "deleted"
          return null;
        }));
        if (th ? !(th.locked && th.archived) : !gone) continue;
        mutateState(ctx.store, (s) => {
          delete s.open[id];
        });
      }
    },
  };

  const panels = createPanels({
    ctx,
    now,
    warnOnce: t.warnOnce,
    botId: () => ctx.client?.user?.id ?? null,
    serverName: () => communityConfig(ctx.store).serverName,
  });

  async function run({ force = false } = {}) {
    const c = ctx.client;
    if (!c || (typeof c.isReady === "function" && !c.isReady())) return { state: "not ready" };
    const guild = await t.guild();
    if (!guild) return { state: "no server" };
    const cfg = getTicketConfig(ctx.store);
    if (!cfg.enabled) {
      const removed = await panels.removeExcept([], guild);
      return { state: "off", removed };
    }
    const found = [await ticketChannel(guild, cfg, "report"), await ticketChannel(guild, cfg, "tickets")].filter((ch) => ch && typeof ch.send === "function");
    const targets = found.filter((ch, i) => found.findIndex((x) => x.id === ch.id) === i);
    if (!targets.length) t.warnOnce("no-panel-channels", "[tickets] no report or tickets channel found for the ticket panel - pick them with /setup tickets");
    const removed = await panels.removeExcept(targets.map((ch) => ch.id), guild);
    const results = {};
    for (const ch of targets) results[ch.id] = await panels.ensure(ch, { force, buryAfter: cfg.buryAfter });
    await t.reportPerms();
    if (now() - lastPrune >= PRUNE_EVERY_MS) await t.prune(guild);
    return { state: "on", results, removed };
  }

  /** One check of the panels. Runs one at a time; `force` re-posts both panels now. */
  t.tick = async (opts = {}) => {
    while (running) {
      if (!opts.force && !opts.wait) return running;
      await running.catch(() => {});
    }
    running = run(opts)
      .catch((err) => {
        ctx.log.warn(`[tickets] panel check failed: ${err?.stack ?? err}`);
        return { state: "error" };
      })
      .finally(() => {
        running = null;
      });
    return running;
  };

  let soon = null;
  /** A panel check in a moment (after login, after /setup). */
  t.schedule = (ms = 1500) => {
    if (soon) return;
    soon = setTimeout(() => {
      soon = null;
      void t.tick();
    }, ms);
    soon.unref?.();
  };

  /** Our buttons and forms ("sgtk:..."). -> true when it was ours. */
  t.onInteraction = async (interaction) => {
    const id = String(interaction?.customId ?? "");
    if (!id.startsWith(PREFIX)) return false;
    const button = typeof interaction.isButton === "function" && interaction.isButton();
    const modal = typeof interaction.isModalSubmit === "function" && interaction.isModalSubmit();
    if (!button && !modal) return false;
    const [, action, arg] = id.split(":");
    try {
      if (!interaction.guild || interaction.guildId !== ctx.config.guildId) {
        await interaction.reply({ content: "This button only works in its own server.", flags: MessageFlags.Ephemeral, allowedMentions: NO_MENTIONS });
      } else if (button && action === "open") await onOpenButton(t, interaction, arg);
      else if (modal && action === "form") await onForm(t, interaction, arg);
      else if (button && action === "claim") await onClaim(t, interaction);
      else if (button && action === "close") await onClose(t, interaction);
      else if (button && action === "closeyes") await onCloseYes(t, interaction);
      else await interaction.reply({ content: "This button isn't used any more.", flags: MessageFlags.Ephemeral, allowedMentions: NO_MENTIONS });
    } catch (err) {
      ctx.log.error(`[tickets] ${id} by ${interaction.user?.id} failed: ${err?.stack ?? err}`);
      const payload = { content: "That didn't work because of a bot error. It was logged for the owner - try again in a moment.", components: [], allowedMentions: NO_MENTIONS };
      try {
        if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
        else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
      } catch {
        // the interaction expired
      }
    }
    return true;
  };

  t.stop = () => {
    if (soon) clearTimeout(soon);
    soon = null;
  };
  return t;
}

/** Creates ctx.tickets and the 1 minute panel check. Returns a detach function. */
export function wireTickets(ctx, opts = {}) {
  const t = createTickets(ctx, opts);
  ctx.tickets = t;
  const timer = setInterval(() => void t.tick(), opts.tickMs ?? TICKET_TICK_MS);
  timer.unref?.();
  return () => {
    clearInterval(timer);
    t.stop();
    if (ctx.tickets === t) ctx.tickets = null;
  };
}
